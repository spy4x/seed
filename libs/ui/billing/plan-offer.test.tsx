/**
 * A plan sold for one payment on the billing tab, in a happy-dom page: the offer and what an owner
 * of the plan reads.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import {
  BillingStatus,
  findPlan,
  type GroupBilling,
  PRO_PLAN_ID,
  type ProductOffer,
} from "@domain/billing"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  testLimits,
} from "../../domain/billing/test-plans.ts"
import { ENDING_OWNER, FREE_OWNER, PRO_OWNER } from "./billing-fixtures.ts"
import { GroupBillingPanel, type GroupBillingPanelProps } from "./billing-screen.tsx"
import { GroupPurchases } from "./group-purchases.tsx"
import { PurchaseList } from "./purchase-list.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

const OFFER: ProductOffer = {
  id: "plan_launch",
  amount: 9900,
  currency: "EUR",
  grantsPlan: "pro",
  availableUntil: "2027-01-11T00:00:00.000Z",
  then: { amount: 14900, currency: "EUR" },
}
const OFFERED: GroupBilling = { ...FREE_OWNER, products: [OFFER] }
const OWNED: GroupBilling = { ...FREE_OWNER, planId: "pro", owned: true }
const REPLACED: GroupBilling = { ...ENDING_OWNER, owned: true, seatPrice: null }

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
// East of UTC, so an end shown in the viewer's zone would read as the day after.
const format = createFormatters({ locale: "en-GB", timeZone: "Pacific/Auckland" })

let root: HTMLElement | null = null

async function draw(node: preact.ComponentChild, t = ENGLISH): Promise<HTMLElement> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={t}>
        <FormatContext.Provider value={format}>{node}</FormatContext.Provider>
      </I18nContext.Provider>,
      root!,
    )
  )
  return root
}

const panel = (props: Partial<GroupBillingPanelProps> & { billing: GroupBilling }, t = ENGLISH) =>
  draw(
    <GroupBillingPanel
      groupId="g1"
      groupName="Family"
      memberCount={2}
      ownerName="Ann"
      trial={null}
      plans={TEST_PLANS}
      {...props}
    />,
    t,
  )

const find = (e2e: string) => root!.querySelector<HTMLElement>(`[data-e2e=${e2e}]`)

describe("a plan sold for one payment on the billing tab", () => {
  beforeAll(() => {
    Object.assign(globalThis, { document: window.document })
  })

  afterAll(async () => {
    Object.assign(globalThis, own)
    await window.happyDOM.close()
  })

  afterEach(async () => {
    if (root) await act(() => render(null, root!))
    document.body.innerHTML = ""
    root = null
  })

  it("offers one payment, the last buying day in UTC and the price that follows", async () => {
    const bought: string[] = []
    await panel({ billing: OFFERED, onBuy: (id) => bought.push(id) })

    const offer = find("plan-offer")!.textContent
    expect(find("plan-offer")!.querySelector("h3")!.textContent).toBe("\u2068Pro\u2069, paid once")
    expect(offer).toContain(
      "Everything in the subscription, for the whole group, up to 50 members. Pay once, with no renewal.",
    )
    expect(offer).toContain("€99 until 10 January 2027 (UTC), then €149.")
    expect(find("plan-offer-subscription")).toBeNull()
    await act(() => find("plan-offer-buy")!.click())
    expect(bought).toEqual(["plan_launch"])
  })

  it("names only the end when no price follows", async () => {
    await panel({ billing: { ...OFFERED, products: [{ ...OFFER, then: undefined }] } })

    expect(find("plan-offer")!.textContent).toContain("€99 until 10 January 2027 (UTC).")
    expect(find("plan-offer")!.textContent).not.toContain("then")
  })

  const said = async (billing: Partial<GroupBilling>) => {
    await panel({
      billing: {
        ...PRO_OWNER,
        currentPeriodEnd: new Date("2027-01-20T00:00:00Z"),
        products: [OFFER],
        ...billing,
      },
    })
    return find("plan-offer-subscription")!.textContent
  }

  it("tells a subscriber what buying would do to the subscription", async () => {
    expect(await said({})).toBe(
      "If you buy this, your subscription ends on 20 January 2027 and is not charged again.",
    )
  })

  it("says a cancelled subscription is already ending, bought or not", async () => {
    expect(await said({ cancelAtPeriodEnd: true })).toBe(
      "Your subscription is already cancelled and ends on 20 January 2027. It is not charged again.",
    )
    expect(await said({ cancelAt: new Date("2027-01-20T00:00:00Z") })).toBe(
      "Your subscription is already cancelled and ends on 20 January 2027. It is not charged again.",
    )
    expect(await said({ cancelAt: new Date("2027-02-24T00:00:00Z") })).toBe(
      "If you buy this, your subscription ends on 20 January 2027 and is not charged again.",
    )
  })

  it("says a failed payment may still be collected after a purchase", async () => {
    expect(await said({ status: BillingStatus.PastDue })).toBe(
      "If you buy this, your subscription ends on 20 January 2027 and does not renew. Until then, Stripe may still try to collect the payment that failed.",
    )
  })

  it("still says it after a failed payment moved the group to the free plan", async () => {
    expect(await said({ planId: "free", status: BillingStatus.PastDue })).toContain(
      "Stripe may still try to collect the payment that failed.",
    )
  })

  it("names no date for a subscription whose period end is unknown", async () => {
    expect(await said({ currentPeriodEnd: null })).toBe(
      "If you buy this, your subscription ends at the end of the current period and is not charged again.",
    )
  })

  it("says nothing of ending a subscription to a plan the purchase would not replace", async () => {
    const team = { ...TEST_PRO_PLAN, id: "team", name: "Team" }
    await panel({
      billing: { ...PRO_OWNER, planId: "team", products: [OFFER] },
      plans: [...TEST_PLANS, team],
    })

    expect(find("plan-offer")).not.toBeNull()
    expect(find("plan-offer-subscription")).toBeNull()
  })

  it("fills the offer's button only beside a subscription that still renews and is paid", async () => {
    const outlined = async (billing: GroupBilling) => {
      if (root) await act(() => render(null, root!))
      document.body.innerHTML = ""
      await panel({ billing: { ...billing, products: [OFFER] } })
      // The outline button is the only one of the two with a border.
      return find("plan-offer-buy")!.className.split(" ").includes("border")
    }

    expect([
      await outlined(FREE_OWNER),
      await outlined(PRO_OWNER),
      await outlined({ ...PRO_OWNER, cancelAtPeriodEnd: true }),
      await outlined({ ...PRO_OWNER, cancelAt: new Date("2026-11-04T00:00:00Z") }),
      await outlined({ ...PRO_OWNER, cancelAt: new Date("2027-02-24T00:00:00Z") }),
      await outlined({ ...PRO_OWNER, status: BillingStatus.PastDue }),
    ]).toEqual([true, false, true, true, false, true])
  })

  it("promises the granted plan's refund, and none for a plan without one", async () => {
    await panel({ billing: OFFERED, plans: [{ ...TEST_PRO_PLAN, refundDays: 30 }] })
    expect(find("plan-offer")!.textContent).toContain(
      "Changed your mind? Ask within 30 days for a full refund.",
    )

    await act(() => render(null, root!))
    document.body.innerHTML = ""
    await panel({ billing: OFFERED, plans: [{ ...TEST_PRO_PLAN, refundDays: undefined }] })
    expect(find("plan-offer")!.textContent).not.toContain("refund")
  })

  it("shows the confirmation in place of the subscription card while a plan is paid for", async () => {
    await panel({ billing: OFFERED, planConfirming: true })

    expect(find("billing-purchase-confirming")!.textContent).toBe(
      "If you paid, this page updates on its own once Stripe confirms it. This can take a few days, so don't pay again.",
    )
    expect(document.activeElement).toBe(find("billing-purchase-confirming"))
    expect(find("billing-checkout")).toBeNull()
    expect(root!.querySelector("h3")).toBeNull()
    expect(find("plan-offer")).toBeNull()
  })

  it("puts the line about joining someone else's group below both options", async () => {
    const none = {
      ...TEST_FREE_PLAN,
      entitlements: {
        ...TEST_FREE_PLAN.entitlements,
        limits: testLimits(0, { maxMembers: 1 }),
      },
    }
    await panel({
      billing: OFFERED,
      plans: [none, TEST_PRO_PLAN],
    })

    const join = find("billing-join-instead")!
    const after = find("plan-offer")!.compareDocumentPosition(join) &
      window.Node.DOCUMENT_POSITION_FOLLOWING
    expect(after).toBeTruthy()
  })

  it("offers nothing and starts no subscription while a payment is being confirmed", async () => {
    await panel({ billing: OFFERED, purchaseConfirming: true })

    expect(find("plan-offer")).toBeNull()
    expect(find("billing-checkout")).toBeNull()
  })

  it("keeps a plan's offer out of the one-time purchases", async () => {
    await draw(
      <GroupPurchases
        billing={OFFERED}
        groupName="Family"
        confirming={false}
        buying={null}
        onBuy={() => {}}
      />,
    )

    expect(find("group-purchases")).toBeNull()
  })

  it("tells an owner of the plan it is bought, with no checkout and no offer", async () => {
    await panel({ billing: { ...OWNED, products: [] } })

    expect(find("billing-plan")!.dataset.state).toBe("owned")
    expect(find("billing-owned")!.textContent).toBe("Paid once, with no renewal.")
    expect(find("billing-owned-subscription")?.textContent).toBeUndefined()
    expect(find("billing-checkout")).toBeNull()
    expect(find("plan-offer")).toBeNull()
  })

  it("warns that Stripe may retry a failed payment on the replaced subscription", async () => {
    await panel({ billing: { ...REPLACED, status: BillingStatus.PastDue } })

    expect(find("billing-owned-subscription")!.textContent).toBe(
      "Your subscription ends on 4 November 2026 and does not renew. Until then, Stripe may still try to collect the payment that failed.",
    )
  })

  it("says when the replaced subscription ends and offers nothing more to do with it", async () => {
    await panel({ billing: REPLACED })

    expect(find("billing-owned-subscription")!.textContent).toBe(
      "Your subscription ends on 4 November 2026 and is not charged again.",
    )
    expect(find("billing-row-card")).toBeNull()
    expect(find("billing-row-cancel")).toBeNull()
    expect(find("billing-renew")).toBeNull()
    expect(find("billing-row-invoices")).not.toBeNull()
  })

  it("treats a replaced subscription ending on a cancel_at date within its period as ending", async () => {
    await panel({
      billing: {
        ...PRO_OWNER,
        owned: true,
        seatPrice: null,
        cancelAt: new Date("2026-11-04T00:00:00Z"),
      },
    })

    expect(find("billing-owned-subscription")!.textContent).toBe(
      "Your subscription ends on 4 November 2026 and is not charged again.",
    )
    expect(find("billing-row-card") === null).toBe(true)
    expect(find("billing-row-cancel") === null).toBe(true)
    expect(find("billing-row-invoices") !== null).toBe(true)
  })

  it("keeps card and cancel controls when a replaced subscription ends after its period", async () => {
    await panel({
      billing: {
        ...PRO_OWNER,
        owned: true,
        seatPrice: null,
        cancelAt: new Date("2026-12-24T00:00:00Z"),
      },
    })

    expect(find("billing-owned-subscription") === null).toBe(true)
    expect(find("billing-row-card") !== null).toBe(true)
    expect(find("billing-row-cancel") !== null).toBe(true)
    expect(find("billing-row-invoices") !== null).toBe(true)
  })

  it("lets an owner cancel a subscription that still renews, saying they lose nothing", async () => {
    await panel({ billing: { ...PRO_OWNER, owned: true, seatPrice: null } })

    const row = find("billing-row-cancel")!.textContent
    expect(row).toContain("Cancel your subscription")
    expect(find("billing-portal-cancel")!.textContent).toBe("Cancel subscription (opens Stripe)")
    expect(row).toContain("This group already has Pro, so cancelling loses nothing.")
    expect(row).not.toMatch(/Cancel Pro|Cancel plan|bought/)
    expect(find("billing-row-period")).toBeNull()
  })

  it("names a plan bought once by its plan in the purchase history, not by its product id", async () => {
    const view = await draw(
      <PurchaseList
        products={[{ id: "plan-once", amount: 9900, currency: "EUR", grantsPlan: "pro" }]}
        purchases={[{
          id: "p1",
          productId: "plan-once",
          quantity: 1,
          amount: 9900,
          currency: "EUR",
          purchasedAt: "2026-12-01T00:00:00.000Z",
          refundedAt: null,
        }]}
        t={ENGLISH}
      />,
    )
    expect(view.querySelector("[data-e2e=purchase] bdi")!.textContent).toBe(
      findPlan(PRO_PLAN_ID)!.name,
    )
  })

  it("shows a refunded purchase as refunded", async () => {
    await draw(
      <GroupPurchases
        billing={{
          ...FREE_OWNER,
          purchases: [{
            id: "019b0000-0000-7000-8000-000000000001",
            productId: "plan_launch",
            quantity: 1,
            amount: 9900,
            currency: "eur",
            purchasedAt: "2026-12-24T10:00:00.000Z",
            refundedAt: "2026-12-26T10:00:00.000Z",
          }],
        }}
        groupName="Family"
        confirming={false}
        buying={null}
        onBuy={() => {}}
      />,
    )

    expect(find("purchase")!.textContent).toContain("Refunded")
  })

  it("leaves no English of its own on a translated page", async () => {
    const offered = await panel({ billing: { ...PRO_OWNER, products: [OFFER] } }, PSEUDO)
    expect(englishLeft(offered, ["Pro", "Family", "UTC"])).toEqual([])
  })
})
