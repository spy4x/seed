import type postgres from "postgres"
import {
  ADMIN_FEEDBACK_PAGE_SIZE,
  type AdminFeedbackItem,
  type AdminFeedbackListResponse,
  FEEDBACK_AUDIT_KINDS,
  FEEDBACK_ENTITY,
  FeedbackError,
  type FeedbackFields,
  type FeedbackStatus,
} from "@domain/feedback"

/** The operator behind a write, for its audit row. */
export interface FeedbackActor {
  userId: number
  /** The request's id, so the audit row can be matched with the request log. */
  requestId: string | null
}

/** One row of the admin list as Postgres answers it (camelCase through the client's transform). */
interface ListRow extends FeedbackFields {
  id: string
  createdAt: Date
  doneAt: Date | null
  userId: number
  firstName: string | null
  lastName: string | null
  email: string | null
  total: number
}

/** The sign-in method whose subject is an address, as the people list reads it. */
const PASSWORD_METHOD = `password`

function toItem(row: ListRow): AdminFeedbackItem {
  return {
    id: row.id,
    message: row.message,
    rating: row.rating,
    mayQuote: row.mayQuote,
    page: row.page,
    createdAt: row.createdAt.toISOString(),
    doneAt: row.doneAt?.toISOString() ?? null,
    sender: {
      id: row.userId,
      name: `${row.firstName ?? ``} ${row.lastName ?? ``}`.trim() || null,
      email: row.email,
    },
  }
}

/**
 * Feedback's reads and writes. {@link add} is the sender's; the rest are the admin app's, which
 * check no role: only the operator area calls them, behind its gate. A mark writes the change and
 * the operator's audit row in one transaction, and a mark that changes nothing writes neither.
 */
export class PostgresFeedback {
  constructor(private readonly sql: postgres.Sql) {}

  /** Stores `fields` from `userId` under `id`. */
  async add(id: string, userId: number, fields: FeedbackFields): Promise<void> {
    await this.sql`
      INSERT INTO feedback (id, user_id, message, rating, may_quote, page)
      VALUES (
        ${id}, ${userId}, ${fields.message}, ${fields.rating}, ${fields.mayQuote}, ${fields.page}
      )
    `
  }

  /**
   * One page of `status`, newest first, with its sender and how many there are in all. With
   * `seededOnly`, the public demo's administrator sees only messages the seed wrote (docs/demo.md).
   */
  async list(
    status: FeedbackStatus,
    page: number,
    seededOnly = false,
  ): Promise<AdminFeedbackListResponse> {
    const rows = await this.sql<ListRow[]>`
      SELECT f.id, f.message, f.rating, f.may_quote, f.page, f.created_at, f.done_at, f.user_id,
        u.first_name, u.last_name, e.email, COUNT(*) OVER ()::int AS total
      ${this.shown(status, seededOnly)}
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT ${ADMIN_FEEDBACK_PAGE_SIZE} OFFSET ${(page - 1) * ADMIN_FEEDBACK_PAGE_SIZE}
    `
    // A page past the last has no row to carry the count, so it is counted apart, for the admin app
    // to show the last page instead.
    const total = rows[0]?.total ?? (page === 1 ? 0 : await this.count(status, seededOnly))
    return { items: rows.map(toItem), status, page, pageSize: ADMIN_FEEDBACK_PAGE_SIZE, total }
  }

  /** Count only the items this administrator can see. */
  private async count(status: FeedbackStatus, seededOnly: boolean): Promise<number> {
    const [{ total }] = await this.sql<{ total: number }[]>`
      SELECT COUNT(*)::int AS total ${this.shown(status, seededOnly)}
    `
    return total
  }

  /** The items of `status` with their sender and address: the list's and the count's `FROM`. */
  private shown(status: FeedbackStatus, seededOnly: boolean) {
    return this.sql`
      FROM feedback f
      JOIN users u ON u.id = f.user_id
      LEFT JOIN LATERAL (
        SELECT COALESCE(k.email, CASE WHEN k.method = ${PASSWORD_METHOD} THEN k.subject END) AS email
        FROM auth_keys k
        WHERE k.user_id = f.user_id
        ORDER BY (k.method = ${PASSWORD_METHOD}) DESC, k.email IS NULL, k.id
        LIMIT 1
      ) e ON true
      WHERE (f.done_at IS NULL) = ${status === `new`}
        AND (${!seededOnly} OR f.seeded)
    `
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
