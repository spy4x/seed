import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { sha256Hex } from "@spy4x/platform/tokens"
import { SecondFactorStatus, SessionManager } from "@spy4x/server/sign-in"
import type { AuthSessionRecord } from "@spy4x/server/auth"
import { UserRole } from "@domain/identity"
import { createApiApp } from "../app.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { sameOriginHeaders, testSessionGuards, WEB_APP_URL } from "../_testing/mutation-requests.ts"
import { createMutationGuards } from "../middlewares/mutation-guards.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import { createSignIn } from "../services/sign-in.ts"
import { VIEW_AS_MINUTES, ViewAsError, type ViewAsRefusal } from "../services/view-as.ts"
import { createAdminRoute } from "./admin/+routes.ts"
import { createViewAsRoutes } from "./view-as.ts"

const admin = "https://admin.example.com"
const headers = { ...sameOriginHeaders, origin: admin }
const navigation = {
  referer: admin + "/",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
}
const path = "/api/auth/view-as"
const operator = buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

/** Real gates and signed cookies, with in-memory session rows and an atomic take without TTL. */
async function setup({
  auth = operator,
  spa = true,
  demo = false,
  refusal,
  failure,
  marked = true,
  active = true,
  adminAppUrl = admin,
}: {
  auth?: typeof operator | null
  spa?: boolean
  demo?: boolean
  refusal?: ViewAsRefusal
  failure?: "set" | "take" | "start"
  marked?: boolean
  active?: boolean
  adminAppUrl?: string
} = {}) {
  const starts: number[][] = []
  const endedSessions: number[] = []
  const lines: string[] = []
  const held = new Map<string, string>()
  const writes: [string, number][] = []
  const sessions = new Map<number, AuthSessionRecord>()
  const sessionStore = {
    create(row: Omit<AuthSessionRecord, "id">) {
      const session = { ...row, id: sessions.size + 1 }
      sessions.set(session.id, session)
      return Promise.resolve(session)
    },
    findById: (id: number) => Promise.resolve(sessions.get(id) ?? null),
  }
  const db = {
    sessionStore: sessionStore as AppDbBase["sessionStore"],
    viewAs: {
      firstKeyOf: () => Promise.resolve(null),
      insert: () => Promise.resolve(),
      stateOf: (id: number) =>
        Promise.resolve(marked && sessions.has(id) ? { operatorId: 7, active } : null),
      endSession: (id: number) => {
        endedSessions.push(id)
        sessions.delete(id)
        return Promise.resolve()
      },
      endOfOperator: () => Promise.resolve(),
    } as AppDbBase["viewAs"],
  } as AppDbBase
  const pepper = "test-only-session-pepper-0123456789abcdef"
  const manager = new SessionManager({
    store: db.sessionStore,
    pepper,
    durationMinutes: VIEW_AS_MINUTES,
  })
  const signIn = createSignIn({
    db,
    pepper,
    cookieSecret: pepper,
    secureCookie: true,
    sessionMinutes: 120,
    totpIssuer: "test",
  })
  const routes = createViewAsRoutes({
    webAppUrl: WEB_APP_URL,
    adminAppUrl,
    spa,
    limit: async (_c, next) => await next(),
    signIn: {
      async startViewAs(_c, operatorId, userId) {
        starts.push([operatorId, userId])
        if (refusal) throw new ViewAsError(refusal)
        if (failure === "start") throw new Error("private failure")
        return await manager.create({
          userId,
          keyId: 1,
          secondFactor: SecondFactorStatus.Completed,
        })
      },
      openViewAs: signIn.openViewAs,
    },
    kv: {
      set(key, value, ttl) {
        if (failure === "set") throw new Error("private failure")
        writes.push([key, ttl])
        held.set(key, value)
        return Promise.resolve()
      },
      take(key) {
        if (failure === "take") throw new Error("private failure")
        const raw = held.get(key)
        held.delete(key)
        return Promise.resolve(raw ?? null)
      },
    },
  })
  const app = await createApiApp({
    adminHost: new URL(adminAppUrl).host,
    spa,
    isProxyPeer: () => Promise.resolve(false),
    write: (...data) => void lines.push(data.join(" ")),
    parseAuth: async (c, next) => {
      if (c.req.path === path) throw new Error("must not renew an existing app session")
      c.set("auth", auth)
      await next()
    },
  })
  app.route(
    "/admin",
    createAdminRoute({
      auth: testSessionGuards(),
      mutationGuards: createMutationGuards(WEB_APP_URL, adminAppUrl),
      modules: [routes.admin],
      isPublicDemoAdmin: () => Promise.resolve(demo),
    }),
  )
  app.route("/auth", routes.auth)
  const start = (id = "42", host = adminAppUrl, requestHeaders: HeadersInit = headers) =>
    app.request(host + "/api/admin/users/" + id + "/view-as", {
      method: "POST",
      headers: requestHeaders,
    })
  const open = (url: string, requestHeaders: HeadersInit = navigation, method = "GET") =>
    app.request(url, { headers: requestHeaders, method })
  return { start, open, starts, endedSessions, lines, held, writes }
}

describe("view as across hosts", () => {
  it("stores only the code hash and sets signed host cookies only on the app", async () => {
    const { start, open, starts, lines, held, writes } = await setup()
    const response = await start()
    expect(response.status).toBe(200)
    expect(starts).toEqual([[7, 42]])
    expect(response.headers.getSetCookie()).toEqual([])
    expect(response.headers.get("cache-control")).toBe("no-store")
    const body = await response.json()
    const url = new URL(body.url)
    const code = url.searchParams.get("code")!
    expect(code).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(body).toEqual({ url: WEB_APP_URL + path + "?code=" + code })
    expect(writes).toEqual([["view-as:" + await sha256Hex(code), 60]])
    expect([...held.values()].join("")).not.toContain(code)
    const opened = await open(body.url.replace("https:", "http:"))
    expect(opened.status).toBe(303)
    expect(opened.headers.get("location")).toBe("/")
    expect(opened.headers.get("cache-control")).toBe("no-store")
    expect(opened.headers.get("referrer-policy")).toBe("no-referrer")
    const cookies = opened.headers.getSetCookie()
    expect(cookies).toHaveLength(2)
    expect(cookies[0]).toMatch(/^sessionIdToken=.*HttpOnly/)
    expect(cookies[1]).toMatch(/^user_id=42;/)
    for (const cookie of cookies) {
      expect(cookie).toContain("Secure")
      expect(cookie).not.toContain("Domain=")
    }
    expect(lines.join(" ")).not.toContain(code)
  })

  it("allows one winner in a race and refuses every later use", async () => {
    const { start, open } = await setup()
    const { url } = await (await start()).json()
    const responses = await Promise.all([open(url), open(url)])
    expect(responses.map((r) => r.status).sort()).toEqual([303, 400])
    expect(responses.map((r) => r.headers.getSetCookie().length).sort()).toEqual([0, 2])
    const replay = await open(url)
    expect(replay.status).toBe(400)
    expect(replay.headers.getSetCookie()).toEqual([])
  })

  it("works at 59,999 ms and refuses at 60,000 ms even before store eviction", async () => {
    const time = new FakeTime()
    try {
      const { start, open } = await setup()
      const early = await (await start()).json()
      const late = await (await start()).json()
      time.tick(59_999)
      expect((await open(early.url)).status).toBe(303)
      time.tick(1)
      const expired = await open(late.url)
      expect(expired.status).toBe(400)
      expect(expired.headers.getSetCookie()).toEqual([])
    } finally {
      time.restore()
    }
  })

  it("refuses wrong hosts, non-admin navigations, HEAD and invalid or repeated codes without spending the link", async () => {
    const { start, open } = await setup()
    const { url } = await (await start()).json()
    for (
      const denied of [
        await open(url.replace(WEB_APP_URL, admin)),
        await open(url.replace(WEB_APP_URL, "https://elsewhere.example.com")),
        await open(url.replace(WEB_APP_URL, WEB_APP_URL + ":8443")),
        await open(url, {}),
        await open(url, { ...navigation, referer: admin + ".invalid/" }),
        await open(url, { ...navigation, "sec-fetch-dest": "iframe" }),
        await open(url, navigation, "HEAD"),
        await open(url.split("?")[0]),
        await open(url.split("?")[0] + "?code="),
        await open(url + "x"),
        await open(url + "&code=wrong"),
      ]
    ) {
      expect([400, 403, 404]).toContain(denied.status)
      expect(denied.headers.getSetCookie()).toEqual([])
    }
    expect((await open(url)).status).toBe(303)
  })

  it("never starts for an app host, invalid person id or cross-origin post", async () => {
    const { start, starts } = await setup()
    expect((await start("42", WEB_APP_URL, sameOriginHeaders)).status).toBe(404)
    for (const id of ["0", "2147483648", "42x"]) expect((await start(id)).status).toBe(404)
    expect((await start("42", admin, sameOriginHeaders)).status).toBe(403)
    expect(starts).toEqual([])
  })

  it("requires an operator session, including the second factor, and refuses the public demo", async () => {
    for (
      const options of [
        { auth: null },
        { auth: buildAuthData({ user: { role: UserRole.VIEWER } }) },
        {
          auth: {
            ...operator,
            session: { ...operator.session, secondFactor: SecondFactorStatus.Pending },
          },
        },
        { demo: true },
      ]
    ) {
      const { start, starts } = await setup(options)
      const response = await start("42", admin, { ...headers, authorization: "Bearer invalid" })
      expect([401, 403, 404]).toContain(response.status)
      expect(starts).toEqual([])
    }
  })

  it("disables both routes without the SPA or with the same cookie host", async () => {
    for (const options of [{ spa: false }, { adminAppUrl: WEB_APP_URL + ":8080" }]) {
      const { start, starts, open } = await setup(options)
      expect(
        (await start("42", options.adminAppUrl, {
          ...headers,
          origin: options.adminAppUrl ?? admin,
        })).status,
      ).toBe(404)
      expect(starts).toEqual([])
      expect((await open(WEB_APP_URL + path)).status).toBe(404)
    }
  })

  it("maps every service refusal without disclosing a session", async () => {
    for (
      const refusal of ["SELF", "NOT_OPERATOR", "NOT_FOUND", "OPERATOR_TARGET", "BLOCKED"] as const
    ) {
      const { start, held } = await setup({ refusal })
      const response = await start()
      expect(response.status).toBe(refusal === "NOT_FOUND" ? 404 : 403)
      expect(response.headers.getSetCookie()).toEqual([])
      expect(held.size).toBe(0)
    }
  })

  it("fails closed on service and store errors", async () => {
    for (const failure of ["start", "set", "take"] as const) {
      const { start, open } = await setup({ failure })
      const response = failure === "take"
        ? await open((await (await start()).json()).url)
        : await start()
      expect(response.status).toBe(500)
      expect(await response.text()).not.toContain("private failure")
      expect(response.headers.getSetCookie()).toEqual([])
    }
  })

  it("refuses corrupt records and sessions without the read-only marker", async () => {
    for (const value of ["{", "{}", null]) {
      const { start, open, held } = await setup({ marked: value !== null })
      const { url } = await (await start()).json()
      if (value !== null) { for (const key of held.keys()) held.set(key, value) }
      const response = await open(url)
      expect(response.status).toBe(400)
      expect(response.headers.getSetCookie()).toEqual([])
    }
  })

  it("ends the view and sets no cookies when opening a view whose operator is no longer active", async () => {
    const { start, open, endedSessions } = await setup({ active: false })
    const { url } = await (await start()).json()
    const response = await open(url)
    expect(response.status).toBe(400)
    expect(response.headers.getSetCookie()).toEqual([])
    expect(endedSessions).toEqual([1])
  })
})
