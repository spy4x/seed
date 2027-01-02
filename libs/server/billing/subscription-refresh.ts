import type postgres from "postgres"
import {
  BillingEventType,
  type BillingProvider,
  type Subscription,
  SubscriptionStatus,
} from "@spy4x/billing"
import type { Logger } from "@spy4x/platform/universal/logger"
import { FOUNDING_OFFER, type Plan, type Product } from "@domain/billing"
import type { JobHandler } from "@server/jobs/jobs.ts"
import { PostgresBillingRepository } from "./postgres-billing-repository.ts"
import { PLAN_GRANTING_STATUSES } from "./subscription-store.ts"

/** The worker's nightly job that refreshes stored non-canceled subscriptions from the provider. */
export const SUBSCRIPTION_REFRESH_JOB = `billing.subscription-refresh`

const DEFAULT_BATCH = 50

interface StoredRow extends postgres.Row {
  providerSubscriptionId: string
  planId: string | null
  status: number
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  cancelAt: Date | null
  trialEnd: Date | null
  quantity: number | null
  providerCustomerId: string | null
  billingPeriod: number | null
}

interface GroupStoredRow extends StoredRow {
  groupId: string
  founding: boolean
}

interface PersonalStoredRow extends StoredRow {
  userId: number
}

/** Options for {@link refreshStoredSubscriptions}. */
export interface SubscriptionRefreshOptions {
  plans?: readonly Plan[]
  products?: readonly Product[]
  log?: Logger
  now?: () => Date
  batch?: number
}

type ReadSubscription = NonNullable<BillingProvider["readSubscription"]>

function timeOf(value: Date | null | undefined): number | null {
  return value?.getTime() ?? null
}

/**
 * Compares the provider snapshot against the stored row, ignoring plan, period and founding rate
 * when the snapshot bills an unknown price for a still-live subscription.
 */
function subscriptionChanged(
  row: StoredRow,
  subscription: Subscription,
  founding: boolean | null,
): boolean {
  const unknownPrice = subscription.planId === null &&
    PLAN_GRANTING_STATUSES.includes(subscription.status)
  if (
    subscription.status !== row.status ||
    subscription.customerId !== row.providerCustomerId ||
    subscription.cancelAtPeriodEnd !== row.cancelAtPeriodEnd ||
    timeOf(subscription.cancelAt) !== timeOf(row.cancelAt) ||
    timeOf(subscription.currentPeriodEnd) !== timeOf(row.currentPeriodEnd) ||
    timeOf(subscription.trialEnd) !== timeOf(row.trialEnd) ||
    subscription.quantity !== row.quantity
  ) {
    return true
  }
  if (unknownPrice) return false
  return subscription.planId !== row.planId ||
    (subscription.period ?? null) !== row.billingPeriod ||
    (founding !== null && (subscription.offer === FOUNDING_OFFER) !== founding)
}

function logOutcome(
  log: Logger | undefined,
  outcome: string,
  subscription: Subscription,
): void {
  if (outcome === `ignored`) {
    log?.warn(`billing subscription refresh names no group or person`, {
      subscriptionId: subscription.id,
    })
  } else if (outcome === `founding_unreserved`) {
    log?.error(
      `billing founding subscription had no place reserved; it is counted past the limit`,
      { subscriptionId: subscription.id },
    )
  } else if (outcome === `unknown_price`) {
    log?.warn(`billing subscription refresh bills a price no plan maps to`, {
      subscriptionId: subscription.id,
      priceId: subscription.priceId,
    })
  } else if (outcome === `canceling`) {
    log?.error(
      `billing refused a paying subscription; the worker cancels and refunds it`,
      { subscriptionId: subscription.id },
    )
  } else if (outcome === `refused`) {
    log?.error(
      `billing refused a paying subscription that nothing cancels; cancel it in Stripe`,
      { subscriptionId: subscription.id },
    )
  }
}

async function refreshRow(
  billing: PostgresBillingRepository,
  readSubscription: ReadSubscription,
  row: StoredRow,
  founding: boolean | null,
  options: { log?: Logger; now: () => Date },
): Promise<void> {
  const subscriptionId = row.providerSubscriptionId
  // Capture before the read so a webhook arriving during or after it has a newer timestamp.
  const observedAt = options.now()
  let read: Awaited<ReturnType<ReadSubscription>>
  try {
    read = await readSubscription({ subscriptionId })
  } catch (error) {
    options.log?.warn(`billing subscription refresh could not read subscription`, {
      subscriptionId,
      errorName: error instanceof Error ? error.name : `Error`,
    })
    return
  }
  if (!read.ok) {
    options.log?.warn(`billing subscription refresh could not read subscription`, {
      subscriptionId,
      code: read.error.code,
      status: read.error.status,
    })
    return
  }
  if (read.value.id !== subscriptionId) {
    options.log?.warn(`billing subscription refresh returned a different subscription`, {
      subscriptionId,
      returnedId: read.value.id,
    })
    return
  }
  if (!subscriptionChanged(row, read.value, founding)) return
  try {
    const outcome = await billing.refreshSubscription({
      id: `refresh:${subscriptionId}`,
      type: read.value.status === SubscriptionStatus.Canceled
        ? BillingEventType.SubscriptionCanceled
        : BillingEventType.SubscriptionUpdated,
      occurredAt: observedAt,
      subscription: read.value,
    })
    logOutcome(options.log, outcome, read.value)
  } catch (error) {
    options.log?.error(`billing subscription refresh failed to apply`, {
      subscriptionId,
      errorName: error instanceof Error ? error.name : `Error`,
    })
  }
}

/**
 * Reads every stored non-canceled group and personal subscription from the provider in keyset
 * batches and applies changes through {@link PostgresBillingRepository.refreshSubscription}.
 * Skips all queries and reads when billing is off or the provider cannot read subscriptions.
 */
export async function refreshStoredSubscriptions(
  sql: postgres.Sql,
  provider: BillingProvider | null,
  options: SubscriptionRefreshOptions = {},
): Promise<void> {
  const readSubscription = provider?.readSubscription?.bind(provider)
  if (!readSubscription) return
  const batch = options.batch ?? DEFAULT_BATCH
  const now = options.now ?? (() => new Date())
  const billing = new PostgresBillingRepository(sql, options.plans, options.products)
  const runOptions = { log: options.log, now }

  let afterGroupId: string | null = null
  while (true) {
    const rows: GroupStoredRow[] = await sql<GroupStoredRow[]>`
      SELECT
        group_id,
        provider_subscription_id,
        plan_id,
        status,
        current_period_end,
        cancel_at_period_end,
        cancel_at,
        trial_end,
        quantity,
        provider_customer_id,
        billing_period,
        founding
      FROM subscriptions
      WHERE status <> ${SubscriptionStatus.Canceled}
        ${afterGroupId === null ? sql`` : sql`AND group_id > ${afterGroupId}`}
      ORDER BY group_id
      LIMIT ${batch}
    `
    for (const row of rows) {
      await refreshRow(billing, readSubscription, row, row.founding, runOptions)
    }
    if (rows.length < batch) break
    afterGroupId = rows[rows.length - 1].groupId
  }

  let afterUserId: number | null = null
  while (true) {
    const rows: PersonalStoredRow[] = await sql<PersonalStoredRow[]>`
      SELECT
        user_id,
        provider_subscription_id,
        plan_id,
        status,
        current_period_end,
        cancel_at_period_end,
        cancel_at,
        trial_end,
        quantity,
        provider_customer_id,
        billing_period
      FROM user_subscriptions
      WHERE status <> ${SubscriptionStatus.Canceled}
        ${afterUserId === null ? sql`` : sql`AND user_id > ${afterUserId}`}
      ORDER BY user_id
      LIMIT ${batch}
    `
    for (const row of rows) {
      await refreshRow(billing, readSubscription, row, null, runOptions)
    }
    if (rows.length < batch) break
    afterUserId = rows[rows.length - 1].userId
  }
}

/** Builds the worker handler for {@link SUBSCRIPTION_REFRESH_JOB}. */
export function subscriptionRefreshJob(
  {
    sql,
    provider,
    plans,
    products,
    log,
    now,
    batch,
  }: {
    sql: postgres.Sql
    provider: BillingProvider | null
    plans?: readonly Plan[]
    products?: readonly Product[]
    log?: Logger
    now?: () => Date
    batch?: number
  },
): JobHandler {
  return () => refreshStoredSubscriptions(sql, provider, { plans, products, log, now, batch })
}
