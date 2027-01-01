import type { BlogPost } from "./+lib.ts"

/** The most original posts the translation picker's search answers. */
export const ADMIN_BLOG_ORIGINALS_MAX = 50

/** One original post a translation may link to, with the cover a translation copies once. */
export type AdminBlogOriginal = Pick<
  BlogPost,
  `id` | `title` | `language` | `coverUrl` | `coverAlt` | `coverFile`
>

/** The answer of `GET /api/admin/blog/originals`. */
export interface AdminBlogOriginalsResponse {
  originals: AdminBlogOriginal[]
}
