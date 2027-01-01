import type { Context } from "hono"
import { TagError, type TagErrorCode, TagVersionConflictError } from "@domain/tags"
import { AccessError } from "@domain/identity"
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

export type TagFeatureErrorCode =
  | TagErrorCode
  | "AUTH_REQUIRED"
  | IdempotencyReason
  | "INTERNAL_ERROR"
  | "MFA_REQUIRED"
  | "VIEW_ONLY"

/** A refusal the REST route makes itself, before anything is dispatched. */
export class TagFeatureError extends Error {
  constructor(
    public readonly code: TagFeatureErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "TagFeatureError"
  }
}

/** The HTTP status and default message for each tag domain error. */
export const TAG_ERROR_DEFINITIONS: Record<TagErrorCode, ErrorDefinition> = {
  GROUP_NOT_FOUND: { status: 404, message: "Group not found" },
  ID_ALREADY_EXISTS: { status: 409, message: "Tag id is already in use" },
  INVALID_REQUEST: { status: 400, message: "Request is invalid" },
  ROLE_INSUFFICIENT: { status: 403, message: "Only an editor can change tags" },
  TAG_LIMIT_REACHED: { status: 409, message: "The group cannot hold more tags" },
  TAG_NAME_TAKEN: { status: 409, message: "A tag with this name exists" },
  TAG_NOT_FOUND: { status: 404, message: "Tag not found" },
  VERSION_CONFLICT: { status: 409, message: "The tag was changed by someone else" },
}

const ERROR_DEFINITIONS: Record<TagFeatureErrorCode, ErrorDefinition> = {
  ...TAG_ERROR_DEFINITIONS,
  ...IDEMPOTENCY_ERROR_DEFINITIONS,
  AUTH_REQUIRED: { status: 401, message: "Authentication required" },
  INTERNAL_ERROR: { status: 500, message: "Internal server error" },
  MFA_REQUIRED: { status: 401, message: "Complete MFA to access tags" },
  VIEW_ONLY: { status: 403, message: VIEW_ONLY_MESSAGE },
}

/**
 * The JSON error of the tag routes: the session's list and the token API's (`token-resource.ts`),
 * whose writes take an `Idempotency-Key`. A version conflict also carries `currentVersion`.
 */
export function tagErrorResponse(c: Context<APIContext>, error: unknown): Response {
  const busy = groupBusyResponse(c, error)
  if (busy) return busy
  const code: TagFeatureErrorCode =
    error instanceof TagFeatureError || error instanceof TagError || error instanceof AccessError
      ? error.code
      : error instanceof IdempotencyError
      ? idempotencyReason(error) ?? "INTERNAL_ERROR"
      : "INTERNAL_ERROR"
  const definition = ERROR_DEFINITIONS[code]
  const message = error instanceof TagFeatureError && error.code === "INVALID_REQUEST"
    ? error.message || definition.message
    : definition.message
  return errorResponse(c, codeForStatus(definition.status), {
    message,
    reason: code,
    status: definition.status,
    fields: fieldsOf(error),
    details: error instanceof TagVersionConflictError
      ? { currentVersion: error.currentVersion }
      : undefined,
  })
}
