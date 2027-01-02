/**
 * The billing tab's side of a plan sold for one payment: the offer, and what an owner of the plan
 * reads.
 *
 * @module
 */
import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconArrowUpRight } from "@spy4x/preact-icons"
import { isolate } from "@spy4x/preact-ui/bdi"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { useFormat } from "@spy4x/preact-ui/format"
import {
  BillingStatus,
  cancellationEndsAt,
  endsWithinPeriod,
  findPlan,
  type GroupBilling,
  isEnding,
  type Plan,
  planRank,
  PLANS,
} from "@domain/billing"
import { useAppText } from "../shell/+lib.ts"
import { planName } from "./billing-screen.tsx"
import { price } from "./money.ts"
import { productName } from "./purchase-list.tsx"

/** What the tab needs to sell a plan for one payment. */
export interface PlanOfferActions {
  /** The product whose Stripe page is opening. */
  buying?: string | null
  onBuy?: (productId: string) => void
  /** Back from a purchase's checkout, not yet in the history: a second one could be paid twice. */
  purchaseConfirming?: boolean
  /** The purchase being confirmed is of a plan: the plan card gives way to saying so. */
  planConfirming?: boolean
}

/** What stands where the plan card stood until a plan's purchase arrives; it takes focus. */
export function PlanConfirming(): JSX.Element {
  const t = useAppText()
  const line = useRef<HTMLParagraphElement>(null)
  useEffect(() => line.current?.focus(), [])
  return (
    <Card>
      <p
        ref={line}
        role="status"
        tabIndex={-1}
        class="rounded-xl px-4 py-4 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus sm:px-6"
        data-e2e="billing-purchase-confirming"
      >
        {t.t(`PlanOffer.confirming`)}
      </p>
    </Card>
  )
}

/**
 * A card for each plan the group can buy, which the API sends to a billing manager only: what it
 * gives, the price, the last day it holds (in UTC, as the server ends it), the price that follows,
 * the plan's refund, and what buying does to a subscription.
 */
export function PlanOffers(
  { billing, plans = PLANS, buying, onBuy }: PlanOfferActions & {
    billing: GroupBilling
    plans?: readonly Plan[]
  },
): JSX.Element {
  const t = useAppText()
  const format = useFormat()
  const money = (amount: number, currency: string) => price(amount, currency, format.locale)
  const pastDue = billing.status === BillingStatus.PastDue
  const ending = endsWithinPeriod(billing)
  const endDate = ending
    ? cancellationEndsAt(billing) ?? billing.currentPeriodEnd
    : billing.currentPeriodEnd
  const end = endDate && format.utc().date(endDate, `long`)
  const subscriptionText = !end
    ? t.t(`PlanOffer.subscribed`)
    : pastDue
    ? t.t(`PlanOffer.pastDue`, { date: end })
    : ending
    ? t.t(`PlanOffer.alreadyCancelled`, { date: end })
    : t.t(`PlanOffer.subscribedUntil`, { date: end })
  // One filled button per view: no subscription leaves it to Subscribe, a cancelled or past-due
  // one to the action that keeps the subscription.
  const primary = billing.subscribed && !isEnding(billing) && !pastDue
  return (
    <>
      {billing.products.filter((product) => product.grantsPlan).map((product) => {
        const name = productName(t, product.id, planName(t, product.grantsPlan!, plans))
        // The end is exclusive: the last day a person can buy is the one before it.
        const last = product.availableUntil &&
          format.utc().date(new Date(Date.parse(product.availableUntil) - 1), `long`)
        const plan = findPlan(product.grantsPlan!, plans)
        const cap = plan?.entitlements.limits.maxMembers ?? null
        const now = money(product.amount, product.currency)
        return (
          <Card key={product.id}>
            <div class="flex flex-col gap-3 px-4 py-4 sm:px-6" data-e2e="plan-offer">
              <h3 class="text-base font-medium text-foreground">
                {t.t(`PlanOffer.heading`, { name: isolate(name) })}
              </h3>
              <div class="text-sm text-muted">
                <p class="text-2xl font-semibold tabular-nums text-foreground">{now}</p>
                <p>
                  {cap === null
                    ? t.t(`PlanOffer.coversNoCap`)
                    : t.t(`PlanOffer.covers`, { count: cap })}
                </p>
                {last && (
                  <p data-e2e="plan-offer-until">
                    {product.then
                      ? t.t(`PlanOffer.until`, {
                        now,
                        date: last,
                        price: money(product.then.amount, product.then.currency),
                      })
                      : t.t(`PlanOffer.onSaleUntil`, { now, date: last })}
                  </p>
                )}
                {plan?.refundDays !== undefined && plan.refundDays > 0 && (
                  <p>{t.t(`GroupBillingPanel.refund`, { count: plan.refundDays })}</p>
                )}
                {billing.subscribed &&
                  planRank(billing.planId, plans) <= planRank(product.grantsPlan!, plans) && (
                  <p data-e2e="plan-offer-subscription">{subscriptionText}</p>
                )}
              </div>
              <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
                <Button
                  {...(primary ? {} : { variant: "outline" as const })}
                  class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                  busy={buying === product.id}
                  busyLabel={t.t(`GroupBillingPanel.opening`)}
                  data-e2e="plan-offer-buy"
                  onClick={() => onBuy?.(product.id)}
                >
                  {t.t(`PlanOffer.buy`, { product: isolate(name) })}{" "}
                  <span class="sr-only">{t.t(`GroupBillingPanel.opensStripe`)}</span>
                  <IconArrowUpRight class="size-4" aria-hidden="true" />
                </Button>
              </div>
              <p class="text-sm text-muted">{t.t(`GroupPurchases.total`)}</p>
            </div>
          </Card>
        )
      })}
    </>
  )
}

/** What the plan card says to a group that owns its plan, and of a subscription it replaced. */
export function OwnedPlanText({ billing }: { billing: GroupBilling }): JSX.Element {
  const t = useAppText()
  const format = useFormat()
  const end = cancellationEndsAt(billing) ?? billing.currentPeriodEnd
  return (
    <>
      <p data-e2e="billing-owned">{t.t(`OwnedPlan.text`)}</p>
      {billing.canManage && billing.subscribed && endsWithinPeriod(billing) && end && (
        <p data-e2e="billing-owned-subscription">
          {t.t(
            billing.status === BillingStatus.PastDue ? `OwnedPlan.pastDue` : `OwnedPlan.ending`,
            { date: format.utc().date(end, `long`) },
          )}
        </p>
      )}
    </>
  )
}
