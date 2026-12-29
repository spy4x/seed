import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { UserMFAStatus } from "@domain/identity"
import { TwoFactorProof, twoFactorProof, TwoFactorStep, twoFactorStep } from "./two-factor.ts"

describe("twoFactorStep", () => {
  it("offers only Enable to a user without an authenticator app", () => {
    expect(twoFactorStep(UserMFAStatus.NOT_CONFIGURED, false)).toBe(TwoFactorStep.Enable)
    expect(twoFactorStep(UserMFAStatus.CONFIGURATION_NOT_FINISHED, false)).toBe(
      TwoFactorStep.Enable,
    )
  })

  it("offers only Disable to a user with an authenticator app", () => {
    expect(twoFactorStep(UserMFAStatus.CONFIGURED, false)).toBe(TwoFactorStep.Disable)
  })

  it("asks for the first code while enrolment is under way", () => {
    expect(twoFactorStep(UserMFAStatus.NOT_CONFIGURED, true)).toBe(TwoFactorStep.Confirm)
  })
})

describe("twoFactorProof", () => {
  const cases: [[boolean, boolean?], TwoFactorProof][] = [
    [[false], TwoFactorProof.Password],
    [[false, false], TwoFactorProof.Password],
    [[false, true], TwoFactorProof.Password],
    [[true], TwoFactorProof.Code],
    [[true, false], TwoFactorProof.Code],
    [[true, true], TwoFactorProof.Passkey],
  ]
  for (const [args, expected] of cases) {
    const choices = `hasNoPassword=${args[0]}, passkeyChosen=${args[1]}`
    it(`selects ${TwoFactorProof[expected]} for ${choices}`, () => {
      expect(twoFactorProof(...args)).toBe(expected)
    })
  }
})
