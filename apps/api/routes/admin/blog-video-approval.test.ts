import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { BlogVideoError, type PostVideoDetail, PostVideoKind, PostVideoStatus } from "@domain/blog"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { apiError } from "../../_testing/api-error.ts"
import type { BlogVideoApproval } from "../../services/blog-video-approval.ts"
import { createAdminRoute } from "./+routes.ts"
import { createBlogVideoApprovalRoutes } from "./blog-video-approval.ts"

const POST_ID = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7100`
const ACTOR = { userId: 7, requestId: `req-test-1` }
const VIDEO: PostVideoDetail = {
  id: `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7200`,
  postId: POST_ID,
  kind: PostVideoKind.VIDEO,
  contentType: `video/mp4`,
  size: 1000,
  status: PostVideoStatus.DRAFT,
  cutVersion: 1,
  approvedAt: null,
  approvedByName: null,
  createdAt: `2026-12-01T00:00:00.000Z`,
  updatedAt: `2026-12-01T00:00:00.000Z`,
  title: null,
  description: null,
  chapters: [],
  publishAt: null,
  sends: [],
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

/** The operator area with the approval routes over a fake service that records every call. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = buildAuthData({
    user: { id: 7, role: UserRole.OPERATOR },
  }),
  fail: Error | null = null,
) {
  const calls: unknown[][] = []
  const answer = (name: string) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve({ video: VIDEO })
  }
  const approval: BlogVideoApproval = {
    list: (postId) => (calls.push([`list`, postId]), Promise.resolve({ videos: [VIDEO] })),
    editDraft: answer(`editDraft`),
    approve: answer(`approve`),
    withdraw: answer(`withdraw`),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createBlogVideoApprovalRoutes({ limit: passThrough, approval })],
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

const BASE = `/posts/${POST_ID}/videos`
const TEXT = { title: `A title`, description: `Words`, chapters: [] }

/** Every approval path, each with a body it accepts. */
const ROUTES: { method: string; path: string; body?: unknown }[] = [
  { method: `GET`, path: BASE },
  { method: `PUT`, path: `${BASE}/video`, body: TEXT },
  { method: `POST`, path: `${BASE}/video/approve`, body: { cutVersion: 1 } },
  { method: `POST`, path: `${BASE}/video/withdraw` },
]

describe(`operator area: video approval routes`, () => {
  for (const route of ROUTES) {
    it(`answers 404 to a viewer on ${route.method} ${route.path} and calls nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls } = buildApp(viewer)
      const response = await request(app, route.method, route.path, route.body)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
    })

    it(`answers 401 without a session on ${route.method} ${route.path}, an upload token or not`, async () => {
      const { app, calls } = buildApp(null)
      const response = await request(app, route.method, route.path, route.body, {
        ...sameOriginWithoutCookieHeaders,
        authorization: `Bearer tpu_${`a`.repeat(43)}`,
      })

      expect(response.status).toBe(401)
      expect(calls).toEqual([])
    })

    it(`answers an operator on ${route.method} ${route.path}`, async () => {
      const { app } = buildApp()
      const response = await request(app, route.method, route.path, route.body)

      expect(response.status).toBe(200)
    })
  }

  it(`passes the post, kind, body and operator to the service`, async () => {
    const { app, calls } = buildApp()
    await request(app, `GET`, BASE)
    await request(app, `PUT`, `${BASE}/short`, TEXT)
    await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 2 })
    await request(app, `POST`, `${BASE}/short/withdraw`)

    expect(calls).toEqual([
      [`list`, POST_ID],
      [`editDraft`, POST_ID, PostVideoKind.SHORT, TEXT, ACTOR],
      [`approve`, POST_ID, PostVideoKind.VIDEO, { cutVersion: 2 }, ACTOR],
      [`withdraw`, POST_ID, PostVideoKind.SHORT, ACTOR],
    ])
  })

  it(`refuses an operator's cross-site approve with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 1 }, {
      ...crossSiteHeaders,
    })

    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`answers a kind other than video or short 400 and a post id that is no UUID 404`, async () => {
    const { app, calls } = buildApp()
    const kind = await request(app, `POST`, `${BASE}/film/withdraw`)
    const post = await request(app, `GET`, `/posts/not-a-uuid/videos`)

    expect([kind.status, (await apiError(kind)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect([post.status, (await apiError(post)).reason]).toEqual([404, `POST_NOT_FOUND`])
    expect(calls).toEqual([])
  })

  it(`answers a body that is not JSON 400 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`${API_URL}/admin/blog${BASE}/video/approve`, {
      method: `POST`,
      headers: { ...sameOriginHeaders },
      body: `{cutVersion`,
    })

    expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect(calls).toEqual([])
  })

  for (
    const code of [
      `VIDEO_NOT_DRAFT`,
      `VIDEO_CUT_CHANGED`,
      `VIDEO_NOT_APPROVED`,
      `VIDEO_ALREADY_SENT`,
    ] as const
  ) {
    it(`answers the service's ${code} with 409 and that reason`, async () => {
      const { app } = buildApp(undefined, new BlogVideoError(code, `Refused`))
      const response = await request(app, `POST`, `${BASE}/video/approve`, { cutVersion: 1 })

      expect([response.status, (await apiError(response)).reason]).toEqual([409, code])
    })
  }
})
