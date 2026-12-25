import { type } from "arktype"
import { hasUnstorableTextCharacters } from "@spy4x/platform/universal/text"
import type { FieldError, FieldErrors } from "@spy4x/validation"

/**
 * In-app feedback: what a signed-in person sends from the app with "Send feedback" or the
 * `f` key, and what an operator reads and marks done in the admin app. This module holds the
 * limits, the stored and listed shapes, the request schemas, the errors and the audit kinds. The
 * SQL is `libs/server/feedback/`; the send is the `feedback.send` operation of the API.
 *
 * @module
 */

// #region Limits
// Each matches its column in migration `2027_01_26_0002_feedback.sql`.

/** The longest message, counted in characters after trimming, as Postgres counts them. */
export const FEEDBACK_MESSAGE_MAX_LENGTH = 2000

/** The longest page path a send names. */
export const FEEDBACK_PAGE_MAX_LENGTH = 300

/** How many sends one person makes in a day; more is a script, not a person. */
export const FEEDBACK_DAILY_MAX = 20

/** How many items one page of the admin list holds. */
export const ADMIN_FEEDBACK_PAGE_SIZE = 25

// #endregion

// #region Shapes

/** Which part of the admin list: not yet handled, or marked done. */
export type FeedbackStatus = `new` | `done`

/** What the sender's checked send stores. */
export interface FeedbackFields {
  /** Trimmed, 1 to {@link FEEDBACK_MESSAGE_MAX_LENGTH} characters. */
  message: string
  /** 1 to 5, or `null` for none. */
  rating: number | null
  /** The sender agreed to be quoted on the website. */
  mayQuote: boolean
  /** The app's path it was sent from, such as `/notes`: no query, no hash. */
  page: string
}

/** One item as the admin app lists it. */
export interface AdminFeedbackItem extends FeedbackFields {
  id: string
  createdAt: string
  /** When an operator marked it done; `null` while it is new. */
  doneAt: string | null
  /** Who sent it: their name, or `null` for none set, and the address they sign in with. */
  sender: { id: number; name: string | null; email: string | null }
}

/** The answer of `GET /api/admin/feedback`: one page of one status, newest first. */
export interface AdminFeedbackListResponse {
  items: AdminFeedbackItem[]
  status: FeedbackStatus
  page: number
  pageSize: number
  total: number
}

/** The answer of `feedback.send`: the stored item's id. */
export interface FeedbackSendResult {
  id: string
}

// #endregion

// #region Errors

export type FeedbackErrorCode = `INVALID_REQUEST` | `FEEDBACK_NOT_FOUND` | `FEEDBACK_RATE_LIMITED`

/** The fields of the send form, as named in the request. */
export type FeedbackField = `message` | `rating` | `mayQuote` | `page`

/** A refused feedback request, with the field it is about when there is one. */
export class FeedbackError extends Error {
  constructor(
    public readonly code: FeedbackErrorCode,
    message: string,
    public readonly field: FeedbackField | null = null,
    /** Why `field` failed, by code, so a screen says it in the person's language. */
    failed?: FieldError,
  ) {
    super(message)
    this.name = `FeedbackError`
    if (field !== null && failed) this.fields = { [field]: failed }
  }

  /** {@link field} and why it failed, as the API's `fields` names them; absent for none. */
  readonly fields?: FieldErrors
}

// #endregion

// #region Request schemas

/** A page path: starts with `/`, no query and no hash. */
const PAGE_PATTERN = /^\/[^?#]*$/

/**
 * `feedback.send`'s payload. The message is checked once trimmed ({@link parseFeedback}); its cap
 * here only bounds the work. Any other key, such as a `userId`, is dropped: the sender is always
 * the session's person.
 */
export const feedbackSendSchema = type({
  message: `string <= ${FEEDBACK_MESSAGE_MAX_LENGTH * 4}`,
  "rating?": `1 <= number.integer <= 5 | null`,
  "mayQuote?": `boolean`,
  page: type(`string <= ${FEEDBACK_PAGE_MAX_LENGTH}`).and(PAGE_PATTERN),
  "+": `delete`,
})
export type FeedbackSendRequest = typeof feedbackSendSchema.infer

/** The admin list's query: `?status=new&page=2`, both optional. */
export const adminFeedbackQuerySchema = type({
  "status?": `"new" | "done"`,
  "page?": /^[1-9]\d{0,5}$/,
  "+": `reject`,
})

// #endregion

// #region Validation

/** Keep invitation credentials out of the request, the admin list and the sender's export. */
export function feedbackPage(page: string): string {
  return /^\/invite\//i.test(page) ? `/invite/:token` : page.split(/[?#]/, 1)[0]
}

/**
 * The send's fields as stored: the message trimmed, the rating `null` and the consent `false` when
 * left out. Throws {@link FeedbackError} on `message` when it is empty, longer than
 * {@link FEEDBACK_MESSAGE_MAX_LENGTH} characters or holds a character Postgres cannot store, and
 * on `page` for such a character.
 */
export function parseFeedback(input: FeedbackSendRequest): FeedbackFields {
  const message = input.message.trim()
  if (message === ``) {
    throw new FeedbackError(`INVALID_REQUEST`, `Write your feedback.`, `message`, {
      code: `required`,
    })
  }
  if (Array.from(message).length > FEEDBACK_MESSAGE_MAX_LENGTH) {
    throw new FeedbackError(
      `INVALID_REQUEST`,
      `Keep your feedback to ${FEEDBACK_MESSAGE_MAX_LENGTH} characters.`,
      `message`,
      { code: `maxLength`, values: { rule: FEEDBACK_MESSAGE_MAX_LENGTH } },
    )
  }
  for (const field of [`message`, `page`] as const) {
    const value = field === `message` ? message : input.page
    if (hasUnstorableTextCharacters(value)) {
      throw new FeedbackError(
        `INVALID_REQUEST`,
        `Remove the NUL or broken character from this field.`,
        field,
        { code: `unstorableCharacters` },
      )
    }
  }
  return {
    message,
    rating: input.rating ?? null,
    mayQuote: input.mayQuote ?? false,
    page: feedbackPage(input.page),
  }
}

// #endregion

// #region Audit
// Every operator change writes one `audit_events` row on the operator, with the item as its
// entity; the audit log names them (`@ui/admin-audit-screen.tsx`).

/** The `audit_events.entity_type` of a feedback item. */
export const FEEDBACK_ENTITY = `feedback`

/** The `audit_events.event_kind` of each operator change. */
export const FEEDBACK_AUDIT_KINDS = {
  markedDone: `feedback.marked_done`,
  markedNew: `feedback.marked_new`,
} as const

// #endregion
