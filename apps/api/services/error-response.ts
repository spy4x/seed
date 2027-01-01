import type { Context, MiddlewareHandler } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { HTTPException } from "hono/http-exception"
import type { ArkErrors } from "arktype"
import { CALL_ERROR_STATUS } from "@spy4x/realtime/operations"
import { isRecord } from "@spy4x/platform/universal/is-record"
import { type FieldErrors, fieldErrors } from "@spy4x/validation"
import type { IdempotencyError } from "@spy4x/server/idempotency"
import type { ApiErrorBody, ErrorCode, ErrorReason } from "@domain/errors"
import { AccessError, guestRefusal, GuestRefusalError } from "@domain/identity"
import { GroupBusyError } from "@domain/groups"
import { FilesOffError } from "@server/files/files.ts"

/** The demo cannot keep a new account until its reset has finished. */
export class DemoResetError extends Error {}

/** The HTTP status and default English sentence for one error reason. */
export interface ErrorDefinition {
  status: ContentfulStatusCode
  message: string
}

/** The REST and socket reason names for client-fixable idempotency refusals. */
export type IdempotencyReason =
  | `IDEMPOTENCY_IN_PROGRESS`
  | `IDEMPOTENCY_KEY_INVALID`
  | `IDEMPOTENCY_KEY_REUSED`

/** Shared HTTP status and message for each client-fixable idempotency refusal. */
export const IDEMPOTENCY_ERROR_DEFINITIONS: Record<IdempotencyReason, ErrorDefinition> = {
  IDEMPOTENCY_IN_PROGRESS: {
    status: 409,
    message: `The first request with this idempotency key is still running`,
  },
  IDEMPOTENCY_KEY_INVALID: { status: 400, message: `Idempotency key is invalid` },
  IDEMPOTENCY_KEY_REUSED: {
    status: 422,
    message: `Idempotency key was already used for a different request`,
  },
}

/** Maps `@spy4x/server/idempotency` error codes to their API reason names. */
export const IDEMPOTENCY_REASONS: Record<
  Exclude<IdempotencyError[`code`], `INVALID_COMMAND`>,
  IdempotencyReason
> = {
  INVALID_KEY: `IDEMPOTENCY_KEY_INVALID`,
  KEY_REUSED: `IDEMPOTENCY_KEY_REUSED`,
  IN_PROGRESS: `IDEMPOTENCY_IN_PROGRESS`,
}

/**
 * Returns the API reason for an {@link IdempotencyError}, or `null` for `INVALID_COMMAND`
 * (a server bug that must be answered as an internal error).
 */
export function idempotencyReason(error: IdempotencyError): IdempotencyReason | null {
  return error.code === `INVALID_COMMAND` ? null : IDEMPOTENCY_REASONS[error.code]
}

/** What an error answer says besides its code. */
export interface ErrorResponseOptions {
  /** The English sentence a screen shows until it translates `reason ?? code`. */
  message: string
  /** The feature's finer name for the refusal. */
  reason?: ErrorReason
  /** Each failed field's code and rule, keyed by path. */
  fields?: FieldErrors
  /** Structured, JSON-safe detail a client acts on, such as the plan a refusal names. */
  details?: unknown
  /** The HTTP status, when it is not the one the code stands for (`CALL_ERROR_STATUS`). */
  status?: ContentfulStatusCode
}

/** The JSON body of an error answer, with the request's id when the request log gave it one. */
export function errorBody(
  c: Context,
  code: ErrorCode,
  options: ErrorResponseOptions,
): ApiErrorBody {
  const { message, reason, fields, details } = options
  const requestId = (c as Context<{ Variables: { requestId?: string } }>).get(`requestId`)
  return {
    error: {
      code,
      message,
      ...(reason !== undefined ? { reason } : {}),
      ...(fields !== undefined ? { fields } : {}),
      ...(details !== undefined ? { details } : {}),
      ...(requestId ? { requestId } : {}),
    },
  }
}

/**
 * The one way an API route answers an error (docs/api-errors.md): `{ error: { code, message,
 * reason?, fields?, details?, requestId? } }`, with the status `code` stands for unless `status`
 * says otherwise.
 *
 * @example
 * ```ts
 * return errorResponse(c, `not_found`, { message: `Group not found`, reason: `GROUP_NOT_FOUND` })
 * ```
 */
export function errorResponse(
  c: Context,
  code: ErrorCode,
  options: ErrorResponseOptions,
): Response {
  const status = options.status ?? CALL_ERROR_STATUS[code] as ContentfulStatusCode
  return c.json(errorBody(c, code, options), status)
}

/**
 * A body a schema refused: `bad_request` with reason `validation` and every failed field. The
 * message is arktype's summary unless the route has its own sentence.
 */
export function validationResponse(
  c: Context,
  errors: ArkErrors,
  options: { message?: string; status?: ContentfulStatusCode } = {},
): Response {
  return errorResponse(c, `bad_request`, {
    message: options.message ?? errors.summary,
    reason: `validation`,
    fields: fieldErrors(errors),
    ...(options.status !== undefined ? { status: options.status } : {}),
  })
}

/** The fields a domain error carries, from a schema or the feature's own check, or `undefined`. */
export function fieldsOf(error: unknown): FieldErrors | undefined {
  const fields = (error as { fields?: FieldErrors } | null)?.fields
  return error instanceof Error && fields !== undefined ? fields : undefined
}

/** The code an HTTP status stands for, for an answer that knows only its status. */
export function codeForStatus(status: number): ErrorCode {
  switch (status) {
    case 401:
      return `unauthorized`
    case 402:
    case 403:
      return `forbidden`
    case 404:
    case 410:
      return `not_found`
    case 408:
    case 504:
      return `timeout`
    case 409:
      return `conflict`
    case 429:
      return `rate_limited`
  }
  return status >= 500 ? `internal` : `bad_request`
}

/**
 * The answer to a command the guest gate refused (`GuestRefusalError`): 403 with the guest
 * refusal. `null` for any other error, so a route's error mapper calls it first.
 */
export function guestRefusalResponse(c: Context, error: unknown): Response | null {
  if (!(error instanceof GuestRefusalError)) return null
  const { error: refusal } = guestRefusal(error.action)
  return errorResponse(c, refusal.code, refusal)
}

/** Only a timeout taking the group row is safe to report as a busy group. */
export function groupBusyResponse(c: Context, error: unknown): Response | null {
  return error instanceof GroupBusyError
    ? errorResponse(c, `timeout`, { message: error.message })
    : null
}

/** The text of a write refused to a read-only "view as" session. */
export const VIEW_ONLY_MESSAGE = `This session only views the person's account and cannot change it`

/** 403 `forbidden` with reason `VIEW_ONLY`: a write refused to a read-only "view as" session. */
export function viewOnlyResponse(c: Context): Response {
  return errorResponse(c, `forbidden`, { message: VIEW_ONLY_MESSAGE, reason: `VIEW_ONLY` })
}

/** The text of an answer to an error no route handled: it names nothing about the failure. */
export const UNEXPECTED_ERROR_MESSAGE = `Request failed`

/**
 * The app's last word on an error, in the one shape: an `HTTPException` (a body too large, not
 * JSON, or too slow) keeps its status, message and headers; a call that needed the file store while
 * files are off (`FilesOffError`) is `conflict` with reason `FILES_OFF`, since asking again will
 * not help; a guest's refused command is 403 ({@link guestRefusalResponse}); a command refused to a
 * "view as" session is `forbidden` with reason `VIEW_ONLY`; anything else is `internal` with a
 * sentence that says nothing about the failure.
 */
export function unhandledErrorResponse(c: Context, error: unknown): Response {
  if (error instanceof DemoResetError) {
    return errorResponse(c, `internal`, {
      message: `The demo is resetting. Try again in a minute.`,
      status: 503,
    })
  }
  const refusedGuest = guestRefusalResponse(c, error)
  if (refusedGuest) return refusedGuest
  if (error instanceof AccessError && error.code === `VIEW_ONLY`) return viewOnlyResponse(c)
  if (error instanceof FilesOffError) {
    return errorResponse(c, `conflict`, { message: error.message, reason: error.code })
  }
  if (!(error instanceof HTTPException)) {
    return errorResponse(c, `internal`, { message: UNEXPECTED_ERROR_MESSAGE })
  }
  const response = errorResponse(c, codeForStatus(error.status), {
    message: error.message || UNEXPECTED_ERROR_MESSAGE,
    status: error.status,
  })
  // The library asks to close the connection after a body too large; keep that.
  const connection = error.getResponse().headers.get(`connection`)
  if (connection) response.headers.set(`connection`, connection)
  return response
}

/**
 * Turns the `{ error: "…" }` refusals of the shared libraries' middleware (the session guards,
 * the `Origin` checks, the proxy check, the rate limits) into the one error body, keeping their
 * status, message and headers such as `Retry-After`. It looks only at an answer of 400 or more
 * that is JSON, so a success costs nothing. The app's own routes answer with
 * {@link errorResponse} and never need it. An OAuth error (`error_description`, RFC 6749) stays as
 * it is: the client reads that shape.
 */
export const libraryRefusals: MiddlewareHandler = async (c, next) => {
  await next()
  const { status, headers } = c.res
  if (status < 400 || !headers.get(`content-type`)?.startsWith(`application/json`)) return
  const body: unknown = await c.res.clone().json().catch(() => undefined)
  if (!isRecord(body) || typeof body.error !== `string` || `error_description` in body) return
  const message = body.error
  // Setting `c.res` keeps the old answer's headers on the new one.
  c.res = errorResponse(c, codeForStatus(status), {
    message,
    status: status as ContentfulStatusCode,
  })
}
