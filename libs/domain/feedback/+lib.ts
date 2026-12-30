import { type } from "arktype"
import {
  hasUnsafeTextCharacters,
  hasUnstorableTextCharacters,
} from "@spy4x/platform/universal/text"
import { UUID_PATTERN } from "@spy4x/platform/universal/uuid"
import type { FieldError, FieldErrors } from "@spy4x/validation"

/**
 * In-app feedback: what a signed-in person sends from the app with "Send feedback" or the
 * `f` key, and what an operator reads, answers by e-mail and marks done in the admin app. This
 * module holds the limits, the stored and listed shapes, the request schemas, the errors and the
 * audit kinds. The SQL is `libs/server/feedback/`; the send is the `feedback.send` operation of the
 * API.
 *
 * @module
 */

// #region Limits
// Each matches its column in migrations `2027_01_26_0002_feedback.sql` and
// `2027_02_01_0001_feedback_replies.sql` and `2027_02_05_0001_feedback_quote_consent.sql`.

/**
 * The longest message, a person's or an operator's reply, counted in characters after trimming, as
 * Postgres counts them.
 */
export const FEEDBACK_MESSAGE_MAX_LENGTH = 2000

/** The longest name to show with a quote: a first and a last name of 50 each and the space. */
export const FEEDBACK_QUOTE_NAME_MAX_LENGTH = 101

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

/** Approved testimonials can be new or done. */
export type FeedbackFilter = FeedbackStatus | `approved`

/** What the sender's checked send stores. */
export interface FeedbackFields {
  /** Trimmed, 1 to {@link FEEDBACK_MESSAGE_MAX_LENGTH} characters. */
  message: string
  /** 1 to 5, or `null` for none. */
  rating: number | null
  /** The sender agreed to be quoted on the website. */
  mayQuote: boolean
  /** The name to show with the quote, trimmed, or `null` for none or no consent. */
  quoteName: string | null
  /** The sender's picture they agreed to show, or `null` for none or no consent. */
  quotePictureId: string | null
  /** The app's path it was sent from, such as `/notes`: no query, no hash. */
  page: string
}

/** One item as the admin app lists it. */
export interface AdminFeedbackItem extends FeedbackFields {
  id: string
  testimonialApproved: boolean
  createdAt: string
  /** When an operator marked it done; `null` while it is new. */
  doneAt: string | null
  /** Who sent it: their name, or `null` for none set, and the address they sign in with. */
  sender: { id: number; name: string | null; email: string | null }
  /**
   * The address a reply goes to: one the sender proved is theirs, which `sender.email` may not be.
   * `null` for none, as for a guest, and then nobody can reply.
   */
  replyTo: string | null
  /** The operators' replies, oldest first. */
  replies: AdminFeedbackReply[]
}

/** One reply an operator sent by e-mail, as the item lists it. */
export interface AdminFeedbackReply {
  id: string
  message: string
  createdAt: string
  /** When the mail went out; `null` while it has not. */
  sentAt: string | null
  /** The operator, or `null` once their account is gone. */
  sender: { name: string | null; email: string | null } | null
}

/** The answer of `GET /api/admin/feedback`: one filtered page, newest first. */
export interface AdminFeedbackListResponse {
  items: AdminFeedbackItem[]
  status: FeedbackFilter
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

export type FeedbackErrorCode =
  | `INVALID_REQUEST`
  | `FEEDBACK_NOT_FOUND`
  | `FEEDBACK_RATE_LIMITED`
  /** The sender has no proven address, so a reply has nowhere to go. */
  | `FEEDBACK_NO_ADDRESS`
  /** The reply's id is already a reply to other feedback. */
  | `FEEDBACK_REPLY_ID_TAKEN`

/** The fields of the send and reply forms, as named in the request. */
export type FeedbackField = `message` | `rating` | `mayQuote` | `quoteName` | `page` | `id`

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
  "quoteName?": `string <= ${FEEDBACK_QUOTE_NAME_MAX_LENGTH * 4} | null`,
  "quotePictureId?": `string <= 36 | null`,
  page: type(`string <= ${FEEDBACK_PAGE_MAX_LENGTH}`).and(PAGE_PATTERN),
  "+": `delete`,
})
export type FeedbackSendRequest = typeof feedbackSendSchema.infer

/**
 * A reply's payload. The client makes the id and sends it again with a retry, so a reply whose
 * answer was lost is not mailed twice. The message is checked by {@link parseFeedbackReply}.
 */
export const feedbackReplySchema = type({
  id: type(`string.lower`).to(UUID_PATTERN),
  message: `string <= ${FEEDBACK_MESSAGE_MAX_LENGTH * 4}`,
  "+": `reject`,
})
export type FeedbackReplyRequest = typeof feedbackReplySchema.infer

/** The admin list's query: `?status=new&page=2`, both optional. */
export const adminFeedbackQuerySchema = type({
  "status?": `"new" | "done" | "approved"`,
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
 * `text` trimmed, refused on `message` when it is empty, longer than
 * {@link FEEDBACK_MESSAGE_MAX_LENGTH} characters or holds a character Postgres cannot store.
 * `what` names it in the English sentence.
 */
function parseMessage(text: string, what: `feedback` | `reply`): string {
  const message = text.trim()
  if (message === ``) {
    throw new FeedbackError(`INVALID_REQUEST`, `Write your ${what}.`, `message`, {
      code: `required`,
    })
  }
  if (Array.from(message).length > FEEDBACK_MESSAGE_MAX_LENGTH) {
    throw new FeedbackError(
      `INVALID_REQUEST`,
      `Keep your ${what} to ${FEEDBACK_MESSAGE_MAX_LENGTH} characters.`,
      `message`,
      { code: `maxLength`, values: { rule: FEEDBACK_MESSAGE_MAX_LENGTH } },
    )
  }
  refuseUnstorable(message, `message`)
  return message
}

function refuseUnstorable(value: string, field: FeedbackField): void {
  if (!hasUnstorableTextCharacters(value)) return
  throw new FeedbackError(
    `INVALID_REQUEST`,
    `Remove the NUL or broken character from this field.`,
    field,
    { code: `unstorableCharacters` },
  )
}

/** `text` trimmed, or `null` when blank; refused on `quoteName` when it cannot be shown. */
function parseQuoteName(text: string): string | null {
  const name = text.trim()
  if (name === ``) return null
  if (Array.from(name).length > FEEDBACK_QUOTE_NAME_MAX_LENGTH) {
    throw new FeedbackError(
      `INVALID_REQUEST`,
      `Keep the name to ${FEEDBACK_QUOTE_NAME_MAX_LENGTH} characters.`,
      `quoteName`,
      { code: `maxLength`, values: { rule: FEEDBACK_QUOTE_NAME_MAX_LENGTH } },
    )
  }
  if (hasUnsafeTextCharacters(name)) {
    throw new FeedbackError(
      `INVALID_REQUEST`,
      `Remove the hidden or control characters from the name.`,
      `quoteName`,
      { code: `unsafeCharacters` },
    )
  }
  refuseUnstorable(name, `quoteName`)
  return name
}

/** A reply as stored: its message trimmed. Throws {@link FeedbackError} as {@link parseFeedback}. */
export function parseFeedbackReply({ id, message }: FeedbackReplyRequest): FeedbackReplyRequest {
  return { id, message: parseMessage(message, `reply`) }
}

/**
 * The send's fields as stored: the message trimmed, the rating `null` and the consent `false` when
 * left out. Without the consent the name and the picture are `null`, unchecked; a picture id that is
 * no UUID is `null` too. Throws {@link FeedbackError} on `message` when it is empty, longer than
 * {@link FEEDBACK_MESSAGE_MAX_LENGTH} characters or holds a character Postgres cannot store, on
 * `quoteName` when it is over {@link FEEDBACK_QUOTE_NAME_MAX_LENGTH} characters or holds a hidden
 * or unstorable character, and on `page` for an unstorable one.
 */
export function parseFeedback(input: FeedbackSendRequest): FeedbackFields {
  const message = parseMessage(input.message, `feedback`)
  refuseUnstorable(input.page, `page`)
  const mayQuote = input.mayQuote ?? false
  const pictureId = input.quotePictureId?.toLowerCase()
  return {
    message,
    rating: input.rating ?? null,
    mayQuote,
    quoteName: mayQuote ? parseQuoteName(input.quoteName ?? ``) : null,
    quotePictureId: mayQuote && pictureId && UUID_PATTERN.test(pictureId) ? pictureId : null,
    page: feedbackPage(input.page),
  }
}

// #endregion

// #region Audit
// Every operator change writes one `audit_events` row on the operator, with the item as its
// entity; the audit log names them (`@ui/admin/audit-screen.tsx`).

/** The `audit_events.entity_type` of a feedback item. */
export const FEEDBACK_ENTITY = `feedback`

/** The `audit_events.event_kind` of each operator change. */
export const FEEDBACK_AUDIT_KINDS = {
  markedDone: `feedback.marked_done`,
  markedNew: `feedback.marked_new`,
  replied: `feedback.replied`,
  testimonialApproved: `feedback.testimonial_approved`,
  testimonialWithdrawn: `feedback.testimonial_withdrawn`,
} as const

// #endregion
