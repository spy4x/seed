import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BillingStatus } from "@domain/billing"
import { fakeDemoData } from "./fake-data.ts"
import { fakeReferrals } from "./referrals.ts"

const NOW = new Date(`2026-12-07T12:00:00.000Z`)

describe(`fakeReferrals`, () => {
  const data = fakeDemoData(7, NOW)
  const referrals = fakeReferrals(data)

  it(`has a paying group refer the youngest other groups, each once`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const referrals = fakeReferrals(data)
      expect({ seed, count: referrals.length }).toEqual({ seed, count: 2 })
      const referrer = referrals[0].referrer
      const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)!
      expect(referrals.every((r) => r.referrer === referrer)).toBe(true)
      expect(referrer).toBe(paying.group)
      const referred = referrals.map((r) => r.referred)
      expect(new Set(referred).size).toBe(referred.length)
      const youngest = Math.max(...referred.map((index) => data.groups[index].createdAgo))
      // Every group left out is at least as old as the referred ones.
      data.groups.forEach((group, index) => {
        if (index === referrer || referred.includes(index)) return
        expect({ seed, index, older: group.createdAgo >= youngest })
          .toEqual({ seed, index, older: true })
      })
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
