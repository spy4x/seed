import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import { type AdminApiToken, ApiTokenAccess } from "@domain/api-tokens"
import type {
  PushDevicesUpdatedEvent,
  UserSignedOutEvent,
  WeeklyDigestUpdatedEvent,
} from "@api/cqrs/events.ts"
import type { APIContext } from "../../_types.ts"
import { OpenUploads } from "../../middlewares/open-uploads.ts"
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
import { createAdminRoute } from "./+routes.ts"
import {
  ADMIN_CREDENTIALS_NOT_FOUND,
  ADMIN_DEVICE_NOT_FOUND,
  ADMIN_DIGEST_ALREADY_OFF,
  ADMIN_TOKEN_ALREADY_REVOKED,
  ADMIN_TOKEN_NOT_FOUND,
  AdminApiTokensOutcome,
  type AdminApiTokensService,
  createAdminApiTokensRoutes,
} from "./api-tokens.ts"
import { ADMIN_OUTRANKED, ADMIN_SELF, ADMIN_USER_NOT_FOUND } from "./users.ts"
import { ADMIN_API_MODULES } from "./registry.ts"
import { CATALOG_DEFAULT_SETTINGS } from "@domain/catalog"
import type { AdminModuleContext } from "./module.ts"
import { apiError } from "../../_testing/api-error.ts"

const TOKEN_ID = "01920000-0000-7000-8000-000000000001"

const token: AdminApiToken = {
  id: TOKEN_ID,
  name: "CI",
  groupId: "01920000-0000-7000-8000-0000000000aa",
  groupName: "Family",
  access: ApiTokenAccess.WRITE,
  state: "live",
  createdAt: "2026-10-01T10:00:00.000Z",
  expiresAt: null,
  lastUsedAt: null,
  revokedAt: null,
  owner: { id: 42, firstName: "Ada", lastName: "Lovelace", email: "ada@example.com" },
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/** The whole operator area, with this module's service faked and every call to it recorded. */
function buildApp(
  auth: APIContext["Variables"]["auth"] = operator(),
  { outcome = AdminApiTokensOutcome.Done, person = true } = {},
) {
  const calls: unknown[][] = []
  const emitted: (PushDevicesUpdatedEvent | UserSignedOutEvent | WeeklyDigestUpdatedEvent)[] = []
  const service: AdminApiTokensService = {
    list: (filter) => (calls.push(["list", filter]),
      Promise.resolve({
        tokens: [token],
        total: 1,
        page: filter.page,
        pageSize: 25,
        counts: { live: 1, expired: 0, revoked: 0 },
      })),
    userTokens: (
      id,
    ) => (calls.push(["userTokens", id]), Promise.resolve(person ? { tokens: [token] } : null)),
    devices: (
      id,
    ) => (calls.push(["devices", id]), Promise.resolve(person ? { devices: [] } : null)),
    notifications: (
      id,
    ) => (calls.push(["notifications", id]),
      Promise.resolve(person ? { notifications: [], total: 0, unread: 0 } : null)),
    weeklyDigest: (
      id,
    ) => (calls.push(["weeklyDigest", id]),
      Promise.resolve(person ? { weeklyDigest: { on: false } } : null)),
    turnOffWeeklyDigest: (_c, actor, userId) => (
      calls.push(["turnOffWeeklyDigest", actor.user.id, userId]), Promise.resolve(outcome)
    ),
    revoke: (
      _c,
      actor,
      id,
    ) => (calls.push(["revoke", actor.user.id, id]), Promise.resolve(outcome)),
    credentials: (
      page,
    ) => (calls.push(["credentials", page]),
      Promise.resolve({ credentials: [], total: 0, page, pageSize: 25 })),
    removeCredentials: (_c, actor, id) => (
      calls.push(["removeCredentials", actor.user.id, id]), Promise.resolve(outcome)
    ),
    removeDevice: (_c, actor, userId, deviceId) => (
      calls.push(["removeDevice", actor.user.id, userId, deviceId]),
        Promise.resolve({
          outcome,
          devices: outcome === AdminApiTokensOutcome.Done ? [] : undefined,
        })
    ),
  }
  const context = {
    limit: passThrough,
    uploads: new OpenUploads(),
    emit: (
      event: PushDevicesUpdatedEvent | UserSignedOutEvent | WeeklyDigestUpdatedEvent,
    ) => emitted.push(event),
    now: () => new Date("2026-10-16T09:00:00.000Z"),
    catalog: { on: true, settings: CATALOG_DEFAULT_SETTINGS },
    websiteStats: {
      setup: null,
      missing: [],
      itemPath: `/{slug}`,
      app: { setup: null, missing: [] },
    },
  }
  // The real registry, with this module's service faked; the other modules never reach a database
  // in these requests.
  const modules = ADMIN_API_MODULES.map((module) =>
    module.id === `api-tokens`
      ? createAdminApiTokensRoutes({ ...context, service })
      : module.routes({ ...context, db: null } as unknown as AdminModuleContext)
  )
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules,
  })
  return { app: mountRoute("/admin", route, auth), calls, emitted }
}

/** Every path of the module. */
const ROUTES = [
  { method: "GET", path: "/admin/api-tokens" },
  { method: "GET", path: "/admin/api-tokens?kind=app&state=revoked&page=2" },
  { method: "POST", path: `/admin/api-tokens/${TOKEN_ID}/revoke` },
  { method: "GET", path: "/admin/users/42/api-tokens" },
  { method: "GET", path: "/admin/users/42/devices" },
  { method: "GET", path: "/admin/users/42/notifications" },
  { method: "POST", path: "/admin/users/42/devices/5/remove" },
  { method: "GET", path: "/admin/users/42/weekly-digest" },
  { method: "POST", path: "/admin/users/42/weekly-digest/off" },
  { method: "GET", path: "/admin/app-credentials?page=2" },
  { method: "POST", path: `/admin/app-credentials/${TOKEN_ID}/delete` },
]

function send(
  app: ReturnType<typeof buildApp>["app"],
  { method, path }: { method: string; path: string },
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}${path}`, { method, headers: { ...headers } })
}

describe("the api-tokens module's routes", () => {
  for (const route of ROUTES) {
    it(`answers 404 to a viewer on ${route.method} ${route.path} and does nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls, emitted } = buildApp(viewer)
      const response = await send(app, route)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
      expect(emitted).toEqual([])
    })

    it(`answers 401 without a session on ${route.method} ${route.path}`, async () => {
      const { app, calls } = buildApp(null)
      const response = await send(app, route, sameOriginWithoutCookieHeaders)

      expect(response.status).toBe(401)
      expect(calls).toEqual([])
    })
  }

  it("lists every token with the kind, state and page read from the query", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, ROUTES[1])

    expect(response.status).toBe(200)
    expect((await response.json()).tokens).toEqual([token])
    expect(calls).toEqual([["list", { kind: "app", state: "revoked", page: 2 }]])
  })

  it("reads a state it does not know as every token, on page 1", async () => {
    const { app, calls } = buildApp()
    await send(app, { method: "GET", path: "/admin/api-tokens?state=stolen&page=-3" })

    expect(calls).toEqual([["list", { kind: null, state: null, page: 1 }]])
  })

  it("answers one person's tokens, devices and notifications", async () => {
    const { app, calls } = buildApp()
    for (const route of ROUTES.slice(3, 6)) expect((await send(app, route)).status).toBe(200)

    expect(calls).toEqual([["userTokens", 42], ["devices", 42], ["notifications", 42]])
  })

  it("answers one person's weekly digest setting", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, ROUTES[7])

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ weeklyDigest: { on: false } })
    expect(calls).toEqual([["weeklyDigest", 42]])
  })

  it("answers 404 for the weekly digest of a person who is not there or an id that is no user id", async () => {
    const { app, calls } = buildApp(operator(), { person: false })
    const missing = await send(app, ROUTES[7])
    expect(missing.status).toBe(404)
    expect((await apiError(missing)).message).toBe(ADMIN_USER_NOT_FOUND)
    const bad = await send(app, { method: "GET", path: "/admin/users/abc/weekly-digest" })

    expect(bad.status).toBe(404)
    expect(calls).toEqual([["weeklyDigest", 42]])
  })

  it("turns a person's weekly digest off on behalf of the signed-in operator", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, ROUTES[8])

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ ok: true })
    expect(calls).toEqual([["turnOffWeeklyDigest", 7, 42]])
    expect(emitted.map((event) => [event.constructor.name, event.data.userId])).toEqual([
      ["WeeklyDigestUpdatedEvent", 42],
    ])
  })

  const digestRefusals = [
    { outcome: AdminApiTokensOutcome.UserNotFound, status: 404, error: ADMIN_USER_NOT_FOUND },
    { outcome: AdminApiTokensOutcome.Self, status: 403, error: ADMIN_SELF },
    { outcome: AdminApiTokensOutcome.Outranked, status: 403, error: ADMIN_OUTRANKED },
    { outcome: AdminApiTokensOutcome.Unchanged, status: 409, error: ADMIN_DIGEST_ALREADY_OFF },
  ]
  for (const { outcome, status, error } of digestRefusals) {
    it(`answers ${status} "${error}" when the service refuses to turn a digest off`, async () => {
      const { app, emitted } = buildApp(operator(), { outcome })
      const response = await send(app, ROUTES[8])

      expect(response.status).toBe(status)
      expect((await apiError(response)).message).toBe(error)
      expect(emitted).toEqual([])
    })
  }

  it("answers 404 to turning off the digest of an id that is no user id, without asking the service", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, { method: "POST", path: "/admin/users/abc/weekly-digest/off" })

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
    expect(emitted).toEqual([])
  })

  it("answers 404 for a person who is not there, or an id that is no user id", async () => {
    const { app, calls } = buildApp(operator(), { person: false })
    for (const route of ROUTES.slice(3, 6)) {
      const response = await send(app, route)
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(ADMIN_USER_NOT_FOUND)
    }
    const bad = await send(app, { method: "GET", path: "/admin/users/abc/devices" })
    expect(bad.status).toBe(404)
    expect(calls.length).toBe(3)
  })

  it("revokes a token on behalf of the signed-in operator", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, ROUTES[2])

    expect(response.status).toBe(200)
    expect(calls).toEqual([["revoke", 7, TOKEN_ID]])
  })

  it("answers 404 to a revoke of an id that is no UUID, without asking the service", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, { method: "POST", path: "/admin/api-tokens/42/revoke" })

    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_TOKEN_NOT_FOUND)
    expect(calls).toEqual([])
  })

  const refusals = [
    { outcome: AdminApiTokensOutcome.UserNotFound, status: 404, error: ADMIN_TOKEN_NOT_FOUND },
    { outcome: AdminApiTokensOutcome.Self, status: 403, error: ADMIN_SELF },
    { outcome: AdminApiTokensOutcome.Outranked, status: 403, error: ADMIN_OUTRANKED },
    { outcome: AdminApiTokensOutcome.Unchanged, status: 409, error: ADMIN_TOKEN_ALREADY_REVOKED },
  ]
  for (const { outcome, status, error } of refusals) {
    it(`answers ${status} "${error}" when the service refuses a revoke`, async () => {
      const { app } = buildApp(operator(), { outcome })
      const response = await send(app, ROUTES[2])

      expect(response.status).toBe(status)
      expect((await apiError(response)).message).toBe(error)
    })
  }

  it("lists app credentials by page and deletes one on behalf of the signed-in operator", async () => {
    const { app, calls } = buildApp()
    const listed = await send(app, ROUTES[9])
    const deleted = await send(app, ROUTES[10])

    expect(await listed.json()).toEqual({ credentials: [], total: 0, page: 2, pageSize: 25 })
    expect(await deleted.json()).toEqual({ ok: true })
    expect(calls).toEqual([["credentials", 2], ["removeCredentials", 7, TOKEN_ID]])
  })

  it("answers 404 to deleting app credentials whose id is no UUID, without asking the service", async () => {
    const { app, calls } = buildApp()
    const response = await send(app, { method: "POST", path: "/admin/app-credentials/42/delete" })

    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_CREDENTIALS_NOT_FOUND)
    expect(calls).toEqual([])
  })

  const credentialsRefusals = [
    {
      outcome: AdminApiTokensOutcome.UserNotFound,
      status: 404,
      error: ADMIN_CREDENTIALS_NOT_FOUND,
    },
    { outcome: AdminApiTokensOutcome.Self, status: 403, error: ADMIN_SELF },
    { outcome: AdminApiTokensOutcome.Outranked, status: 403, error: ADMIN_OUTRANKED },
  ]
  for (const { outcome, status, error } of credentialsRefusals) {
    it(`answers ${status} "${error}" when the service refuses to delete app credentials`, async () => {
      const { app } = buildApp(operator(), { outcome })
      const response = await send(app, ROUTES[10])

      expect(response.status).toBe(status)
      expect((await apiError(response)).message).toBe(error)
    })
  }

  it("removes a device, then tells the person's open tabs their devices changed", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, ROUTES[6])

    expect(response.status).toBe(200)
    expect(calls).toEqual([["removeDevice", 7, 42, 5]])
    expect(emitted.map((event) => [event.constructor.name, event.data.userId])).toEqual([
      ["PushDevicesUpdatedEvent", 42],
    ])
  })

  const deviceRefusals = [
    { outcome: AdminApiTokensOutcome.UserNotFound, status: 404, error: ADMIN_USER_NOT_FOUND },
    { outcome: AdminApiTokensOutcome.Self, status: 403, error: ADMIN_SELF },
    { outcome: AdminApiTokensOutcome.Outranked, status: 403, error: ADMIN_OUTRANKED },
    { outcome: AdminApiTokensOutcome.Unchanged, status: 404, error: ADMIN_DEVICE_NOT_FOUND },
  ]
  for (const { outcome, status, error } of deviceRefusals) {
    it(`answers ${status} "${error}" to a refused device removal and tells no tab`, async () => {
      const { app, emitted } = buildApp(operator(), { outcome })
      const response = await send(app, ROUTES[6])

      expect(response.status).toBe(status)
      expect((await apiError(response)).message).toBe(error)
      expect(emitted).toEqual([])
    })
  }

  it("refuses an operator's cross-site revoke, removal or deletion with 403 and does nothing", async () => {
    const { app, calls, emitted } = buildApp()
    expect((await send(app, ROUTES[2], crossSiteHeaders)).status).toBe(403)
    expect((await send(app, ROUTES[6], crossSiteHeaders)).status).toBe(403)
    expect((await send(app, ROUTES[8], crossSiteHeaders)).status).toBe(403)
    expect((await send(app, ROUTES[10], crossSiteHeaders)).status).toBe(403)

    expect(calls).toEqual([])
    expect(emitted).toEqual([])
  })
})
