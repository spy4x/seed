/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { BillingPeriod } from "@spy4x/billing"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BillingNoticeKind,
  BillingStatus,
  type Plan,
  type StoredPersonalSubscription,
} from "@domain/billing"
import { AdminJobActionOutcome, UserRole } from "@domain/identity"
import {
  PERSONAL_BILLING_NOTICE_JOBS,
  schedulePersonalBillingNotice,
  trialNoticeAt,
} from "@server/billing/billing-notices.ts"
import { readJobUser, runJobNow } from "@server/jobs/admin-jobs.ts"
import { personalBillingNoticeMailJob } from "@server/jobs/billing-notice-mail.ts"
import { JOB_AGGREGATE, type JobHandler } from "@server/jobs/jobs.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { TEST_FREE_PLAN, TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"
import { insertUser, operatorUser, withSchema } from "./group-team.ts"

/**
 * Personal plan notice mail jobs against a real Postgres built from schema.sql. Needs `DB_HOST`,
 * `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`); fails loudly when missing.
 */

const DAY = ONE_DAY_IN_MILLISECONDS
const START = new Date("2026-10-10T12:00:00Z")
const PLANS: readonly Plan[] = [TEST_FREE_PLAN, TEST_USER_PLAN]
const BRAND = { webAppUrl: "https://app.example.com" }
const PROFILE_LINK = "https://app.example.com/profile"
const GROUP_WORD = /group|gruppe|grupo|групп|المجموعة|群组|グループ/i

function longDate(date: Date, locale = "en-GB"): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(date)
}

function recordingSender(
  result: { ok: true; id: string } | { ok: false; error: string } = { ok: true, id: "1" },
): EmailSender & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = []
  return {
    sent,
    send(message: EmailMessage) {
      sent.push(message)
      return Promise.resolve(
        result.ok ? { ok: true as const, id: String(sent.length) } : result,
      )
    },
  } as unknown as EmailSender & { sent: EmailMessage[] }
}

async function addAuthKey(
  sql: postgres.Sql,
  userId: number,
  email: string,
  proven: boolean,
): Promise<void> {
  if (proven) {
    await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${email}, ${userId})`
  }
  await sql`
    INSERT INTO auth_keys (user_id, method, subject, email, secret, proven_at)
    VALUES (${userId}, 'password', ${email}, ${email}, 'hash', ${proven ? START : null})
  `
}

async function seedPerson(
  sql: postgres.Sql,
  {
    email = "ann@example.com",
    proven = true,
    deleted = false,
    firstName = null,
    lastName = null,
    subscription = {},
  }: {
    email?: string | null
    proven?: boolean
    deleted?: boolean
    firstName?: string | null
    lastName?: string | null
    subscription?: Partial<StoredPersonalSubscription>
  } = {},
): Promise<{ userId: number; subscriptionId: string }> {
  const userId = await insertUser(sql)
  if (firstName !== null || lastName !== null || deleted) {
    await sql`
      UPDATE users
      SET first_name = ${firstName}, last_name = ${lastName},
        deleted_at = ${deleted ? START : null}
      WHERE id = ${userId}
    `
  }
  if (email !== null) await addAuthKey(sql, userId, email, proven)
  const sub: StoredPersonalSubscription = {
    providerSubscriptionId: `sub_${userId}`,
    planId: TEST_USER_PLAN.id,
    status: BillingStatus.Active,
    currentPeriodEnd: new Date(START.getTime() + 20 * DAY),
    cancelAtPeriodEnd: false,
    cancelAt: null,
    pastDueSince: null,
    trialEnd: null,
    quantity: 1,
    period: BillingPeriod.Monthly,
    everActive: true,
    ...subscription,
  }
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO user_subscriptions (
      user_id, provider_subscription_id, plan_id, status, current_period_end,
      cancel_at_period_end, cancel_at, past_due_since, trial_end, quantity,
      billing_period, ever_active, provider_event_at, provider_event_rank
    ) VALUES (
      ${userId}, ${sub.providerSubscriptionId}, ${sub.planId}, ${sub.status},
      ${sub.currentPeriodEnd}, ${sub.cancelAtPeriodEnd}, ${sub.cancelAt}, ${sub.pastDueSince},
      ${sub.trialEnd}, ${sub.quantity}, ${sub.period}, ${sub.everActive}, ${START}, 2
    )
    RETURNING id
  `
  return { userId, subscriptionId: row.id }
}

async function readPendingJob(
  sql: postgres.Sql,
  subscriptionId: string,
  kind: BillingNoticeKind,
): Promise<Parameters<JobHandler>[0]> {
  const [job] = await sql`
    SELECT id, aggregate_id, aggregate_version FROM outbox_events
    WHERE aggregate_type = ${JOB_AGGREGATE}
      AND aggregate_id = ${subscriptionId}
      AND event_kind = ${PERSONAL_BILLING_NOTICE_JOBS[kind]}
      AND processed_at IS NULL
  `
  expect(job).toBeDefined()
  return job as Parameters<JobHandler>[0]
}

async function queueAndRead(
  sql: postgres.Sql,
  subscriptionId: string,
  kind: BillingNoticeKind,
  at: Date,
): Promise<Parameters<JobHandler>[0]> {
  await schedulePersonalBillingNotice(sql, kind, subscriptionId, at)
  return await readPendingJob(sql, subscriptionId, kind)
}

Deno.test("personal billing notice mail jobs against Postgres", async (t) => {
  await withSchema(async (sql) => {
    await t.step(
      "delivers TrialEnding with card to the first proven address using reader settings and /profile link",
      async () => {
        const trialEnd = new Date(START.getTime() + 5 * DAY)
        const noticeAt = trialNoticeAt(trialEnd)
        const { userId, subscriptionId } = await seedPerson(sql, {
          email: "unverified-first@example.com",
          proven: false,
          subscription: { status: BillingStatus.Trialing, trialEnd },
        })
        await addAuthKey(sql, userId, "first-proven@example.com", true)
        await addAuthKey(sql, userId, "second-proven@example.com", true)
        await sql`
          INSERT INTO user_preferences (user_id, value, version)
          VALUES (${userId}, ${
          sql.json({ language: "de", locale: "de-DE", timeZone: "Europe/Berlin", hourCycle: "h23" })
        }, 1)
        `
        const job = await queueAndRead(sql, subscriptionId, BillingNoticeKind.TrialEnding, noticeAt)
        const sender = recordingSender()
        // Slightly behind DB clock: judgedAt uses max(now, runAt) so delivery still proceeds.
        await personalBillingNoticeMailJob(BillingNoticeKind.TrialEnding, {
          sql,
          sender,
          brand: BRAND,
          log: () => {},
          now: () => new Date(noticeAt.getTime() - 60_000),
          trialRequiresCard: true,
          plans: PLANS,
        })(job)

        expect(sender.sent).toHaveLength(1)
        const [mail] = sender.sent
        expect(mail.to).toBe("first-proven@example.com")
        expect(mail.text).toContain(PROFILE_LINK)
        expect(mail.text).toContain(longDate(trialEnd, "de-DE"))
        expect(mail.html).toContain(`href="${PROFILE_LINK}"`)
        expect(mail.html).toContain("Profil")
        expect(mail.text).not.toMatch(GROUP_WORD)
        expect(mail.html).not.toMatch(GROUP_WORD)
      },
    )

    await t.step("delivers TrialEnding without card with cardless personal wording", async () => {
      const trialEnd = new Date(START.getTime() + 5 * DAY)
      const noticeAt = trialNoticeAt(trialEnd)
      const { subscriptionId } = await seedPerson(sql, {
        email: "cardless@example.com",
        subscription: { status: BillingStatus.Trialing, trialEnd },
      })
      const job = await queueAndRead(sql, subscriptionId, BillingNoticeKind.TrialEnding, noticeAt)
      const sender = recordingSender()
      await personalBillingNoticeMailJob(BillingNoticeKind.TrialEnding, {
        sql,
        sender,
        brand: BRAND,
        log: () => {},
        now: () => noticeAt,
        trialRequiresCard: false,
        plans: PLANS,
      })(job)

      expect(sender.sent).toHaveLength(1)
      expect(sender.sent[0].to).toBe("cardless@example.com")
      expect(sender.sent[0].text).toContain("Without a card, you switch to the free plan.")
      expect(sender.sent[0].text).toContain(PROFILE_LINK)
      expect(sender.sent[0].text).not.toMatch(GROUP_WORD)
    })

    await t.step(
      "delivers PaymentFailed with planKeptUntil during grace and free-plan wording past grace or never active",
      async () => {
        const pastDueSince = new Date(START.getTime() - DAY)
        const graceEnd = new Date(pastDueSince.getTime() + 7 * DAY)
        const inGrace = await seedPerson(sql, {
          email: "grace@example.com",
          subscription: { status: BillingStatus.PastDue, pastDueSince, everActive: true },
        })
        const periodEnd = new Date(START.getTime() + 2 * DAY)
        const endingSooner = await seedPerson(sql, {
          email: "grace-ending@example.com",
          subscription: {
            status: BillingStatus.PastDue,
            pastDueSince,
            everActive: true,
            cancelAtPeriodEnd: true,
            currentPeriodEnd: periodEnd,
          },
        })
        const pastGrace = await seedPerson(sql, {
          email: "expired@example.com",
          subscription: {
            status: BillingStatus.PastDue,
            pastDueSince: new Date(START.getTime() - 8 * DAY),
            everActive: true,
          },
        })
        const neverActive = await seedPerson(sql, {
          email: "never-active@example.com",
          subscription: { status: BillingStatus.PastDue, pastDueSince, everActive: false },
        })
        const sender = recordingSender()
        const handler = personalBillingNoticeMailJob(BillingNoticeKind.PaymentFailed, {
          sql,
          sender,
          brand: BRAND,
          log: () => {},
          now: () => START,
          graceDays: 7,
          plans: PLANS,
        })

        for (const { subscriptionId } of [inGrace, endingSooner, pastGrace, neverActive]) {
          await handler(
            await queueAndRead(sql, subscriptionId, BillingNoticeKind.PaymentFailed, START),
          )
        }

        const textTo = (to: string) => sender.sent.find((mail) => mail.to === to)?.text ?? ""
        expect(textTo("grace@example.com")).toContain(longDate(graceEnd))
        expect(textTo("grace@example.com")).toContain("while we retry the payment")
        expect(textTo("grace@example.com")).toContain(PROFILE_LINK)
        expect(textTo("grace@example.com")).not.toMatch(GROUP_WORD)
        expect(textTo("grace-ending@example.com")).toContain(longDate(periodEnd))
        expect(textTo("expired@example.com")).toContain("You are now on the free plan.")
        expect(textTo("never-active@example.com")).toContain("You are now on the free plan.")
      },
    )

    await t.step(
      "delivers PlanEnding for cancelAtPeriodEnd and for cancelAt alone with /profile link",
      async () => {
        const periodEnd = new Date(START.getTime() + 14 * DAY)
        const cancelAt = new Date(START.getTime() + 9 * DAY)
        const byPeriod = await seedPerson(sql, {
          email: "by-period@example.com",
          subscription: { cancelAtPeriodEnd: true, currentPeriodEnd: periodEnd },
        })
        const byDate = await seedPerson(sql, {
          email: "by-date@example.com",
          subscription: { cancelAtPeriodEnd: false, cancelAt, currentPeriodEnd: periodEnd },
        })
        const sender = recordingSender()
        const handler = personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, {
          sql,
          sender,
          brand: BRAND,
          log: () => {},
          now: () => START,
          plans: PLANS,
        })

        await handler(
          await queueAndRead(sql, byPeriod.subscriptionId, BillingNoticeKind.PlanEnding, START),
        )
        await handler(
          await queueAndRead(sql, byDate.subscriptionId, BillingNoticeKind.PlanEnding, START),
        )

        const textTo = (to: string) => sender.sent.find((mail) => mail.to === to)?.text ?? ""
        expect(textTo("by-period@example.com")).toContain(longDate(periodEnd))
        expect(textTo("by-period@example.com")).toContain("Renew it in your profile")
        expect(textTo("by-period@example.com")).toContain(PROFILE_LINK)
        expect(textTo("by-period@example.com")).not.toMatch(GROUP_WORD)
        expect(textTo("by-date@example.com")).toContain(longDate(cancelAt))
        expect(textTo("by-date@example.com")).toContain("Renew it in your profile")
        expect(textTo("by-date@example.com")).toContain(PROFILE_LINK)
      },
    )

    await t.step(
      "skips recovered payments, converted trials, moved trial ends and reversed cancellations",
      async () => {
        const trialEnd = new Date(START.getTime() + 5 * DAY)
        const movedTrialEnd = new Date(START.getTime() + 9 * DAY)
        const recovered = await seedPerson(sql, {
          email: "recovered@example.com",
          subscription: { status: BillingStatus.Active },
        })
        const converted = await seedPerson(sql, {
          email: "converted@example.com",
          subscription: { status: BillingStatus.Active, trialEnd },
        })
        const moved = await seedPerson(sql, {
          email: "moved@example.com",
          subscription: { status: BillingStatus.Trialing, trialEnd: movedTrialEnd },
        })
        const reversed = await seedPerson(sql, {
          email: "reversed@example.com",
          subscription: { cancelAtPeriodEnd: false, cancelAt: null },
        })
        const sender = recordingSender()
        const deps = { sql, sender, brand: BRAND, log: () => {}, now: () => START, plans: PLANS }

        await personalBillingNoticeMailJob(BillingNoticeKind.PaymentFailed, deps)(
          await queueAndRead(sql, recovered.subscriptionId, BillingNoticeKind.PaymentFailed, START),
        )
        await personalBillingNoticeMailJob(BillingNoticeKind.TrialEnding, deps)(
          await queueAndRead(
            sql,
            converted.subscriptionId,
            BillingNoticeKind.TrialEnding,
            trialNoticeAt(trialEnd),
          ),
        )
        await personalBillingNoticeMailJob(BillingNoticeKind.TrialEnding, deps)(
          await queueAndRead(
            sql,
            moved.subscriptionId,
            BillingNoticeKind.TrialEnding,
            trialNoticeAt(trialEnd),
          ),
        )
        await personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, deps)(
          await queueAndRead(sql, reversed.subscriptionId, BillingNoticeKind.PlanEnding, START),
        )

        expect(sender.sent).toHaveLength(0)
      },
    )

    await t.step(
      "skips a cancelled trial and deletes its outbox row so resumption can re-queue",
      async () => {
        const trialEnd = new Date(START.getTime() + 5 * DAY)
        const noticeAt = trialNoticeAt(trialEnd)
        for (
          const [label, cancel] of [
            ["period-end", { cancelAtPeriodEnd: true, cancelAt: null }],
            ["cancel-at", { cancelAtPeriodEnd: false, cancelAt: trialEnd }],
          ] as const
        ) {
          const { subscriptionId } = await seedPerson(sql, {
            email: `cancelled-trial-${label}@example.com`,
            subscription: { status: BillingStatus.Trialing, trialEnd, ...cancel },
          })
          const firstJob = await queueAndRead(
            sql,
            subscriptionId,
            BillingNoticeKind.TrialEnding,
            noticeAt,
          )
          const sender = recordingSender()
          await personalBillingNoticeMailJob(BillingNoticeKind.TrialEnding, {
            sql,
            sender,
            brand: BRAND,
            log: () => {},
            now: () => noticeAt,
            plans: PLANS,
          })(firstJob)

          expect(sender.sent).toHaveLength(0)
          expect(await sql`SELECT 1 FROM outbox_events WHERE id = ${firstJob.id}`).toHaveLength(0)

          // Resumption can re-insert the same reminder date because the slot was deleted.
          const requeued = await queueAndRead(
            sql,
            subscriptionId,
            BillingNoticeKind.TrialEnding,
            noticeAt,
          )
          expect(requeued.id).not.toBe(firstJob.id)
        }
      },
    )

    await t.step(
      "skips superseded non-trial jobs and bumps version on same-timestamp reschedules while deduplicating trials",
      async () => {
        const { subscriptionId } = await seedPerson(sql, {
          email: "superseded@example.com",
          subscription: { cancelAtPeriodEnd: true },
        })
        const first = await queueAndRead(sql, subscriptionId, BillingNoticeKind.PlanEnding, START)
        const second = await queueAndRead(sql, subscriptionId, BillingNoticeKind.PlanEnding, START)
        expect(second.id).not.toBe(first.id)
        expect(Number(second.aggregateVersion)).toBe(Number(first.aggregateVersion) + 1)

        const sender = recordingSender()
        const handler = personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, {
          sql,
          sender,
          brand: BRAND,
          log: () => {},
          now: () => START,
          plans: PLANS,
        })
        // Replaying the superseded row sends nothing; the current row sends once.
        await handler(first)
        expect(sender.sent).toHaveLength(0)
        await handler(second)
        expect(sender.sent).toHaveLength(1)

        // TrialEnding deduplicates by date instead of superseding.
        const trialAt = trialNoticeAt(new Date(START.getTime() + 5 * DAY))
        const firstTrial = await queueAndRead(
          sql,
          subscriptionId,
          BillingNoticeKind.TrialEnding,
          trialAt,
        )
        const sameTrial = await queueAndRead(
          sql,
          subscriptionId,
          BillingNoticeKind.TrialEnding,
          trialAt,
        )
        expect(sameTrial.id).toBe(firstTrial.id)
      },
    )

    await t.step(
      "skips missing subscriptions, unverified addresses (no address logged), deleted users and mail off",
      async () => {
        const logs: string[] = []
        const sender = recordingSender()
        const deps = {
          sql,
          sender,
          brand: BRAND,
          log: (line: string) => logs.push(line),
          now: () => START,
          plans: PLANS,
        }

        const missingId = uuidV7()
        await personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, deps)(
          await queueAndRead(sql, missingId, BillingNoticeKind.PlanEnding, START),
        )

        const unverifiedEmail = "secret-unverified@example.com"
        const unverified = await seedPerson(sql, {
          email: unverifiedEmail,
          proven: false,
          subscription: { cancelAtPeriodEnd: true },
        })
        await personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, deps)(
          await queueAndRead(sql, unverified.subscriptionId, BillingNoticeKind.PlanEnding, START),
        )

        const deleted = await seedPerson(sql, {
          email: "deleted@example.com",
          deleted: true,
          subscription: { cancelAtPeriodEnd: true },
        })
        await personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, deps)(
          await queueAndRead(sql, deleted.subscriptionId, BillingNoticeKind.PlanEnding, START),
        )

        const mailOff = await seedPerson(sql, {
          email: "mailoff@example.com",
          subscription: { cancelAtPeriodEnd: true },
        })
        await personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, {
          ...deps,
          sender: null,
        })(await queueAndRead(sql, mailOff.subscriptionId, BillingNoticeKind.PlanEnding, START))

        expect(sender.sent).toHaveLength(0)
        expect(logs.some((line) => line.startsWith("warn:") && line.includes("no proven address")))
          .toBe(true)
        expect(logs.join("\n")).not.toContain(unverifiedEmail)
      },
    )

    await t.step(
      "logs an error without the address and throws when sending fails so the worker retries",
      async () => {
        const address = "retry-me@example.com"
        const { subscriptionId } = await seedPerson(sql, {
          email: address,
          subscription: { cancelAtPeriodEnd: true },
        })
        const job = await queueAndRead(sql, subscriptionId, BillingNoticeKind.PlanEnding, START)
        const logs: string[] = []
        const sender = recordingSender({ ok: false, error: "smtp down" })
        const handler = personalBillingNoticeMailJob(BillingNoticeKind.PlanEnding, {
          sql,
          sender,
          brand: BRAND,
          log: (line) => logs.push(line),
          now: () => START,
          plans: PLANS,
        })

        await expect(handler(job)).rejects.toThrow("personal billing notice mail not sent")
        expect(logs.some((line) => line.startsWith("error:"))).toBe(true)
        expect(logs.join("\n")).not.toContain(address)
      },
    )

    await t.step(
      "wires all three personal jobs in the worker and links them in admin readJobUser and runJobNow",
      async () => {
        await sql`DELETE FROM outbox_events WHERE aggregate_type = ${JOB_AGGREGATE}`
        const trialEnd = new Date(Date.now() + 2 * DAY)
        const noticeAt = trialNoticeAt(trialEnd)
        const trial = await seedPerson(sql, {
          email: "worker-trial@example.com",
          firstName: "Ada",
          lastName: "Lovelace",
          subscription: { status: BillingStatus.Trialing, trialEnd },
        })
        const failed = await seedPerson(sql, {
          email: "worker-failed@example.com",
          subscription: {
            status: BillingStatus.PastDue,
            pastDueSince: new Date(Date.now() - DAY),
            everActive: true,
          },
        })
        const ending = await seedPerson(sql, {
          email: "worker-ending@example.com",
          subscription: {
            cancelAtPeriodEnd: true,
            currentPeriodEnd: new Date(Date.now() + 5 * DAY),
          },
        })

        expect(await readJobUser(sql, "user_subscriptions", trial.subscriptionId)).toEqual({
          id: trial.userId,
          name: "Ada Lovelace",
        })

        const trialJob = await queueAndRead(
          sql,
          trial.subscriptionId,
          BillingNoticeKind.TrialEnding,
          noticeAt,
        )
        const endingJob = await queueAndRead(
          sql,
          ending.subscriptionId,
          BillingNoticeKind.PlanEnding,
          new Date(Date.now() + DAY),
        )
        await schedulePersonalBillingNotice(
          sql,
          BillingNoticeKind.PaymentFailed,
          failed.subscriptionId,
          new Date(Date.now() - 1000),
        )

        const operatorId = await operatorUser(sql, UserRole.OPERATOR)
        expect(await sql.begin((tx) => runJobNow(tx, trialJob.id, operatorId, null))).toBe(
          AdminJobActionOutcome.Done,
        )
        expect(await sql.begin((tx) => runJobNow(tx, endingJob.id, operatorId, null))).toBe(
          AdminJobActionOutcome.Done,
        )
        const [trialAfter] = await sql<{ aggregateVersion: string }[]>`
          SELECT aggregate_version::text FROM outbox_events WHERE id = ${trialJob.id}
        `
        const [endingAfter] = await sql<{ aggregateVersion: string }[]>`
          SELECT aggregate_version::text FROM outbox_events WHERE id = ${endingJob.id}
        `
        // TrialEnding preserves its date-keyed version; PlanEnding gets a fresh version.
        expect(trialAfter.aggregateVersion).toBe(String(trialJob.aggregateVersion))
        expect(endingAfter.aggregateVersion).not.toBe(String(endingJob.aggregateVersion))

        const sender = recordingSender()
        const worker = createOutboxProcessor({
          sql,
          mail: {
            store: createPostgresAuthStore(sql),
            sender,
            brand: BRAND,
            log: () => {},
          },
          graceDays: 7,
          trialRequiresCard: true,
        })
        expect((await worker.drainOnce()).failed).toBe(0)
        expect(sender.sent.map((mail) => mail.to).toSorted()).toEqual([
          "worker-ending@example.com",
          "worker-failed@example.com",
          "worker-trial@example.com",
        ])
      },
    )
  })
})
