/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  BillingEventType,
  BillingPeriod,
  type SubscriptionEvent,
  SubscriptionStatus,
} from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  assertRoomFor,
  type LimitKey,
  personalReference,
  type Plan,
  PlanError,
  PRO_PLAN_ID,
} from "@domain/billing"
import {
  IMPORT_PENDING_MAX,
  IMPORT_STALE_MS,
  ImportCommitCommand,
  ImportCreateCommand,
  ImportError,
  ImportGetQuery,
  ImportListQuery,
  ImportMayCreateQuery,
  ImportStatus,
  type ImportSummary,
  importUpload,
} from "@domain/imports"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { listAdminImports } from "@server/imports/admin-imports.ts"
import { type ImportKind, importKind } from "@server/imports/import-kind.ts"
import {
  deleteStaleImports,
  importCommitJob,
  type ImportJobSetup,
  importReadJob,
} from "@server/imports/import-jobs.ts"
import {
  IMPORT_COMMIT_JOB,
  PostgresImportRepository,
} from "@server/imports/postgres-import-repository.ts"
import { noteImportKind } from "@server/notes/note-import.ts"
import {
  TEST_FREE_PLAN,
  TEST_PRO_PLAN,
  TEST_USER_PLAN,
  testLimits,
} from "../../libs/domain/billing/test-plans.ts"
import { team, withSchema } from "./group-team.ts"
import { actor, csv, handlers, job, KINDS, NO_BILLING, saved } from "./import-helpers.ts"

/**
 * A group's plan and its imports, against a real Postgres: refused before the upload, refused at
 * the save with nothing lost, and saved once the plan has room. Every group here is on the free
 * plan, whose limits each test sets. Needs the same database variables as the other import tests.
 */

/** Billing on, with a free plan that allows `limits` and no cap on anything else. */
function plan(limits: Partial<Record<LimitKey, number>>, kinds = KINDS): ImportJobSetup {
  const free: Plan = {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(null, limits) },
  }
  return { kinds, billingEnabled: true, graceDays: 0, plans: [free] }
}

/** A choice of its own for every row, as a kind with a choice field asks for. */
const CHOOSING = importKind<{ title: string; body: string }>({
  ...noteImportKind as ImportKind<{ title: string; body: string }>,
  fields: [...noteImportKind.fields, { key: `colour`, label: `Colour`, choice: true }],
})

/** What `run` was refused with: the code, and the plan limit when the plan refused it. */
async function refusalOf(run: () => Promise<unknown>) {
  try {
    await run()
    return null
  } catch (error) {
    if (error instanceof PlanError) {
      return { code: error.code, limit: error.entitlement, canUpgrade: error.canUpgrade }
    }
    if (error instanceof ImportError) return { code: error.code }
    throw error
  }
}

async function readFile(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
  file: Uint8Array,
  setup: ImportJobSetup,
): Promise<ImportSummary> {
  const api = handlers(sql, setup.kinds, setup)
  const created = await api.create(
    new ImportCreateCommand({
      actor: actor(userId),
      groupId,
      kind: setup.kinds[0].id,
      fileName: `notes.csv`,
      file: await importUpload(file),
    }),
  )
  await importReadJob(sql, setup.kinds)(job(created.id))
  return await api.get(new ImportGetQuery({ actor: actor(userId), groupId, importId: created.id }))
}

const titles = (count: number) => Array.from({ length: count }, (_, index) => `Note ${index}`)

async function counts(sql: postgres.Sql, groupId: string, importId: string) {
  const [row] = await sql<{ notes: number; records: number; jobs: number; hasFile: boolean }[]>`
    SELECT (SELECT count(*)::int FROM notes WHERE group_id = ${groupId}) AS notes,
      (SELECT count(*)::int FROM import_records WHERE import_id = ${importId}) AS records,
      (SELECT count(*)::int FROM outbox_events
        WHERE event_kind = ${IMPORT_COMMIT_JOB} AND aggregate_id = ${importId}) AS jobs,
      (SELECT file IS NOT NULL FROM imports WHERE id = ${importId}) AS "hasFile"
  `
  return { ...row }
}

Deno.test("import plan: a full group is refused before the upload, role first, and at the store", async () => {
  await withSchema(async (sql) => {
    const { groupId, owner, editor, viewer, stranger } = await team(sql)
    await saved(sql, groupId, editor, `One`, `Two`)
    const full = handlers(sql, KINDS, plan({ maxNotes: 2 }))
    const may = (userId: number, api = full) =>
      refusalOf(() =>
        api.mayCreate(new ImportMayCreateQuery({ actor: actor(userId), groupId, kind: `notes` }))
      )
    const reached = { code: `PLAN_LIMIT_REACHED`, limit: `maxNotes` }
    expect(await may(owner)).toEqual({ ...reached, canUpgrade: true })
    expect(await may(editor)).toEqual({ ...reached, canUpgrade: false })
    expect(await may(viewer)).toEqual({ code: `ROLE_INSUFFICIENT` })
    expect(await may(stranger)).toEqual({ code: `GROUP_NOT_FOUND` })
    expect(await may(editor, handlers(sql, KINDS, plan({ maxNotes: 3 })))).toBeNull()
    expect(await may(editor, handlers(sql, KINDS, NO_BILLING))).toBeNull()

    // The plan can fill up while the file is on its way: the store asks again.
    const store = await refusalOf(() =>
      readFile(sql, groupId, editor, csv(`Three`), plan({ maxNotes: 2 }))
    )
    expect(store).toEqual({ ...reached, canUpgrade: false })
    const [{ count }] = await sql`SELECT count(*)::int FROM imports WHERE file IS NOT NULL`
    expect(count).toBe(0)
  })
})

Deno.test("import plan: a kind says which limits it meets, and which of them only at the save", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const base = noteImportKind as ImportKind<{ title: string; body: string }>
    const two = importKind<{ title: string; body: string }>({
      ...base,
      id: `two-limits`,
      planLimits: { maxNotes: `upload`, maxMembers: `save` },
      async commit(tx, values, context) {
        const ids = await base.commit(tx, values, context)
        // Stands for a second table the rows write to: the group is past this cap already.
        assertRoomFor(`maxMembers`, context.allowances.maxMembers, 5, context.role)
        return ids
      },
    })
    const none = importKind({ ...base, id: `no-limit`, planLimits: undefined })
    const refused = (kind: ImportKind, setup: ImportJobSetup) =>
      refusalOf(() =>
        handlers(sql, [kind], setup).mayCreate(
          new ImportMayCreateQuery({ actor: actor(editor), groupId, kind: kind.id }),
        )
      )
    expect(await refused(two, plan({ maxNotes: 0 }, [two]))).toMatchObject({ limit: `maxNotes` })
    expect(await refused(none, plan({ maxNotes: 0, maxMembers: 0 }, [none]))).toBeNull()

    // A limit met only at the save lets the file in, and names itself when it refuses.
    const setup = plan({ maxNotes: 5, maxMembers: 1 }, [two])
    const read = await readFile(sql, groupId, editor, csv(`One`), setup)
    const api = handlers(sql, [two], setup)
    await api.commit(
      new ImportCommitCommand({
        actor: actor(editor),
        groupId,
        importId: read.id,
        mapping: { title: 0 },
      }),
    )
    await importCommitJob(sql, setup)(job(read.id))
    const after = await api.get(
      new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id }),
    )
    expect(after.status).toBe(ImportStatus.READY)
    expect(after.refusal).toEqual({
      code: `PLAN_LIMIT_REACHED`,
      entitlement: `maxMembers`,
      limit: 1,
      tooMany: false,
      cleared: false,
    })
    expect(await counts(sql, groupId, read.id)).toMatchObject({ notes: 0, records: 0 })
  })
})

Deno.test("import plan: a limit with no usage count stops the process at its start", () => {
  const kind = { ...noteImportKind, planLimits: { storageBytes: `upload` } } as const
  expect(() => new PostgresImportRepository(null as never, [kind], NO_BILLING)).toThrow(
    `storageBytes`,
  )
})

Deno.test("import plan: a save past the cap keeps the file and every choice, and a second one saves once", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor, admin, stranger, onlyHere } = await team(sql)
    const kinds = [CHOOSING]
    const small = plan({ maxNotes: 2 }, kinds)
    const read = await readFile(sql, groupId, editor, csv(...titles(3)), small)
    expect(read.preview).toMatchObject({ choices: {}, keep: [] })
    const api = handlers(sql, kinds, small)
    const save = (choices: Record<string, Record<string, string>>, keep: number[]) =>
      api.commit(
        new ImportCommitCommand({
          actor: actor(editor),
          groupId,
          importId: read.id,
          mapping: { title: 0 },
          choices,
          keep,
        }),
      )
    const get = (userId = editor, at = api) =>
      at.get(new ImportGetQuery({ actor: actor(userId), groupId, importId: read.id }))
    await save({ 2: { colour: `red` } }, [3])
    await importCommitJob(sql, small)(job(read.id))

    const refused = await get()
    expect(refused).toMatchObject({
      status: ImportStatus.READY,
      failure: null,
      failedAt: null,
      savedCount: null,
      refusal: {
        code: `PLAN_LIMIT_REACHED`,
        entitlement: `maxNotes`,
        limit: 2,
        tooMany: true,
        cleared: false,
      },
      preview: { mapping: { title: 0 }, choices: { 2: { colour: `red` } }, keep: [3] },
    })
    expect(refused.preview!.sample.length).toBe(3)
    expect(refused.keptUntil!.getTime()).toBe(
      refused.commitRequestedAt!.getTime() + IMPORT_STALE_MS,
    )
    expect(await counts(sql, groupId, read.id)).toEqual({
      notes: 0,
      records: 0,
      jobs: 1,
      hasFile: true,
    })
    const events = await sql<{ kind: string }[]>`
      SELECT event_kind AS kind FROM outbox_events
      WHERE group_id = ${groupId} AND event_kind LIKE 'import.%'
      ORDER BY aggregate_version DESC LIMIT 1
    `
    expect(events[0].kind).toBe(`import.refused`)

    // Seen by the group's admins, and by nobody else.
    expect((await get(admin)).id).toBe(read.id)
    for (const other of [onlyHere, stranger]) {
      expect(await refusalOf(() => get(other))).not.toBeNull()
    }

    // An operator sees the limit, never the file's name or what the person chose.
    const plain = await readFile(sql, groupId, editor, csv(`Four`), small)
    const stale = await readFile(sql, groupId, editor, csv(`Five`), small)
    await sql`UPDATE imports SET status = ${ImportStatus.FAILED},
      refusal = (SELECT refusal FROM imports WHERE id = ${read.id}) WHERE id = ${stale.id}`
    const all = await listAdminImports(sql, { status: `all`, page: 1 })
    expect(all.counts).toMatchObject({ all: 3, ready: 1, refused: 1, failed: 1 })
    expect(all.total).toBe(3)
    expect(all.imports.map((row) => row.id).sort()).toEqual([read.id, plain.id, stale.id].sort())
    const ready = await listAdminImports(sql, { status: `ready`, page: 1 })
    expect(ready.total).toBe(1)
    expect(ready.imports.map((row) => row.id)).toEqual([plain.id])
    const failed = await listAdminImports(sql, { status: `failed`, page: 1 })
    expect(failed.imports).toMatchObject([{ id: stale.id, refusedLimit: null }])
    const { imports, total } = await listAdminImports(sql, { status: `refused`, page: 1 })
    expect(total).toBe(1)
    expect(imports).toHaveLength(1)
    expect(imports[0]).toMatchObject({
      id: read.id,
      status: ImportStatus.READY,
      failure: null,
      refusedLimit: `maxNotes`,
    })
    expect(JSON.stringify(imports)).not.toMatch(/notes\.csv|"red"/)

    // The nightly cleanup keeps it for a day from the save, and not longer.
    const saveAt = refused.commitRequestedAt!.getTime()
    expect(await deleteStaleImports(sql, new Date(saveAt + IMPORT_STALE_MS - 1000))).toBe(0)

    // The plan now has room: the answer says so, and a second save is a job of its own.
    const large = plan({ maxNotes: 3 }, kinds)
    const roomy = handlers(sql, kinds, large)
    expect((await get(editor, roomy)).refusal?.cleared).toBe(true)
    const listed = await roomy.list(new ImportListQuery({ actor: actor(editor), groupId }))
    expect(listed.imports.find((row) => row.id === read.id)?.refusal?.cleared).toBe(true)
    expect((await save({ 1: { colour: `blue` } }, [])).refusal).toBeNull()
    expect((await counts(sql, groupId, read.id)).jobs).toBe(2)
    await importCommitJob(sql, large)(job(read.id))
    await importCommitJob(sql, large)(job(read.id))
    expect(await get()).toMatchObject({
      status: ImportStatus.COMMITTED,
      savedCount: 3,
      refusal: null,
      keptUntil: null,
    })
    expect(await counts(sql, groupId, read.id)).toMatchObject({
      notes: 3,
      records: 3,
      hasFile: false,
    })
    const [stored] = await sql`SELECT refusal FROM imports WHERE id = ${read.id}`
    expect(stored.refusal).toBeNull()
  })
})

Deno.test("import plan: a refused save with no room at all is told apart from too many rows", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const read = await readFile(sql, groupId, editor, csv(`Two`), plan({ maxNotes: 2 }))
    await saved(sql, groupId, editor, `One`, `Another`)
    const full = plan({ maxNotes: 2 })
    const api = handlers(sql, KINDS, full)
    await api.commit(
      new ImportCommitCommand({
        actor: actor(editor),
        groupId,
        importId: read.id,
        mapping: { title: 0 },
      }),
    )
    await importCommitJob(sql, full)(job(read.id))
    const get = new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })
    expect((await api.get(get)).refusal).toMatchObject({ tooMany: false, cleared: false })
    // Room made by deleting a record clears it too, as does billing switched off.
    expect((await handlers(sql).get(get)).refusal?.cleared).toBe(true)
    await sql`UPDATE notes SET deleted_at = CURRENT_TIMESTAMP WHERE title = 'One'`
    expect((await api.get(get)).refusal?.cleared).toBe(true)
  })
})

Deno.test("import plan: refused saves still count as waiting imports", async () => {
  await withSchema(async (sql) => {
    const { groupId, editor } = await team(sql)
    const small = plan({ maxNotes: 1 })
    const api = handlers(sql, KINDS, small)
    for (let index = 0; index < IMPORT_PENDING_MAX; index++) {
      const read = await readFile(sql, groupId, editor, csv(...titles(2)), small)
      await api.commit(
        new ImportCommitCommand({
          actor: actor(editor),
          groupId,
          importId: read.id,
          mapping: { title: 0 },
        }),
      )
      await importCommitJob(sql, small)(job(read.id))
    }
    expect(await refusalOf(() => readFile(sql, groupId, editor, csv(`One`), small))).toEqual({
      code: `UPLOADS_PENDING`,
    })
  })
})

const DAY = 24 * 60 * 60 * 1000

/** Writes group and personal subscription events in monotonic order for tests. */
function payer(sql: postgres.Sql, catalog: readonly Plan[]) {
  const billing = new PostgresBillingRepository(sql, catalog)
  let events = 0
  const base = Date.now() - 60_000
  const pay = (
    reference: string,
    planId: string,
    subscription: Partial<SubscriptionEvent["subscription"]> = {},
  ) =>
    billing.applyEvent({
      id: uuidV7(),
      type: BillingEventType.SubscriptionUpdated,
      occurredAt: new Date(base + events++ * 1000),
      subscription: {
        id: `sub_${reference}`,
        customerId: `cus_${reference}`,
        status: SubscriptionStatus.Active,
        planId,
        priceId: `price_1`,
        period: BillingPeriod.Monthly,
        currentPeriodEnd: new Date(Date.now() + 30 * DAY),
        cancelAtPeriodEnd: false,
        trialEnd: null,
        quantity: 1,
        reference,
        ...subscription,
      },
    })
  return {
    pay,
    payPersonal: (
      userId: number,
      planId: string,
      subscription: Partial<SubscriptionEvent["subscription"]> = {},
    ) => pay(personalReference(userId), planId, subscription),
  }
}

Deno.test("import plan: upload checks use the owner's live personal plan and ignore members and inactive plans", async () => {
  await withSchema(async (sql) => {
    const catalog: readonly Plan[] = [
      {
        ...TEST_FREE_PLAN,
        entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(null, { maxNotes: 1 }) },
      },
      {
        ...TEST_USER_PLAN,
        entitlements: { ...TEST_USER_PLAN.entitlements, limits: testLimits(null, { maxNotes: 3 }) },
      },
    ]
    const setup: ImportJobSetup = {
      kinds: KINDS,
      billingEnabled: true,
      graceDays: 0,
      plans: catalog,
    }
    const { groupId, owner, admin, editor } = await team(sql)
    const { payPersonal } = payer(sql, catalog)
    await saved(sql, groupId, editor, `One`)
    const api = handlers(sql, KINDS, setup)
    const may = (userId: number, target = api) =>
      refusalOf(() =>
        target.mayCreate(new ImportMayCreateQuery({ actor: actor(userId), groupId, kind: `notes` }))
      )
    const reached = (canUpgrade: boolean) => ({
      code: `PLAN_LIMIT_REACHED`,
      limit: `maxNotes`,
      canUpgrade,
    })

    // Non-owner members' live personal plans do not lift the group's upload cap.
    for (const member of [editor, admin]) {
      await payPersonal(member, TEST_USER_PLAN.id)
    }
    expect(await may(editor)).toEqual(reached(false))
    expect(await may(owner)).toEqual(reached(true))
    expect(await refusalOf(() => readFile(sql, groupId, editor, csv(`Two`), setup)))
      .toEqual(reached(false))

    // Canceled and expired personal plans of the owner do not lift the cap.
    await payPersonal(owner, TEST_USER_PLAN.id, { status: SubscriptionStatus.Canceled })
    expect(await may(owner)).toEqual(reached(true))
    expect(await refusalOf(() => readFile(sql, groupId, editor, csv(`Two`), setup)))
      .toEqual(reached(false))

    await payPersonal(owner, TEST_USER_PLAN.id, {
      status: SubscriptionStatus.Active,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: new Date(Date.now() - DAY),
    })
    expect(await may(owner)).toEqual(reached(true))
    expect(await refusalOf(() => readFile(sql, groupId, editor, csv(`Two`), setup)))
      .toEqual(reached(false))

    // Billing off allows upload even with no live plan.
    expect(await may(editor, handlers(sql, KINDS, NO_BILLING))).toBeNull()
    expect((await readFile(sql, groupId, editor, csv(`Off`), NO_BILLING)).status)
      .toBe(ImportStatus.READY)

    // Owner's live personal plan lifts both preflight and store checks.
    await payPersonal(owner, TEST_USER_PLAN.id)
    expect(await may(editor)).toBeNull()
    expect(await may(owner)).toBeNull()
    expect((await readFile(sql, groupId, editor, csv(`Two`), setup)).status)
      .toBe(ImportStatus.READY)
  })
})

Deno.test("import plan: commit takes the larger cap from each plan, ignores members, re-reads ownership, and respects billing off", async (t) => {
  await withSchema(async (sql) => {
    const base = noteImportKind as ImportKind<{ title: string; body: string }>
    const two = importKind<{ title: string; body: string }>({
      ...base,
      id: `two-limits`,
      planLimits: { maxNotes: `upload`, maxMembers: `save` },
      async commit(tx, values, context) {
        const ids = await base.commit(tx, values, context)
        assertRoomFor(`maxMembers`, context.allowances.maxMembers, 5, context.role)
        return ids
      },
    })
    const catalog: readonly Plan[] = [
      {
        ...TEST_FREE_PLAN,
        entitlements: {
          ...TEST_FREE_PLAN.entitlements,
          limits: testLimits(null, { maxNotes: 1, maxMembers: 2 }),
        },
      },
      {
        ...TEST_PRO_PLAN,
        entitlements: {
          ...TEST_PRO_PLAN.entitlements,
          limits: testLimits(null, { maxNotes: 4, maxMembers: 2 }),
        },
      },
      {
        ...TEST_USER_PLAN,
        entitlements: {
          ...TEST_USER_PLAN.entitlements,
          limits: testLimits(null, { maxNotes: 2, maxMembers: 6 }),
        },
      },
    ]
    const setup: ImportJobSetup = {
      kinds: [two],
      billingEnabled: true,
      graceDays: 0,
      plans: catalog,
    }
    const { pay, payPersonal } = payer(sql, catalog)

    await t.step(
      "free group plus owner personal plan saves up to the combined limit and refuses above it",
      async () => {
        const { groupId, owner, editor } = await team(sql)
        await payPersonal(owner, TEST_USER_PLAN.id)
        const api = handlers(sql, [two], setup)
        const tooBig = await readFile(sql, groupId, editor, csv(...titles(3)), setup)
        const fits = await readFile(sql, groupId, editor, csv(...titles(2)), setup)
        await api.commit(
          new ImportCommitCommand({
            actor: actor(editor),
            groupId,
            importId: tooBig.id,
            mapping: { title: 0 },
          }),
        )
        await importCommitJob(sql, setup)(job(tooBig.id))
        const refused = await api.get(
          new ImportGetQuery({ actor: actor(editor), groupId, importId: tooBig.id }),
        )
        expect(refused).toMatchObject({
          status: ImportStatus.READY,
          refusal: {
            code: `PLAN_LIMIT_REACHED`,
            entitlement: `maxNotes`,
            limit: 2,
            tooMany: true,
            cleared: false,
          },
        })
        expect(await counts(sql, groupId, tooBig.id)).toMatchObject({ notes: 0, records: 0 })

        await api.commit(
          new ImportCommitCommand({
            actor: actor(editor),
            groupId,
            importId: fits.id,
            mapping: { title: 0 },
          }),
        )
        await importCommitJob(sql, setup)(job(fits.id))
        expect(
          await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: fits.id })),
        ).toMatchObject({ status: ImportStatus.COMMITTED, savedCount: 2, refusal: null })
        expect(await counts(sql, groupId, fits.id)).toMatchObject({ notes: 2, records: 2 })
      },
    )

    await t.step(
      "paid group plus owner personal plan keeps the larger of each cap independently",
      async () => {
        const { groupId, owner, editor } = await team(sql)
        await pay(groupId, PRO_PLAN_ID)
        await payPersonal(owner, TEST_USER_PLAN.id)
        const api = handlers(sql, [two], setup)
        const read = await readFile(sql, groupId, editor, csv(...titles(4)), setup)
        await api.commit(
          new ImportCommitCommand({
            actor: actor(editor),
            groupId,
            importId: read.id,
            mapping: { title: 0 },
          }),
        )
        await importCommitJob(sql, setup)(job(read.id))
        expect(
          await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
        ).toMatchObject({ status: ImportStatus.COMMITTED, savedCount: 4, refusal: null })
        expect(await counts(sql, groupId, read.id)).toMatchObject({ notes: 4, records: 4 })
      },
    )

    await t.step("non-owner member personal plan is ignored at commit", async () => {
      const { groupId, admin, editor } = await team(sql)
      await payPersonal(admin, TEST_USER_PLAN.id)
      await payPersonal(editor, TEST_USER_PLAN.id)
      const api = handlers(sql, [two], setup)
      const read = await readFile(sql, groupId, editor, csv(...titles(2)), setup)
      await api.commit(
        new ImportCommitCommand({
          actor: actor(editor),
          groupId,
          importId: read.id,
          mapping: { title: 0 },
        }),
      )
      await importCommitJob(sql, setup)(job(read.id))
      expect(
        await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
      ).toMatchObject({
        status: ImportStatus.READY,
        refusal: { entitlement: `maxNotes`, limit: 1, tooMany: true, cleared: false },
      })
      expect(await counts(sql, groupId, read.id)).toMatchObject({ notes: 0, records: 0 })
    })

    await t.step(
      "transferring ownership away before commit execution refuses at the new owner's cap",
      async () => {
        const { repository, groupId, owner, admin, editor } = await team(sql)
        await payPersonal(owner, TEST_USER_PLAN.id)
        const api = handlers(sql, [two], setup)
        const read = await readFile(sql, groupId, editor, csv(...titles(2)), setup)
        await api.commit(
          new ImportCommitCommand({
            actor: actor(editor),
            groupId,
            importId: read.id,
            mapping: { title: 0 },
          }),
        )
        expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)
        await importCommitJob(sql, setup)(job(read.id))
        expect(
          await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
        ).toMatchObject({
          status: ImportStatus.READY,
          refusal: { entitlement: `maxNotes`, limit: 1, tooMany: true, cleared: false },
        })
        expect(await counts(sql, groupId, read.id)).toMatchObject({ notes: 0, records: 0 })
      },
    )

    await t.step("billing off saves without enforcing either cap", async () => {
      const { groupId, editor } = await team(sql)
      const off: ImportJobSetup = {
        kinds: [two],
        billingEnabled: false,
        graceDays: 0,
        plans: catalog,
      }
      const api = handlers(sql, [two], off)
      const read = await readFile(sql, groupId, editor, csv(...titles(3)), off)
      await api.commit(
        new ImportCommitCommand({
          actor: actor(editor),
          groupId,
          importId: read.id,
          mapping: { title: 0 },
        }),
      )
      await importCommitJob(sql, off)(job(read.id))
      expect(
        await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
      ).toMatchObject({ status: ImportStatus.COMMITTED, savedCount: 3, refusal: null })
      expect(await counts(sql, groupId, read.id)).toMatchObject({ notes: 3, records: 3 })
    })
  })
})

Deno.test("import plan: refusal clears when the owner gains a personal plan or ownership transfers to a paying owner, not for a member", async (t) => {
  await withSchema(async (sql) => {
    const catalog: readonly Plan[] = [
      {
        ...TEST_FREE_PLAN,
        entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(null, { maxNotes: 1 }) },
      },
      {
        ...TEST_USER_PLAN,
        entitlements: { ...TEST_USER_PLAN.entitlements, limits: testLimits(null, { maxNotes: 3 }) },
      },
    ]
    const setup: ImportJobSetup = {
      kinds: KINDS,
      billingEnabled: true,
      graceDays: 0,
      plans: catalog,
    }
    const { payPersonal } = payer(sql, catalog)
    const clearedOf = async (
      api: ReturnType<typeof handlers>,
      groupId: string,
      userId: number,
      importId: string,
    ) => {
      const got = await api.get(new ImportGetQuery({ actor: actor(userId), groupId, importId }))
      const listed = await api.list(new ImportListQuery({ actor: actor(userId), groupId }))
      return {
        get: got.refusal?.cleared,
        list: listed.imports.find((row) => row.id === importId)?.refusal?.cleared,
      }
    }

    await t.step(
      "stays uncleared for members, then clears on transfer to a paying owner and commits on retry",
      async () => {
        const { repository, groupId, owner, admin, editor } = await team(sql)
        const api = handlers(sql, KINDS, setup)
        const read = await readFile(sql, groupId, editor, csv(...titles(2)), setup)
        const commit = () =>
          api.commit(
            new ImportCommitCommand({
              actor: actor(editor),
              groupId,
              importId: read.id,
              mapping: { title: 0 },
            }),
          )
        await commit()
        await importCommitJob(sql, setup)(job(read.id))
        expect(await clearedOf(api, groupId, editor, read.id)).toEqual({ get: false, list: false })

        await payPersonal(editor, TEST_USER_PLAN.id)
        await payPersonal(admin, TEST_USER_PLAN.id)
        expect(await clearedOf(api, groupId, editor, read.id)).toEqual({ get: false, list: false })

        expect(await repository.transferOwnership(groupId, admin, owner)).toBe(true)
        expect(await clearedOf(api, groupId, editor, read.id)).toEqual({ get: true, list: true })

        await commit()
        await importCommitJob(sql, setup)(job(read.id))
        expect(
          await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
        ).toMatchObject({ status: ImportStatus.COMMITTED, savedCount: 2, refusal: null })
      },
    )

    await t.step(
      "clears when the current owner acquires a personal plan and commits on retry",
      async () => {
        const { groupId, owner, editor } = await team(sql)
        const api = handlers(sql, KINDS, setup)
        const read = await readFile(sql, groupId, editor, csv(...titles(2)), setup)
        const commit = () =>
          api.commit(
            new ImportCommitCommand({
              actor: actor(editor),
              groupId,
              importId: read.id,
              mapping: { title: 0 },
            }),
          )
        await commit()
        await importCommitJob(sql, setup)(job(read.id))
        expect(await clearedOf(api, groupId, editor, read.id)).toEqual({ get: false, list: false })

        await payPersonal(owner, TEST_USER_PLAN.id)
        expect(await clearedOf(api, groupId, editor, read.id)).toEqual({ get: true, list: true })

        await commit()
        await importCommitJob(sql, setup)(job(read.id))
        expect(
          await api.get(new ImportGetQuery({ actor: actor(editor), groupId, importId: read.id })),
        ).toMatchObject({ status: ImportStatus.COMMITTED, savedCount: 2, refusal: null })
      },
    )
  })
})
