import { Hono, type MiddlewareHandler } from "hono"
import type postgres from "postgres"
import type { Logger } from "@spy4x/platform/universal/logger"
import { hasUnstorableTextCharacters } from "@spy4x/platform/universal/text"
import {
  BLOG_TOPIC_MAX_LENGTH,
  blogSlugProblem,
  type BlogTopic,
  type BlogTranslation,
  type PublicBlogComment,
  type PublicBlogFeedItem,
  type PublicBlogPost,
  type PublicBlogPostSummary,
} from "@domain/blog"
import { DEFAULT_LANGUAGE, isSiteLanguage, type Language } from "@domain/identity"
import {
  createPublicFeed,
  listPublicPosts,
  listPublicTopics,
  readMovedPost,
  readPublicPost,
  readPublicPostVideoThumbnail,
} from "@server/blog/public-blog.ts"
import { type BlogImageFile, readBlogImageFile } from "@server/blog/blog-images.ts"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"
import { errorResponse } from "../services/error-response.ts"

/** The answer for a post that is not live, or an address that is no slug. */
export const BLOG_POST_NOT_FOUND = `This post is not here`

/** What the public blog routes read. */
export interface PublicBlogReads {
  list(topic: string | null): Promise<PublicBlogPostSummary[]>
  get(slug: string): Promise<{ post: PublicBlogPost; readNext: PublicBlogPostSummary[] } | null>
  /** Where a live post that moved away from `slug` lives now, or `null`. */
  moved(slug: string): Promise<BlogTranslation | null>
  topics(): Promise<BlogTopic[]>
  feed(language: Language): Promise<PublicBlogFeedItem[]>
  /** One width of an uploaded image (`readBlogImageFile`), or `null`. */
  image(id: string, file: string): Promise<BlogImageFile | null>
  /** The approved comments of the live post at `slug`, oldest first; `null` when it is not live. */
  comments(slug: string): Promise<PublicBlogComment[] | null>
  /** The thumbnail image of the published video on the live post at `slug`, or `null`. */
  videoThumbnail(slug: string): Promise<{ bytes: Uint8Array; contentType: string } | null>
}

/**
 * The public blog, mounted at `/api/blog` for the public website, which renders every page
 * on its server. No session: everything here is public, and only live posts (published, their
 * time passed) are ever answered. A draft, a scheduled post and an unpublished one answer 404 like
 * an address that never existed.
 *
 * - `GET /posts?topic=` lists live posts, newest first.
 * - `GET /posts/:slug` answers one post, rendered, and up to three to read next. A slug a live post
 *   moved away from with "Change URL" answers `{ moved: { language, slug } }`, the post's current
 *   address, for the website to redirect to; it is read only when no live post has the slug.
 * - `GET /posts/:slug/comments` answers `{ comments }`: the post's approved comments, oldest first,
 *   at most 200, each with the author's name (or `null`) and never their id or address. A waiting
 *   or removed comment is never in it; a post that is not live is 404. Writing one is
 *   `POST` of the same path (`blog-comments.ts`).
 * - `GET /topics` lists the topics of live posts with their counts.
 * - `GET /feed?language=` answers the newest posts of one language with their full HTML, for that
 *   language's RSS feed: the default language's without `language`, and none, without a read, for a
 *   value the website does not serve.
 * - `GET /images/:id/:file` answers one width the worker made of an image uploaded from the
 *   editor: `960.webp` exactly, or `widest.webp`, the widest WebP so far, which a body names. Never
 *   the original. An image unknown, refused or with no width yet answers 404. `widest.webp` is
 *   cached a minute until every width is made, then a day like an exact width.
 *
 * `limit` stands in front of every route: production mounts the public read limit
 * (`createPublicReadRateLimit`), per client IP.
 */
export function createPublicBlogRoute(reads: PublicBlogReads, limit?: MiddlewareHandler): Hono {
  const app = new Hono()
  if (limit) app.use(`*`, limit)
  return app
    .get(`/posts`, async (c) => {
      const topic = c.req.query(`topic`)?.trim() || null
      if (
        topic !== null &&
        (hasUnstorableTextCharacters(topic) || Array.from(topic).length > BLOG_TOPIC_MAX_LENGTH)
      ) {
        return c.json({ posts: [] })
      }
      return c.json({ posts: await reads.list(topic) })
    })
    .get(`/posts/:slug`, async (c) => {
      const slug = c.req.param(`slug`)
      if (blogSlugProblem(slug) !== null) {
        return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
      }
      const found = await reads.get(slug)
      if (found) return c.json(found)
      const moved = await reads.moved(slug)
      if (moved) return c.json({ moved })
      return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
    })
    .get(`/posts/:slug/comments`, async (c) => {
      const slug = c.req.param(`slug`)
      const comments = blogSlugProblem(slug) === null ? await reads.comments(slug) : null
      if (!comments) return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
      return c.json({ comments })
    })
    .get(`/posts/:slug/video-thumbnail`, async (c) => {
      const slug = c.req.param(`slug`)
      const thumb = blogSlugProblem(slug) === null ? await reads.videoThumbnail(slug) : null
      if (!thumb) return errorResponse(c, `not_found`, { message: BLOG_POST_NOT_FOUND })
      return new Response(thumb.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "content-type": thumb.contentType,
          "x-content-type-options": `nosniff`,
          "content-security-policy": `sandbox; default-src 'none'`,
          "cache-control": `public, max-age=3600`,
        },
      })
    })
    .get(`/topics`, async (c) => c.json({ topics: await reads.topics() }))
    .get(`/feed`, async (c) => {
      const language = c.req.query(`language`) ?? DEFAULT_LANGUAGE
      if (!isSiteLanguage(language)) return c.json({ posts: [] })
      return c.json({ posts: await reads.feed(language) })
    })
    .get(`/images/:id/:file`, async (c) => {
      const id = c.req.param(`id`)
      const image = isUuid(id) ? await reads.image(id.toLowerCase(), c.req.param(`file`)) : null
      if (!image) return errorResponse(c, `not_found`, { message: `Not found` })
      return new Response(image.bytes as Uint8Array<ArrayBuffer>, {
        headers: {
          "content-type": image.contentType,
          "x-content-type-options": `nosniff`,
          "content-security-policy": `sandbox; default-src 'none'`,
          "cache-control": image.final ? `public, max-age=86400` : `public, max-age=60`,
        },
      })
    })
}

/**
 * The reads over the app's database and file store; each language's feed keeps its last render
 * while no post in it changed.
 */
export function createPublicBlogReads(
  sql: postgres.Sql,
  readFile: (key: string) => Promise<Uint8Array | null>,
  log?: Logger,
): PublicBlogReads {
  const feed = createPublicFeed(sql)
  const comments = new PostgresBlogComments(sql)
  return {
    comments: (slug) => comments.listApproved(slug),
    list: (topic) => listPublicPosts(sql, topic),
    get: (slug) => readPublicPost(sql, slug, log, readFile),
    moved: (slug) => readMovedPost(sql, slug),
    topics: () => listPublicTopics(sql),
    feed,
    image: (id, file) => readBlogImageFile(sql, readFile, id, file),
    videoThumbnail: (slug) => readPublicPostVideoThumbnail(sql, readFile, slug),
  }
}
