import type { PictureErrorCode } from "@domain/identity"
import type { ErrorDefinition } from "../../services/error-response.ts"

/** The HTTP status and default message for each profile picture domain error. */
export const PICTURE_ERROR_DEFINITIONS: Record<PictureErrorCode, ErrorDefinition> = {
  FILE_CONTENT: { status: 400, message: `File content is invalid` },
  FILE_MISSING: { status: 400, message: `File is missing` },
  FILE_TOO_LARGE: { status: 400, message: `File is too large` },
  FILE_TYPE: { status: 400, message: `File type is not supported` },
  INVALID_REQUEST: { status: 400, message: `Request is invalid` },
  PICTURE_NOT_FOUND: { status: 404, message: `Picture not found` },
  UPLOADS_PENDING: { status: 409, message: `Too many uploads are already pending` },
  UPLOAD_BUDGET: { status: 429, message: `Too many uploads. Try again later` },
  UPLOAD_NOT_FOUND: { status: 404, message: `Upload not found` },
}
