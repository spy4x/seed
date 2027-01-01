import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { BlogError, type BlogPost, type BlogRevision, BlogVersionConflictError } from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminRoute } from "./+routes.ts"
import { ADMIN_API_MODULES } from "./registry.ts"
import {
  type AdminBlogService,
  BLOG_BODY_MAX_BYTES,
  blogNewsletterEnabled,
  createAdminBlogRoutes,
} from "./blog.ts"
import { apiError } from "../../_testing/api-error.ts"

const ID = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed703d`
const NOW = new Date(`2026-10-23T10:00:00.000Z`)

const post: BlogPost = {
  id: ID,
  slug: `hello-world`,
  title: `Hello`,
  seoTitle: null,
  description: `A post.`,
  tldr: [],
  topic: null,
  coverUrl: null,
  coverAlt: null,
  coverFile: null,
  intro: null,
  relatedFeature: null,
  bodyMd: `Hi`,
  language: `en`,
  translationOf: null,
  status: `draft`,
  publishAt: null,
  publishedAt: null,
  contentUpdatedAt: null,
  authorId: 7,
  authorName: `Maya Chen`,
  authorUrl: null,
  newsletterList: null,
  newsletterSentAt: null,
  newsletterRecipients: null,
  crosspostedAt: null,
  devtoUrl: null,
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  version: 1,
}

const REVISION_ID = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7041`

/** The post's one earlier version. */
const revision: BlogRevision = {
  id: REVISION_ID,
  savedAt: NOW.toISOString(),
  savedBy: `Maya Chen`,
  title: `Hello`,
  slug: `hello-world`,
  description: `A post.`,
  seoTitle: null,
  tldr: [],
  topic: null,
  coverUrl: null,
  coverAlt: null,
  intro: null,
  relatedFeature: null,
  authorUrl: null,
  bodyMd: `Hi, as it was`,
  language: `en`,
  translationOf: null,
}

const FIELDS = {
  title: `Hello`,
  slug: `hello-world`,
  description: `A post.`,
  bodyMd: `Hi`,
}

/** The operator of every test, with the request id the test session gives. */
const ACTOR = { userId: 7, requestId: `req-test-1` }

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/**
 * The operator area with the blog module over a fake service that records every call; `fail`
 * makes every write throw it.
 */
function buildApp(
  auth: APIContext["Variables"]["auth"] = operator(),
  {
    newsletterEnabled = true,
    fail = null as Error | null,
    siteUrl = `https://www.example.com` as string | null,
  } = {},
) {
  const calls: unknown[][] = []
  const write = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve(post)
  }
  const blog: AdminBlogService = {
    list: (
      filter,
    ) => (calls.push([`list`, filter]),
      Promise.resolve({ posts: [], counts: { all: 0, draft: 0, scheduled: 0, published: 0 } })),
    get: (id) => (calls.push([`get`, id]), Promise.resolve(id === ID ? post : null)),
    revisions: (id) => (
      calls.push([`revisions`, id]),
        Promise.resolve(
          id === ID
            ? [{
              id: REVISION_ID,
              savedAt: revision.savedAt,
              savedBy: revision.savedBy,
              title: revision.title,
            }]
            : null,
        )
    ),
    revision: (id, revisionId) => (
      calls.push([`revision`, id, revisionId]),
        Promise.resolve(id === ID && revisionId === REVISION_ID ? revision : null)
    ),
    topics: () => (calls.push([`topics`]), Promise.resolve([{ topic: `Product`, count: 2 }])),
    originals: (filter) => (calls.push([`originals`, filter]), Promise.resolve([])),
    create: write(`create`),
    update: write(`update`),
    publish: write(`publish`),
    unschedule: write(`unschedule`),
    unpublish: write(`unpublish`),
    changeUrl: write(`changeUrl`),
    delete: (
      ...args
    ) => (calls.push([`delete`, ...args]), fail ? Promise.reject(fail) : Promise.resolve()),
    confirmedSubscribers:
      () => (calls.push([`confirmed`]),
        Promise.resolve([{ list: `news`, byLanguage: { en: 12 } }])),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [
      createAdminBlogRoutes({
        limit: passThrough,
        blog,
        newsletterEnabled,
        siteUrl,
        now: () => NOW,
      }),
    ],
  })
  return { app: mountRoute(`/admin`, route, auth), calls }
}

function request(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/blog${path}`, {
    method,
    headers: { ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

/** Every path of the blog module, each with a body it accepts. */
const ROUTES: { method: string; path: string; body?: unknown }[] = [
  { method: `GET`, path: `/posts` },
  { method: `GET`, path: `/posts/${ID}` },
  { method: `GET`, path: `/posts/${ID}/revisions` },
  { method: `GET`, path: `/posts/${ID}/revisions/${REVISION_ID}` },
  { method: `POST`, path: `/posts`, body: { id: ID, ...FIELDS } },
  { method: `POST`, path: `/posts/${ID}`, body: { ...FIELDS, version: 1 } },
  { method: `POST`, path: `/posts/${ID}/publish`, body: { version: 1 } },
  { method: `POST`, path: `/posts/${ID}/unschedule`, body: { version: 1 } },
  { method: `POST`, path: `/posts/${ID}/unpublish`, body: { version: 1 } },
  { method: `POST`, path: `/posts/${ID}/change-url`, body: { version: 1, slug: `new-address` } },
  { method: `POST`, path: `/posts/${ID}/delete`, body: { version: 1 } },
  { method: `GET`, path: `/topics` },
  { method: `GET`, path: `/originals` },
  { method: `POST`, path: `/preview`, body: { bodyMd: `Hi` } },
  { method: `GET`, path: `/newsletter` },
]

describe(`operator area: blog routes`, () => {
  it(`is in the registry after the newsletter, so the API mounts it in the rail's order`, () => {
    const ids = ADMIN_API_MODULES.map((module) => module.id)
    expect(ids.indexOf(`blog`)).toBe(ids.indexOf(`newsletter`) + 1)
  })

  for (const route of ROUTES) {
    it(`answers 404 to a viewer on ${route.method} ${route.path} and calls nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls } = buildApp(viewer)
      const response = await request(app, route.method, route.path, route.body)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
    })

    it(`answers an operator on ${route.method} ${route.path}`, async () => {
      const { app } = buildApp()
      const response = await request(app, route.method, route.path, route.body)

      expect(response.status).toBeLessThan(300)
    })
  }

  it(`refuses an operator's cross-site write with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}/delete`, { version: 1 }, {
      ...crossSiteHeaders,
    })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`creates a draft with the trimmed fields and the operator as actor`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts`, {
      id: ID,
      ...FIELDS,
      title: `  Hello  `,
      seoTitle: ` `,
      tldr: [` One `, ``],
    })

    expect(response.status).toBe(201)
    expect(calls).toEqual([[`create`, ID, {
      ...FIELDS,
      seoTitle: null,
      tldr: [`One`],
      topic: null,
      coverUrl: null,
      coverAlt: null,
      intro: null,
      relatedFeature: null,
      authorUrl: null,
      language: `en`,
      translationOf: null,
    }, ACTOR]])
  })

  it(`saves an author link trimmed, and an empty one as none (#730)`, async () => {
    const { app, calls } = buildApp()
    const save = (authorUrl: string) =>
      request(app, `POST`, `/posts/${ID}`, { ...FIELDS, version: 1, authorUrl })

    expect((await save(` https://example.com/about `)).status).toBe(200)
    expect((await save(``)).status).toBe(200)
    expect(calls.map((call) => (call[3] as { authorUrl: unknown }).authorUrl))
      .toEqual([`https://example.com/about`, null])
  })

  it(`answers 400 naming the field for an author link that is not https, and saves nothing (#730)`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}`, {
      ...FIELDS,
      version: 1,
      authorUrl: `http://example.com/about`,
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      reason: `INVALID_REQUEST`,
      details: { field: `authorUrl` },
    })
    expect(calls).toEqual([])
  })

  it(`answers 400 naming the field for a cover that is not https, and saves nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}`, {
      ...FIELDS,
      version: 1,
      coverUrl: `http://images.example.com/a.png`,
      coverAlt: `A chart`,
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      reason: `INVALID_REQUEST`,
      details: { field: `coverUrl` },
    })
    expect(calls).toEqual([])
  })

  it(`answers 400 to a body with a field the post does not have`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}`, {
      ...FIELDS,
      version: 1,
      status: `published`,
    })

    expect(response.status).toBe(400)
    expect(calls).toEqual([])
  })

  it(`answers 409 with the current version when the post moved on`, async () => {
    const { app } = buildApp(operator(), { fail: new BlogVersionConflictError(4) })
    const response = await request(app, `POST`, `/posts/${ID}`, { ...FIELDS, version: 2 })

    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({
      code: `conflict`,
      reason: `VERSION_CONFLICT`,
      details: { currentVersion: 4 },
    })
  })

  it(`answers 404 for a post that is gone and for an id that is no UUID`, async () => {
    const { app, calls } = buildApp(operator(), {
      fail: new BlogError(`POST_NOT_FOUND`, `gone`),
    })
    expect((await request(app, `POST`, `/posts/${ID}/unpublish`, { version: 1 })).status).toBe(404)
    expect((await request(app, `GET`, `/posts/not-a-uuid`)).status).toBe(404)
    expect((await request(app, `POST`, `/posts/x/delete`, { version: 1 })).status).toBe(404)
    expect(calls.map((call) => call[0])).toEqual([`unpublish`])
  })

  it(`lists a post's earlier versions without bodies, and answers one with every field (#418)`, async () => {
    const { app, calls } = buildApp()
    const list = await request(app, `GET`, `/posts/${ID}/revisions`)
    expect(await list.json()).toEqual({
      revisions: [{
        id: REVISION_ID,
        savedAt: NOW.toISOString(),
        savedBy: `Maya Chen`,
        title: `Hello`,
      }],
    })
    const one = await request(app, `GET`, `/posts/${ID}/revisions/${REVISION_ID}`)
    expect(await one.json()).toEqual({ revision })
    expect(calls).toEqual([[`revisions`, ID], [`revision`, ID, REVISION_ID]])
  })

  it(`answers 404 for the versions of a post that is gone, and for a version it does not have (#418)`, async () => {
    const { app, calls } = buildApp()
    const OTHER = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7099`
    expect((await request(app, `GET`, `/posts/${OTHER}/revisions`)).status).toBe(404)
    const missing = await request(app, `GET`, `/posts/${ID}/revisions/${OTHER}`)
    expect(missing.status).toBe(404)
    expect(await apiError(missing)).toMatchObject({ reason: `REVISION_NOT_FOUND` })
    expect((await request(app, `GET`, `/posts/${ID}/revisions/not-a-uuid`)).status).toBe(404)
    expect((await request(app, `GET`, `/posts/x/revisions`)).status).toBe(404)
    expect(calls).toEqual([[`revisions`, OTHER], [`revision`, ID, OTHER]])
  })

  it(`publishes now when no time is given, with the chosen list`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}/publish`, {
      version: 3,
      newsletterList: `news`,
    })

    expect(response.status).toBe(200)
    expect(calls).toEqual([[`publish`, ID, 3, null, `news`, ACTOR]])
  })

  it(`schedules for the time given, and refuses a time that has passed`, async () => {
    const { app, calls } = buildApp()
    const at = `2026-10-30T09:00:00.000Z`
    expect((await request(app, `POST`, `/posts/${ID}/publish`, { version: 1, at })).status).toBe(
      200,
    )
    const past = await request(app, `POST`, `/posts/${ID}/publish`, {
      version: 1,
      at: `2026-10-23T09:59:00.000Z`,
    })

    expect(past.status).toBe(400)
    expect(calls).toEqual([[`publish`, ID, 1, new Date(at), undefined, ACTOR]])
  })

  it(`passes a list left out on as "keep the post's list", also while the newsletter is off`, async () => {
    const { app, calls } = buildApp(operator(), { newsletterEnabled: false })
    const kept = await request(app, `POST`, `/posts/${ID}/publish`, { version: 2 })
    const dropped = await request(app, `POST`, `/posts/${ID}/publish`, {
      version: 2,
      newsletterList: null,
    })

    expect([kept.status, dropped.status]).toEqual([200, 200])
    expect(calls).toEqual([
      [`publish`, ID, 2, null, undefined, ACTOR],
      [`publish`, ID, 2, null, null, ACTOR],
    ])
  })

  it(`refuses to email a post while the newsletter is off, and publishes nothing`, async () => {
    const { app, calls } = buildApp(operator(), { newsletterEnabled: false })
    const response = await request(app, `POST`, `/posts/${ID}/publish`, {
      version: 1,
      newsletterList: `news`,
    })

    expect(response.status).toBe(409)
    expect((await apiError(response)).reason).toBe(`NEWSLETTER_OFF`)
    expect(calls).toEqual([])
  })

  it(`refuses to email a post to a list the app does not have`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}/publish`, {
      version: 1,
      newsletterList: `secret-list`,
    })

    expect(response.status).toBe(409)
    expect(calls).toEqual([])
  })

  it(`refuses a new address that is no slug, naming the field`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/posts/${ID}/change-url`, {
      version: 1,
      slug: `../admin`,
    })

    expect(response.status).toBe(400)
    expect((await apiError(response)).details).toEqual({ field: `slug` })
    expect(calls).toEqual([])
  })

  it(`answers the confirmed subscribers per list only while the newsletter is on, and the website's address always`, async () => {
    const on = buildApp()
    expect(await (await request(on.app, `GET`, `/newsletter`)).json()).toEqual({
      enabled: true,
      lists: [{ list: `news`, byLanguage: { en: 12 } }],
      siteUrl: `https://www.example.com`,
    })
    const off = buildApp(operator(), { newsletterEnabled: false })
    expect(await (await request(off.app, `GET`, `/newsletter`)).json()).toEqual({
      enabled: false,
      lists: [],
      siteUrl: `https://www.example.com`,
    })
    const unset = buildApp(operator(), { siteUrl: null })
    expect((await (await request(unset.app, `GET`, `/newsletter`)).json()).siteUrl).toBe(null)
    expect(off.calls).toEqual([])
  })

  it(`renders a preview without letting the Markdown's HTML through`, async () => {
    const { app } = buildApp()
    const response = await request(app, `POST`, `/preview`, {
      bodyMd: `<script>alert(1)</script>`,
    })
    const { html } = await response.json()

    expect(html).not.toContain(`<script`)
  })

  it(`reads the status filter and a search cut to its longest`, async () => {
    const { app, calls } = buildApp()
    await request(app, `GET`, `/posts?status=scheduled&q=${`a`.repeat(150)}`)
    await request(app, `GET`, `/posts?status=everything`)

    expect(calls).toEqual([
      [`list`, { status: `scheduled`, query: `a`.repeat(100) }],
      [`list`, { status: null, query: `` }],
    ])
  })

  it(`forwards valid originals search filters and drops invalid optional params (#2316)`, async () => {
    const { app, calls } = buildApp()
    const upperId = ID.toUpperCase()
    const res1 = await request(
      app,
      `GET`,
      `/originals?q=${`%20` + `b`.repeat(150)}&excludeId=${upperId}&excludeLanguage=de`,
    )
    const res2 = await request(
      app,
      `GET`,
      `/originals?q=hello&excludeId=not-a-uuid&excludeLanguage=xx`,
    )
    const res3 = await request(app, `GET`, `/originals?id=${upperId}`)

    expect(res1.status).toBe(200)
    expect(res2.status).toBe(200)
    expect(res3.status).toBe(200)
    expect(calls).toEqual([
      [`originals`, { query: `b`.repeat(100), excludeId: ID, excludeLanguage: `de` }],
      [`originals`, { query: `hello`, excludeId: null, excludeLanguage: null }],
      [`originals`, { query: ``, id: ID }],
    ])
  })

  it(`answers empty originals without querying the database for an invalid id (#2316)`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `GET`, `/originals?id=not-a-uuid`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ originals: [] })
    expect(calls).toEqual([])
  })

  it(`serves an existing cover SVG from SEED_COVERS_DIR with nosniff, private cache and SVG CSP`, async () => {
    const { app } = buildApp()
    const response = await request(app, `GET`, `/covers/account-deletion-and-data-export-gdpr.svg`)

    expect(response.status).toBe(200)
    expect(response.headers.get(`content-type`)).toContain(`image/svg+xml`)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(response.headers.get(`content-security-policy`)).toBe(
      `default-src 'none'; style-src 'unsafe-inline'`,
    )
    expect(response.headers.get(`cache-control`)).toBe(`private, max-age=86400`)
    expect(await response.text()).toContain(`<svg`)

    const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
    const viewerResponse = await request(
      buildApp(viewer).app,
      `GET`,
      `/covers/account-deletion-and-data-export-gdpr.svg`,
    )
    expect(viewerResponse.status).toBe(404)
  })

  it(`returns 404 for invalid cover filenames, traversal attempts, and missing files`, async () => {
    const { app } = buildApp()
    for (
      const name of [
        `..%2Fsecret.svg`,
        `blog-cover.ts`,
        `foo.png`,
        `bad%20name.svg`,
        `Upper.svg`,
        `does-not-exist.svg`,
      ]
    ) {
      const response = await request(app, `GET`, `/covers/${name}`)
      expect(response.status, name).toBe(404)
    }
  })
})

describe(`blogNewsletterEnabled`, () => {
  it(`needs both mail subscriptions and the public website's address`, () => {
    expect(blogNewsletterEnabled(null)).toBe(false)
    expect(blogNewsletterEnabled({ secret: `s`, previousSecrets: [] })).toBe(false)
    expect(
      blogNewsletterEnabled({ secret: `s`, previousSecrets: [], siteUrl: `https://example.com` }),
    ).toBe(true)
  })
})

describe(`operator area: blog body limit`, () => {
  it(`answers 400 INVALID_REQUEST with the post-too-long message over BLOG_BODY_MAX_BYTES without calling the service`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/preview`, {
      bodyMd: `a`.repeat(BLOG_BODY_MAX_BYTES + 1),
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      reason: `INVALID_REQUEST`,
      message: `This post is too long to save.`,
    })
    expect(calls).toEqual([])
  })
})
