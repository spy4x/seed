import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { RadioGroup } from "@spy4x/preact-ui/radio"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { addDays, todayInTz, zonedDateTime } from "@spy4x/time/tz"
import {
  ADMIN_BILLING_NOTE_MAX_LENGTH,
  type AdminBillingGift,
  BillingStatus,
  FREE_PLAN_ID,
  isGroupPlan,
  type Plan,
} from "@domain/billing"
import type { AdminGroupDetail } from "@domain/groups"
import { UserRole } from "@domain/identity"
import { billingPlanName } from "./admin-billing-list.tsx"
import { ScreenForm } from "./progressive.tsx"
import { useAdminText } from "./i18n.ts"

/**
 * A gift of a paid plan on the admin group page: the gift a group has, the two actions on it and
 * their dialogs. The rules of who may act are the API's (`apps/api/routes/admin/billing.ts`), so a
 * button shows only when the API would accept it (`docs/design/ui-layout.md`, rule 3).
 *
 * @module
 */

/** The gift dialogs open on the group's page. */
export type AdminGroupGiftDialog = { kind: "gift" } | { kind: "endGift" }

/** A confirmed gift action, with everything the API needs but its idempotency key. */
export type AdminGroupGiftAction =
  | { kind: "gift"; planId: string; reason: string; endsAt: string | null }
  | { kind: "endGift"; note: string }

/**
 * Which gift actions the operator may take on the group. Neither while `gift` is unknown (billing
 * off, loading or failed), on a group in the trash, or in a group the operator owns or belongs to.
 * Giving takes a supervisor, no gift yet, a paid plan to give and no subscription Stripe may still
 * charge; ending takes an operator and an active gift.
 */
export function giftActions(
  detail: AdminGroupDetail,
  operator: { id: number; role: UserRole },
  gift: AdminBillingGift | null | undefined,
  plans: readonly Plan[],
): { give: boolean; end: boolean } {
  const blocked = gift === undefined || detail.group.deletedAt !== null ||
    detail.group.owner.id === operator.id ||
    detail.members.some((member) => member.id === operator.id)
  if (blocked) return { give: false, end: false }
  const subscribed = detail.billing !== null && detail.billing.status !== BillingStatus.Canceled
  return {
    give: gift === null && operator.role >= UserRole.SUPERVISOR && !subscribed &&
      paidPlans(plans).length > 0,
    end: gift !== null && operator.role >= UserRole.OPERATOR,
  }
}

function paidPlans(plans: readonly Plan[]): readonly Plan[] {
  return plans.filter((plan) => plan.id !== FREE_PLAN_ID && isGroupPlan(plan))
}

/** The group's active gift in its header card: the plan, why, who gave it and until when. */
export function GiftFacts(
  { gift, plans }: { gift: AdminBillingGift; plans: readonly Plan[] },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  return (
    <Notice
      tone="info"
      title={t.t(`AdminGroupGift.active`, { plan: billingPlanName(t, gift.planId, plans) })}
      data-e2e="admin-group-gift"
    >
      <dl class="grid gap-x-4 gap-y-1 sm:grid-cols-[auto_1fr]">
        <dt class="text-muted">{t.t(`AdminGroupGift.reason`)}</dt>
        <dd class="break-words">
          <bdi>{gift.reason}</bdi>
        </dd>
        <dt class="text-muted">{t.t(`AdminGroupGift.givenBy`)}</dt>
        <dd>
          {gift.givenBy === null
            ? t.t(`AdminGroupGift.unknownOperator`)
            : <bdi>{gift.givenBy}</bdi>}
        </dd>
        <dt class="text-muted">{t.t(`AdminGroupGift.ends`)}</dt>
        <dd>{gift.endsAt === null ? t.t(`AdminGroupGift.noEnd`) : format.date(gift.endsAt)}</dd>
      </dl>
    </Notice>
  )
}

/** What the give dialog refused before sending: the field and its message key. */
interface GiftRefusal {
  field: `reason` | `endsAt`
  key: string
}

/**
 * The dialog of a gift action. Giving asks for the plan (no picker when the catalog has one paid
 * plan), a reason and an optional end date, the start of that day in the operator's zone; ending
 * is a confirmation with an optional note. The API's refusal shows under the form.
 */
export function GiftDialog(
  { dialog, group, gift, plans, actionError, pending, onAction, onClose }: {
    dialog: AdminGroupGiftDialog
    group: string
    gift: AdminBillingGift | null | undefined
    plans: readonly Plan[]
    actionError: string | null
    pending: boolean
    onAction: (action: AdminGroupGiftAction) => void
    onClose: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const { timeZone } = useFormat()
  const [refusal, setRefusal] = useState<GiftRefusal | null>(null)
  const body = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (refusal) body.current?.querySelector<HTMLElement>(`[name=${refusal.field}]`)?.focus()
  }, [refusal])
  const giving = dialog.kind === `gift`
  const paid = paidPlans(plans)
  const groupTag = { group: (text: string) => <bdi>{text}</bdi> }
  const errorOf = (field: GiftRefusal[`field`]) =>
    refusal?.field === field ? t.t(refusal.key) : null

  return (
    <Modal
      open
      onClose={onClose}
      title={
        <Isolated
          message={(name) =>
            t.t(giving ? `AdminGroupGift.giveTitle` : `AdminGroupGift.endTitle`, { group: name })}
          value={group}
        />
      }
      cancelLabel={t.t(`AdminGroup.close`)}
      tone={giving ? `default` : `danger`}
      dataE2E="admin-group-dialog"
    >
      <ScreenForm
        pending={pending}
        onSubmit={(data) => {
          if (!giving) {
            onAction({ kind: `endGift`, note: String(data.get(`note`) ?? ``).trim() })
            return
          }
          const reason = String(data.get(`reason`) ?? ``).trim()
          if (!reason) return setRefusal({ field: `reason`, key: `AdminGroupGift.reasonRequired` })
          const day = String(data.get(`endsAt`) ?? ``)
          const endsAt = day ? zonedDateTime(day, `00:00`, timeZone) : null
          if (endsAt && endsAt.getTime() <= Date.now()) {
            return setRefusal({ field: `endsAt`, key: `AdminGroupGift.endsPast` })
          }
          setRefusal(null)
          const planId = paid.length === 1 ? paid[0].id : String(data.get(`planId`) ?? ``)
          if (!planId) return
          onAction({ kind: `gift`, planId, reason, endsAt: endsAt?.toISOString() ?? null })
        }}
      >
        <div ref={body}>
          <Stack>
            <p class="text-sm text-muted">
              {giving
                ? <Rich parts={t.parts(`AdminGroupGift.giveText`, { group })} tags={groupTag} />
                : (
                  <Rich
                    parts={t.parts(`AdminGroupGift.endText`, {
                      group,
                      plan: billingPlanName(t, gift?.planId ?? null, plans),
                    })}
                    tags={groupTag}
                  />
                )}
            </p>
            {giving && paid.length === 1 && (
              <p class="text-sm font-medium" data-e2e="admin-group-gift-plan">
                {t.t(`AdminGroupGift.planOnly`, { plan: isolate(paid[0].name) })}
              </p>
            )}
            {giving && paid.length > 1 && (
              <RadioGroup
                legend={t.t(`AdminGroupGift.plan`)}
                name="planId"
                required
                data-e2e="admin-group-gift-plan"
                options={paid.map((plan) => ({ value: plan.id, label: plan.name }))}
              />
            )}
            {giving && (
              <Field
                id="admin-group-gift-reason"
                label={t.t(`AdminGroupGift.reasonLabel`)}
                hint={t.t(`AdminGroupGift.reasonHint`)}
                error={errorOf(`reason`)}
              >
                <Input
                  name="reason"
                  required
                  maxLength={ADMIN_BILLING_NOTE_MAX_LENGTH}
                  autocomplete="off"
                  data-e2e="admin-group-gift-reason"
                />
              </Field>
            )}
            {giving && (
              <Field
                id="admin-group-gift-ends"
                label={t.t(`AdminGroupGift.endsLabel`)}
                hint={t.t(`AdminGroupGift.endsHint`)}
                error={errorOf(`endsAt`)}
              >
                <Input
                  name="endsAt"
                  type="date"
                  min={addDays(todayInTz(timeZone), 1)}
                  data-e2e="admin-group-gift-ends"
                />
              </Field>
            )}
            {!giving && (
              <Field
                id="admin-group-gift-note"
                label={t.t(`AdminBillingCustomer.noteLabel`)}
                hint={t.t(`AdminBillingCustomer.noteHint`)}
              >
                <Input
                  name="note"
                  maxLength={ADMIN_BILLING_NOTE_MAX_LENGTH}
                  autocomplete="off"
                  data-e2e="admin-group-gift-note"
                />
              </Field>
            )}
            <ErrorState message={actionError} dataE2E="admin-group-dialog-error" />
            <DialogActions>
              <Button type="button" variant="ghost" onClick={onClose}>
                {t.t(`AdminGroup.cancel`)}
              </Button>
              <Button
                type="submit"
                variant={giving ? `primary` : `danger`}
                data-e2e="admin-group-action-submit"
                busy={pending}
                busyLabel={t.t(giving ? `AdminGroupGift.giving` : `AdminGroupGift.ending`)}
              >
                {t.t(giving ? `AdminGroupGift.giveSubmit` : `AdminGroupGift.end`)}
              </Button>
            </DialogActions>
          </Stack>
        </div>
      </ScreenForm>
    </Modal>
  )
}
