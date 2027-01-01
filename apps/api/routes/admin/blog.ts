import { type Context, Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import type postgres from "postgres"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { serveFile } from "@spy4x/server/static"
import { join } from "@std/path"
import { createAdminBodyReader } from "./read-body.ts"
import {
  type AdminBlogListResponse,
  type AdminBlogOriginal,
  type AdminBlogOriginalsResponse,
  BLOG_SEARCH_MAX_LENGTH,
  blogChangeUrlSchema,
  BlogError,
  type BlogNewsletterList,
  type BlogNewsletterResponse,
  type BlogPost,
  blogPostCreateSchema,
  type BlogPostEdit,
  type BlogPostFields,
  type BlogPostStatus,
  blogPostUpdateSchema,
  type BlogPreviewBody,
  blogPreviewSchema,
  blogPublishSchema,
  type BlogRevision,
  type BlogRevisionListResponse,
  type BlogRevisionSummary,
  blogSlugProblem,
  type BlogTopic,
  BlogVersionConflictError,
  blogVersionSchema,
  parseBlogPostEdit,
  parseBlogPostFields,
  parseBlogStatusFilter,
  parsePublishTime,
} from "@domain/blog"
import { isSubscriberList, SUBSCRIBER_LISTS } from "@domain/subscribers"
import { DEFAULT_LANGUAGE, type Language, LANGUAGES } from "@domain/identity"
import { type BlogActor, PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { renderBlogPreview } from "@server/blog/render.ts"
import { SEED_COVERS_DIR } from "@server/blog/seed-posts.ts"
import {
  PostgresSharingRepository,
  type SharingGaps,
} from "@server/blog/postgres-sharing-repository.ts"
import { createWebsiteStats } from "../../services/website-stats.ts"
import { createAdminBlogImageRoutes, createAdminBlogImages } from "./blog-images.ts"
import { createAdminSharingRoutes } from "./blog-sharing.ts"
import { createBlogVideoApprovalRoutes } from "./blog-video-approval.ts"
import { createBlogVideoApproval } from "../../services/blog-video-approval.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"
import type { APIContext } from "../../_types.ts"
import type { AdminApiModule } from "./module.ts"
import { codeForStatus, errorResponse } from "../../services/error-response.ts"

/**
 * The largest body a blog route takes: a post's Markdown is up to 200,000 characters, and one
 * character is up to four bytes of UTF-8. Every other admin route keeps the API's 64 KiB.
 */
export const BLOG_BODY_MAX_BYTES = 1024 * 1024

/** A cover file name in `SEED_COVERS_DIR`: a slug (optional width suffix) and `.svg` or `.webp`. */
const COVER_FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(?:svg|webp)$/
const COVER_SVG_CSP = `default-src 'none'; style-src 'unsafe-inline'`
const COVER_WEBP_CSP = `sandbox; default-src 'none'`
const COVER_CACHE_CONTROL = `private, max-age=86400`

/** What the blog routes call. Who may call it is the route's business. */
export interface AdminBlogService {
  list(filter: { status: BlogPostStatus | null; query: string }): Promise<AdminBlogListResponse>
  originals(filter: {
    query: string
    excludeId?: string | null
    excludeLanguage?: Language | null
    id?: string | null
  }): Promise<AdminBlogOriginal[]>
  get(id: string): Promise<BlogPost | null>
  /** The post's earlier versions, newest first; `null` when there is no such post. */
  revisions(id: string): Promise<BlogRevisionSummary[] | null>
  /** One earlier version of the post, or `null` when it has none with `revisionId`. */
  revision(id: string, revisionId: string): Promise<BlogRevision | null>
  topics(): Promise<BlogTopic[]>
  create(id: string, fields: BlogPostFields, actor: BlogActor): Promise<BlogPost>
  update(
    id: string,
    version: number,
    fields: BlogPostEdit,
    significantUpdate: boolean,
    actor: BlogActor,
  ): Promise<BlogPost>
  publish(
    id: string,
    version: number,
    at: Date | null,
    /** `undefined` keeps the list the post has. */
    newsletterList: string | null | undefined,
    actor: BlogActor,
  ): Promise<BlogPost>
  unschedule(id: string, version: number, actor: BlogActor): Promise<BlogPost>
  unpublish(id: string, version: number, actor: BlogActor): Promise<BlogPost>
  changeUrl(id: string, version: number, slug: string, actor: BlogActor): Promise<BlogPost>
  delete(id: string, version: number, actor: BlogActor): Promise<void>
  /** Every mailing list with how many confirmed subscribers it has in each language. */
  confirmedSubscribers(): Promise<BlogNewsletterList[]>
}

/** What the blog routes need. */
export interface AdminBlogRouteDependencies {
  /** The normal per-user budget the session routes spend too. */
  limit: MiddlewareHandler<APIContext>
  blog: AdminBlogService
  /**
   * Whether a post can be emailed: mail subscriptions are on and the public website's address is
   * set, since the issue links to the post there.
   */
  newsletterEnabled: boolean
  /** The public website's address (`MPA_DOMAIN`), for the editor's "View on website"; `null` unset. */
  siteUrl: string | null
  now(): Date
  /** Each live post's sharing to-dos, for the list's Sharing column and its filter. */
  sharingGaps?: () => Promise<SharingGaps>
}

/** The refusal of a body that is not JSON, or not the route's shape. */
function invalid(message: string): BlogError {
  return new BlogError(`INVALID_REQUEST`, message)
}

/** Reads and checks the request's JSON body against `schema`; throws `INVALID_REQUEST`. */
const readBody = createAdminBodyReader({
  maxBytes: BLOG_BODY_MAX_BYTES,
  invalid,
  tooLargeMessage: `This post is too long to save.`,
})

/** The status a refusal answers with. */
function statusOf(error: BlogError): 400 | 404 | 409 {
  if (error.code === `POST_NOT_FOUND` || error.code === `REVISION_NOT_FOUND`) return 404
  if (error.code === `INVALID_REQUEST`) return 400
  return 409
}

/** The operator behind the request, for the audit row. */
function actorOf(c: Context<APIContext>): BlogActor {
  return { userId: c.get(`auth`)!.user.id, requestId: c.get(`requestId`) ?? null }
}

/**
 * The blog routes of the operator area, mounted at `/api/admin` behind the gate in
 * `+routes.ts`: only an operator with a full session reaches them, and every `POST` passed the
 * same-origin guard. Every change names the version the operator saw, and is refused with 409 and
 * the current version when the post moved on; each one writes an audit row on the operator.
 *
 * - `GET /blog/posts?status=&q=&sharing=` lists posts, most recently changed first, with each
 *   status's count and each post's sharing to-dos; `sharing=todo` keeps the posts that have some.
 * - `GET /blog/posts/:id` answers one post with everything the editor shows.
 * - `GET /blog/posts/:id/revisions` lists the post's earlier versions, newest first, without their
 *   bodies, and `GET /blog/posts/:id/revisions/:revisionId` answers one with every field.
 *   Restoring one needs no route: the editor takes its fields and saves as usual.
 * - `POST /blog/posts` creates a draft: `{ id, title, slug, description, seoTitle?, tldr?, topic?,
 *   coverUrl?, coverAlt?, bodyMd }` with a client-made UUID v7 id. 201.
 * - `POST /blog/posts/:id` saves every field: the same body without `id`, plus `version` and
 *   `significantUpdate?`.
 * - `POST /blog/posts/:id/publish` takes `{ version, at?, newsletterList? }`: now, or scheduled for
 *   `at`; with a list, the post is emailed to it once, when it goes live, and with
 *   `newsletterList` left out the post keeps the list it has.
 * - `POST /blog/posts/:id/unschedule`, `/unpublish`, `/delete` take `{ version }`.
 * - `POST /blog/posts/:id/change-url` takes `{ version, slug }`.
 * - `GET /blog/topics` lists every topic in use, for the editor's topic field.
 * - `GET /blog/covers/:file` serves a seed cover `.svg` or `.webp` from `SEED_COVERS_DIR`.
 * - `POST /blog/preview` takes `{ bodyMd }` and answers it rendered as the public page renders it.
 * - `GET /blog/newsletter` answers whether a post can be emailed, each list's confirmed
 *   subscribers, for the publish dialog, and the website's address for "View on website".
 *
 * A refusal answers `{ error, code }`, plus `field` when it is about one field and
 * `currentVersion` on a version conflict.
 */
export function createAdminBlogRoutes(
  { limit, blog, newsletterEnabled, siteUrl, now, sharingGaps }: AdminBlogRouteDependencies,
): Hono<APIContext> {
  /** The post id in the path, or a refusal: an id that is no UUID is no post. */
  const idOf = (c: Context<APIContext>): string => {
    const id = c.req.param(`id`) ?? ``
    if (!isUuid(id)) throw new BlogError(`POST_NOT_FOUND`, `This post does not exist.`)
    return id.toLowerCase()
  }

  const route = new Hono<APIContext>()
  route.onError((error, c) => {
    if (error instanceof BlogVersionConflictError) {
      return errorResponse(c, `conflict`, {
        message: error.message,
        reason: error.code,
        details: { currentVersion: error.currentVersion },
      })
    }
    if (error instanceof BlogError) {
      const status = statusOf(error)
      return errorResponse(c, codeForStatus(status), {
        message: error.message,
        reason: error.code,
        status,
        fields: error.fields,
        ...(error.field && { details: { field: error.field } }),
      })
    }
    throw error
  })

  return route
    .get(`/blog/posts`, limit, async (c) => {
      const query = (c.req.query(`q`) ?? ``).trim().slice(0, BLOG_SEARCH_MAX_LENGTH)
      const status = parseBlogStatusFilter(c.req.query(`status`) ?? null)
      const list = await blog.list({ status, query })
      const gaps = sharingGaps ? await sharingGaps() : { activeChannels: 0, toDo: {} }
      const answer: AdminBlogListResponse = {
        ...list,
        posts: c.req.query(`sharing`) === `todo`
          ? list.posts.filter((post) => (gaps.toDo[post.id] ?? 0) > 0)
          : list.posts,
        sharing: {
          activeChannels: gaps.activeChannels,
          needsSharing: Object.keys(gaps.toDo).length,
          toDo: gaps.toDo,
        },
      }
      return c.json(answer)
    })
    .get(`/blog/posts/:id`, limit, async (c) => {
      const post = await blog.get(idOf(c))
      if (!post) throw new BlogError(`POST_NOT_FOUND`, `This post does not exist.`)
      return c.json({ post })
    })
    .get(`/blog/posts/:id/revisions`, limit, async (c) => {
      const revisions = await blog.revisions(idOf(c))
      if (!revisions) throw new BlogError(`POST_NOT_FOUND`, `This post does not exist.`)
      const answer: BlogRevisionListResponse = { revisions }
      return c.json(answer)
    })
    .get(`/blog/posts/:id/revisions/:revisionId`, limit, async (c) => {
      const id = idOf(c)
      const revisionId = c.req.param(`revisionId`) ?? ``
      const revision = isUuid(revisionId) ? await blog.revision(id, revisionId.toLowerCase()) : null
      if (!revision) {
        throw new BlogError(`REVISION_NOT_FOUND`, `This earlier version does not exist.`)
      }
      return c.json({ revision })
    })
    .post(`/blog/posts`, limit, async (c) => {
      const { id, ...input } = await readBody(c, blogPostCreateSchema)
      const post = await blog.create(id, parseBlogPostFields(input), actorOf(c))
      return c.json({ post }, 201)
    })
    .post(`/blog/posts/:id`, limit, async (c) => {
      const id = idOf(c)
      const { version, significantUpdate = false, ...input } = await readBody(
        c,
        blogPostUpdateSchema,
      )
      const fields = parseBlogPostEdit(input)
      return c.json({
        post: await blog.update(id, version, fields, significantUpdate, actorOf(c)),
      })
    })
    .post(`/blog/posts/:id/publish`, limit, async (c) => {
      const id = idOf(c)
      const body = await readBody(c, blogPublishSchema)
      const at = parsePublishTime(body.at, now())
      const list = body.newsletterList
      if (list != null && (!newsletterEnabled || !isSubscriberList(list))) {
        throw new BlogError(`NEWSLETTER_OFF`, `This post cannot be emailed: the newsletter is off.`)
      }
      return c.json({ post: await blog.publish(id, body.version, at, list, actorOf(c)) })
    })
    .post(`/blog/posts/:id/unschedule`, limit, async (c) => {
      const id = idOf(c)
      const { version } = await readBody(c, blogVersionSchema)
      return c.json({ post: await blog.unschedule(id, version, actorOf(c)) })
    })
    .post(`/blog/posts/:id/unpublish`, limit, async (c) => {
      const id = idOf(c)
      const { version } = await readBody(c, blogVersionSchema)
      return c.json({ post: await blog.unpublish(id, version, actorOf(c)) })
    })
    .post(`/blog/posts/:id/change-url`, limit, async (c) => {
      const id = idOf(c)
      const body = await readBody(c, blogChangeUrlSchema)
      const slug = body.slug.trim()
      const problem = blogSlugProblem(slug)
      if (problem) throw new BlogError(`INVALID_REQUEST`, problem, `slug`)
      return c.json({ post: await blog.changeUrl(id, body.version, slug, actorOf(c)) })
    })
    .post(`/blog/posts/:id/delete`, limit, async (c) => {
      const id = idOf(c)
      const { version } = await readBody(c, blogVersionSchema)
      await blog.delete(id, version, actorOf(c))
      return c.json({ deleted: true })
    })
    .get(`/blog/topics`, limit, async (c) => c.json({ topics: await blog.topics() }))
    .get(`/blog/originals`, limit, async (c) => {
      const id = c.req.query(`id`)?.toLowerCase()
      if (id !== undefined && id !== ``) {
        if (!isUuid(id)) {
          const empty: AdminBlogOriginalsResponse = { originals: [] }
          return c.json(empty)
        }
        const answer: AdminBlogOriginalsResponse = {
          originals: await blog.originals({ query: ``, id }),
        }
        return c.json(answer)
      }
      const query = (c.req.query(`q`) ?? ``).trim().slice(0, BLOG_SEARCH_MAX_LENGTH)
      const excludeIdParam = c.req.query(`excludeId`)?.toLowerCase()
      const excludeId = excludeIdParam && isUuid(excludeIdParam) ? excludeIdParam : null
      const excludeLanguageParam = c.req.query(`excludeLanguage`)
      const excludeLanguage = excludeLanguageParam &&
          (LANGUAGES as readonly string[]).includes(excludeLanguageParam)
        ? excludeLanguageParam as Language
        : null
      const answer: AdminBlogOriginalsResponse = {
        originals: await blog.originals({ query, excludeId, excludeLanguage }),
      }
      return c.json(answer)
    })
    .get(`/blog/covers/:file`, limit, async (c) => {
      const file = c.req.param(`file`) ?? ``
      if (!COVER_FILE.test(file)) {
        return errorResponse(c, `not_found`, {
          message: `This cover file does not exist.`,
          status: 404,
        })
      }
      const response = await serveFile(c.req.raw, join(SEED_COVERS_DIR, file), {
        cacheControl: COVER_CACHE_CONTROL,
      })
      if (!response) {
        return errorResponse(c, `not_found`, {
          message: `This cover file does not exist.`,
          status: 404,
        })
      }
      response.headers.set(`x-content-type-options`, `nosniff`)
      response.headers.set(
        `content-security-policy`,
        file.endsWith(`.svg`) ? COVER_SVG_CSP : COVER_WEBP_CSP,
      )
      return response
    })
    .post(`/blog/preview`, limit, async (c) => {
      const { bodyMd } = await readBody(c, blogPreviewSchema)
      const rendered: BlogPreviewBody = renderBlogPreview(bodyMd)
      return c.json(rendered)
    })
    .get(`/blog/newsletter`, limit, async (c) => {
      const answer: BlogNewsletterResponse = {
        enabled: newsletterEnabled,
        lists: newsletterEnabled ? await blog.confirmedSubscribers() : [],
        siteUrl,
      }
      return c.json(answer)
    })
}

/** The service over the app's database. */
export function createAdminBlog(sql: postgres.Sql): AdminBlogService {
  const repository = new PostgresBlogRepository(sql)
  return {
    list: (filter) => repository.list(filter),
    originals: (filter) => repository.originals(filter),
    get: (id) => repository.get(id),
    revisions: (id) => repository.revisions(id),
    revision: (id, revisionId) => repository.revision(id, revisionId),
    topics: () => repository.topics(),
    create: (id, fields, actor) => repository.create(id, fields, actor),
    update: (id, version, fields, significant, actor) =>
      repository.update(id, version, fields, significant, actor),
    publish: (id, version, at, list, actor) => repository.publish(id, version, at, list, actor),
    unschedule: (id, version, actor) => repository.unschedule(id, version, actor),
    unpublish: (id, version, actor) => repository.unpublish(id, version, actor),
    changeUrl: (id, version, slug, actor) => repository.changeUrl(id, version, slug, actor),
    delete: (id, version, actor) => repository.delete(id, version, actor),
    async confirmedSubscribers() {
      // A subscriber with no language counts as the main language's, as the issue's send does.
      const rows = await sql<{ list: string; language: Language; confirmed: number }[]>`
        SELECT list_id AS list, COALESCE(language, ${DEFAULT_LANGUAGE}) AS language,
          COUNT(*)::int AS confirmed
        FROM subscribers
        WHERE list_id IN ${sql([...SUBSCRIBER_LISTS])}
        GROUP BY 1, 2
      `
      return SUBSCRIBER_LISTS.map((list) => ({
        list,
        byLanguage: Object.fromEntries(
          rows.filter((row) => row.list === list).map((row) => [row.language, row.confirmed]),
        ),
      }))
    },
  }
}

/** Whether a post can be emailed with `setup`: subscriptions on and the website's address set. */
export function blogNewsletterEnabled(setup: SubscribersSetup | null): boolean {
  return typeof setup?.siteUrl === `string`
}

/**
 * The blog module: posts, publishing, the newsletter send, the sharing channels and the approval
 * of a post's video. The checklist
 * reads Umami through a Stats reader of its own, with its own five-minute copy.
 */
export const blogAdminModule: AdminApiModule = {
  id: `blog`,
  routes: (
    {
      db,
      sql,
      files,
      subscribers,
      limit,
      uploads,
      now,
      siteUrl,
      websiteStats,
      linkedinExpiresAt,
      autoPostMissingKeys,
    },
  ) => {
    const sharing = new PostgresSharingRepository(sql)
    const stats = createWebsiteStats({
      setup: websiteStats.setup,
      missing: websiteStats.missing,
      sources: () => Promise.resolve([]),
      items: null,
    })
    return createAdminBlogRoutes({
      limit,
      now,
      blog: createAdminBlog(sql),
      newsletterEnabled: blogNewsletterEnabled(subscribers),
      siteUrl,
      sharingGaps: () => sharing.gaps(),
    }).route(
      `/`,
      createAdminSharingRoutes({
        limit,
        sharing,
        siteUrl,
        pathVisits: (path, since) => stats.pathVisits(path, since),
        linkedinExpiresAt: linkedinExpiresAt ?? null,
        autoPostMissingKeys: autoPostMissingKeys ?? {},
      }),
    ).route(
      `/`,
      createBlogVideoApprovalRoutes({
        limit,
        approval: createBlogVideoApproval({ db, sql, files }),
      }),
    ).route(
      `/`,
      createAdminBlogImageRoutes({ limit, uploads, images: createAdminBlogImages(sql, files) }),
    )
  },
}
