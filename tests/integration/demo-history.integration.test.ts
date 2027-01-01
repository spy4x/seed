/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { postgresFakePayments } from "@server/billing/fake-payments.ts"
import {
  FAKE_COUNTS,
  fakeDemoData,
  fakeWorkspace,
  VIDEO_PERSON_INDEX,
} from "../../apps/worker/demo/fake-data.ts"
import { seedDemo, seedWorkspace } from "../../apps/worker/demo/seed.ts"
import { isDemoSeeded, resetDemo } from "../../apps/worker/demo/run.ts"
import { SessionStatus } from "@spy4x/server/sign-in"
import {
  BILLING_AUDIT_EVENTS,
  BillingStatus,
  findPlan,
  groupPlanId,
  PRO_PLAN_ID,
} from "@domain/billing"
import { readBillingGift } from "@server/billing/billing-gifts.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { AuthAuditEventType } from "@domain/identity"
import { DEFAULT_SUBSCRIBER_LIST } from "@domain/subscribers"
import { readAdminStats } from "@server/auth/admin-stats.ts"
import {
  listAdminBillingCustomers,
  readAdminBillingFigures,
  readAdminBillingRecord,
} from "@server/billing/admin-billing.ts"
import { readLastBackup } from "@server/jobs/admin-system.ts"
import {
  listAdminNewsletterSends,
  readAdminNewsletterStats,
} from "@server/subscribers/admin-newsletter.ts"
import {
  announceNotificationChange,
  listenForNotificationChanges,
} from "@server/notifications/notification-hint.ts"
import { NOTES_OFF, NOTES_ON } from "@server/notes/setup.ts"
import {
  count,
  DAY,
  DEV_OPTIONS,
  drainJobs,
  fakeFiles,
  NOW,
  OPTIONS,
  populatedOnce,
  signUpVisitor,
  SUBSCRIBERS,
  withSchema,
  workspaceOf,
} from "./demo.ts"
import { waitUntilBlockedBy } from "./wait-until-blocked.ts"
import { wipeDatabase } from "../../apps/worker/demo/wipe.ts"

/** The public demo's history, audit order, billing and notes switch (docs/demo.md), against a real Postgres. */

const withDemo = populatedOnce((sql) => seedDemo(sql, OPTIONS))
const withDevelopment = populatedOnce((sql) => seedDemo(sql, DEV_OPTIONS))

Deno.test("the demo disputes a group's paid invoice until the wipe", async () => {
  await withDemo(async (sql) => {
    expect(
      await sql`
      SELECT d.dispute_id FROM billing_disputes d
      WHERE d.status = 'needs_response' AND d.evidence_due_by > d.occurred_at
        AND EXISTS (
          SELECT 1 FROM billing_invoices i
          JOIN subscriptions s ON s.provider_subscription_id = i.subscription_id
          JOIN billing_customers b ON b.group_id = s.group_id
          WHERE d.payment_intent_id = 'pi_fake_' || i.subscription_id
            AND d.customer_id = b.provider_customer_id AND d.charged_at = i.occurred_at
            AND (d.disputed_amount, d.disputed_currency, d.disputed_decimals) =
              (i.amount, i.currency, i.decimals)
        )
    `,
    ).toHaveLength(1)
    expect(await sql`SELECT 1 FROM outbox_events WHERE event_kind = 'billing.dispute-alert'`)
      .toHaveLength(0)
    await wipeDatabase(sql)
    expect(await sql`SELECT * FROM billing_disputes`).toHaveLength(0)
  })
})

Deno.test("the demo seed gives each successful payment a receipt until the wipe", async () => {
  await withDemo(async (sql) => {
    const receipts = await sql`
      SELECT i.invoice_id FROM billing_events e
      JOIN billing_invoices i ON i.event_id = e.id AND i.occurred_at = e.received_at
      JOIN subscriptions s ON s.provider_subscription_id = i.subscription_id
        AND s.provider_customer_id = i.customer_id
      WHERE e.event_type = 4 AND i.amount > 0
    `
    expect(receipts.length).toBeGreaterThan(0)
    expect(await sql`SELECT 1 FROM billing_events WHERE event_type = 4`).toHaveLength(
      receipts.length,
    )
    await wipeDatabase(sql)
    expect(await sql`SELECT 1 FROM billing_invoices`).toHaveLength(0)
  })
})

Deno.test("everyone in the demo with two-factor on has ten stored recovery codes", async () => {
  await withDemo(async (sql) => {
    const rows = await sql<{ hashes: string[] }[]>`
      SELECT recovery_code_hashes AS hashes FROM user_totp
    `
    expect(rows.length).toBeGreaterThan(0)
    for (const { hashes } of rows) {
      expect(hashes.filter((hash) => /^[0-9a-f]{64}$/.test(hash))).toHaveLength(10)
    }
    expect(new Set(rows.flatMap(({ hashes }) => hashes)).size).toBe(rows.length * 10)
  })
})

Deno.test("the demo seed's history fills the admin panel's screens", async (t) => {
  await withDemo(async (sql) => {
    await t.step(
      "the seed spreads sign-ups and activity over the dashboard's 30 days",
      async () => {
        const stats = await readAdminStats(sql, NOW)
        expect(stats.people).toBe(FAKE_COUNTS.users)
        // Not everyone joined today: sign-ups fall on most days, and only some in the window.
        const signUpDays = stats.signUpsPerDay.filter((day) => day.count > 0)
        expect(signUpDays.length).toBeGreaterThanOrEqual(15)
        const signUps = stats.signUpsPerDay.reduce((sum, day) => sum + day.count, 0)
        expect(signUps).toBeLessThan(FAKE_COUNTS.users * 0.75)
        // Someone is active every past day, and today is no spike of the whole population. Today
        // is the UTC day so far: empty just after midnight, about a full day's activity late.
        expect(stats.activePerDay.slice(0, -1).every((day) => day.count > 0)).toBe(true)
        expect(stats.activeToday.current).toBeLessThan(FAKE_COUNTS.users * 0.75)
        expect(stats.blocked).toBe(2)
      },
    )

    await t.step(
      "the seed's billing has paying customers, one past due, one cancelled and trials",
      async () => {
        const figures = await readAdminBillingFigures(sql, NOW)
        expect(figures.paying).toBe(7)
        expect(figures.pastDue).toBe(1)
        expect(figures.trials).toBe(2)
        expect(figures.ending).toBe(1)
        expect(figures.monthlyRevenue).toHaveLength(1)
        expect(figures.monthlyRevenue[0].amount).toBeGreaterThan(0)
        expect(figures.lastEventAt).not.toBeNull()
        const cancelled = await listAdminBillingCustomers(
          sql,
          { query: "", status: "cancelled", page: 1 },
          25,
        )
        expect(cancelled.total).toBe(1)
        // The dashboard's Retention section shows a group that started paying this week and the
        // cancelled one.
        const groups = (await readAdminStats(sql, NOW)).groupActivity!
        expect(groups.paying).toBe(7)
        expect(groups.newPaying.current).toBe(1)
        expect(groups.cancelled.current).toBe(1)
        // Its Retention table falls from week to week, in every row with a number.
        const ended = groups.cohorts.map((row) => ({
          ...row,
          active: row.active.filter((count) => count !== null),
        })).filter((row) => row.active.length > 0)
        expect(ended.length).toBeGreaterThan(0)
        expect(ended.filter((row) =>
          row.groups < 6 || row.active.at(-1) === 0 ||
          row.active.some((count, i) => count >= (row.active[i - 1] ?? row.groups))
        )).toEqual([])
        // Every provider id is marked as fake.
        const ids = await sql<{ id: string }[]>`
        SELECT provider_subscription_id AS id FROM subscriptions
        UNION ALL SELECT provider_customer_id FROM billing_customers
        UNION ALL SELECT id FROM billing_events
      `
        expect(ids.every(({ id }) => /^(sub|cus|evt)_fake[0-9a-f]+$/.test(id))).toBe(true)
      },
    )

    await t.step("the newsletter grows over time and has three sent issues", async () => {
      const stats = await readAdminNewsletterStats(sql, DEFAULT_SUBSCRIBER_LIST, NOW)
      expect(stats.confirmed).toBe(FAKE_COUNTS.subscribers)
      expect(stats.issues).toBe(3)
      const sizes = stats.subscribersPerDay.map((day) => day.count)
      expect(sizes[0]).toBeLessThan(sizes[sizes.length - 1])
      const sends = await listAdminNewsletterSends(sql, DEFAULT_SUBSCRIBER_LIST, 10)
      expect(sends).toHaveLength(3)
      for (const send of sends) {
        expect(send.completedAt).not.toBeNull()
        expect(send.sent).toBeGreaterThan(0)
      }
      // Older issues went to fewer people.
      expect(sends[0].recipients!).toBeGreaterThan(sends[2].recipients!)
    })

    await t.step(
      "the video's person has two sessions: Firefox on Windows and Safari on iPhone",
      async () => {
        const claire = fakeDemoData(OPTIONS.dataSeed, NOW).users[VIDEO_PERSON_INDEX]

        const sessions = await sql<{ deviceName: string }[]>`
        SELECT s.device_name FROM auth_sessions s
        JOIN auth_keys k ON k.user_id = s.user_id AND k.subject = ${claire.email}
        WHERE s.status = ${SessionStatus.Active}
        ORDER BY s.device_name
      `
        expect(claire.email).toBe("claire.hartley@example.com")
        expect(sessions.map((s) => s.deviceName)).toEqual([
          "Firefox on Windows",
          "Safari on iPhone",
        ])
      },
    )
  })
})

/**
 * How many rows have an earlier time than the row with the id before theirs: in `audit_events`
 * within each group, whose feeds sort by id, and in `auth_audits` across the table.
 */
async function outOfOrder(
  sql: postgres.Sql,
  table: "audit_events" | "auth_audits",
): Promise<number> {
  const scope = table === "audit_events" ? sql`PARTITION BY group_id` : sql``
  const [{ rows }] = await sql<{ rows: number }[]>`
    SELECT COUNT(*)::int AS rows FROM (
      SELECT created_at < lag(created_at) OVER (${scope} ORDER BY id) AS back FROM ${sql(table)}
    ) t WHERE back
  `
  return rows
}

Deno.test("the demo seed publishes both histories together and keeps concurrent audit ids", async () => {
  await withSchema(async (sql) => {
    const visitor = await signUpVisitor(sql, "visitor@example.net")
    const visible = () =>
      sql`
      SELECT (SELECT count(*) FROM audit_events) AS activity,
             (SELECT count(*) FROM auth_audits) AS sign_ins
    `
    const before = await visible()
    const { seed, during, published } = await sql.begin(async (tx) => {
      // Stop the seed after it writes both histories, before it orders them.
      await tx`LOCK TABLE search_counts IN SHARE MODE`
      const [{ pid }] = await tx`SELECT pg_backend_pid() AS pid`
      const seed = seedDemo(sql, OPTIONS)
      // The seed writes for about 30 s before it meets the lock when the CI host is busy.
      await waitUntilBlockedBy(sql, pid, seed, 120)
      const during = await visible()

      // These older rows would move to the front if the seed sorted them too.
      const [activity] = await tx`
        INSERT INTO audit_events (event_kind, created_at)
        VALUES ('visitor.action', '2000-01-01') RETURNING id
      `
      const [signIn] = await tx`
        INSERT INTO auth_audits (user_id, event_type, created_at)
        VALUES (${visitor}, ${AuthAuditEventType.SIGNED_IN}, '2000-01-01') RETURNING id
      `
      return { seed, during, published: { activity, signIn } }
    })
    expect(await seed).toBe(true)
    expect(during).toEqual(before)
    const [activity] = await sql`SELECT id FROM audit_events WHERE event_kind = 'visitor.action'`
    const [signIn] = await sql`
      SELECT id FROM auth_audits WHERE user_id = ${visitor} AND created_at = '2000-01-01'
    `
    expect({ activity, signIn }).toEqual(published)
  })
})

Deno.test("a failed demo seed leaves neither audit history behind", async () => {
  await withSchema(async (sql) => {
    await sql`ALTER TABLE search_counts ADD CONSTRAINT refuse_search CHECK (false)`
    await expect(seedDemo(sql, OPTIONS)).rejects.toThrow("refuse_search")
    expect(await sql`SELECT id FROM audit_events LIMIT 1`).toHaveLength(0)
    expect(await sql`SELECT id FROM auth_audits LIMIT 1`).toHaveLength(0)
  })
})

Deno.test("the seeds' audit rows are never after now and have ids in the order of their times", async () => {
  // A Friday that passed, and the Tuesday that dated a GitHub link 50 minutes after now.
  for (const now of [new Date("2026-10-23T12:00:00Z"), new Date("2026-10-27T18:25:59Z")]) {
    await withSchema(async (sql) => {
      await seedDemo(sql, { ...DEV_OPTIONS, now })
      for (const table of ["audit_events", "auth_audits"]) {
        const [{ latest }] = await sql<{ latest: Date }[]>`
          SELECT max(created_at) AS latest FROM ${sql(table)}
        `
        expect(latest.getTime()).toBeLessThanOrEqual(now.getTime())
      }
      await signUpVisitor(sql, "visitor@example.net")
      await drainJobs(sql)

      // Feeds and billing histories sort by id: a row out of order would jump back in time.
      expect(await outOfOrder(sql, "audit_events")).toBe(0)
      expect(await outOfOrder(sql, "auth_audits")).toBe(0)
    })
  }
})

Deno.test("the development billing provider tells the seeded customers' payments", async () => {
  await withDevelopment(async (sql) => {
    const payments = postgresFakePayments(sql)
    const subscriptions = await sql<{
      id: string
      status: BillingStatus
      quantity: number
      currentPeriodEnd: Date
      pastDueSince: Date | null
    }[]>`
      SELECT provider_subscription_id AS id, status, quantity, current_period_end, past_due_since
      FROM subscriptions
    `
    const month = 30 * 24 * 60 * 60_000
    const PRO = findPlan(PRO_PLAN_ID)!
    for (const subscription of subscriptions) {
      const payment = await payments(subscription.id)
      if (subscription.status === BillingStatus.Trialing) {
        expect(payment).toBeNull()
        continue
      }
      // The plan's price, for every seat of a per-member plan, at the start of the period paid for.
      expect(payment!.amount).toBe(PRO.amount * (PRO.perSeat ? subscription.quantity : 1))
      const due = subscription.pastDueSince ?? subscription.currentPeriodEnd
      expect(payment!.paidAt.getTime()).toBe(due.getTime() - month)
    }
    const [{ groupId }] = await sql<{ groupId: string }[]>`
      SELECT substring(a.identifier from 'group:([^ ]+)') AS group_id
      FROM auth_audits a WHERE a.event_type = ${BILLING_AUDIT_EVENTS.paymentRefunded}
    `
    const [refunded] = await sql<{ id: string }[]>`
      SELECT provider_subscription_id AS id FROM subscriptions WHERE group_id = ${groupId}
    `
    expect((await payments(refunded.id))!.refunded).toBe(true)
    const others = subscriptions.filter((s) =>
      s.id !== refunded.id && s.status !== BillingStatus.Trialing
    )
    for (const other of others) expect((await payments(other.id))!.refunded).toBe(false)
  })
})

Deno.test("the development seed adds the operator's refund, blocks and a recent backup", async () => {
  await withDevelopment(async (sql) => {
    const [{ groupId }] = await sql<{ groupId: string }[]>`
      SELECT substring(a.identifier from 'group:([^ ]+)') AS group_id
      FROM auth_audits a WHERE a.event_type = ${BILLING_AUDIT_EVENTS.paymentRefunded}
    `
    const record = await readAdminBillingRecord(sql, groupId)
    const refund = record!.history.find((entry) =>
      entry.event === BILLING_AUDIT_EVENTS.paymentRefunded
    )
    expect(refund?.operator).toBe("Emma Walsh")
    // The refund gives back the payment the development provider reports, in the plan's currency.
    const [{ id }] = await sql<{ id: string }[]>`
      SELECT provider_subscription_id AS id FROM subscriptions WHERE group_id = ${groupId}
    `
    const paid = await postgresFakePayments(sql)(id)
    expect(refund?.amount).toMatchObject({
      amount: paid!.amount,
      currency: findPlan(PRO_PLAN_ID)!.currency,
    })
    const blocks = await sql`
      SELECT 1 FROM auth_audits WHERE event_type = ${AuthAuditEventType.USER_BLOCKED}
    `
    expect(blocks).toHaveLength(2)
    const backup = await readLastBackup(sql)
    expect(NOW.getTime() - backup!.getTime()).toBeLessThan(24 * 60 * 60_000)
  })
})

Deno.test("the development seed gives a group whose plan ended Pro free, on its record and its plan", async () => {
  await withDevelopment(async (sql) => {
    const [gift] = await sql<{ groupId: string; givenBy: number }[]>`
      SELECT group_id, given_by FROM billing_gifts
    `
    const gifted = await readBillingGift(sql, gift.groupId, NOW)
    expect(gifted).toMatchObject({ planId: PRO_PLAN_ID, givenBy: "Emma Walsh" })
    const billing = new PostgresBillingRepository(sql)
    expect((await billing.get(gift.groupId))?.status).toBe(BillingStatus.Canceled)
    expect(await groupPlanId(billing, gift.groupId, NOW, 0)).toBe(PRO_PLAN_ID)
    const record = await readAdminBillingRecord(sql, gift.groupId)
    expect(record!.history.find((entry) => entry.event === BILLING_AUDIT_EVENTS.planGiven))
      .toMatchObject({ operator: "Emma Walsh", note: gifted!.reason })
  })
})

Deno.test("a visitor's sample groups have notes by several people on different days", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "visitor@example.net")
    await drainJobs(sql)

    const groups = await sql<{ authors: number; days: number }[]>`
      SELECT
        COUNT(DISTINCT e.actor_user_id)::int AS authors,
        (EXTRACT(EPOCH FROM max(e.created_at) - min(e.created_at)) / 86400)::float8 AS days
      FROM audit_events e JOIN group_members m ON m.group_id = e.group_id AND m.user_id = ${userId}
      JOIN groups g ON g.id = e.group_id
      WHERE g.name <> 'Personal' AND e.event_kind = 'note.created'
      GROUP BY e.group_id
    `
    expect(groups.length).toBeGreaterThan(0)
    for (const group of groups) {
      expect(group.authors).toBeGreaterThanOrEqual(2)
      expect(group.days).toBeGreaterThan(1)
    }
  })
})

/** The rows of the notes example: notes, tags, their links, attachments and imports, and audits. */
async function notesRows(sql: postgres.Sql) {
  const [row] = await sql<
    {
      notes: number
      tags: number
      noteTags: number
      attachments: number
      imports: number
      audits: number
    }[]
  >`
    SELECT
      (SELECT COUNT(*)::int FROM notes) AS notes,
      (SELECT COUNT(*)::int FROM tags) AS tags,
      (SELECT COUNT(*)::int FROM note_tags) AS note_tags,
      (SELECT COUNT(*)::int FROM note_attachments) AS attachments,
      (SELECT COUNT(*)::int FROM imports) AS imports,
      (SELECT COUNT(*)::int FROM audit_events
        WHERE event_kind LIKE 'note.%' OR event_kind LIKE 'tag.%')
        AS audits
  `
  return row
}

const NO_NOTES = { notes: 0, tags: 0, noteTags: 0, attachments: 0, imports: 0, audits: 0 }

Deno.test("with notes off, the demo seed writes every person and group but no notes, tags or attachments", async () => {
  await withSchema(async (sql) => {
    expect(await seedDemo(sql, { ...DEV_OPTIONS, notes: NOTES_OFF })).toBe(true)

    expect(await notesRows(sql)).toEqual(NO_NOTES)
    const counts = await count(sql)
    // The fake people and the administrator.
    expect(counts.users).toBe(FAKE_COUNTS.users + 1)
    expect(counts.groups).toBeGreaterThan(FAKE_COUNTS.users)
    expect(counts.invitations).toBeGreaterThan(0)
    // Every starter-data request is closed, so the job writes no welcome note later.
    expect(await sql`SELECT 1 FROM starter_data_requests WHERE done_at IS NULL`).toHaveLength(0)
    // The imported group's import counts nothing it does not hold.
    const [imported] = await sql<{ details: { notes: number; tags: number; count: number } }[]>`
      SELECT details FROM audit_events WHERE event_kind = 'group.imported'
    `
    expect(imported.details).toEqual({ notes: 0, tags: 0, count: 0 })
  })
})

Deno.test("with notes off, a visitor's sample groups have members but no notes, tags or files", async () => {
  await withSchema(async (sql) => {
    await seedDemo(sql, { ...OPTIONS, notes: NOTES_OFF })
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const files = fakeFiles()

    await seedWorkspace(sql, userId, OPTIONS.dataSeed, new Date(), files, NOTES_OFF)

    const { groups } = await workspaceOf(sql, userId)
    // The visitor's own first group and the three sample groups.
    expect(groups).toHaveLength(fakeWorkspace(OPTIONS.dataSeed).length + 1)
    const [{ members }] = await sql<{ members: number }[]>`
      SELECT COUNT(*)::int AS members FROM group_members
      WHERE group_id IN (SELECT group_id FROM group_members WHERE user_id = ${userId})
    `
    expect(members).toBeGreaterThan(groups.length)
    expect(await notesRows(sql)).toEqual(NO_NOTES)
    expect(files.stored.size).toBe(0)
  })
})

Deno.test("with notes off, the reset wipes yesterday's notes and seeds the demo without any", async () => {
  await withSchema(async (sql) => {
    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null, notes: NOTES_ON }, DAY)
    expect((await notesRows(sql)).notes).toBeGreaterThan(0)

    await resetDemo(sql, { subscribers: SUBSCRIBERS, admins: null, notes: NOTES_OFF }, DAY)

    expect(await isDemoSeeded(sql, DAY)).toBe(true)
    expect(await notesRows(sql)).toEqual(NO_NOTES)
    expect((await count(sql)).users).toBe(FAKE_COUNTS.users)
  })
})

Deno.test("a group's first log row is dated when the group was made: hours or weeks back in the demo, now for a visitor's sample groups", async () => {
  await withDemo(async (sql) => {
    const userId = await signUpVisitor(sql, "visitor@example.net")
    await drainJobs(sql)

    /** Each group's creation time, import time and its creation or import log row's time. */
    const firstRows = (where: postgres.PendingQuery<postgres.Row[]>) =>
      sql<{ name: string; created: Date; imported: Date | null; logged: Date }[]>`
        SELECT g.name, g.created_at AS created, g.imported_at AS imported, a.created_at AS logged
        FROM groups g JOIN audit_events a ON a.group_id = g.id
          AND a.event_kind IN ('group.created', 'group.imported')
        WHERE ${where}
      `
    // The fake data makes every demo group at least two hours ago.
    const hour = 60 * 60_000
    const demo = await firstRows(
      sql`g.name IN ${sql(fakeDemoData(OPTIONS.dataSeed, NOW).groups.map((g) => g.name))}
        AND g.id NOT IN (SELECT group_id FROM group_members WHERE user_id = ${userId})`,
    )
    expect(demo.length).toBeGreaterThan(0)
    expect(demo.some((group) => group.imported !== null)).toBe(true)
    for (const group of demo) {
      expect(group.logged).toEqual(group.created)
      if (group.imported) expect(group.imported).toEqual(group.created)
      expect(Date.now() - group.created.valueOf()).toBeGreaterThan(hour)
    }
    const sample = await firstRows(sql`g.name <> 'Personal' AND g.id IN (
      SELECT group_id FROM group_members WHERE user_id = ${userId}
    )`)
    expect(sample).toHaveLength(fakeWorkspace(OPTIONS.dataSeed).length)
    for (const group of sample) {
      expect({
        name: group.name,
        apart: Math.abs(group.logged.valueOf() - group.created.valueOf()) < 1_000,
      })
        .toEqual({ name: group.name, apart: true })
      expect(Date.now() - group.created.valueOf()).toBeLessThan(60_000)
    }
  })
})

Deno.test("the sample groups tell the person's open pages once, after the write is saved", async () => {
  await withSchema(async (sql) => {
    await seedDemo(sql, OPTIONS)
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const markerId = userId + 1_000_000
    const told: Promise<number>[] = []
    let markers = 0
    // Other runs share the database's channels, so only this visitor and the marker count.
    const stop = await listenForNotificationChanges(sql, (change) => {
      if (change.userId === markerId) markers++
      if (change.userId !== userId) return
      told.push(workspaceOf(sql, userId).then(({ groups }) => groups.length))
    }, () => {})
    /** Postgres delivers in order: once the marker is here, everything before it is too. */
    const delivered = async () => {
      const wanted = markers + 1
      await announceNotificationChange(sql, markerId)
      const until = Date.now() + 10_000
      while (markers < wanted && Date.now() < until) await new Promise((r) => setTimeout(r, 10))
      expect(markers).toBe(wanted)
    }
    try {
      const broken = {
        put: () => Promise.reject(new Error("storage is down")),
        delete: () => Promise.resolve(),
      }
      await expect(seedWorkspace(sql, userId, OPTIONS.dataSeed, new Date(), broken))
        .rejects.toThrow("storage is down")
      await delivered()
      expect(told).toEqual([])

      await seedWorkspace(sql, userId, OPTIONS.dataSeed, new Date(), fakeFiles())
      await delivered()
      expect(await Promise.all(told))
        .toEqual([fakeWorkspace(OPTIONS.dataSeed).length + 1])
    } finally {
      await stop()
    }
  })
})

Deno.test("a sample group write that fails halfway leaves nothing, and the next try writes it all", async () => {
  await withSchema(async (sql) => {
    await seedDemo(sql, OPTIONS)
    const userId = await signUpVisitor(sql, "visitor@example.net")
    const broken = { ...fakeFiles(), put: () => Promise.reject(new Error("storage is down")) }

    await expect(seedWorkspace(sql, userId, OPTIONS.dataSeed, new Date(), broken))
      .rejects.toThrow("storage is down")
    expect((await workspaceOf(sql, userId)).groups).toHaveLength(1)

    await seedWorkspace(sql, userId, OPTIONS.dataSeed, new Date(), fakeFiles())
    expect((await workspaceOf(sql, userId)).groups)
      .toHaveLength(fakeWorkspace(OPTIONS.dataSeed).length + 1)
  })
})
