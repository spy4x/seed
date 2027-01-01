import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { APIContext } from "../_types.ts"
import { createAdminHostGate } from "./admin-host.ts"
import { createMutationGuards } from "./mutation-guards.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { apiError } from "../_testing/api-error.ts"

const ADMIN_HOST = "admin.example.com"

/** The gate in front of a route that answers 200 on every path. */
function buildApp(adminHost: string | null = ADMIN_HOST) {
  const app = new Hono<APIContext>()
  app.use("*", createAdminHostGate(adminHost))
  app.all("*", (c) => c.text("reached"))
  return app
}

async function statusOf(app: Hono<APIContext>, url: string, method = "GET") {
  return (await app.request(url, { method })).status
}

describe("admin host gate", () => {
  it("lets the admin host reach the operator area, sign-in, sign-out, session, address and demo account", async () => {
    const app = buildApp()
    for (
      const path of [
        "/api/admin/users",
        "/api/admin/users/42/block",
        "/api/auth/me",
        "/api/auth/email",
        "/api/auth/password/check",
        "/api/auth/totp/check",
        "/api/auth/sign-out",
        "/api/auth/demo",
      ]
    ) {
      expect({ path, status: await statusOf(app, `http://${ADMIN_HOST}${path}`) })
        .toEqual({ path, status: 200 })
    }
  })

  it("answers 404 on the admin host for every route of the product outside the area", async () => {
    const app = buildApp()
    for (
      const path of [
        "/api/auth/password/sign-up",
        "/api/auth/google/start",
        "/api/auth/totp/recover",
        "/api/auth/account/delete",
        "/api/auth/email/change",
        "/api/groups",
        "/api/tokens",
        "/api/v1/notes",
        "/api/test/set-role",
        "/api/adminx",
      ]
    ) {
      expect({ path, status: await statusOf(app, `http://${ADMIN_HOST}${path}`) })
        .toEqual({ path, status: 404 })
    }
  })

  it("answers 404 for the operator area on the web app's host", async () => {
    const app = buildApp()
    expect(await statusOf(app, "http://app.example.com/api/admin/users")).toBe(404)
    expect(await statusOf(app, "http://app.example.com/api/admin")).toBe(404)
    expect(await statusOf(app, "http://app.example.com/api/admin/users/42/block", "POST"))
      .toBe(404)
    expect(await statusOf(app, "http://app.example.com/api/groups")).toBe(200)
  })

  it("answers 404 for the operator area everywhere when no admin host is configured", async () => {
    const app = buildApp(null)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/admin/users`)).toBe(404)
    expect(await statusOf(app, "http://app.example.com/api/admin/users")).toBe(404)
    expect(await statusOf(app, "http://app.example.com/api/auth/me")).toBe(200)
  })

  it("matches the admin host whatever its letter case", async () => {
    // A request's host arrives in lower case; the configured one may not be.
    const app = buildApp("Admin.Example.com")
    expect(await statusOf(app, "http://ADMIN.Example.com/api/admin/users")).toBe(200)
  })
})

describe("admin host gate without the SPA", () => {
  /** Every way into an account or a new one that the web app's host offers. */
  const ACCOUNT_ROUTES = [
    ["POST", "/api/auth/password/sign-up"],
    ["POST", "/api/auth/password/sign-up/verify"],
    ["POST", "/api/auth/password/check"],
    ["POST", "/api/auth/code"],
    ["POST", "/api/auth/code/verify"],
    ["POST", "/api/auth/guest"],
    ["GET", "/api/auth/google/start"],
    ["POST", "/api/auth/passkeys/sign-in"],
    ["GET", "/api/auth/me"],
    ["GET", "/api/%61uth/me"],
  ]

  function buildSpaOffApp(adminHost: string | null = ADMIN_HOST) {
    const app = new Hono<APIContext>()
    app.use("*", createAdminHostGate(adminHost, { spa: false }))
    app.all("*", (c) => c.text("reached"))
    return app
  }

  it("answers 404 for sign-up and every other account route on every host but the admin host", async () => {
    for (const app of [buildSpaOffApp(), buildSpaOffApp(null)]) {
      for (const host of ["app.example.com", "www.example.com", "api:8000"]) {
        for (const [method, path] of ACCOUNT_ROUTES) {
          expect({
            host,
            method,
            path,
            status: await statusOf(app, `http://${host}${path}`, method),
          })
            .toEqual({ host, method, path, status: 404 })
        }
      }
    }
  })

  it("keeps the admin host's sign-in and refuses sign-up there as before", async () => {
    const app = buildSpaOffApp()
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/auth/password/check`, "POST")).toBe(200)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/auth/totp/check`, "POST")).toBe(200)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/auth/me`)).toBe(200)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/admin/users`)).toBe(200)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/auth/password/sign-up`, "POST")).toBe(404)
  })

  it("keeps the website's routes on the web app's host", async () => {
    const app = buildSpaOffApp()
    for (const path of ["/api/health", "/api/blog", "/api/contact-links", "/api/subscribers"]) {
      expect({ path, status: await statusOf(app, `http://app.example.com${path}`) })
        .toEqual({ path, status: 200 })
    }
    expect(await statusOf(app, "http://app.example.com/api/authors")).toBe(200)
  })

  it("answers 404 for the token API on every host, however its path is spelled", async () => {
    for (const app of [buildSpaOffApp(), buildSpaOffApp(null)]) {
      for (const host of ["app.example.com", ADMIN_HOST]) {
        for (
          const path of [
            "/api/v1",
            "/api/v1/groups/g1/notes",
            "/api/v1/mcp",
            "/api//v1/mcp",
            "/API/V1/mcp",
            "/api/%761/mcp",
          ]
        ) {
          expect({ host, path, status: await statusOf(app, `http://${host}${path}`, "POST") })
            .toEqual({ host, path, status: 404 })
        }
      }
    }
  })

  it("keeps a path that only begins like the token API's", async () => {
    expect(await statusOf(buildSpaOffApp(), "http://app.example.com/api/v10")).toBe(200)
  })

  it("leaves the account routes and the token API open with the SPA on, as before", async () => {
    const app = buildApp()
    expect(await statusOf(app, "http://app.example.com/api/auth/password/sign-up", "POST"))
      .toBe(200)
    expect(await statusOf(app, "http://app.example.com/api/v1/mcp", "POST")).toBe(200)
  })
})

describe("admin host gate and the OAuth paths", () => {
  const OAUTH_ROUTES = [
    "/api/.well-known/oauth-authorization-server",
    "/api/.well-known/oauth-protected-resource",
    "/api/.well-known/oauth-protected-resource/api/v1/mcp",
    "/api/authorize",
    "/api/token",
    "/api/revoke",
    "/API/Authorize",
    "/api//token",
    "/api/%61uthorize",
  ]

  /** The paths of `paths` that a GET or a POST on `host` does not answer with `status`. */
  async function otherThan(
    status: number,
    app: Hono<APIContext>,
    host: string,
    paths = OAUTH_ROUTES,
  ) {
    const others: string[] = []
    for (const method of ["GET", "POST"]) {
      for (const path of paths) {
        const got = await statusOf(app, `http://${host}${path}`, method)
        if (got !== status) others.push(`${method} ${path}: ${got}`)
      }
    }
    return others
  }

  it("answers 404 on the admin host and leaves them open on the web app's host", async () => {
    const app = buildApp()
    expect(await otherThan(404, app, ADMIN_HOST)).toEqual([])
    expect(await otherThan(200, app, "app.example.com")).toEqual([])
  })

  it("answers 404 on every host without the SPA, however the path is spelled", async () => {
    for (const adminHost of [ADMIN_HOST, null]) {
      const app = new Hono<APIContext>()
      app.use("*", createAdminHostGate(adminHost, { spa: false }))
      app.all("*", (c) => c.text("reached"))
      for (const host of ["app.example.com", "api:8000", ADMIN_HOST]) {
        expect(await otherThan(404, app, host), host).toEqual([])
      }
      const open = ["/api/tokens", "/api/authorizefoo", "/api/.well-known/assetlinks.json"]
      expect(await otherThan(200, app, "app.example.com", open)).toEqual([])
    }
  })
})

describe("admin host gate on the public demo (docs/demo.md)", () => {
  const DEMO_ADMIN_ID = 42
  /** The gate as `index.ts` builds it on the demo, behind a session of user `userId`. */
  function buildDemoApp(userId: number, demo = true) {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("auth", buildAuthData({ user: { id: userId } }))
      await next()
    })
    app.use(
      "*",
      createAdminHostGate(ADMIN_HOST, {
        isPublicDemoAdmin: demo ? (id) => Promise.resolve(id === DEMO_ADMIN_ID) : undefined,
      }),
    )
    app.all("*", (c) => c.text("reached"))
    return app
  }
  const TAKEOVER = [
    "/api/auth/password/change",
    "/api/auth/totp/connect/start",
    "/api/auth/account/delete",
  ]

  it("answers the shared admin account's session 401 on the web app's host", async () => {
    const app = buildDemoApp(DEMO_ADMIN_ID)
    for (const path of [...TAKEOVER, "/api/auth/me", "/api/groups", "/api/ws"]) {
      const response = await app.request(`http://app.example.com${path}`, { method: "POST" })
      expect({ path, status: response.status, error: await apiError(response) }).toEqual({
        path,
        status: 401,
        error: expect.objectContaining({ reason: "DEMO_ADMIN_ELSEWHERE" }),
      })
    }
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/admin/users`)).toBe(200)
    expect(await statusOf(app, `http://${ADMIN_HOST}/api/auth/me`)).toBe(200)
  })

  it("leaves every other session, and the account off the demo, as before", async () => {
    for (const app of [buildDemoApp(7), buildDemoApp(DEMO_ADMIN_ID, false)]) {
      for (const path of TAKEOVER) {
        expect({ path, status: await statusOf(app, `http://app.example.com${path}`, "POST") })
          .toEqual({ path, status: 200 })
      }
    }
  })
})

describe("admin host gate and an old session", () => {
  const USER_ID = 7
  const DEMO_ADMIN_ID = 42

  /**
   * The gate behind a session of user `userId` (`null`: none), in front of a route that requires a
   * session (`/api/groups`) and one that answers whose session it sees on every other path.
   */
  function buildSessionApp(
    { spa, userId = USER_ID }: { spa: boolean; userId?: number | null },
  ) {
    const app = new Hono<APIContext>()
    app.use("*", async (c, next) => {
      c.set("auth", userId === null ? null : buildAuthData({ user: { id: userId } }))
      await next()
    })
    app.use(
      "*",
      createAdminHostGate(ADMIN_HOST, {
        spa,
        isPublicDemoAdmin: (id) => Promise.resolve(id === DEMO_ADMIN_ID),
      }),
    )
    app.get("/api/groups", (c) => {
      const auth = c.get("auth")
      return auth ? c.json({ userId: auth.user.id }) : c.json({ error: "signed out" }, 401)
    })
    app.all("*", (c) => c.json({ userId: c.get("auth")?.user.id ?? null }))
    return app
  }

  async function answerOf(app: Hono<APIContext>, url: string, method = "GET") {
    const response = await app.request(url, { method })
    return { status: response.status, body: await response.json() }
  }

  it("ends the old session at sign-out on the web app's host without the SPA", async () => {
    const app = buildSessionApp({ spa: false })
    expect(await answerOf(app, "http://app.example.com/api/auth/sign-out", "POST"))
      .toEqual({ status: 200, body: { userId: USER_ID } })
  })

  it("answers sign-out without a session on the web app's host without the SPA", async () => {
    const app = buildSessionApp({ spa: false, userId: null })
    expect(await answerOf(app, "http://app.example.com/api/auth/sign-out", "POST"))
      .toEqual({ status: 200, body: { userId: null } })
  })

  it("answers 404 to every other account route without the SPA, with a session or without", async () => {
    for (const userId of [USER_ID, null]) {
      const app = buildSessionApp({ spa: false, userId })
      for (
        const [method, path] of [
          ["POST", "/api/auth/password/sign-up"],
          ["GET", "/api/auth/me"],
          ["POST", "/api/auth/guest"],
        ]
      ) {
        const { status } = await answerOf(app, `http://app.example.com${path}`, method)
        expect({ userId, path, status }).toEqual({ userId, path, status: 404 })
      }
    }
  })

  it("answers 404 to the operator area on the web app's host with a session, without the SPA", async () => {
    const app = buildSessionApp({ spa: false })
    expect((await answerOf(app, "http://app.example.com/api/admin/users")).status).toBe(404)
  })

  it("answers the demo's admin account 401 on the web app's host without the SPA, as before", async () => {
    const app = buildSessionApp({ spa: false, userId: DEMO_ADMIN_ID })
    for (const path of ["/api/blog", "/api/groups"]) {
      const response = await app.request(`http://app.example.com${path}`)
      expect({ path, status: response.status, error: await apiError(response) }).toEqual({
        path,
        status: 401,
        error: expect.objectContaining({ reason: "DEMO_ADMIN_ELSEWHERE" }),
      })
    }
  })

  it("keeps the session on the web app's host with the SPA on", async () => {
    const app = buildSessionApp({ spa: true })
    expect(await answerOf(app, "http://app.example.com/api/groups"))
      .toEqual({ status: 200, body: { userId: USER_ID } })
    expect(await answerOf(app, "http://app.example.com/api/auth/sign-out", "POST"))
      .toEqual({ status: 200, body: { userId: USER_ID } })
  })

  it("keeps the session on the admin host without the SPA", async () => {
    const app = buildSessionApp({ spa: false })
    for (const path of ["/api/admin/users", "/api/auth/me"]) {
      expect({ path, ...await answerOf(app, `http://${ADMIN_HOST}${path}`) })
        .toEqual({ path, status: 200, body: { userId: USER_ID } })
    }
  })
})

describe("admin host gate and a port in the host", () => {
  it("takes the admin host with the default port for the admin host", async () => {
    const app = buildApp()
    for (const origin of [`http://${ADMIN_HOST}:443`, `https://${ADMIN_HOST}:80`]) {
      expect({ origin, status: await statusOf(app, `${origin}/api/admin/users`) })
        .toEqual({ origin, status: 200 })
    }
    // The configured host may carry a default port too.
    expect(await statusOf(buildApp(`${ADMIN_HOST}:443`), `http://${ADMIN_HOST}/api/admin/users`))
      .toBe(200)
  })

  it("does not take the admin host on another port", async () => {
    const app = buildApp()
    expect(await statusOf(app, `http://${ADMIN_HOST}:8443/api/admin/users`)).toBe(404)
  })

  it("takes a configured admin host with its own port on that port only", async () => {
    const app = buildApp("admin.localhost:5174")
    expect(await statusOf(app, "http://admin.localhost:5174/api/admin/users")).toBe(200)
    expect(await statusOf(app, "http://admin.localhost/api/admin/users")).toBe(404)
  })
})

describe("admin host gate and the path's spelling", () => {
  it("answers 404 to an account route spelled with doubled slashes or capitals, without the SPA", async () => {
    const app = new Hono<APIContext>()
    app.use("*", createAdminHostGate(ADMIN_HOST, { spa: false }))
    app.all("*", (c) => c.text("reached"))
    for (const path of ["/api//auth/me", "/API/auth/me", "/api/Auth/sign-up"]) {
      expect({ path, status: await statusOf(app, `http://app.example.com${path}`) })
        .toEqual({ path, status: 404 })
    }
  })

  it("answers 404 to the operator area spelled with doubled slashes or capitals on another host", async () => {
    for (const spa of [true, false]) {
      const app = new Hono<APIContext>()
      app.use("*", createAdminHostGate(ADMIN_HOST, { spa }))
      app.all("*", (c) => c.text("reached"))
      for (const path of ["/api//admin/users", "/API/admin/users"]) {
        expect({ spa, path, status: await statusOf(app, `http://app.example.com${path}`) })
          .toEqual({ spa, path, status: 404 })
      }
    }
  })
})

describe("mutation guards with an admin app", () => {
  function guarded() {
    const guards = createMutationGuards("https://app.example.com", `https://${ADMIN_HOST}`)
    const app = new Hono<APIContext>()
    app.post("*", guards.anonymous, (c) => c.text("reached"))
    return app
  }

  function post(app: Hono<APIContext>, host: string, origin: string) {
    return app.request(`http://${host}/api/auth/password/check`, {
      method: "POST",
      headers: { origin, "sec-fetch-site": "same-origin" },
    })
  }

  it("accepts the admin app's origin on the admin host only", async () => {
    const app = guarded()
    expect((await post(app, ADMIN_HOST, `https://${ADMIN_HOST}`)).status).toBe(200)
    expect((await post(app, "app.example.com", `https://${ADMIN_HOST}`)).status).toBe(403)
  })

  it("accepts the web app's origin on the web app's host only", async () => {
    const app = guarded()
    expect((await post(app, "app.example.com", "https://app.example.com")).status).toBe(200)
    expect((await post(app, ADMIN_HOST, "https://app.example.com")).status).toBe(403)
  })
})
