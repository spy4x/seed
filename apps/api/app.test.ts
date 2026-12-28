import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { type Context, Hono, type MiddlewareHandler } from "hono"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { buildAuthData } from "./_testing/fake-auth.ts"
import { groupId, PING_RESOURCE, PingQuery, READER, TOKENS } from "./_testing/token-api-app.ts"
import { OpenReads } from "./middlewares/open-reads.ts"
import { createTokenApiRoute } from "./routes/token-api.ts"
import { createApiApp } from "./app.ts"
import { createNotesRoute, type NotesRouteDependencies } from "./routes/notes.ts"
import { createAssetLinksRoute } from "./routes/assetlinks.ts"
import { createOperatorMcpRoute } from "./routes/admin/operator-mcp.ts"
import type { APIContext } from "./_types.ts"
import { apiError } from "./_testing/api-error.ts"
import { isUuid } from "@spy4x/platform/universal/uuid"

type Auth = APIContext["Variables"]["auth"]

/** No peer is the proxy: these tests send no forwarded header. */
const noProxy = () => Promise.resolve(false)

/** The API's app with the notes route and one plain route, signed in as user 7 unless told. */
async function buildApp(auth: Auth = buildAuthData({ user: { id: 7 } })) {
  const effects: string[] = []
  const app = await createApiApp({
    write: () => {},
    parseAuth: async (c, next) => {
      c.set("auth", auth)
      await next()
    },
    isProxyPeer: noProxy,
  })
  const unused = () => Promise.reject(new Error("not part of this test"))
  const notes: NotesRouteDependencies = {
    create: unused,
    update: unused,
    delete: unused,
    restore: unused,
    move: unused,
    list: () => {
      effects.push("note list")
      return Promise.resolve({ notes: [], nextPageKey: null })
    },
    get: () => {
      effects.push("one note")
      return unused()
    },
    cursor: { encode: () => Promise.resolve("cursor"), decode: unused },
  }
  app.route("/groups/:groupId/notes", createNotesRoute(notes))
  app.route(
    "/notifications",
    new Hono<APIContext>().get("/", (c) => {
      effects.push("notifications")
      return c.json({ notifications: [] })
    }),
  )
  // Stands in for the auth route's sign-out, which ends the session it is sent with.
  app.route(
    "/auth",
    new Hono<APIContext>().post("/sign-out", (c) => {
      effects.push("session ended")
      return c.json({ success: true })
    }),
  )
  app.route(
    "/broken",
    new Hono<APIContext>().get("/", () => {
      throw new Error("a route failed")
    }),
  )
  app.route(
    "/tokens",
    new Hono<APIContext>()
      .post("/", (c) => {
        effects.push("token created")
        return c.json({ token: {} }, 201)
      })
      .delete("/:id", (c) => {
        effects.push("token revoked")
        return c.json({ success: true })
      }),
  )
  const get = (path: string, pageUser?: string) =>
    app.request(`http://local/api${path}`, {
      headers: pageUser === undefined ? {} : { "x-realtime-user": pageUser },
    })
  const write = (method: string, path: string, pageUser?: string) =>
    app.request(`http://local/api${path}`, {
      method,
      headers: pageUser === undefined ? {} : { "x-realtime-user": pageUser },
    })
  return { get, write, effects }
}

const READS = [
  "/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/notes?limit=10",
  "/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/notes/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001",
  "/notifications",
]

/** The library's policy with nothing added: the API answers JSON and loads nothing. */
const POLICY = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
  "connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; " +
  "frame-ancestors 'none'"

describe("the API's request log", () => {
  it("names the client's address, as the rate limits read it, on each request's line", async () => {
    const lines: string[] = []
    const app = await createApiApp({
      write: (...data) => void lines.push(data.map(String).join(" ")),
      parseAuth: async (_c, next) => await next(),
      isProxyPeer: (peer) => Promise.resolve(peer === "172.18.0.2"),
    })
    app.get("/ping", (c) => c.json({}))
    const env = { remoteAddr: { transport: "tcp", hostname: "172.18.0.2", port: 40000 } }

    await app.request("http://local/api/ping", { headers: { "x-real-ip": "192.0.2.44" } }, env)
    await app.request("http://local/api/ping", {}, env)
    const cloudflare = { "x-real-ip": "104.16.0.1", "cf-connecting-ip": "198.51.100.7" }
    await app.request("http://local/api/ping", { headers: cloudflare }, env)

    expect(lines.filter((line) => line.startsWith("--> GET /api/ping"))).toEqual([
      expect.stringMatching(/ ip=192\.0\.2\.44$/),
      expect.stringMatching(/ ip=172\.18\.0\.2$/),
      expect.stringMatching(/ ip=198\.51\.100\.7$/),
    ])
  })

  it("makes its own request id and ignores the client's, so a caller cannot reuse one", async () => {
    const lines: string[] = []
    const app = await createApiApp({
      write: (...data) => void lines.push(data.map(String).join(" ")),
      parseAuth: async (_c, next) => await next(),
      isProxyPeer: noProxy,
    })
    app.post("/echo", async (c) => c.json({ id: c.get("requestId"), body: await c.req.text() }))

    const response = await app.request("http://local/api/echo", {
      method: "POST",
      headers: { "x-request-id": "chosen-by-the-client" },
      body: "kept",
    })

    const { id, body } = await response.json()
    expect(isUuid(id, 7)).toBe(true)
    expect(body).toBe("kept")
    expect(response.headers.get("x-request-id")).toBe(id)
    expect(lines.join("\n")).not.toContain("chosen-by-the-client")
  })
})

describe("the API's app", () => {
  it("refuses every read whose page names another user than the session's, and reads nothing", async () => {
    const { get, effects } = await buildApp()

    const responses = await Promise.all(READS.map((path) => get(path, "8")))

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401])
    expect((await apiError(responses[1])).code).toBe("unauthorized")
    expect(effects).toEqual([])
  })

  it("refuses every write whose page names another user than the session's, and writes nothing", async () => {
    const { write, effects } = await buildApp()

    const responses = [await write("POST", "/tokens", "8"), await write("DELETE", "/tokens/1", "8")]

    expect(responses.map((response) => response.status)).toEqual([401, 401])
    expect((await apiError(responses[0])).code).toBe("unauthorized")
    expect(effects).toEqual([])
  })

  it("ends no session when the sign-out names another user than the session's", async () => {
    const { write, effects } = await buildApp()

    const response = await write("POST", "/auth/sign-out", "5")

    expect(response.status).toBe(401)
    expect((await apiError(response)).code).toBe("unauthorized")
    expect(effects).toEqual([])
  })

  it("ends the session when the sign-out names the session's user", async () => {
    const { write, effects } = await buildApp()

    const response = await write("POST", "/auth/sign-out", "7")

    expect(response.status).toBe(200)
    expect(effects).toEqual(["session ended"])
  })

  it("accepts a write from a page that names the session's user, and from a caller that names nobody", async () => {
    const { write, effects } = await buildApp()

    const named = await write("POST", "/tokens", "7")
    const unnamed = await write("DELETE", "/tokens/1")

    expect([named.status, unnamed.status]).toEqual([201, 200])
    expect(effects).toEqual(["token created", "token revoked"])
  })

  it("serves a page that names the session's user, and a caller that names nobody", async () => {
    const { get, effects } = await buildApp()

    const named = await get("/notifications", "7")
    const unnamed = await get("/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/notes?limit=10")

    expect([named.status, unnamed.status]).toEqual([200, 200])
    expect(effects).toEqual(["notifications", "note list"])
  })

  it("leaves a request without a session to the route, whoever its page names", async () => {
    const { get, effects } = await buildApp(null)

    const signedOut = await get("/groups/7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002/notes", "8")
    const open = await get("/notifications", "8")

    expect((await apiError(signedOut)).reason).toBe("AUTH_REQUIRED")
    expect(open.status).toBe(200)
    expect(effects).toEqual(["notifications"])
  })

  it("sends the security headers with a route's answer, a refusal, an unknown address and an error", async () => {
    const { get } = await buildApp()

    const responses = [
      await get("/notifications"),
      await get("/notifications", "8"),
      await get("/no-such-route"),
      await get("/broken"),
    ]

    expect(responses.map((response) => response.status)).toEqual([200, 401, 404, 500])
    for (const response of responses) {
      expect(response.headers.get("content-security-policy")).toBe(POLICY)
      expect(response.headers.get("x-content-type-options")).toBe("nosniff")
      expect(response.headers.get("referrer-policy")).toBe("no-referrer")
      expect(response.headers.get("x-frame-options")).toBe("DENY")
      expect(response.headers.get("strict-transport-security")).toBe(
        "max-age=15552000; includeSubDomains",
      )
    }
  })

  it("answers an unknown address, a guard's refusal and a failed route in the one error body", async () => {
    const { get } = await buildApp()

    const [unknown, refused, broken] = [
      await get("/no-such-route"),
      await get("/notifications", "8"),
      await get("/broken"),
    ]

    expect(await apiError(unknown)).toMatchObject({ code: "not_found", message: "Not found" })
    expect((await apiError(refused)).code).toBe("unauthorized")
    const failure = await apiError(broken)
    expect(failure).toMatchObject({ code: "internal", message: "Request failed" })
    expect(JSON.stringify(failure)).not.toContain("a route failed")
  })

  it("refuses a client address named by a container that is not the proxy, on every route", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      isProxyPeer: (peer) => Promise.resolve(peer === "172.18.0.2"),
    })
    app.get("/notifications", (c) => c.json({ notifications: [] }))
    const statusFrom = async (peer: string, path: string, header = "x-real-ip") => {
      const env = { remoteAddr: { transport: "tcp", hostname: peer, port: 40000 } }
      const init = { headers: { [header]: "192.0.2.1" } }
      return (await app.request(`http://local/api${path}`, init, env)).status
    }

    expect(await statusFrom("172.18.0.9", "/notifications")).toBe(403)
    expect(await statusFrom("172.18.0.9", "/no-such-route")).toBe(403)
    expect(await statusFrom("172.18.0.9", "/notifications", "cf-connecting-ip")).toBe(403)
    expect(await statusFrom("172.18.0.2", "/notifications")).toBe(200)
  })

  it("keeps the operator area to the admin host, and the admin host to the area", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      adminHost: "admin.local",
      isProxyPeer: noProxy,
    })
    app.get("/admin/users", (c) => c.json({ users: [] }))
    app.get("/notifications", (c) => c.json({ notifications: [] }))
    const status = async (url: string) => (await app.request(url)).status

    expect(await status("http://admin.local/api/admin/users")).toBe(200)
    expect(await status("http://local/api/admin/users")).toBe(404)
    expect(await status("http://admin.local/api/notifications")).toBe(404)
    expect(await status("http://local/api/notifications")).toBe(200)
  })

  it("serves the operator MCP server on the admin host only", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      adminHost: "admin.local",
      isProxyPeer: noProxy,
    })
    const unused = () => Promise.reject(new Error("not part of this test"))
    const pass = async (_c: Context, next: () => Promise<void>) => await next()
    app.route(
      "/admin/mcp",
      createOperatorMcpRoute({
        lookup: () => Promise.resolve(null),
        audit: unused,
        isPublicDemoAdmin: undefined,
        jobs: { list: unused, retry: unused },
        users: { list: unused, act: unused },
        system: unused,
        groups: unused,
        recentAudit: unused,
        stats: unused,
        limitByIp: pass,
        limitByToken: pass,
        reportError: () => {},
      }),
    )
    const status = async (url: string) =>
      (await app.request(url, { method: "POST", headers: { authorization: "Bearer tpo_x" } }))
        .status

    expect(await status("http://local/api/admin/mcp")).toBe(404)
    expect(await status("http://admin.local/api/admin/mcp")).toBe(401)
  })

  it("answers 404 to the operator area spelled with percent-escapes on another host", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      adminHost: "admin.local",
      isProxyPeer: noProxy,
    })
    app.get("/admin/users/:id", (c) => c.json({ user: c.req.param("id") }))
    app.post("/admin/users/:id/block", (c) => c.json({ blocked: c.req.param("id") }))
    app.get("/notifications", (c) => c.json({ notifications: [] }))

    for (const area of ["%61dmin", "%41dmin", "ad%6din", "%61%64%6d%69%6e"]) {
      const get = await app.request(`http://local/api/${area}/users/42`)
      const post = await app.request(`http://local/api/${area}/users/42/block`, { method: "POST" })
      expect([area, get.status, post.status]).toEqual([area, 404, 404])
    }
    // The router reads an escaped spelling as the area itself, so the gate must too.
    expect((await app.request(`http://admin.local/api/%61dmin/users/42`)).status).toBe(200)
    // And the admin host cannot reach another route by escaping its letters.
    expect((await app.request("http://admin.local/api/%6eotifications")).status).toBe(404)
  })

  it("answers 404 to sign-up on every host without the SPA, and keeps the admin host's sign-in", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      adminHost: "admin.local",
      spa: false,
      isProxyPeer: noProxy,
    })
    app.post("/auth/password/sign-up", (c) => c.json({ success: true }))
    app.post("/auth/password/check", (c) => c.json({ success: true }))
    app.get("/blog", (c) => c.json({ posts: [] }))
    const status = async (url: string) => (await app.request(url, { method: "POST" })).status

    expect(await status("http://local/api/auth/password/sign-up")).toBe(404)
    expect(await status("http://admin.local/api/auth/password/sign-up")).toBe(404)
    expect(await status("http://local/api/auth/password/check")).toBe(404)
    expect(await status("http://admin.local/api/auth/password/check")).toBe(200)
    expect((await app.request("http://local/api/blog")).status).toBe(200)
  })

  it("answers assetlinks.json without a session, also without the SPA, and 404 in the one error body when off", async () => {
    const options = {
      write: () => {},
      parseAuth: async (_c: unknown, next: () => Promise<void>) => await next(),
      adminHost: "admin.local",
      spa: false,
      isProxyPeer: noProxy,
    }
    const on = await createApiApp(options)
    on.route("/.well-known", createAssetLinksRoute({ id: "com.example.app", fingerprints: [] }))
    const off = await createApiApp(options)
    off.route("/.well-known", createAssetLinksRoute(null))
    const url = "http://local/api/.well-known/assetlinks.json"

    expect((await on.request(url)).status).toBe(200)
    const refused = await off.request(url)
    expect(refused.status).toBe(404)
    expect(await apiError(refused)).toMatchObject({ code: "not_found" })
  })

  it("treats a session from before the switch as none without the SPA, and lets it sign out", async () => {
    // A session read on a request is a session touched, and a guest's renewed (`sign-in.ts`).
    const parsed: string[] = []
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (c, next) => {
        parsed.push(new URL(c.req.url).host + c.req.path)
        c.set("auth", buildAuthData({ user: { id: 7 } }))
        await next()
      },
      adminHost: "admin.local",
      spa: false,
      isProxyPeer: noProxy,
    })
    const seen = (c: Context<APIContext>) => c.json({ userId: c.get("auth")?.user.id ?? null })
    app.get("/groups", (c) => c.get("auth") ? seen(c) : c.json({ error: "signed out" }, 401))
    app.get("/blog", seen)
    app.post("/auth/sign-out", seen)
    app.get("/admin/users", seen)
    const answer = async (url: string, method = "GET") => {
      const response = await app.request(url, { method })
      return { status: response.status, body: await response.json() }
    }

    expect((await answer("http://local/api/groups")).status).toBe(401)
    expect(await answer("http://local/api/blog")).toEqual({ status: 200, body: { userId: null } })
    expect(await answer("http://local/api/auth/sign-out", "POST"))
      .toEqual({ status: 200, body: { userId: 7 } })
    expect(await answer("http://admin.local/api/admin/users"))
      .toEqual({ status: 200, body: { userId: 7 } })
    // Read for sign-out and on the admin host only.
    expect(parsed).toEqual(["local/api/auth/sign-out", "admin.local/api/admin/users"])
  })

  it("refuses a token made with the SPA on at the token API once the SPA is off", async () => {
    const pass: MiddlewareHandler = async (_c, next) => await next()
    /** The API with the token API mounted as `index.ts` mounts it, over the stand-in tokens. */
    const appWith = async (spa: boolean) => {
      const app = await createApiApp({
        write: () => {},
        parseAuth: pass,
        adminHost: "admin.local",
        spa,
        isProxyPeer: noProxy,
      })
      const queryBus = new QueryBus()
      queryBus.register(PingQuery, (query) => Promise.resolve({ actor: query.data.actor }))
      app.route(
        "/v1",
        createTokenApiRoute({
          authenticate: (_c, presented) => Promise.resolve(TOKENS.get(presented ?? "") ?? null),
          authenticateGrant: () => Promise.resolve(null),
          resourceMetadataUrl: "https://app.example.com/.well-known/oauth-protected-resource",
          auditRefusal: () => Promise.resolve(),
          countCall: () => Promise.resolve(),
          commandBus: new CommandBus(),
          queryBus,
          limitByIp: pass,
          limitByToken: pass,
          openReads: new OpenReads(),
          reportError: () => {},
        }, [PING_RESOURCE]),
      )
      return app
    }
    const status = async (app: Hono<APIContext>, url: string, method = "GET") =>
      (await app.request(url, { method, headers: { authorization: `Bearer ${READER}` } })).status
    const ping = `/api/v1/groups/${groupId}/ping`

    expect(await status(await appWith(true), `http://local${ping}`)).toBe(200)
    const off = await appWith(false)
    for (
      const url of [
        `http://local${ping}`,
        `http://local/api/%761/groups/${groupId}/ping`,
        `http://admin.local${ping}`,
      ]
    ) {
      expect({ url, status: await status(off, url) }).toEqual({ url, status: 404 })
    }
    expect(await status(off, "http://local/api/v1/mcp", "POST")).toBe(404)
  })

  it("reaches the operator area when the admin host's address carries its default port", async () => {
    const app = await createApiApp({
      write: () => {},
      parseAuth: async (_c, next) => await next(),
      adminHost: "admin.local",
      isProxyPeer: noProxy,
    })
    app.get("/admin/users", (c) => c.json({ users: [] }))
    // Behind the TLS-terminating proxy the API sees `http://` and the Host header's port.
    const status = async (host: string) =>
      (await app.request(`http://${host}/api/admin/users`)).status

    expect(await status("admin.local:443")).toBe(200)
    expect(await status("admin.local:8443")).toBe(404)
  })
})
