/**
 * What the billing list and a group's page say about an active or past-due subscription that has
 * not paid: a zero, and that no payment came, never a price as if it was billed.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import type { VNode } from "preact"
import { renderToString } from "preact-render-to-string"
import {
  ADMIN_BILLING_NO_FILTER,
  type AdminBillingCustomer,
  BillingPeriod,
  BillingStatus,
  PRO_PLAN_ID,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { TEST_PLANS } from "../../domain/billing/test-plans.ts"
import { AdminBillingCustomerScreen } from "./billing-detail.tsx"
import { AdminBillingListScreen } from "./billing-list.tsx"

const NOW = new Date(`2026-10-17T12:00:00.000Z`)
const PLANS = TEST_PLANS.map((plan) =>
  plan.id === PRO_PLAN_ID ? { ...plan, yearlyAmount: 9000 } : plan
)
const ignore = () => {}

function unpaid(status: BillingStatus, period: BillingPeriod): AdminBillingCustomer {
  return {
    groupId: `0199c3a0-0000-7000-8000-000000000001`,
    groupName: `Acme Studio`,
    groupDeletedAt: null,
    owner: { id: 7, name: `Ada Lovelace`, email: `ada@acme.test` },
    planId: PRO_PLAN_ID,
    status,
    quantity: 4,
    currentPeriodEnd: `2026-11-12T12:00:00.000Z`,
    cancelAtPeriodEnd: false,
    cancelAt: null,
    trialEnd: null,
    pastDueSince: status === BillingStatus.PastDue ? NOW.toISOString() : null,
    everActive: true,
    hasPaid: false,
    handedOver: false,
    founding: false,
    previousOwner: null,
    period,
    updatedAt: `2026-10-12T12:00:00.000Z`,
  }
}

/** The text of each `data-e2e` hook in the rendered `screen`, `undefined` for one it lacks. */
function texts(screen: VNode, hooks: string[]): (string | undefined)[] {
  const { document } = new Window()
  document.body.innerHTML = renderToString(screen)
  return hooks.map((hook) => document.querySelector(`[data-e2e=${hook}]`)?.textContent)
}

describe(`a subscription that has not paid`, () => {
  for (const status of [BillingStatus.Active, BillingStatus.PastDue]) {
    for (const period of [BillingPeriod.Monthly, BillingPeriod.Yearly]) {
      const name = `${BillingStatus[status]}, ${BillingPeriod[period]}`
      const customer = unpaid(status, period)

      it(`shows zero and no payment in its row: ${name}`, () => {
        const counts = { paying: 0, trial: 0, past_due: 0, ending: 0, cancelled: 0, all: 1 }
        const list = {
          enabled: true as const,
          customers: [customer],
          total: 1,
          page: 1,
          pageSize: 25,
          counts,
          graceDays: 7,
          pricingUrl: null,
        }
        const screen = (
          <AdminBillingListScreen
            filter={ADMIN_BILLING_NO_FILTER}
            figures={null}
            figuresError={null}
            list={list}
            pending={false}
            error={null}
            now={NOW}
            onSearch={ignore}
            onPage={ignore}
            onRetry={ignore}
            plans={PLANS}
          />
        )
        expect(texts(screen, [`admin-billing-row-amount`, `admin-billing-row-yearly`]))
          .toEqual([`€0.00No payment yet`, undefined])
      })

      it(`shows zero and no payment on its page, without a yearly price: ${name}`, () => {
        const screen = (
          <AdminBillingCustomerScreen
            detail={{
              customer,
              customerSince: null,
              providerUrl: null,
              history: [],
              operatorIsMember: false,
              graceDays: 7,
              gift: null,
              purchases: [],
              referrals: { referredBy: null, referrals: [] },
            }}
            error={null}
            payment={{ payment: null, error: null }}
            operator={{ id: 1, role: UserRole.OPERATOR }}
            now={NOW}
            onRetry={ignore}
            onRetryPayment={ignore}
            dialog={null}
            onOpenDialog={ignore}
            onCloseDialog={ignore}
            actionError={null}
            pending={false}
            onAction={ignore}
            plans={PLANS}
            waiting={null}
          />
        )
        expect(texts(screen, [`admin-billing-per-month`, `admin-billing-billed-yearly`]))
          .toEqual([`€0.00, no payment yet`, undefined])
      })
    }
  }
})
