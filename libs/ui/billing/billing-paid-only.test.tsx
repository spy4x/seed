/**
 * The Billing tab of a product paid from sign-up, whose free plan allows nothing: it names no
 * "Free" plan and offers no "Upgrade", while a product with a real free plan keeps both words. Also
 * the opens-elsewhere arrow on the buttons that open the provider. Kept apart from
 * `billing-screen.test.tsx`, which holds the tab's other states, so neither file grows past the
 * size limit.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  BillingNoticeKind,
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type GroupBilling,
  type Plan,
} from "@domain/billing"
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
import {
  asMember,
  ENDING_OWNER,
  FREE_OWNER,
  GIFT_OWNER,
  NOW,
  PAST_DUE_OWNER,
  PRO_OWNER,
  TRIAL_OWNER,
} from "./billing-fixtures.ts"

/** A plan priced for the whole group, with no trial: €4 a month or €40 a year. */
const FLAT_PRO: Plan = {
  ...TEST_PRO_PLAN,
  amount: 400,
  yearlyAmount: 4000,
  perSeat: false,
  trialDays: 0,
}

/** A catalog whose free plan allows nothing, as a product paid from sign-up sets it. */
const PAID_ONLY: Plan[] = [
  {
    ...TEST_FREE_PLAN,
    entitlements: { ...TEST_FREE_PLAN.entitlements, limits: testLimits(0, { maxMembers: 1 }) },
  },
  FLAT_PRO,
]

/** A group whose paid plan was cancelled and has ended. */
const LAPSED_OWNER: GroupBilling = {
  ...FREE_OWNER,
  status: BillingStatus.Canceled,
  hasCustomer: true,
}

/** A cancelled plan whose period end the provider did not report. */
const ENDING_NO_DATE: GroupBilling = { ...ENDING_OWNER, currentPeriodEnd: null }

/** A failed payment whose grace period is over, so the group is on the free plan. */
const GRACE_OVER_OWNER: GroupBilling = {
  ...PAST_DUE_OWNER,
  planId: FREE_PLAN_ID,
  notice: { kind: BillingNoticeKind.PaymentFailed, at: NOW, daysLeft: 0 },
}

/** What a paid-only product's tab must not say: the free plan's name, or an upgrade from it. */
const FREE_WORDS = /\bFree\b|Upgrade|free plan/

const window = new Window({ url: "http://app.localhost/" })
const own = { document: globalThis.document }
let root: HTMLElement | null = null

/** The person's format, pinned, so dates and prices read the same whatever the machine's locale. */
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

function heading(): string | undefined {
  return find("h3").textContent?.trim()
}

/** The words of a button that opens the provider, once it is seen to carry one hidden arrow. */
function opener(name: string): string | null {
  const button = find(`[data-e2e=${name}]`)
  expect(button.querySelectorAll("svg[aria-hidden=true]").length).toBe(1)
  return button.textContent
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
      plans={PAID_ONLY}
      {...props}
    />
  )
}

describe("GroupBillingPanel, paid from sign-up", () => {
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

  describe("when the free plan allows nothing", () => {
    it("keeps a new owner's start card, with the arrow on its button", async () => {
      await mount(panel(FREE_OWNER))
      expect(heading()).toBe("Start with Pro")
      expect(opener("billing-checkout")).toBe("Continue to payment (opens Stripe)")
      expect(has("[data-e2e=billing-amount]")).toBe(true)
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("tells a lapsed owner the group has no plan and offers the payment, without the start card", async () => {
      await mount(panel(LAPSED_OWNER))
      expect(heading()).toBe("No plan")
      expect(find("[data-e2e=billing-plan-name]").textContent).toBe("No plan")
      expect(opener("billing-checkout")).toBe("Continue to payment (opens Stripe)")
      expect(has("[data-e2e=billing-amount]")).toBe(false)
      expect(has("[data-e2e=billing-join-instead]")).toBe(false)
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("offers a lapsed owner the yearly payment once Yearly is chosen", async () => {
      await mount(panel(LAPSED_OWNER, { period: BillingPeriod.Yearly }))
      expect(heading()).toBe("No plan")
      expect(opener("billing-checkout")).toBe("Continue to yearly payment (opens Stripe)")
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("offers a lapsed owner a trial that is still theirs", async () => {
      await mount(
        panel({ ...LAPSED_OWNER, hasCustomer: false }, { plan: { ...FLAT_PRO, trialDays: 14 } }),
      )
      expect(heading()).toBe("No plan")
      expect(opener("billing-checkout")).toBe("Start 14-day free trial (opens Stripe)")
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("tells a member who is not the owner that the group has no plan", async () => {
      await mount(panel(asMember(FREE_OWNER)))
      expect(heading()).toBe("No plan")
      expect(has("[data-e2e=billing-checkout]")).toBe(false)
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("tells the owner of a failed payment past its grace that the group has no plan", async () => {
      await mount(panel(GRACE_OVER_OWNER))
      expect(heading()).toBe("No plan · Payment failed")
      expect(find("[data-e2e=billing-notice]").textContent).toBe(
        "A payment failed, so the group no longer has a plan. Update your card with Change card to get Pro back.",
      )
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("says a cancelled plan leaves the group with no plan, with and without its end date", async () => {
      await mount(panel(ENDING_OWNER))
      expect(heading()).toBe("Pro plan · Ends on 4 November 2026")
      expect(find("[data-e2e=billing-ending]").textContent).toBe(
        "Pro ends on 4 November 2026. Then the group has no plan.",
      )
      expect(opener("billing-renew")).toBe("Renew Pro (opens Stripe)")
      expect(root?.textContent).not.toMatch(FREE_WORDS)
      await mount(panel(ENDING_NO_DATE))
      expect(find("[data-e2e=billing-ending]").textContent).toBe(
        "Pro ends when this period does. Then the group has no plan.",
      )
      expect(root?.textContent).not.toMatch(FREE_WORDS)
    })

    it("reads the same as any product's in a gift, a trial, a paid plan and a failed payment's grace", async () => {
      for (const billing of [GIFT_OWNER, TRIAL_OWNER, PRO_OWNER, PAST_DUE_OWNER]) {
        await mount(panel(billing, { plan: FLAT_PRO, plans: TEST_PLANS }))
        const words = root?.textContent
        expect(find("[data-e2e=billing-plan-name]").textContent).toBe("Pro")
        await mount(panel(billing))
        expect(root?.textContent).toBe(words)
      }
    })

    it("keeps the free plan's words where the deployment takes no payments, since nothing is capped", async () => {
      await mount(panel({ ...FREE_OWNER, enabled: false, canManage: false }))
      expect(heading()).toBe("Free plan")
      expect(find("[data-e2e=billing-off]").textContent).toBe("Every group is on the free plan.")
    })
  })

  describe("when the free plan allows something", () => {
    const free = { plan: FLAT_PRO, plans: TEST_PLANS }

    it("names the free plan and offers the upgrade, monthly and yearly, with the arrow", async () => {
      for (const billing of [FREE_OWNER, LAPSED_OWNER]) {
        await mount(panel(billing, free))
        expect(heading()).toBe("Free plan")
        expect(opener("billing-checkout")).toBe("Upgrade to Pro (opens Stripe)")
        await mount(panel(billing, { ...free, period: BillingPeriod.Yearly }))
        expect(opener("billing-checkout")).toBe("Upgrade to Pro yearly (opens Stripe)")
      }
    })

    it("offers the trial with the arrow", async () => {
      await mount(panel(FREE_OWNER, { plans: TEST_PLANS }))
      expect(heading()).toBe("Free plan")
      expect(opener("billing-checkout")).toBe("Start 14-day free trial (opens Stripe)")
    })

    it("names the free plan to a member who is not the owner", async () => {
      await mount(panel(asMember(FREE_OWNER), free))
      expect(heading()).toBe("Free plan")
    })

    it("says a failed payment past its grace and a cancelled plan lead to the free plan", async () => {
      await mount(panel(GRACE_OVER_OWNER, free))
      expect(heading()).toBe("Free plan · Payment failed")
      expect(find("[data-e2e=billing-notice]").textContent).toBe(
        "A payment failed, so the group moved to the free plan. Update your card with Change card to get Pro back.",
      )
      await mount(panel(ENDING_OWNER, free))
      expect(find("[data-e2e=billing-ending]").textContent).toBe(
        "Pro ends on 4 November 2026. Then the group moves to the free plan.",
      )
      expect(opener("billing-renew")).toBe("Renew Pro (opens Stripe)")
      await mount(panel(ENDING_NO_DATE, free))
      expect(find("[data-e2e=billing-ending]").textContent).toBe(
        "Pro ends when this period does. Then the group moves to the free plan.",
      )
    })
  })

  it("shows no English outside the catalogs: an en-XA render of each state with no plan is all pseudo-language or data", async () => {
    await mount(
      <I18nContext.Provider value={PSEUDO}>
        {panel(LAPSED_OWNER)}
        {panel(asMember(FREE_OWNER))}
        {panel(GRACE_OVER_OWNER)}
        {panel(ENDING_OWNER)}
        {panel(ENDING_NO_DATE)}
      </I18nContext.Provider>,
    )
    expect(englishLeft(document.body, ["Team", "Maya Chen", "Pro", "November"])).toEqual([])
    // The render reached every new sentence.
    const page = document.body.textContent
    expect(page).toContain(PSEUDO.t(`GroupBillingPanel.noPlan`))
    expect(page).toContain(PSEUDO.t(`GroupBillingPanel.paymentFailedNoPlan`, { plan: `Pro` }))
    expect(page).toContain(
      PSEUDO.t(`GroupBillingPanel.endingNoPlan`, { plan: `Pro`, date: `4 November 2026` }),
    )
    expect(page).toContain(PSEUDO.t(`GroupBillingPanel.endingNoDateNoPlan`, { plan: `Pro` }))
  })
})
