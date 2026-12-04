import { Hono } from "hono"
import type { Context, ErrorHandler, MiddlewareHandler } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { bearerTokenFromHeaders } from "@spy4x/server/http/bearer-auth"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { ApiTokenAccess, ApiTokenError, type ApiTokenErrorCode } from "@domain/api-tokens"
import type { Actor } from "@domain/identity"
import type { LiveApiToken } from "@server/api-tokens/api-tokens.ts"
import type { APIContext } from "../_types.ts"
import type { MessageConstructor, TokenNeed } from "../cqrs/token-scope.ts"
import { codeForStatus, errorResponse, unhandledErrorResponse } from "../services/error-response.ts"

/** The context of a token request: the token that `authenticate` accepted. */
export interface TokenApiContext {
  Variables: APIContext["Variables"] & { apiToken: LiveApiToken }
}

/** What a resource's routes dispatch through. */
export interface TokenApiBuses {
  commandBus: Pick<CommandBus, `execute`>
  queryBus: Pick<QueryBus, `execute`>
}

/**
 * One part of the token API: the notes, or a product's own records (docs/token-api.md, "Adding
 * routes for a product"). The list of them is `features/token-api-resources.ts`.
 */
export interface TokenApiResource {
  /**
   * The messages its routes dispatch, and what each needs of a token. The session gate refuses a
   * token every message no resource names (`cqrs/token-scope.ts`).
   */
  messages: ReadonlyMap<MessageConstructor, TokenNeed>
  /**
   * Its routes, relative to `/api/v1`. They run after the token is accepted; read its actor with
   * {@link tokenActorOf}. Set no `onError`: {@link TokenApiResource.errorResponse} is the place.
   */
  routes(buses: TokenApiBuses): Hono<TokenApiContext>
  /** Answers an error of its routes that is not a token refusal. */
  errorResponse(c: Context<TokenApiContext>, error: unknown): Response
}

export interface TokenApiDependencies extends TokenApiBuses {
  /** The live token a request presents, or `null`. Reads the database on every call. */
  authenticate(c: Context, presented: string | undefined): Promise<LiveApiToken | null>
  /** Audits that a live token was refused for its scope, within the audit budget. Never throws. */
  auditRefusal(c: Context, tokenId: string, reason: "scope"): Promise<void>
  /**
   * Spent per client address only by a request without a live token, so guessing costs a budget
   * and a live token never meets it. See {@link refuseWithoutToken}.
   */
  limitByIp: MiddlewareHandler<TokenApiContext>
  /**
   * Spent per token right after it is accepted, by every request it makes, refused or not: each
   * token has a budget of its own.
   */
  limitByToken: MiddlewareHandler<TokenApiContext>
}

const TOKEN_ERRORS: Record<ApiTokenErrorCode, { status: ContentfulStatusCode; message: string }> = {
  INVALID_REQUEST: { status: 400, message: "Request is invalid" },
  PASSWORD_INVALID: { status: 400, message: "The password is incorrect" },
  GROUP_NOT_FOUND: { status: 404, message: "Group not found" },
  TOKEN_NOT_FOUND: { status: 404, message: "Token not found" },
  TOO_MANY_TOKENS: { status: 409, message: "Too many tokens" },
  TOKEN_INVALID: { status: 401, message: "The API token is missing, revoked or expired" },
  TOKEN_SCOPE: { status: 403, message: "This API token cannot do that" },
}

/**
 * The API for personal tokens, mounted at `/api/v1` whatever `NOTES` says: the only routes that
 * accept one, and the only thing they accept. A session cookie is ignored here, and a token is
 * ignored everywhere else, so a token can never reach an account action (password, address,
 * deletion, sessions, tokens). Send it as `Authorization: Bearer tpl_…`.
 *
 * This is the shell; its routes come from `resources` (`features/token-api-resources.ts`), and a
 * path none of them serves answers 404 to a live token. Each request dispatches the same messages
 * the SPA's do, with an actor that carries the token's scope. The session gate refuses another
 * group, a write from a read-only token and every message no resource names; the handlers refuse
 * what the owner's role does not allow. A missing, revoked or expired token gets 401
 * `TOKEN_INVALID`, the scope 403 `TOKEN_SCOPE`. A refusal of a token that has an owner (revoked,
 * expired, or out of its scope) is audited, a few rows an hour per token at most. Any other error
 * is answered by the resource whose route threw it.
 *
 * The token is read first. A request without a live token spends its address's budget
 * (`limitByIp`) and gets 429 once that is spent; a live token spends only its own (`limitByToken`),
 * so strangers behind the same address as the owner, or a proxy that gives everyone one address,
 * never lock the owner's token out (spy4x/seed#1053).
 * No origin check: the browser never attaches the header on its own, so another site cannot make
 * it send one.
 */
export function createTokenApiRoute(
  dependencies: TokenApiDependencies,
  resources: readonly TokenApiResource[],
): Hono<TokenApiContext> {
  const onError = (
    otherwise: (c: Context<TokenApiContext>, error: unknown) => Response,
  ): ErrorHandler<TokenApiContext> =>
  async (error, c) => {
    const token = c.get("apiToken")
    if (token && error instanceof ApiTokenError && error.code === "TOKEN_SCOPE") {
      await dependencies.auditRefusal(c, token.id, "scope")
    }
    return error instanceof ApiTokenError ? tokenErrorResponse(c, error) : otherwise(c, error)
  }
  const app = new Hono<TokenApiContext>()
    .onError(onError(unhandledErrorResponse))
    .use(async (c, next) => {
      const token = await dependencies.authenticate(c, bearerTokenFromHeaders(c.req.raw.headers))
      if (!token) {
        return await refuseWithoutToken(c, dependencies.limitByIp, () => {
          c.header("WWW-Authenticate", `Bearer realm="api"`)
          return tokenErrorResponse(c, new ApiTokenError("TOKEN_INVALID", "No live token"))
        })
      }
      c.set("apiToken", token)
      return await next()
    })
    .use(dependencies.limitByToken)
  for (const resource of resources) {
    // A Hono app's own `onError` answers for the routes it mounts: each resource's errors are its.
    app.route(
      "/",
      new Hono<TokenApiContext>()
        .onError(onError(resource.errorResponse))
        .route("/", resource.routes(dependencies)),
    )
  }
  return app
}

/**
 * Answers a request that presents no live token: it spends the client address's refusal budget
 * (`limitByIp`) and gets `refusal()`, or 429 with `Retry-After` once that budget is spent. The
 * limit runs here, after the lookup, so only such requests spend it; `refusal` is its `next`.
 */
export async function refuseWithoutToken(
  c: Context<TokenApiContext>,
  limitByIp: MiddlewareHandler<TokenApiContext>,
  refusal: () => Response,
): Promise<Response> {
  const limited = await limitByIp(c, () => {
    c.res = refusal()
    return Promise.resolve()
  })
  return limited ?? c.res
}

/**
 * The actor of a token request: the owner, acting through the token. The token stands in for the
 * second factor, as the session that created it had passed it; what it may do is `token`.
 */
export function actorFromApiToken(token: LiveApiToken): Actor {
  return {
    userId: token.userId,
    userMfa: token.userMfa,
    sessionSecondFactor: SecondFactorStatus.Completed,
    token: {
      tokenId: token.id,
      groupId: token.groupId,
      canWrite: token.access === ApiTokenAccess.WRITE,
    },
  }
}

/** The actor of the token request `c`: what a resource's route dispatches with. */
export function tokenActorOf(c: Context<TokenApiContext>): Actor {
  return actorFromApiToken(c.get("apiToken"))
}

/** A token refusal in its own words. */
function tokenErrorResponse(c: Context<TokenApiContext>, error: ApiTokenError): Response {
  const definition = TOKEN_ERRORS[error.code]
  return errorResponse(c, codeForStatus(definition.status), {
    message: definition.message,
    reason: error.code,
    status: definition.status,
    fields: error.fields,
  })
}
