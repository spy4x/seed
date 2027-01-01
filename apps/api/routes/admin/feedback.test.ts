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
  { fail = null as Error | null, publicDemoAdmin = false, demo = false, changed = true } = {},
) {
  const calls: unknown[][] = []
  const record = <T>(name: string, answer: T) => (...args: unknown[]) => {
    calls.push([name, ...args])
    return fail ? Promise.reject(fail) : Promise.resolve(answer)
  }
  const feedback: AdminFeedbackService = {
    list: record(`list`, page),
    mark: record(`mark`, { changed: true }),
    setTestimonialApproval: record(`approval`, { changed }),
    reply: record(`reply`, undefined),
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [createAdminFeedbackRoutes({ limit: passThrough, feedback, demo })],
    isPublicDemoAdmin: (userId) => Promise.resolve(publicDemoAdmin && userId === OPERATOR),
  })
  return { app: mountRoute(`/admin`, route, auth), calls }
}

function request(
  app: ReturnType<typeof buildApp>[`app`],
  method: string,
  path: string,
  headers: Record<string, string> = sameOriginHeaders,
  body?: string,
) {
  return app.request(`${API_URL}/admin/feedback${path}`, { method, headers, body })
}

const REPLY_ID = `019a2f6c-0c00-7000-8000-00000000f0a1`

/** Sends a reply to the item with `body` as its JSON. */
function sendReply(
  app: ReturnType<typeof buildApp>[`app`],
  body: unknown = { id: REPLY_ID, message: `Fixed.` },
  id = ID,
) {
  const headers = { ...sameOriginHeaders, "content-type": `application/json` }
  return request(app, `POST`, `/${id}/reply`, headers, JSON.stringify(body))
}

const ROUTES = [
  { method: `GET`, path: `` },
  { method: `POST`, path: `/${ID}/done` },
  { method: `POST`, path: `/${ID}/new` },
  { method: `POST`, path: `/${ID}/approve` },
  { method: `POST`, path: `/${ID}/withdraw` },
  { method: `POST`, path: `/${ID}/reply` },
]

describe(`operator area: feedback routes`, () => {
  it(`is in the registry after the catalog, so the API mounts it in the rail's order`, () => {
    const ids = ADMIN_API_MODULES.map((module) => module.id)
    expect(ids.indexOf(`feedback`)).toBe(ids.indexOf(`catalog`) + 1)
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
    for (const action of [`done`, `approve`, `withdraw`]) {
      const response = await request(app, `POST`, `/${ID}/${action}`, { ...crossSiteHeaders })
      expect(response.status).toBe(403)
    }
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

  for (const [action, approved] of [[`approve`, true], [`withdraw`, false]] as const) {
    it(`${action} passes the operator and reports changes and retries`, async () => {
      for (const changed of [true, false]) {
        const { app, calls } = buildApp(operator(), { changed })
        const response = await request(app, `POST`, `/${ID}/${action}`)
        expect(response.status).toBe(200)
        expect(await response.json()).toEqual({ changed })
        expect(calls).toEqual([[`approval`, ID, approved, ACTOR]])
      }
    })

    it(`${action} rejects malformed ids before storage and reports missing feedback`, async () => {
      const { app, calls } = buildApp(operator(), {
        fail: new FeedbackError(`FEEDBACK_NOT_FOUND`, `This feedback does not exist.`),
      })
      const bad = await request(app, `POST`, `/bad/${action}`)
      expect(bad.status).toBe(404)
      expect((await apiError(bad)).reason).toBe(`FEEDBACK_NOT_FOUND`)
      expect(calls).toEqual([])
      const response = await request(app, `POST`, `/${ID}/${action}`)
      expect(response.status).toBe(404)
      expect((await apiError(response)).reason).toBe(`FEEDBACK_NOT_FOUND`)
    })
  }

  it(`reports refused approval when the sender did not consent`, async () => {
    const { app } = buildApp(operator(), {
      fail: new FeedbackError(
        `INVALID_REQUEST`,
        `The sender did not agree to be quoted.`,
        `mayQuote`,
      ),
    })
    const response = await request(app, `POST`, `/${ID}/approve`)
    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
  })

  it(`refuses public demo writes and requests only seeded feedback`, async () => {
    const { app, calls } = buildApp(operator(), { publicDemoAdmin: true })
    for (const path of [`/${ID}/done`, `/${ID}/new`, `/${ID}/approve`, `/${ID}/withdraw`]) {
      const response = await request(app, `POST`, path)
      expect(response.status).toBe(403)
      expect((await apiError(response)).message).toBe(DEMO_REFUSED)
    }
    expect((await request(app, `GET`, ``)).status).toBe(200)
    expect((await request(app, `GET`, `?status=approved&page=2`)).status).toBe(200)
    expect(calls).toEqual([[`list`, `new`, 1, true], [`list`, `approved`, 2, true]])
  })

  it(`replies as the operator, with the message trimmed and its id in lower case`, async () => {
    const { app, calls } = buildApp()
    const body = { id: REPLY_ID.toUpperCase(), message: ` Fixed.\n\nThanks! ` }
    const response = await sendReply(app, body)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ id: REPLY_ID })
    expect(calls).toEqual([[`reply`, ID, { id: REPLY_ID, message: `Fixed.\n\nThanks!` }, ACTOR]])
  })

  it(`answers 400 naming the field to fix, and sends nothing`, async () => {
    const { app, calls } = buildApp()
    const refused = async (body: unknown) => {
      const response = await sendReply(app, body)
      expect(response.status).toBe(400)
      return (await apiError(response)).fields
    }
    expect(await refused({ id: REPLY_ID, message: ` \n` })).toEqual({
      message: { code: `required` },
    })
    expect(await refused({ id: REPLY_ID, message: `a`.repeat(2001) })).toEqual({
      message: { code: `maxLength`, values: { rule: 2000 } },
    })
    expect(Object.keys(await refused({ id: `reply-1`, message: `Hi` }) ?? {})).toEqual([`id`])
    expect(calls).toEqual([])
  })

  it(`says why a reply was refused: item gone, no proven address, id of another item`, async () => {
    for (
      const [code, status] of [
        [`FEEDBACK_NOT_FOUND`, 404],
        [`FEEDBACK_NO_ADDRESS`, 409],
        [`FEEDBACK_REPLY_ID_TAKEN`, 409],
      ] as const
    ) {
      const { app } = buildApp(operator(), { fail: new FeedbackError(code, `No.`) })
      const response = await sendReply(app)
      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(code)
    }
    const { app, calls } = buildApp()
    expect((await sendReply(app, undefined, `not-an-id`)).status).toBe(404)
    expect(calls).toEqual([])
  })

  it(`refuses a reply to every operator of a demo, the private admin too`, async () => {
    for (const options of [{ demo: true }, { publicDemoAdmin: true }]) {
      const { app, calls } = buildApp(operator(), options)
      const response = await sendReply(app)
      expect(response.status).toBe(403)
      expect((await apiError(response)).message).toBe(DEMO_REFUSED)
      expect(calls).toEqual([])
    }
  })
})
