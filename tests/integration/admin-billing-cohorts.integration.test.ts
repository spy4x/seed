/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { BillingPeriod, BillingStatus, type Plan, PRO_PLAN_ID } from "@domain/billing"
import {
  listAdminBillingCustomers,
  listNeverPaidGroups,
  readAdminBillingFigures,
  readAdminBillingRecord,
} from "@server/billing/admin-billing.ts"
import { insertUser, withSchema } from "./group-team.ts"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../libs/domain/billing/test-plans.ts"

/**
 * Who counts as paying, what they add to monthly revenue and who has never paid, by the evidence
 * stored for them: the subscription's status and history, its receipts, the group's one-time
 * purchases and its earlier customers and subscriptions.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const NOW = new Date(`2026-10-17T12:00:00.000Z`)
const DAY = 24 * 60 * 60 * 1000
/** When the subscriptions below first became active. */
const ACTIVE_SINCE = new Date(NOW.getTime() - 40 * DAY)
const START = new Date(ACTIVE_SINCE.getTime() - 60 * 60 * 1000)
const LATER = new Date(ACTIVE_SINCE.getTime() + 30 * DAY)

const PRO_PRICE = TEST_PRO_PLAN.amount

interface Receipt {
  amount: number
  at: Date
}

interface Subscription {
  status: BillingStatus
  everActive?: boolean
  activeSince?: Date | null
  planId?: string
  period?: BillingPeriod
  receipts?: Receipt[]
}

const subscriptionIdOf = (groupId: string) => `sub_${groupId.replaceAll(`-`, ``)}`

async function group(sql: postgres.Sql, owner: number): Promise<string> {
  const id = uuidV7()
  await sql`INSERT INTO groups (id, name, owner_user_id) VALUES (${id}, 'Team', ${owner})`
  return id
}

/** Stores a receipt as the webhook does: its event first, then the invoice. */
async function receipt(
  sql: postgres.Sql,
  { amount, at }: Receipt,
  { subscriptionId = null, customerId = null }: {
    subscriptionId?: string | null
    customerId?: string | null
  },
): Promise<void> {
  const id = uuidV7()
  await sql`INSERT INTO billing_events (id, event_type, received_at) VALUES (${id}, 4, ${at})`
  await sql`
    INSERT INTO billing_invoices (
      invoice_id, event_id, occurred_at, customer_id, subscription_id, amount, currency, decimals
    ) VALUES (${`in_${id}`}, ${id}, ${at}, ${customerId}, ${subscriptionId}, ${amount}, 'EUR', 2)
  `
}

async function subscribe(
  sql: postgres.Sql,
  groupId: string,
  subscription: Subscription,
): Promise<void> {
  const { status, everActive = false, planId = PRO_PLAN_ID } = subscription
  const activeSince = subscription.activeSince === undefined && everActive
    ? ACTIVE_SINCE
    : subscription.activeSince ?? null
  await sql`
    INSERT INTO subscriptions (
      group_id, provider_subscription_id, plan_id, status, provider_event_at, provider_event_rank,
      past_due_since, quantity, ever_active, active_since, billing_period
    ) VALUES (
      ${groupId}, ${subscriptionIdOf(groupId)}, ${planId}, ${status}, ${NOW}, 2,
      ${status === BillingStatus.PastDue ? NOW : null}, 1, ${everActive}, ${activeSince},
      ${subscription.period ?? BillingPeriod.Monthly}
    )
  `
  for (const row of subscription.receipts ?? []) {
    await receipt(sql, row, { subscriptionId: subscriptionIdOf(groupId) })
  }
}

async function purchase(
  sql: postgres.Sql,
  groupId: string,
  amount: number,
  paymentId: string | null = null,
): Promise<void> {
  await sql`
    INSERT INTO billing_purchases (
      id, group_id, checkout_id, product_id, quantity, payment_id, amount, currency, decimals,
      purchased_at
    ) VALUES (
      ${uuidV7()}, ${groupId}, ${`cs_${uuidV7()}`}, 'credits', 1, ${paymentId}, ${amount}, 'EUR', 2,
      ${START}
    )
  `
}

/** Leaves no group and no receipt, so each step counts only its own. */
async function reset(sql: postgres.Sql): Promise<void> {
  await sql`DELETE FROM groups`
  await sql`DELETE FROM user_subscriptions`
  await sql`DELETE FROM billing_invoices`
  await sql`DELETE FROM billing_events`
}

/** What every admin billing screen says about `groupId`, the only group with a subscription. */
async function shown(sql: postgres.Sql, groupId: string) {
  const figures = await readAdminBillingFigures(sql, NOW, TEST_PLANS)
  const read = async (status: `paying` | `past_due`) => {
    const page = await listAdminBillingCustomers(sql, { query: ``, status, page: 1 }, 25)
    expect(page.customers).toHaveLength(page.counts[status])
    return page.counts[status]
  }
  const neverPaid = await listNeverPaidGroups(sql, 1, 25)
  expect(neverPaid.groups).toHaveLength(neverPaid.total)
  return {
    paying: figures.paying,
    payingChip: await read(`paying`),
    pastDue: figures.pastDue,
    pastDueChip: await read(`past_due`),
    revenue: figures.monthlyRevenue.reduce((sum, money) => sum + money.amount, 0),
    neverPaid: neverPaid.groups.some((row) => row.groupId === groupId),
  }
}

const NOT_PAYING = { paying: 0, payingChip: 0, pastDue: 0, pastDueChip: 0, revenue: 0 }
const PAYING = { paying: 1, payingChip: 1, pastDue: 0, pastDueChip: 0, revenue: PRO_PRICE }
const ARREARS = { ...PAYING, pastDue: 1, pastDueChip: 1 }

const { Active, Canceled, PastDue, Trialing } = BillingStatus

/** Each row: what is stored for a group's subscription, and what the screens say about it. */
const SUBSCRIPTIONS: {
  name: string
  subscription: Subscription
  expected: Awaited<ReturnType<typeof shown>>
}[] = [
  {
    name: `a trial with its zero receipt does not pay`,
    subscription: { status: Trialing, receipts: [{ amount: 0, at: START }] },
    expected: { ...NOT_PAYING, neverPaid: true },
  },
  {
    name: `a failed first charge does not pay, and stays under Past due`,
    subscription: { status: PastDue },
    expected: { ...NOT_PAYING, pastDueChip: 1, neverPaid: true },
  },
  {
    name: `a trial that turned active before its first charge failed does not pay`,
    subscription: { status: PastDue, everActive: true, receipts: [{ amount: 0, at: START }] },
    expected: { ...NOT_PAYING, pastDueChip: 1, neverPaid: true },
  },
  {
    name: `a past-due subscription that paid before still pays`,
    subscription: {
      status: PastDue,
      everActive: true,
      receipts: [{ amount: 0, at: START }, { amount: PRO_PRICE, at: ACTIVE_SINCE }],
    },
    expected: { ...ARREARS, neverPaid: false },
  },
  {
    name: `a past-due subscription from before receipts were kept still pays`,
    subscription: { status: PastDue, everActive: true },
    expected: { ...ARREARS, neverPaid: false },
  },
  {
    name: `a past-due subscription with an unknown start still pays despite a zero receipt`,
    subscription: {
      status: PastDue,
      everActive: true,
      activeSince: null,
      receipts: [{ amount: 0, at: START }],
    },
    expected: { ...ARREARS, neverPaid: false },
  },
  {
    name: `a past-due subscription whose first receipt is over a day late still pays`,
    subscription: {
      status: PastDue,
      everActive: true,
      receipts: [{ amount: 0, at: new Date(ACTIVE_SINCE.getTime() + DAY + 1000) }],
    },
    expected: { ...ARREARS, neverPaid: false },
  },
  {
    name: `a discounted subscription counts at its list price, however many receipts it has`,
    subscription: {
      status: Active,
      everActive: true,
      receipts: [{ amount: 450, at: ACTIVE_SINCE }, { amount: 450, at: LATER }],
    },
    expected: { ...PAYING, neverPaid: false },
  },
  {
    name: `a subscription free from its start does not pay`,
    subscription: {
      status: Active,
      everActive: true,
      receipts: [{ amount: 0, at: ACTIVE_SINCE }, { amount: 0, at: LATER }],
    },
    expected: { ...NOT_PAYING, neverPaid: true },
  },
  {
    name: `a cancelled subscription that paid no longer pays, but has paid`,
    subscription: {
      status: Canceled,
      everActive: true,
      receipts: [{ amount: PRO_PRICE, at: ACTIVE_SINCE }],
    },
    expected: { ...NOT_PAYING, neverPaid: false },
  },
]

Deno.test(`admin billing: who pays, by the evidence of their subscription`, async (t) => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    for (const { name, subscription, expected } of SUBSCRIPTIONS) {
      await t.step(name, async () => {
        await reset(sql)
        const id = await group(sql, owner)
        await subscribe(sql, id, subscription)

        expect(await shown(sql, id)).toEqual(expected)
        const list = await listAdminBillingCustomers(
          sql,
          { query: ``, status: `all`, page: 1 },
          25,
        )
        expect(list.customers.map((customer) => customer.hasPaid)).toEqual([!expected.neverPaid])
        expect((await readAdminBillingRecord(sql, id))?.customer.hasPaid).toBe(!expected.neverPaid)
      })
    }

    await t.step(`the owner's paid personal plan does not make their group pay`, async () => {
      await reset(sql)
      const id = await group(sql, owner)
      await subscribe(sql, id, { status: PastDue })
      await sql`
        INSERT INTO user_subscriptions (
          user_id, provider_subscription_id, plan_id, status, provider_event_at,
          provider_event_rank, ever_active, active_since, provider_customer_id
        ) VALUES (${owner}, 'sub_personal', 'personal', ${Active}, ${NOW}, 2, TRUE, ${ACTIVE_SINCE},
          'cus_personal')
      `
      await receipt(sql, { amount: 500, at: ACTIVE_SINCE }, {
        subscriptionId: `sub_personal`,
        customerId: `cus_personal`,
      })
      expect(await shown(sql, id)).toEqual({ ...NOT_PAYING, pastDueChip: 1, neverPaid: true })
    })

    await t.step(
      `another group's receipt does not make a group of the same owner pay`,
      async () => {
        await reset(sql)
        const id = await group(sql, owner)
        await subscribe(sql, id, {
          status: Active,
          everActive: true,
          receipts: [{ amount: 0, at: START }],
        })
        const other = await group(sql, owner)
        await subscribe(sql, other, {
          status: Canceled,
          everActive: true,
          receipts: [{ amount: PRO_PRICE, at: ACTIVE_SINCE }],
        })
        expect(await shown(sql, id)).toEqual({ ...NOT_PAYING, neverPaid: true })
      },
    )
  })
})

Deno.test(`admin billing: who has never paid, by what else the group bought`, async (t) => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const step = (name: string, neverPaid: boolean, seed: (groupId: string) => Promise<unknown>) =>
      t.step(name, async () => {
        await reset(sql)
        const id = await group(sql, owner)
        await seed(id)
        expect(await shown(sql, id)).toEqual({ ...NOT_PAYING, neverPaid })
      })

    await step(`a one-time purchase is a payment`, false, (id) => purchase(sql, id, 500))
    await step(`a refunded purchase is still a payment`, false, async (id) => {
      await purchase(sql, id, 500, `pi_refunded`)
      await sql`INSERT INTO billing_refunds (payment_id, refunded_at) VALUES ('pi_refunded', ${NOW})`
    })
    await step(`a purchase for nothing is no payment`, true, (id) => purchase(sql, id, 0))

    await step(`a receipt of the group's customer is a payment`, false, async (id) => {
      await sql`INSERT INTO billing_customers (group_id, provider_customer_id)
        VALUES (${id}, 'cus_current')`
      await receipt(sql, { amount: PRO_PRICE, at: START }, { customerId: `cus_current` })
    })
    await step(`a receipt of a handed-over customer is a payment`, false, async (id) => {
      await sql`INSERT INTO billing_handed_over_customers (provider_customer_id, group_id)
        VALUES ('cus_before', ${id})`
      await receipt(sql, { amount: PRO_PRICE, at: START }, { customerId: `cus_before` })
    })

    const replaced = (id: string) =>
      sql`INSERT INTO billing_replaced_subscriptions (group_id, provider_subscription_id)
        VALUES (${id}, 'sub_before')`
    await step(`a replaced subscription that paid is a payment`, false, async (id) => {
      await replaced(id)
      await receipt(sql, { amount: PRO_PRICE, at: START }, { subscriptionId: `sub_before` })
    })
    await step(`a replaced subscription with only a zero receipt is none`, true, async (id) => {
      await replaced(id)
      await receipt(sql, { amount: 0, at: START }, { subscriptionId: `sub_before` })
    })
    // A cancelled trial is recorded there too, so the row alone proves no payment.
    await step(`a replaced subscription with no receipt is none`, true, replaced)
    // It has a person and no group, and must not hide the groups that never paid.
    await step(`the owner's replaced personal subscription that paid is none`, true, async () => {
      await sql`INSERT INTO billing_replaced_subscriptions (user_id, provider_subscription_id)
        VALUES (${owner}, 'sub_personal')`
      await receipt(sql, { amount: PRO_PRICE, at: START }, { subscriptionId: `sub_personal` })
    })
  })
})

Deno.test(`admin billing: monthly revenue rounds each yearly subscription and keeps currencies apart`, async () => {
  await withSchema(async (sql) => {
    const owner = await insertUser(sql)
    const dollars = `dollars`
    const plans: Plan[] = [
      { ...TEST_PRO_PLAN, amount: 900, yearlyAmount: 9005 },
      { ...TEST_PRO_PLAN, id: dollars, currency: `USD`, amount: 700, yearlyAmount: 7001 },
    ]
    const paid = { status: Active, everActive: true }
    // EUR: 900 a month, and 9005 a year twice. 9005 / 12 = 750.42, so 750 each: 900 + 750 + 750 =
    // 2400. Rounding the yearly sum instead would give 900 + 1501 = 2401.
    // USD: 700 a month, and 7001 a year. 7001 / 12 = 583.42, so 583: 1283.
    for (
      const row of [
        { ...paid, period: BillingPeriod.Monthly },
        { ...paid, period: BillingPeriod.Yearly },
        { ...paid, period: BillingPeriod.Yearly },
        { ...paid, planId: dollars, period: BillingPeriod.Monthly },
        { ...paid, planId: dollars, period: BillingPeriod.Yearly },
        // Never paid, so it adds nothing.
        { status: PastDue, period: BillingPeriod.Yearly },
      ]
    ) {
      await subscribe(sql, await group(sql, owner), {
        ...row,
        receipts: row.status === Active
          ? [{ amount: 100, at: ACTIVE_SINCE }, { amount: 100, at: LATER }]
          : [],
      })
    }

    const figures = await readAdminBillingFigures(sql, NOW, plans)

    expect(figures.monthlyRevenue).toEqual([
      { amount: 2400, currency: `EUR` },
      { amount: 1283, currency: `USD` },
    ])
    expect(figures.paying).toBe(5)
  })
})
