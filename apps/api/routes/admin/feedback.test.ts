import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { type AdminFeedbackListResponse, FeedbackError } from "@domain/feedback"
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
import { apiError } from "../../_testing/api-error.ts"
import { createAdminRoute } from "./+routes.ts"
import { ADMIN_API_MODULES } from "./registry.ts"
import { DEMO_REFUSED } from "./demo-guard.ts"
import { type AdminFeedbackService, createAdminFeedbackRoutes } from "./feedback.ts"

const ID = `019a2f6c-0c00-7000-8000-00000000f001`
const OPERATOR = 7
/** The operator of every test, with the request id the test session gives. */
const ACTOR = { userId: OPERATOR, requestId: `req-test-1` }

const page: AdminFeedbackListResponse = {
  items: [],
  status: `new`,
  page: 1,
  pageSize: 25,
  total: 0,
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const operator = () => buildAuthData({ user: { id: OPERATOR, role: UserRole.OPERATOR } })

/** The operator area with this module over a fake service that records every call. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = operator(),
  { fail = null as Error | null, publicDemoAdmin = false } = {},
) {
  const calls: unknown[][] = []
  const record = <T>(name: string, answer: T) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve(answer)
  }
  const feedback: AdminFeedbackService = {
    list: record(`list`, page),
    mark: record(`mark`, { changed: true }),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createAdminFeedbackRoutes({ limit: passThrough, feedback })],
    isPublicDemoAdmin: (userId) => Promise.resolve(publicDemoAdmin && userId === OPERATOR),
  })
  return { app: mountRoute(`/admin`, route, auth), calls }
}

function request(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin/feedback${path}`, { method, headers })
}

const ROUTES = [
  { method: `GET`, path: `` },
  { method: `POST`, path: `/${ID}/done` },
  { method: `POST`, path: `/${ID}/new` },
]

describe(`operator area: feedback routes`, () => {
  it(`is in the registry after the contact links, so the API mounts it in the rail's order`, () => {
    const ids = ADMIN_API_MODULES.map((module) => module.id)
    expect(ids.indexOf(`feedback`)).toBe(ids.indexOf(`contact-links`) + 1)
  })

  for (const route of ROUTES) {
    it(`answers 404 to a non-admin on ${route.method} ${route.path} and calls nothing`, async () => {
      const viewer = buildAuthData({ user: { id: OPERATOR, role: UserRole.VIEWER } })
      const { app, calls } = buildApp(viewer)
      expect((await request(app, route.method, route.path)).status).toBe(404)
      expect(calls).toEqual([])
    })
  }

  it(`refuses an operator's cross-site write with 403 and calls nothing`, async () => {
    const { app, calls } = buildApp()
    const response = await request(app, `POST`, `/${ID}/done`, { ...crossSiteHeaders })
    expect(response.status).toBe(403)
    expect(calls).toEqual([])
  })

  it(`lists the new items by default, and the status and page asked for`, async () => {
    const { app, calls } = buildApp()
    expect((await request(app, `GET`, ``)).status).toBe(200)
    expect((await request(app, `GET`, `?status=done&page=3`)).status).toBe(200)
    expect(calls).toEqual([[`list`, `new`, 1, false], [`list`, `done`, 3, false]])
  })

  it(`answers 400 to an unknown status or page, and lists nothing`, async () => {
    const { app, calls } = buildApp()
    for (const query of [`?status=all`, `?page=0`, `?page=x`, `?sort=old`]) {
      expect((await request(app, `GET`, query)).status).toBe(400)
    }
    expect(calls).toEqual([])
  })

  it(`marks an item done and new again as the operator, for the audit row`, async () => {
    const { app, calls } = buildApp()
    const done = await request(app, `POST`, `/${ID}/done`)
    expect(await done.json()).toEqual({ changed: true })
    await request(app, `POST`, `/${ID}/new`)
    expect(calls).toEqual([[`mark`, ID, true, ACTOR], [`mark`, ID, false, ACTOR]])
  })

  it(`answers 404 for an id that is no UUID, and for one the service does not find`, async () => {
    const { app, calls } = buildApp()
    const bad = await request(app, `POST`, `/not-an-id/done`)
    expect(bad.status).toBe(404)
    expect(calls).toEqual([])

    const gone = buildApp(operator(), {
      fail: new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`),
    })
    const response = await request(gone.app, `POST`, `/${ID}/done`)
    expect(response.status).toBe(404)
    expect((await apiError(response)).reason).toBe(`FEEDBACK_NOT_FOUND`)
  })

  it(`refuses the public demo's admin a mark with 403, and shows it only the fake people's`, async () => {
    const { app, calls } = buildApp(operator(), { publicDemoAdmin: true })
    for (const path of [`/${ID}/done`, `/${ID}/new`]) {
      const response = await request(app, `POST`, path)
      expect(response.status).toBe(403)
      expect((await apiError(response)).message).toBe(DEMO_REFUSED)
    }
    expect((await request(app, `GET`, ``)).status).toBe(200)
    expect(calls).toEqual([[`list`, `new`, 1, true]])
  })
})
