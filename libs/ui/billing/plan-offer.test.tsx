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
import type { GroupBilling, ProductOffer } from "@domain/billing"
import { FREE_OWNER, PRO_OWNER } from "./billing-fixtures.ts"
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
    expect(offer).toContain("€99")
    expect(offer).toContain("One payment. No renewal.")
    expect(offer).toContain("until 10 January 2027 (UTC), then €149")
    expect(offer).not.toContain("subscription")
    await act(() => find("plan-offer-buy")!.click())
    expect(bought).toEqual(["plan_launch"])
  })

  it("names only the end when no price follows", async () => {
    await panel({ billing: { ...OFFERED, products: [{ ...OFFER, then: undefined }] } })

    expect(find("plan-offer")!.textContent).toContain("On sale until 10 January 2027 (UTC).")
    expect(find("plan-offer")!.textContent).not.toContain("then")
  })

  it("tells a subscriber the subscription ends and is not charged again", async () => {
    await panel({ billing: { ...PRO_OWNER, products: [OFFER] } })

    expect(find("plan-offer")!.textContent).toContain(
      "Your subscription ends at the end of the current period and is not charged again.",
    )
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
    expect(find("billing-owned")!.textContent).toBe("Bought with one payment. It doesn't renew.")
    expect(find("billing-checkout")).toBeNull()
    expect(find("plan-offer")).toBeNull()
  })

  it("says when the replaced subscription ends and offers nothing more to do with it", async () => {
    await panel({
      billing: {
        ...PRO_OWNER,
        owned: true,
        seatPrice: null,
        cancelAtPeriodEnd: true,
        currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
      },
    })

    expect(find("billing-owned-subscription")!.textContent).toContain(
      "Your subscription ends on 4 November 2026 and is not charged again.",
    )
    expect(find("billing-row-card")).toBeNull()
    expect(find("billing-row-cancel")).toBeNull()
    expect(find("billing-renew")).toBeNull()
    expect(find("billing-row-invoices")).not.toBeNull()
  })

  it("lets an owner cancel a subscription that still renews, saying they lose nothing", async () => {
    await panel({ billing: { ...PRO_OWNER, owned: true, seatPrice: null } })

    expect(find("billing-row-cancel")!.textContent).toContain(
      "You own Pro, so cancelling loses nothing.",
    )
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
    expect(view.querySelector("[data-e2e=purchase] bdi")!.textContent).toBe("Pro")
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
