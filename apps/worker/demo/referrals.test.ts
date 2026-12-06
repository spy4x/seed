import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BillingStatus } from "@domain/billing"
import { fakeDemoData } from "./fake-data.ts"
import { fakeReferrals } from "./referrals.ts"

const NOW = new Date(`2026-12-07T12:00:00.000Z`)

describe(`fakeReferrals`, () => {
  const data = fakeDemoData(7, NOW)
  const referrals = fakeReferrals(data)

  it(`has a paying group refer the youngest groups of other people, each once`, () => {
    expect(referrals.length).toBe(2)
    const referrer = referrals[0].referrer
    const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)!
    expect(referrals.every((r) => r.referrer === referrer)).toBe(true)
    expect(referrer).toBe(paying.group)
    const referred = referrals.map((r) => r.referred)
    expect(new Set(referred).size).toBe(referred.length)
    for (const index of referred) {
      expect(index).not.toBe(referrer)
      expect(data.groups[index].owner).not.toBe(data.groups[referrer].owner)
      expect(data.groups[index].owner).not.toBe(`you`)
    }
  })

  it(`dates each referral when its group was made, oldest first`, () => {
    expect(referrals.map((r) => r.ago)).toEqual(
      referrals.map((r) => data.groups[r.referred].createdAgo),
    )
    expect(referrals[0].ago).toBeGreaterThanOrEqual(referrals[1].ago)
  })

  it(`is the same for the same seed`, () => {
    expect(fakeReferrals(fakeDemoData(7, NOW))).toEqual(referrals)
  })
})
