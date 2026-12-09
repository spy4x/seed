import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { ApiTokenAccess } from "@domain/api-tokens"
import { GroupRole } from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { NoteCreateCommand, NoteGetQuery, NoteListQuery, NoteUpdateCommand } from "@domain/notes"
import type { LiveApiToken } from "@server/api-tokens/api-tokens.ts"
import { FREE_PLAN_ID } from "@domain/billing"
import { type Query } from "@spy4x/platform/cqrs"
import type { Actor } from "@domain/identity"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { createSessionGate } from "../cqrs/session-gate.ts"
import { tokenMessagesOf, TokenNeed } from "../cqrs/token-scope.ts"
import { createTokenApiResources } from "../features/token-api-resources.ts"
import { createEntitlementGate } from "../cqrs/entitlement-gate.ts"
import { ENTITLEMENT_NEEDS } from "../cqrs/entitlement-needs.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { MemoryNoteRepository, roles } from "../_testing/memory-notes.ts"
import type { APIContext } from "../_types.ts"
import {
  createNoteCreateHandler,
  createNoteGetHandler,
  createNoteListHandler,
  createNoteUpdateHandler,
} from "../features/notes/handlers.ts"
import { createTokenRateLimits } from "../middlewares/token-rate-limits.ts"
import {
  createTokenApiRoute,
  tokenActorOf,
  type TokenApiContext,
  type TokenApiResource,
} from "./token-api.ts"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { apiError } from "../_testing/api-error.ts"
import { TEST_PLANS, testUsage } from "../../../libs/domain/billing/test-plans.ts"

/**
 * The token API over real buses, the real session gate and the real note handlers, with notes in
 * memory: what a token may reach is decided where the SPA's requests are decided too. Only the
 * token lookup is a stand-in; `tests/integration/api-tokens.integration.test.ts` covers it.
 */

const API = "http://app.example.com/api/v1"
const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
/** A group the owner belongs to as well, but no token here is for. */
const otherGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111003"
/** A group where the owner is only a viewer. */
const viewerGroupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111004"
const noteId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
const OWNER = 1

const READER = "tpl_reader000000000000000"
const WRITER = "tpl_writer000000000000000"
const WRITER_TWO = "tpl_writer200000000000000"
const VIEWER_WRITER = "tpl_viewer000000000000000"

function live(id: string, group: string, access: ApiTokenAccess): LiveApiToken {
  return { id, userId: OWNER, userMfa: UserMFAStatus.NOT_CONFIGURED, groupId: group, access }
}

const TOKENS = new Map<string, LiveApiToken>([
  [READER, live("token-reader", groupId, ApiTokenAccess.READ)],
  [WRITER, live("token-writer", groupId, ApiTokenAccess.WRITE)],
  [WRITER_TWO, live("token-writer-two", groupId, ApiTokenAccess.WRITE)],
  [VIEWER_WRITER, live("token-viewer", viewerGroupId, ApiTokenAccess.WRITE)],
])

function memoryKv() {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

/**
 * The token API on in-memory stores, `limit` requests a window per budget. With `ipStoreDown` the
 * address budget's store throws on every call, as when Valkey is down, and the failure is recorded
 * in `storeErrors` instead of thrown.
 */
/** A rate-limit store whose backend fails on every call. */
function downKv() {
  const down = () => Promise.reject(new Error(`store down`))
  return createKvStore({ backend: { get: down, set: down, delete: down } })
}

/** A query of a product's resource, as a test stands one in: it reads the actor it is sent with. */
class PingQuery implements Query<{ actor: Actor; groupId: string }, { actor: Actor }> {
  readonly __resultType?: { actor: Actor }
  constructor(public data: { actor: Actor; groupId: string }) {}
}

/** A query no resource names: a token may never send it. */
class UnnamedQuery implements Query<{ actor: Actor; groupId: string }, string> {
  readonly __resultType?: string
  constructor(public data: { actor: Actor; groupId: string }) {}
}

/** An error only the test resource knows how to answer. */
class PingError extends Error {}

/**
 * A product's resource, as a test stands one in: `GET /groups/:groupId/ping` sends `PingQuery`,
 * `/unnamed` sends a message it does not name, and `/broken` throws its own error, answered 418.
 */
const PING_RESOURCE: TokenApiResource = {
  messages: new Map([[PingQuery, TokenNeed.READ]]),
  routes: ({ queryBus }) => {
    const app = new Hono<TokenApiContext>()
    app.get("/groups/:groupId/ping", async (c) => {
      const query = new PingQuery({ actor: tokenActorOf(c), groupId: c.req.param("groupId") })
      return c.json(await queryBus.execute(query))
    })
    app.get("/groups/:groupId/unnamed", async (c) => {
      const query = new UnnamedQuery({ actor: tokenActorOf(c), groupId: c.req.param("groupId") })
      return c.json(await queryBus.execute(query))
    })
    app.get("/groups/:groupId/broken", () => {
      throw new PingError("broken")
    })
    return app
  },
  errorResponse: (c, error) =>
    c.json({ ping: error instanceof PingError ? `refused` : `other` }, 418),
}

function buildApp(
  limit = 100,
  ipStoreDown = false,
  notesSetup: NotesSetup = NOTES_ON,
  extra: TokenApiResource[] = [],
) {
  const groups = roles({
    [`${groupId}:${OWNER}`]: GroupRole.OWNER,
    [`${otherGroupId}:${OWNER}`]: GroupRole.OWNER,
    [`${viewerGroupId}:${OWNER}`]: GroupRole.VIEWER,
  })
  const notes = new MemoryNoteRepository(groups)
  const dependencies = { notes, groups }
  const resources = [
    ...createTokenApiResources({
      notes: notesSetup,
      noteListCursor: {
        encode: () => Promise.resolve("next"),
        decode: () => Promise.resolve({ updatedAt: new Date(0), id: noteId }),
      },
    }),
    ...extra,
  ]
  const sessionGate = createSessionGate([], tokenMessagesOf(resources))
  const commands = new CommandBus()
  commands.use(sessionGate)
  commands.use(createEntitlementGate({
    billingEnabled: true,
    plans: TEST_PLANS,
    planOf: () => Promise.resolve(FREE_PLAN_ID),
    roleOf: (group, user) => groups.roleOf(group, user),
    usage: testUsage({
      maxNotes: (group) =>
        Promise.resolve([...notes.notes.values()].filter((note) => note.groupId === group).length),
    }),
  }, ENTITLEMENT_NEEDS))
  commands.register(NoteCreateCommand, createNoteCreateHandler(dependencies))
  commands.register(NoteUpdateCommand, createNoteUpdateHandler(dependencies))
  const queries = new QueryBus()
  queries.use(sessionGate)
  queries.register(NoteListQuery, createNoteListHandler(dependencies))
  queries.register(NoteGetQuery, createNoteGetHandler(dependencies))
  const handled: string[] = []
  queries.register(PingQuery, (query) => Promise.resolve({ actor: query.data.actor }))
  queries.register(UnnamedQuery, () => (handled.push("UnnamedQuery"), Promise.resolve("served")))
  const refusals: string[] = []
  const reported: unknown[] = []
  const stores = new Map<string, ReturnType<typeof memoryKv>>()
  const storeErrors: unknown[] = []
  const limits = createTokenRateLimits({
    windowMs: 60_000,
    limit,
    store: (name) =>
      ipStoreDown && name === `ratelimit-api-token-ip`
        ? downKv()
        : stores.get(name) ?? stores.set(name, memoryKv()).get(name)!,
    onStoreError: (error) => {
      if (!ipStoreDown) throw error
      storeErrors.push(error)
    },
  })
  const route = createTokenApiRoute({
    authenticate: (_c, presented) => Promise.resolve(TOKENS.get(presented ?? "") ?? null),
    commandBus: commands,
    queryBus: queries,
    limitByIp: limits.failuresByIp,
    limitByToken: limits.byToken,
    auditRefusal: (_c, tokenId, reason) => (
      refusals.push(`${tokenId} ${reason}`), Promise.resolve()
    ),
    reportError: (_c, error) => void reported.push(error),
  }, resources)
  // `parseAuth` sets a signed-in session here, as it would for a browser with a cookie: the token
  // API must not use it.
  const app = new Hono<APIContext>().basePath("/api")
  app.use("*", async (c, next) => {
    c.set("requestId", "req-test-1")
    c.set("auth", buildAuthData())
    await next()
  })
  app.route("/v1", route)
  return { app, notes, refusals, limits, storeErrors, handled, reported }
}

function headers(token?: string, ip = "198.51.100.7"): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-real-ip": ip,
    cookie: "sessionIdToken=1:token",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  }
}

function createNote(app: Hono<APIContext>, token: string | undefined, group = groupId) {
  return app.request(`${API}/groups/${group}/notes`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ id: uuidV7(), title: "From a script", body: "" }),
  })
}

async function errorCode(response: Response): Promise<string> {
  return (await apiError(response)).reason ?? ``
}

describe("token API", () => {
  it("lists and reads the notes of its group with a read-only token", async () => {
    const { app, notes } = buildApp()
    await notes.create({ groupId, id: noteId, title: "Plan", body: "" }, OWNER, null)

    const list = await app.request(`${API}/groups/${groupId}/notes`, { headers: headers(READER) })
    expect(list.status).toBe(200)
    expect(((await list.json()) as { notes: { id: string }[] }).notes.map((n) => n.id))
      .toEqual([noteId])

    const one = await app.request(`${API}/groups/${groupId}/notes/${noteId}`, {
      headers: headers(READER),
    })
    expect(one.status).toBe(200)
  })

  it("refuses a list limit that is not a whole number from 1 to 100", async () => {
    const { app } = buildApp()
    for (const limit of ["0", "101", "-1", "1.5", "abc", "", "10x"]) {
      const response = await app.request(`${API}/groups/${groupId}/notes?limit=${limit}`, {
        headers: headers(READER),
      })
      expect([limit, response.status]).toEqual([limit, 400])
      expect(await errorCode(response)).toBe("INVALID_REQUEST")
    }
    for (const limit of ["1", "100"]) {
      const response = await app.request(`${API}/groups/${groupId}/notes?limit=${limit}`, {
        headers: headers(READER),
      })
      expect([limit, response.status]).toEqual([limit, 200])
    }
  })

  it("creates a note in its group with a read-write token, as its owner", async () => {
    const { app, notes } = buildApp()
    const response = await createNote(app, WRITER)

    expect(response.status).toBe(201)
    const [note] = [...notes.notes.values()]
    expect(note.groupId).toBe(groupId)
    expect(note.title).toBe("From a script")
  })

  describe("a create sent again with a taken id", () => {
    const id = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111005"
    const send = (app: Hono<APIContext>, title: string) =>
      app.request(`${API}/groups/${groupId}/notes`, {
        method: "POST",
        headers: headers(WRITER),
        body: JSON.stringify({ id, title, body: "Same body" }),
      })

    it("answers 200 with the existing note and writes nothing when it is a retry", async () => {
      const { app, notes } = buildApp()
      expect((await send(app, "From a script")).status).toBe(201)
      const writes = notes.writes

      const retry = await send(app, "From a script")

      expect(retry.status).toBe(200)
      const { note } = (await retry.json()) as { note: { id: string; version: number } }
      expect([note.id, note.version]).toEqual([id, 1])
      expect(notes.notes.size).toBe(1)
      expect(notes.writes).toBe(writes)
    })

    it("refuses it with 409 when the title differs", async () => {
      const { app, notes } = buildApp()
      expect((await send(app, "From a script")).status).toBe(201)

      const response = await send(app, "Another title")

      expect(response.status).toBe(409)
      expect(await errorCode(response)).toBe("ID_ALREADY_EXISTS")
      expect(notes.notes.get(id)?.title).toBe("From a script")
    })

    it("refuses it with 409 when another user created the note", async () => {
      const { app, notes } = buildApp()
      await notes.create({ groupId, id, title: "From a script", body: "Same body" }, 2, null)

      const response = await send(app, "From a script")

      expect(response.status).toBe(409)
      expect(await errorCode(response)).toBe("ID_ALREADY_EXISTS")
    })
  })

  it("accepts tag ids on a created note and ignores the ones the group does not have", async () => {
    const { app, notes } = buildApp()
    const response = await app.request(`${API}/groups/${groupId}/notes`, {
      method: "POST",
      headers: headers(WRITER),
      body: JSON.stringify({
        id: uuidV7(),
        title: "Tagged",
        body: "",
        tagIds: [uuidV7()],
      }),
    })

    expect(response.status).toBe(201)
    expect(((await response.json()) as { note: { tagIds: string[] } }).note.tagIds).toEqual([])
    expect([...notes.notes.values()].map((note) => note.title)).toEqual(["Tagged"])
  })

  it("updates a note over PATCH with a read-write token, and refuses a read-only one", async () => {
    const { app, notes } = buildApp()
    await notes.create({ groupId, id: noteId, title: "Plan", body: "" }, OWNER, null)
    const update = (token: string) =>
      app.request(`${API}/groups/${groupId}/notes/${noteId}`, {
        method: "PATCH",
        headers: headers(token),
        body: JSON.stringify({ title: "Plan B", body: "", version: 1 }),
      })

    const refused = await update(READER)
    expect(refused.status).toBe(403)
    expect(await errorCode(refused)).toBe("TOKEN_SCOPE")
    const updated = await update(WRITER)
    expect(updated.status).toBe(200)
    expect(((await updated.json()) as { note: { version: number } }).note.version).toBe(2)
    expect(notes.notes.get(noteId)?.title).toBe("Plan B")
  })

  it("refuses a write with a read-only token and writes nothing", async () => {
    const { app, notes } = buildApp()
    const response = await createNote(app, READER)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe("TOKEN_SCOPE")
    expect(notes.notes.size).toBe(0)
  })

  it("refuses another group, even one its owner belongs to", async () => {
    const { app, notes } = buildApp()
    const list = await app.request(`${API}/groups/${otherGroupId}/notes`, {
      headers: headers(WRITER),
    })
    expect(list.status).toBe(403)
    expect(await errorCode(list)).toBe("TOKEN_SCOPE")

    const create = await createNote(app, WRITER, otherGroupId)
    expect(create.status).toBe(403)
    expect(notes.notes.size).toBe(0)
  })

  it("reports a scope refusal for the audit trail, and no served request or other refusal", async () => {
    const { app, refusals } = buildApp()
    await app.request(`${API}/groups/${groupId}/notes`, { headers: headers(READER) })
    // Refused for the owner's role, not for the token's scope.
    expect((await createNote(app, VIEWER_WRITER, viewerGroupId)).status).toBe(403)
    // Refused for what it asked, not for what the token may do.
    const badLimit = await app.request(`${API}/groups/${groupId}/notes?limit=0`, {
      headers: headers(READER),
    })
    expect(badLimit.status).toBe(400)
    expect(refusals).toEqual([])

    await createNote(app, READER)
    await app.request(`${API}/groups/${otherGroupId}/notes`, { headers: headers(WRITER) })
    expect(refusals).toEqual([
      `${TOKENS.get(READER)!.id} scope`,
      `${TOKENS.get(WRITER)!.id} scope`,
    ])
  })

  it("allows one audit row per token and reason in five minutes", async () => {
    let now = 1_000_000
    const store = memoryKv()
    const limits = createTokenRateLimits({
      windowMs: 60_000,
      limit: 100,
      clock: () => now,
      store: () => store,
      onStoreError: (error) => {
        throw error
      },
    })
    expect(await limits.refusalAudit("token-a:scope")).toBe(true)
    expect(await limits.refusalAudit("token-a:scope")).toBe(false)
    expect(await limits.refusalAudit("token-a:revoked")).toBe(true)
    expect(await limits.refusalAudit("token-b:scope")).toBe(true)

    now += 5 * 60_000 - 1
    expect(await limits.refusalAudit("token-a:scope")).toBe(false)
    now += 2
    expect(await limits.refusalAudit("token-a:scope")).toBe(true)
  })

  it("does no more than its owner may: a read-write token of a viewer cannot write", async () => {
    const { app, notes } = buildApp()
    const response = await createNote(app, VIEWER_WRITER, viewerGroupId)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe("ROLE_INSUFFICIENT")
    expect(notes.notes.size).toBe(0)
  })

  it("refuses a request without a live token with 401, whatever session cookie it carries", async () => {
    const { app } = buildApp()
    for (const token of [undefined, "tpl_unknown00000000000000"]) {
      const response = await app.request(`${API}/groups/${groupId}/notes`, {
        headers: headers(token),
      })
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe(`Bearer realm="api"`)
      expect(await errorCode(response)).toBe("TOKEN_INVALID")
    }
  })

  it("gives each token a budget of its own", async () => {
    const { app } = buildApp(2)
    const list = (token: string) =>
      app.request(`${API}/groups/${groupId}/notes`, { headers: headers(token) })

    expect((await list(WRITER)).status).toBe(200)
    expect((await list(WRITER)).status).toBe(200)
    expect((await list(WRITER)).status).toBe(429)
    expect((await list(WRITER_TWO)).status).toBe(200)
  })

  it("answers 429 with Retry-After once an address's bad tokens spend its budget", async () => {
    const { app } = buildApp(2)
    const guess = () =>
      app.request(`${API}/groups/${groupId}/notes`, {
        headers: headers("tpl_guess0000000000000000"),
      })

    expect((await guess()).status).toBe(401)
    expect((await guess()).status).toBe(401)
    const limited = await guess()
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0)
  })

  it("serves a live token after 150 bad tokens a minute from its address", async () => {
    const { app } = buildApp()
    const list = (token: string) =>
      app.request(`${API}/groups/${groupId}/notes`, { headers: headers(token) })

    const statuses = []
    for (let i = 0; i < 150; i++) statuses.push((await list("tpl_guess0000000000000000")).status)
    expect(statuses.filter((status) => status === 401).length).toBe(100)
    expect(statuses.filter((status) => status === 429).length).toBe(50)
    expect((await list(READER)).status).toBe(200)
  })

  it("bounds a live token's refused requests by its own budget, not the address's", async () => {
    const { app } = buildApp(2)

    expect((await createNote(app, READER)).status).toBe(403)
    expect((await createNote(app, READER)).status).toBe(403)
    expect((await createNote(app, READER)).status).toBe(429)
    expect((await createNote(app, "tpl_guess0000000000000000")).status).toBe(401)
  })

  it("still refuses a bad token with 401 while the address budget's store is down", async () => {
    const { app, storeErrors } = buildApp(1, true)

    for (let i = 0; i < 3; i++) {
      const response = await createNote(app, "tpl_guess0000000000000000")
      expect(response.status).toBe(401)
      expect(response.headers.get("www-authenticate")).toBe(`Bearer realm="api"`)
    }
    expect(storeErrors.length).toBe(3)
  })
})

describe("token API with the notes off", () => {
  const notesPath = `${API}/groups/${groupId}/notes`

  it("refuses a request without a live token with 401 TOKEN_INVALID", async () => {
    const { app } = buildApp(100, false, NOTES_OFF)
    const response = await app.request(notesPath, { headers: headers() })
    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toBe(`Bearer realm="api"`)
    expect(await errorCode(response)).toBe("TOKEN_INVALID")
  })

  it("answers 404 on the note routes for a live token", async () => {
    const { app } = buildApp(100, false, NOTES_OFF)
    expect((await app.request(notesPath, { headers: headers(READER) })).status).toBe(404)
    expect((await createNote(app, WRITER)).status).toBe(404)
  })

  it("still spends the address's budget on requests without a live token", async () => {
    const { app } = buildApp(2, false, NOTES_OFF)
    const guess = () => app.request(`${API}/anything`, { headers: headers("tpl_guess0") })
    expect((await guess()).status).toBe(401)
    expect((await guess()).status).toBe(401)
    expect((await guess()).status).toBe(429)
  })
})

describe("token API resources", () => {
  it("serves a product's route, which dispatches its message with the token's actor", async () => {
    const { app } = buildApp(100, false, NOTES_OFF, [PING_RESOURCE])
    const response = await app.request(`${API}/groups/${groupId}/ping`, {
      headers: headers(READER),
    })
    expect(response.status).toBe(200)
    const { actor } = await response.json() as { actor: Actor }
    expect(actor.token).toEqual({ tokenId: "token-reader", groupId, canWrite: false })
  })

  it("refuses with 403 TOKEN_SCOPE a message no resource names, and audits it", async () => {
    const { app, handled, refusals } = buildApp(100, false, NOTES_OFF, [PING_RESOURCE])
    const response = await app.request(`${API}/groups/${groupId}/unnamed`, {
      headers: headers(READER),
    })
    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe("TOKEN_SCOPE")
    expect(handled).toEqual([])
    expect(refusals).toEqual(["token-reader scope"])
  })

  it("answers a resource's own error with that resource's mapper", async () => {
    const { app } = buildApp(100, false, NOTES_ON, [PING_RESOURCE])
    const response = await app.request(`${API}/groups/${groupId}/broken`, {
      headers: headers(READER),
    })
    expect(response.status).toBe(418)
    expect(await response.json()).toEqual({ ping: `refused` })
  })
})

/**
 * A product's resource with MCP tools only: `whoami` returns the context it runs with, `broken`
 * throws an error whose text must stay on the server. Its errors are answered 500.
 */
const TOOL_RESOURCE: TokenApiResource = {
  messages: new Map(),
  routes: () => new Hono<TokenApiContext>(),
  errorResponse: (c) => c.json({ error: { code: `internal`, message: `Request failed` } }, 500),
  mcpTools: () => [
    {
      definition: { name: `whoami`, inputSchema: { type: `object` } },
      run: (_args, context) => Promise.resolve(context),
    },
    {
      definition: { name: `broken`, inputSchema: { type: `object` } },
      run: () => Promise.reject(new Error(`connection to db:5432 with password hunter2 failed`)),
    },
  ],
}

function mcp(
  app: Hono<APIContext>,
  token: string | undefined,
  message: unknown,
  extra: Record<string, string> = {},
) {
  return app.request(`${API}/mcp`, {
    method: "POST",
    headers: { ...headers(token), ...extra },
    body: JSON.stringify(message),
  })
}

function call(name: string, args: Record<string, unknown> = {}) {
  return { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }
}

const LIST_TOOLS = { jsonrpc: "2.0", id: 1, method: "tools/list" }

/** A tool call's answer: whether it failed, and the JSON its text carries. */
async function toolResult(response: Response) {
  expect(response.status).toBe(200)
  const { result } = await response.json() as {
    result: { isError?: boolean; content: { text: string }[] }
  }
  const text = result.content[0].text
  return { isError: result.isError ?? false, text, value: JSON.parse(text) }
}

describe("token API MCP endpoint", () => {
  it("refuses a request without a live token with 401 and WWW-Authenticate", async () => {
    const { app } = buildApp()
    const response = await mcp(app, undefined, LIST_TOOLS)
    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toBe(`Bearer realm="api"`)
    expect(await errorCode(response)).toBe("TOKEN_INVALID")
  })

  it("refuses a JSON-RPC batch with 400 before any of it runs", async () => {
    const { app, notes } = buildApp()
    const batch = [call("create_note", { title: "One", body: "" }), LIST_TOOLS]
    const response = await mcp(app, WRITER, batch)
    expect(response.status).toBe(400)
    expect(((await response.json()) as { error: { code: number } }).error.code).toBe(-32600)
    expect(notes.notes.size).toBe(0)
  })

  it("refuses a request a browser page sends (Origin) with 403", async () => {
    const { app } = buildApp()
    const response = await mcp(app, READER, LIST_TOOLS, { origin: "https://evil.example" })
    expect(response.status).toBe(403)
  })

  it("lists the notes' four tools, and none with the notes off and a resource without tools", async () => {
    const names = async (response: Response) =>
      ((await response.json()) as { result: { tools: { name: string }[] } }).result.tools
        .map((tool) => tool.name)
    expect(await names(await mcp(buildApp().app, READER, LIST_TOOLS)))
      .toEqual(["list_notes", "get_note", "create_note", "update_note"])
    const off = buildApp(100, false, NOTES_OFF, [PING_RESOURCE]).app
    expect(await names(await mcp(off, READER, LIST_TOOLS))).toEqual([])
  })

  it("runs a tool with the token's actor, group and request id", async () => {
    const { app } = buildApp(100, false, NOTES_OFF, [TOOL_RESOURCE])
    const { value } = await toolResult(await mcp(app, READER, call("whoami")))
    expect(value.actor.token).toEqual({ tokenId: "token-reader", groupId, canWrite: false })
    expect(value.groupId).toBe(groupId)
    expect(value.requestId).toBe("req-test-1")
  })

  it("refuses create_note with a read-only token in REST's words, audits it, writes nothing", async () => {
    const { app, notes, refusals } = buildApp()
    const result = await toolResult(
      await mcp(app, READER, call("create_note", { title: "No", body: "" })),
    )
    expect(result.isError).toBe(true)
    expect(result.value).toMatchObject({
      error: "This API token cannot do that",
      reason: "TOKEN_SCOPE",
    })
    expect(refusals).toEqual(["token-reader scope"])
    expect(notes.notes.size).toBe(0)
  })

  it("takes no group from a tool's arguments: a tool works in the token's group only", async () => {
    const { app, notes } = buildApp()
    await notes.create({ groupId: otherGroupId, id: noteId, title: "Other", body: "" }, OWNER, null)
    const response = await mcp(app, WRITER, call("list_notes", { groupId: otherGroupId }))
    const { result } = await response.json() as {
      result: { isError: boolean; content: { text: string }[] }
    }
    expect(result).toMatchObject({
      isError: true,
      content: [{ text: "Unknown argument: groupId" }],
    })
    const read = await toolResult(await mcp(app, WRITER, call("get_note", { id: noteId })))
    expect(read.value).toMatchObject({ reason: "NOTE_NOT_FOUND" })
  })

  it("answers a note error with its REST reason and message", async () => {
    const { app } = buildApp()
    const result = await toolResult(await mcp(app, READER, call("get_note", { id: uuidV7() })))
    expect(result.isError).toBe(true)
    expect(result.value).toMatchObject({ error: "Note not found", reason: "NOTE_NOT_FOUND" })
  })

  it("answers an unknown error with a generic message naming the request, and reports it", async () => {
    const { app, reported } = buildApp(100, false, NOTES_OFF, [TOOL_RESOURCE])
    const result = await toolResult(await mcp(app, READER, call("broken")))
    expect(result.isError).toBe(true)
    expect(result.value).toEqual({
      error: "Request failed. Request id: req-test-1",
      requestId: "req-test-1",
    })
    expect(result.text).not.toContain("hunter2")
    expect(reported).toHaveLength(1)
  })
})
