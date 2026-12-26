/**
 * Refusing or revoking a referral, which the group page and the customer page both offer: the call
 * to billing's route and the words of its toast.
 *
 * @module
 */
import { isolate } from "@spy4x/preact-ui/bdi"
import type { AdminReferralActionResponse } from "@domain/billing"
import type { AdminReferralDecision } from "@ui/admin/referrals.tsx"
import { type AdminApiResult, type AdminFetch, post } from "../state.ts"
import { adminText } from "../i18n.ts"

/** Sends the decision for the group whose page is open; the answer holds that group's referrals. */
export function sendReferralAction(
  request: AdminFetch,
  groupId: string,
  { referralId, action, reason }: AdminReferralDecision,
  idempotencyKey: string,
): Promise<AdminApiResult<AdminReferralActionResponse>> {
  return request<AdminReferralActionResponse>(
    `/api/admin/billing/${encodeURIComponent(groupId)}/referrals/${
      encodeURIComponent(referralId)
    }/${action}`,
    post({ idempotencyKey, reason }),
  )
}

/** What the toast says once the referral is refused or revoked. */
export function referralActionDone({ action, group }: AdminReferralDecision): string {
  return adminText().t(
    action === `refuse` ? `AdminReferrals.doneRefuse` : `AdminReferrals.doneRevoke`,
    { group: isolate(group) },
  )
}
