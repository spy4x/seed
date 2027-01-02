import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { UserRole } from "@domain/identity"
import type { AdminSearchInsightsReport, SearchInsightsPeriod } from "@domain/search-insights"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminRoute } from "./+routes.ts"
import { createAdminSearchInsightsRoutes } from "./search.ts"

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const SAMPLE_REPORT: AdminSearchInsightsReport = {
  days: 7,
  totalSessions: 12,
  totalEmpty: 3,
  totalPicked: 7,
  foundNothing: [{ query: `dark mode`, count: 3, lastDay: `2026-12-31` }],
  foundNothingTotal: 1,
  topSearches: [{ query: `invoice`, count: 9, picked: 7 }],
  topSearchesTotal: 1,
  pickedPositions: { first: 4, second: 2, third: 1, fourthPlus: 0 },
}

function buildApp(options: {
  on?: boolean
  auth?: APIContext["Variables"]["auth"]
  read?: (days: SearchInsightsPeriod) => Promise<AdminSearchInsightsReport>
} = {}) {
  const seen: SearchInsightsPeriod[] = []
  const routes = createAdminSearchInsightsRoutes({
    limit: passThrough,
    on: options.on ?? true,
    read: options.read ?? ((days) => {
      seen.push(days)
      return Promise.resolve({ ...SAMPLE_REPORT, days })
    }),
  })
  const admin = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [routes],
  })
  const auth = options.auth === undefined
    ? buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })
    : options.auth
  return { app: mountRoute(`/admin`, admin, auth), seen }
}

describe("GET /admin/search-insights", () => {
  it("returns ready report for requested period", async () => {
    const { app, seen } = buildApp()
    const res = await app.request(`${API_URL}/admin/search-insights?days=7`, {
      headers: sameOriginHeaders,
    })
    expect(res.status).toBe(200)
    expect(seen).toEqual([7])
    expect(await res.json()).toEqual({ state: `ready`, ...SAMPLE_REPORT, days: 7 })
  })

  it("falls back to 30 days for missing or invalid days query param", async () => {
    const { app, seen } = buildApp()
    for (const query of [``, `?days=`, `?days=14`, `?days=nope`]) {
      const res = await app.request(`${API_URL}/admin/search-insights${query}`, {
        headers: sameOriginHeaders,
      })
      expect(res.status).toBe(200)
    }
    expect(seen).toEqual([30, 30, 30, 30])
  })

  it("returns off state and skips reading when SEARCH_INSIGHTS is off", async () => {
    const { app, seen } = buildApp({ on: false })
    const res = await app.request(`${API_URL}/admin/search-insights?days=7`, {
      headers: sameOriginHeaders,
    })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ state: `off` })
    expect(seen).toEqual([])
  })

  it("answers 404 to a viewer and does not read", async () => {
    const { app, seen } = buildApp({
      auth: buildAuthData({ user: { id: 7, role: UserRole.VIEWER } }),
    })
    const res = await app.request(`${API_URL}/admin/search-insights?days=30`, {
      headers: sameOriginHeaders,
    })
    expect(res.status).toBe(404)
    expect(seen).toEqual([])
  })

  it("answers 401 when signed out and does not read", async () => {
    const { app, seen } = buildApp({ auth: null })
    const res = await app.request(`${API_URL}/admin/search-insights?days=30`, {
      headers: sameOriginHeaders,
    })
    expect(res.status).toBe(401)
    expect(seen).toEqual([])
  })
})
