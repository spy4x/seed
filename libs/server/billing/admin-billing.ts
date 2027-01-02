/**
 * The operator area's billing module over Postgres: the figures, the customer list, one
 * customer's stored facts and operator history, and the bookkeeping that makes each action audited
 * once per idempotency key. It reads what the webhooks stored; it never calls the provider.
 *
 * @module
 */

import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AdminBillingCounts,
  type AdminBillingCustomer,
  type AdminBillingFigures,
  type AdminBillingFilter,
  type AdminBillingHistoryEntry,
  type AdminBillingStatusFilter,
  type AdminNeverPaidGroup,
  BILLING_AUDIT_EVENT_TYPES,
  BILLING_AUDIT_EVENTS,
  type BillingAuditEvent,
  billingAuditPrefix,
  type BillingPeriod,
  BillingStatus,
  type Money,
  monthlyRevenueOf,
  type Plan,
  PLANS,
  readBillingAuditIdentifier,
} from "@domain/billing"
import type { UserRole } from "@domain/identity"
import { likeContains } from "@spy4x/server/db"
import { asPool } from "../db/as-pool.ts"
import { PostgresFoundingPlaces } from "./founding-places.ts"
import { hasPaid, joinReceipts, neverPaid } from "./payment-evidence.ts"

const PASSWORD_METHOD = `password`
/** A subscription that still runs: it may renew, bill again or be cancelled. */
const LIVE = [BillingStatus.Trialing, BillingStatus.Active, BillingStatus.PastDue]
/** A subscription that bills now: it pays once it {@link hasPaid}. */
const PAYING = [BillingStatus.Active, BillingStatus.PastDue]

/**
 * The figures above the list, over every stored subscription, a group in the trash included.
 * Revenue is priced from `plans`, `PLANS` unless a test passes its own.
 */
export async function readAdminBillingFigures(
  sql: postgres.Sql,
  now: Date,
  plans?: readonly Plan[],
): Promise<AdminBillingFigures> {
  const soon = new Date(now.getTime() + 7 * ONE_DAY_IN_MILLISECONDS)
  const rows = await sql<
    {
      planId: string | null
      status: BillingStatus
      quantity: number | null
      period: BillingPeriod | null
      ending: boolean
      endsSoon: boolean
      founding: boolean
      hasPaid: boolean
      count: number
    }[]
  >`
    SELECT plan_id, status, quantity, billing_period AS period,
      (cancel_at_period_end OR cancel_at IS NOT NULL) AS ending, founding,
      (status = ${BillingStatus.Trialing} AND trial_end > ${now} AND trial_end <= ${soon})
        AS ends_soon,
      ${hasPaid(sql)} AS has_paid,
      COUNT(*)::int AS count
    FROM subscriptions s ${joinReceipts(sql)}
    GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
  `
  const revenue = new Map<string, number>()
  const figures: AdminBillingFigures = {
    monthlyRevenue: [],
    paying: 0,
    pastDue: 0,
    trials: 0,
    trialsEndingSoon: 0,
    ending: 0,
    lastEventAt: null,
    foundingOffers: [],
  }
  const counts = await new PostgresFoundingPlaces(sql).counts()
  for (const { id, founding } of plans ?? PLANS) {
    if (!founding) continue
    const { taken, reserved } = counts.get(id) ?? { taken: 0, reserved: 0 }
    figures.foundingOffers.push({
      planId: id,
      places: founding.places,
      taken,
      reserved,
      remaining: Math.max(0, founding.places - taken - reserved),
    })
  }
  for (const row of rows) {
    const money = monthlyRevenueOf(row, plans)
    if (money !== null) {
      revenue.set(money.currency, (revenue.get(money.currency) ?? 0) + money.amount * row.count)
    }
    if (row.hasPaid && PAYING.includes(row.status)) figures.paying += row.count
    if (row.hasPaid && row.status === BillingStatus.PastDue) figures.pastDue += row.count
    if (row.status === BillingStatus.Trialing) figures.trials += row.count
    if (row.endsSoon) figures.trialsEndingSoon += row.count
    if (row.ending && LIVE.includes(row.status)) figures.ending += row.count
  }
  figures.monthlyRevenue = [...revenue].map(([currency, amount]): Money => ({ amount, currency }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
  const [{ lastEventAt }] = await sql<{ lastEventAt: Date | null }[]>`
    SELECT MAX(received_at) AS last_event_at FROM billing_events
  `
  figures.lastEventAt = lastEventAt?.toISOString() ?? null
  return figures
}

/** The `WHERE` of one status chip over `subscriptions s` and its receipts `r`. */
function statusWhere(sql: postgres.Sql, status: AdminBillingStatusFilter) {
  switch (status) {
    case `paying`:
      return sql`(s.status IN ${sql(PAYING)} AND ${hasPaid(sql)})`
    case `trial`:
      return sql`s.status = ${BillingStatus.Trialing}`
    case `past_due`:
      return sql`s.status = ${BillingStatus.PastDue}`
    case `ending`:
      return sql`(
        (s.cancel_at_period_end OR s.cancel_at IS NOT NULL) AND s.status IN ${sql(LIVE)}
      )`
    case `cancelled`:
      return sql`s.status = ${BillingStatus.Canceled}`
    case `all`:
      return sql`TRUE`
  }
}

/**
 * The search's `WHERE` over `subscriptions s`, `groups g` and the owner `o`. A query that is a
 * group's id finds that group, and one that is a provider id (`sub_…`, `cus_…`) finds its
 * subscription; otherwise each word must appear, in any case, in the group's name, the owner's
 * name or an address the owner signs in with.
 */
function searchWhere(sql: postgres.Sql, query: string) {
  const words = query.split(/\s+/).filter(Boolean)
  if (isUuid(query)) return sql`g.id = ${query}`
  if (/^(sub|cus)_[A-Za-z0-9]+$/.test(query)) {
    return sql`(s.provider_subscription_id = ${query} OR s.provider_customer_id = ${query})`
  }
  let where = sql`TRUE`
  for (const word of words) {
    const pattern = likeContains(word)
    where = sql`${where} AND (
      g.name ILIKE ${pattern} OR o.first_name ILIKE ${pattern} OR o.last_name ILIKE ${pattern}
      OR EXISTS (
        SELECT 1 FROM auth_keys k
        WHERE k.user_id = o.id
          AND (
            k.email ILIKE ${pattern}
            OR (k.method = ${PASSWORD_METHOD} AND k.subject ILIKE ${pattern})
          )
      )
    )`
  }
  return where
}

interface CustomerRowRaw {
  founding: boolean
  groupId: string
  groupName: string
  groupDeletedAt: Date | null
  ownerId: number
  ownerName: string
  ownerEmail: string | null
  planId: string | null
  status: BillingStatus
  quantity: number | null
  period: BillingPeriod | null
  currentPeriodEnd: Date | null
  cancelAtPeriodEnd: boolean
  cancelAt: Date | null
  trialEnd: Date | null
  pastDueSince: Date | null
  everActive: boolean
  hasPaid: boolean
  updatedAt: Date
  providerSubscriptionId: string
  providerCustomerId: string | null
  customerSince: Date | null
  handedOver: boolean
  previousOwnerId: number | null
  previousOwnerName: string | null
  previousOwnerEmail: string | null
}

/** The address a user signs in with, as a scalar subquery over the user id column `userId`. */
function emailOf(sql: postgres.Sql, userId: postgres.PendingQuery<postgres.Row[]>) {
  return sql`(
    SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END)
    FROM auth_keys k
    WHERE k.user_id = ${userId}
    ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
    LIMIT 1
  )`
}

/**
 * The columns of {@link CustomerRowRaw} over `subscriptions s`, `groups g`, the owner `o`, the
 * handover `h`, the previous owner `p` and the receipts `r`.
 */
function customerColumns(sql: postgres.Sql) {
  return sql`
    s.group_id, g.name AS group_name, g.deleted_at AS group_deleted_at,
    o.id AS owner_id, btrim(concat_ws(' ', o.first_name, o.last_name)) AS owner_name,
    ${emailOf(sql, sql`o.id`)} AS owner_email,
    s.plan_id, s.status, s.quantity, s.billing_period AS period, s.founding,
    s.current_period_end, s.cancel_at_period_end, s.cancel_at, s.trial_end,
    s.past_due_since, s.ever_active, s.updated_at, s.provider_subscription_id,
    ${hasPaid(sql)} AS has_paid,
    COALESCE(s.provider_customer_id, c.provider_customer_id) AS provider_customer_id,
    c.created_at AS customer_since,
    h.provider_customer_id IS NOT NULL AS handed_over,
    p.id AS previous_owner_id,
    btrim(concat_ws(' ', p.first_name, p.last_name)) AS previous_owner_name,
    ${emailOf(sql, sql`p.id`)} AS previous_owner_email
  `
}

const FROM_CUSTOMERS = (sql: postgres.Sql) =>
  sql`
  subscriptions s
  JOIN groups g ON g.id = s.group_id
  JOIN users o ON o.id = g.owner_user_id
  LEFT JOIN billing_customers c ON c.group_id = s.group_id
  LEFT JOIN billing_handed_over_customers h
    ON h.provider_customer_id = COALESCE(s.provider_customer_id, c.provider_customer_id)
  LEFT JOIN users p ON p.id = h.previous_owner_user_id
  ${joinReceipts(sql)}
`

function toCustomer(row: CustomerRowRaw): AdminBillingCustomer {
  return {
    groupId: row.groupId,
    groupName: row.groupName,
    groupDeletedAt: row.groupDeletedAt?.toISOString() ?? null,
    owner: { id: row.ownerId, name: row.ownerName ?? ``, email: row.ownerEmail },
    planId: row.planId,
    status: row.status,
    quantity: row.quantity,
    period: row.period,
    founding: row.founding,
    currentPeriodEnd: row.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    cancelAt: row.cancelAt?.toISOString() ?? null,
    trialEnd: row.trialEnd?.toISOString() ?? null,
    pastDueSince: row.pastDueSince?.toISOString() ?? null,
    everActive: row.everActive,
    hasPaid: row.hasPaid,
    handedOver: row.handedOver,
    previousOwner: row.previousOwnerId === null ? null : {
      id: row.previousOwnerId,
      name: row.previousOwnerName ?? ``,
      email: row.previousOwnerEmail,
    },
    updatedAt: row.updatedAt.toISOString(),
  }
}

/**
 * One page of customers in order of urgency: past due first, then trials by their end, soonest
 * first, then by group name. With how many match in all, and how many each status chip holds under
 * the same search.
 */
export async function listAdminBillingCustomers(
  sql: postgres.Sql,
  filter: AdminBillingFilter,
  pageSize: number,
): Promise<{ customers: AdminBillingCustomer[]; total: number; counts: AdminBillingCounts }> {
  const search = searchWhere(sql, filter.query)
  const [counts] = await sql<AdminBillingCounts[]>`
    SELECT
      COUNT(*) FILTER (WHERE ${statusWhere(sql, `paying`)})::int AS paying,
      COUNT(*) FILTER (WHERE ${statusWhere(sql, `trial`)})::int AS trial,
      COUNT(*) FILTER (WHERE ${statusWhere(sql, `past_due`)})::int AS past_due,
      COUNT(*) FILTER (WHERE ${statusWhere(sql, `ending`)})::int AS ending,
      COUNT(*) FILTER (WHERE ${statusWhere(sql, `cancelled`)})::int AS cancelled,
      COUNT(*)::int AS "all"
    FROM ${FROM_CUSTOMERS(sql)}
    WHERE ${search}
  `
  // `postgres.camel` turns `past_due` into `pastDue`; the chips are keyed by the filter's own name.
  const raw = counts as unknown as Record<string, number>
  const chipCounts: AdminBillingCounts = {
    paying: raw.paying,
    trial: raw.trial,
    past_due: raw.pastDue,
    ending: raw.ending,
    cancelled: raw.cancelled,
    all: raw.all,
  }
  const rows = await sql<CustomerRowRaw[]>`
    SELECT ${customerColumns(sql)}
    FROM ${FROM_CUSTOMERS(sql)}
    WHERE ${search} AND ${statusWhere(sql, filter.status)}
    ORDER BY
      (s.status = ${BillingStatus.PastDue}) DESC,
      CASE WHEN s.status = ${BillingStatus.Trialing} THEN s.trial_end END ASC NULLS LAST,
      lower(g.name) ASC,
      s.group_id ASC
    LIMIT ${pageSize} OFFSET ${(filter.page - 1) * pageSize}
  `
  return {
    customers: rows.map(toCustomer),
    total: chipCounts[filter.status],
    counts: chipCounts,
  }
}

/**
 * One page of the groups that have {@link neverPaid}, newest first and not in the trash. With how
 * many there are in all.
 */
export async function listNeverPaidGroups(
  sql: postgres.Sql,
  page: number,
  pageSize: number,
): Promise<{ groups: AdminNeverPaidGroup[]; total: number }> {
  const listed = sql`g.deleted_at IS NULL AND ${neverPaid(sql)}`
  const [{ total }] = await sql<{ total: number }[]>`
    SELECT COUNT(*)::int AS total FROM groups g WHERE ${listed}
  `
  const rows = await sql<{
    groupId: string
    groupName: string
    ownerId: number
    ownerName: string | null
    ownerEmail: string | null
    createdAt: Date
  }[]>`
    SELECT
      g.id AS group_id, g.name AS group_name, g.created_at,
      o.id AS owner_id, btrim(concat_ws(' ', o.first_name, o.last_name)) AS owner_name,
      (
        SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END)
        FROM auth_keys k
        WHERE k.user_id = o.id
        ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
        LIMIT 1
      ) AS owner_email
    FROM groups g
    JOIN users o ON o.id = g.owner_user_id
    WHERE ${listed}
    ORDER BY g.created_at DESC, g.id DESC
    LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
  `
  return {
    groups: rows.map((row) => ({
      groupId: row.groupId,
      groupName: row.groupName,
      owner: { id: row.ownerId, name: row.ownerName ?? ``, email: row.ownerEmail },
      createdAt: row.createdAt.toISOString(),
    })),
    total,
  }
}

/** One customer as the server keeps it: the page's facts and the provider's ids the actions use. */
export interface AdminBillingRecord {
  customer: AdminBillingCustomer
  providerSubscriptionId: string
  providerCustomerId: string | null
  customerSince: string | null
  history: AdminBillingHistoryEntry[]
}

/** How many operator actions a customer's page lists, newest first. */
const HISTORY_LIMIT = 50

/** One group's subscription with its operator history, or `null` when it has none stored. */
export async function readAdminBillingRecord(
  sql: postgres.Sql,
  groupId: string,
): Promise<AdminBillingRecord | null> {
  if (!isUuid(groupId)) return null
  const [row] = await sql<CustomerRowRaw[]>`
    SELECT ${customerColumns(sql)}
    FROM ${FROM_CUSTOMERS(sql)}
    WHERE s.group_id = ${groupId}
  `
  if (!row) return null
  const history = await sql<
    {
      id: number
      eventType: BillingAuditEvent
      identifier: string
      createdAt: Date
      operatorName: string | null
    }[]
  >`
    SELECT a.id, a.event_type, a.identifier, a.created_at,
      NULLIF(btrim(concat_ws(' ', u.first_name, u.last_name)), '') AS operator_name
    FROM auth_audits a
    LEFT JOIN users u ON u.id = a.user_id
    WHERE a.event_type IN ${sql(BILLING_AUDIT_EVENT_TYPES)}
      AND a.identifier LIKE ${`${billingAuditPrefix(groupId)}%`}
    ORDER BY a.id DESC
    LIMIT ${HISTORY_LIMIT}
  `
  return {
    customer: toCustomer(row),
    providerSubscriptionId: row.providerSubscriptionId,
    providerCustomerId: row.providerCustomerId,
    customerSince: row.customerSince?.toISOString() ?? null,
    history: history.map((entry) => {
      const facts = readBillingAuditIdentifier(entry.identifier)
      return {
        id: entry.id,
        event: entry.eventType,
        at: entry.createdAt.toISOString(),
        // An expired gift's row is on the owner's trail, and no operator acted.
        operator: entry.eventType === BILLING_AUDIT_EVENTS.giftExpired ? null : entry.operatorName,
        amount: facts?.amount ?? null,
        until: facts?.until ?? null,
        note: facts?.note ?? ``,
      }
    }),
  }
}

/** Whether `userId` owns `groupId` or belongs to it, so an operator may not act on it. */
export async function isOwnerOrMember(
  sql: postgres.Sql,
  groupId: string,
  userId: number,
): Promise<boolean> {
  const [row] = await sql<{ member: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM groups WHERE id = ${groupId} AND owner_user_id = ${userId}
    ) OR EXISTS (
      SELECT 1 FROM group_members WHERE group_id = ${groupId} AND user_id = ${userId}
    ) AS member
  `
  return row?.member ?? false
}

/** What one action asks for, by the idempotency key the page made when its dialog opened. */
export interface AdminBillingClaim {
  idempotencyKey: string
  /** The action's name: `refund`, `time`, `cancel_period_end`, `cancel_now` or `undo`. */
  action: string
  groupId: string
  operatorId: number
  /** The least operator-area role the action needs, checked again on the operator's live row. */
  minRole: UserRole
  /** For time at no charge: the new trial end this try computed. */
  until?: Date
}

/** What claiming a key found. */
export enum AdminBillingClaimOutcome {
  /** The key is new; it now belongs to this request. */
  Claimed = 1,
  /**
   * The same operator sent the same action for the same group before, and that try was audited or
   * stopped answering longer than the lease ago: a retry, which skips the state checks.
   */
  Retry = 2,
  /** The key was used for another group, action or operator. Nothing may act on it. */
  Conflict = 3,
  /** The same request's first try still runs. Nothing may act on it until that try ends. */
  InFlight = 4,
  /** The operator is deleted, blocked or below the action's role now. Nothing was written. */
  NotAllowed = 5,
  /** The operator owns or belongs to the group now. Nothing was written. */
  Member = 6,
}

/**
 * Re-reads the operator inside the caller's transaction, under a share lock on their `users` row
 * that holds until it ends, so no demotion, block or deletion commits between this check and the
 * caller's write. `NotAllowed` when the operator is deleted, blocked or below `minRole`, `Member`
 * when they own or belong to the group, else `null`. The session the route read may be older.
 */
export async function operatorRefusal(
  tx: postgres.TransactionSql,
  operatorId: number,
  groupId: string,
  minRole: UserRole,
): Promise<AdminBillingClaimOutcome.NotAllowed | AdminBillingClaimOutcome.Member | null> {
  const [operator] = await tx<{ role: UserRole; blockedAt: Date | null }[]>`
    SELECT role, blocked_at FROM users WHERE id = ${operatorId} AND deleted_at IS NULL FOR SHARE
  `
  if (!operator || operator.blockedAt !== null || operator.role < minRole) {
    return AdminBillingClaimOutcome.NotAllowed
  }
  if (await isOwnerOrMember(asPool(tx), groupId, operatorId)) return AdminBillingClaimOutcome.Member
  return null
}

/** What claiming a key answers. `token` names the claim this request holds, if it holds one. */
export interface AdminBillingClaimResult {
  outcome: AdminBillingClaimOutcome
  until: Date | null
  token: string | null
}

/**
 * How long a claim belongs to the request that made it. Past it, a retry takes the claim over. One
 * action makes at most two provider calls (a refund reads the payment, then refunds it), each cut
 * off after 15 s by the Stripe client (10 s for the answer, 5 s for its body); the lease is ten
 * times that, so a running request is never taken over.
 */
export const ADMIN_BILLING_CLAIM_LEASE_MS = 5 * 60 * 1000

/**
 * Claims the key for this action before the provider is called, with a token that names this
 * request. A duplicate sent while the first try runs is `InFlight` and must not act, since the
 * first try may still be refused and give the key back. A retry of an audited key, or of a claim
 * older than the lease (which it takes over with a new token), goes on with the trial end the first
 * try stored, so the provider gets the same request and acts once for the key. A key reused for
 * anything else is refused, so it never acts without an audit row. The database's clock stamps and
 * ages every claim. First, in the same transaction, the operator is re-read live
 * ({@link operatorRefusal}): one demoted, blocked, deleted or now in the group gets `NotAllowed` or
 * `Member`, a retry too, and nothing is written.
 */
export function claimAdminBillingAction(
  sql: postgres.Sql,
  claim: AdminBillingClaim,
): Promise<AdminBillingClaimResult> {
  return sql.begin(async (tx) => {
    const refusal = await operatorRefusal(tx, claim.operatorId, claim.groupId, claim.minRole)
    if (refusal !== null) return { outcome: refusal, until: null, token: null }
    return await claimKey(tx, claim)
  })
}

/**
 * The claim's write once the operator may act, in {@link claimAdminBillingAction}'s transaction.
 */
async function claimKey(
  sql: postgres.TransactionSql,
  claim: AdminBillingClaim,
): Promise<AdminBillingClaimResult> {
  const until = claim.until ?? null
  const token = uuidV7()
  const [{ claimed, ...existing }] = await sql<
    {
      action: string
      groupId: string
      operatorId: number
      until: Date | null
      audited: boolean
      stale: boolean
      claimed: boolean
    }[]
  >`
    INSERT INTO admin_billing_actions (
      idempotency_key, action, group_id, operator_id, until, claim_token, claimed_at
    ) VALUES (
      ${claim.idempotencyKey}, ${claim.action}, ${claim.groupId}, ${claim.operatorId}, ${until},
      ${token}, now()
    )
    ON CONFLICT (idempotency_key) DO SELECT
    RETURNING action, group_id, operator_id, until, audited_at IS NOT NULL AS audited,
      claimed_at < now() - ${ADMIN_BILLING_CLAIM_LEASE_MS}::int * interval '1 millisecond' AS stale,
      old.idempotency_key IS NULL AS claimed
  `
  if (claimed) return { outcome: AdminBillingClaimOutcome.Claimed, until, token }
  const inFlight = { outcome: AdminBillingClaimOutcome.InFlight, until: null, token: null }
  const same = existing.action === claim.action && existing.groupId === claim.groupId &&
    existing.operatorId === claim.operatorId
  if (!same) return { outcome: AdminBillingClaimOutcome.Conflict, until: null, token: null }
  if (existing.audited) {
    return { outcome: AdminBillingClaimOutcome.Retry, until: existing.until, token: null }
  }
  if (!existing.stale) return inFlight
  const [taken] = await sql<{ until: Date | null }[]>`
    UPDATE admin_billing_actions SET claim_token = ${token}, claimed_at = now()
    WHERE idempotency_key = ${claim.idempotencyKey} AND audited_at IS NULL
      AND claimed_at < now() - ${ADMIN_BILLING_CLAIM_LEASE_MS}::int * interval '1 millisecond'
    RETURNING until
  `
  return taken === undefined
    ? inFlight
    : { outcome: AdminBillingClaimOutcome.Retry, until: taken.until, token }
}

/**
 * Gives a claimed key back when the action was refused before the provider was called, so nothing
 * of it stays. Only the claim `token` names is given back: a key audited, or taken over by a retry
 * since, is kept.
 */
export async function releaseAdminBillingAction(
  sql: postgres.Sql,
  idempotencyKey: string,
  token: string,
): Promise<void> {
  await sql`
    DELETE FROM admin_billing_actions
    WHERE idempotency_key = ${idempotencyKey} AND claim_token = ${token} AND audited_at IS NULL
  `
}

/**
 * Marks the claim `token` names as no longer running when its request stops without an audit row
 * after the provider may have acted (an unclear answer, a failed audit), so the next try with the
 * key takes it over at once as a retry instead of waiting out the lease. The row stays, so that
 * retry skips the state checks and the provider replays the first try's result.
 */
export async function endAdminBillingClaim(
  sql: postgres.Sql,
  idempotencyKey: string,
  token: string,
): Promise<void> {
  await sql`
    UPDATE admin_billing_actions SET claimed_at = '-infinity'
    WHERE idempotency_key = ${idempotencyKey} AND claim_token = ${token} AND audited_at IS NULL
  `
}

/** The audit row of an action, as `auth_audits` stores it on the operator's own trail. */
export interface AdminBillingAuditRow {
  operatorId: number
  eventType: BillingAuditEvent
  identifier: string
  ip: string | null
  userAgent: string | null
}

/**
 * Writes the action's audit row unless an earlier try with the same key already did, in one
 * transaction with the mark, so two retries racing write one row. Returns whether it wrote it.
 */
export function auditAdminBillingAction(
  sql: postgres.Sql,
  idempotencyKey: string,
  row: AdminBillingAuditRow,
): Promise<boolean> {
  return sql.begin(async (tx) => {
    const marked = await tx`
      UPDATE admin_billing_actions SET audited_at = CURRENT_TIMESTAMP
      WHERE idempotency_key = ${idempotencyKey} AND audited_at IS NULL
      RETURNING idempotency_key
    `
    if (marked.length === 0) return false
    await tx`
      INSERT INTO auth_audits (user_id, event_type, identifier, ip, user_agent)
      VALUES (${row.operatorId}, ${row.eventType}, ${row.identifier}, ${row.ip}, ${row.userAgent})
    `
    return true
  })
}
