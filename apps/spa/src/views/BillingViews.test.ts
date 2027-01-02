import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BillingPeriod,
  BillingStatus,
  FREE_PLAN_ID,
  type GroupBilling,
  PRO_PLAN_ID,
} from "@domain/billing"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { createFormatters } from "@spy4x/time/format"
import app from "@i18n/app/en.ts"
import { checkoutDoneToast, checkoutLanded, periodFromSearch } from "./BillingViews.tsx"
import {
  TEST_FREE_PLAN,
  TEST_PLANS,
  TEST_PRO_PLAN,
} from "../../../../libs/domain/billing/test-plans.ts"

const t = createTranslator({ language: "en", catalogs: [{ source: app }] })
const format = createFormatters({ locale: "en-US", timeZone: "Asia/Tokyo" })

const PRO: GroupBilling = {
  enabled: true,
  planId: PRO_PLAN_ID,
  ownerPlanId: null,
  status: BillingStatus.Active,
  currentPeriodEnd: new Date("2026-11-04T00:00:00Z"),
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  notice: null,
  owned: false,
  canManage: true,
  subscribed: true,
  hasCustomer: true,
  seatPrice: null,
  founding: false,
  foundingOffer: null,
  period: null,
  gift: null,
  referralCode: null,
  products: [],
  purchases: [],
  notesUsed: null,
  membersUsed: null,
}

describe("checkoutDoneToast", () => {
  it("names the trial and its end after a trial start, and says nothing of a payment", () => {
    const trial = {
      ...PRO,
      status: BillingStatus.Trialing,
      trialEnd: new Date("2026-11-04T00:00:00Z"),
    }
    expect(checkoutDoneToast(t, format, trial, "Team", TEST_PLANS)).toEqual({
      title: "Your 14-day Pro trial has started",
      body: `“\u2068Team\u2069” is on Pro until November 4, 2026.`,
    })
  })

  it("says You're on Pro after a paid start", () => {
    expect(checkoutDoneToast(t, format, PRO, "Team", TEST_PLANS)).toEqual({
      title: "You’re on Pro",
      body: `Stripe confirmed the payment for “\u2068Team\u2069”.`,
    })
  })

  it("names the paid plan as the product's catalog names it, not Pro", () => {
    const plans = [TEST_FREE_PLAN, { ...TEST_PRO_PLAN, name: "Household" }]
    expect(checkoutDoneToast(t, format, PRO, "Team", plans).title).toBe("You’re on Household")
  })
})

describe("checkoutLanded", () => {
  const FREE: GroupBilling = { ...PRO, planId: FREE_PLAN_ID, status: null, subscribed: false }

  it("waits while the billing has not loaded", () => {
    expect(checkoutLanded(null)).toBe(false)
  })

  it("waits while a fresh group is on the free plan with no subscription", () => {
    expect(checkoutLanded(FREE)).toBe(false)
  })

  it("waits while a group starts on a paid plan its owner does not pay, as after a handover", () => {
    expect(checkoutLanded({ ...PRO, subscribed: false })).toBe(false)
  })

  it("lands once the owner's own subscription is active on a paid plan", () => {
    expect(checkoutLanded(PRO)).toBe(true)
  })

  it("lands once the owner's own subscription is trialing on a paid plan", () => {
    expect(checkoutLanded({ ...PRO, status: BillingStatus.Trialing })).toBe(true)
  })

  it("waits while the owner's subscription is incomplete and the group stays free", () => {
    const incomplete = { ...FREE, status: BillingStatus.Incomplete, subscribed: true }
    expect(checkoutLanded(incomplete)).toBe(false)
  })
})

describe("periodFromSearch", () => {
  it("reads the year from ?period=year and the month from anything else", () => {
    expect(periodFromSearch("period=year")).toBe(BillingPeriod.Yearly)
    expect(periodFromSearch("?checkout=done&period=year")).toBe(BillingPeriod.Yearly)
    expect(periodFromSearch("")).toBe(BillingPeriod.Monthly)
    expect(periodFromSearch("period=decade")).toBe(BillingPeriod.Monthly)
  })
})
