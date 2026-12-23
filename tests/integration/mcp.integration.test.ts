import { expect } from "@std/expect"
import { Hono, type MiddlewareHandler } from "hono"
import postgres from "postgres"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { countApiCall } from "@server/api-tokens/api-call-counts.ts"
import { ApiTokenAccess } from "@domain/api-tokens"
import { AuthAuditEventType } from "@domain/identity"
import { NoteCreateCommand, NoteGetQuery, NoteListQuery, NoteUpdateCommand } from "@domain/notes"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { PostgresNoteRepository } from "@server/notes/postgres-note-repository.ts"
import { createNoteListCursor } from "@server/notes/note-list-cursor.ts"
import { createActivityCursor } from "@server/groups/activity-cursor.ts"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createApiTokens } from "../../apps/api/services/api-tokens.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createTokenRateLimits } from "../../apps/api/middlewares/token-rate-limits.ts"
import { createSessionGate } from "../../apps/api/cqrs/session-gate.ts"
import { tokenMessagesOf } from "../../apps/api/cqrs/token-scope.ts"
import { createEntitlementGate } from "../../apps/api/cqrs/entitlement-gate.ts"
import { ENTITLEMENT_NEEDS } from "../../apps/api/cqrs/entitlement-needs.ts"
import { createTokenApiResources } from "../../apps/api/features/token-api-resources.ts"
import {
  createNoteCreateHandler,
  createNoteGetHandler,
  createNoteListHandler,
  createNoteUpdateHandler,
} from "../../apps/api/features/notes/handlers.ts"
import { NOTE_TEXT_NOTICE } from "../../apps/api/features/notes/mcp-tools.ts"
import { createApiTokensRoute } from "../../apps/api/routes/api-tokens.ts"
import { createTokenApiRoute } from "../../apps/api/routes/token-api.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { testUsage } from "../../libs/domain/billing/test-plans.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The MCP endpoint of the personal-token API against a real Postgres, through the real
 * sign-up, the real token service, the real buses and gates, and the real note handlers: what an
 * assistant with a token can reach, and what it is refused. The setup is the one of
 * `api-tokens.integration.test.ts`, without the routes these tests do not call.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const TOKEN_KEY = "integration-test-only-api-token-key-0123456789"
const PASSWORD = "Passw0rd!"
const WEB_APP_URL = "https://app.example.com"
const API = "http://app.example.com/api"

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `mcp_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

const passThrough: MiddlewareHandler = async (_c, next) => await next()

/** The API as `index.ts` mounts the parts the MCP endpoint touches. */
async function buildApp(sql: postgres.Sql, notes: NotesSetup = NOTES_ON) {
  const db = new AppDbBase({ sql })
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  const entries = new Map<string, unknown>()
  const limits = createTokenRateLimits({
    windowMs: 60_000,
    limit: 1_000,
    store: () =>
      createKvStore({
        backend: {
          get: (key) => Promise.resolve(entries.get(key)),
          set: (key, value) => Promise.resolve(void entries.set(key, value)),
          delete: (key) => Promise.resolve(void entries.delete(key)),
        },
      }),
    onStoreError: (error) => {
      throw error
    },
  })
  const tokens = createApiTokens({
    db,
    key: TOKEN_KEY,
    checkPassword: async (tx, userId, password) =>
      (await signIn.hasPassword(userId, tx))
        ? await signIn.verifyPassword(userId, password, tx)
        : null,
    countPasswordCheck: signIn.countPasswordCheck,
    mayAuditRefusal: limits.refusalAudit,
    logError: (message, error) => {
      throw new Error(`${message}: ${error}`)
    },
  })
  const groups = new PostgresGroupRepository(sql)
  const roleOf = async (groupId: string, userId: number) =>
    (await groups.getForMember(groupId, userId))?.role ?? null
  const dependencies = { notes: new PostgresNoteRepository(sql), groups: { roleOf } }
  const resources = createTokenApiResources({
    notes,
    filesOn: true,
    noteListCursor: await createNoteListCursor(COOKIE_SECRET),
    activityCursor: await createActivityCursor(COOKIE_SECRET),
    exportByUser: passThrough,
  })
  const sessionGate = createSessionGate([], tokenMessagesOf(resources))
  const commands = new CommandBus()
  commands.use(sessionGate)
  commands.use(createEntitlementGate({
    billingEnabled: false,
    planOf: () => Promise.reject(new Error("billing is off")),
    roleOf,
    usage: testUsage(),
  }, ENTITLEMENT_NEEDS))
  commands.register(NoteCreateCommand, createNoteCreateHandler(dependencies))
  commands.register(NoteUpdateCommand, createNoteUpdateHandler(dependencies))
  const queries = new QueryBus()
  queries.use(sessionGate)
  queries.register(NoteListQuery, createNoteListHandler(dependencies))
  queries.register(NoteGetQuery, createNoteGetHandler(dependencies))

  const reported: unknown[] = []
  const app = new Hono<APIContext>().basePath("/api")
  app.use("*", async (c, next) => {
    c.set("requestId", uuidV7())
    await next()
  })
  app.use("*", signIn.auth.parseAuth)
  app.post("/sign-up", async (c) => {
    const { email, groupId } = await c.req.json()
    const result = await signIn.signUp(c, email, PASSWORD, groupId)
    return result ? c.json({ ok: true }) : c.json({ error: "refused" }, 401)
  })
  app.route(
    "/tokens",
    createApiTokensRoute({
      auth: signIn.auth,
      mutationGuards: createMutationGuards(WEB_APP_URL),
      limit: passThrough,
      passwordLimit: passThrough,
      tokens,
    }),
  )
  app.route(
    "/v1",
    createTokenApiRoute({
      authenticate: (c, presented) => tokens.authenticate(c, presented),
      commandBus: commands,
      queryBus: queries,
      limitByIp: passThrough,
      limitByToken: passThrough,
      auditRefusal: (c, tokenId, reason) => tokens.auditRefusal(c, tokenId, reason),
      reportError: (_c, error) => void reported.push(error),
      countCall: (_c, groupId) => countApiCall(sql, groupId),
    }, resources),
  )
  return { app, sql, reported }
}

type App = Awaited<ReturnType<typeof buildApp>>

/** A signed-up person with a session cookie and the "Personal" group sign-up made them. */
interface Person {
  userId: number
  cookie: string
  groupId: string
}

async function signUp(app: App, email: string): Promise<Person> {
  const groupId = uuidV7()
  const response = await app.app.request(`${API}/sign-up`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-real-ip": "203.0.113.42" },
    body: JSON.stringify({ email, groupId }),
  })
  expect(response.status).toBe(200)
  const header = response.headers.get("set-cookie")
  if (!header) throw new Error("sign-up set no cookie")
  const [{ userId }] = await app.sql<{ userId: number }[]>`
    SELECT user_id FROM group_members WHERE group_id = ${groupId}
  `
  return { userId, cookie: header.split(";")[0], groupId }
}

const browser = (cookie: string) => ({
  "content-type": "application/json",
  cookie,
  origin: WEB_APP_URL,
  "sec-fetch-site": "same-origin",
  "x-real-ip": "203.0.113.42",
})

async function createToken(
  app: App,
  person: Person,
  access = ApiTokenAccess.WRITE,
): Promise<{ id: string; secret: string }> {
  const response = await app.app.request(`${API}/tokens`, {
    method: "POST",
    headers: browser(person.cookie),
    body: JSON.stringify({
      name: "Assistant",
      groupId: person.groupId,
      access,
      expiresInDays: 90,
      password: PASSWORD,
    }),
  })
  expect(response.status).toBe(201)
  const body = await response.json() as { token: { id: string }; secret: string }
  return { id: body.token.id, secret: body.secret }
}

/** Sends one JSON-RPC request to `/api/v1/mcp` with `secret`, as an MCP client does. */
function mcp(app: App, secret: string, method: string, params: Record<string, unknown> = {}) {
  return app.app.request(`${API}/v1/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      authorization: `Bearer ${secret}`,
      "x-real-ip": "198.51.100.7",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  })
}

/** What a note tool's result carries, read loosely: a test checks the fields it cares about. */
interface ToolValue {
  error?: string
  reason?: string
  notice?: string
  created?: boolean
  note: { id: string; title: string; version: number }
  notes: { title: string }[]
}

interface ToolResult {
  isError: boolean
  value: ToolValue
}

/** Calls a tool and reads its result: whether it failed, and the JSON its text carries. */
async function callTool(
  app: App,
  secret: string,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ToolResult> {
  const response = await mcp(app, secret, "tools/call", { name, arguments: args })
  expect(response.status).toBe(200)
  const { result } = await response.json() as {
    result: { isError?: boolean; content: { text: string }[] }
  }
  return { isError: result.isError ?? false, value: JSON.parse(result.content[0].text) }
}

async function toolNames(app: App, secret: string): Promise<string[]> {
  const response = await mcp(app, secret, "tools/list")
  expect(response.status).toBe(200)
  const { result } = await response.json() as { result: { tools: { name: string }[] } }
  return result.tools.map((tool) => tool.name)
}

async function noteTitles(sql: postgres.Sql): Promise<string[]> {
  const rows = await sql<{ title: string }[]>`SELECT title FROM notes ORDER BY title`
  return rows.map((row) => row.title)
}

Deno.test("a read-only token lists and reads notes over MCP, and is refused a write, audited", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await signUp(app, "ada@example.com")
    const writer = await createToken(app, ada)
    const reader = await createToken(app, ada, ApiTokenAccess.READ)
    const created = await callTool(app, writer.secret, "create_note", { title: "Plan", body: "" })
    expect(created.isError).toBe(false)

    expect(await toolNames(app, reader.secret))
      .toEqual(["list_notes", "get_note", "create_note", "update_note"])
    const list = await callTool(app, reader.secret, "list_notes", { limit: 10 })
    expect(list.isError).toBe(false)
    expect(list.value.notice).toBe(NOTE_TEXT_NOTICE)
    expect(list.value.notes.map((note) => note.title)).toEqual(["Plan"])
    const read = await callTool(app, reader.secret, "get_note", { id: created.value.note.id })
    expect(read.value.note.title).toBe("Plan")

    const refusedCreate = await callTool(app, reader.secret, "create_note", {
      title: "Not allowed",
      body: "",
    })
    const refusedUpdate = await callTool(app, reader.secret, "update_note", {
      id: created.value.note.id,
      title: "Not allowed",
      body: "",
      version: 1,
    })
    for (const refused of [refusedCreate, refusedUpdate]) {
      expect(refused.isError).toBe(true)
      expect(refused.value).toMatchObject({
        error: "This API token cannot do that",
        reason: "TOKEN_SCOPE",
      })
    }
    expect(await noteTitles(sql)).toEqual(["Plan"])
    const audited = await sql<{ identifier: string }[]>`
      SELECT identifier FROM auth_audits
      WHERE user_id = ${ada.userId} AND event_type = ${AuthAuditEventType.API_TOKEN_REFUSED}
    `
    expect(audited.map((row) => row.identifier.split(" ").slice(0, 4).join(" "))).toEqual([
      `${reader.id} group=${ada.groupId} access=read reason=scope`,
    ])
  })
})

Deno.test("a read-write token creates, reads and updates a note over MCP, and a retry is safe", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await signUp(app, "ada@example.com")
    const writer = await createToken(app, ada)

    const id = uuidV7()
    const created = await callTool(app, writer.secret, "create_note", { id, title: "A", body: "x" })
    expect(created.value).toMatchObject({ notice: NOTE_TEXT_NOTICE, created: true })
    expect(created.value.note).toMatchObject({ id, groupId: ada.groupId, version: 1 })
    const retried = await callTool(app, writer.secret, "create_note", { id, title: "A", body: "x" })
    expect(retried.value).toMatchObject({ created: false, note: { id } })

    const generated = await callTool(app, writer.secret, "create_note", { title: "B", body: "" })
    expect(generated.value.note.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/)

    const updated = await callTool(app, writer.secret, "update_note", {
      id,
      title: "A2",
      body: "y",
      version: 1,
    })
    expect(updated.value.note).toMatchObject({ id, title: "A2", body: "y", version: 2 })
    const read = await callTool(app, writer.secret, "get_note", { id })
    expect(read.value.note).toMatchObject({ title: "A2", version: 2 })

    const stale = await callTool(app, writer.secret, "update_note", {
      id,
      title: "Lost",
      body: "",
      version: 1,
    })
    expect(stale.isError).toBe(true)
    expect(stale.value).toMatchObject({
      reason: "VERSION_CONFLICT",
      details: { currentVersion: 2 },
    })
    expect(await noteTitles(sql)).toEqual(["A2", "B"])
    expect(app.reported).toEqual([])
  })
})

Deno.test("a revoked or an expired token gets 401 from the MCP endpoint", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await signUp(app, "ada@example.com")
    const revoked = await createToken(app, ada)
    const expiring = await createToken(app, ada)
    expect((await mcp(app, revoked.secret, "tools/list")).status).toBe(200)

    const response = await app.app.request(`${API}/tokens/${revoked.id}`, {
      method: "DELETE",
      headers: browser(ada.cookie),
    })
    expect(response.status).toBe(200)
    await sql`UPDATE api_tokens SET expires_at = now() - interval '1 second' WHERE id = ${expiring.id}`
    for (const secret of [revoked.secret, expiring.secret]) {
      const refused = await mcp(app, secret, "tools/list")
      expect(refused.status).toBe(401)
      expect(refused.headers.get("www-authenticate")).toBe(`Bearer realm="api"`)
    }
  })
})

Deno.test("another person's token reaches none of the notes over MCP", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql)
    const ada = await signUp(app, "ada@example.com")
    const bob = await signUp(app, "bob@example.com")
    const adaToken = await createToken(app, ada)
    const bobToken = await createToken(app, bob)
    const note = await callTool(app, adaToken.secret, "create_note", { title: "Ada's", body: "" })

    const read = await callTool(app, bobToken.secret, "get_note", { id: note.value.note.id })
    expect(read.isError).toBe(true)
    expect(read.value).toMatchObject({ reason: "NOTE_NOT_FOUND" })
    const list = await callTool(app, bobToken.secret, "list_notes")
    expect(list.value.notes).toEqual([])
    const update = await callTool(app, bobToken.secret, "update_note", {
      id: note.value.note.id,
      title: "Bob's now",
      body: "",
      version: 1,
    })
    expect(update.isError).toBe(true)
    expect(await noteTitles(sql)).toEqual(["Ada's"])
  })
})

Deno.test("with the notes off the MCP endpoint answers and lists no tools", async () => {
  await withSchema(async (sql) => {
    const app = await buildApp(sql, NOTES_OFF)
    const ada = await signUp(app, "ada@example.com")
    const token = await createToken(app, ada)
    expect(await toolNames(app, token.secret)).toEqual([])
  })
})
