import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import type { AdminBlogComment } from "@domain/blog"
import { UserRole } from "@domain/identity"
import type { APIContext } from "../../_types.ts"
import { apiError } from "../../_testing/api-error.ts"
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
import {
  type AdminBlogCommentsService,
  BLOG_COMMENT_NOT_FOUND,
  createAdminBlogCommentsRoutes,
} from "./blog-comments.ts"

const ID = `019a2f6c-0c00-7000-8000-00000000d001`
const UNKNOWN = `019a2f6c-0c00-7000-8000-00000000d002`
const ACTOR = { userId: 7, requestId: `req-test-1` }

const comment: AdminBlogComment = {
  id: ID,
  authorName: `Maya Chen`,
  body: `Nice post.`,
  createdAt: `2026-12-16T10:00:00.000Z`,
  status: `pending`,
  moderatedAt: null,
  postId: `019a2f6c-0c00-7000-8000-00000000a001`,
  postTitle: `Hello`,
  postSlug: `hello-world`,
  authorId: 3,
  authorEmail: `maya@example.com`,
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

/** The operator area with this module over a fake service that records every call. */
function buildApp(role: UserRole = UserRole.OPERATOR) {
  const calls: unknown[][] = []
  const comments: AdminBlogCommentsService = {
    list: (status, limit) => (calls.push([`list`, status, limit]), Promise.resolve([comment])),
    moderate: (
      id,
      to,
      actor,
    ) => (calls.push([`moderate`, id, to, actor]),
      Promise.resolve(id === ID ? { ...comment, status: to } : null)),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createAdminBlogCommentsRoutes({ limit: passThrough, comments })],
  })
  return { app: mountRoute(`/admin`, route, buildAuthData({ user: { id: 7, role } })), calls }
}

function request(
  app: ReturnType<typeof buildApp>[`app`],
  path: string,
  method = `GET`,
  headers: Readonly<Record<string, string>> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/blog/comments${path}`, { method, headers })
}

describe(`operator area: blog comment routes`, () => {
  it(`answers 404 to a viewer on every path and calls nothing`, async () => {
    const { app, calls } = buildApp(UserRole.VIEWER)

    for (
      const [method, path] of [[`GET`, ``], [`POST`, `/${ID}/approve`], [`POST`, `/${ID}/remove`]]
    ) {
      expect((await request(app, path, method)).status).toBe(404)
    }
    expect(calls).toEqual([])
  })

  it(`lists the waiting comments, 50 at most, when no filter is given`, async () => {
    const { app, calls } = buildApp()

    const response = await request(app, ``)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ comments: [comment] })
    expect(calls).toEqual([[`list`, `pending`, 50]])
  })

  it(`lists the status and the limit it is asked for`, async () => {
    const { app, calls } = buildApp()

    await request(app, `?status=approved&limit=100`)

    expect(calls).toEqual([[`list`, `approved`, 100]])
  })

  it(`refuses a status that is none of the three and a limit out of range with 400`, async () => {
    const { app, calls } = buildApp()

    for (const query of [`?status=spam`, `?limit=0`, `?limit=101`, `?limit=abc`, `?limit=1.5`]) {
      expect((await request(app, query)).status).toBe(400)
    }
    expect(calls).toEqual([])
  })

  it(`approves a comment as the operator and answers it after the move`, async () => {
    const { app, calls } = buildApp()

    const response = await request(app, `/${ID}/approve`, `POST`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ comment: { ...comment, status: `approved` } })
    expect(calls).toEqual([[`moderate`, ID, `approved`, ACTOR]])
  })

  it(`removes a comment as the operator and answers it after the move`, async () => {
    const { app, calls } = buildApp()

    const response = await request(app, `/${ID}/remove`, `POST`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ comment: { ...comment, status: `removed` } })
    expect(calls).toEqual([[`moderate`, ID, `removed`, ACTOR]])
  })

  it(`answers 404 for an unknown id and for an id that is no UUID`, async () => {
    const { app, calls } = buildApp()

    for (const id of [UNKNOWN, `not-a-uuid`]) {
      const response = await request(app, `/${id}/approve`, `POST`)
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(BLOG_COMMENT_NOT_FOUND)
    }
    expect(calls).toEqual([[`moderate`, UNKNOWN, `approved`, ACTOR]])
  })

  it(`refuses a cross-site moderation with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()

    const response = await request(app, `/${ID}/approve`, `POST`, crossSiteHeaders)

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })
})
