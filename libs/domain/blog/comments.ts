import { type } from "arktype"

/**
 * Comments under blog posts. A signed-in person writes one; it waits until an operator approves
 * it, and only an approved comment is ever answered publicly. Types, limits and the checks of the
 * requests; the SQL is `libs/server/blog/postgres-comments.ts`, the routes are
 * `apps/api/routes/blog-comments.ts`, `blog.ts` and `admin/blog-comments.ts`.
 *
 * @module
 */

/** The longest comment, in characters, counted after trimming. */
export const BLOG_COMMENT_MAX_LENGTH = 2000

/** Comments one person may send per {@link BLOG_COMMENT_RATE_WINDOW_MS}, whatever they say. */
export const BLOG_COMMENTS_PER_USER = 5

/** The window of {@link BLOG_COMMENTS_PER_USER}: ten minutes. */
export const BLOG_COMMENT_RATE_WINDOW_MS = 10 * 60_000

/** The most approved comments the public list answers, oldest first. */
export const BLOG_COMMENTS_PUBLIC_MAX = 200

/** The operator's list answers this many comments when the request names no `limit`. */
export const ADMIN_BLOG_COMMENTS_DEFAULT_LIMIT = 50

/** The most comments one page of the operator's list holds. */
export const ADMIN_BLOG_COMMENTS_MAX_LIMIT = 100

/** The largest request body the comment routes read: a comment of 2000 emoji, with slack. */
export const BLOG_COMMENT_BODY_MAX_BYTES = 16 * 1024

/**
 * Where a comment is: `pending` waits for an operator, `approved` shows under the post, `removed`
 * was refused or taken down. An operator may move a comment between `approved` and `removed`.
 */
export type BlogCommentStatus = `pending` | `approved` | `removed`

export const BLOG_COMMENT_STATUSES: readonly BlogCommentStatus[] = [
  `pending`,
  `approved`,
  `removed`,
]

/**
 * The `status` filter of the operator's list: one of {@link BLOG_COMMENT_STATUSES}. An arktype
 * schema, so the route answers a bad value with the schema's own sentence.
 */
export const blogCommentStatusSchema = type(`'pending' | 'approved' | 'removed'`)

/**
 * The body of `POST /api/blog/posts/:slug/comments`: `{ body }`, trimmed, 1 to
 * {@link BLOG_COMMENT_MAX_LENGTH} characters counted by code point. Any other key is refused.
 */
export const blogCommentCreateSchema = type({
  body: type(`string`).pipe((text) => text.trim()).narrow((text, ctx) => {
    const length = Array.from(text).length
    return (length >= 1 && length <= BLOG_COMMENT_MAX_LENGTH) ||
      ctx.mustBe(`1 to ${BLOG_COMMENT_MAX_LENGTH} characters`)
  }),
}).onUndeclaredKey(`reject`)

/** A comment as every reader sees it. Never names the author's id or address. */
export interface PublicBlogComment {
  id: string
  /** The author's first and last name, trimmed; `null` when they gave none (the screen picks a fallback). */
  authorName: string | null
  body: string
  createdAt: string
}

/** What `POST /api/blog/posts/:slug/comments` answers: the comment and where it stands. */
export interface CreatedBlogComment extends PublicBlogComment {
  status: BlogCommentStatus
}

/** A comment as the operator's queue shows it. */
export interface AdminBlogComment extends CreatedBlogComment {
  /** When an operator last approved or removed it; `null` while it waits. */
  moderatedAt: string | null
  postId: string
  postTitle: string
  postSlug: string
  authorId: number
  /** The author's address, or their username on an older account; `null` when they have neither. */
  authorEmail: string | null
}

// #region Audit
// Approving or removing a comment writes one `audit_events` row on the operator, with the comment
// as its entity. A repeat that changes nothing writes none.

/** The `audit_events.entity_type` of a comment. */
export const BLOG_COMMENT_ENTITY = `blog_comment`

/** The `audit_events.event_kind` of each operator action on a comment. */
export const BLOG_COMMENT_AUDIT_KINDS = {
  approved: `blog.comment_approved`,
  removed: `blog.comment_removed`,
} as const

export type BlogCommentAuditKind =
  typeof BLOG_COMMENT_AUDIT_KINDS[keyof typeof BLOG_COMMENT_AUDIT_KINDS]

// #endregion
