/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import type { DisputeEvent } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { DISPUTE_ALERT_JOB, disputeAlertJob } from "@server/billing/dispute-alerts.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { enqueueJob } from "@server/jobs/jobs.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { readOperatorNotifier } from "@server/signals/notify.ts"
import { createBillingWebhookRoute } from "../../apps/api/routes/billing-webhook.ts"
import { stripeSignature } from "../../e2e/fixtures/billing.ts"
import { team, withSchema } from "./group-team.ts"
import { capturingLogger } from "./job-logs.ts"

/**
 * The operators' chargeback alerts, from the stored dispute event to the ntfy request, against a
 * real Postgres. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`); it fails when they are missing.
 */

const NTFY: Record<string, string> = {
  SIGNALS_NOTIFY: `ntfy`,
  ALERT_NTFY_URL: `https://ntfy.example.com`,
  ALERT_NTFY_TOPIC: `alerts`,
}

const opened: DisputeEvent = {
  id: `evt_open`,
  disputeId: `du_1`,
  chargeId: `ch_1`,
  paymentIntentId: `pi_1`,
  phase: `created`,
  status: `needs_response`,
  occurredAt: new Date(`2027-01-15T08:00:00Z`),
  evidenceDueBy: new Date(`2027-01-16T11:06:40Z`),
}
const lost: DisputeEvent = {
  ...opened,
  id: `evt_close`,
  phase: `closed`,
  status: `lost`,
  evidenceDueBy: null,
}
const OPENED_ALERT =
  `Chargeback opened: Submit evidence in Stripe by 2027-01-16 11:06 UTC. Dispute: du_1`
const LOST_ALERT = `Chargeback closed: lost: The bank decided for the customer. ` +
  `Nobody's access was changed. Dispute: du_1`

/** The worker with a fake ntfy that answers `ntfy.status`, or refuses to connect on 0. */
function setup(sql: postgres.Sql, env = NTFY) {
  const ntfy = { status: 200, alerts: [] as string[] }
  const { lines, log } = capturingLogger()
  const fetcher = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    const title = new Headers(init?.headers).get(`Title`)
    ntfy.alerts.push(`${title}: ${await new Response(init?.body).text()}`)
    if (ntfy.status === 0) throw new TypeError(`connection refused`)
    return new Response(`{}`, { status: ntfy.status })
  }) as typeof fetch
  const worker = createOutboxProcessor({
    sql,
    log,
    mail: { store: {} as never, sender: null, brand: { webAppUrl: `` }, log: () => {} },
    operatorNotifier: readOperatorNotifier({ get: (name) => env[name] }, fetcher, log.warn),
  })
  return { ntfy, lines, worker, billing: new PostgresBillingRepository(sql) }
}

const jobs = (sql: postgres.Sql) =>
  sql<{ processed: boolean; attemptCount: number }[]>`
    SELECT processed_at IS NOT NULL AS processed, attempt_count FROM outbox_events
    WHERE event_kind = ${DISPUTE_ALERT_JOB} ORDER BY id
  `
const retryNow = (sql: postgres.Sql) => sql`UPDATE outbox_events SET available_at = now()`

Deno.test("operators get one alert when a dispute opens and one when it closes", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy } = setup(sql)
    await billing.applyDispute(opened)
    await worker.drainOnce()
    await billing.applyDispute(lost)
    await worker.drainOnce()
    expect(ntfy.alerts).toEqual([OPENED_ALERT, LOST_ALERT])
  })
})

Deno.test("concurrent and repeated deliveries of a dispute queue one alert", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy } = setup(sql)
    await Promise.all(Array.from({ length: 5 }, () => billing.applyDispute(opened)))
    await billing.applyDispute({ ...opened, id: `evt_second` })
    expect(await sql`SELECT 1 FROM billing_dispute_events`).toHaveLength(1)
    expect(await jobs(sql)).toHaveLength(1)
    await worker.drainOnce()
    expect(ntfy.alerts).toEqual([OPENED_ALERT])
  })
})

Deno.test("an opening that arrives after the closing sends nothing", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy } = setup(sql)
    await billing.applyDispute(lost)
    await billing.applyDispute(opened)
    expect((await worker.drainOnce()).failed).toBe(0)
    expect(ntfy.alerts).toEqual([LOST_ALERT])
  })
})

Deno.test("an opening retried after the closing was stored sends nothing", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy } = setup(sql)
    ntfy.status = 503
    await billing.applyDispute(opened)
    expect((await worker.drainOnce()).failed).toBe(1)
    await billing.applyDispute(lost)
    ntfy.status = 200
    await retryNow(sql)
    await worker.drainOnce()
    expect(ntfy.alerts).toEqual([OPENED_ALERT, LOST_ALERT])
    expect((await jobs(sql)).map((job) => job.processed)).toEqual([true, true])
  })
})

for (
  const [answer, status, reason] of [
    [`refuses`, 403, /^the chargeback alert was not delivered: http_error/],
    [`is unreachable`, 0, /^the chargeback alert was not delivered: /],
  ] as const
) {
  Deno.test(`an alert is one request a run and is sent later when ntfy ${answer}`, async () => {
    await withSchema(async (sql) => {
      const { groupId } = await team(sql)
      await sql`
        INSERT INTO subscriptions (group_id, provider_subscription_id, plan_id, status,
          provider_event_at, provider_event_rank)
        VALUES (${groupId}, 'sub_1', 'pro', 1, now(), 1)
      `
      const billingRows = async () => [
        [...await sql`SELECT * FROM subscriptions`],
        [...await sql`SELECT * FROM billing_events`],
      ]
      const before = await billingRows()
      const { billing, worker, ntfy, lines } = setup(sql)
      ntfy.status = status
      await billing.applyDispute(opened)
      expect((await worker.drainOnce()).failed).toBe(1)
      expect(ntfy.alerts).toEqual([OPENED_ALERT])
      expect([...await jobs(sql)]).toEqual([{ processed: false, attemptCount: 1 }])
      expect(lines.map(({ msg }) => msg)).toContainEqual(expect.stringMatching(reason))

      ntfy.status = 200
      await retryNow(sql)
      expect((await worker.drainOnce()).failed).toBe(0)
      expect(ntfy.alerts).toEqual([OPENED_ALERT, OPENED_ALERT])
      expect((await jobs(sql))[0].processed).toBe(true)
      expect(await billingRows()).toEqual(before)
    })
  })
}

Deno.test("a dispute is stored only with its alert, and the next delivery stores both", async () => {
  await withSchema(async (sql) => {
    const { billing } = setup(sql)
    const route = createBillingWebhookRoute({
      provider: createFakeBilling(FAKE_PRO_PRICE_ID),
      applyDispute: (event) => billing.applyDispute(event),
      applyDisputeCharge: (disputeId, charge) => billing.applyDisputeCharge(disputeId, charge),
      applyEvent: (event) => billing.applyEvent(event),
      log: () => {},
    })
    const deliver = async () => {
      const body = JSON.stringify({
        id: `evt_open`,
        type: `charge.dispute.created`,
        created: 1800000000,
        api_version: `2026-09-30.endive`,
        data: {
          object: {
            id: `du_1`,
            charge: `ch_1`,
            payment_intent: `pi_1`,
            status: `needs_response`,
            evidence_details: { due_by: 1800100000 },
          },
        },
      })
      const headers = { "stripe-signature": await stripeSignature(body) }
      return (await route.request(`/`, { method: `POST`, headers, body })).status
    }
    const stored = async () => [
      (await sql`SELECT 1 FROM billing_dispute_events`).length,
      (await jobs(sql)).length,
    ]
    for (const table of [`billing_dispute_events`, `outbox_events`]) {
      await sql`ALTER TABLE ${sql(table)} ADD CONSTRAINT reject CHECK (false) NOT VALID`
      expect(await deliver()).toBe(500)
      expect(await stored()).toEqual([0, 0])
      await sql`ALTER TABLE ${sql(table)} DROP CONSTRAINT reject`
    }
    expect(await deliver()).toBe(200)
    expect(await stored()).toEqual([1, 1])
  })
})

Deno.test("with the channel off, the alert job ends with one warning and sends nothing", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy, lines } = setup(sql, { ...NTFY, SIGNALS_NOTIFY: `` })
    await billing.applyDispute(opened)
    expect((await worker.drainOnce()).failed).toBe(0)
    expect(ntfy.alerts).toEqual([])
    expect(lines.map(({ level, msg }) => ({ level, msg }))).toEqual([{
      level: `warn`,
      msg: `a chargeback alert was not sent: SIGNALS_NOTIFY is empty`,
    }])
    expect((await jobs(sql))[0].processed).toBe(true)
  })
})

Deno.test("with a wrong channel setting, the alert job fails and stays retryable", async () => {
  await withSchema(async (sql) => {
    const { billing, worker, ntfy } = setup(sql, { ...NTFY, ALERT_NTFY_URL: `` })
    await billing.applyDispute(opened)
    expect((await worker.drainOnce()).failed).toBe(1)
    expect(ntfy.alerts).toEqual([])
    expect((await jobs(sql))[0].processed).toBe(false)

    const [{ alertId }] = await sql<{ alertId: string }[]>`
      SELECT alert_id FROM billing_dispute_events
    `
    const notifier = readOperatorNotifier(
      { get: (name) => ({ ...NTFY, ALERT_NTFY_URL: `` })[name] },
      fetch,
      () => {},
    )
    const job = disputeAlertJob({ sql, notifier, log: () => {} })
    await expect(job({ aggregateId: alertId } as Parameters<typeof job>[0]))
      .rejects.toThrow(/SIGNALS_NOTIFY .* ALERT_NTFY_URL/)
  })
})

Deno.test("an alert job about an unknown id ends without a word", async () => {
  await withSchema(async (sql) => {
    const { worker, ntfy, lines } = setup(sql)
    await enqueueJob(sql, DISPUTE_ALERT_JOB, uuidV7(), { inMs: 0 })
    expect((await worker.drainOnce()).failed).toBe(0)
    expect(ntfy.alerts).toEqual([])
    expect(lines).toEqual([])
  })
})
