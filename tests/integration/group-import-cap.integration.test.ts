/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import {
  GROUP_EXPORT_FORMAT,
  GROUP_EXPORT_VERSION,
  GroupDeleteCommand,
  GroupImportCommand,
  GroupRole,
} from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { purgeDeletedGroups } from "@server/groups/purge-deleted-groups.ts"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"
import { createPlanOf } from "../../apps/api/features/billing/config.ts"
import { createGroupFileDependencies } from "../../apps/api/features/groups/file-dependencies.ts"
import { createGroupImportHandler } from "../../apps/api/features/groups/files.ts"
import {
  createFreeGroupCap,
  createFreeImportCap,
} from "../../apps/api/features/groups/free-group-cap.ts"
import { createGroupDeleteHandler } from "../../apps/api/features/groups/handlers.ts"
import { PORTABLE_AGGREGATES } from "../../apps/api/services/db-base.ts"
import { insertUser, withSchema } from "./group-team.ts"

/**
 * The cap on one person's stored Free imports against a real Postgres: what counts, and that
 * importing and deleting in turn ends. Needs `DB_*` (`test:integration:throwaway`); it fails when
 * they are missing.
 */

const DATE = "2026-10-01T09:00:00.000Z"
const FILE = {
  format: GROUP_EXPORT_FORMAT,
  version: GROUP_EXPORT_VERSION,
  exportedAt: DATE,
  group: { name: "Family", description: "", color: null, emoji: null },
  aggregates: {
    tags: [{ id: uuidV7(), name: "Home", color: "#1d4ed8", createdAt: DATE, updatedAt: DATE }],
  },
}

const actor = (userId: number) => ({
  userId,
  userMfa: UserMFAStatus.NOT_CONFIGURED,
  sessionSecondFactor: SecondFactorStatus.NotRequired,
})

/** The real import and delete handlers with billing on, and a person with a first group. */
async function setup(sql: postgres.Sql) {
  const groups = new PostgresGroupRepository(sql)
  const person = await insertUser(sql)
  await groups.ensureFirst({ id: uuidV7(), name: "Home" }, person)
  const caps = {
    billingEnabled: true,
    planOf: createPlanOf(
      new PostgresBillingRepository(sql, TEST_PLANS),
      { graceDays: 7 },
      TEST_PLANS,
    ),
    ownedGroupIds: (userId: number) => groups.listOwnedIds(userId),
    importedGroupIds: (userId: number) => groups.listImportedIds(userId),
  }
  const importGroup = createGroupImportHandler(createGroupFileDependencies({
    billingEnabled: true,
    plans: TEST_PLANS,
    roleOf: () => Promise.resolve(null),
    porter: new PostgresGroupPorter(sql, PORTABLE_AGGREGATES),
    freeGroupCap: createFreeGroupCap(caps),
    freeImportCap: createFreeImportCap(caps),
  }))
  const deleteGroup = createGroupDeleteHandler(groups)
  return {
    groups,
    person,
    importAs: async (userId: number) => {
      const { group } = await importGroup(
        new GroupImportCommand({
          actor: actor(userId),
          file: FILE,
          name: null,
          requestId: "req-import",
        }),
      )
      return group.id
    },
    deleteAs: (userId: number, groupId: string) =>
      deleteGroup(
        new GroupDeleteCommand({ actor: actor(userId), groupId, requestId: "req-delete" }),
      ),
  }
}

/** Everything an import writes, so a refused one is shown to write nothing. */
async function stored(sql: postgres.Sql) {
  const [row] = await sql<{ imported: number; groups: number; tags: number; audits: number }[]>`
    SELECT
      (SELECT count(*)::int FROM groups WHERE imported_at IS NOT NULL) AS imported,
      (SELECT count(*)::int FROM groups) AS groups,
      (SELECT count(*)::int FROM tags) AS tags,
      (SELECT count(*)::int FROM audit_events) AS audits
  `
  return row
}

Deno.test("importing and deleting in turn is refused with 10 groups stored, and writes nothing more", async () => {
  await withSchema(async (sql) => {
    const { person, importAs, deleteAs } = await setup(sql)
    const ids: string[] = []
    let code: string | null = null
    let before = await stored(sql)
    // One round more than the cap, so a cap that never refuses ends the test instead of looping.
    while (ids.length < 11 && code === null) {
      before = await stored(sql)
      try {
        const id = await importAs(person)
        ids.push(id)
        await deleteAs(person, id)
      } catch (error) {
        code = (error as { code: string }).code
      }
    }

    expect(code).toBe("FREE_IMPORT_LIMIT_REACHED")
    expect(before.imported).toBe(10)
    expect(before.tags).toBe(10)
    expect(await stored(sql)).toEqual(before)

    // The purge removes one of the ten, which makes room for one import.
    await sql`UPDATE groups SET deleted_at = now() - interval '31 days' WHERE id = ${ids[0]}`
    expect((await purgeDeletedGroups(sql)).removed).toBe(1)
    await importAs(person)
    expect((await stored(sql)).imported).toBe(10)
  })
})

Deno.test("stored imports: live, deleted and transferred ones count, never one made by hand or by someone else", async () => {
  await withSchema(async (sql) => {
    const { groups, person, importAs, deleteAs } = await setup(sql)
    const other = await insertUser(sql)
    await groups.ensureFirst({ id: uuidV7(), name: "Own" }, other)
    await groups.create({ id: uuidV7(), name: "By hand" }, person)
    const transferred = await importAs(person)
    await sql`
      INSERT INTO group_members (group_id, user_id, role, added_by_user_id)
      VALUES (${transferred}, ${other}, ${GroupRole.EDITOR}, ${person})
    `
    expect(await groups.transferOwnership(transferred, other, person)).toBe(true)
    const deleted = await importAs(person)
    await deleteAs(person, deleted)
    const live = await importAs(person)
    const theirs = await importAs(other)

    expect((await groups.listImportedIds(person)).sort()).toEqual(
      [transferred, deleted, live].sort(),
    )
    expect(await groups.listImportedIds(other)).toEqual([theirs])
  })
})
