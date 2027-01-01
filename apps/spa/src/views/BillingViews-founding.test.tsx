/** What the Billing tab hands the panel about a founding price: a refused place and a stale copy. */
import { type GroupBilling, PLANS, PRO_PLAN_ID } from "@domain/billing"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { renderToString } from "preact-render-to-string"
import { Router } from "wouter-preact"
import { FREE_OWNER } from "@ui/billing/billing-fixtures.ts"
import { billingStore } from "../state/billing.ts"
import { GroupBillingView } from "./BillingViews.tsx"

// Seed's own catalog sells no founding rate, so this file's copy of it is given one.
Object.assign(PLANS.find((plan) => plan.id === PRO_PLAN_ID)!, {
  founding: { places: 100, amount: 300 },
})

const billing: GroupBilling = {
  ...FREE_OWNER,
  foundingOffer: { places: 100, remaining: 63 },
}

const view = () =>
  renderToString(
    <Router ssrPath="/">
      <GroupBillingView groupId="g" groupName="Home" memberCount={2} ownerName="Ada" />
    </Router>,
  )

describe(`the Billing tab's founding price`, () => {
  it(`holds the price of a saved copy and offers it once the server has answered`, () => {
    billingStore.current.value = { groupId: `g`, billing, stale: true }
    expect(view()).toContain(`billing-price-loading`)

    billingStore.current.value = { groupId: `g`, billing, stale: false }
    expect(view()).toContain(`63 of 100 places left`)
  })

  it(`says the last place went when the checkout was refused for this group`, () => {
    billingStore.current.value = {
      groupId: `g`,
      billing: { ...billing, foundingOffer: null },
      stale: false,
    }
    billingStore.soldOut.value = { groupId: `g`, id: 1 }

    expect(view()).toContain(`billing-sold-out`)
  })
})
