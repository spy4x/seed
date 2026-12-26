/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import {
  BILLING_AUDIT_EVENTS,
  billingAuditIdentifier,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { claimAdminBillingAction, readAdminBillingRecord } from "@server/billing/admin-billing.ts"
import {
  BillingGiftOutcome,
  endBillingGift,
  GIFT_ENDING_MAIL_JOB,
  giveBillingGift,
} from "@server/billing/billing-gifts.ts"
import { giftEndingMailJob, giftEndingsJob } from "@server/jobs/billing-notice-mail.ts"
import type { JobHandler } from "@server/jobs/jobs.ts"
import { AdminJobActionOutcome, UserRole } from "@domain/identity"
import { runJobNow } from "@server/jobs/admin-jobs.ts"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { capturingLogger, loggingProcessor } from "./job-logs.ts"
import { insertUser, operatorUser, planStamps, team, withSchema } from "./group-team.ts"
import { TEST_PLANS } from "../../libs/domain/billing/test-plans.ts"

/**
 * The daily gift endings job against a real Postgres built from schema.sql: the mail seven
 * days before a gift ends, queued once per gift, and the one "gift expired" audit row on the
 * owner's trail when the end date passes, whichever path closes the gift.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-10-17T12:00:00.000Z`)
const DAY = 24 * 60 * 60 * 1000
const BRAND = { webAppUrl: `http://app.localhost` }

/** Gives the group a gift a month ago that ends `endsIn` ms from {@link NOW}, or never. */
async function gift(sql: postgres.Sql, groupId: string, endsIn: number | null): Promise<string> {
  const id = uuidV7()
  const givenBy = await insertUser(sql)
  await sql`
    INSERT INTO billing_gifts (id, group_id, plan_id, reason, given_by, given_at, ends_at)
    VALUES (
      ${id}, ${groupId}, ${PRO_PLAN_ID}, 'a partner', ${givenBy}, ${new Date(
    NOW.getTime() - 30 * DAY,
  )},
      ${endsIn === null ? null : new Date(NOW.getTime() + endsIn)}
    )
  `
  return id
}

/** The gift mails queued, as kind, group and version. */
const queued = (sql: postgres.Sql) =>
  sql<{ aggregateId: string; aggregateVersion: string }[]>`
    SELECT aggregate_id, aggregate_version::text FROM outbox_events
    WHERE event_kind = ${GIFT_ENDING_MAIL_JOB}
    ORDER BY aggregate_version
  `

/** The "gift expired" rows, oldest first. */
const expiredAudits = (sql: postgres.Sql) =>
  sql<{ userId: number; identifier: string; ip: string | null }[]>`
    SELECT user_id, identifier, ip FROM auth_audits
    WHERE event_type = ${BILLING_AUDIT_EVENTS.giftExpired}
    ORDER BY id
  `

/** Gives the owner a proven address. */
async function prove(sql: postgres.Sql, userId: number, email: string) {
  await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${userId})`
  await sql`
    INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
    VALUES (${userId}, 'password', ${email}, ${email}, 'hash', ${NOW})
  `
}

/** A sender that keeps what it sends, or fails every send. */
function recorder(ok = true) {
  const sent: EmailMessage[] = []
  const sender = {
    send(message: EmailMessage) {
      sent.push(message)
      return Promise.resolve(ok ? { ok: true as const, id: `1` } : { ok: false as const })
    },
  } as unknown as EmailSender
  return { sent, sender }
}

const daily = (sql: postgres.Sql, now = NOW) =>
  giftEndingsJob({ sql, now: () => now })(
    {} as Parameters<JobHandler>[0],
  )

const mailEvent = (groupId: string, version: string) =>
  ({ aggregateId: groupId, aggregateVersion: version }) as Parameters<JobHandler>[0]

Deno.test(`gift endings: a gift with no end date is never warned, audited or closed`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    await gift(sql, groupId, null)
    const before = await planStamps(sql, groupId)
    await daily(sql)
    await daily(sql, new Date(NOW.getTime() + 3650 * DAY))
    expect(await queued(sql)).toEqual([])
    expect(await expiredAudits(sql)).toEqual([])
    expect(await planStamps(sql, groupId)).toEqual(before)
  })
})

Deno.test(`gift endings: a gift is warned once it ends within 7 days, never twice, and its plan stays until then`, async () => {
  await withSchema(async (sql) => {
    const far = await team(sql)
    const week = await team(sql)
    const soon = await team(sql)
    await gift(sql, far.groupId, 8 * DAY)
    await gift(sql, week.groupId, 7 * DAY)
    await gift(sql, soon.groupId, 3 * DAY)
    const before = await planStamps(sql, soon.groupId)

    await daily(sql)
    expect(await planStamps(sql, soon.groupId)).toEqual(before)
    expect(await queued(sql)).toEqual([
      { aggregateId: soon.groupId, aggregateVersion: String(NOW.getTime() + 3 * DAY) },
      { aggregateId: week.groupId, aggregateVersion: String(NOW.getTime() + 7 * DAY) },
    ])
    const marks = await sql<{ groupId: string; endWarnedAt: Date | null }[]>`
      SELECT group_id, end_warned_at FROM billing_gifts
    `
    expect(Object.fromEntries(marks.map((row) => [row.groupId, row.endWarnedAt]))).toEqual({
      [far.groupId]: null,
      [week.groupId]: NOW,
      [soon.groupId]: NOW,
    })

    // The nightly cleanup removes the finished rows; the mark still says the gift was warned.
    await sql`DELETE FROM outbox_events WHERE event_kind = ${GIFT_ENDING_MAIL_JOB}`
    await daily(sql, new Date(NOW.getTime() + DAY))
    expect(await queued(sql)).toEqual([
      { aggregateId: far.groupId, aggregateVersion: String(NOW.getTime() + 8 * DAY) },
    ])
  })
})

Deno.test(`gift endings: a gift an operator ended, or one in a trashed group, gets no mail, and the trashed one is still closed as a plan change`, async () => {
  await withSchema(async (sql) => {
    const ended = await team(sql)
    const trashed = await team(sql)
    await gift(sql, ended.groupId, 3 * DAY)
    await gift(sql, trashed.groupId, 3 * DAY)
    await sql`UPDATE billing_gifts SET ended_at = ${NOW} WHERE group_id = ${ended.groupId}`
    await sql`UPDATE groups SET deleted_at = ${NOW} WHERE id = ${trashed.groupId}`
    const before = await planStamps(sql, trashed.groupId)

    await daily(sql)
    expect(await queued(sql)).toEqual([])
    await daily(sql, new Date(NOW.getTime() + 4 * DAY))
    // The trashed group's gift is still closed, audited and announced as a plan change by its
    // owner; the operator's one has its own row.
    expect((await expiredAudits(sql)).map((row) => row.userId)).toEqual([trashed.owner])
    expect(await planStamps(sql, trashed.groupId)).toEqual({
      sequence: before.sequence + 1,
      actors: [trashed.owner],
    })
  })
})

Deno.test(`gift endings: the mail names the end date and the plan, once, to the owner`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    await prove(sql, owner, `owner@example.com`)
    await gift(sql, groupId, 3 * DAY)
    await daily(sql)
    // #2635: Run now on a waiting retry must keep the date of the gift.
    const op = await operatorUser(sql, UserRole.OPERATOR)
    const [{ id }] = await sql<{ id: string }[]>`
      UPDATE outbox_events SET available_at = now() + interval '1 day', attempt_count = 1
      WHERE event_kind = ${GIFT_ENDING_MAIL_JOB} RETURNING id
    `
    const runNow = () => sql.begin((tx) => runJobNow(tx, id, op, null))
    expect(await Promise.all([runNow(), runNow()])).toEqual([
      AdminJobActionOutcome.Done,
      AdminJobActionOutcome.Done,
    ])
    expect(await queued(sql)).toEqual([
      { aggregateId: groupId, aggregateVersion: String(NOW.getTime() + 3 * DAY) },
    ])
    const { sent, sender } = recorder()
    const processor = loggingProcessor(
      sql,
      { store: createPostgresAuthStore(sql), sender, brand: BRAND, log: () => {} },
      capturingLogger().log,
      [{
        kind: GIFT_ENDING_MAIL_JOB,
        label: `Gift ending email`,
        handler: ({ mail }) =>
          giftEndingMailJob({ sql, ...mail, now: () => NOW, plans: TEST_PLANS }),
      }],
    )

    expect((await processor.drainOnce()).failed).toBe(0)
    expect(sent.map((message) => [message.to, message.subject])).toEqual([
      [`owner@example.com`, `Your free Pro plan ends on October 20, 2026`],
    ])
    expect(sent[0].text).toContain(`the free plan, unless you subscribe`)
    expect(sent[0].text).toContain(`http://app.localhost/groups/${groupId}/billing`)
  })
})

Deno.test(`gift endings: the mail is not sent when the gift ended, or ends on another date, before it ran`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    await prove(sql, owner, `owner@example.com`)
    await gift(sql, groupId, 3 * DAY)
    await daily(sql)
    const [row] = await queued(sql)
    const { sent, sender } = recorder()
    const mail = giftEndingMailJob({ sql, sender, brand: BRAND, log: () => {}, now: () => NOW })

    // Ended and given again, to a later date: the queued mail names a date no gift ends on.
    await sql`UPDATE billing_gifts SET ended_at = ${NOW} WHERE group_id = ${groupId}`
    await gift(sql, groupId, 5 * DAY)
    await mail(mailEvent(groupId, row.aggregateVersion))
    await sql`UPDATE billing_gifts SET ended_at = ${NOW} WHERE group_id = ${groupId}`
    await mail(mailEvent(groupId, String(NOW.getTime() + 5 * DAY)))
    expect(sent).toEqual([])
  })
})

Deno.test(`gift endings: a failed send throws so the job is retried, and no address is logged`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    await gift(sql, groupId, 3 * DAY)
    const version = String(NOW.getTime() + 3 * DAY)
    const lines: string[] = []
    const log = (line: string) => lines.push(line)

    // No proven address: nothing is sent, and the line names no address.
    const unproven = recorder()
    await giftEndingMailJob({ sql, sender: unproven.sender, brand: BRAND, log, now: () => NOW })(
      mailEvent(groupId, version),
    )
    expect(unproven.sent).toEqual([])
    // Mail off: nothing is sent; the worker says so once at start-up.
    await giftEndingMailJob({ sql, sender: null, brand: BRAND, log, now: () => NOW })(
      mailEvent(groupId, version),
    )

    await prove(sql, owner, `owner@example.com`)
    const failing = recorder(false)
    await expect(
      giftEndingMailJob({ sql, sender: failing.sender, brand: BRAND, log, now: () => NOW })(
        mailEvent(groupId, version),
      ),
    ).rejects.toThrow(`gift ending mail not sent`)
    expect(lines).toHaveLength(2)
    for (const line of lines) expect(line).not.toContain(`@`)
  })
})

Deno.test(`gift endings: a gift past its end date is closed at that date with one audit row and one plan change, once`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const id = await gift(sql, groupId, -DAY)
    const endsAt = new Date(NOW.getTime() - DAY)
    const { sequence } = await planStamps(sql, groupId)

    await daily(sql)
    await daily(sql)
    expect(await planStamps(sql, groupId)).toEqual({ sequence: sequence + 1, actors: [owner] })
    const [row] = await sql`SELECT ended_at, ended_by FROM billing_gifts WHERE id = ${id}`
    expect(row).toEqual({ endedAt: endsAt, endedBy: null })
    expect(await expiredAudits(sql)).toEqual([{
      userId: owner,
      identifier: billingAuditIdentifier({
        groupId,
        objectId: id,
        until: endsAt.toISOString(),
        note: ``,
      }),
      ip: null,
    }])
    // An expired gift is never warned.
    expect(await queued(sql)).toEqual([])
  })
})

Deno.test(`gift endings: a new gift closes an expired one with its audit row, and the job adds none`, async () => {
  await withSchema(async (sql) => {
    const { groupId, owner } = await team(sql)
    const old = await gift(sql, groupId, -DAY)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const idempotencyKey = uuidV7()
    await claimAdminBillingAction(sql, {
      idempotencyKey,
      action: `gift`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    })
    const { sequence } = await planStamps(sql, groupId)

    expect(
      await giveBillingGift(sql, {
        idempotencyKey,
        groupId,
        operatorId: operator,
        minRole: UserRole.SUPERVISOR,
        now: NOW,
        ip: null,
        userAgent: null,
        planId: PRO_PLAN_ID,
        reason: `again`,
        endsAt: null,
      }),
    ).toBe(BillingGiftOutcome.Done)
    await daily(sql)

    const rows = await sql<{ userId: number; eventType: number; identifier: string }[]>`
      SELECT user_id, event_type, identifier FROM auth_audits ORDER BY id
    `
    expect(rows.map((row) => [row.userId, row.eventType])).toEqual([
      [owner, BILLING_AUDIT_EVENTS.giftExpired],
      [operator, BILLING_AUDIT_EVENTS.planGiven],
    ])
    expect(rows[0].identifier).toContain(old)
    // The close and the new gift are two plan changes, both by the owner.
    expect(await planStamps(sql, groupId)).toEqual({
      sequence: sequence + 2,
      actors: [owner, owner],
    })
  })
})

Deno.test(`gift endings: the customer page lists the expiry with no operator`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    // A cancelled subscription gives the group a customer page.
    await sql`
      INSERT INTO subscriptions (
        group_id, provider_subscription_id, plan_id, status, current_period_end,
        cancel_at_period_end, provider_event_at, provider_event_rank, quantity
      ) VALUES (
        ${groupId}, 'sub_gift', ${PRO_PLAN_ID}, ${BillingStatus.Canceled},
        ${new Date(NOW.getTime() - 60 * DAY)}, false, ${NOW}, 2, 1
      )
    `
    await gift(sql, groupId, -DAY)
    await daily(sql)

    const record = await readAdminBillingRecord(sql, groupId)
    expect(record?.history.map((entry) => [entry.event, entry.operator, entry.until])).toEqual([
      [BILLING_AUDIT_EVENTS.giftExpired, null, new Date(NOW.getTime() - DAY).toISOString()],
    ])
  })
})

Deno.test(`gift endings: an operator's end before the end date writes no expiry row`, async () => {
  await withSchema(async (sql) => {
    const { groupId } = await team(sql)
    await gift(sql, groupId, 3 * DAY)
    const operator = await operatorUser(sql, UserRole.SUPERVISOR)
    const idempotencyKey = uuidV7()
    await claimAdminBillingAction(sql, {
      idempotencyKey,
      action: `end_gift`,
      groupId,
      operatorId: operator,
      minRole: UserRole.SUPERVISOR,
    })
    expect(
      await endBillingGift(sql, {
        idempotencyKey,
        groupId,
        operatorId: operator,
        minRole: UserRole.SUPERVISOR,
        now: NOW,
        ip: null,
        userAgent: null,
        note: ``,
      }),
    ).toBe(BillingGiftOutcome.Done)

    await daily(sql, new Date(NOW.getTime() + 4 * DAY))
    expect(await expiredAudits(sql)).toEqual([])
    expect(await queued(sql)).toEqual([])
  })
})
