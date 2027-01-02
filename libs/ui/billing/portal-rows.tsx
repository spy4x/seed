/** The billing tab's rows that lead into the payment provider's portal. */
import type { JSX } from "preact"
import { IconArrowUpRight } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { useFormat } from "@spy4x/preact-ui/format"
import { SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import {
  BillingPeriod,
  endsWithinPeriod,
  type GroupBilling,
  type Plan,
  priceOf,
} from "@domain/billing"
import { useAppText } from "../shell/+lib.ts"
import { day, price } from "./money.ts"

/**
 * The owner's ways into the provider's portal, one row each: the card, the invoices, and cancelling
 * while a trial or a paid plan still renews. A free group with past invoices keeps the invoices row; a group the
 * provider knows nothing of has none. A subscriber on the founding rate is told, beside the buttons
 * that would lose it, that it does not come back.
 */
export function PortalRows(
  { billing, paid, trial, renews, pending = false, onPortal }: {
    billing: GroupBilling
    /** The paid plan the tab offers. */
    paid: Plan
    /** The subscription is a trial that still renews. */
    trial: boolean
    /** A trial or a paid plan still renews: it can be cancelled or switched. */
    renews: boolean
    pending?: boolean
    onPortal?: () => void
  },
): JSX.Element | null {
  const t = useAppText()
  const format = useFormat()
  if (!billing.subscribed && !billing.hasCustomer) return null
  const pro = paid.name
  const trialEnd = billing.trialEnd ?? billing.currentPeriodEnd
  const founding = billing.founding && billing.planId === paid.id && paid.founding !== undefined
  // The period row: the other period is one portal visit away, for a plan sold for both.
  const other = renews && !billing.owned && billing.period !== null && paid.yearlyAmount !== null
    ? (billing.period === BillingPeriod.Yearly ? BillingPeriod.Monthly : BillingPeriod.Yearly)
    : null
  const seatCount = paid.perSeat ? billing.seatPrice?.seats ?? 1 : 1
  const money = (amount: number) => price(amount * seatCount, paid.currency, format.locale)
  /** What a switch to yearly saves against what is paid now, which a founding rate may make none. */
  const saving = paid.yearlyAmount === null
    ? 0
    : Math.max(0, priceOf(paid, BillingPeriod.Monthly, founding)! * 12 - paid.yearlyAmount)
  const portal = (label: string, dataE2E: string, describedBy?: string) => (
    <Button
      variant="outline"
      size="sm"
      class="min-h-11 sm:min-h-9"
      busy={pending}
      data-e2e={dataE2E}
      aria-describedby={describedBy}
      onClick={() => {
        if (!pending) onPortal?.()
      }}
    >
      {label} <span class="sr-only">{t.t(`GroupBillingPanel.opensStripe`)}</span>
      <IconArrowUpRight class="size-4" aria-hidden="true" />
    </Button>
  )
  return (
    <SettingList>
      {billing.subscribed && !(billing.owned && endsWithinPeriod(billing)) && (
        <SettingRow
          label={t.t(`GroupBillingPanel.paymentMethod`)}
          value={t.t(`GroupBillingPanel.paymentMethodText`)}
          action={portal(t.t(`GroupBillingPanel.changeCard`), "billing-portal-card")}
          dataE2E="billing-row-card"
        />
      )}
      {other !== null && (
        <SettingRow
          stack
          label={t.t(`GroupBillingPanel.periodTitle`)}
          value={
            <>
              <span class="block" data-e2e="billing-period" data-period={billing.period}>
                {other === BillingPeriod.Monthly
                  ? t.t(`GroupBillingPanel.periodYearly`, { price: money(paid.amount) })
                  : founding && saving === 0
                  ? t.t(`FoundingPrice.periodMonthly`, { price: money(paid.yearlyAmount!) })
                  : t.t(`GroupBillingPanel.periodMonthly`, {
                    price: money(paid.yearlyAmount!),
                    saving: money(saving),
                  })}
              </span>
              <span class="block">{t.t(`GroupBillingPanel.periodHint`)}</span>
              {founding && (
                <span class="block text-foreground" id="billing-switch-warning">
                  {t.t(`FoundingPrice.switchWarning`)}
                </span>
              )}
            </>
          }
          action={portal(
            t.t(
              other === BillingPeriod.Yearly
                ? `GroupBillingPanel.switchYearly`
                : `GroupBillingPanel.switchMonthly`,
            ),
            "billing-portal-period",
            founding ? "billing-switch-warning" : undefined,
          )}
          dataE2E="billing-row-period"
        />
      )}
      <SettingRow
        label={t.t(`GroupBillingPanel.invoices`)}
        value={t.t(`GroupBillingPanel.invoicesText`)}
        action={portal(t.t(`GroupBillingPanel.viewInvoices`), "billing-portal-invoices")}
        dataE2E="billing-row-invoices"
      />
      {renews && (
        <SettingRow
          label={billing.owned
            ? t.t(`OwnedPlan.cancelTitle`)
            : t.t(`GroupBillingPanel.cancelTitle`, { plan: pro })}
          value={
            <>
              {billing.owned
                ? t.t(`OwnedPlan.cancelKeepsPlan`, { plan: pro })
                : trial && trialEnd
                ? t.t(`GroupBillingPanel.cancelFree`, { date: day(format, trialEnd) })
                : t.t(`GroupBillingPanel.cancelKeep`, { plan: pro })}
              {founding && (
                <span class="block text-foreground" id="billing-cancel-warning">
                  {t.t(`FoundingPrice.cancelWarning`)}
                </span>
              )}
            </>
          }
          action={portal(
            billing.owned ? t.t(`OwnedPlan.cancelButton`) : t.t(`GroupBillingPanel.cancelPlan`),
            "billing-portal-cancel",
            founding ? "billing-cancel-warning" : undefined,
          )}
          dataE2E="billing-row-cancel"
        />
      )}
    </SettingList>
  )
}
