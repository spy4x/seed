/** What the Billing tab draws for a plan's limited founding rate (docs/billing.md). */
import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { useFormat } from "@spy4x/preact-ui/format"
import { Notice } from "@spy4x/preact-ui/notice"
import { StruckPrice } from "@spy4x/preact-ui/billing"
import { BillingPeriod, type Plan, priceOf } from "@domain/billing"
import { useAppText } from "../shell/i18n.ts"
import { price } from "./money.ts"

/** "$3 a month": the plan's price for one period, as a sentence names it. */
export function usePricePhrase(plan: Plan): (period: BillingPeriod, founding?: boolean) => string {
  const t = useAppText()
  const format = useFormat()
  return (period, founding = false) => {
    const yearly = period === BillingPeriod.Yearly
    const key = plan.perSeat
      ? (yearly ? `FoundingPrice.memberYear` : `FoundingPrice.memberMonth`)
      : (yearly ? `FoundingPrice.year` : `FoundingPrice.month`)
    return t.t(key, {
      price: price(priceOf(plan, period, founding)!, plan.currency, format.locale),
    })
  }
}

/**
 * The large price with its unit, and the regular price struck through beside it when this one is
 * the founding price.
 */
export function PriceLine(
  { amount, unit, regular }: { amount: string; unit: ComponentChildren; regular?: string },
): JSX.Element {
  const t = useAppText()
  return (
    <p class="flex flex-wrap items-baseline gap-x-2">
      <span class="text-2xl font-semibold tabular-nums text-foreground" data-e2e="billing-amount">
        <bdi>{amount}</bdi>
      </span>{" "}
      <span>{unit}</span>
      {regular && (
        <>
          {" "}
          <StruckPrice amount={regular} label={t.t(`FoundingPrice.regular`)} showLabel />
        </>
      )}
    </p>
  )
}

/** A founding subscriber's own price, the regular one struck, and how long it is theirs. */
export function FoundingMemberPrice(
  { plan, period }: { plan: Plan; period: BillingPeriod },
): JSX.Element {
  const t = useAppText()
  const format = useFormat()
  const yearly = period === BillingPeriod.Yearly
  const money = (founding: boolean) =>
    price(priceOf(plan, period, founding)!, plan.currency, format.locale)
  const unit = plan.perSeat
    ? (yearly ? `GroupBillingPanel.unitMemberYear` : `GroupBillingPanel.unitMemberMonth`)
    : (yearly ? `GroupBillingPanel.unitYear` : `GroupBillingPanel.unitMonth`)
  return (
    <div data-e2e="billing-founding-member">
      <PriceLine amount={money(true)} unit={t.t(unit)} regular={money(false)} />
      <p>{t.t(yearly ? `FoundingPrice.keptYear` : `FoundingPrice.keptMonth`)}</p>
    </div>
  )
}

/**
 * The checkout was refused because the founding place was gone. Takes focus on every new refusal
 * (`id`). `offered` is the fresh read showing places again, so the place can be tried once more.
 */
export function SoldOutNotice(
  { id, plan, period, offered }: {
    id: number
    plan: Plan
    period: BillingPeriod
    offered: boolean
  },
): JSX.Element {
  const t = useAppText()
  const phrase = usePricePhrase(plan)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => box.current?.focus(), [id])
  return (
    <div
      ref={box}
      tabIndex={-1}
      class="rounded-lg focus:outline-hidden focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-focus"
      data-e2e="billing-sold-out"
    >
      <Notice
        tone="warning"
        live={false}
        title={offered ? undefined : t.t(`FoundingPrice.soldOutTitle`)}
      >
        {offered
          ? t.t(`FoundingPrice.holdFailed`)
          : t.t(`FoundingPrice.soldOutText`, { plan: plan.name, amount: phrase(period) })}
      </Notice>
    </div>
  )
}
