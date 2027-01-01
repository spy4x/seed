import type { Context } from "hono"
import { NoteError, type NoteErrorCode, NoteVersionConflictError } from "@domain/notes"
import { AccessError } from "@domain/identity"
import { PlanError, type PlanErrorCode, toPlanRefusal } from "@domain/billing"
import { IdempotencyError } from "@spy4x/server/idempotency"
import type { APIContext } from "../../_types.ts"
import {
  codeForStatus,
  type ErrorDefinition,
  errorResponse,
  fieldsOf,
  groupBusyResponse,
  IDEMPOTENCY_ERROR_DEFINITIONS,
  type IdempotencyReason,
  idempotencyReason,
  VIEW_ONLY_MESSAGE,
} from "../../services/error-response.ts"

export type NoteFeatureErrorCode =
  | NoteErrorCode
  | "AUTH_REQUIRED"
  | IdempotencyReason
  | "INTERNAL_ERROR"
  | "MFA_REQUIRED"
  | PlanErrorCode
  | "VIEW_ONLY"

/** A refusal the REST route makes itself, before anything is dispatched. */
export class NoteFeatureError extends Error {
  constructor(
    public readonly code: NoteFeatureErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "NoteFeatureError"
  }
}

/** The HTTP status and default message for each note domain error. */
export const NOTE_ERROR_DEFINITIONS: Record<NoteErrorCode, ErrorDefinition> = {
  GROUP_NOT_FOUND: { status: 404, message: "Group not found" },
  ID_ALREADY_EXISTS: { status: 409, message: "Note id is already in use" },
  INVALID_CURSOR: { status: 400, message: "Note list cursor is invalid" },
  INVALID_REQUEST: { status: 400, message: "Request is invalid" },
  NOTE_NOT_FOUND: { status: 404, message: "Note not found" },
  SAME_GROUP: { status: 400, message: "The notes are in that group already" },
  SEARCH_RATE_LIMITED: { status: 429, message: "Too many searches. Wait a minute" },
  SEARCH_TOO_SLOW: {
    status: 422,
    message: "The search took too long. Try fewer or different words",
  },
  ROLE_INSUFFICIENT: { status: 403, message: "Only an editor can change notes" },
  VERSION_CONFLICT: { status: 409, message: "The note was changed by someone else" },
}

const ERROR_DEFINITIONS: Record<NoteFeatureErrorCode, ErrorDefinition> = {
  ...NOTE_ERROR_DEFINITIONS,
  ...IDEMPOTENCY_ERROR_DEFINITIONS,
  AUTH_REQUIRED: { status: 401, message: "Authentication required" },
  INTERNAL_ERROR: { status: 500, message: "Internal server error" },
  PLAN_FEATURE_MISSING: { status: 402, message: "The group's plan does not include this" },
  PLAN_LIMIT_REACHED: { status: 402, message: "The group has reached its plan's limit" },
  MFA_REQUIRED: { status: 401, message: "Complete MFA to access notes" },
  VIEW_ONLY: { status: 403, message: VIEW_ONLY_MESSAGE },
}

/**
 * The JSON error of a note route. A version conflict also carries `currentVersion`, the version
 * the note is at now, so the client can reread it instead of overwriting a change it never saw.
 */
export function noteErrorResponse(c: Context<APIContext>, error: unknown): Response {
  const busy = groupBusyResponse(c, error)
  if (busy) return busy
  const code: NoteFeatureErrorCode =
    error instanceof NoteFeatureError || error instanceof NoteError ||
      error instanceof AccessError || error instanceof PlanError
      ? error.code
      : error instanceof IdempotencyError
      ? idempotencyReason(error) ?? "INTERNAL_ERROR"
      : "INTERNAL_ERROR"
  const definition = ERROR_DEFINITIONS[code]
  const message = error instanceof NoteFeatureError && error.code === "INVALID_REQUEST"
    ? error.message || definition.message
    : definition.message
  return errorResponse(c, codeForStatus(definition.status), {
    message,
    reason: code,
    status: definition.status,
    fields: fieldsOf(error),
    // A plan refusal names the feature or cap, so the client draws the upgrade prompt from it.
    details: error instanceof NoteVersionConflictError
      ? { currentVersion: error.currentVersion }
      : error instanceof PlanError
      ? toPlanRefusal(error)
      : undefined,
  })
}
