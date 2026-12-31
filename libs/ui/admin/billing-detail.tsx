import type { JSX } from "preact"
import { formatMoney } from "@spy4x/platform/universal/money-core"
import { IconExternalLink } from "@spy4x/preact-icons"
import { Button, buttonClasses } from "@spy4x/preact-ui/button"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Cluster, Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { Timeline, type TimelineTone } from "@spy4x/preact-ui/timeline"
import {
  type AdminBillingActionKind,
  adminBillingActionRefusal,
  type AdminBillingCustomer,
  type AdminBillingDetail,
  type AdminBillingHistoryEntry,
  type AdminBillingPayment,
  adminBillingStatus,
  type AdminBillingTimeLength,
  billedPriceOf,
  BILLING_AUDIT_EVENTS,
  BillingPeriod,
  BillingStatus,
  type Plan,
  seatsOf,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import { ADMIN_GROUP_PATHS, adminGroupPersonName } from "./groups-list.tsx"
import {
  type AdminReferralDecision,
  type AdminReferralDialog,
  AdminReferralsSection,
} from "./referrals.tsx"
import { AdminPurchasesSection } from "./purchases.tsx"
import {
  ADMIN_BILLING_PATHS,
  billingDate,
  billingPlanName,
  BillingStatusLine,
  money,
  perMonth,
} from "./billing-list.tsx"
import { useFormat, When } from "@spy4x/preact-ui/format"
import type { Formatters } from "@spy4x/time/format"
import { type Navigate } from "../shell/progressive.tsx"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import {
  ActionDialog,
  handedOverNotice,
  mayRun,
  NEEDS_SUPERVISOR,
  paymentAmount,
} from "./billing-dialog.tsx"
export { mayRun } from "./billing-dialog.tsx"

/** The signed-in operator, as far as the page needs them. */
export interface AdminBillingOperatorView {
  id: number
  role: UserRole
}

/** The dialogs of a customer's page. The cancel dialog chooses between the period's end and now. */
export type AdminBillingDialogKind = "refund" | "time" | "cancel" | "undo"

/** An action the operator confirmed, with everything its route needs but the idempotency key. */
export type AdminBillingAction =
  | { kind: "refund"; paymentId: string; note: string }
  | { kind: "time"; length: AdminBillingTimeLength; note: string }
  | { kind: "cancel"; when: "period_end" | "now"; note: string }
  | { kind: "undo"; note: string }

/** The last payment as the page reads it from Stripe, apart from the stored facts. */
export interface AdminBillingPaymentView {
  /** `undefined` while it loads, `null` when the customer has not paid yet. */
  payment: AdminBillingPayment | null | undefined
  /** Why Stripe did not give it, or `null`. */
  error: string | null
}

/** Why an action failed, and whether it may still have happened in Stripe. */
export interface AdminBillingActionError {
  message: string
  /** No clear answer came back: the dialog must not say that nothing changed. */
  unknown: boolean
}

/** An action went to Stripe; the stored subscription changes once its webhook lands. */
export interface AdminBillingWaiting {
  /** Two minutes passed with no change: the page points to Stripe instead. */
  timedOut: boolean
}

export interface AdminBillingCustomerScreenProps {
  /** The customer, or `null` while it loads or when it could not be read. */
  detail: AdminBillingDetail | null
  /** Why the customer could not be read, or `null`. */
  error: string | null
  payment: AdminBillingPaymentView
  operator: AdminBillingOperatorView
  /** The time the dates and the dialog's new end are read against. */
  now: Date
  /** Reads the customer again after a failure. */
  onRetry: () => void
  /** Asks Stripe for the last payment again after a failure. */
  onRetryPayment: () => void
  /** The open dialog, or `null`. */
  dialog: AdminBillingDialogKind | AdminReferralDialog | null
  onOpenDialog: (dialog: AdminBillingDialogKind | AdminReferralDialog) => void
  /** The operator closed the dialog: the app drops its error and its idempotency key. */
  onCloseDialog: () => void
  actionError: AdminBillingActionError | null
  pending: boolean
  onAction: (action: AdminBillingAction | AdminReferralDecision) => void
  waiting: AdminBillingWaiting | null
  /** The public demo and unidentified accounts see the referrals but cannot act on them. */
  demoAdmin?: boolean
  navigate?: Navigate
  /** The plan catalog the prices are read from: `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
}

/** One menu entry of the page: shown or not, and when shown, why it cannot run, if it cannot. */
interface MenuEntry {
  dialog: AdminBillingDialogKind
  /** The entry's name, a catalog key. */
  label: string
  danger: boolean
  /** Shown disabled with this reason (a catalog key), or `null` when it runs. */
  disabled: string | null
}

/**
 * The page's actions for this operator and this subscription. An
 * action that the subscription's state rules out is left out; one the operator's role or their
 * own membership rules out shows disabled with the reason. The API checks the same again.
 */
export function billingMenu(
  detail: AdminBillingDetail,
  payment: AdminBillingPaymentView,
  operator: AdminBillingOperatorView,
): MenuEntry[] {
  const { customer } = detail
  const allowed = (action: AdminBillingActionKind) =>
    adminBillingActionRefusal(action, customer) === null
  const blocked = (actions: AdminBillingActionKind[]): string | null =>
    detail.operatorIsMember
      ? `AdminBillingCustomer.youBelong`
      : actions.some((action) => mayRun(operator.role, action))
      ? null
      : NEEDS_SUPERVISOR
  const entries: MenuEntry[] = []

  const paid = payment.payment
  if (paid === undefined || (paid !== null && !paid.refunded) || payment.error !== null) {
    entries.push({
      dialog: `refund`,
      label: `AdminBillingCustomer.refundLast`,
      danger: true,
      disabled: blocked([`refund`]) ??
        (payment.error !== null
          ? `AdminBillingCustomer.paymentNotLoaded`
          : paid === undefined
          ? `AdminBillingCustomer.loadingPayment`
          : null),
    })
  }
  if (allowed(`time`)) {
    entries.push({
      dialog: `time`,
      label: `AdminBillingCustomer.giveTime`,
      danger: false,
      disabled: blocked([`time`]),
    })
  }
  if (allowed(`undo`)) {
    entries.push({
      dialog: `undo`,
      label: `AdminBillingCustomer.undoCancel`,
      danger: false,
      disabled: blocked([`undo`]),
    })
  }
  const cancels = ([`cancel_period_end`, `cancel_now`] as const).filter(allowed)
  if (cancels.length > 0) {
    entries.push({
      dialog: `cancel`,
      label: `AdminBillingCustomer.cancel`,
      danger: true,
      disabled: blocked([...cancels]),
    })
  }
  return entries
}

/**
 * One customer in the admin app: its stored subscription, its last payment as Stripe gives
 * it when the page opens, a link to the customer in Stripe, and what operators did to it. The
 * actions sit in the header's "More actions" menu; each is confirmed in a dialog that names the
 * customer, the amount and what follows, and asks for an optional note for the audit log.
 */
export function AdminBillingCustomerScreen(props: AdminBillingCustomerScreenProps): JSX.Element {
  const { detail, error, navigate } = props
  const format = useFormat()
  const t = useAdminText()
  const back = { href: ADMIN_BILLING_PATHS.list, label: t.t(`AdminBillingCustomer.back`) }

  if (!detail) {
    return (
      <Stack>
        <PageHeader title={t.t(`AdminBillingCustomer.title`)} back={back} navigate={navigate} />
        {error
          ? (
            <div class="flex flex-col items-start gap-3" data-e2e="admin-billing-customer-error">
              <ErrorState message={error} />
              <Cluster>
                <Button variant="secondary" onClick={props.onRetry}>
                  {t.t(`AdminBillingCustomer.retry`)}
                </Button>
                <Link href={ADMIN_BILLING_PATHS.list} navigate={navigate} class="pc-link text-sm">
                  {t.t(`AdminBillingCustomer.backToBilling`)}
                </Link>
              </Cluster>
            </div>
          )
          : (
            <div role="status" aria-label={t.t(`AdminBillingCustomer.loading`)}>
              <LoadingSkeleton rows={5} />
            </div>
          )}
      </Stack>
    )
  }

  const { customer } = detail
  const view = adminBillingStatus(customer, props.now, detail.graceDays)
  const monthly = perMonth(t, customer, format, props.plans)
  const annualPrice = customer.hasPaid && customer.period === BillingPeriod.Yearly &&
      (customer.status === BillingStatus.Active || customer.status === BillingStatus.PastDue)
    ? billedPriceOf(customer, props.plans)
    : null
  const line = perMonthLine(t, customer, monthly)
  const monthlyLine = (
    <span data-e2e="admin-billing-per-month">
      {annualPrice ? t.t(`AdminBillingCustomer.monthlyEquivalent`, { amount: line }) : line}
    </span>
  )
  const entries = billingMenu(detail, props.payment, props.operator)
  const owner = adminGroupPersonName(t, customer.owner)
  const mayActOnReferrals = props.demoAdmin === false && !detail.operatorIsMember &&
    props.operator.role >= UserRole.OPERATOR
  const [actionDialog, referralDialog] = typeof props.dialog === `string`
    ? [props.dialog, null]
    : [null, props.dialog]
  const stripe = detail.providerUrl && (
    <a
      href={detail.providerUrl}
      target="_blank"
      rel="noopener noreferrer"
      class={buttonClasses(`secondary`, `md`, `max-sm:size-11 max-sm:p-0`)}
      aria-label={t.t(`AdminBillingCustomer.openStripeLabel`)}
      data-e2e="admin-billing-stripe"
    >
      <IconExternalLink class="size-4" aria-hidden="true" />
      <span class="max-sm:hidden">{t.t(`AdminBillingCustomer.openStripe`)}</span>
    </a>
  )

  return (
    <Stack>
      <PageHeader
        title={customer.groupName}
        subtitle={t.t(`AdminBillingCustomer.ownedBy`, { owner: isolate(owner) })}
        back={back}
        navigate={navigate}
        action={stripe || undefined}
        menu={entries.length > 0
          ? entries.map((entry) => (
            <DropdownItem
              key={entry.dialog}
              danger={entry.danger}
              disabled={entry.disabled !== null}
              dataE2E={`admin-billing-open-${entry.dialog}`}
              onClick={() => props.onOpenDialog(entry.dialog)}
            >
              <span class="flex w-full items-center justify-between gap-4">
                <span>{t.t(entry.label)}</span>
                {entry.disabled && <span class="text-xs text-muted">{t.t(entry.disabled)}</span>}
              </span>
            </DropdownItem>
          ))
          : undefined}
        menuDataE2E="admin-billing-menu"
        titleDataE2E="admin-billing-customer-title"
      />

      {detail.operatorIsMember && (
        <Notice tone="info" live={false} data-e2e="admin-billing-member">
          {t.t(`AdminBillingCustomer.member`)}
        </Notice>
      )}
      {customer.handedOver && (
        <Notice tone="info" live={false} data-e2e="admin-billing-handed-over">
          {handedOverNotice(t, customer)}
        </Notice>
      )}
      {customer.groupDeletedAt && customer.status !== BillingStatus.Canceled && (
        <Notice tone="danger" live={false} data-e2e="admin-billing-deleted-notice">
          {t.t(`AdminBillingCustomer.deleted`)}
        </Notice>
      )}
      {props.waiting && <Waiting waiting={props.waiting} providerUrl={detail.providerUrl} />}

      <div
        class="rounded-xl border border-subtle bg-surface px-4 py-1"
        data-e2e="admin-billing-summary"
      >
        <FactList
          facts={[
            {
              label: t.t(`AdminBillingCustomer.status`),
              value: <BillingStatusLine view={view} dataE2E="admin-billing-status" />,
            },
            {
              label: t.t(`AdminBillingCustomer.plan`),
              value: planLine(t, customer, props.plans),
            },
            ...(customer.period !== null
              ? [{
                label: t.t(`AdminBillingCustomer.period`),
                value: (
                  <span data-e2e="admin-billing-period" data-period={customer.period}>
                    {t.t(
                      customer.period === BillingPeriod.Yearly
                        ? `AdminBillingCustomer.yearly`
                        : `AdminBillingCustomer.monthly`,
                    )}
                  </span>
                ),
              }]
              : []),
            {
              label: t.t(
                annualPrice ? `AdminBillingCustomer.planPrice` : `AdminBillingCustomer.perMonth`,
              ),
              value: annualPrice
                ? (
                  <span data-e2e="admin-billing-billed-yearly">
                    {t.t(`AdminBillingCustomer.perYear`, { amount: money(annualPrice) })}
                  </span>
                )
                : monthlyLine,
              hint: annualPrice
                ? monthlyLine
                : monthly?.yearly
                ? <span data-e2e="admin-billing-billed-yearly">{monthly.yearly}</span>
                : undefined,
            },
            {
              label: t.t(`AdminBillingCustomer.lastPayment`),
              value: <LastPayment {...props.payment} onRetry={props.onRetryPayment} />,
            },
            {
              label: t.t(`AdminBillingCustomer.customerSince`),
              value: detail.customerSince
                ? billingDate(detail.customerSince, format)
                : t.t(`AdminBillingCustomer.notRecorded`),
            },
            ...(customer.owner.email
              ? [{
                label: t.t(`AdminBillingCustomer.ownerEmail`),
                value: (
                  <span translate={false} data-e2e="admin-billing-owner-email">
                    {customer.owner.email}
                  </span>
                ),
              }]
              : []),
            {
              label: t.t(`AdminBillingCustomer.group`),
              value: (
                <Link
                  href={ADMIN_GROUP_PATHS.group(customer.groupId)}
                  navigate={navigate}
                  class="pc-link"
                  translate={false}
                  data-e2e="admin-billing-group"
                >
                  {customer.groupName}
                </Link>
              ),
            },
          ]}
        />
      </div>

      <section class="flex flex-col gap-3" aria-labelledby="admin-billing-history">
        <h2 id="admin-billing-history" class="text-base font-semibold">
          {t.t(`AdminBillingCustomer.history`)}
        </h2>
        <Timeline
          label={t.t(`AdminBillingCustomer.history`)}
          empty={t.t(`AdminBillingCustomer.nothingRecorded`)}
          dataE2E="admin-billing-history"
          items={detail.history.map((entry) => ({
            id: entry.id,
            title: historyTitle(t, entry, format),
            at: entry.at,
            when: <When at={entry.at} />,
            description: historyDescription(t, entry),
            tone: historyTone(entry),
          }))}
        />
        <p class="text-sm text-muted">
          {t.t(`AdminBillingCustomer.historyNote`)}
          {detail.providerUrl && (
            <>
              {" "}
              <a
                href={detail.providerUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="pc-link"
              >
                {t.t(`AdminBillingCustomer.openStripe`)}
              </a>
            </>
          )}
        </p>
      </section>
      <AdminPurchasesSection purchases={detail.purchases} />
      <AdminReferralsSection
        referrals={detail.referrals}
        navigate={navigate}
        actions={mayActOnReferrals
          ? {
            dialog: referralDialog,
            error: props.actionError?.message ?? null,
            pending: props.pending,
            onOpen: props.onOpenDialog,
            onAction: props.onAction,
            onClose: props.onCloseDialog,
          }
          : undefined}
      />

      {actionDialog && <ActionDialog {...props} dialog={actionDialog} detail={detail} />}
    </Stack>
  )
}

/** `Pro, 4 members`. */
function planLine(
  t: Translator<string>,
  customer: AdminBillingCustomer,
  plans?: readonly Plan[],
): string {
  const line = t.t(`AdminBillingCustomer.planLine`, {
    plan: billingPlanName(t, customer.planId, plans),
    count: seatsOf(customer),
  })
  return customer.founding ? t.t(`AdminBillingCustomer.founding`, { plan: line }) : line
}

/** `4 × €9.00 = €36.00`, what a trial would pay, or that nothing was paid yet. */
function perMonthLine(
  t: Translator<string>,
  customer: AdminBillingCustomer,
  amount: ReturnType<typeof perMonth>,
): string {
  if (amount === null) return t.t(`AdminBillingCustomer.unknownPrice`)
  if (amount.detail === null) return amount.amount
  if (customer.status === BillingStatus.Trialing) {
    return t.t(`AdminBillingCustomer.duringTrial`, {
      amount: amount.amount,
      detail: amount.detail,
    })
  }
  if (!customer.hasPaid) {
    return t.t(`AdminBillingCustomer.noPaymentYet`, { amount: amount.amount })
  }
  return t.t(`AdminBillingCustomer.seatsTotal`, { amount: amount.amount, detail: amount.detail })
}

/** The last payment line: loading, failed with a retry, none yet, or the amount and its date. */
function LastPayment(
  { payment, error, onRetry }: AdminBillingPaymentView & { onRetry: () => void },
): JSX.Element {
  const format = useFormat()
  const t = useAdminText()
  if (error !== null) {
    return (
      <span class="flex flex-wrap items-center gap-2" data-e2e="admin-billing-payment-error">
        <span class="font-normal text-danger">{error}</span>
        <Button variant="ghost" size="sm" onClick={onRetry}>
          {t.t(`AdminBillingCustomer.retry`)}
        </Button>
      </span>
    )
  }
  if (payment === undefined) {
    return (
      <span
        role="status"
        aria-label={t.t(`AdminBillingCustomer.loadingLastPayment`)}
        class="block w-40"
      >
        <LoadingSkeleton rows={1} />
      </span>
    )
  }
  if (payment === null) {
    return <span data-e2e="admin-billing-payment">{t.t(`AdminBillingCustomer.noneYet`)}</span>
  }
  const key = payment.refunded
    ? `AdminBillingCustomer.paymentRefunded`
    : payment.amountRefunded > 0
    ? `AdminBillingCustomer.paymentPartlyRefunded`
    : `AdminBillingCustomer.paymentOn`
  return (
    <span data-e2e="admin-billing-payment">
      {t.t(key, { amount: paymentAmount(payment), date: billingDate(payment.paidAt, format) })}
    </span>
  )
}

/** What the operator did, as the history names it, in the operator's language. */
export function historyTitle(
  t: Translator<string>,
  entry: AdminBillingHistoryEntry,
  format: Pick<Formatters, "date">,
): string {
  switch (entry.event) {
    case BILLING_AUDIT_EVENTS.paymentRefunded:
      return entry.amount
        ? t.t(`AdminBillingCustomer.amountRefunded`, {
          amount: formatMoney(entry.amount.amount, entry.amount.currency),
        })
        : t.t(`AdminBillingCustomer.paymentRefundedTitle`)
    case BILLING_AUDIT_EVENTS.timeGiven:
      return entry.until
        ? t.t(`AdminBillingCustomer.noChargeUntil`, { date: billingDate(entry.until, format) })
        : t.t(`AdminBillingCustomer.timeGiven`)
    case BILLING_AUDIT_EVENTS.cancelledAtPeriodEnd:
      return t.t(`AdminBillingCustomer.setToCancel`)
    case BILLING_AUDIT_EVENTS.cancelledNow:
      return t.t(`AdminBillingCustomer.cancelledNow`)
    case BILLING_AUDIT_EVENTS.cancellationUndone:
      return t.t(`AdminBillingCustomer.cancellationUndone`)
    case BILLING_AUDIT_EVENTS.planGiven:
      return t.t(`AdminBillingCustomer.planGiven`)
    case BILLING_AUDIT_EVENTS.giftEnded:
      return t.t(`AdminBillingCustomer.giftEnded`)
    case BILLING_AUDIT_EVENTS.giftExpired:
      return t.t(`AdminBillingCustomer.giftExpired`)
    case BILLING_AUDIT_EVENTS.referralRefused:
      return t.t(`AdminBillingCustomer.referralRefused`)
    case BILLING_AUDIT_EVENTS.referralRevoked:
      return t.t(`AdminBillingCustomer.referralRevoked`)
  }
}

function historyDescription(t: Translator<string>, entry: AdminBillingHistoryEntry): string {
  // Nobody ended it: the row names no operator.
  if (entry.event === BILLING_AUDIT_EVENTS.giftExpired) return t.t(`AdminBillingCustomer.onEndDate`)
  const by = entry.operator
    ? t.t(`AdminBillingCustomer.by`, { operator: isolate(entry.operator) })
    : t.t(`AdminBillingCustomer.byRemoved`)
  return entry.note ? `${by} ${t.t(`AdminBillingCustomer.note`, { note: entry.note })}` : by
}

function historyTone(entry: AdminBillingHistoryEntry): TimelineTone {
  return entry.event === BILLING_AUDIT_EVENTS.cancelledNow ||
      entry.event === BILLING_AUDIT_EVENTS.paymentRefunded
    ? `warning`
    : `neutral`
}

/** The notice while an action waits for Stripe's webhook, and after two minutes without one. */
function Waiting(
  { waiting, providerUrl }: { waiting: AdminBillingWaiting; providerUrl: string | null },
): JSX.Element {
  const t = useAdminText()
  if (!waiting.timedOut) {
    return (
      <Notice tone="info" data-e2e="admin-billing-waiting">
        {t.t(`AdminBillingCustomer.waiting`)}
      </Notice>
    )
  }
  return (
    <Notice tone="warning" data-e2e="admin-billing-waiting">
      {t.t(`AdminBillingCustomer.timedOut`)}{" "}
      {providerUrl && (
        <a href={providerUrl} target="_blank" rel="noopener noreferrer" class="pc-link">
          {t.t(`AdminBillingCustomer.openStripe`)}
        </a>
      )}
    </Notice>
  )
}
