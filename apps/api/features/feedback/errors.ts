import type { FeedbackErrorCode } from "@domain/feedback"
import type { ErrorDefinition } from "../../services/error-response.ts"

/** The HTTP status and default message for each feedback domain error. */
export const FEEDBACK_ERROR_DEFINITIONS: Record<FeedbackErrorCode, ErrorDefinition> = {
  INVALID_REQUEST: { status: 400, message: `Request is invalid` },
  FEEDBACK_NOT_FOUND: { status: 404, message: `This feedback does not exist` },
  FEEDBACK_RATE_LIMITED: { status: 429, message: `Too much feedback sent. Try again later` },
  FEEDBACK_NO_ADDRESS: { status: 409, message: `The sender has no proven email address` },
  FEEDBACK_REPLY_ID_TAKEN: { status: 409, message: `This reply id is already in use` },
}
