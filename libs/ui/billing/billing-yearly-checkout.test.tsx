/**
 * A free group's checkout for a plan sold yearly: the muted yearly offer while Monthly is chosen,
 * and, once Yearly is, the button that names the year and the sentence that says what is taken
 * today and every year. Kept apart from `billing-screen.test.tsx`, which holds the tab's other
 * states, so neither file grows past the size limit.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { BillingPeriod, type GroupBilling, type Plan } from "@domain/billing"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import { englishLeft, PSEUDO } from "../shell/i18n-testing.ts"
import { GroupBillingPanel, type GroupBillingPanelProps } from "./billing-screen.tsx"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
  testLimits,
} from "../../domain/billing/test-plans.ts"
import { FREE_OWNER, NOW } from "./billing-fixtures.ts"

/** Pro billed per member: €4 a member a month or €40 a year, €8 less, with a 14-day trial. */
const YEARLY_PRO: Plan = { ...TEST_PRO_PLAN, amount: 400, yearlyAmount: 4000 }

/** A plan priced for the whole group, with no trial: €4 a month or €40 a year, €8 less. */
const FLAT_YEARLY: Plan = {
  ...YEARLY_PRO,
  perSeat: false,
  trialDays: 0,
  entitlements: {
    ...TEST_PRO_PLAN.entitlements,
    limits: { ...TEST_PRO_PLAN.entitlements.limits, maxMembers: 6 },
  },
}

/** A catalog whose free plan allows nothing, so a new owner gets the start card. */
const PAID_FROM_SIGN_UP: Plan[] = [
  {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(0, { maxMembers: 1 }) },
  },
  FLAT_YEARLY,
]

/** The owner's one trial went to another group, so the checkout charges today. */
const TRIAL_USED = {
  enabled: true,
  used: true,
  groupId: "019a0000-0000-7000-8000-00000000000b",
  groupName: "Team",
  days: 14,
}

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
let root: HTMLElement | null = null

/** The person's format, pinned, so prices read the same whatever the machine's locale. */
const FORMAT = createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })

async function mount(node: VNode): Promise<void> {
  root ??= document.body.appendChild(document.createElement("div"))
  await act(() =>
    render(<FormatContext.Provider value={FORMAT}>{node}</FormatContext.Provider>, root!)
  )
}

function find(selector: string): HTMLElement {
  const element = root?.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

function has(selector: string): boolean {
  return root?.querySelector(selector) !== null
}

function panel(billing: GroupBilling, props: Partial<GroupBillingPanelProps> = {}): VNode {
  return (
    <GroupBillingPanel
      groupId="019a0000-0000-7000-8000-00000000000a"
      groupName="Team"
      billing={billing}
      memberCount={6}
      ownerName="Maya Chen"
      trial={{ enabled: true, used: false, groupId: null, groupName: null, days: 14 }}
      now={NOW}
      plan={YEARLY_PRO}
      plans={TEST_PLANS}
      {...props}
    />
  )
}

describe("GroupBillingPanel, yearly checkout", () => {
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

  it("offers a flat plan's year in one muted line of the price while Monthly is chosen, on the start card too", async () => {
    await mount(panel(FREE_OWNER, { plan: FLAT_YEARLY }))
    const offer = find("[data-e2e=billing-yearly-offer]")
    expect(offer.textContent).toBe("Or €40 a year, €8 less.")
    expect(offer.className.split(" ")).toContain("text-muted")
    expect(find("[data-e2e=billing-price]").contains(offer)).toBe(true)
    await mount(panel(FREE_OWNER, { plan: FLAT_YEARLY, plans: PAID_FROM_SIGN_UP }))
    expect(find("h3").textContent?.trim()).toBe("Start with Pro")
    expect(find("[data-e2e=billing-price] [data-e2e=billing-yearly-offer]").textContent).toBe(
      "Or €40 a year, €8 less.",
    )
  })

  it("compares group totals on the start card and scales the saving down to one member", async () => {
    const plans = [PAID_FROM_SIGN_UP[0], YEARLY_PRO]
    await mount(panel(FREE_OWNER, { plans }))
    expect(find("[data-e2e=billing-yearly-offer]").textContent).toBe("Or €240 a year, €48 less.")
    await mount(panel(FREE_OWNER, { plans, memberCount: 1, period: BillingPeriod.Yearly }))
    expect(find("[data-e2e=billing-price]").textContent).toContain(
      "€40 a year. €8 less than paying monthly.",
    )
  })

  it("labels the yearly offer per member until the member count is known", async () => {
    await mount(panel(FREE_OWNER, { memberCount: null }))
    expect(find("[data-e2e=billing-yearly-offer]").textContent).toBe(
      "Or €40 per member a year, €8 less per member.",
    )
  })

  it("offers no year under Monthly when the yearly price saves nothing", async () => {
    await mount(panel(FREE_OWNER, { plan: { ...YEARLY_PRO, yearlyAmount: 4800 } }))
    expect(has("[data-e2e=billing-yearly-offer]")).toBe(false)
  })

  it("names the year on the checkout button and what is taken today and every year, once Yearly is chosen", async () => {
    const yearly = { plan: FLAT_YEARLY, period: BillingPeriod.Yearly }
    await mount(panel(FREE_OWNER, { ...yearly, plans: PAID_FROM_SIGN_UP }))
    expect(has("[data-e2e=billing-yearly-offer]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Continue to yearly payment (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "€40 today, then €40 every year until you cancel.",
    )
    await mount(panel(FREE_OWNER, yearly))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Pro yearly (opens Stripe)",
    )
    // A per-member plan takes the yearly price times the members, the owner included.
    await mount(panel(FREE_OWNER, { period: BillingPeriod.Yearly, trial: TRIAL_USED }))
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "€240 today, then €240 every year until you cancel.",
    )
  })

  it("keeps the trial's button under Yearly and says what the year costs once the free days end", async () => {
    await mount(panel(FREE_OWNER, { period: BillingPeriod.Yearly }))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 14-day free trial (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "Free for 14 days, then €240 every year until you cancel.",
    )
  })

  it("names no yearly total for a per-member plan while its members are unknown, and a flat plan's anyway", async () => {
    await mount(panel(FREE_OWNER, { period: BillingPeriod.Yearly, memberCount: null }))
    expect(find("[data-e2e=billing-price]").textContent).toBe(
      "Pro costs €40 per member a year. €8 less per member than paying monthly.",
    )
    expect(has("[data-e2e=billing-renewal]")).toBe(false)
    await mount(
      panel(FREE_OWNER, { plan: FLAT_YEARLY, period: BillingPeriod.Yearly, memberCount: null }),
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "€40 today, then €40 every year until you cancel.",
    )
  })

  it("offers no year and names no renewal for a plan sold monthly only, its button unchanged", async () => {
    await mount(panel(FREE_OWNER, { plan: TEST_PRO_PLAN, period: BillingPeriod.Yearly }))
    expect(has("[data-e2e=billing-yearly-offer]")).toBe(false)
    expect(has("[data-e2e=billing-renewal]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 14-day free trial (opens Stripe)",
    )
  })

  it("shows no English outside the catalogs: an en-XA render of the offer, the yearly buttons and the renewals is all pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={PSEUDO}>
        {panel(FREE_OWNER)}
        {panel(FREE_OWNER, { plan: FLAT_YEARLY })}
        {panel(FREE_OWNER, { period: BillingPeriod.Yearly })}
        {panel(FREE_OWNER, { period: BillingPeriod.Yearly, trial: TRIAL_USED })}
        {panel(FREE_OWNER, {
          plan: FLAT_YEARLY,
          plans: PAID_FROM_SIGN_UP,
          period: BillingPeriod.Yearly,
        })}
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, ["Team", "Pro"])).toEqual([])
    // The render reached every new sentence: each one's data-e2e hook is on the page.
    expect(root?.querySelectorAll("[data-e2e=billing-yearly-offer]").length).toBe(2)
    expect(root?.querySelectorAll("[data-e2e=billing-renewal]").length).toBe(3)
    expect(document.body.textContent).toContain(PSEUDO.t(`GroupBillingPanel.continueToPaymentYear`))
  })
})
