/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { ImportStatus } from "@domain/imports"
import { GroupRole } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { DEV_ADMIN_EMAIL } from "@server/auth/demo-accounts.ts"
import { STARTER_DATA_JOB, starterDataJob, WELCOME_NOTE_TITLE } from "@server/jobs/starter-data.ts"
import type { OutboxEvent } from "@spy4x/server/outbox"
import { readOnboarding } from "@server/auth/onboarding.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import {
  FAKE_COUNTS,
  FAKE_PASSKEYS,
  fakeDemoData,
  fakePeople,
  fakeWorkspace,
} from "../../apps/worker/demo/fake-data.ts"
import { seedDemo, SeedRefusedError, seedWorkspace } from "../../apps/worker/demo/seed.ts"
import { apiCallRows, fakeApiCalls } from "../../apps/worker/demo/api-calls.ts"
import { FAKE_FEEDBACK } from "../../apps/worker/demo/feedback.ts"
import { fakePurchases } from "../../apps/worker/demo/purchases.ts"
import { fakeReferrals } from "../../apps/worker/demo/referrals.ts"
import { BILLING_AUDIT_EVENTS, ReferralStatus } from "@domain/billing"
import { AuthAuditEventType } from "@domain/identity"
import { readLastBackup } from "@server/jobs/admin-system.ts"
import { BLOG_PUBLISH_JOB } from "@domain/blog"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { JOB_AGGREGATE } from "@server/jobs/jobs.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { SAMPLE_CATALOG_ITEMS, SAMPLE_CATALOG_SOURCES } from "@server/catalog/sample-catalog.ts"
import { seedDatabase } from "../../infra/scripts/seed-data.ts"
import {
  accountOf,
  canSignIn,
  count,
  DEV_OPTIONS,
  drainJobs,
  fakeFiles,
  NOW,
  OPTIONS,
  PASSWORD,
  populatedOnce,
  signUpVisitor,
  SUBSCRIBERS,
  withSchema,
  workspaceOf,
} from "./demo.ts"

/** The public demo's seed and a visitor's sample groups (docs/demo.md), against a real Postgres. */

const withDemo = populatedOnce((sql) => seedDemo(new AppDbBase({ sql }), sql, OPTIONS))

Deno.test("a null adminPassword skips the seed administrator, operator history and backup", async () => {
  await withSchema(async (sql) => {
    expect(await seedDemo(new AppDbBase({ sql }), sql, OPTIONS)).toBe(true)

    // The public demo creates its public and optional private administrators outside seedDemo.
    const done = await sql`SELECT done_by AS "doneBy" FROM feedback WHERE done_at IS NOT NULL`
    expect(done.map((row) => row.doneBy)).toEqual([null, null])
    expect(await sql`SELECT 1 FROM auth_keys WHERE email = ${DEV_ADMIN_EMAIL}`).toHaveLength(0)
    expect(await sql`SELECT 1 FROM users WHERE role >= ${UserRole.OPERATOR}`).toHaveLength(0)
    expect(
      await sql`SELECT 1 FROM auth_audits WHERE event_type IN ${
        sql([AuthAuditEventType.USER_BLOCKED, BILLING_AUDIT_EVENTS.paymentRefunded])
      }`,
    ).toHaveLength(0)
    // The server's own backup service records its backups; the demo seed never fakes one.
    expect(await readLastBackup(sql)).toBeNull()
  })
})

Deno.test("the development seed adds an administrator", async () => {
  await withSchema(async (sql) => {
    expect(await seedDemo(new AppDbBase({ sql }), sql, DEV_OPTIONS)).toBe(true)

    expect(await canSignIn(sql, DEV_ADMIN_EMAIL, PASSWORD)).toBe(true)
    expect(await canSignIn(sql, DEV_ADMIN_EMAIL, `${PASSWORD}x`)).toBe(false)
    const account = await accountOf(sql, DEV_ADMIN_EMAIL)
    expect(account.provenAt).not.toBeNull()
    expect(account.mfa).toBe(1)
    expect(account.role).toBe(UserRole.ADMIN)
  })
})

Deno.test("the seeded administrator revoked the demo's revoked referral, on the audit trail", async () => {
  await withSchema(async (sql) => {
    await seedDemo(new AppDbBase({ sql }), sql, DEV_OPTIONS)

    const [revoked] = await sql<{ id: string; groupId: string; reason: string }[]>`
      SELECT id, referrer_group_id AS group_id, status_reason AS reason FROM referrals
      WHERE status = ${ReferralStatus.Revoked}
    `
    const trail = await sql<{ email: string; identifier: string }[]>`
      SELECT k.email, a.identifier
      FROM auth_audits a JOIN auth_keys k ON k.user_id = a.user_id
      WHERE a.event_type = ${BILLING_AUDIT_EVENTS.referralRevoked}
    `
    expect([...trail]).toEqual([{
      email: DEV_ADMIN_EMAIL,
      identifier: `group:${revoked.groupId} obj:${revoked.id} note:${revoked.reason}`,
    }])
  })
})

Deno.test("the demo seed fills the database with the fake data", async () => {
  await withDemo(async (sql) => {
    const data = fakeDemoData(OPTIONS.dataSeed, NOW)
    const people = FAKE_COUNTS.users

    const counts = await count(sql)
    // Every person's first group, plus the themed groups.
    expect(counts.users).toBe(people)
    expect(counts.groups).toBe(people + data.groups.length)
    expect(counts.members).toBe(
      people + data.groups.reduce((sum, group) => sum + 1 + group.members.length, 0),
    )
    // Every person's welcome note, dated when they joined, their own notes, and the groups' notes.
    expect(counts.notes).toBe(
      people + data.users.reduce((sum, user) => sum + user.ownNotes.length, 0) +
        data.groups.reduce((sum, group) => sum + group.notes.length, 0),
    )
    const welcomes = await sql<{ late: number }[]>`
      SELECT COUNT(*)::int AS late FROM notes n JOIN users u ON u.id = n.created_by_user_id
      WHERE n.title = ${WELCOME_NOTE_TITLE} AND n.created_at <> u.created_at
    `
    expect(welcomes[0].late).toBe(0)
    expect(counts.tags).toBe(data.groups.reduce((sum, group) => sum + group.tags.length, 0))
    expect(counts.invitations).toBe(
      data.groups.reduce((sum, group) => sum + group.invitations.length, 0),
    )
    // The group the fake data marks imported has the date and a log that starts with the import.
    const imported = await sql<{ name: string; kinds: string[] }[]>`
      SELECT g.name,
        array_agg(a.event_kind)
          FILTER (WHERE a.event_kind IN ('group.created', 'group.imported')) AS kinds
      FROM groups g LEFT JOIN audit_events a ON a.group_id = g.id
      WHERE g.imported_at IS NOT NULL
      GROUP BY g.id
    `
    expect([...imported]).toEqual([{
      name: data.groups.find((group) => group.imported)!.name,
      kinds: [`group.imported`],
    }])
    // The notes the fake data marks as from a file are one saved import's batch, its file gone.
    const fromFile = data.groups.flatMap((group) => group.notes.filter((note) => note.fromFile))
    expect(fromFile.length).toBeGreaterThan(0)
    const imports = await sql<
      { status: number; hasFile: boolean; records: number; live: number }[]
    >`
      SELECT i.status, i.file IS NOT NULL AS "hasFile", COUNT(r.record_id)::int AS records,
        COUNT(n.id)::int AS live
      FROM imports i
      JOIN import_records r ON r.import_id = i.id
      LEFT JOIN notes n ON n.id = r.record_id AND n.group_id = i.group_id
        AND n.created_by_user_id = i.user_id AND n.deleted_at IS NULL
      GROUP BY i.id
    `
    expect([...imports]).toEqual([{
      status: ImportStatus.COMMITTED,
      hasFile: false,
      records: fromFile.length,
      live: fromFile.length,
    }])
    expect(counts.subscribers).toBe(FAKE_COUNTS.subscribers)
    expect(counts.activeSessions).toBe(
      data.users.reduce((sum, user) => sum + user.sessions.length, 0),
    )
    // Claire Hartley gets push notifications on each browser she is signed in on, named after
    // it, at an address nobody can reach; nobody else has a push device.
    const pushDevices = await sql<{ name: string; endpoint: string; ownSession: boolean }[]>`
      SELECT p.device_name AS name, p.endpoint,
        s.user_id IS NOT NULL AND s.user_id = p.user_id AS "ownSession"
      FROM user_push_tokens p
      LEFT JOIN auth_sessions s ON s.id = p.session_id AND s.device_name = p.device_name
      ORDER BY p.device_name
    `
    expect(pushDevices.map(({ name, ownSession }) => ({ name, ownSession }))).toEqual([
      { name: `Firefox on Windows`, ownSession: true },
      { name: `Safari on iPhone`, ownSession: true },
    ])
    expect(
      pushDevices.every(({ endpoint }) => endpoint.startsWith(`https://push.example.invalid/`)),
    )
      .toBe(true)
    const [{ claire }] = await sql<{ claire: number }[]>`
      SELECT COUNT(*)::int AS claire FROM user_push_tokens p JOIN users u ON u.id = p.user_id
      WHERE u.first_name = 'Claire' AND u.last_name = 'Hartley'
    `
    expect(claire).toBe(2)
    // Every fake passkey is a device-bound key of method `passkey` with its row, linked in the
    // audit trail.
    expect(counts.passkeys).toBe(FAKE_PASSKEYS)
    const passkeyKeys = await sql`
      SELECT 1 FROM auth_keys k JOIN auth_passkeys p ON p.key_id = k.id AND p.user_id = k.user_id
      WHERE k.method = 'passkey' AND k.subject LIKE 'fake-%'
        AND p.backup_eligible = false AND NOT p.backed_up
    `
    expect(passkeyKeys).toHaveLength(FAKE_PASSKEYS)
    const linked = await sql`
      SELECT 1 FROM auth_audits WHERE identifier LIKE 'passkey name=%'
        AND event_type = ${AuthAuditEventType.SIGN_IN_METHOD_LINKED}
    `
    expect(linked).toHaveLength(FAKE_PASSKEYS)
    // The shop's sample items, for a product that turns the catalog on.
    const [{ items }] = await sql<{ items: number }[]>`
      SELECT COUNT(*)::int AS items FROM catalog_items
    `
    expect(items).toBe(SAMPLE_CATALOG_ITEMS.length)
    // Its tracking link sources; the links are made by an operator's "Copy link".
    const [{ sources, links }] = await sql<{ sources: number; links: number }[]>`
      SELECT (SELECT COUNT(*)::int FROM catalog_link_sources) AS sources,
        (SELECT COUNT(*)::int FROM catalog_tracking_links) AS links
    `
    expect({ sources, links }).toEqual({ sources: SAMPLE_CATALOG_SOURCES.length, links: 0 })
    // A few themed groups' token API calls over the last days, for the admin's chart.
    const calls = fakeApiCalls(OPTIONS.dataSeed, data.groups.length)
    const written = await sql<{ name: string; day: string; calls: number }[]>`
      SELECT g.name, a.day::text AS day, a.calls FROM api_calls_daily a
      JOIN groups g ON g.id = a.group_id ORDER BY g.name, a.day
    `
    const names = data.groups.map((group) => group.name)
    expect(counts.apiCallDays).toBe(calls.length)
    expect([...written]).toEqual(
      apiCallRows(calls, names, NOW)
        .map(({ groupId, day, calls }) => ({ name: groupId, day, calls }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.day.localeCompare(b.day)),
    )
    // A paying group's link, and its referrals in every status, which the admin app lists on its
    // billing page. The customer that paid is the referred group's own.
    const referrals = await sql<
      {
        referrer: string
        referred: string
        status: number
        reason: string | null
        paid: boolean
        ownCustomer: boolean
      }[]
    >`
      SELECT referrer.name AS referrer, referred.name AS referred, r.status,
        r.status_reason AS reason, r.first_paid_at IS NOT NULL AS paid,
        r.paid_customer_id IS NOT DISTINCT FROM c.provider_customer_id AS own_customer
      FROM referrals r
      JOIN groups referrer ON referrer.id = r.referrer_group_id
      JOIN groups referred ON referred.id = r.referred_group_id
      JOIN referral_links l ON l.group_id = r.referrer_group_id AND l.created_at < r.created_at
      LEFT JOIN billing_customers c
        ON c.group_id = r.referred_group_id AND r.first_paid_at IS NOT NULL
      ORDER BY r.created_at
    `
    expect([...referrals]).toEqual(
      fakeReferrals(data).map((referral) => ({
        referrer: data.groups[referral.referrer].name,
        referred: data.groups[referral.referred].name,
        status: referral.status,
        reason: referral.reason,
        paid: referral.paid !== null,
        ownCustomer: true,
      })),
    )
    // One-time purchases, for the billing page and for the page of a group without one. The lists
    // sort by id, so the ids follow the dates.
    const purchases = await sql<{ name: string; quantity: number; amount: number; at: Date }[]>`
      SELECT g.name, p.quantity, p.amount::int AS amount, p.purchased_at AS at
      FROM billing_purchases p JOIN groups g ON g.id = p.group_id ORDER BY p.id
    `
    expect(purchases.map(({ name, quantity, amount }) => ({ name, quantity, amount }))).toEqual(
      fakePurchases(data).map(({ group, product, quantity }) => ({
        name: data.groups[group].name,
        quantity,
        amount: product.amount * quantity,
      })),
    )
    const times = purchases.map(({ at }) => at.getTime())
    expect(times).toEqual(times.toSorted((a, b) => a - b))
    // Both sides of the rewarded one have their credit; the friend's of the revoked one failed.
    const credits = await sql<
      { status: number; side: number; granted: boolean; failed: boolean; waited: boolean }[]
    >`
      SELECT r.status, c.side, c.credited_at IS NOT NULL AS granted,
        c.failed_at IS NOT NULL AS failed,
        c.started_at > r.first_paid_at + interval '31 days' AS waited
      FROM referral_credits c
      JOIN referrals r ON r.id = c.referral_id
      JOIN billing_customers b ON b.provider_customer_id = c.customer_id
        AND b.group_id = CASE c.side WHEN 1 THEN r.referred_group_id ELSE r.referrer_group_id END
      ORDER BY r.status, c.side
    `
    const { Rewarded, Revoked } = ReferralStatus
    expect([...credits]).toEqual([
      { status: Rewarded, side: 1, granted: true, failed: false, waited: false },
      { status: Rewarded, side: 2, granted: true, failed: false, waited: true },
      { status: Revoked, side: 1, granted: false, failed: true, waited: false },
      { status: Revoked, side: 2, granted: true, failed: false, waited: true },
    ])

    // The sample search counts: queries that found nothing, and picks in every position bucket.
    const [searches] = await sql<{ empty: number; first: number; last: number }[]>`
      SELECT COUNT(*) FILTER (WHERE empty > 0)::int AS empty,
        COUNT(*) FILTER (WHERE picked_1 > 0)::int AS first,
        COUNT(*) FILTER (WHERE picked_4_plus > 0)::int AS last FROM search_counts
    `
    expect(searches.empty).toBeGreaterThan(1)
    expect(searches.first).toBeGreaterThan(0)
    expect(searches.last).toBeGreaterThan(0)
  })
})

Deno.test("the demo seed run again writes nothing but the administrator's role", async () => {
  await withSchema(async (sql) => {
    const db = new AppDbBase({ sql })
    await seedDemo(db, sql, DEV_OPTIONS)
    const seeded = await count(sql)
    await sql`UPDATE users SET role = ${UserRole.VIEWER}`
    await sql`UPDATE auth_keys SET proven_at = NULL WHERE email = ${DEV_ADMIN_EMAIL}`

    expect(await seedDemo(db, sql, DEV_OPTIONS)).toBe(false)

    expect(await count(sql)).toEqual(seeded)
    const admin = await accountOf(sql, DEV_ADMIN_EMAIL)
    expect(admin.role).toBe(UserRole.ADMIN)
    expect(admin.provenAt).not.toBeNull()
  })
})

Deno.test("a failed starter upload leaves no sample files and a retry seeds the visitor", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "retry@example.net")
    const files = fakeFiles()
    const broken = {
      ...files,
      async put(key: string, bytes: Uint8Array) {
        await files.put(key, bytes)
        throw new Error("Upload failed")
      },
    }
    await expect(seedWorkspace(sql, userId, OPTIONS.dataSeed, NOW, broken))
      .rejects.toThrow("Upload failed")
    expect(files.stored.size).toBe(0)
    expect((await workspaceOf(sql, userId)).groups).toHaveLength(1)
    await seedWorkspace(sql, userId, OPTIONS.dataSeed, NOW, files)
    expect((await workspaceOf(sql, userId)).groups).toHaveLength(
      1 + fakeWorkspace(OPTIONS.dataSeed).length,
    )
  })
})

Deno.test("two starter jobs give a visitor one set of sample groups", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "race@example.net")
    const [request] = await sql`SELECT id FROM starter_data_requests WHERE user_id = ${userId}`
    const event = {
      aggregateType: JOB_AGGREGATE,
      aggregateId: request.id,
      eventKind: STARTER_DATA_JOB,
    } as OutboxEvent
    const job = starterDataJob(sql, {
      sampleData: (id) => seedWorkspace(sql, id, OPTIONS.dataSeed, NOW),
    })
    // Hold the first group insert until both jobs are blocked. Without serialization both
    // have now counted the same single membership and will write the entire workspace.
    const jobs: Promise<void>[] = []
    try {
      await sql.begin(async (tx) => {
        await tx`LOCK TABLE groups IN SHARE MODE`
        jobs.push(job(event), job(event))
        const deadline = Date.now() + 15000
        while (Date.now() < deadline) {
          const waiting = await tx`
            SELECT pid FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
          `
          if (waiting.length === 2) return
          await tx`SELECT pg_stat_clear_snapshot(), pg_sleep(0.05)`
        }
        throw new Error("Both starter jobs must reach the lock before releasing the inserts")
      })
    } finally {
      await Promise.all(jobs)
    }
    const workspace = await workspaceOf(sql, userId)
    expect(workspace.groups.map((g) => g.name)).toEqual([
      "Personal",
      ...fakeWorkspace(OPTIONS.dataSeed).map((g) => g.name),
    ])
  })
})

Deno.test("a visitor who signs up to the demo gets sample groups once and opens the busy one", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const files = fakeFiles()
    await drainJobs(sql, OPTIONS.dataSeed, files)

    const sample = fakeWorkspace(OPTIONS.dataSeed)
    const owned = sample.find((group) => group.owner === "you")!
    const workspace = await workspaceOf(sql, userId)
    expect(workspace.groups).toEqual([
      // Their own first group, with the welcome note, then the sample groups.
      { name: "Personal", role: GroupRole.OWNER, notes: 1, tags: 0 },
      ...sample.map((group) => ({
        name: group.name,
        role: group.owner === "you"
          ? GroupRole.OWNER
          : group.members.find((m) => m.member === "you")!.role,
        notes: group.notes.length,
        tags: group.tags.length,
      })),
    ])
    expect(workspace.selected).toBe(owned.name)
    // The population's jobs ran too, and gave the fake people no sample groups.
    const population = FAKE_COUNTS.users + fakeDemoData(OPTIONS.dataSeed, NOW).groups.length
    expect((await count(sql)).groups).toBe(population + 1 + sample.length)
    // The sample groups' members are the population's fake people.
    const [{ members }] = await sql<{ members: number }[]>`
      SELECT COUNT(*)::int AS members FROM group_members m
      WHERE m.group_id IN (SELECT group_id FROM group_members WHERE user_id = ${userId})
        AND m.user_id <> ${userId}
    `
    // Everyone in the sample groups, owners included, but the visitor.
    const everyone = sample.reduce((sum, group) => sum + 1 + group.members.length, 0)
    expect(members).toBe(everyone - sample.length)
    const [{ invitations }] = await sql<{ invitations: number }[]>`
      SELECT COUNT(*)::int AS invitations FROM group_invitations i
      JOIN groups g ON g.id = i.group_id AND g.owner_user_id = ${userId}
    `
    expect(invitations).toBe(owned.invitations.length)
    // Someone else wrote the sample content, so the checklist starts unticked.
    const onboarding = await readOnboarding(sql, userId)
    expect(onboarding?.steps.noteCreated).toBe(false)
    expect(onboarding?.steps.memberInvited).toBe(false)
    const welcome = await sql`
      SELECT 1 FROM notes WHERE title = ${WELCOME_NOTE_TITLE} AND created_by_user_id = ${userId}
    `
    expect(welcome).toHaveLength(1)
    // The sample notes' files: stored, and on the notes of the visitor's groups.
    const attached = await sql<{ objectKey: string }[]>`
      SELECT a.object_key FROM note_attachments a JOIN notes n ON n.id = a.note_id
      WHERE n.group_id IN (SELECT group_id FROM group_members WHERE user_id = ${userId})
    `
    const sampleFiles = sample.flatMap((group) => group.notes.flatMap((note) => note.files ?? []))
    expect(sampleFiles.length).toBeGreaterThan(0)
    expect(attached.length).toBe(sampleFiles.length)
    expect([...files.stored.keys()].sort()).toEqual(attached.map((row) => row.objectKey).sort())

    // A retried job and a second sign-in add nothing.
    const before = await count(sql)
    await sql`UPDATE starter_data_requests SET done_at = NULL WHERE user_id = ${userId}`
    await sql`UPDATE outbox_events SET processed_at = NULL, available_at = now()`
    await drainJobs(sql)
    expect(await canSignIn(sql, "visitor@example.net", PASSWORD)).toBe(true)
    await drainJobs(sql)
    expect({ ...await count(sql), activeSessions: 0 }).toEqual({ ...before, activeSessions: 0 })
    const [{ files: after }] = await sql<{ files: number }[]>`
      SELECT COUNT(*)::int AS files FROM note_attachments
    `
    expect(after).toBe(attached.length)
  })
})

Deno.test("a visitor still gets the group they own when the population is of another day", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "late@example.net")
    // The sample groups of the next day's seed: few of its fake people have accounts today.
    const next = OPTIONS.dataSeed + 1
    await drainJobs(sql, next)

    const sample = fakeWorkspace(next)
    const owned = sample.find((group) => group.owner === "you")!
    // A group whose made-up owner has no account today is left out; the owned one never is.
    const today = new Set(fakePeople(OPTIONS.dataSeed).map((person) => person.email))
    const kept = sample.filter((group) =>
      group.owner === "you" || today.has(fakePeople(next)[group.owner].email)
    )
    expect(kept.length).toBeLessThan(sample.length)
    const workspace = await workspaceOf(sql, userId)
    expect(workspace.groups.map((group) => group.name)).toEqual([
      "Personal",
      ...kept.map((group) => group.name),
    ])
    expect(workspace.selected).toBe(owned.name)
  })
})

Deno.test("a visitor gets tags and notes in the group they own when its first member with an account today is a viewer or an editor", async () => {
  // Day 5's population and day 6's sample groups: a viewer is the first such member, who may not
  // write tags. Day 2's and day 3's: an editor, who may not invite.
  for (const today of [2, 5]) {
    await withSchema(async (sql) => {
      await seedDemo(new AppDbBase({ sql }), sql, { ...OPTIONS, dataSeed: today })
      const userId = await signUpVisitor(sql, "late@example.net")
      await drainJobs(sql, today + 1)

      const owned = fakeWorkspace(today + 1).find((group) => group.owner === "you")!
      const workspace = await workspaceOf(sql, userId)
      const group = workspace.groups.find((group) => group.name === owned.name)!
      expect(group.role).toBe(GroupRole.OWNER)
      expect(group.tags).toBe(owned.tags.length)
      expect(group.notes).toBeGreaterThanOrEqual(owned.notes.length)
    })
  }
})

Deno.test("the demo seed fails when sign-up refuses an account that does not exist", async () => {
  await withSchema(async (sql) => {
    // Longer than the password hasher takes, so sign-up answers `null` as for a taken address.
    const refused = { ...OPTIONS, adminPassword: "x".repeat(100_000) }

    await expect(seedDemo(new AppDbBase({ sql }), sql, refused)).rejects.toThrow(SeedRefusedError)

    expect((await count(sql)).users).toBe(0)
  })
})

Deno.test("the demo seed shows feedback, some new, some done by the administrator, one quotable", async () => {
  await withSchema(async (sql) => {
    await seedDemo(new AppDbBase({ sql }), sql, DEV_OPTIONS)
    const admin = await sql`SELECT id FROM users WHERE role = ${UserRole.ADMIN}`
    const rows = await sql<{ done: boolean; doneBy: number | null; mayQuote: boolean }[]>`
      SELECT done_at IS NOT NULL AS done, done_by AS "doneBy", may_quote AS "mayQuote"
      FROM feedback ORDER BY created_at DESC
    `
    expect(rows.length).toBe(FAKE_FEEDBACK.length)
    expect(rows.filter((row) => !row.done).length).toBeGreaterThan(0)
    expect(rows.filter((row) => row.done).map((row) => row.doneBy)).toEqual([
      admin[0].id,
      admin[0].id,
    ])
    expect(rows.filter((row) => row.mayQuote).length).toBe(1)
    expect(await sql`SELECT may_quote AS consent FROM feedback WHERE testimonial_approved`)
      .toEqual([{ consent: true }])
    // The quotable one is shown under its sender's own name.
    const names = await sql`
      SELECT f.quote_name AS "quoteName", u.first_name || ' ' || u.last_name AS name
      FROM feedback f JOIN users u ON u.id = f.user_id WHERE f.may_quote
    `
    expect(names[0].quoteName).toBe(names[0].name)

    // One done item shows a reply, already sent, and no mail waits for it.
    const replies = await sql`
      SELECT r.sent_by AS "sentBy", r.sent_at IS NOT NULL AS sent, f.done_at IS NOT NULL AS done
      FROM feedback_replies r JOIN feedback f ON f.id = r.feedback_id
    `
    expect(replies).toEqual([{ sentBy: admin[0].id, sent: true, done: true }])
    expect(await sql`SELECT id FROM outbox_events WHERE event_kind = 'feedback.reply-mail'`)
      .toEqual([])
  })
})

Deno.test("the development seed adds a draft and a scheduled post to the blog list, once, and the public demo seed adds neither (#1592)", async (t) => {
  const seedOptions = { pepper: DEV_OPTIONS.pepper, password: PASSWORD }
  await t.step(
    "development seed shows a draft and a scheduled post and queues the publish job",
    async () => {
      await withSchema(async (sql) => {
        await seedDatabase(sql, {
          dev: true,
          options: seedOptions,
          subscribers: SUBSCRIBERS,
          notes: NOTES_ON,
          now: NOW,
        })

        const blog = new PostgresBlogRepository(sql)
        const list = await blog.list({ status: null, query: `` })
        expect(list.counts.draft).toBe(1)
        expect(list.counts.scheduled).toBeGreaterThanOrEqual(1)
        expect(list.counts.published).toBeGreaterThan(0)

        const draft = list.posts.find((post) => post.status === `draft`)!
        expect(draft.slug).toBe(`draft-pricing-notes`)
        expect(draft.publishedAt).toBeNull()
        expect(draft.publishAt).toBeNull()

        const scheduled = list.posts.find((post) =>
          post.status === `scheduled` && post.slug === `scheduled-jobs-explained`
        )
        expect(scheduled).toBeDefined()
        expect(scheduled!.publishedAt).toBeNull()
        expect(new Date(scheduled!.publishAt!).getTime()).toBeGreaterThan(NOW.getTime())

        const jobs = await sql<{ id: string }[]>`
          SELECT id FROM outbox_events
          WHERE aggregate_type = ${JOB_AGGREGATE} AND aggregate_id = ${scheduled!.id}
            AND event_kind = ${BLOG_PUBLISH_JOB}
        `
        expect(jobs).toHaveLength(1)

        // Seeding again adds no duplicate draft or scheduled post.
        await seedDatabase(sql, {
          dev: true,
          options: seedOptions,
          subscribers: SUBSCRIBERS,
          notes: NOTES_ON,
          now: NOW,
        })
        const again = await blog.list({ status: null, query: `` })
        expect(again.counts).toEqual(list.counts)
      })
    },
  )

  await t.step("public demo seed adds neither the dev draft nor the scheduled post", async () => {
    await withSchema(async (sql) => {
      await seedDatabase(sql, {
        dev: false,
        options: seedOptions,
        subscribers: SUBSCRIBERS,
        notes: NOTES_ON,
        now: NOW,
      })

      const blog = new PostgresBlogRepository(sql)
      const list = await blog.list({ status: null, query: `` })
      expect(list.counts.draft).toBe(0)
      expect(list.posts.some((post) => post.slug === `scheduled-jobs-explained`)).toBe(false)
      expect(list.counts.published).toBeGreaterThan(0)
    })
  })
})
