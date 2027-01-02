import type postgres from "postgres"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  type AdminBlogComment,
  BLOG_COMMENT_AUDIT_KINDS,
  BLOG_COMMENT_ENTITY,
  BLOG_COMMENTS_PUBLIC_MAX,
  type BlogCommentStatus,
  type CreatedBlogComment,
  type PublicBlogComment,
} from "@domain/blog"
import { live } from "./public-blog.ts"

/** Where a page of the operator's queue ends: the last comment's time and id. */
export interface BlogCommentPageKey {
  /** `created_at` in UTC to the microsecond, which a `Date` would cut to milliseconds. */
  at: string
  id: string
}

/** One page of the operator's queue, and the key of the next, `null` on the last. */
export interface BlogCommentPage {
  comments: AdminBlogComment[]
  next: BlogCommentPageKey | null
}

/** The operator behind a moderation, for its audit row. */
export interface BlogCommentActor {
  userId: number
  /** The request's id, so the audit row can be matched with the request log. */
  requestId: string | null
}

interface CommentRow {
  id: string
  authorName: string | null
  body: string
  status: BlogCommentStatus
  createdAt: Date
}

interface AdminRow extends CommentRow {
  moderatedAt: Date | null
  postId: string
  postTitle: string
  postSlug: string
  authorId: number
  authorEmail: string | null
  /** {@link BlogCommentPageKey.at} of the row. */
  pageAt: string
}

/** The author's first and last name, each trimmed; `null` when the account has neither. */
const AUTHOR_NAME = `NULLIF(btrim(concat_ws(' ', btrim(u.first_name), btrim(u.last_name))), '')`

function toPublic(row: CommentRow): PublicBlogComment {
  return {
    id: row.id,
    authorName: row.authorName,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  }
}

function toAdmin(row: AdminRow): AdminBlogComment {
  return {
    ...toPublic(row),
    status: row.status,
    moderatedAt: row.moderatedAt?.toISOString() ?? null,
    postId: row.postId,
    postTitle: row.postTitle,
    postSlug: row.postSlug,
    authorId: row.authorId,
    authorEmail: row.authorEmail,
  }
}

/**
 * The comments' reads and writes. It checks no role and no rate: the routes do, the public and
 * signed-in ones in `apps/api/routes/blog.ts` and `blog-comments.ts`, the operator's behind the
 * gate of the operator area. Only the post's liveness is checked here, with the same rule as the
 * public blog (`live`), so a comment never reaches or leaves a post the public cannot see.
 */
export class PostgresBlogComments {
  constructor(private readonly sql: postgres.Sql) {}

  /**
   * Stores a waiting comment by `userId` on the live post at `slug`; `null` when no live post has
   * that slug, and then nothing is stored.
   */
  async create(slug: string, userId: number, body: string): Promise<CreatedBlogComment | null> {
    const sql = this.sql
    const [row] = await sql<CommentRow[]>`
      WITH inserted AS (
        INSERT INTO blog_comments (id, post_id, user_id, body)
        SELECT ${uuidV7()}, post.id, ${userId}, ${body}
        FROM blog_posts post
        WHERE post.slug = ${slug} AND ${live(sql)}
        RETURNING id, user_id, body, status, created_at
      )
      SELECT c.id, ${sql.unsafe(AUTHOR_NAME)} AS author_name, c.body, c.status, c.created_at
      FROM inserted c JOIN users u ON u.id = c.user_id
    `
    return row ? { ...toPublic(row), status: row.status } : null
  }

  /**
   * The approved comments of the live post at `slug`, oldest first, at most
   * {@link BLOG_COMMENTS_PUBLIC_MAX}; `null` when no live post has that slug. A waiting or
   * removed comment is never in it.
   */
  async listApproved(slug: string): Promise<PublicBlogComment[] | null> {
    const sql = this.sql
    const [post] = await sql<{ id: string }[]>`
      SELECT id FROM blog_posts WHERE slug = ${slug} AND ${live(sql)}
    `
    if (!post) return null
    const rows = await sql<CommentRow[]>`
      SELECT c.id, ${sql.unsafe(AUTHOR_NAME)} AS author_name, c.body, c.status, c.created_at
      FROM blog_comments c JOIN users u ON u.id = c.user_id
      WHERE c.post_id = ${post.id} AND c.status = 'approved'
      ORDER BY c.created_at, c.id
      LIMIT ${BLOG_COMMENTS_PUBLIC_MAX}
    `
    return rows.map(toPublic)
  }

  /**
   * The operator's queue: up to `limit` comments in `status` after the key `after` (from the
   * start with `null`). Waiting ones come oldest first, so answering the top one drains the queue;
   * approved and removed ones newest first. The key holds values, so the comment it came from may
   * have moved or gone.
   */
  async list(
    status: BlogCommentStatus,
    limit: number,
    after: BlogCommentPageKey | null = null,
  ): Promise<BlogCommentPage> {
    const sql = this.sql
    const pending = status === `pending`
    const order = sql.unsafe(pending ? `ASC` : `DESC`)
    // `::text` first: the driver would send a timestamp parameter through a `Date`.
    const past = after
      ? sql`AND (c.created_at, c.id) ${sql.unsafe(pending ? `>` : `<`)}
          (${after.at}::text::timestamptz, ${after.id}::uuid)`
      : sql``
    const rows = await sql<AdminRow[]>`
      ${adminSelect(sql)}
      WHERE c.status = ${status} ${past}
      ORDER BY c.created_at ${order}, c.id ${order}
      LIMIT ${limit + 1}
    `
    const page = rows.slice(0, limit)
    const last = page.at(-1)
    return {
      comments: page.map(toAdmin),
      next: rows.length > limit && last ? { at: last.pageAt, id: last.id } : null,
    }
  }

  /**
   * Moves the comment `id` to `to` (`approved` or `removed`) and writes the operator's audit row;
   * the comment as it is now, or `null` when there is none. A comment already in `to` changes
   * nothing and writes no audit row, so a retry is a no-op success.
   */
  async moderate(
    id: string,
    to: Exclude<BlogCommentStatus, `pending`>,
    actor: BlogCommentActor,
  ): Promise<AdminBlogComment | null> {
    return await this.sql.begin(async (tx) => {
      const [current] = await tx<{ status: BlogCommentStatus; postId: string }[]>`
        SELECT status, post_id FROM blog_comments WHERE id = ${id} FOR UPDATE
      `
      if (!current) return null
      if (current.status !== to) {
        await tx`
          UPDATE blog_comments
          SET status = ${to}, moderated_at = now(), moderated_by = ${actor.userId}
          WHERE id = ${id}
        `
        await tx`
          INSERT INTO audit_events (event_kind, actor_user_id, request_id, entity_type, entity_id, details)
          VALUES (
            ${BLOG_COMMENT_AUDIT_KINDS[to]}, ${actor.userId}, ${actor.requestId},
            ${BLOG_COMMENT_ENTITY}, ${id},
            ${tx.json({ postId: current.postId, from: current.status })}
          )
        `
      }
      const [row] = await tx<AdminRow[]>`${adminSelect(tx)} WHERE c.id = ${id}`
      return toAdmin(row)
    }) as AdminBlogComment | null
  }
}

/**
 * The operator's columns of a comment with its post and author. The address is the account's
 * password key's (its subject, the username of an older account), else the first address any key
 * holds, as the admin Users list reads it.
 */
function adminSelect(sql: postgres.Sql | postgres.TransactionSql) {
  return sql`
    SELECT c.id, ${sql.unsafe(AUTHOR_NAME)} AS author_name, c.body, c.status, c.created_at,
      to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS page_at,
      c.moderated_at, c.post_id, p.title AS post_title, p.slug AS post_slug, u.id AS author_id,
      (
        SELECT COALESCE(k.email, CASE WHEN k.method = 'password' THEN k.subject END)
        FROM auth_keys k
        WHERE k.user_id = u.id
        ORDER BY (k.method = 'password') DESC, k.email IS NULL, k.id
        LIMIT 1
      ) AS author_email
    FROM blog_comments c
    JOIN blog_posts p ON p.id = c.post_id
    JOIN users u ON u.id = c.user_id
  `
}
