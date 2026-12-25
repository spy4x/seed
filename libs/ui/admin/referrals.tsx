/**
 * The referrals on a group or billing page in the admin app: the group whose link it signed up
 * through, and the groups that signed up through its own link, oldest first.
 *
 * @module
 */
import type { JSX } from "preact"
import { Badge } from "@spy4x/preact-ui/badge"
import { useFormat } from "@spy4x/preact-ui/format"
import { Link } from "@spy4x/preact-ui/link"
import { type AdminReferrals, ReferralStatus } from "@domain/billing"
import { ADMIN_GROUP_PATHS } from "./groups-list.tsx"
import { billingDate } from "./billing-list.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

const STATUS_KEYS = {
  [ReferralStatus.Pending]: `AdminReferrals.pending`,
  [ReferralStatus.Rewarded]: `AdminReferrals.rewarded`,
  [ReferralStatus.Refused]: `AdminReferrals.refused`,
  [ReferralStatus.Revoked]: `AdminReferrals.revoked`,
} as const

/** "Referred by" with a link to that group, when there is one, and the groups this one referred. */
export function AdminReferralsSection(
  { referrals, navigate }: { referrals: AdminReferrals; navigate?: Navigate },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const { referredBy } = referrals
  return (
    <section
      class="flex flex-col gap-3"
      aria-labelledby="admin-referrals"
      data-e2e="admin-referrals"
    >
      <h2 id="admin-referrals" class="text-base font-semibold">{t.t(`AdminReferrals.title`)}</h2>
      {referredBy && (
        <p class="flex flex-wrap items-center gap-2 text-sm" data-e2e="admin-referred-by">
          <span class="text-muted">{t.t(`AdminReferrals.referredBy`)}</span>{" "}
          <Link
            href={ADMIN_GROUP_PATHS.group(referredBy.groupId)}
            navigate={navigate}
            class="pc-link inline-flex min-h-11 min-w-11 items-center wrap-anywhere sm:min-h-9 sm:min-w-9"
            translate={false}
          >
            {referredBy.name}
          </Link>
          <span class="text-muted">{billingDate(referredBy.createdAt, format)}</span>
          <Badge text={t.t(STATUS_KEYS[referredBy.status])} tone="neutral" />
        </p>
      )}
      {referrals.referrals.length === 0
        ? (
          <p class="text-sm text-muted" data-e2e="admin-referrals-empty">
            {t.t(`AdminReferrals.empty`)}
          </p>
        )
        : (
          <ul class="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface">
            {referrals.referrals.map((referral) => (
              <li
                key={referral.groupId}
                class="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm"
                data-e2e="admin-referral"
              >
                <Link
                  href={ADMIN_GROUP_PATHS.group(referral.groupId)}
                  navigate={navigate}
                  class="pc-link inline-flex min-h-11 min-w-11 flex-1 items-center wrap-anywhere sm:min-h-9 sm:min-w-9"
                  translate={false}
                >
                  {referral.name}
                </Link>
                <span class="text-muted">{billingDate(referral.createdAt, format)}</span>
                <Badge text={t.t(STATUS_KEYS[referral.status])} tone="neutral" />
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
