/**
 * The referrals on a group or billing page in the admin app: the group whose link it signed up
 * through, and the groups that signed up through its own link, oldest first. Each shows why it was
 * refused or revoked and how far its credits got, and an operator can refuse a pending one or
 * revoke a rewarded one.
 *
 * @module
 */
import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { Badge } from "@spy4x/preact-ui/badge"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Modal } from "@spy4x/preact-ui/modal"
import {
  ADMIN_BILLING_NOTE_MAX_LENGTH,
  type AdminReferral,
  type AdminReferralCredit,
  type AdminReferrals,
  REFERRAL_REFUSAL_CODES,
  type ReferralAction,
  ReferralCreditState,
  type ReferralRefusalCode,
  ReferralSide,
  ReferralStatus,
} from "@domain/billing"
import { ADMIN_GROUP_PATHS } from "./groups-list.tsx"
import { billingDate } from "./billing-list.tsx"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** The dialog that refuses or revokes one referral. */
export interface AdminReferralDialog {
  kind: "referral"
  action: ReferralAction
  referralId: string
  /** The name of the group on the referral's other side. */
  group: string
}

/** A confirmed action on a referral, with everything the API needs but its idempotency key. */
export interface AdminReferralDecision extends AdminReferralDialog {
  reason: string
}

/** What the section needs to act on a referral; left out, it only shows them. */
export interface AdminReferralActions {
  /** The open referral dialog, or `null`. */
  dialog: AdminReferralDialog | null
  /** Why the API refused the open dialog's action, or `null`. */
  error: string | null
  pending: boolean
  onOpen: (dialog: AdminReferralDialog) => void
  onAction: (decision: AdminReferralDecision) => void
  onClose: () => void
}

const STATUS_KEYS = {
  [ReferralStatus.Pending]: `AdminReferrals.pending`,
  [ReferralStatus.Rewarded]: `AdminReferrals.rewarded`,
  [ReferralStatus.Refused]: `AdminReferrals.refused`,
  [ReferralStatus.Revoked]: `AdminReferrals.revoked`,
} as const

/** Why the worker refused a referral; any other reason is an operator's own words. */
const CODE_KEYS: Record<ReferralRefusalCode, string> = {
  payment_refunded: `AdminReferrals.codeRefunded`,
  payment_disputed: `AdminReferrals.codeDisputed`,
  same_card: `AdminReferrals.codeSameCard`,
}

const SIDE_KEYS = {
  [ReferralSide.Friend]: `AdminReferrals.creditFriend`,
  [ReferralSide.Referrer]: `AdminReferrals.creditReferrer`,
} as const

const CREDIT_KEYS = {
  [ReferralCreditState.Granted]: `AdminReferrals.creditGranted`,
  [ReferralCreditState.Sent]: `AdminReferrals.creditSent`,
  [ReferralCreditState.Failed]: `AdminReferrals.creditFailed`,
} as const

/** The words of each action: its button, its dialog and the wait. */
const ACTION_KEYS = {
  refuse: {
    button: `AdminReferrals.refuse`,
    label: `AdminReferrals.refuseLabel`,
    title: `AdminReferrals.refuseTitle`,
    text: `AdminReferrals.refuseText`,
    busy: `AdminReferrals.refusing`,
  },
  revoke: {
    button: `AdminReferrals.revoke`,
    label: `AdminReferrals.revokeLabel`,
    title: `AdminReferrals.revokeTitle`,
    text: `AdminReferrals.revokeText`,
    busy: `AdminReferrals.revoking`,
  },
} as const

/** The one action a referral's status allows. */
const STATUS_ACTIONS: Partial<Record<ReferralStatus, ReferralAction>> = {
  [ReferralStatus.Pending]: `refuse`,
  [ReferralStatus.Rewarded]: `revoke`,
}

/** "Referred by" with a link to that group, when there is one, and the groups this one referred. */
export function AdminReferralsSection(
  { referrals, navigate, actions }: {
    referrals: AdminReferrals
    navigate?: Navigate
    actions?: AdminReferralActions
  },
): JSX.Element {
  const t = useAdminText()
  const { referredBy } = referrals
  const section = useRef<HTMLElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const dialog = actions?.dialog ?? null
  const wasOpen = useRef(false)
  // An answered referral loses the button that opened its dialog, and focus with it.
  useEffect(() => {
    const page = section.current
    if (!dialog && wasOpen.current && !page?.contains(page.ownerDocument.activeElement)) {
      heading.current?.focus()
    }
    wasOpen.current = dialog !== null
  }, [dialog])
  return (
    <section
      ref={section}
      class="flex flex-col gap-3"
      aria-labelledby="admin-referrals"
      data-e2e="admin-referrals"
    >
      <h2
        id="admin-referrals"
        ref={heading}
        tabIndex={-1}
        class="text-base font-semibold focus:outline-none"
      >
        {t.t(`AdminReferrals.title`)}
      </h2>
      {referredBy && (
        <div
          class="flex flex-wrap items-center gap-2 text-sm"
          data-e2e="admin-referred-by"
        >
          <span class="text-muted">{t.t(`AdminReferrals.referredBy`)}</span>{" "}
          <Link
            href={ADMIN_GROUP_PATHS.group(referredBy.groupId)}
            navigate={navigate}
            class="pc-link inline-flex min-h-11 min-w-11 items-center wrap-anywhere sm:min-h-9 sm:min-w-9"
            translate={false}
          >
            {referredBy.name}
          </Link>
          <ReferralFacts referral={referredBy} onOpen={actions?.onOpen} />
        </div>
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
                <ReferralFacts referral={referral} onOpen={actions?.onOpen} />
              </li>
            ))}
          </ul>
        )}
      {actions?.dialog && <ReferralDialog {...actions} dialog={actions.dialog} />}
    </section>
  )
}

/** What follows the group's name in a row: date, status, action, then the reason and the credits. */
function ReferralFacts(
  { referral, onOpen }: { referral: AdminReferral; onOpen?: AdminReferralActions["onOpen"] },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  const action = STATUS_ACTIONS[referral.status]
  const code = REFERRAL_REFUSAL_CODES.find((known) => known === referral.reason)
  return (
    <>
      <span class="text-muted">{billingDate(referral.createdAt, format)}</span>
      <Badge text={t.t(STATUS_KEYS[referral.status])} tone="neutral" />
      {onOpen && action && (
        <div class="max-sm:order-last max-sm:basis-full">
          <Button
            variant="secondary"
            aria-label={t.t(ACTION_KEYS[action].label, { group: isolate(referral.name) })}
            data-e2e={`admin-referral-${action}`}
            onClick={() =>
              onOpen({
                kind: `referral`,
                action,
                referralId: referral.id,
                group: referral.name,
              })}
          >
            {t.t(ACTION_KEYS[action].button)}
          </Button>
        </div>
      )}
      {(referral.reason !== null || referral.credits.length > 0) && (
        <dl class="grid basis-full gap-x-4 gap-y-1 wrap-anywhere sm:grid-cols-[auto_1fr]">
          {referral.reason !== null && (
            <>
              <dt class="text-muted">{t.t(`AdminReferrals.reason`)}</dt>
              <dd data-e2e="admin-referral-reason">
                {code ? t.t(CODE_KEYS[code]) : <bdi>{referral.reason}</bdi>}
              </dd>
            </>
          )}
          {referral.credits.map((credit) => (
            <Credit key={credit.side} referralId={referral.id} credit={credit} />
          ))}
        </dl>
      )}
    </>
  )
}

/** One side's credit, and for a failed one what the operator does by hand. */
function Credit(
  { referralId, credit }: { referralId: string; credit: AdminReferralCredit },
): JSX.Element {
  const t = useAdminText()
  const amount = formatMoney(credit.amount, credit.currency)
  return (
    <>
      <dt class="text-muted">{t.t(SIDE_KEYS[credit.side])}</dt>
      <dd data-e2e="admin-referral-credit">
        {t.t(CREDIT_KEYS[credit.state], { amount: isolate(amount) })}
        {credit.customerId && (
          <p class="text-danger" data-e2e="admin-referral-credit-help">
            <Rich
              parts={t.parts(`AdminReferrals.failedHelp`, {
                customer: credit.customerId,
                // The words the worker gives the credit in Stripe, in no language but English.
                credit: `Referral reward ${referralId}`,
                amount: isolate(amount),
              })}
              tags={{ id: (text) => <bdi translate={false}>{text}</bdi> }}
            />
          </p>
        )}
      </dd>
    </>
  )
}

/**
 * Asks for the reason to refuse or revoke a referral, and says what happens to its credits. An
 * empty reason is refused before sending; the API's refusal shows under the form.
 */
function ReferralDialog(
  { dialog, error, pending, onAction, onClose }:
    & AdminReferralActions
    & { dialog: AdminReferralDialog },
): JSX.Element {
  const t = useAdminText()
  const words = ACTION_KEYS[dialog.action]
  /** A new object per refused try, so each one moves focus back to the field. */
  const [refusal, setRefusal] = useState<{ key: string } | null>(null)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (refusal) body.current?.querySelector<HTMLElement>(`[name=reason]`)?.focus()
  }, [refusal])
  return (
    <Modal
      open
      onClose={onClose}
      title={<Isolated message={(group) => t.t(words.title, { group })} value={dialog.group} />}
      cancelLabel={t.t(`AdminGroup.close`)}
      tone="danger"
      dataE2E="admin-referral-dialog"
    >
      <ScreenForm
        pending={pending}
        onSubmit={(data) => {
          const reason = String(data.get(`reason`) ?? ``).trim()
          if (!reason) return setRefusal({ key: `AdminReferrals.reasonRequired` })
          setRefusal(null)
          onAction({ ...dialog, reason })
        }}
      >
        <div ref={body}>
          <Stack>
            <p class="text-sm text-muted">{t.t(words.text)}</p>
            <Field
              id="admin-referral-action-reason"
              label={t.t(`AdminReferrals.reason`)}
              hint={t.t(`AdminBillingCustomer.noteHint`)}
              error={refusal && t.t(refusal.key)}
            >
              <Input
                name="reason"
                required
                maxLength={ADMIN_BILLING_NOTE_MAX_LENGTH}
                autocomplete="off"
                data-e2e="admin-referral-action-reason"
              />
            </Field>
            <ErrorState message={error} dataE2E="admin-referral-dialog-error" />
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t.t(`AdminGroup.cancel`)}
              </Button>
              <Button
                type="submit"
                variant="danger"
                data-e2e="admin-referral-action-submit"
                busy={pending}
                busyLabel={t.t(words.busy)}
              >
                {t.t(words.button)}
              </Button>
            </DialogActions>
          </Stack>
        </div>
      </ScreenForm>
    </Modal>
  )
}
