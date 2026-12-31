/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { createBillingWebhookRoute } from "../../apps/api/routes/billing-webhook.ts"
import { stripeSignature } from "../../e2e/fixtures/billing.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Whose payment a dispute is about, how much is disputed and when it was paid, stored from signed
 * webhooks in a real Postgres. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME`
 * (`test:integration:throwaway`); it fails when they are missing.
 */

type ReadCharge = Required<BillingProvider>["readCharge"]

interface SentDispute {
  event: string
  dispute?: string
  closed?: boolean
  /** Stripe's own fields for the disputed amount; none sends a dispute without one. */
  amount?: { amount: unknown; currency: string }
}

interface Setup {
  sql: postgres.Sql
  /** Sends a signed dispute of the charge `ch_1` and answers the webhook's status. */
  send(sent: SentDispute): Promise<number>
  /** Changes what the provider answers for a charge from now on. */
  answerCharge(read: ReadCharge): void
}

const PAID_AT = new Date(`2026-11-03T09:30:00Z`)
const PAYER = { customerId: `cus_1`, chargedAt: PAID_AT }
const NO_PAYER = { customerId: null, chargedAt: null }
const NO_AMOUNT = { disputedAmount: null, disputedCurrency: null, disputedDecimals: null }

const chargeOf = (customerId: string | null): ReadCharge => ({ chargeId }) =>
  Promise.resolve({ ok: true, value: { id: chargeId, customerId, createdAt: PAID_AT } })
const unavailable: ReadCharge = () =>
  Promise.resolve({
    ok: false,
    error: { code: `provider_error`, message: `Stripe answered 503`, status: 503 },
  })

async function withWebhook(body: (setup: Setup) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `dispute_customer_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 2,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    const billing = new PostgresBillingRepository(sql)
    let read = chargeOf(`cus_1`)
    const route = createBillingWebhookRoute({
      provider: {
        ...createFakeBilling(FAKE_PRO_PRICE_ID),
        readCharge: (request) => read(request),
      },
      applyEvent: (event) => billing.applyEvent(event),
      applyDispute: (event) => billing.applyDispute(event),
      applyDisputeCharge: (disputeId, charge) => billing.applyDisputeCharge(disputeId, charge),
      log: () => {},
    })
    const send = async ({ event, dispute = `du_1`, closed = false, amount }: SentDispute) => {
      const sent = JSON.stringify({
        id: event,
        type: closed ? `charge.dispute.closed` : `charge.dispute.created`,
        created: 1800000000,
        api_version: `2026-09-30.endive`,
        data: {
          object: {
            id: dispute,
            charge: `ch_1`,
            status: closed ? `lost` : `needs_response`,
            evidence_details: { due_by: closed ? null : 1800100000 },
            ...amount,
          },
        },
      })
      const response = await route.request(`/`, {
        method: `POST`,
        headers: { "stripe-signature": await stripeSignature(sent) },
        body: sent,
      })
      return response.status
    }
    await body({ sql, send, answerCharge: (next) => read = next })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

// Postgres answers a BIGINT, such as the amount, as text.
const stored = (sql: postgres.Sql) => sql`SELECT * FROM billing_disputes ORDER BY dispute_id`
const events = (sql: postgres.Sql) => sql`SELECT * FROM billing_dispute_events ORDER BY event_id`

Deno.test("an opened dispute is stored with its amount, customer and payment date", async () => {
  await withWebhook(async ({ sql, send }) => {
    expect(await send({ event: `evt_open`, amount: { amount: 4900, currency: `eur` } })).toBe(200)

    expect(await stored(sql)).toMatchObject([{
      disputeId: `du_1`,
      status: `needs_response`,
      disputedAmount: `4900`,
      disputedCurrency: `EUR`,
      disputedDecimals: 2,
      ...PAYER,
    }])
  })
})

Deno.test("a closed dispute shows its own amount, customer and date in either order", async () => {
  const opening = { event: `evt_open`, amount: { amount: 4900, currency: `eur` } }
  const closing = { event: `evt_end`, closed: true, amount: { amount: 700, currency: `jpy` } }
  for (const order of [[opening, closing], [closing, opening]]) {
    await withWebhook(async ({ sql, send }) => {
      for (const sent of order) expect(await send(sent)).toBe(200)

      expect(await stored(sql)).toMatchObject([{
        status: `lost`,
        disputedAmount: `700`,
        disputedCurrency: `JPY`,
        disputedDecimals: 0,
        ...PAYER,
      }])
    })
  }
})

Deno.test("a closed dispute without a readable amount shows the whole amount it opened with", async () => {
  await withWebhook(async ({ sql, send }) => {
    await send({ event: `evt_open`, amount: { amount: 4900, currency: `eur` } })
    expect(
      await send({ event: `evt_end`, closed: true, amount: { amount: `?`, currency: `jpy` } }),
    ).toBe(200)

    expect(await stored(sql)).toMatchObject([
      { status: `lost`, disputedAmount: `4900`, disputedCurrency: `EUR`, disputedDecimals: 2 },
    ])
  })
})

Deno.test("a dispute without a readable amount is stored without one", async () => {
  await withWebhook(async ({ sql, send }) => {
    expect(await send({ event: `evt_1`, dispute: `du_1` })).toBe(200)
    expect(
      await send({ event: `evt_2`, dispute: `du_2`, amount: { amount: `?`, currency: `eur` } }),
    ).toBe(200)

    expect(await stored(sql)).toMatchObject([
      { disputeId: `du_1`, ...NO_AMOUNT, ...PAYER },
      { disputeId: `du_2`, ...NO_AMOUNT, ...PAYER },
    ])
  })
})

Deno.test("a disputed charge without a customer keeps its payment date", async () => {
  await withWebhook(async ({ sql, send, answerCharge }) => {
    answerCharge(chargeOf(null))

    expect(await send({ event: `evt_open` })).toBe(200)

    expect(await stored(sql)).toMatchObject([{ customerId: null, chargedAt: PAID_AT }])
  })
})

Deno.test("a repeated event fills in the customer and date Stripe could not give", async () => {
  // Stripe repeats the same event, or sends the same transition under another event id.
  for (const repeat of [`evt_open`, `evt_again`]) {
    await withWebhook(async ({ sql, send, answerCharge }) => {
      answerCharge(unavailable)
      expect(await send({ event: `evt_open` })).toBe(500)
      expect(await events(sql)).toMatchObject([{ eventId: `evt_open`, ...NO_PAYER }])

      answerCharge(chargeOf(`cus_1`))
      expect(await send({ event: repeat })).toBe(200)

      expect(await events(sql)).toMatchObject([{ eventId: `evt_open`, ...PAYER }])
    })
  }
})

Deno.test("an event fills in only its own dispute of a charge", async () => {
  await withWebhook(async ({ sql, send, answerCharge }) => {
    answerCharge(unavailable)
    await send({ event: `evt_1`, dispute: `du_1` })
    answerCharge(chargeOf(`cus_1`))

    expect(await send({ event: `evt_2`, dispute: `du_2` })).toBe(200)

    expect(await stored(sql)).toMatchObject([
      { disputeId: `du_1`, ...NO_PAYER },
      { disputeId: `du_2`, ...PAYER },
    ])
  })
})

Deno.test("resending an event stored before amounts were kept fills in the customer and date only", async () => {
  await withWebhook(async ({ sql, send }) => {
    await sql`
      INSERT INTO billing_dispute_events (event_id, dispute_id, phase, occurred_at, charge_id, status)
      VALUES ('evt_open', 'du_1', 'created', to_timestamp(1800000000), 'ch_1', 'needs_response')
    `

    expect(await send({ event: `evt_open`, amount: { amount: 4900, currency: `eur` } })).toBe(200)

    expect(await stored(sql)).toMatchObject([{ ...NO_AMOUNT, ...PAYER }])
  })
})
