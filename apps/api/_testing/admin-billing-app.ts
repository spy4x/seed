import type { MiddlewareHandler } from "hono"
import type { BillingError, BillingProvider, PaidPayment, Subscription } from "@spy4x/billing"
import { RefundStatus, SubscriptionStatus } from "@spy4x/billing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AdminBillingCustomer,
  type AdminBillingGift,
  type AdminReferrals,
  BillingPeriod,
  BillingStatus,
  type GroupPurchase,
  PRO_PLAN_ID,
  type RecordedWithdrawal,
} from "@domain/billing"
import { UserRole } from "@domain/identity"
import {
  type AdminBillingAuditRow,
  type AdminBillingClaim,
  AdminBillingClaimOutcome,
  type AdminBillingRecord,
} from "@server/billing/admin-billing.ts"
import { BillingGiftOutcome } from "@server/billing/billing-gifts.ts"
import { ReferralActionOutcome } from "@server/billing/referral-actions.ts"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "./fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "./mutation-requests.ts"
import { createAdminRoute } from "../routes/admin/+routes.ts"
import { type AdminBillingStore, createAdminBillingRoutes } from "../routes/admin/billing.ts"

/**
 * The admin billing routes over a fake store and a fake provider that record every call, for
 * `apps/api/routes/admin/billing.test.ts`.
 */

export const GROUP = `0199f0a0-0000-7000-8000-000000000001`
export const REFERRAL = `0199f0a0-0000-7000-8000-0000000000b1`
export const NOW = new Date(`2026-10-17T12:00:00.000Z`)
export const OPERATOR_ID = 7
/** The token the fake store hands to the request that holds the key. */
export const CLAIM_TOKEN = `0199f0a0-0000-7000-8000-0000000000aa`

export const customer: AdminBillingCustomer = {
  groupId: GROUP,
  groupName: `Acme`,
  groupDeletedAt: null,
  owner: { id: 1, name: `Ann`, email: `ann@example.com` },
  planId: PRO_PLAN_ID,
  status: BillingStatus.Active,
  quantity: 2,
  currentPeriodEnd: `2026-11-12T00:00:00.000Z`,
  cancelAtPeriodEnd: false,
  cancelAt: null,
  trialEnd: null,
  pastDueSince: null,
  everActive: true,
  hasPaid: true,
  handedOver: false,
  founding: false,
  previousOwner: null,
  period: BillingPeriod.Monthly,
  updatedAt: `2026-10-12T00:00:00.000Z`,
}

export const record: AdminBillingRecord = {
  customer,
  providerSubscriptionId: `sub_acme`,
  providerCustomerId: `cus_acme`,
  customerSince: `2026-09-01T00:00:00.000Z`,
  history: [],
}

const payment: PaidPayment = {
  id: `pi_server`,
  invoiceId: `in_1`,
  amount: 1800,
  currency: `EUR`,
  decimals: 2,
  paidAt: new Date(`2026-10-12T00:00:00.000Z`),
  amountRefunded: 0,
  refunded: false,
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

interface Setup {
  role?: UserRole
  member?: boolean
  claim?: AdminBillingClaimOutcome
  claimedUntil?: Date | null
  billingOn?: boolean
  failure?: BillingError
  /** How Stripe says the refund went; `Succeeded` by default. */
  refundStatus?: RefundStatus
  stored?: AdminBillingRecord | null
  gift?: AdminBillingGift
  giftOutcome?: BillingGiftOutcome
  purchases?: GroupPurchase[]
  withdrawals?: RecordedWithdrawal[]
  referrals?: AdminReferrals
  referralOutcome?: ReferralActionOutcome
  /** The claim's token; by default the fake hands `CLAIM_TOKEN` to `Claimed` and `Retry`. */
  token?: string | null
  /** A store write that throws, as a lost database connection would. */
  throws?: `audit` | `give`
}

export function buildApp(setup: Setup = {}, auth?: APIContext["Variables"]["auth"]) {
  const calls: unknown[][] = []
  const audits: AdminBillingAuditRow[] = []
  const claims: AdminBillingClaim[] = []
  const store: AdminBillingStore = {
    figures: () => Promise.reject(new Error(`not used`)),
    list: () =>
      Promise.resolve({
        customers: [],
        total: 0,
        counts: { paying: 0, trial: 0, past_due: 0, ending: 0, cancelled: 0, all: 0 },
      }),
    neverPaid: (page, pageSize) => (
      calls.push([`neverPaid`, page, pageSize]), Promise.resolve({ groups: [], total: 0 })
    ),
    record: (groupId) =>
      Promise.resolve(
        groupId === GROUP ? (setup.stored === undefined ? record : setup.stored) : null,
      ),
    isOwnerOrMember: () => Promise.resolve(setup.member ?? false),
    claim: (claim) => {
      claims.push(claim)
      const outcome = setup.claim ?? AdminBillingClaimOutcome.Claimed
      const holds = outcome === AdminBillingClaimOutcome.Claimed ||
        outcome === AdminBillingClaimOutcome.Retry
      return Promise.resolve({
        outcome,
        until: setup.claimedUntil === undefined ? claim.until ?? null : setup.claimedUntil,
        token: setup.token !== undefined ? setup.token : holds ? CLAIM_TOKEN : null,
      })
    },
    release: (key, token) => (calls.push([`release`, key, token]), Promise.resolve()),
    end: (key, token) => (calls.push([`end`, key, token]), Promise.resolve()),
    audit: (_key, row) =>
      setup.throws === `audit`
        ? Promise.reject(new Error(`connection lost`))
        : (audits.push(row), Promise.resolve(true)),
    gift: () => Promise.resolve(setup.gift ?? null),
    purchases: (groupId) => Promise.resolve(groupId === GROUP ? setup.purchases ?? [] : []),
    withdrawals: (groupId) => Promise.resolve(groupId === GROUP ? setup.withdrawals ?? [] : []),
    referrals: (groupId) =>
      Promise.resolve(
        groupId === GROUP && setup.referrals
          ? setup.referrals
          : { referredBy: null, referrals: [] },
      ),
    give: (gift) => (
      calls.push([`give`, gift]),
        setup.throws === `give`
          ? Promise.reject(new Error(`connection lost`))
          : Promise.resolve(setup.giftOutcome ?? BillingGiftOutcome.Done)
    ),
    endGift: (end) => (
      calls.push([`endGift`, end]), Promise.resolve(setup.giftOutcome ?? BillingGiftOutcome.Done)
    ),
    actOnReferral: (write) => (
      calls.push([`actOnReferral`, write]),
        Promise.resolve(setup.referralOutcome ?? ReferralActionOutcome.Done)
    ),
  }
  const answered = (subscriptionId: string): Promise<{ ok: true; value: Subscription }> =>
    Promise.resolve({
      ok: true,
      value: {
        id: subscriptionId,
        customerId: `cus_acme`,
        status: SubscriptionStatus.Active,
        planId: PRO_PLAN_ID,
        priceId: `price_pro`,
        currentPeriodEnd: null,
        cancelAtPeriodEnd: false,
        trialEnd: null,
        quantity: 2,
        reference: null,
      },
    })
  const fail = () => Promise.resolve({ ok: false as const, error: setup.failure! })
  const provider = {
    readLastPayment: (
      request,
    ) => (calls.push([`readLastPayment`, request]), Promise.resolve({ ok: true, value: payment })),
    refundPayment: (request) => {
      calls.push([`refundPayment`, request])
      if (setup.failure) return fail()
      return Promise.resolve({
        ok: true,
        value: {
          id: `re_1`,
          paymentId: request.paymentId,
          amount: 1800,
          currency: `EUR`,
          decimals: 2,
          status: setup.refundStatus ?? RefundStatus.Succeeded,
        },
      })
    },
    setTrialEnd: (request) => {
      calls.push([`setTrialEnd`, request])
      return setup.failure ? fail() : answered(request.subscriptionId)
    },
    cancelNow: (request) => {
      calls.push([`cancelNow`, request])
      return setup.failure ? fail() : answered(request.subscriptionId)
    },
    setCancelAtPeriodEnd: (request) => {
      calls.push([`setCancelAtPeriodEnd`, request])
      return setup.failure ? fail() : answered(request.subscriptionId)
    },
  } as Partial<Required<BillingProvider>> as Required<BillingProvider>
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [
      createAdminBillingRoutes({
        limit: passThrough,
        store,
        billing: setup.billingOn === false ? null : {
          provider,
          graceDays: 7,
          dashboardUrl: `https://dashboard.stripe.com/test`,
          pricingUrl: `https://www.example.com/pricing`,
        },
        now: () => NOW,
      }),
    ],
  })
  const user = auth !== undefined
    ? auth
    : buildAuthData({ user: { id: OPERATOR_ID, role: setup.role ?? UserRole.OPERATOR } })
  return { app: mountRoute(`/admin`, route, user), calls, audits, claims }
}

export function post(
  app: ReturnType<typeof buildApp>[`app`],
  path: string,
  body: unknown,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/billing/${GROUP}/${path}`, {
    method: `POST`,
    headers: { ...headers },
    body: JSON.stringify(body),
  })
}

/** Every write of the module, each with a body that passes its validation. */
export const ACTIONS = () => [
  { path: `refund`, body: { idempotencyKey: uuidV7(), paymentId: `pi_server` } },
  { path: `time`, body: { idempotencyKey: uuidV7(), length: `30d` } },
  { path: `cancel`, body: { idempotencyKey: uuidV7(), when: `period_end` } },
  { path: `cancel`, body: { idempotencyKey: uuidV7(), when: `now` } },
  { path: `undo-cancel`, body: { idempotencyKey: uuidV7() } },
  { path: `gift`, body: { idempotencyKey: uuidV7(), planId: PRO_PLAN_ID, reason: `Family` } },
  { path: `end-gift`, body: { idempotencyKey: uuidV7() } },
  { path: `referrals/${REFERRAL}/refuse`, body: { idempotencyKey: uuidV7(), reason: `Abuse` } },
  { path: `referrals/${REFERRAL}/revoke`, body: { idempotencyKey: uuidV7(), reason: `Abuse` } },
]
