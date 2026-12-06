import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { referralCodeFrom, ReferralStatus } from "./+lib.ts"

describe("referralCodeFrom", () => {
  it("keeps a UUID-shaped code", () => {
    const code = "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b"

    expect(referralCodeFrom(code)).toBe(code)
  })

  it("ignores anything that is not a UUID, however long, instead of refusing the sign-up", () => {
    const worst = [undefined, null, "", "x".repeat(65), "not-a-code", 42, { code: "a" }, [
      `0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`,
    ], ` 0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b`]

    expect(worst.map(referralCodeFrom)).toEqual(worst.map(() => null))
  })

  it("numbers the statuses the way the referrals table checks them", () => {
    expect([
      ReferralStatus.Pending,
      ReferralStatus.Rewarded,
      ReferralStatus.Refused,
      ReferralStatus.Revoked,
    ]).toEqual([1, 2, 3, 4])
  })
})
