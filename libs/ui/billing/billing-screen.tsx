import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconArrowUpRight } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Notice } from "@spy4x/preact-ui/notice"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { SegmentedControl } from "@spy4x/preact-ui/segmented-control"
import { SettingGroup } from "@spy4x/preact-ui/setting-row"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { useFormat } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Formatters } from "@spy4x/time/format"
import {
  type BillingNotice,
  BillingNoticeKind,
  BillingPeriod,
  BillingStatus,
  cancellationEndsAt,
  endsWithinPeriod,
  findPlan,
  FREE_PLAN_ID,
  freePlanAllowsNothing,
  type GroupBilling,
  isEnding,
  isGroupPlan,
  needsFirstPlan,
  periodsOf,
  type PersonTrial,
  type Plan,
  PLANS,
  priceOf,
  type SeatPrice,
  yearlySavingOf,
} from "@domain/billing"
import { type Message, messageText, useAppText } from "../shell/+lib.ts"
import { OwnedPlanText, PlanConfirming, type PlanOfferActions, PlanOffers } from "./plan-offer.tsx"
import { FoundingMemberPrice, PriceLine, SoldOutNotice, usePricePhrase } from "./founding-price.tsx"
import { PortalRows } from "./portal-rows.tsx"
import { day, price } from "./money.ts"
import { useSelling } from "./selling.ts"

const BAR = `animate-pulse rounded bg-track motion-reduce:animate-none`

/**
 * The paid plan the tab offers: `plan` when a test passes one, else the first paid group plan of
 * `plans`, never a plan a person pays for. Seed's catalog has one, Pro, billed per member.
 */
function offeredPlan(
  { plan, plans = PLANS }: Pick<GroupBillingPanelProps, "plan" | "plans">,
): Plan {
  return plan ?? plans.find((candidate) => candidate.id !== FREE_PLAN_ID && isGroupPlan(candidate))!
}

/**
 * A plan's name: the free plan's in the person's language, a paid plan's as `plans` (`PLANS` unless
 * a test passes its own) names it, since a product's plan name is a brand and is not translated.
 */
export function planName(
  t: Translator<string>,
  planId: string,
  plans: readonly Plan[] = PLANS,
): string {
  return planId === FREE_PLAN_ID
    ? t.t(`GroupBillingPanel.planFree`)
    : findPlan(planId, plans)?.name ?? planId
}

/**
 * What the owner reads about a failed payment: by when to change the card, or that the group has
 * dropped to the free plan until they do, which is no plan at all when `paidOnly`. The other notices
 * (a trial or a cancelled plan that ends soon) say what the tab's plan text already says, so only
 * this one is drawn.
 */
export function paymentFailedText(
  t: Translator<string>,
  format: Formatters,
  notice: BillingNotice,
  plan: string,
  paidOnly: boolean,
): string {
  return notice.daysLeft > 0
    ? t.t(`GroupBillingPanel.paymentFailed`, {
      count: notice.daysLeft,
      date: day(format, notice.at),
      plan,
    })
    : t.t(
      paidOnly ? `GroupBillingPanel.paymentFailedNoPlan` : `GroupBillingPanel.paymentFailedFree`,
      { plan },
    )
}

/** Which of the tab's states a group's billing is in; `data-state` names it for the tests. */
export enum BillingState {
  /** This deployment takes no payments. */
  OFF = "off",
  FREE = "free",
  TRIAL = "trial",
  PRO = "pro",
  /** Cancelled at the end of its period, or on a date. */
  ENDING = "ending",
  PAST_DUE = "past-due",
  /** An operator gave the group its plan: nothing to buy while the gift lasts. */
  GIFT = "gift",
  /** The group bought its plan with one payment: nothing to subscribe to. */
  OWNED = "owned",
}

/**
 * The state {@link GroupBillingPanel} draws for `billing`. An owned plan wins over a gift, and a
 * gift over any subscription, so no
 * checkout or renewal is offered for a plan the group already has.
 */
export function billingState(billing: GroupBilling): BillingState {
  if (!billing.enabled) return BillingState.OFF
  if (billing.owned) return BillingState.OWNED
  if (billing.gift) return BillingState.GIFT
  return subscriptionState(billing)
}

/** The state the subscription alone puts the tab in, gift or not: it decides the portal rows. */
function subscriptionState(billing: GroupBilling): BillingState {
  if (!billing.enabled) return BillingState.OFF
  if (billing.status === BillingStatus.PastDue) return BillingState.PAST_DUE
  if (!billing.subscribed || billing.planId === FREE_PLAN_ID) return BillingState.FREE
  if (isEnding(billing)) return BillingState.ENDING
  if (billing.status === BillingStatus.Trialing) return BillingState.TRIAL
  return BillingState.PRO
}

export interface GroupBillingPanelProps extends PlanOfferActions {
  /** The group's id: the person's trial counts as unused for the group that holds it. */
  groupId: string
  /** The group's name, for the sentences that say what it pays. */
  groupName: string
  /** The group's billing, or `null` while it is read. */
  billing: GroupBilling | null
  /** The group's members now, the owner included, or `null` while they are read. */
  memberCount: number | null
  /** The owner's name, for the line a member who is not the owner reads; `null` while unknown. */
  ownerName: string | null
  /** The person's own trial, or `null` while it is read: it decides the checkout button's words. */
  trial: PersonTrial | null
  /**
   * The owner came back from the checkout and the payment provider has not confirmed it yet: the
   * tab says the page updates by itself.
   */
  confirming?: boolean
  /**
   * Why the billing could not be read, or the checkout or the portal could not be opened: one of
   * {@link BILLING_MESSAGES}, or the API's own message.
   */
  error?: Message | null
  /** New on every refusal, so focus moves to the message even when its text repeats. */
  errorId?: number
  /** The checkout or the portal is being opened: every button that opens one is busy. */
  pending?: boolean
  /** Now, for the days a trial has left. Tests pass a fixed one. */
  now?: Date
  /**
   * The paid plan the tab offers: the catalog's first paid group plan, Pro, unless a test passes a
   * plan Seed does not sell, such as one with a yearly price.
   */
  plan?: Plan
  /**
   * The plan catalog that decides whether the free plan allows nothing, which turns a new owner's
   * free state into the start state and names no free plan to anyone, and which plan the tab offers
   * when `plan` is left out: `PLANS` unless a test passes its own.
   */
  plans?: readonly Plan[]
  /** The billing period a free group's owner has chosen for checkout; monthly when unset. */
  period?: BillingPeriod
  /** The owner picked another period: the view keeps it, in the address too. */
  onPeriod?: (period: BillingPeriod) => void
  /**
   * Opens the provider's checkout for the paid plan, billed for the chosen period. `founding` says
   * the founding price was on screen, so a checkout without a place is refused.
   */
  onCheckout?: (planId: string, period: BillingPeriod, founding: boolean) => void
  /** `billing` is only a copy saved on the device: a founding price in it may be gone. */
  stale?: boolean
  /** The last checkout was refused for want of a founding place; a new value on each refusal. */
  soldOut?: number
  /** Opens the provider's portal: the card, the invoices, cancelling and renewing. */
  onPortal?: () => void
}

/** The messages the billing store sets when the API gave none, by their key in the `app` catalog. */
export const BILLING_MESSAGES = {
  offline: `GroupBillingPanel.offline`,
  unreadable: `GroupBillingPanel.unreadable`,
  unsafePage: `GroupBillingPanel.unsafePage`,
  checkoutUnreachable: `GroupBillingPanel.checkoutUnreachable`,
  portalUnreachable: `GroupBillingPanel.portalUnreachable`,
} as const

/**
 * A group's Billing tab: what the group pays, when, and for the owner the one way to
 * change it. A free group's owner starts the trial or upgrades (the provider's checkout); a paying
 * group's owner changes the card, reads the invoices and cancels or renews (the provider's portal).
 * Anyone else reads the plan and who can change it, with no button at all. Every figure is the
 * server's: the plan's price times the members.
 */
export function GroupBillingPanel(props: GroupBillingPanelProps): JSX.Element {
  const { billing, groupName, errorId } = props
  const t = useAppText()
  const error = messageText(t, props.error)
  const message = useRef<HTMLDivElement>(null)
  // A refused checkout or portal has no field to fix, so focus lands on the message.
  useEffect(() => {
    if (error && billing) message.current?.focus()
  }, [error, errorId])
  /** A new owner under a free plan that allows nothing: the likeliest to have meant to join. */
  const start = billing !== null && billingState(billing) === BillingState.FREE &&
    needsFirstPlan(billing, props.plans)
  return (
    <SettingGroup
      title={t.t(`GroupBillingPanel.title`)}
      description={
        <Rich
          parts={t.parts(`GroupBillingPanel.description`, { group: groupName })}
          tags={{ group: (text) => <bdi translate={false}>{text}</bdi> }}
        />
      }
      dataE2E="group-section-billing"
    >
      {billing === null
        ? (error
          ? <ErrorState message={error} />
          : (
            <div role="status" aria-label={t.t(`GroupBillingPanel.loading`)}>
              <LoadingSkeleton rows={2} />
            </div>
          ))
        : (
          <div
            class="flex flex-col gap-4"
            data-e2e="billing-plan"
            data-plan={billing.planId}
            data-state={billingState(billing)}
          >
            {props.planConfirming
              ? <PlanConfirming />
              : <PlanSummary {...props} error={error} billing={billing} />}
            {!props.confirming && !props.purchaseConfirming && !props.planConfirming && (
              <PlanOffers {...props} billing={billing} />
            )}
            {/* The likeliest wrong turn in a household: signing up instead of opening the link. */}
            {start && !props.planConfirming && (
              <p class="text-sm text-muted" data-e2e="billing-join-instead">
                {t.t(`GroupBillingPanel.joinInstead`)}
              </p>
            )}
            {billing.canManage && (
              <PortalRows
                billing={billing}
                paid={offeredPlan(props)}
                // A gift leaves the subscription as it is: its owner may still cancel what they pay.
                trial={subscriptionState(billing) === BillingState.TRIAL}
                renews={[BillingState.TRIAL, BillingState.PRO].includes(
                  subscriptionState(billing),
                ) ||
                  (subscriptionState(billing) === BillingState.ENDING &&
                    !endsWithinPeriod(billing))}
                pending={props.pending}
                onPortal={props.onPortal}
              />
            )}
            <div ref={message} tabIndex={-1} data-e2e="billing-error">
              <ErrorState message={billing ? error : null} />
            </div>
          </div>
        )}
    </SettingGroup>
  )
}

/** The card that says which plan the group is on, what it costs, and the one primary action. */
function PlanSummary(props: GroupBillingPanelProps & { billing: GroupBilling }): JSX.Element {
  const { billing, groupId, groupName, memberCount, ownerName, trial, confirming = false } = props
  const { pending = false, now = new Date(), onCheckout, onPortal, onPeriod } = props
  const { purchaseConfirming = false } = props
  const paid = offeredPlan(props)
  const sellsYearly = periodsOf(paid).includes(BillingPeriod.Yearly)
  const chosen = sellsYearly && props.period === BillingPeriod.Yearly
    ? BillingPeriod.Yearly
    : BillingPeriod.Monthly
  const yearly = chosen === BillingPeriod.Yearly
  const state = billingState(billing)
  const owner = billing.canManage
  /** A new owner under a free plan that allows nothing: the card asks them to start the plan. */
  const start = state === BillingState.FREE && needsFirstPlan(billing, props.plans)
  /** The free plan allows nothing, so the card calls it no plan and speaks of no upgrade from it. */
  const paidOnly = state !== BillingState.OFF && freePlanAllowsNothing(props.plans)
  const t = useAppText()
  const format = useFormat()
  const pro = paid.name
  const name = billing.planId === paid.id ? pro : planName(t, billing.planId, props.plans)
  const money = (amount: number) => price(amount, paid.currency, format.locale)
  const selling = useSelling()
  const phrase = usePricePhrase(paid)
  /** The plan has a founding rate this buyer could be offered. */
  const sellsFounding = selling && owner && state === BillingState.FREE &&
    paid.founding !== undefined
  /** Only a saved copy says what is on sale, so no price is shown or bought until the server does. */
  const holding = sellsFounding && props.stale === true
  const founding = sellsFounding && !holding ? billing.foundingOffer : null
  /** The group subscribes on the founding rate. */
  const kept = billing.founding && billing.planId === paid.id &&
    paid.founding !== undefined && (
    <FoundingMemberPrice plan={paid} period={billing.period ?? BillingPeriod.Monthly} />
  )
  const seats = billing.seatPrice
  /** The subscription bills yearly: its sentences say "a year". */
  const billedYearly = billing.period === BillingPeriod.Yearly
  /** A flat plan bills its own price whatever the member count, so it has no seat price. */
  const flatAmount = !paid.perSeat && billing.planId === paid.id
    ? priceOf(paid, billedYearly ? BillingPeriod.Yearly : BillingPeriod.Monthly, billing.founding)
    : null
  const total = seats
    ? price(seats.amount * seats.seats, seats.currency, format.locale)
    : flatAmount !== null && money(flatAmount)
  /** When the plan renews, or ends when it is cancelled. */
  const cancelEnd = cancellationEndsAt(billing)
  const nextDate = billing.status === BillingStatus.Trialing && !billing.cancelAtPeriodEnd &&
      billing.trialEnd !== null
    ? (cancelEnd !== null && cancelEnd.getTime() < billing.trialEnd.getTime()
      ? cancelEnd
      : billing.trialEnd)
    : cancelEnd ?? billing.currentPeriodEnd
  const periodEnd = nextDate && day(format, nextDate)
  /** The group's name inside a sentence: the person's data, isolated and never translated. */
  const group = (key: string, values: Record<string, string | number>) => (
    <Rich
      parts={t.parts(key, { ...values, group: groupName })}
      tags={{ group: (text) => <bdi translate={false}>{text}</bdi> }}
    />
  )
  const opensStripe = <span class="sr-only">{t.t(`GroupBillingPanel.opensStripe`)}</span>

  // The renewal date and a failed payment are the owner's business, as the payment notice is.
  const status = !owner
    ? null
    : state === BillingState.TRIAL
    ? t.t(`GroupBillingPanel.statusTrial`)
    : state === BillingState.PRO && periodEnd
    ? t.t(`GroupBillingPanel.statusRenews`, { date: periodEnd })
    : state === BillingState.ENDING && periodEnd
    ? t.t(`GroupBillingPanel.statusEnds`, { date: periodEnd })
    : state === BillingState.PAST_DUE
    ? t.t(`GroupBillingPanel.statusPaymentFailed`)
    : null

  let body: ComponentChildren = null
  let action: ComponentChildren = null
  let fine: ComponentChildren = null
  if (state === BillingState.OFF) {
    body = <p data-e2e="billing-off">{t.t(`GroupBillingPanel.off`)}</p>
  } else if (state === BillingState.OWNED) {
    body = <OwnedPlanText billing={billing} />
  } else if (state === BillingState.GIFT) {
    const endsAt = billing.gift?.endsAt
    body = (
      <p data-e2e="billing-gift">
        {endsAt
          ? t.t(`GroupBillingPanel.gift`, { date: format.dateTime(endsAt, `long`) })
          : t.t(`GroupBillingPanel.giftNoEnd`)}
      </p>
    )
  } else if (!owner) {
    body = (
      <p data-e2e="billing-owner-only">
        {ownerName === null ? t.t(`GroupBillingPanel.ownerOnlyUnknown`) : (
          <Rich
            parts={t.parts(`GroupBillingPanel.ownerOnly`, { name: ownerName })}
            tags={{ name: (text) => <bdi translate={false}>{text}</bdi> }}
          />
        )}
      </p>
    )
  } else if (state === BillingState.FREE) {
    // A group that ever paid, or an owner whose one trial went to another group, gets no trial. The
    // group that holds the trial gets it again: its checkout claims the same trial.
    const trialUsed = (trial?.used ?? false) && trial?.groupId !== groupId
    const withTrial = paid.trialDays > 0 && !trialUsed && !billing.hasCustomer
    const price = priceOf(paid, chosen, !!founding) ?? paid.amount
    const quantity = paid.perSeat ? memberCount : 1
    const saving = yearlySavingOf(paid, !!founding) * (quantity ?? 1)
    const yearlyAmount = priceOf(paid, BillingPeriod.Yearly, !!founding)
    const savingText = yearly && saving > 0 && (
      <>
        {" "}
        <span data-e2e="billing-saving">
          {t.t(
            quantity === null ? `GroupBillingPanel.savingMember` : `GroupBillingPanel.saving`,
            { amount: money(saving) },
          )}
        </span>
      </>
    )
    // Monthly chosen: one quiet line says what the year would cost, so the cheaper option is seen.
    // A saving means the plan sells yearly; the null check only narrows the type.
    const offer = !yearly && saving > 0 && yearlyAmount !== null && (
      <span class="block text-muted" data-e2e="billing-yearly-offer">
        {t.t(
          quantity === null
            ? `GroupBillingPanel.yearlyOfferMember`
            : `GroupBillingPanel.yearlyOffer`,
          {
            price: money(yearlyAmount * (quantity ?? 1)),
            amount: money(saving),
          },
        )}
      </span>
    )
    // A flat plan costs the same however many join, so its sentences never say "per member".
    const cap = paid.entitlements.limits.maxMembers
    const whole = cap === null
      ? t.t(`GroupBillingPanel.wholeGroupNoCap`)
      : t.t(`GroupBillingPanel.wholeGroup`, { count: cap })
    const forGroup = memberCount !== null && group(
      yearly ? `GroupBillingPanel.priceForGroupYear` : `GroupBillingPanel.priceForGroup`,
      { count: memberCount, total: money(price * memberCount) },
    )
    const unit = paid.perSeat
      ? (yearly ? `GroupBillingPanel.unitMemberYear` : `GroupBillingPanel.unitMemberMonth`)
      : (yearly ? `GroupBillingPanel.unitYear` : `GroupBillingPanel.unitMonth`)
    const prices = holding
      ? (
        // As tall as the price block, so the button does not move when the answer lands.
        <div
          role="status"
          aria-label={t.t(`GroupBillingPanel.loading`)}
          data-e2e="billing-price-loading"
          class="flex flex-col gap-1"
        >
          <div class={`h-9 w-32 ${BAR}`} />
          {["w-64", "w-48", "w-72", "w-56", "w-64 sm:hidden", "w-48 sm:hidden"].map((width) => (
            <div key={width} class={`h-4 max-w-full ${width} ${BAR}`} />
          ))}
        </div>
      )
      : start || founding
      ? (
        // The start state's first question is "how much": the price is the largest thing on it.
        <div aria-live={sellsYearly ? "polite" : undefined} data-e2e="billing-price">
          <PriceLine
            amount={money(price)}
            unit={t.t(unit)}
            regular={founding ? money(priceOf(paid, chosen)!) : undefined}
          />
          <p>
            {paid.perSeat ? forGroup : whole}
            {savingText}
            {offer}
          </p>
          {founding && (
            <p data-e2e="billing-founding">
              {t.t(`FoundingPrice.offer`, {
                count: founding.remaining,
                places: founding.places,
              })} {t.t(`FoundingPrice.offerKept`)}
            </p>
          )}
        </div>
      )
      : (
        <p aria-live={sellsYearly ? "polite" : undefined} data-e2e="billing-price">
          {paid.perSeat
            ? (
              <>
                {t.t(yearly ? `GroupBillingPanel.priceYear` : `GroupBillingPanel.price`, {
                  plan: pro,
                  price: money(price),
                })}
                {forGroup && <>{" "}{forGroup}</>}
              </>
            )
            : t.t(yearly ? `GroupBillingPanel.priceFlatYear` : `GroupBillingPanel.priceFlat`, {
              plan: pro,
              price: money(price),
            })}
          {savingText}
          {offer}
        </p>
      )
    // The card's heading names the plan the group is on, so the offer names the plan it sells. It
    // shows while the offer is read too, so nothing moves when it lands.
    const offered = (holding || founding) && !start && (
      <h4 class="text-sm font-medium text-foreground" data-e2e="billing-offer-plan">
        <Rich
          parts={t.parts(`GroupBillingPanel.planHeading`, { plan: pro })}
          tags={{ plan: (text) => <>{text}</> }}
        />
      </h4>
    )
    body = (
      <div class="flex flex-col gap-3">
        {offered}
        {sellsYearly && (
          <SegmentedControl
            class="w-full sm:w-auto [&>button]:flex-1 sm:[&>button]:flex-none"
            ariaLabel={t.t(`GroupBillingPanel.periodTitle`)}
            value={yearly ? `year` : `month`}
            onChange={(value) =>
              onPeriod?.(value === `year` ? BillingPeriod.Yearly : BillingPeriod.Monthly)}
            options={[
              { value: `month`, label: t.t(`GroupBillingPanel.monthly`) },
              { value: `year`, label: t.t(`GroupBillingPanel.yearly`) },
            ]}
          />
        )}
        {prices}
      </div>
    )
    // Back from the checkout, the payment is on its way: a second checkout could be paid twice.
    action = !billing.subscribed && !confirming && !purchaseConfirming && (
      <Button
        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
        busy={pending}
        busyLabel={t.t(`GroupBillingPanel.opening`)}
        data-e2e="billing-checkout"
        disabled={holding}
        onClick={() => {
          if (!pending) onCheckout?.(paid.id, chosen, !!founding)
        }}
      >
        {withTrial
          ? t.t(`GroupBillingPanel.startTrial`, { count: paid.trialDays })
          : props.soldOut !== undefined && sellsFounding && !holding && !founding
          ? t.t(`FoundingPrice.continueAt`, { amount: phrase(chosen) })
          : paidOnly
          ? t.t(
            yearly
              ? `GroupBillingPanel.continueToPaymentYear`
              : `GroupBillingPanel.continueToPayment`,
          )
          : t.t(yearly ? `GroupBillingPanel.upgradeYear` : `GroupBillingPanel.upgrade`, {
            plan: pro,
          })} {opensStripe}
        <IconArrowUpRight class="size-4" aria-hidden="true" />
      </Button>
    )
    // What a yearly or a founding checkout takes and renews at, the amount named twice; a per-member
    // plan whose members are not read yet has no total to name.
    const renewal = (yearly || founding) && !holding && quantity !== null ? price * quantity : null
    fine = !billing.subscribed && !confirming && (
      <>
        {renewal !== null && (
          <span class="block" data-e2e="billing-renewal">
            {withTrial
              ? t.t(
                yearly ? `GroupBillingPanel.renewsYearTrial` : `GroupBillingPanel.renewsMonthTrial`,
                { count: paid.trialDays, amount: money(renewal) },
              )
              : t.t(yearly ? `GroupBillingPanel.renewsYear` : `GroupBillingPanel.renewsMonth`, {
                amount: money(renewal),
              })}
          </span>
        )}
        {trialUsed && (
          <span class="block" data-e2e="billing-trial-used">
            {trial?.groupName
              ? (
                <Rich
                  parts={t.parts(`GroupBillingPanel.trialUsedOn`, { name: trial.groupName })}
                  tags={{
                    name: (text) => <bdi class="wrap-anywhere" translate={false}>{text}</bdi>,
                  }}
                />
              )
              : t.t(`GroupBillingPanel.trialUsed`)}
          </span>
        )}
        {t.t(
          paid.perSeat
            ? (yearly ? `GroupBillingPanel.finePrintYear` : `GroupBillingPanel.finePrint`)
            : (yearly ? `GroupBillingPanel.finePrintFlatYear` : `GroupBillingPanel.finePrintFlat`),
          { plan: pro },
        )}
        {paid.refundDays !== undefined && paid.refundDays > 0 && (
          <>
            {" "}
            <span data-e2e="billing-refund">
              {t.t(`GroupBillingPanel.refund`, { count: paid.refundDays })}
            </span>
          </>
        )}
      </>
    )
  } else if (state === BillingState.TRIAL) {
    const end = billing.trialEnd ?? billing.currentPeriodEnd
    const left = end
      ? Math.max(0, Math.ceil((end.getTime() - now.getTime()) / ONE_DAY_IN_MILLISECONDS))
      : null
    body = (
      <p data-e2e="billing-trial">
        {end && left !== null &&
          `${t.t(`GroupBillingPanel.trialEnds`, { count: left, date: day(format, end) })} `}
        {total
          ? group(
            billedYearly ? `GroupBillingPanel.trialThenYear` : `GroupBillingPanel.trialThen`,
            {
              total,
            },
          )
          : null}
      </p>
    )
    if (kept) body = <>{body}{kept}</>
  } else if (state === BillingState.PRO) {
    body = seats
      ? (
        <p data-e2e="billing-seats">
          {t.t(billedYearly ? `GroupBillingPanel.seatsYear` : `GroupBillingPanel.seats`, {
            total: total || ``,
            count: seats.seats,
            price: money(seats.amount),
          })}
        </p>
      )
      : total && (
        <p data-e2e="billing-seats">
          {t.t(billedYearly ? `GroupBillingPanel.priceFlatYear` : `GroupBillingPanel.priceFlat`, {
            plan: name,
            price: total,
          })}
        </p>
      )
    if (kept) body = <div data-e2e="billing-seats">{paid.perSeat && body}{kept}</div>
  } else if (state === BillingState.ENDING) {
    body = (
      <p data-e2e="billing-ending">
        {periodEnd
          ? t.t(paidOnly ? `GroupBillingPanel.endingNoPlan` : `GroupBillingPanel.ending`, {
            plan: name,
            date: periodEnd,
          })
          : t.t(
            paidOnly ? `GroupBillingPanel.endingNoDateNoPlan` : `GroupBillingPanel.endingNoDate`,
            { plan: name },
          )}
      </p>
    )
    if (kept && periodEnd) {
      body = (
        <>
          {body}
          <p data-e2e="billing-founding-renew">
            {t.t(`FoundingPrice.renew`, {
              date: periodEnd,
              amount: phrase(billing.period ?? BillingPeriod.Monthly, true),
            })}
          </p>
        </>
      )
    }
    action = (
      <Button
        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
        busy={pending}
        busyLabel={t.t(`GroupBillingPanel.opening`)}
        data-e2e="billing-renew"
        onClick={() => {
          if (!pending) onPortal?.()
        }}
      >
        {t.t(`GroupBillingPanel.renew`, { plan: name })} {opensStripe}
        <IconArrowUpRight class="size-4" aria-hidden="true" />
      </Button>
    )
  } else if (
    state === BillingState.PAST_DUE && billing.notice?.kind === BillingNoticeKind.PaymentFailed
  ) {
    body = (
      <Notice tone="warning" data-e2e="billing-notice" data-kind={billing.notice.kind}>
        {paymentFailedText(t, format, billing.notice, pro, paidOnly)}
      </Notice>
    )
  }

  const card = (
    <Card>
      <div class="flex flex-col gap-3 px-4 py-4 sm:px-6" data-start={start || undefined}>
        <h3 class="text-base font-medium text-foreground">
          <Rich
            parts={start
              ? t.parts(`GroupBillingPanel.startHeading`, { plan: pro })
              : paidOnly && billing.planId === FREE_PLAN_ID
              ? t.parts(`GroupBillingPanel.noPlan`)
              : t.parts(`GroupBillingPanel.planHeading`, { plan: name })}
            tags={{ plan: (text) => <span data-e2e="billing-plan-name">{text}</span> }}
          />{" "}
          {status && (
            <span class="font-normal text-muted" data-e2e="billing-status">· {status}</span>
          )}
        </h3>
        {props.soldOut !== undefined && sellsFounding && (
          <SoldOutNotice id={props.soldOut} plan={paid} period={chosen} offered={!!founding} />
        )}
        {body && <div class="text-sm text-muted">{body}</div>}
        {confirming && state === BillingState.FREE && (
          <p role="status" class="text-sm text-muted" data-e2e="billing-confirming">
            {t.t(`GroupBillingPanel.confirming`)}
          </p>
        )}
        {action && <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">{action}</div>}
        {fine && <p class="text-sm text-muted" data-e2e="billing-fine-print">{fine}</p>}
      </div>
    </Card>
  )
  return card
}

export interface SeatPriceConfirmProps {
  /** The group's per-member price and its seats now, from `GroupBilling.seatPrice`. */
  seatPrice: SeatPrice
  /** The box is ticked. */
  checked: boolean
  onChange?: (checked: boolean) => void
  /** Why the create was refused for want of the confirmation, or `null`. */
  error?: Message | null
}

/**
 * The price confirmation of a new invitation to a group billed per member: what one more member
 * adds to the bill, and a box the creator ticks to accept it. It belongs inside the invitation form,
 * so the box posts `acceptSeatPrice=true` with it; the server refuses a create without it. Focus
 * moves to the box when the create was refused for it.
 */
export function SeatPriceConfirm(
  { seatPrice, checked, onChange, error: rawError = null }: SeatPriceConfirmProps,
): JSX.Element {
  const box = useRef<HTMLInputElement>(null)
  const t = useAppText()
  const error = messageText(t, rawError)
  useEffect(() => {
    if (error) box.current?.focus()
  }, [error])
  const { seats, amount, currency, period } = seatPrice
  const format = useFormat()
  const money = (value: number) => price(value, currency, format.locale)
  return (
    <div data-e2e="seat-price">
      <Field
        id="invitation-seat-price"
        error={error}
        hint={t.t(
          period === BillingPeriod.Yearly ? `SeatPriceConfirm.hintYear` : `SeatPriceConfirm.hint`,
          {
            price: money(amount),
            next: money(amount * (seats + 1)),
            now: money(amount * seats),
          },
        )}
      >
        <Checkbox
          ref={box}
          name="acceptSeatPrice"
          value="true"
          data-e2e="seat-price-accept"
          checked={checked}
          onChange={(e) => onChange?.(e.currentTarget.checked)}
        >
          {t.t(`SeatPriceConfirm.accept`)}
        </Checkbox>
      </Field>
    </div>
  )
}

/**
 * In place of `SeatPriceConfirm` where the screens may not sell (the native apps): a neutral notice,
 * with no price and no link, that a group billed per member takes no invitation here. Focus moves to
 * it when the server refused a create for the price, so the refusal lands on no field.
 */
export function SeatPriceNotInApp({ refused = false }: { refused?: boolean }): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (refused) box.current?.focus()
  }, [refused])
  const t = useAppText()
  return (
    <div ref={box} tabIndex={-1} data-e2e="invitation-seat-not-in-app">
      <Notice tone="info">{t.t(`SeatPriceConfirm.notInApp`)}</Notice>
    </div>
  )
}
