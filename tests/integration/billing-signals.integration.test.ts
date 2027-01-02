/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { BillingEventType } from "@spy4x/billing"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BillingPeriod, BillingStatus, type Plan, PRO_PLAN_ID } from "@domain/billing"
import { type BillingSignals, readBillingSignals } from "@server/billing/billing-signals.ts"
import { PostgresBillingRepository } from "@server/billing/postgres-billing-repository.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { TEST_PRO_PLAN, TEST_USER_PLAN } from "../../libs/domain/billing/test-plans.ts"

/**
 * The daily report's billing measures (docs/self-improving.md, "Billing measures"). Invoices and
 * refunds arrive as the webhook applies them, and the report reads on a connection that renames no
 * column, as its own does.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const RECORDED_SINCE = `2026-10-10T00:00:00.000Z`
const previous = { from: `2026-11-30T00:00:00.000Z`, to: `2026-12-01T00:00:00.000Z` }
const period = { from: previous.to, to: `2026-12-02T00:00:00.000Z` }
const BEFORE = `2026-11-30T12:00:00.000Z`
const IN_PERIOD = `2026-12-01T12:00:00.000Z`
const LONG_AGO = `2026-09-01T12:00:00.000Z`

/** 99.00 a year is 8.25 a month; 10.00 a month is 120.00 a year. */
const PLANS: Plan[] = [
  { ...TEST_PRO_PLAN, amount: 1000, yearlyAmount: 9900, perSeat: false },
  { ...TEST_USER_PLAN, amount: 300, yearlyAmount: 2500, currency: `USD` },
]

const eur = (amount: number) => [{ amount, currency: `EUR`, decimals: 2 }]
const both = <T>(current: T, previous: T) => ({ current, previous })

async function recordedSince(sql: postgres.Sql, at: string): Promise<void> {
  await sql`
    INSERT INTO migrations (name, created_at)
    SELECT name, ${at}::timestamptz AT TIME ZONE current_setting('TimeZone') FROM unnest(${[
    `2027_02_10_0012_billing_invoices.sql`,
    `2027_01_23_0001_billing_purchases.sql`,
    `2027_02_09_0001_billing_refunds.sql`,
  ]}::text[]) AS name
  `
}

/** Runs `body` on a database whose records began at {@link RECORDED_SINCE}. */
async function withBilling(
  body: (sql: postgres.Sql, read: (plans?: Plan[]) => Promise<BillingSignals>) => Promise<void>,
  since: string | null = RECORDED_SINCE,
): Promise<void> {
  await withSchema(async (sql) => {
    if (since !== null) await recordedSince(sql, since)
    const plain = postgres({
      ...buildPostgresOptions(requireDbConnection()),
      database: sql.options.database ?? undefined,
      max: 1,
    })
    try {
      await body(sql, async (plans = PLANS) =>
        await plain.begin(
          `READ ONLY`,
          (tx) => readBillingSignals(tx, period, previous, plans),
        ) as BillingSignals)
    } finally {
      await plain.end({ timeout: 5 })
    }
  })
}

interface Invoice {
  id?: string
  subscription?: string | null
  customer?: string | null
  amount: number
  at: string
  invoice?: string
  currency?: string
  decimals?: number
  type?: BillingEventType.PaymentSucceeded | BillingEventType.PaymentFailed
}

async function pay(sql: postgres.Sql, invoice: Invoice): Promise<void> {
  await new PostgresBillingRepository(sql).applyEvent({
    id: invoice.id ?? `evt_${uuidV7()}`,
    type: invoice.type ?? BillingEventType.PaymentSucceeded,
    occurredAt: new Date(invoice.at),
    payment: {
      invoiceId: invoice.invoice ?? `in_${uuidV7()}`,
      customerId: invoice.customer ?? null,
      subscriptionId: invoice.subscription ?? null,
      amount: invoice.amount,
      currency: invoice.currency ?? `EUR`,
      decimals: invoice.decimals ?? 2,
    },
  })
}

interface Held {
  activeSince: string | null
  status?: BillingStatus
  period?: BillingPeriod
  planId?: string
}

/** A group with one subscription and its customer; the id of the group, which names both. */
async function group(sql: postgres.Sql, held: Held | null): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${id}, 'Team', ${await insertUser(
    sql,
  )})`
  await sql`INSERT INTO billing_customers (group_id, provider_customer_id)
    VALUES (${id}, ${`cus_${id}`})`
  if (held) await subscribe(sql, `subscriptions`, `group_id`, id, `sub_${id}`, held)
  return id
}

/** A person with a plan of their own; the suffix of their subscription and customer ids. */
async function person(sql: postgres.Sql, held: Held): Promise<string> {
  const user = await insertUser(sql)
  const id = `person_${user}`
  await sql`INSERT INTO user_billing_customers (user_id, provider_customer_id)
    VALUES (${user}, ${`cus_${id}`})`
  await subscribe(sql, `user_subscriptions`, `user_id`, user, `sub_${id}`, {
    planId: TEST_USER_PLAN.id,
    ...held,
  })
  return id
}

async function subscribe(
  sql: postgres.Sql,
  table: string,
  key: string,
  holder: string | number,
  subscription: string,
  { activeSince, status = BillingStatus.Active, period, planId = PRO_PLAN_ID }: Held,
): Promise<void> {
  const trial = status === BillingStatus.Trialing
  await sql`
    INSERT INTO ${sql(table)} (
      ${sql(key)}, provider_subscription_id, plan_id, status, provider_event_at,
      provider_event_rank, quantity, ever_active, active_since, billing_period, past_due_since
    ) VALUES (
      ${holder}, ${subscription}, ${planId}, ${status}, ${IN_PERIOD}, 2, 1, ${!trial},
      ${activeSince}, ${period ?? BillingPeriod.Monthly},
      ${status === BillingStatus.PastDue ? IN_PERIOD : null}
    )
  `
}

async function purchase(
  sql: postgres.Sql,
  groupId: string,
  amount: number,
  at: string,
  payment: string,
): Promise<void> {
  await sql`
    INSERT INTO billing_purchases (
      id, group_id, checkout_id, product_id, quantity, payment_id, amount, currency, decimals,
      purchased_at
    ) VALUES (${uuidV7()}, ${groupId}, ${`cs_${payment}`}, 'lifetime', 1, ${payment}, ${amount},
      'EUR', 2, ${at})
  `
}

async function refund(sql: postgres.Sql, payment: string, at: string): Promise<void> {
  await sql`INSERT INTO billing_refunds (payment_id, refunded_at) VALUES (${payment}, ${at})`
}

Deno.test(`a group and a person each count once, at their earliest payment`, async () => {
  await withBilling(async (sql, read) => {
    for (
      const id of [
        await group(sql, { activeSince: BEFORE }),
        await person(sql, { activeSince: BEFORE }),
      ]
    ) {
      const of = { subscription: `sub_${id}`, customer: `cus_${id}` }
      // The renewal is delivered first, and the first invoice twice under two event ids plus one repeat event id.
      const firstEventId = `evt_${uuidV7()}`
      await pay(sql, { ...of, amount: 900, at: IN_PERIOD })
      await pay(sql, {
        ...of,
        id: firstEventId,
        amount: 900,
        at: BEFORE,
        invoice: `in_first_${id}`,
      })
      await pay(sql, {
        ...of,
        id: firstEventId,
        amount: 900,
        at: IN_PERIOD,
        invoice: `in_duplicate_${id}`,
      })
      await pay(sql, { ...of, amount: 900, at: IN_PERIOD, invoice: `in_first_${id}` })
    }
    const signals = await read()
    expect(signals.firstPayers).toEqual(both(0, 2))
    expect(signals.payersWithUnknownHistory).toEqual(both(0, 0))
    expect(signals.subscriptionCash).toEqual(both(eur(1800), eur(1800)))
  })
})

Deno.test(`a payer is found by the customer when the invoice's subscription is not stored`, async () => {
  await withBilling(async (sql, read) => {
    const team = await group(sql, null)
    const solo = await person(sql, { activeSince: IN_PERIOD })
    const handed = await group(sql, null)
    await sql`INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
      VALUES ('cus_old_owner', ${handed})`
    await pay(sql, { customer: `cus_${team}`, amount: 500, at: IN_PERIOD })
    await pay(sql, { customer: `cus_${solo}`, amount: 500, at: IN_PERIOD })
    await pay(sql, { customer: `cus_old_owner`, amount: 500, at: BEFORE })
    await pay(sql, { customer: `cus_${handed}`, amount: 500, at: IN_PERIOD })
    await pay(sql, { customer: `cus_nobody`, amount: 500, at: IN_PERIOD })
    const signals = await read()
    expect(signals.firstPayers).toEqual(both(2, 1))
    expect(signals.unlinkedPayments).toEqual(both(1, 0))
    expect(signals.otherInvoiceCash).toEqual(both(eur(2000), eur(500)))
    expect(signals.subscriptionCash).toEqual(both([], []))
  })
})

Deno.test(`trials, free invoices and refused duplicates add no payer`, async () => {
  await withBilling(async (sql, read) => {
    const trial = await group(sql, { activeSince: null, status: BillingStatus.Trialing })
    await pay(sql, {
      subscription: `sub_${trial}`,
      customer: `cus_${trial}`,
      amount: 0,
      at: IN_PERIOD,
    })
    const free = await group(sql, { activeSince: IN_PERIOD })
    await pay(sql, {
      subscription: `sub_${free}`,
      customer: `cus_${free}`,
      amount: 0,
      at: IN_PERIOD,
    })
    await purchase(sql, free, 0, IN_PERIOD, `pi_free_lifetime`)
    await pay(sql, {
      subscription: `sub_${trial}`,
      customer: `cus_${trial}`,
      amount: 900,
      at: IN_PERIOD,
      type: BillingEventType.PaymentFailed,
    })
    await sql`INSERT INTO billing_duplicate_subscriptions (id, group_id, provider_subscription_id,
      provider_customer_id) VALUES (${uuidV7()}, ${trial}, 'sub_twice', ${`cus_${trial}`})`
    await pay(sql, {
      subscription: `sub_twice`,
      customer: `cus_${trial}`,
      amount: 900,
      at: IN_PERIOD,
    })
    const signals = await read()
    expect(signals.firstPayers).toEqual(both(0, 0))
    expect(signals.payersWithUnknownHistory).toEqual(both(0, 0))
    expect(signals.unlinkedPayments).toEqual(both(0, 0))
    expect(signals.oneTimeSales).toEqual(both([], []))
    // The duplicate's money did arrive; its refund is a row of its own.
    expect(signals.subscriptionCash).toEqual(both(eur(900), []))
    expect(signals.recurringNow).toEqual({ monthly: [], annualized: [], unpriced: 0 })
  })
})

Deno.test(`an account that may have paid before invoices were recorded is not a first payer`, async () => {
  await withBilling(async (sql, read) => {
    const old = await group(sql, { activeSince: LONG_AGO })
    const undated = await person(sql, { activeSince: null })
    const replaced = await group(sql, { activeSince: IN_PERIOD })
    await sql`INSERT INTO billing_replaced_subscriptions (group_id, provider_subscription_id)
      VALUES (${replaced}, 'sub_before_history')`
    // First active on the first day of the record, when an older API could still drop an invoice.
    const firstDay = await group(sql, { activeSince: `2026-10-10T06:00:00.000Z` })
    // A slow bank payment: the subscription was active weeks before it, all of it recorded.
    const slow = await group(sql, { activeSince: `2026-11-10T00:00:00.000Z` })
    // Its trial's free invoice is on record, so nothing came before this payment.
    const trialed = await group(sql, { activeSince: LONG_AGO })
    await pay(sql, { subscription: `sub_${trialed}`, amount: 0, at: LONG_AGO })
    for (const id of [old, undated, replaced, firstDay, slow, trialed]) {
      await pay(sql, { subscription: `sub_${id}`, amount: 900, at: IN_PERIOD })
    }
    const signals = await read()
    expect(signals.payersWithUnknownHistory).toEqual(both(4, 0))
    expect(signals.firstPayers).toEqual(both(2, 0))
  })
})

Deno.test(`cash, one-time sales and refunds stay apart, each by currency`, async () => {
  await withBilling(async (sql, read) => {
    const id = await group(sql, { activeSince: IN_PERIOD })
    const of = { subscription: `sub_${id}`, at: IN_PERIOD }
    await pay(sql, { ...of, amount: 735 })
    await pay(sql, { ...of, amount: 1500, currency: `JPY`, decimals: 0 })
    await purchase(sql, id, 20000, BEFORE, `pi_life`)
    await purchase(sql, id, 300, IN_PERIOD, `pi_credits`)
    await refund(sql, `pi_life`, IN_PERIOD)
    await refund(sql, `pi_subscription`, IN_PERIOD)
    await refund(sql, `pi_earlier`, BEFORE)
    const signals = await read()
    expect(signals.subscriptionCash).toEqual(
      both([...eur(735), { amount: 1500, currency: `JPY`, decimals: 0 }], []),
    )
    expect(signals.oneTimeSales).toEqual(both(eur(300), eur(20000)))
    expect(signals.refundedSales).toEqual(both(eur(20000), []))
    expect(signals.refundsWithoutAmount).toEqual(both(1, 1))
    // The purchase was the group's first payment, and its refund does not undo that.
    expect(signals.firstPayers).toEqual(both(0, 1))
  })
})

Deno.test(`a yearly payment is full cash and a twelfth of monthly value`, async () => {
  await withBilling(async (sql, read) => {
    const yearly = await group(sql, { activeSince: IN_PERIOD, period: BillingPeriod.Yearly })
    await pay(sql, { subscription: `sub_${yearly}`, amount: 9900, at: IN_PERIOD })
    const signals = await read()
    expect(signals.subscriptionCash.current).toEqual(eur(9900))
    expect(signals.recurringNow).toEqual({
      monthly: eur(825),
      annualized: eur(9900),
      unpriced: 0,
    })
  })
})

Deno.test(`recurring value holds paying plans at list price and nothing else`, async () => {
  await withBilling(async (sql, read) => {
    // A setup fee on the first invoice, then a discount: the plan's price stays 10.00.
    const team = await group(sql, { activeSince: BEFORE })
    await pay(sql, { subscription: `sub_${team}`, amount: 6000, at: BEFORE })
    await pay(sql, { subscription: `sub_${team}`, amount: 100, at: IN_PERIOD })
    const late = await group(sql, { activeSince: BEFORE, status: BillingStatus.PastDue })
    await pay(sql, { subscription: `sub_${late}`, amount: 1000, at: BEFORE })
    const solo = await person(sql, { activeSince: IN_PERIOD, period: BillingPeriod.Yearly })
    await pay(sql, { subscription: `sub_${solo}`, amount: 2500, currency: `USD`, at: IN_PERIOD })
    const unknown = await group(sql, { activeSince: IN_PERIOD, planId: `gone` })
    await pay(sql, { subscription: `sub_${unknown}`, amount: 700, at: IN_PERIOD })
    const ended = await group(sql, { activeSince: BEFORE, status: BillingStatus.Canceled })
    await pay(sql, { subscription: `sub_${ended}`, amount: 1000, at: BEFORE })
    await group(sql, { activeSince: null, status: BillingStatus.Trialing })
    await purchase(sql, await group(sql, null), 20000, IN_PERIOD, `pi_lifetime`)
    expect((await read()).recurringNow).toEqual({
      monthly: [...eur(2000), { amount: 208, currency: `USD`, decimals: 2 }],
      annualized: [...eur(24000), { amount: 2500, currency: `USD`, decimals: 2 }],
      unpriced: 1,
    })
  })
})

Deno.test(`a period that ended before the record began is unknown, not zero`, async () => {
  const began = `2026-12-01T06:00:00.000Z`
  await withBilling(async (_sql, read) => {
    const signals = await read()
    expect(signals.coverage).toEqual({ invoices: began, sales: began, refunds: began })
    expect(signals.firstPayers).toEqual(both(0, null))
    expect(signals.subscriptionCash).toEqual(both([], null))
    expect(signals.oneTimeSales).toEqual(both([], null))
    expect(signals.refundsWithoutAmount).toEqual(both(0, null))
  }, began)
  await withBilling(async (_sql, read) => {
    const signals = await read()
    expect(signals.coverage).toEqual({ invoices: null, sales: null, refunds: null })
    expect(signals.firstPayers).toEqual(both(null, null))
  }, null)
})

Deno.test(`the measures hold no id of a customer, subscription, invoice, group or person`, async () => {
  await withBilling(async (sql, read) => {
    const team = await group(sql, { activeSince: IN_PERIOD })
    const solo = await person(sql, { activeSince: IN_PERIOD })
    for (const id of [team, solo]) {
      await pay(sql, {
        subscription: `sub_${id}`,
        customer: `cus_${id}`,
        amount: 900,
        at: IN_PERIOD,
      })
    }
    await purchase(sql, team, 300, IN_PERIOD, `pi_secret`)
    await refund(sql, `pi_secret`, IN_PERIOD)
    const text = JSON.stringify(await read())
    expect(text).toContain(`"firstPayers":{"current":2,"previous":0}`)
    expect(text).not.toMatch(/sub_|cus_|in_|pi_|cs_|evt_|person_/)
    expect(text).not.toContain(team)
  })
})
