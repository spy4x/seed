import type { AttachmentErrorCode } from "@domain/attachments"
import type { ErrorDefinition } from "../../services/error-response.ts"

/** The HTTP status and default message for each attachment domain error. */
export const ATTACHMENT_ERROR_DEFINITIONS: Record<AttachmentErrorCode, ErrorDefinition> = {
  ATTACHMENT_NOT_FOUND: { status: 404, message: `Attachment not found` },
  FILE_CONTENT: { status: 400, message: `File content is invalid` },
  FILE_MISSING: { status: 400, message: `File is missing` },
  FILE_TOO_LARGE: { status: 400, message: `File is too large` },
  FILE_TYPE: { status: 400, message: `File type is not supported` },
  INVALID_REQUEST: { status: 400, message: `Request is invalid` },
  RECORD_FULL: { status: 409, message: `This record has reached its attachment limit` },
  UPLOADS_PENDING: { status: 409, message: `Too many uploads are already pending` },
  UPLOAD_BUDGET: { status: 429, message: `Too many uploads. Try again later` },
  UPLOAD_NOT_FOUND: { status: 404, message: `Upload not found` },
}
