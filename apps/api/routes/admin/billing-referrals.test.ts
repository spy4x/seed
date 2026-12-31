import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AdminReferrals,
  ReferralCreditState,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { AdminBillingClaimOutcome } from "@server/billing/admin-billing.ts"
import { ReferralActionOutcome } from "@server/billing/referral-actions.ts"
import {
  buildApp,
  CLAIM_TOKEN,
  GROUP,
  NOW,
  OPERATOR_ID,
  post,
  REFERRAL,
} from "../../_testing/admin-billing-app.ts"
import {
  ADMIN_BILLING_ACCESS_CHANGED,
  ADMIN_BILLING_IN_FLIGHT,
  ADMIN_BILLING_KEY_REUSED,
  ADMIN_BILLING_NO_REFERRAL,
  ADMIN_BILLING_OFF,
  ADMIN_BILLING_REFERRAL_CHANGED,
  ADMIN_BILLING_REFERRAL_MEMBER,
} from "./billing.ts"
import { apiError } from "../../_testing/api-error.ts"

/**
 * Refusing and revoking a referral over HTTP. `billing.test.ts` runs both through what every write
 * of the module shares: same-site, signed in, an operator, not their own group, a claim refused.
 */

const PATHS = [`referrals/${REFERRAL}/refuse`, `referrals/${REFERRAL}/revoke`]

const body = (changes: Record<string, unknown> = {}) => ({
  idempotencyKey: uuidV7(),
  reason: `Same household`,
  ...changes,
})

const referrals: AdminReferrals = {
  referredBy: null,
  referrals: [{
    id: REFERRAL,
    groupId: `0199f0a0-0000-7000-8000-000000000002`,
    name: `Globex`,
    status: ReferralStatus.Refused,
    reason: `Same household`,
    createdAt: NOW.toISOString(),
    credits: [{
      side: ReferralSide.Friend,
      amount: 900,
      currency: `EUR`,
      state: ReferralCreditState.Failed,
      customerId: `cus_globex`,
    }],
  }],
}

describe(`operator referral routes`, () => {
  for (const action of [`refuse`, `revoke`] as const) {
    it(`lets an operator ${action} a referral with a reason, and answers the group's referrals`, async () => {
      const { app, calls, claims } = buildApp({ role: UserRole.OPERATOR, referrals })
      const sent = body()
      const response = await post(app, `referrals/${REFERRAL}/${action}`, sent)

      expect(response.status).toBe(200)
      expect(await response.json()).toEqual({ referrals })
      expect(claims).toEqual([{
        idempotencyKey: sent.idempotencyKey,
        action: `${action}_referral`,
        groupId: GROUP,
        operatorId: OPERATOR_ID,
        minRole: UserRole.OPERATOR,
      }])
      expect(calls).toEqual([[`actOnReferral`, {
        idempotencyKey: sent.idempotencyKey,
        groupId: GROUP,
        operatorId: OPERATOR_ID,
        minRole: UserRole.OPERATOR,
        now: NOW,
        ip: null,
        userAgent: null,
        referralId: REFERRAL,
        action,
        reason: `Same household`,
      }]])
    })
  }

  for (
    const [name, changes] of [
      [`no reason`, { reason: undefined }],
      [`a blank reason`, { reason: `   ` }],
      [`a reason over 200 characters`, { reason: `x`.repeat(201) }],
      [`a field it does not know`, { force: true }],
      [`a key that is no UUID`, { idempotencyKey: `again` }],
    ] as const
  ) {
    it(`refuses ${name} with 400 before claiming the key`, async () => {
      for (const path of PATHS) {
        const { app, calls, claims } = buildApp()
        const response = await post(app, path, body(changes))

        expect(response.status).toBe(400)
        expect(calls).toEqual([])
        expect(claims).toEqual([])
      }
    })
  }

  for (
    const [outcome, status, message] of [
      [ReferralActionOutcome.KeyReused, 409, ADMIN_BILLING_KEY_REUSED],
      [ReferralActionOutcome.NotFound, 404, ADMIN_BILLING_NO_REFERRAL],
      [ReferralActionOutcome.Changed, 409, ADMIN_BILLING_REFERRAL_CHANGED],
      [ReferralActionOutcome.NotAllowed, 403, ADMIN_BILLING_ACCESS_CHANGED],
      [ReferralActionOutcome.Member, 403, ADMIN_BILLING_REFERRAL_MEMBER],
    ] as const
  ) {
    it(`answers ${status} "${message}" and gives the key back when the write finds outcome ${outcome}`, async () => {
      const { app, calls } = buildApp({ referralOutcome: outcome })
      const sent = body()
      const response = await post(app, PATHS[0], sent)

      expect(response.status).toBe(status)
      expect((await apiError(response)).message).toBe(message)
      expect(calls.at(-1)).toEqual([`release`, sent.idempotencyKey, CLAIM_TOKEN])
    })
  }

  it(`answers 404 to a referral id that is no UUID, and claims nothing`, async () => {
    const { app, calls, claims } = buildApp()
    const response = await post(app, `referrals/first/refuse`, body())

    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_BILLING_NO_REFERRAL)
    expect([calls, claims]).toEqual([[], []])
  })

  it(`answers a retry whose first try already did it with the referrals, keeping the key`, async () => {
    const { app, calls } = buildApp({
      claim: AdminBillingClaimOutcome.Retry,
      referralOutcome: ReferralActionOutcome.AlreadyDone,
      referrals,
    })
    const response = await post(app, PATHS[0], body())

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ referrals })
    expect(calls.map(([name]) => name)).toEqual([`actOnReferral`])
  })

  for (
    const [claim, message] of [
      [AdminBillingClaimOutcome.InFlight, ADMIN_BILLING_IN_FLIGHT],
      [AdminBillingClaimOutcome.Conflict, ADMIN_BILLING_KEY_REUSED],
    ] as const
  ) {
    it(`answers 409 "${message}" when the claim answers ${claim}, and writes nothing`, async () => {
      const { app, calls } = buildApp({ claim })
      const response = await post(app, PATHS[1], body())

      expect(response.status).toBe(409)
      expect((await apiError(response)).message).toBe(message)
      expect(calls).toEqual([])
    })
  }

  it(`answers that billing is not set up while it is off`, async () => {
    const { app, calls } = buildApp({ billingOn: false })
    for (const path of PATHS) {
      const response = await post(app, path, body())
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(ADMIN_BILLING_OFF)
    }
    expect(calls).toEqual([])
  })
})
