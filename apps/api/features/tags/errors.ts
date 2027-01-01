import type { Context } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { TagError, type TagErrorCode, TagVersionConflictError } from "@domain/tags"
import { AccessError } from "@domain/identity"
import { IdempotencyError } from "@spy4x/server/idempotency"
import type { APIContext } from "../../_types.ts"
import {
  codeForStatus,
  errorResponse,
  fieldsOf,
  groupBusyResponse,
  VIEW_ONLY_MESSAGE,
} from "../../services/error-response.ts"

export type TagFeatureErrorCode =
  | TagErrorCode
  | "AUTH_REQUIRED"
  | "IDEMPOTENCY_IN_PROGRESS"
  | "IDEMPOTENCY_KEY_INVALID"
  | "IDEMPOTENCY_KEY_REUSED"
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

interface ErrorDefinition {
  status: ContentfulStatusCode
  message: string
}

const ERROR_DEFINITIONS: Record<TagFeatureErrorCode, ErrorDefinition> = {
  AUTH_REQUIRED: { status: 401, message: "Authentication required" },
  GROUP_NOT_FOUND: { status: 404, message: "Group not found" },
  ID_ALREADY_EXISTS: { status: 409, message: "Tag id is already in use" },
  IDEMPOTENCY_IN_PROGRESS: {
    status: 409,
    message: "The first request with this idempotency key is still running",
  },
  IDEMPOTENCY_KEY_INVALID: { status: 400, message: "Idempotency key is invalid" },
  IDEMPOTENCY_KEY_REUSED: {
    status: 422,
    message: "Idempotency key was already used for a different request",
  },
  INTERNAL_ERROR: { status: 500, message: "Internal server error" },
  INVALID_REQUEST: { status: 400, message: "Request is invalid" },
  MFA_REQUIRED: { status: 401, message: "Complete MFA to access tags" },
  VIEW_ONLY: { status: 403, message: VIEW_ONLY_MESSAGE },
  ROLE_INSUFFICIENT: { status: 403, message: "Only an editor can change tags" },
  TAG_LIMIT_REACHED: { status: 409, message: "The group cannot hold more tags" },
  TAG_NAME_TAKEN: { status: 409, message: "A tag with this name exists" },
  TAG_NOT_FOUND: { status: 404, message: "Tag not found" },
  VERSION_CONFLICT: { status: 409, message: "The tag was changed by someone else" },
}

const IDEMPOTENCY_CODES: Record<IdempotencyError["code"], TagFeatureErrorCode> = {
  INVALID_KEY: "IDEMPOTENCY_KEY_INVALID",
  KEY_REUSED: "IDEMPOTENCY_KEY_REUSED",
  IN_PROGRESS: "IDEMPOTENCY_IN_PROGRESS",
  INVALID_COMMAND: "INTERNAL_ERROR",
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
      ? IDEMPOTENCY_CODES[error.code]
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
