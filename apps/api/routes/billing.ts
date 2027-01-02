import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import { type } from "arktype"
import {
  BillingCheckoutCommand,
  billingCheckoutRequestSchema,
  BillingGetQuery,
  BillingPeriod,
  BillingPortalCommand,
  BillingPurchaseCommand,
  billingPurchaseRequestSchema,
  type BillingRedirect,
  BillingTrialQuery,
  BillingWithdrawCommand,
  billingWithdrawRequestSchema,
  type GroupBilling,
  PersonalBillingCheckoutCommand,
  PersonalBillingPortalCommand,
  type PersonTrial,
  type RecordedWithdrawal,
} from "@domain/billing"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import { actorFromAuth } from "../cqrs/actor.ts"
import type { APIContext } from "../_types.ts"
import { billingErrorResponse, BillingFeatureError } from "../features/billing/errors.ts"
import { readFeatureJson } from "@api/services/json-body.ts"

export interface BillingRouteDependencies {
  get(query: BillingGetQuery): Promise<{ billing: GroupBilling }>
  checkout(command: BillingCheckoutCommand): Promise<BillingRedirect>
  portal(command: BillingPortalCommand): Promise<BillingRedirect>
  purchase(command: BillingPurchaseCommand): Promise<BillingRedirect>
  withdraw(command: BillingWithdrawCommand): Promise<{ withdrawal: RecordedWithdrawal }>
  /** The origin the browser sends; see `GroupsRouteDependencies.expectedOrigin`. */
  expectedOrigin?: string
}

/**
 * A group's billing, mounted at `/api/groups/:groupId/billing`. It parses, names the actor and
 * dispatches; who may act is decided by the handlers.
 *
 * - `GET /` reads the group's plan: any member.
 * - `POST /checkout` `{ planId, period? }` answers `{ url }`, the provider's checkout page: the owner
 *   only. `period` is a `BillingPeriod`, monthly when left out.
 * - `POST /portal` answers `{ url }`, the provider's portal: the owner only.
 * - `POST /purchase` `{ productId, quantity? }` answers `{ url }`, the provider's checkout for one
 *   product bought once: the owner only. `quantity` is one when left out.
 * - `POST /withdraw` `{ contractKind, contractId, buyerName, buyerEmail }` records a 14-day
 *   withdrawal for the owner and answers `{ withdrawal }`; idempotent by
 *   `(group_id, contract_kind, contract_id)`.
 *
 * Every post needs the web app's origin and accepts an `Idempotency-Key` header.
 */
export function createBillingRoute(dependencies: BillingRouteDependencies): Hono<APIContext> {
  const requireSameOrigin = sameOriginGuard(dependencies.expectedOrigin)
  return new Hono<APIContext>()
    .onError((error, c) => billingErrorResponse(c, error))
    .use(requireAuthentication)
    .get("/", async (c) => {
      return c.json(
        await dependencies.get(new BillingGetQuery({ actor: actorOf(c), groupId: groupIdOf(c) })),
      )
    })
    .post("/checkout", requireSameOrigin, async (c) => {
      const input = billingCheckoutRequestSchema(await readJson(c))
      if (input instanceof type.errors) {
        throw new BillingFeatureError("INVALID_REQUEST", input.summary)
      }
      return c.json(
        await dependencies.checkout(
          new BillingCheckoutCommand({
            actor: actorOf(c),
            groupId: groupIdOf(c),
            planId: input.planId,
            period: input.period ?? BillingPeriod.Monthly,
            founding: input.founding,
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        ),
      )
    })
    .post("/purchase", requireSameOrigin, async (c) => {
      const input = billingPurchaseRequestSchema(await readJson(c))
      if (input instanceof type.errors) {
        throw new BillingFeatureError("INVALID_REQUEST", input.summary)
      }
      return c.json(
        await dependencies.purchase(
          new BillingPurchaseCommand({
            actor: actorOf(c),
            groupId: groupIdOf(c),
            productId: input.productId,
            quantity: input.quantity ?? 1,
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        ),
      )
    })
    .post("/portal", requireSameOrigin, async (c) => {
      return c.json(
        await dependencies.portal(
          new BillingPortalCommand({
            actor: actorOf(c),
            groupId: groupIdOf(c),
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        ),
      )
    })
    .post("/withdraw", requireSameOrigin, async (c) => {
      const input = billingWithdrawRequestSchema(await readJson(c))
      if (input instanceof type.errors) {
        throw new BillingFeatureError("INVALID_REQUEST", input.summary)
      }
      return c.json(
        await dependencies.withdraw(
          new BillingWithdrawCommand({
            actor: actorOf(c),
            groupId: groupIdOf(c),
            ...input,
          }),
        ),
      )
    })
}

/**
 * The signed-in person's own trial, mounted at `/api/billing/trial`: `GET /` answers
 * `{ trial: PersonTrial }`. The create-group page reads it to say whether a trial comes with the
 * new group; the checkout decides on its own.
 */
export function createBillingTrialRoute(
  dependencies: { trial(query: BillingTrialQuery): Promise<{ trial: PersonTrial }> },
): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError((error, c) => billingErrorResponse(c, error))
    .use(requireAuthentication)
    .get("/", async (c) => {
      return c.json(await dependencies.trial(new BillingTrialQuery({ actor: actorOf(c) })))
    })
}

export interface PersonalBillingRouteDependencies {
  checkout(command: PersonalBillingCheckoutCommand): Promise<BillingRedirect>
  portal(command: PersonalBillingPortalCommand): Promise<BillingRedirect>
  /** The origin the browser sends; see `GroupsRouteDependencies.expectedOrigin`. */
  expectedOrigin?: string
}

/**
 * The signed-in person's own plan, mounted at `/api/billing/personal`. The session alone says whose
 * plan it is: no path, body or header names another person.
 *
 * - `POST /checkout` `{ planId, period? }` answers `{ url }`, the provider's checkout page for a
 *   plan a person pays for. `period` is monthly when left out.
 * - `POST /portal` answers `{ url }`, the provider's portal for the person's own subscription.
 *
 * Every post needs the web app's origin and accepts an `Idempotency-Key` header.
 */
export function createPersonalBillingRoute(
  dependencies: PersonalBillingRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError((error, c) => billingErrorResponse(c, error))
    .use(requireAuthentication, sameOriginGuard(dependencies.expectedOrigin))
    .post("/checkout", async (c) => {
      const input = billingCheckoutRequestSchema(await readJson(c))
      if (input instanceof type.errors) {
        throw new BillingFeatureError("INVALID_REQUEST", input.summary)
      }
      return c.json(
        await dependencies.checkout(
          new PersonalBillingCheckoutCommand({
            actor: actorOf(c),
            planId: input.planId,
            period: input.period ?? BillingPeriod.Monthly,
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        ),
      )
    })
    .post("/portal", async (c) => {
      return c.json(
        await dependencies.portal(
          new PersonalBillingPortalCommand({
            actor: actorOf(c),
            idempotencyKey: c.req.header("idempotency-key"),
          }),
        ),
      )
    })
}

function sameOriginGuard(expectedOrigin: string | undefined): MiddlewareHandler<APIContext> {
  return createSameOriginMutationGuard<APIContext>({
    expectedOrigin,
    onReject: (c) =>
      billingErrorResponse(
        c,
        new BillingFeatureError("REQUEST_ORIGIN_INVALID", "Mutation origin check failed"),
      ),
  })
}

/** Authentication only; the session gate on the buses decides whether the session is strong enough. */
const requireAuthentication: MiddlewareHandler<APIContext> = async (c, next) => {
  if (!c.get("auth")) {
    return billingErrorResponse(c, new BillingFeatureError("AUTH_REQUIRED", "Missing session"))
  }
  return await next()
}

function actorOf(c: Context<APIContext>) {
  return actorFromAuth(c.get("auth")!)
}

function groupIdOf(c: Context<APIContext>): string {
  const groupId = c.req.param("groupId")
  if (!isUuid(groupId)) throw new BillingFeatureError("INVALID_REQUEST", "Group id is invalid")
  return groupId
}

async function readJson(c: Context<APIContext>): Promise<unknown> {
  return readFeatureJson(c, (message) => new BillingFeatureError("INVALID_REQUEST", message))
}
