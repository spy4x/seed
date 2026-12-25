import { useEffect, useRef } from "preact/hooks"
import { useLocation, useSearch } from "wouter-preact"
import {
  BillingPeriod,
  BillingStatus,
  findPlan,
  FREE_PLAN_ID,
  type GroupBilling,
  type Plan,
  PLANS,
} from "@domain/billing"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { Formatters } from "@spy4x/time/format"
import { GroupBillingPanel, planName } from "@ui/billing/billing-screen.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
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

/** The query the checkout's success address carries, so the tab knows the owner just paid. */
export const CHECKOUT_DONE = "checkout=done"

/** The query that keeps the yearly choice, so a reload or the checkout's cancel link keeps it. */
export const YEARLY_QUERY = "period=year"

/** The period the address chose: yearly with `?period=year`, else monthly. */
export function periodFromSearch(search: string): BillingPeriod {
  return new URLSearchParams(search).get("period") === "year"
    ? BillingPeriod.Yearly
    : BillingPeriod.Monthly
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
  const current = billingStore.current.value
  const failure = billingStore.error.value
  return {
    billing: current?.groupId === groupId ? current.billing : null,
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

/**
 * The group page's Billing tab, wired to the billing store. Back from the provider's
 * checkout (`?checkout=done`), the address loses its query at once, so a reload does not say it
 * again, and a toast says "You're on Pro" as soon as the provider's webhook has landed the
 * checkout (`checkoutLanded`).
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
  const { billing, error, errorId } = useGroupBilling(groupId)
  const t = useAppText()
  useEffect(() => void billingStore.loadTrial(), [])
  const waiting = useRef(new URLSearchParams(search).get("checkout") === "done")
  useEffect(() => {
    if (search.includes(CHECKOUT_DONE)) navigate(GROUP_PATHS.billing(groupId), { replace: true })
  }, [search])
  const period = periodFromSearch(search)
  const choose = (next: BillingPeriod) => {
    const path = GROUP_PATHS.billing(groupId)
    navigate(next === BillingPeriod.Yearly ? `${path}?${YEARLY_QUERY}` : path, { replace: true })
  }
  const landed = checkoutLanded(billing)
  useEffect(() => {
    if (!waiting.current || !landed || billing === null) return
    waiting.current = false
    toasts.success({
      ...checkoutDoneToast(t, preferencesState.format.value, billing, groupName),
      dataE2E: "billing-upgraded",
    })
    track("upgraded")
  }, [landed])
  const panel = (
    <GroupBillingPanel
      groupId={groupId}
      groupName={groupName}
      billing={billing}
      memberCount={memberCount}
      ownerName={ownerName}
      trial={billingStore.trial.value}
      confirming={waiting.current && !landed}
      error={error}
      errorId={errorId}
      pending={billingStore.pending.value}
      period={period}
      onPeriod={choose}
      onCheckout={(planId, chosen) => void billingStore.checkout(groupId, planId, chosen)}
      onPortal={() => void billingStore.portal(groupId)}
    />
  )
  // Only a billing manager gets the code while referrals are on.
  const code = billing?.referralCode
  if (!code) return panel
  return (
    <Stack>
      {panel}
      <ReferralLink link={referralLink(location.origin, code)} copy={copyToClipboard} />
    </Stack>
  )
}
