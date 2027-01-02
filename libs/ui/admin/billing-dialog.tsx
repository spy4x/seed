import type { ComponentChildren, JSX } from "preact"
import { useState } from "preact/hooks"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { RadioGroup } from "@spy4x/preact-ui/radio"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import {
  ADMIN_BILLING_NOTE_MAX_LENGTH,
  ADMIN_BILLING_SUPERVISOR_ACTIONS,
  ADMIN_BILLING_TIME_LENGTHS,
  type AdminBillingActionKind,
  adminBillingActionRefusal,
  type AdminBillingCustomer,
  type AdminBillingDetail,
  type AdminBillingPayment,
  type AdminBillingTimeLength,
  billedPriceOf,
  BillingPeriod,
  BillingStatus,
  cancellationEndsAt,
  endsWithinPeriod,
  noChargeUntil,
  planEndsIfCancelledAt,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { billingDate, billingPlanName, money } from "./billing-list.tsx"
import { useFormat } from "@spy4x/preact-ui/format"
import type { Formatters } from "@spy4x/time/format"
import { ScreenForm, useAdminText } from "../shell/+lib.ts"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { isolate, Isolated } from "@spy4x/preact-ui/bdi"
import type { AdminBillingCustomerScreenProps, AdminBillingDialogKind } from "./billing-detail.tsx"

/** The menu item's second line when the operator's role is too low for it. */
export const NEEDS_SUPERVISOR = `AdminBillingCustomer.needsSupervisor`

/** Each length of free time as a person reads it, by catalog key. */
const TIME_LABELS: Record<AdminBillingTimeLength, string> = {
  "7d": `AdminBillingCustomer.length7d`,
  "14d": `AdminBillingCustomer.length14d`,
  "30d": `AdminBillingCustomer.length30d`,
  "1m": `AdminBillingCustomer.length1m`,
  "3m": `AdminBillingCustomer.length3m`,
  "6m": `AdminBillingCustomer.length6m`,
  "12m": `AdminBillingCustomer.length12m`,
}

/** Whether `role` may run `action`: refunds and cancelling at once need a supervisor. */
export function mayRun(role: UserRole, action: AdminBillingActionKind): boolean {
  return !ADMIN_BILLING_SUPERVISOR_ACTIONS.has(action) || role >= UserRole.SUPERVISOR
}

export function paymentAmount(payment: Pick<AdminBillingPayment, "amount" | "currency">): string {
  return formatMoney(payment.amount, payment.currency)
}

interface DialogCopy {
  title: ComponentChildren
  submit: string
  busy: string
  danger: boolean
}

/**
 * What cancelling at the period's end leaves the group: its plan until the period's end, or until an
 * earlier grace or trial end, or nothing more when that end has passed and it is on Free already.
 */
function periodEndHelp(
  t: Translator<string>,
  group: string,
  plan: string,
  keptUntil: Date | null,
  periodEnd: string | null,
  alreadyFree: boolean,
  format: Pick<Formatters, "date">,
): ComponentChildren {
  const sentence = (key: string, date?: string) => (
    <>
      <Rich
        parts={t.parts(key, { group, plan, date: date ?? `` })}
        tags={{ group: groupName }}
      />
      {!alreadyFree && ` ${t.t(`AdminBillingCustomer.renewHint`)}`}
    </>
  )
  if (alreadyFree) {
    return sentence(`AdminBillingCustomer.alreadyFree`)
  }
  if (keptUntil === null || (periodEnd !== null && keptUntil.getTime() === Date.parse(periodEnd))) {
    return sentence(`AdminBillingCustomer.keepsUntilThen`)
  }
  return sentence(
    `AdminBillingCustomer.keepsUntil`,
    billingDate(keptUntil.toISOString(), format),
  )
}

/**
 * What the handed-over notice says: who pays for the subscription while it lives, and who paid
 * for it once it is cancelled. The previous owner reads "Name (email)", or the one the account has.
 */
export function handedOverNotice(
  t: Translator<string>,
  customer: AdminBillingCustomer,
): ComponentChildren {
  const live = customer.status !== BillingStatus.Canceled
  const previous = customer.previousOwner
  if (!previous) {
    return t.t(
      live
        ? `AdminBillingCustomer.handedOverDeleted`
        : `AdminBillingCustomer.handedOverCancelledDeleted`,
    )
  }
  const owner = previous.name && previous.email
    ? `${previous.name} (${previous.email})`
    : previous.name || previous.email || t.t(`AdminGroups.noName`)
  const key = live ? `AdminBillingCustomer.handedOver` : `AdminBillingCustomer.handedOverCancelled`
  // A long address with no hyphen would run out of the notice on a phone.
  return (
    <span class="wrap-anywhere">
      <Isolated message={(owner) => t.t(key, { owner })} value={owner} />
    </span>
  )
}

/** A group's name inside a sentence: the group's own words, isolated and never machine-translated. */
function groupName(text: string): JSX.Element {
  return <bdi translate={false}>{text}</bdi>
}

/** The dialog of one action: what it does, its choice when it has one, the note and its button. */
export function ActionDialog(
  props: Omit<AdminBillingCustomerScreenProps, "dialog"> & {
    dialog: AdminBillingDialogKind
    detail: AdminBillingDetail
  },
): JSX.Element {
  const { dialog, detail, operator, pending, onAction, onCloseDialog, actionError } = props
  const { customer } = detail
  const format = useFormat()
  const t = useAdminText()
  const group = customer.groupName
  const plan = billingPlanName(t, customer.planId, props.plans)
  // What the next renewal charges: a yearly subscription renews at its yearly price.
  const price = billedPriceOf(customer, props.plans)
  const charge = price ? money(price) : t.t(`AdminBillingCustomer.itsPlanPrice`)
  const yearly = customer.period === BillingPeriod.Yearly
  const periodEnd = customer.currentPeriodEnd
    ? billingDate(customer.currentPeriodEnd, format)
    : null
  // A past period only ended access if cancellation was already scheduled.
  const stalePeriod = !endsWithinPeriod(customer) && customer.currentPeriodEnd !== null &&
    Date.parse(customer.currentPeriodEnd) <= props.now.getTime()
  const keptUntil = planEndsIfCancelledAt(
    stalePeriod ? { ...customer, currentPeriodEnd: null } : customer,
    detail.graceDays,
  )
  const alreadyFree = keptUntil !== null && keptUntil.getTime() <= props.now.getTime()
  const payment = props.payment.payment ?? null

  const [length, setLength] = useState<AdminBillingTimeLength>(`1m`)
  const nowAllowed = mayRun(operator.role, `cancel_now`)
  const periodAllowed = adminBillingActionRefusal(`cancel_period_end`, customer) === null
  const cancelEndsAt = cancellationEndsAt(customer)
  const [when, setWhen] = useState<`period_end` | `now`>(periodAllowed ? `period_end` : `now`)

  let copy: DialogCopy
  let body: ComponentChildren
  switch (dialog) {
    case `refund`: {
      const amount = payment
        ? formatMoney(payment.amount - payment.amountRefunded, payment.currency)
        : ``
      copy = {
        title: (
          <Isolated
            message={(group) => t.t(`AdminBillingCustomer.refundTitle`, { amount, group })}
            value={group}
          />
        ),
        submit: t.t(`AdminBillingCustomer.refundSubmit`, { amount }),
        busy: t.t(`AdminBillingCustomer.refunding`),
        danger: true,
      }
      body = payment && (
        <p class="text-sm text-muted">
          {t.t(`AdminBillingCustomer.refundText`, {
            amount,
            date: billingDate(payment.paidAt, format),
          })}
        </p>
      )
      break
    }
    case `time`: {
      const until = billingDate(noChargeUntil(customer, length, props.now).toISOString(), format)
      copy = {
        title: (
          <Isolated
            message={(group) => t.t(`AdminBillingCustomer.timeTitle`, { group })}
            value={group}
          />
        ),
        submit: t.t(`AdminBillingCustomer.timeSubmit`, { length: t.t(TIME_LABELS[length]) }),
        busy: t.t(`AdminBillingCustomer.saving`),
        danger: false,
      }
      body = (
        <>
          {/* `RadioChips` takes no attributes of its own, so the hook sits on a wrapper. */}
          <div data-e2e="admin-billing-length">
            <RadioChips
              legend={t.t(`AdminBillingCustomer.howLong`)}
              name="length"
              value={length}
              onChange={(value) => setLength(value as AdminBillingTimeLength)}
              options={ADMIN_BILLING_TIME_LENGTHS.map((value) => ({
                value,
                label: t.t(TIME_LABELS[value]),
              }))}
            />
          </div>
          <p class="text-sm text-muted" aria-live="polite" data-e2e="admin-billing-until">
            <Rich
              parts={t.parts(
                yearly ? `AdminBillingCustomer.timeTextYear` : `AdminBillingCustomer.timeText`,
                { group, plan, date: until, charge },
              )}
              tags={{ group: groupName }}
            />
          </p>
        </>
      )
      break
    }
    case `cancel`:
      copy = {
        title: (
          <Isolated
            message={(group) => t.t(`AdminBillingCustomer.cancelTitle`, { group })}
            value={group}
          />
        ),
        submit: t.t(`AdminBillingCustomer.cancel`),
        busy: t.t(`AdminBillingCustomer.cancelling`),
        danger: true,
      }
      body = (
        // Not chips: each choice carries a line of help, or why it is unavailable, under its title.
        <RadioGroup
          legend={t.t(`AdminBillingCustomer.when`)}
          name="when"
          required
          value={when}
          onChange={(value) => setWhen(value as `period_end` | `now`)}
          data-e2e="admin-billing-when"
          options={[
            {
              value: `period_end`,
              disabled: !periodAllowed,
              label: (
                <OptionLabel
                  title={periodEnd && !stalePeriod
                    ? t.t(`AdminBillingCustomer.atPeriodEndOn`, { date: periodEnd })
                    : t.t(`AdminBillingCustomer.atPeriodEnd`)}
                  help={periodAllowed
                    ? periodEndHelp(
                      t,
                      group,
                      plan,
                      keptUntil,
                      customer.currentPeriodEnd,
                      alreadyFree,
                      format,
                    )
                    : cancelEndsAt !== null && customer.currentPeriodEnd !== null &&
                        cancelEndsAt.getTime() < Date.parse(customer.currentPeriodEnd)
                    ? t.t(`AdminBilling.ends`, {
                      date: billingDate(cancelEndsAt.toISOString(), format),
                    })
                    : t.t(`AdminBillingCustomer.alreadySet`)}
                />
              ),
            },
            {
              value: `now`,
              disabled: !nowAllowed,
              label: (
                <OptionLabel
                  title={t.t(`AdminBillingCustomer.now`)}
                  help={nowAllowed
                    ? t.t(
                      alreadyFree
                        ? `AdminBillingCustomer.nowAlreadyFree`
                        : `AdminBillingCustomer.nowHelp`,
                      { group: isolate(group) },
                    )
                    : t.t(NEEDS_SUPERVISOR)}
                />
              ),
            },
          ]}
        />
      )
      break
    case `undo`:
      copy = {
        title: (
          <Isolated
            message={(group) => t.t(`AdminBillingCustomer.undoTitle`, { group })}
            value={group}
          />
        ),
        submit: t.t(`AdminBillingCustomer.undoSubmit`),
        busy: t.t(`AdminBillingCustomer.saving`),
        danger: false,
      }
      body = (
        <p class="text-sm text-muted">
          {periodEnd
            ? t.t(`AdminBillingCustomer.renewsOn`, { plan, date: periodEnd, charge })
            : t.t(`AdminBillingCustomer.renews`, { plan, charge })}
        </p>
      )
      break
  }

  return (
    <Modal
      open
      onClose={onCloseDialog}
      title={copy.title}
      cancelLabel={t.t(`AdminBillingCustomer.close`)}
      tone={copy.danger ? `danger` : `default`}
      dataE2E="admin-billing-dialog"
    >
      <ScreenForm
        pending={pending}
        onSubmit={(data) => {
          const note = String(data.get(`note`) ?? ``).trim()
          switch (dialog) {
            case `refund`:
              if (payment) onAction({ kind: `refund`, paymentId: payment.id, note })
              return
            case `time`:
              onAction({ kind: `time`, length, note })
              return
            case `cancel`:
              onAction({ kind: `cancel`, when, note })
              return
            case `undo`:
              onAction({ kind: `undo`, note })
          }
        }}
      >
        <Stack>
          {body}
          <Field
            id="admin-billing-note"
            label={t.t(`AdminBillingCustomer.noteLabel`)}
            hint={t.t(`AdminBillingCustomer.noteHint`)}
          >
            <Input
              name="note"
              maxLength={ADMIN_BILLING_NOTE_MAX_LENGTH}
              autocomplete="off"
              data-e2e="admin-billing-note"
            />
          </Field>
          {actionError && (
            actionError.unknown
              ? (
                <Notice
                  tone="warning"
                  title={t.t(`AdminBillingCustomer.resultUnknown`)}
                  data-e2e="admin-billing-dialog-error"
                >
                  {actionError.message}
                </Notice>
              )
              : <ErrorState message={actionError.message} dataE2E="admin-billing-dialog-error" />
          )}
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCloseDialog}>
              {t.t(`AdminBillingCustomer.close`)}
            </Button>
            <Button
              type="submit"
              variant={copy.danger ? `danger` : `primary`}
              data-e2e="admin-billing-action-submit"
              busy={pending}
              busyLabel={copy.busy}
            >
              {copy.submit}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}

/** A radio option's name and the sentence under it. */
function OptionLabel(
  { title, help }: { title: string; help: ComponentChildren },
): JSX.Element {
  return (
    <span class="flex flex-col gap-1">
      <span class="font-medium">{title}</span>
      <span class="text-sm text-muted">{help}</span>
    </span>
  )
}
