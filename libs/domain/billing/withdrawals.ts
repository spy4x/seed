import { type } from "arktype"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { EMAIL_INPUT_MAX_LENGTH } from "@domain/identity"
import { findPlan, type Plan, PLANS } from "./plans.ts"
import { type Product, PRODUCTS } from "./products.ts"
import type { GroupPurchase } from "./purchases.ts"

/**
 * Statutory 14-day electronic contract withdrawals: eligibility rules, request validation,
 * statement text, and JSON decoders shared by the API and clients.
 *
 * @module
 */

/** Length of the cooling-off period in whole days. */
export const WITHDRAWAL_WINDOW_DAYS = 14

const WITHDRAWAL_WINDOW_MS = WITHDRAWAL_WINDOW_DAYS * ONE_DAY_IN_MILLISECONDS

/** The kind of paid contract a group owner may withdraw from. */
export type WithdrawalContractKind = "subscription" | "purchase"

/** A paid contract eligible for 14-day withdrawal at the time of a billing read. */
export interface WithdrawableContract {
  kind: WithdrawalContractKind
  contractId: string
  label: string
  purchasedAt: Date
  expiresAt: Date
}

/** A recorded withdrawal notice, returned to group owners and operators. */
export interface RecordedWithdrawal {
  id: string
  contractKind: WithdrawalContractKind
  contractId: string
  buyerName: string
  buyerEmail: string
  statement: string
  submittedAt: Date
}

/** Input passed to the repository to record a withdrawal idempotently. */
export interface RecordWithdrawalInput {
  id: string
  groupId: string
  userId: number
  contractKind: WithdrawalContractKind
  contractId: string
  contractLabel: string
  buyerName: string
  buyerEmail: string
  submittedAt: Date
}

const trimmedText = (max: number) =>
  type("string").pipe((value) => value.trim()).to(`0 < string <= ${max}`)

const trimmedEmail = type("string").pipe((value) => value.trim().toLowerCase()).to(
  `string.email & string <= ${EMAIL_INPUT_MAX_LENGTH}`,
)

/** Request body for `POST /api/groups/:groupId/billing/withdraw`; no reason is required. */
export const billingWithdrawRequestSchema = type({
  contractKind: "'subscription' | 'purchase'",
  contractId: trimmedText(255),
  buyerName: trimmedText(200),
  buyerEmail: trimmedEmail,
  "+": "reject",
})
export type BillingWithdrawRequest = typeof billingWithdrawRequestSchema.infer

/** Inputs to {@link withdrawableContractsOf}. */
export interface WithdrawableContractsInput {
  subscription: {
    providerSubscriptionId: string
    planId: string | null
    paidAt: Date | null
    handedOver: boolean
  } | null
  purchases: readonly GroupPurchase[]
  withdrawals: readonly Pick<RecordedWithdrawal, "contractKind" | "contractId">[]
  now: Date
  plans?: readonly Plan[]
  products?: readonly Product[]
}

/**
 * Returns every paid contract of the group eligible for 14-day withdrawal at `now`, without
 * geographic gating: every group owner sees contracts within 14 days that are not handed over,
 * refunded, or already withdrawn.
 */
export function withdrawableContractsOf({
  subscription,
  purchases,
  withdrawals,
  now,
  plans = PLANS,
  products = PRODUCTS,
}: WithdrawableContractsInput): WithdrawableContract[] {
  const withdrawn = new Set(
    withdrawals.map((item) => `${item.contractKind}:${item.contractId}`),
  )
  const nowMs = now.getTime()
  const withinWindow = (at: Date): boolean => {
    const age = nowMs - at.getTime()
    return !Number.isNaN(age) && age >= 0 && age <= WITHDRAWAL_WINDOW_MS
  }
  const eligible: WithdrawableContract[] = []

  if (
    subscription !== null &&
    !subscription.handedOver &&
    subscription.paidAt !== null &&
    withinWindow(subscription.paidAt) &&
    !withdrawn.has(`subscription:${subscription.providerSubscriptionId}`)
  ) {
    eligible.push({
      kind: "subscription",
      contractId: subscription.providerSubscriptionId,
      label: (subscription.planId && findPlan(subscription.planId, plans)?.name) ||
        subscription.planId || "Subscription",
      purchasedAt: subscription.paidAt,
      expiresAt: new Date(subscription.paidAt.getTime() + WITHDRAWAL_WINDOW_MS),
    })
  }

  const productById = new Map(products.map((product) => [product.id, product]))
  for (const purchase of purchases) {
    if (purchase.amount <= 0 || purchase.refundedAt !== null) continue
    if (withdrawn.has(`purchase:${purchase.id}`)) continue
    const purchasedAt = new Date(purchase.purchasedAt)
    if (!withinWindow(purchasedAt)) continue
    const grantedPlan = productById.get(purchase.productId)?.grantsPlan
    const label = (grantedPlan && findPlan(grantedPlan, plans)?.name) || purchase.productId
    eligible.push({
      kind: "purchase",
      contractId: purchase.id,
      label,
      purchasedAt,
      expiresAt: new Date(purchasedAt.getTime() + WITHDRAWAL_WINDOW_MS),
    })
  }

  return eligible
}

/** Builds the statutory withdrawal statement stored with the row and echoed in the receipt email. */
export function buildWithdrawalStatement({
  buyerName,
  contractKind,
  contractId,
  contractLabel,
  groupName,
}: {
  buyerName: string
  contractKind: WithdrawalContractKind
  contractId: string
  contractLabel: string
  groupName: string
}): string {
  return `I, ${buyerName}, hereby give notice that I withdraw from the contract for ` +
    `${contractLabel} (${contractKind} ${contractId}) for group "${groupName}".`
}

const withdrawableContractSchema = type({
  kind: "'subscription' | 'purchase'",
  contractId: "string",
  label: "string",
  purchasedAt: "string.date.iso",
  expiresAt: "string.date.iso",
})

const recordedWithdrawalSchema = type({
  id: "string",
  contractKind: "'subscription' | 'purchase'",
  contractId: "string",
  buyerName: "string",
  buyerEmail: "string",
  statement: "string",
  submittedAt: "string.date.iso",
})

/** Reads eligible contracts from JSON, dropping malformed entries and defaulting missing lists to `[]`. */
export function readWithdrawableContracts(value: unknown): WithdrawableContract[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const parsed = withdrawableContractSchema(entry)
    if (parsed instanceof type.errors) return []
    const purchasedAt = new Date(parsed.purchasedAt)
    const expiresAt = new Date(parsed.expiresAt)
    if (Number.isNaN(purchasedAt.getTime()) || Number.isNaN(expiresAt.getTime())) return []
    return [{
      kind: parsed.kind,
      contractId: parsed.contractId,
      label: parsed.label,
      purchasedAt,
      expiresAt,
    }]
  })
}

/** Reads recorded withdrawals from JSON, dropping malformed entries and defaulting missing lists to `[]`. */
export function readRecordedWithdrawals(value: unknown): RecordedWithdrawal[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry) => {
    const parsed = recordedWithdrawalSchema(entry)
    if (parsed instanceof type.errors) return []
    const submittedAt = new Date(parsed.submittedAt)
    if (Number.isNaN(submittedAt.getTime())) return []
    return [{
      id: parsed.id,
      contractKind: parsed.contractKind,
      contractId: parsed.contractId,
      buyerName: parsed.buyerName,
      buyerEmail: parsed.buyerEmail,
      statement: parsed.statement,
      submittedAt,
    }]
  })
}
