import type { Context } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { PlanError, type PlanErrorCode, toPlanRefusal } from "@domain/billing"
import { ImportError, type ImportErrorCode } from "@domain/imports"
import { GroupError } from "@domain/groups"
import { AccessError } from "@domain/identity"
import type { APIContext } from "../../_types.ts"
import {
  codeForStatus,
  errorResponse,
  fieldsOf,
  groupBusyResponse,
  guestRefusalResponse,
  VIEW_ONLY_MESSAGE,
} from "../../services/error-response.ts"

export type ImportFeatureErrorCode =
  | ImportErrorCode
  | PlanErrorCode
  | "AUTH_REQUIRED"
  | "INTERNAL_ERROR"
  | "MFA_REQUIRED"
  | "VIEW_ONLY"
  | "REQUEST_ORIGIN_INVALID"

/** A refusal the REST route makes itself, before anything is dispatched. */
export class ImportFeatureError extends Error {
  constructor(
    public readonly code: ImportFeatureErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "ImportFeatureError"
  }
}

interface ErrorDefinition {
  status: ContentfulStatusCode
  message: string
}

const ERROR_DEFINITIONS: Record<ImportFeatureErrorCode, ErrorDefinition> = {
  AUTH_REQUIRED: { status: 401, message: "Authentication required" },
  GROUP_NOT_FOUND: { status: 404, message: "Group not found" },
  IMPORT_REFUSED: { status: 422, message: "The file cannot be imported" },
  IMPORT_BUSY: { status: 429, message: "The import is busy. Try again in a moment." },
  UPLOADS_PENDING: { status: 409, message: "Too many imports are waiting" },
  UPLOAD_NOT_FOUND: { status: 404, message: "Upload not found. Upload the file again" },
  IMPORT_UPLOAD_INCOMPLETE: {
    status: 409,
    message: "Not every part of the file has arrived. Send the missing parts",
  },
  FILE_TOO_LARGE: { status: 413, message: "The file is too large" },
  ITEM_NOT_FOUND: { status: 404, message: "Import not found" },
  VERSION_CONFLICT: { status: 409, message: "The import cannot take this step now" },
  INTERNAL_ERROR: { status: 500, message: "Internal server error" },
  INVALID_REQUEST: { status: 400, message: "Request is invalid" },
  PLAN_FEATURE_MISSING: { status: 402, message: "The group's plan does not include this" },
  PLAN_LIMIT_REACHED: { status: 402, message: "The group has reached its plan's limit" },
  MFA_REQUIRED: { status: 401, message: "Complete MFA to import" },
  VIEW_ONLY: { status: 403, message: VIEW_ONLY_MESSAGE },
  REQUEST_ORIGIN_INVALID: { status: 403, message: "Request origin is invalid" },
  ROLE_INSUFFICIENT: { status: 403, message: "Your role cannot import these records" },
}

/**
 * The JSON error of the import route. An `ImportError` keeps its own message, which says in words
 * what to change ("Choose the column that holds Title"); any other refusal gets its code's. A plan's
 * refusal also carries the limit it met, for the client's notice.
 */
export function importErrorResponse(c: Context<APIContext>, caught: unknown): Response {
  // The storage of a file sent in parts is shared with group files and refuses in their error.
  const error = caught instanceof GroupError && caught.code in ERROR_DEFINITIONS
    ? new ImportError(caught.code as ImportErrorCode, caught.message)
    : caught
  const busy = groupBusyResponse(c, error)
  if (busy) return busy
  const refusedGuest = guestRefusalResponse(c, error)
  if (refusedGuest) return refusedGuest
  const code: ImportFeatureErrorCode = error instanceof ImportFeatureError ||
      error instanceof ImportError || error instanceof AccessError || error instanceof PlanError
    ? error.code
    : "INTERNAL_ERROR"
  const definition = ERROR_DEFINITIONS[code]
  if (code === "IMPORT_BUSY") c.header(`Retry-After`, `1`)
  return errorResponse(c, codeForStatus(definition.status), {
    message: error instanceof ImportError ? error.message : definition.message,
    reason: code,
    status: definition.status,
    fields: fieldsOf(error),
    details: error instanceof PlanError ? toPlanRefusal(error) : undefined,
  })
}
