/**
 * The Billing tab under a plan with a limited founding rate: what a buyer is offered, what a lost
 * place says, and what a founding member reads about their price, in a happy-dom page.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { BillingPeriod, type GroupBilling, type Plan, PRO_PLAN_ID } from "@domain/billing"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { GroupBillingPanel, type GroupBillingPanelProps } from "./billing-screen.tsx"
import { SellingContext } from "./selling.ts"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  testLimits,
} from "../../domain/billing/test-plans.ts"
import {
  asMember,
  ENDING_OWNER,
  FREE_OWNER,
  NOW,
  PRO_OWNER,
  TRIAL_OWNER,
} from "./billing-fixtures.ts"

/** $4 a month or $40 a year for the group, with 100 founding places at $3 or $30. */
const FOUNDING_PLAN: Plan = {
  ...TEST_PRO_PLAN,
  name: `Household`,
  currency: `USD`,
  amount: 400,
  yearlyAmount: 4000,
  perSeat: false,
  trialDays: 0,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
}

/** A catalog whose free plan allows nothing, so a new owner's card asks them to start the paid one. */
const PAID_FROM_SIGN_UP: Plan[] = [
  {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(0, { maxMembers: 1 }) },
  },
  FOUNDING_PLAN,
]

const OFFERED: GroupBilling = { ...FREE_OWNER, foundingOffer: { places: 100, remaining: 63 } }

/** A subscriber on the founding rate, billed monthly. */
const MEMBER: GroupBilling = { ...PRO_OWNER, seatPrice: null, founding: true }

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
let root: HTMLElement | null = null

beforeAll(() => {
  globalThis.document = window.document as unknown as Document
})

afterEach(() => {
  if (root) {
    render(null, root)
    root.remove()
    root = null
  }
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const FORMAT = createFormatters({ locale: `en-US`, timeZone: `UTC`, hourCycle: null })

function panel(billing: GroupBilling, props: Partial<GroupBillingPanelProps> = {}): VNode {
  return (
    <FormatContext.Provider value={FORMAT}>
      <GroupBillingPanel
        groupId="019a0000-0000-7000-8000-00000000000a"
        groupName="Team"
        billing={billing}
        memberCount={2}
        ownerName="Maya Chen"
        trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
        now={NOW}
        plan={FOUNDING_PLAN}
        plans={TEST_PLANS}
        {...props}
      />
    </FormatContext.Provider>
  )
}

async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = root?.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const has = (selector: string): boolean => root?.querySelector(selector) !== null
const text = (selector = `[data-e2e="billing-plan"]`): string =>
  (find(selector).textContent ?? "").replace(/\s+/g, " ")

/** The text a button's `aria-describedby` points at. */
function describedBy(selector: string): string {
  const id = find(selector).getAttribute("aria-describedby")
  if (!id) throw new Error(`${selector} is described by nothing`)
  return text(`#${id}`)
}

describe("the founding offer", () => {
  it("offers a free group's owner the founding price, the struck regular one and the places left", async () => {
    await mount(panel(OFFERED))

    expect(text(`[data-e2e="billing-price"]`)).toContain(`$3 a month regular price $4`)
    expect(find(`[data-e2e="billing-price"] s`).textContent).toBe(`$4`)
    expect(text(`[data-e2e="billing-yearly-offer"]`)).toContain(`$30`)
    expect(text(`[data-e2e="billing-yearly-offer"]`)).toContain(`$6 less`)
    expect(text(`[data-e2e="billing-founding"]`)).toContain(`63 of 100 places left`)
  })

  it("compares the whole group's founding prices in both periods", async () => {
    const plan = { ...FOUNDING_PLAN, perSeat: true }
    await mount(panel(OFFERED, { plan }))
    expect(text("[data-e2e=billing-yearly-offer]")).toBe("Or $60 a year, $12 less.")
    await mount(panel(OFFERED, { plan, period: BillingPeriod.Yearly }))
    expect(text("[data-e2e=billing-price]")).toContain("$60 a year. $12 less than paying monthly.")
  })

  it("offers the yearly founding price when yearly is chosen", async () => {
    await mount(panel(OFFERED, { period: BillingPeriod.Yearly }))

    expect(text(`[data-e2e="billing-price"]`)).toContain(`$30 a year regular price $40`)
    expect(text(`[data-e2e="billing-renewal"]`)).toContain(`$30`)
  })

  it("names the paid plan beside the offer, under the heading that names the current one", async () => {
    await mount(panel(OFFERED))
    expect(text(`h3`)).toContain(`Free plan`)
    expect(text(`[data-e2e="billing-offer-plan"]`)).toBe(`Household plan`)

    await mount(panel(OFFERED, { stale: true }))
    expect(text(`[data-e2e="billing-offer-plan"]`)).toBe(`Household plan`)

    await mount(panel(FREE_OWNER))
    expect(has(`[data-e2e="billing-offer-plan"]`)).toBe(false)
  })

  it("names the paid plan once when the card's heading already does", async () => {
    await mount(panel(OFFERED, { plans: PAID_FROM_SIGN_UP }))

    expect(text(`h3`)).toContain(`Start with Household`)
    expect(has(`[data-e2e="billing-offer-plan"]`)).toBe(false)
  })

  it("labels the struck price where everyone can see it", async () => {
    await mount(panel(OFFERED))

    const label = find(`[data-e2e="billing-price"] s`).parentElement!
    expect(label.textContent).toBe(`regular price $4`)
    expect(label.querySelector(`.sr-only`)).toBeNull()
  })

  it("says what is taken today and at each renewal, for the chosen period and every seat", async () => {
    await mount(panel(OFFERED))
    expect(text(`[data-e2e="billing-renewal"]`)).toBe(
      `$3 today, then $3 every month until you cancel.`,
    )
    await mount(panel(OFFERED, { period: BillingPeriod.Yearly }))
    expect(text(`[data-e2e="billing-renewal"]`)).toBe(
      `$30 today, then $30 every year until you cancel.`,
    )
    const plan = { ...FOUNDING_PLAN, perSeat: true }
    await mount(panel(OFFERED, { plan }))
    expect(text(`[data-e2e="billing-renewal"]`)).toBe(
      `$6 today, then $6 every month until you cancel.`,
    )
    await mount(panel(OFFERED, { plan, memberCount: null }))
    expect(has(`[data-e2e="billing-renewal"]`)).toBe(false)
  })

  it("says nothing is taken today when a trial comes first", async () => {
    const plan = { ...FOUNDING_PLAN, trialDays: 14 }
    await mount(panel(OFFERED, { plan }))
    expect(text(`[data-e2e="billing-renewal"]`)).toBe(
      `Free for 14 days, then $3 every month until you cancel.`,
    )
    await mount(panel(OFFERED, { plan, period: BillingPeriod.Yearly }))
    expect(text(`[data-e2e="billing-renewal"]`)).toBe(
      `Free for 14 days, then $30 every year until you cancel.`,
    )
  })

  it("warns before checkout that leaving or changing the period loses the price for good", async () => {
    for (const period of [BillingPeriod.Monthly, BillingPeriod.Yearly]) {
      await mount(panel(OFFERED, { period }))
      expect(text(`[data-e2e="billing-founding"]`)).toContain(
        `If you cancel and your plan ends, or you change the billing period, you lose this price for good.`,
      )
    }
  })

  it("tells the checkout that the founding price was on screen", async () => {
    const sent: unknown[] = []
    await mount(panel(OFFERED, { onCheckout: (...args) => sent.push(args) }))
    await act(() => find(`[data-e2e="billing-checkout"]`).click())

    expect(sent).toEqual([[PRO_PLAN_ID, BillingPeriod.Monthly, true]])
  })

  it("shows the regular price and no trace of the offer without one", async () => {
    const sent: unknown[] = []
    await mount(panel(FREE_OWNER, { onCheckout: (...args) => sent.push(args) }))
    await act(() => find(`[data-e2e="billing-checkout"]`).click())

    expect(text(`[data-e2e="billing-price"]`)).toContain(`$4`)
    expect(has(`[data-e2e="billing-founding"]`)).toBe(false)
    expect(has(`s`)).toBe(false)
    expect(sent).toEqual([[PRO_PLAN_ID, BillingPeriod.Monthly, false]])
  })

  it("shows nothing of the offer to a member, or where the app may not sell", async () => {
    await mount(panel(asMember(OFFERED)))
    expect(has(`[data-e2e="billing-founding"]`)).toBe(false)
    expect(has(`s`)).toBe(false)

    await mount(<SellingContext.Provider value={false}>{panel(OFFERED)}</SellingContext.Provider>)
    expect(has(`[data-e2e="billing-founding"]`)).toBe(false)
    expect(has(`s`)).toBe(false)
  })

  it("holds back price, count and checkout while only a saved copy is shown", async () => {
    await mount(panel(OFFERED, { stale: true }))

    expect(has(`[data-e2e="billing-price"]`)).toBe(false)
    expect(has(`[data-e2e="billing-founding"]`)).toBe(false)
    expect(has(`[data-e2e="billing-price-loading"]`)).toBe(true)
    expect(find<HTMLButtonElement>(`[data-e2e="billing-checkout"]`).disabled).toBe(true)
  })

  it("leaves a plan without a founding rate as it is while a saved copy is shown", async () => {
    await mount(panel(FREE_OWNER, { stale: true, plan: { ...FOUNDING_PLAN, founding: undefined } }))

    expect(has(`[data-e2e="billing-price"]`)).toBe(true)
    expect(find<HTMLButtonElement>(`[data-e2e="billing-checkout"]`).disabled).toBe(false)
  })
})

describe("a founding place lost at checkout", () => {
  it("says so above the regular price, takes focus, and continues at that price", async () => {
    const sent: unknown[] = []
    await mount(panel(OFFERED))
    await mount(panel(FREE_OWNER, { soldOut: 1, onCheckout: (...args) => sent.push(args) }))

    const notice = find(`[data-e2e="billing-sold-out"]`)
    expect(document.activeElement === notice).toBe(true)
    expect(notice.getAttribute("tabindex")).toBe("-1")
    expect(notice.textContent).toContain(`No founding places left`)
    expect(notice.textContent).toContain(`Household now costs $4 a month`)
    expect(notice.textContent).toContain(`You have not been charged`)
    expect(
      notice.compareDocumentPosition(find(`[data-e2e="billing-price"]`)) &
        window.Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(text(`[data-e2e="billing-checkout"]`)).toContain(`Continue at $4 a month`)

    await act(() => find(`[data-e2e="billing-checkout"]`).click())
    expect(sent).toEqual([[PRO_PLAN_ID, BillingPeriod.Monthly, false]])
  })

  it("asks to try again when the fresh read offers a place again", async () => {
    await mount(panel(OFFERED, { soldOut: 1 }))

    expect(text(`[data-e2e="billing-sold-out"]`)).toContain(`We couldn't hold a place. Try again.`)
    expect(text(`[data-e2e="billing-sold-out"]`)).not.toContain(`No founding places left`)
  })

  it("tells nothing of a lost place to a member, who cannot subscribe", async () => {
    await mount(panel(asMember(FREE_OWNER), { soldOut: 1 }))

    expect(has(`[data-e2e="billing-sold-out"]`)).toBe(false)
  })
})

describe("a founding member", () => {
  it("reads their own price, the struck regular one and that it is kept", async () => {
    await mount(panel(MEMBER))

    expect(text(`[data-e2e="billing-seats"]`)).toContain(`$3 a month regular price $4`)
    expect(text(`[data-e2e="billing-seats"]`)).toContain(
      `Founding price, kept while you stay on monthly billing.`,
    )
  })

  it("is warned on the switch and cancel buttons that the price is lost, with no empty saving", async () => {
    await mount(panel(MEMBER))

    expect(text(`[data-e2e="billing-row-period"]`)).toContain(`Yearly costs $40 a year.`)
    expect(text(`[data-e2e="billing-row-period"]`)).not.toContain(`less`)
    expect(describedBy(`[data-e2e="billing-portal-period"]`)).toContain(
      `Switching ends your founding price for good.`,
    )
    expect(describedBy(`[data-e2e="billing-portal-cancel"]`)).toContain(
      `If you subscribe again later, you pay the regular price.`,
    )
  })

  it("reads the price lost by a switch from yearly, and keeps the price in a trial", async () => {
    await mount(panel({ ...MEMBER, period: BillingPeriod.Yearly }))
    expect(text(`[data-e2e="billing-seats"]`)).toContain(`$30 a year regular price $40`)
    expect(text(`[data-e2e="billing-row-period"]`)).toContain(`Monthly costs $4 a month.`)

    await mount(panel({ ...TRIAL_OWNER, seatPrice: null, founding: true }))
    expect(text(`[data-e2e="billing-founding-member"]`)).toContain(`$3 a month regular price $4`)
    expect(describedBy(`[data-e2e="billing-portal-cancel"]`)).toContain(`you pay the regular price`)
  })

  it("is told to renew before the end date to keep the price", async () => {
    await mount(panel({ ...ENDING_OWNER, seatPrice: null, founding: true }))

    expect(text(`[data-e2e="billing-founding-renew"]`)).toMatch(
      /^Renew before .+ to keep \$3 a month\.$/,
    )
  })

  it("is the owner alone: a member reads no founding price", async () => {
    await mount(panel(asMember(MEMBER)))

    expect(root?.textContent).not.toContain(`ounding price`)
  })

  it("is not warned when the subscription is at the regular price", async () => {
    await mount(panel({ ...PRO_OWNER, seatPrice: null }))

    expect(has(`s`)).toBe(false)
    expect(find(`[data-e2e="billing-portal-cancel"]`).getAttribute("aria-describedby")).toBeNull()
  })
})
