import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BillingStatus, ReferralStatus } from "@domain/billing"
import { DAY, fakeDemoData } from "./fake-data.ts"
import { fakeReferrals } from "./referrals.ts"

const NOW = new Date(`2026-12-07T12:00:00.000Z`)

describe(`fakeReferrals`, () => {
  const data = fakeDemoData(7, NOW)
  const referrals = fakeReferrals(data)

  it(`has a paying group refer other groups, each once, in every status`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const referrals = fakeReferrals(data)
      expect({ seed, statuses: referrals.map((r) => r.status) }).toEqual({
        seed,
        statuses: [
          ReferralStatus.Rewarded,
          ReferralStatus.Revoked,
          ReferralStatus.Refused,
          ReferralStatus.Pending,
          ReferralStatus.Pending,
        ],
      })
      const referrer = referrals[0].referrer
      const paying = data.subscriptions.find((s) => s.status === BillingStatus.Active)!
      expect(referrals.every((r) => r.referrer === referrer)).toBe(true)
      expect(referrer).toBe(paying.group)
      const referred = referrals.map((r) => r.referred)
      expect(new Set(referred).size).toBe(referred.length)
      expect(referred).not.toContain(referrer)
    }
  })

  it(`leaves the youngest groups pending`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const referrals = fakeReferrals(data)
      const pending = referrals.filter((r) => r.status === ReferralStatus.Pending)
        .map((r) => r.referred)
      const youngest = Math.max(...pending.map((index) => data.groups[index].createdAgo))
      // Every group left out is at least as old as the pending ones.
      data.groups.forEach((group, index) => {
        if (index === referrals[0].referrer || pending.includes(index)) return
        expect({ seed, index, older: group.createdAgo >= youngest })
          .toEqual({ seed, index, older: true })
      })
    }
  })

  it(`has each group sign up after the link was made, and pay after that`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const data = fakeDemoData(seed, NOW)
      const [first, ...rest] = fakeReferrals(data)
      // The link is an hour older than the first referral.
      expect({ seed, linked: data.groups[first.referrer].createdAgo > first.ago + 60 })
        .toEqual({ seed, linked: true })
      expect({ seed, first: rest.every((r) => r.ago <= first.ago) }).toEqual({ seed, first: true })
      for (const { paid, referred, ago } of [first, ...rest]) {
        if (!paid) continue
        expect(data.subscriptions[paid.subscription].group).toBe(referred)
        expect({ seed, referred, paidLater: paid.ago < ago })
          .toEqual({ seed, referred, paidLater: true })
      }
    }
  })

  it(`has the rewarded and the revoked group pay over 31 days ago`, () => {
    for (let seed = 1; seed <= 30; seed++) {
      const [rewarded, revoked] = fakeReferrals(fakeDemoData(seed, NOW))
      expect({ seed, long: Math.min(rewarded.paid!.ago, revoked.paid!.ago) > 31 * DAY })
        .toEqual({ seed, long: true })
    }
  })

  it(`dates each referral when its group was made`, () => {
    expect(referrals.map((r) => r.ago)).toEqual(
      referrals.map((r) => data.groups[r.referred].createdAgo),
    )
  })

  it(`is the same for the same seed`, () => {
    expect(fakeReferrals(fakeDemoData(7, NOW))).toEqual(referrals)
  })
})
