import { useEffect, useRef, useState } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import {
  BillingPeriod,
  BillingStatus,
  findPlan,
  FREE_PLAN_ID,
  type GroupBilling,
  type Plan,
  PLANS,
  purchaseLanded,
} from "@domain/billing"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { Formatters } from "@spy4x/time/format"
import { GroupBillingPanel, planName } from "@ui/billing/billing-screen.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { GROUP_PATHS, IMPORT_PATHS } from "@ui/shell/progressive.tsx"
import { importKindView, withLinkedOptions } from "@ui/imports/import-kinds.ts"
import { Button } from "@spy4x/preact-ui/button"
import { selectionStore } from "../state/selection.ts"
import { useImportKindApp } from "./import-kind-app.ts"
import { GroupPurchases } from "@ui/billing/group-purchases.tsx"
import { track } from "../analytics.ts"
import { billingStore } from "../state/billing.ts"
import { groupsStore } from "../state/groups.ts"
import { toasts } from "../state/toasts.ts"
import { preferencesState } from "../state/preferences.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import { Stack } from "@spy4x/preact-ui/layout"
import { copyToClipboard } from "@spy4x/platform/browser/clipboard"
import { ReferralLink } from "@ui/billing/referral-link.tsx"
import { referralLink } from "../state/referral.ts"
import { WaitingImport } from "./waiting-import.tsx"

/** The query the checkout's success address carries, so the tab knows the owner just paid. */
export const CHECKOUT_DONE = "checkout=done"

/** The period the address chose: yearly with `?period=year`, else monthly. */
export function periodFromSearch(search: string): BillingPeriod {
  return new URLSearchParams(search).get("period") === "year"
    ? BillingPeriod.Yearly
    : BillingPeriod.Monthly
}

/**
 * The tab's address for `period`. Keep the originating picker or the wait for a one-time purchase.
 */
export function billingAddress(groupId: string, period: BillingPeriod, search = ""): string {
  const current = new URLSearchParams(search)
  const query = new URLSearchParams()
  const picker = current.get(`picker`)
  if (picker) query.set(`picker`, picker)
  if (current.get("purchase") === "done") {
    query.set("purchase", "done")
    for (const key of ["for", "plan", "after"]) {
      const value = current.get(key)
      if (value !== null) query.set(key, value)
    }
  }
  if (period === BillingPeriod.Yearly) query.set("period", "year")
  const path = GROUP_PATHS.billing(groupId)
  return query.size > 0 ? `${path}?${query}` : path
}

/**
 * What the toast says once the provider confirmed the owner's checkout: a started trial is no
 * payment, so it names the trial and its end; a paid start names the plan. In `t`'s words, the
 * group's name isolated from the sentence's direction. The trial's length is read from `plans`,
 * `PLANS` unless a test passes its own.
 */
export function checkoutDoneToast(
  t: Translator<string>,
  format: Formatters,
  billing: GroupBilling,
  groupName: string,
  plans: readonly Plan[] = PLANS,
): { title: string; body: string } {
  const plan = planName(t, billing.planId, plans)
  const group = isolate(groupName)
  const trialEnd = billing.status === BillingStatus.Trialing
    ? billing.trialEnd ?? billing.currentPeriodEnd
    : null
  return trialEnd
    ? {
      title: t.t(`GroupBillingView.trialStarted`, {
        count: findPlan(billing.planId, plans)?.trialDays ?? 14,
        plan,
      }),
      body: t.t(`GroupBillingView.trialUntil`, {
        group,
        plan,
        date: format.utc().date(trialEnd, `long`),
      }),
    }
    : {
      title: t.t(`GroupBillingView.paid`, { plan }),
      body: t.t(`GroupBillingView.paidText`, { group }),
    }
}

/**
 * Reads the group's billing when the tab opens and again whenever the group's change sequence
 * moves: a plan change is recorded on the group, so the provider's webhook reaches this tab as an
 * ordinary group hint.
 */
function useGroupBilling(groupId: string) {
  const group = groupsStore.groups.value.find((candidate) => candidate.id === groupId) ?? null
  const sequence = group?.changeSequence
  useEffect(() => {
    void billingStore.load(groupId)
  }, [groupId, sequence])
  useEffect(() => () => billingStore.dismissSoldOut(), [groupId])
  const current = billingStore.current.value
  const failure = billingStore.error.value
  const lost = billingStore.soldOut.value
  return {
    billing: current?.groupId === groupId ? current.billing : null,
    stale: current?.groupId === groupId && current.stale === true,
    soldOut: lost?.groupId === groupId ? lost.id : undefined,
    error: failure?.groupId === groupId ? failure.message : null,
    errorId: failure?.groupId === groupId ? failure.id : undefined,
  }
}

/**
 * Whether a checkout has landed: the group is on a paid plan through a live subscription its
 * current owner pays. A paid plan alone is not enough, since a group can start on one its owner
 * does not pay, such as the previous owner's subscription after a transfer of ownership.
 */
export function checkoutLanded(billing: GroupBilling | null): boolean {
  return billing !== null && billing.subscribed && billing.planId !== FREE_PLAN_ID
}

const PICKER = `billing-picker`

/** Take the tab's picker once, including on cancellation. A plain visit discards it. */
function takePicker(groupId: string, query: URLSearchParams) {
  try {
    const saved = new URLSearchParams(sessionStorage.getItem(PICKER) ?? ``)
    sessionStorage.removeItem(PICKER)
    const flow = saved.get(`flow`)
    if (
      saved.get(`group`) === groupId && (flow === `checkout` || flow === `purchase`) &&
      query.get(flow) === `done`
    ) {
      return {
        flow,
        plan: saved.get(`plan`),
        search: new URLSearchParams(saved.get(`picker`) ?? ``),
      }
    }
  } catch {
    // Storage is optional. The owner can still open the picker from the menu.
  }
  return null
}

/**
 * The group page's Billing tab, wired to the billing store. Back from the provider's
 * checkout (`?checkout=done`), the address loses its query at once, so a reload does not say it
 * again, and a toast says "You're on Pro" as soon as the provider's webhook has landed the
 * checkout (`checkoutLanded`). Back from a one-time purchase (`?purchase=done`), the address keeps
 * its query across reloads until a newer purchase appears. Confirm a named plan only when the
 * group owns it and the receipt grants it. Other returns point to history.
 */
export function GroupBillingView(
  { groupId, groupName, memberCount, ownerName }: {
    groupId: string
    groupName: string
    memberCount: number | null
    ownerName: string | null
  },
) {
  const [, navigate] = useLocation()
  const search = useSearch()
  const { billing, stale, soldOut, error, errorId } = useGroupBilling(groupId)
  const t = useAppText()
  useEffect(() => void billingStore.loadTrial(), [])
  const waiting = useRef(new URLSearchParams(search).get("checkout") === "done")
  useEffect(() => {
    if (search.includes(CHECKOUT_DONE)) navigate(GROUP_PATHS.billing(groupId), { replace: true })
  }, [search])
  const period = periodFromSearch(search)
  const choose = (next: BillingPeriod) =>
    navigate(billingAddress(groupId, next, search), { replace: true })
  const query = new URLSearchParams(search)
  const [origin] = useState(() => takePicker(groupId, query))
  const app = useImportKindApp()
  const [confirmed, setConfirmed] = useState(false)
  const remember = (flow: string, plan?: string | null) => () => {
    const picker = query.get(`picker`)
    try {
      sessionStorage.removeItem(PICKER)
      if (picker && plan) {
        sessionStorage.setItem(
          PICKER,
          new URLSearchParams({ group: groupId, flow, plan, picker }).toString(),
        )
      }
    } catch {
      // Blocked or full storage must never prevent payment.
    }
  }
  const purchaseReturn = query.get("purchase") === "done" && billing?.canManage === true
  const planPurchase = query.get("for") === "plan"
  const plan = planPurchase ? query.get("plan") : null
  const newerPurchase = purchaseReturn &&
    (plan === null || (billing.owned && billing.planId === plan)) &&
    purchaseLanded(billing.purchases, query.get("after"), plan)
  useEffect(() => {
    if (!newerPurchase) return
    if (plan !== null) {
      toasts.success({
        title: t.t(`PlanOffer.done`),
        body: t.t(`PlanOffer.doneText`, {
          group: isolate(groupName),
          plan: planName(t, billing.planId),
        }),
        dataE2E: "purchase-confirmed",
      })
    } else {
      toasts.info({
        title: t.t(`GroupPurchases.history`),
        body: t.t(`GroupPurchases.checkHistory`, { group: isolate(groupName) }),
        dataE2E: "purchase-confirmed",
      })
    }
    navigate(billingAddress(groupId, period), { replace: true })
  }, [newerPurchase])
  const landed = checkoutLanded(billing)
  const matched = origin?.flow === `checkout` ? landed : newerPurchase && plan !== null
  const eligible = billing?.enabled && billing.canManage && !stale && !error &&
    origin?.plan === billing.planId
  useEffect(() => {
    if (eligible && matched) setConfirmed(true)
  }, [eligible, matched])
  const kind = eligible && confirmed && selectionStore.groupId.value === groupId && origin &&
    importKindView(origin.search.get(`kind`), app)
  useEffect(() => {
    if (!waiting.current || !landed || billing === null) return
    waiting.current = false
    toasts.success({
      ...checkoutDoneToast(t, preferencesState.format.value, billing, groupName),
      dataE2E: "billing-upgraded",
    })
    track(billing.status === BillingStatus.Trialing ? "trial-started" : "upgraded")
  }, [landed])
  const buying = billingStore.buying.value
  return (
    <Stack gap="lg">
      {kind && (
        <div>
          <Button
            href={IMPORT_PATHS.new(
              kind.limits.id,
              withLinkedOptions(kind, origin.search).options?.initial,
            )}
            navigate={navigate}
            variant="secondary"
            class="min-h-11 max-w-full whitespace-normal wrap-anywhere sm:min-h-9"
          >
            {kind.words(t).title}
          </Button>
        </div>
      )}
      {billing?.enabled && <WaitingImport key={groupId} groupId={groupId} />}
      <GroupBillingPanel
        groupId={groupId}
        groupName={groupName}
        billing={billing}
        stale={stale}
        soldOut={soldOut}
        memberCount={memberCount}
        ownerName={ownerName}
        trial={billingStore.trial.value}
        confirming={waiting.current && !landed}
        error={error}
        errorId={errorId}
        pending={billingStore.pending.value && buying === null}
        period={period}
        onPeriod={choose}
        onCheckout={(planId, chosen, founding) =>
          void billingStore.checkout(
            groupId,
            planId,
            chosen,
            founding,
            remember(`checkout`, planId),
          )}
        onPortal={() => void billingStore.portal(groupId)}
        buying={buying}
        onBuy={(productId) =>
          void billingStore.purchase(
            groupId,
            productId,
            remember(
              `purchase`,
              billing?.products.find((product) => product.id === productId)?.grantsPlan,
            ),
          )}
        purchaseConfirming={purchaseReturn && !newerPurchase}
        planConfirming={purchaseReturn && !newerPurchase && planPurchase}
      />
      {billing && (
        <GroupPurchases
          billing={billing}
          groupName={groupName}
          confirming={purchaseReturn && !newerPurchase && !planPurchase}
          buying={buying}
          onBuy={(productId) => void billingStore.purchase(groupId, productId)}
        />
      )}
      {/* Only a billing manager gets the code while referrals are on. */}
      {billing?.referralCode && (
        <ReferralLink
          link={referralLink(location.origin, billing.referralCode)}
          copy={copyToClipboard}
        />
      )}
    </Stack>
  )
}
