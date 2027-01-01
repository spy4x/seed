import type postgres from "postgres"
import { enqueueJob } from "../jobs/jobs.ts"
import { FEEDBACK_REPLY_MAIL_JOB } from "../jobs/feedback-reply-mail.ts"
import { replyAddress } from "./reply-address.ts"
import {
  ADMIN_FEEDBACK_PAGE_SIZE,
  type AdminFeedbackItem,
  type AdminFeedbackListResponse,
  type AdminFeedbackReply,
  FEEDBACK_AUDIT_KINDS,
  FEEDBACK_ENTITY,
  FeedbackError,
  type FeedbackFields,
  type FeedbackFilter,
  type FeedbackReplyRequest,
} from "@domain/feedback"
import { PictureState } from "@domain/identity"

/** The operator behind a write, for its audit row. */
export interface FeedbackActor {
  userId: number
  /** The request's id, so the audit row can be matched with the request log. */
  requestId: string | null
}

/** One row of the admin list as Postgres answers it (camelCase through the client's transform). */
interface ListRow extends FeedbackFields {
  id: string
  testimonialApproved: boolean
  createdAt: Date
  doneAt: Date | null
  userId: number
  firstName: string | null
  lastName: string | null
  email: string | null
  replyTo: string | null
  total: number
}

/** One reply as Postgres answers it. */
interface ReplyRow {
  id: string
  feedbackId: string
  message: string
  createdAt: Date
  sentAt: Date | null
  sentBy: number | null
  firstName: string | null
  lastName: string | null
  email: string | null
}

/** The sign-in method whose subject is an address, as the people list reads it. */
const PASSWORD_METHOD = `password`

/** A person's first and last name, or `null` for none set. */
function nameOf(row: { firstName: string | null; lastName: string | null }): string | null {
  return `${row.firstName ?? ``} ${row.lastName ?? ``}`.trim() || null
}

function toReply(row: ReplyRow): AdminFeedbackReply {
  return {
    id: row.id,
    message: row.message,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
    sender: row.sentBy === null ? null : { name: nameOf(row), email: row.email },
  }
}

function toItem(row: ListRow, replies: readonly ReplyRow[]): AdminFeedbackItem {
  return {
    id: row.id,
    message: row.message,
    rating: row.rating,
    mayQuote: row.mayQuote,
    testimonialApproved: row.testimonialApproved,
    quoteName: row.quoteName,
    quotePictureId: row.quotePictureId,
    page: row.page,
    createdAt: row.createdAt.toISOString(),
    doneAt: row.doneAt?.toISOString() ?? null,
    sender: { id: row.userId, name: nameOf(row), email: row.email },
    replyTo: row.replyTo,
    replies: replies.filter((reply) => reply.feedbackId === row.id).map(toReply),
  }
}

/**
 * {@link add} is the sender's and {@link publicTestimonials} the website's. The admin app's methods
 * check no role: only the operator area calls them, behind its gate. A mark writes the change and
 * the operator's audit row in one transaction, and a mark that changes nothing writes neither.
 * A reply writes its row, the audit row and the mail's job the same way.
 */
export class PostgresFeedback {
  constructor(private readonly sql: postgres.Sql) {}

  /**
   * Stores `fields` from `userId` under `id`. The picture id is kept only while it is the sender's
   * own ready picture, else stored as `NULL`; the feedback is stored either way.
   */
  async add(id: string, userId: number, fields: FeedbackFields): Promise<void> {
    await this.sql`
      INSERT INTO feedback (id, user_id, message, rating, may_quote, quote_name, quote_picture_id,
        page)
      VALUES (
        ${id}, ${userId}, ${fields.message}, ${fields.rating}, ${fields.mayQuote},
        ${fields.quoteName},
        (SELECT picture_id FROM users
          WHERE id = ${userId} AND picture_id = ${fields.quotePictureId}
            AND picture_state = ${PictureState.Ready}),
        ${fields.page}
      )
    `
  }

  /**
   * The newest approved quotes, with only the attribution their senders agreed to. A sender whose
   * account waits to be deleted has none until they restore it.
   */
  async publicTestimonials() {
    return await this.sql<Pick<FeedbackFields, `message` | `quoteName` | `quotePictureId`>[]>`
      SELECT f.message, f.quote_name,
        CASE WHEN u.picture_id = f.quote_picture_id AND u.picture_state = ${PictureState.Ready}
          THEN f.quote_picture_id END AS quote_picture_id
      FROM feedback f JOIN users u ON u.id = f.user_id
      WHERE f.may_quote AND f.testimonial_approved AND NOT f.seeded AND u.deleted_at IS NULL
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT 3
    `
  }

  /**
   * One page of `status`, newest first, with its sender, its replies and how many there are in all.
   * With `seededOnly`, the public demo's administrator sees only messages the seed wrote
   * (docs/demo.md).
   */
  async list(
    status: FeedbackFilter,
    page: number,
    seededOnly = false,
  ): Promise<AdminFeedbackListResponse> {
    const rows = await this.sql<ListRow[]>`
      SELECT f.id, f.message, f.rating, f.may_quote, f.quote_name, f.testimonial_approved,
        CASE WHEN u.picture_id = f.quote_picture_id AND u.picture_state = ${PictureState.Ready}
          THEN f.quote_picture_id END AS quote_picture_id,
        f.page, f.created_at, f.done_at, f.user_id,
        u.first_name, u.last_name, e.email, ${replyAddress(this.sql)} AS reply_to,
        COUNT(*) OVER ()::int AS total
      ${this.shown(status, seededOnly)}
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT ${ADMIN_FEEDBACK_PAGE_SIZE} OFFSET ${(page - 1) * ADMIN_FEEDBACK_PAGE_SIZE}
    `
    // A page past the last has no row to carry the count, so it is counted apart, for the admin app
    // to show the last page instead.
    const total = rows[0]?.total ?? (page === 1 ? 0 : await this.count(status, seededOnly))
    const replies = await this.replies(rows.map((row) => row.id))
    const items = rows.map((row) => toItem(row, replies))
    return { items, status, page, pageSize: ADMIN_FEEDBACK_PAGE_SIZE, total }
  }

  /** The replies to the listed items, oldest first, each with the operator who sent it. */
  private async replies(feedbackIds: readonly string[]): Promise<ReplyRow[]> {
    if (feedbackIds.length === 0) return []
    return await this.sql<ReplyRow[]>`
      SELECT r.id, r.feedback_id, r.message, r.created_at, r.sent_at, r.sent_by, u.first_name,
        u.last_name, e.email
      FROM feedback_replies r
      LEFT JOIN users u ON u.id = r.sent_by
      ${this.joinAddress(this.sql`r.sent_by`)}
      WHERE r.feedback_id IN ${this.sql(feedbackIds)}
      ORDER BY r.created_at, r.id
    `
  }

  /** Count only the items this administrator can see. */
  private async count(status: FeedbackFilter, seededOnly: boolean): Promise<number> {
    const [{ total }] = await this.sql<{ total: number }[]>`
      SELECT COUNT(*)::int AS total ${this.shown(status, seededOnly)}
    `
    return total
  }

  /** The items of `status` with their sender and address: the list's and the count's `FROM`. */
  private shown(status: FeedbackFilter, seededOnly: boolean) {
    const filter = status === `approved`
      ? this.sql`f.testimonial_approved`
      : this.sql`(f.done_at IS NULL) = ${status === `new`}`
    return this.sql`
      FROM feedback f
      JOIN users u ON u.id = f.user_id
      ${this.joinAddress(this.sql`f.user_id`)}
      WHERE ${filter}
        AND (${!seededOnly} OR f.seeded)
    `
  }

  /** Joins `e.email`, the address the account in `userId` signs in with, proven or not. */
  private joinAddress(userId: postgres.Fragment) {
    return this.sql`
      LEFT JOIN LATERAL (
        SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END) AS email
        FROM auth_keys k
        WHERE k.user_id = ${userId}
        ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
        LIMIT 1
      ) e ON true
    `
  }

  /**
   * Stores an operator's reply to the item and queues its mail. A reply sent again with the same id
   * to the same item changes nothing, so a retry never mails twice. Throws `FEEDBACK_NOT_FOUND`
   * for an unknown item, `FEEDBACK_NO_ADDRESS` when its sender has no proven address, and
   * `FEEDBACK_REPLY_ID_TAKEN` when the id is a reply to another item.
   */
  async reply(id: string, reply: FeedbackReplyRequest, actor: FeedbackActor): Promise<void> {
    await this.sql.begin(async (tx) => {
      // The lock keeps the item from being deleted before the reply's row refers to it.
      const [item] = await tx<{ replyTo: string | null }[]>`
        SELECT ${replyAddress(tx)} AS reply_to FROM feedback f WHERE f.id = ${id} FOR KEY SHARE
      `
      if (!item) throw new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`)
      const [stored] = await tx`
        INSERT INTO feedback_replies (id, feedback_id, message, sent_by)
        VALUES (${reply.id}, ${id}, ${reply.message}, ${actor.userId})
        ON CONFLICT (id) DO NOTHING RETURNING id
      `
      if (!stored) {
        const [same] = await tx`
          SELECT 1 FROM feedback_replies WHERE id = ${reply.id} AND feedback_id = ${id}
        `
        if (same) return
        throw new FeedbackError(
          `FEEDBACK_REPLY_ID_TAKEN`,
          `This id is already a reply to other feedback.`,
        )
      }
      if (item.replyTo === null) {
        throw new FeedbackError(
          `FEEDBACK_NO_ADDRESS`,
          `This person has no confirmed email address to reply to.`,
        )
      }
      await tx`
        INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, entity_id)
        VALUES (
          ${FEEDBACK_AUDIT_KINDS.replied}, ${actor.userId}, ${actor.requestId},
          ${FEEDBACK_ENTITY}, ${id}
        )
      `
      await enqueueJob(tx, FEEDBACK_REPLY_MAIL_JOB, reply.id, { inMs: 0 })
    })
  }

  /** Serialize decisions on this item so only a change of approval writes an audit row. */
  async setTestimonialApproval(
    id: string,
    approved: boolean,
    actor: FeedbackActor,
  ): Promise<{ changed: boolean }> {
    return await this.sql.begin(async (tx) => {
      const [item] = await tx<{ mayQuote: boolean; testimonialApproved: boolean }[]>`
        SELECT may_quote, testimonial_approved FROM feedback WHERE id = ${id} FOR UPDATE
      `
      if (!item) throw new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`)
      if (approved && !item.mayQuote) {
        throw new FeedbackError(
          `INVALID_REQUEST`,
          `The sender did not agree to be quoted.`,
          `mayQuote`,
        )
      }
      if (item.testimonialApproved === approved) return { changed: false }
      await tx`UPDATE feedback SET testimonial_approved = ${approved} WHERE id = ${id}`
      const kind = approved
        ? FEEDBACK_AUDIT_KINDS.testimonialApproved
        : FEEDBACK_AUDIT_KINDS.testimonialWithdrawn
      await tx`
        INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, entity_id)
        VALUES (${kind}, ${actor.userId}, ${actor.requestId}, ${FEEDBACK_ENTITY}, ${id})
      `
      return { changed: true }
    }) as { changed: boolean }
  }

  /**
   * Marks the item done (`done`) or new again. Answers whether it changed: marking a done item done
   * again changes nothing and writes no audit row. Throws `FEEDBACK_NOT_FOUND` for an unknown id.
   */
  async mark(id: string, done: boolean, actor: FeedbackActor): Promise<{ changed: boolean }> {
    return await this.sql.begin(async (tx) => {
      const [row] = done
        ? await tx<{ id: string }[]>`
          UPDATE feedback SET done_at = now(), done_by = ${actor.userId}
          WHERE id = ${id} AND done_at IS NULL RETURNING id
        `
        : await tx<{ id: string }[]>`
          UPDATE feedback SET done_at = NULL, done_by = NULL
          WHERE id = ${id} AND done_at IS NOT NULL RETURNING id
        `
      if (!row) {
        const [found] = await tx`SELECT 1 FROM feedback WHERE id = ${id}`
        if (!found) throw new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`)
        return { changed: false }
      }
      await tx`
        INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, entity_id)
        VALUES (
          ${done ? FEEDBACK_AUDIT_KINDS.markedDone : FEEDBACK_AUDIT_KINDS.markedNew},
          ${actor.userId}, ${actor.requestId}, ${FEEDBACK_ENTITY}, ${id}
        )
      `
      return { changed: true }
    }) as { changed: boolean }
  }
}
