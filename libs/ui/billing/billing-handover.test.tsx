/**
 * The Billing tab after a group ownership transfer (https://github.com/spy4x/seed/issues/2868):
 * the handover trial length, the ended and past-due states, and the blocked state while the
 * previous owner's subscription still renews. Kept apart from `billing-screen.test.tsx`, which is
 * already at the file-size limit.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type GroupBilling,
  type PersonTrial,
  type Plan,
  PRO_PLAN_ID,
} from "@domain/billing"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import { TEST_PLANS, TEST_PRO_PLAN } from "../../domain/billing/test-plans.ts"
import { englishLeft, PSEUDO } from "../shell/i18n-testing.ts"
import {
  BillingState,
  billingState,
  GroupBillingPanel,
  type GroupBillingPanelProps,
} from "./billing-screen.tsx"
import { FREE_OWNER, NOW, PAST_DUE_OWNER, PRO_OWNER } from "./billing-fixtures.ts"

const GROUP_ID = "019a0000-0000-7000-8000-00000000000a"
const YEARLY_PRO: Plan = { ...TEST_PRO_PLAN, amount: 400, yearlyAmount: 4000 }
const FOUNDING_PLAN: Plan = {
  ...TEST_PRO_PLAN,
  name: "Household",
  currency: "USD",
  amount: 400,
  yearlyAmount: 4000,
  perSeat: false,
  trialDays: 0,
  founding: { places: 100, amount: 300, yearlyAmount: 3000 },
}
const OFFER = { places: 100, remaining: 63 }

const UNUSED_TRIAL: PersonTrial = {
  enabled: true,
  used: false,
  groupId: null,
  groupName: null,
  days: 14,
}
const USED_TRIAL: PersonTrial = {
  enabled: true,
  used: true,
  groupId: "019a0000-0000-7000-8000-00000000000b",
  groupName: "Other team",
  days: 14,
}

const ENDED_TRANSFER: GroupBilling = {
  ...FREE_OWNER,
  status: BillingStatus.Canceled,
  handoverTrialDays: 0,
}

const ENDING_TRANSFER: GroupBilling = {
  ...PRO_OWNER,
  subscribed: false,
  hasCustomer: false,
  cancelAtPeriodEnd: true,
  notice: null,
  handoverTrialDays: 31,
}

const PAST_DUE_GRACE_TRANSFER: GroupBilling = {
  ...PAST_DUE_OWNER,
  subscribed: false,
  hasCustomer: false,
  cancelAtPeriodEnd: true,
  notice: null,
  handoverTrialDays: 2,
}

const PAST_DUE_EXPIRED_TRANSFER: GroupBilling = {
  ...PAST_DUE_GRACE_TRANSFER,
  planId: FREE_PLAN_ID,
  handoverTrialDays: 0,
}

const RENEWING_TRANSFER: GroupBilling = {
  ...PRO_OWNER,
  subscribed: false,
  hasCustomer: false,
  notice: null,
  handoverTrialDays: 0,
}

const EUR = createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: null })
const USD = createFormatters({ locale: "en-US", timeZone: "UTC", hourCycle: null })

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
let root: HTMLElement | null = null

function panel(
  billing: GroupBilling,
  props: Partial<GroupBillingPanelProps> = {},
  format = EUR,
): VNode {
  return (
    <FormatContext.Provider value={format}>
      <GroupBillingPanel
        groupId={GROUP_ID}
        groupName="Team"
        billing={billing}
        memberCount={6}
        ownerName="Maya Chen"
        trial={UNUSED_TRIAL}
        now={NOW}
        plans={TEST_PLANS}
        {...props}
      />
    </FormatContext.Provider>
  )
}

async function mount(node: VNode): Promise<void> {
  root ??= document.body.appendChild(document.createElement("div"))
  await act(() => render(node, root!))
}

function find(selector: string): HTMLElement {
  const element = root?.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

function has(selector: string): boolean {
  return root?.querySelector(selector) !== null
}

async function clickCheckout(): Promise<void> {
  await act(() => {
    find("[data-e2e=billing-checkout]").click()
  })
}

function expectRenewingHidden(): void {
  expect(find("[data-e2e=billing-handover-renewing]").textContent).toBe(
    "The previous owner's plan is still active. Refresh in a moment to choose a plan.",
  )
  expect(has("[aria-label='Billing period']")).toBe(false)
  expect(has("[data-e2e=billing-price]")).toBe(false)
  expect(has("[data-e2e=billing-price-loading]")).toBe(false)
  expect(has("[data-e2e=billing-founding]")).toBe(false)
  expect(has("[data-e2e=billing-offer-plan]")).toBe(false)
  expect(has("[data-e2e=billing-sold-out]")).toBe(false)
  expect(has("[data-e2e=billing-checkout]")).toBe(false)
  expect(has("[data-e2e=billing-fine-print]")).toBe(false)
  expect(has("[data-e2e=billing-status]")).toBe(false)
}

describe("GroupBillingPanel after a transfer of ownership", () => {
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

  it("promises no trial on monthly, yearly, and founding checkout after an ended transfer", async () => {
    await mount(panel(ENDED_TRANSFER))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Pro (opens Stripe)",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)

    await mount(panel(ENDED_TRANSFER, { plan: YEARLY_PRO, period: BillingPeriod.Yearly }))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Pro yearly (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "€240 today, then €240 every year until you cancel.",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)

    await mount(
      panel(
        { ...ENDED_TRANSFER, foundingOffer: OFFER },
        { plan: FOUNDING_PLAN, period: BillingPeriod.Monthly },
        USD,
      ),
    )
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Household (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "$3 today, then $3 every month until you cancel.",
    )
    expect(has("[data-e2e=billing-offer-plan]")).toBe(true)
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)
  })

  it("shows the handover end date, hides the duplicate plan heading, and submits the 31-day trial", async () => {
    const checkouts: [string, BillingPeriod, boolean][] = []
    await mount(
      panel(
        { ...ENDING_TRANSFER, foundingOffer: OFFER },
        {
          plan: FOUNDING_PLAN,
          period: BillingPeriod.Monthly,
          stale: true,
          onCheckout: (planId, period, founding) => checkouts.push([planId, period, founding]),
        },
        USD,
      ),
    )
    expect(find("h3").textContent).toContain("Household plan")
    expect(find("[data-e2e=billing-status]").textContent).toBe("· Ends on November 4, 2026")
    expect(has("[data-e2e=billing-offer-plan]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )

    await mount(
      panel(
        { ...ENDING_TRANSFER, foundingOffer: OFFER },
        {
          plan: YEARLY_PRO,
          period: BillingPeriod.Yearly,
          onCheckout: (planId, period, founding) => checkouts.push([planId, period, founding]),
        },
      ),
    )
    expect(find("h3").textContent).toContain("Pro plan")
    expect(find("[data-e2e=billing-status]").textContent).toBe("· Ends on 4 November 2026")
    expect(has("[data-e2e=billing-offer-plan]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "Free for 31 days, then €240 every year until you cancel.",
    )
    await clickCheckout()
    expect(checkouts).toEqual([[PRO_PLAN_ID, BillingPeriod.Yearly, false]])
  })

  it("keeps the handover trial and hides trial-used when the owner used a personal trial", async () => {
    await mount(panel(ENDING_TRANSFER, { trial: USED_TRIAL }))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)

    await mount(
      panel(ENDING_TRANSFER, {
        trial: USED_TRIAL,
        plan: YEARLY_PRO,
        period: BillingPeriod.Yearly,
      }),
    )
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "Free for 31 days, then €240 every year until you cancel.",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)

    await mount(
      panel(
        { ...ENDING_TRANSFER, foundingOffer: OFFER },
        { trial: USED_TRIAL, plan: FOUNDING_PLAN, period: BillingPeriod.Monthly },
        USD,
      ),
    )
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )
    expect(find("[data-e2e=billing-renewal]").textContent).toBe(
      "Free for 31 days, then $3 every month until you cancel.",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)
  })

  it("uses the earlier of trialEnd and currentPeriodEnd on an ending trialing transfer", async () => {
    const trialing: GroupBilling = {
      ...ENDING_TRANSFER,
      status: BillingStatus.Trialing,
      trialEnd: new Date("2026-10-26T12:00:00Z"),
      currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
      handoverTrialDays: 5,
    }
    await mount(panel(trialing))
    expect(find("[data-e2e=billing-status]").textContent).toBe("· Ends on 26 October 2026")
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 5-day free trial (opens Stripe)",
    )

    await mount(
      panel({
        ...trialing,
        trialEnd: new Date("2026-11-12T00:00:00Z"),
      }),
    )
    expect(find("[data-e2e=billing-status]").textContent).toBe("· Ends on 4 November 2026")
  })

  it("lets a transferred past-due ending plan within grace check out with its remaining days", async () => {
    const checkouts: [string, BillingPeriod, boolean][] = []
    expect(billingState(PAST_DUE_GRACE_TRANSFER)).toBe(BillingState.FREE)
    await mount(
      panel(PAST_DUE_GRACE_TRANSFER, {
        onCheckout: (planId, period, founding) => checkouts.push([planId, period, founding]),
      }),
    )
    expect(has("[data-e2e=billing-status]")).toBe(false)
    expect(has("[data-e2e=billing-notice]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 2-day free trial (opens Stripe)",
    )
    await clickCheckout()
    expect(checkouts).toEqual([[PRO_PLAN_ID, BillingPeriod.Monthly, false]])
  })

  it("lets a transferred past-due ending plan past grace check out with no trial", async () => {
    const checkouts: [string, BillingPeriod, boolean][] = []
    expect(billingState(PAST_DUE_EXPIRED_TRANSFER)).toBe(BillingState.FREE)
    await mount(
      panel(PAST_DUE_EXPIRED_TRANSFER, {
        onCheckout: (planId, period, founding) => checkouts.push([planId, period, founding]),
      }),
    )
    expect(has("[data-e2e=billing-status]")).toBe(false)
    expect(has("[data-e2e=billing-notice]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Pro (opens Stripe)",
    )
    await clickCheckout()
    expect(checkouts).toEqual([[PRO_PLAN_ID, BillingPeriod.Monthly, false]])
  })

  it("keeps a current paying owner's past-due plan in PAST_DUE within and past grace", async () => {
    for (const billing of [PAST_DUE_OWNER, { ...PAST_DUE_OWNER, planId: FREE_PLAN_ID }]) {
      expect(billingState(billing)).toBe(BillingState.PAST_DUE)
      await mount(panel(billing))
      expect(find("[data-e2e=billing-status]").textContent).toBe("· Payment failed")
      expect(has("[data-e2e=billing-notice]")).toBe(true)
      expect(has("[data-e2e=billing-checkout]")).toBe(false)
    }
  })

  it("hides checkout and offers while the previous owner's plan renews, then shows them once ending", async () => {
    await mount(
      panel(
        { ...RENEWING_TRANSFER, foundingOffer: OFFER },
        { plan: FOUNDING_PLAN, stale: true, soldOut: 1 },
        USD,
      ),
    )
    expectRenewingHidden()

    await mount(
      panel(
        { ...RENEWING_TRANSFER, status: BillingStatus.PastDue, foundingOffer: OFFER },
        { plan: FOUNDING_PLAN, soldOut: 1 },
        USD,
      ),
    )
    expectRenewingHidden()

    await mount(
      panel(
        { ...ENDING_TRANSFER, foundingOffer: OFFER },
        { plan: FOUNDING_PLAN, soldOut: 1 },
        USD,
      ),
    )
    expect(has("[data-e2e=billing-handover-renewing]")).toBe(false)
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 31-day free trial (opens Stripe)",
    )
  })

  it("treats a cancel_at date within the period as ending and after it as still renewing", async () => {
    await mount(
      panel({
        ...RENEWING_TRANSFER,
        cancelAt: new Date("2026-10-28T00:00:00Z"),
        handoverTrialDays: 7,
      }),
    )
    expect(has("[data-e2e=billing-handover-renewing]")).toBe(false)
    expect(find("[data-e2e=billing-status]").textContent).toBe("· Ends on 28 October 2026")
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Start 7-day free trial (opens Stripe)",
    )

    await mount(
      panel({
        ...RENEWING_TRANSFER,
        cancelAt: new Date("2026-12-24T00:00:00Z"),
      }),
    )
    expectRenewingHidden()
  })

  it("promises no trial when the new owner already has a customer", async () => {
    await mount(panel({ ...ENDED_TRANSFER, hasCustomer: true }))
    expect(find("[data-e2e=billing-checkout]").textContent).toBe(
      "Upgrade to Pro (opens Stripe)",
    )
    expect(has("[data-e2e=billing-trial-used]")).toBe(false)
  })

  it("shows no English outside the catalogs for the renewing handover message", async () => {
    await mount(
      <I18nContext.Provider value={PSEUDO}>
        {panel(RENEWING_TRANSFER)}
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, ["Team", "Pro"])).toEqual([])
    expect(find("[data-e2e=billing-handover-renewing]").textContent).toBe(
      PSEUDO.t("GroupBillingPanel.handoverRenewing"),
    )
  })
})
