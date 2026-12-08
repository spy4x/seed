import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  OperatorTokenError,
  type OperatorTokenErrorCode,
  parseOperatorTokenCreate,
} from "@domain/operator-tokens"
import type { APIContext } from "../../_types.ts"
import type { OperatorTokens } from "../../services/operator-tokens.ts"
import { readFeatureJson } from "../../services/json-body.ts"
import { PasswordLockedError, passwordLockedMessage } from "../../services/password-locked.ts"
import {
  codeForStatus,
  errorResponse,
  unhandledErrorResponse,
} from "../../services/error-response.ts"

/** What the operator token routes need. */
export interface AdminOperatorTokensRouteDependencies {
  limit: MiddlewareHandler<APIContext>
  /** The stricter limit of a step that checks the password. */
  passwordLimit: MiddlewareHandler<APIContext>
  tokens: Pick<OperatorTokens, `list` | `create` | `revoke`>
}

/** The status of each refusal. */
export const OPERATOR_TOKEN_STATUS: Record<OperatorTokenErrorCode, ContentfulStatusCode> = {
  INVALID_REQUEST: 400,
  PASSWORD_INVALID: 400,
  ROLE_TOO_HIGH: 403,
  TOKEN_NOT_FOUND: 404,
  TOKEN_ALREADY_REVOKED: 409,
}

function operatorTokenErrorResponse(c: Context, error: unknown): Response {
  if (!(error instanceof OperatorTokenError)) return unhandledErrorResponse(c, error)
  const status = OPERATOR_TOKEN_STATUS[error.code]
  return errorResponse(c, codeForStatus(status), {
    message: error.message,
    reason: error.code,
    status,
    fields: error.fields,
  })
}

/**
 * The operator tokens (docs/operator-access.md, "Operator tokens"), a module of the operator area,
 * so behind its session gate, second factor and demo guard. Any operator may list and revoke any
 * token: a revoke only takes access away.
 *
 * - `GET /operator-tokens` lists every live token, never a secret or a hash.
 * - `POST /operator-tokens` creates one: `{ name, role, access, expiresInDays, password }` → 201
 *   `{ token, secret }`, the only answer that ever carries the secret. A role above the caller's
 *   own answers 403 `ROLE_TOO_HIGH`.
 * - `DELETE /operator-tokens/:id` revokes one → 204.
 */
export function createAdminOperatorTokensRoute(
  dependencies: AdminOperatorTokensRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>()
    .onError((error, c) => {
      // Too many wrong passwords at the signed-in steps: the lock they all share runs.
      if (error instanceof PasswordLockedError) {
        c.header(`Retry-After`, String(Math.ceil(error.retryAfterMs / 1000)))
        return errorResponse(c, `rate_limited`, {
          message: passwordLockedMessage(error.retryAfterMs),
          reason: `PASSWORD_LOCKED`,
        })
      }
      return operatorTokenErrorResponse(c, error)
    })
    .get(`/operator-tokens`, dependencies.limit, async (c) => {
      return c.json({ tokens: await dependencies.tokens.list() })
    })
    .post(`/operator-tokens`, dependencies.limit, dependencies.passwordLimit, async (c) => {
      const body = await readFeatureJson(
        c,
        (message) => new OperatorTokenError(`INVALID_REQUEST`, message),
      )
      const request = parseOperatorTokenCreate(body)
      const created = await dependencies.tokens.create(c, c.get(`auth`)!.user.id, request)
      c.header(`Cache-Control`, `no-store`)
      return c.json(created, 201)
    })
    .delete(`/operator-tokens/:id`, dependencies.limit, async (c) => {
      const id = c.req.param(`id`)
      if (!isUuid(id)) throw new OperatorTokenError(`TOKEN_NOT_FOUND`, `Operator token not found`)
      await dependencies.tokens.revoke(c, c.get(`auth`)!.user.id, id.toLowerCase())
      return c.body(null, 204)
    })
}
