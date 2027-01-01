import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { Actor } from "@domain/identity"
import { NOTES_OFF, NOTES_ON } from "@server/notes/setup.ts"
import type { APIContext } from "../_types.ts"
import { OPEN_READS } from "../middlewares/open-reads.ts"
import { createTokenRateLimits } from "../middlewares/token-rate-limits.ts"
import type { TokenApiContext, TokenApiResource } from "./token-api.ts"
import { TEST_FREE_PLAN, TEST_PLANS, testUsage } from "../../../libs/domain/billing/test-plans.ts"
import { apiError } from "../_testing/api-error.ts"
import { MAX_JSON_BODY_BYTES } from "../services/json-body.ts"
import {
  API,
  createNote,
  errorCode,
  GRANT,
  groupId,
  headers,
  memoryKv,
  noteId,
  otherGroupId,
  OWNER,
  PING_RESOURCE,
  READER,
  RESOURCE_METADATA_URL,
  tokenApiAppOn,
  TOKENS,
  VIEWER_WRITER,
  viewerGroupId,
  WRITER,
  WRITER_TWO,
} from "../_testing/token-api-app.ts"

const buildApp = tokenApiAppOn(TEST_PLANS, testUsage)

/** The token API's own behaviour and the notes' first four routes; the harness says what is real. */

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

    describe("when the note filled the plan's last slot", () => {
      const NOTE_CAP = TEST_FREE_PLAN.entitlements.limits.maxNotes!

      async function fillToCap() {
        const built = buildApp()
        for (let i = 0; i < NOTE_CAP - 1; i++) {
          await built.notes.create(
            { groupId, id: uuidV7(), title: `Note ${i}`, body: "" },
            OWNER,
            null,
          )
        }
        expect((await send(built.app, "From a script")).status).toBe(201)
        return built
      }

      it("answers 200 with the existing note and writes nothing on a retry without a key", async () => {
        const { app, notes } = await fillToCap()
        const writes = notes.writes

        const retry = await send(app, "From a script")

        expect(retry.status).toBe(200)
        const { note } = (await retry.json()) as { note: { id: string; version: number } }
        expect([note.id, note.version]).toEqual([id, 1])
        expect(notes.notes.size).toBe(NOTE_CAP)
        expect(notes.writes).toBe(writes)
      })

      it("refuses a new id, a deleted note's id and another group's note id with 402", async () => {
        const { app, notes } = await fillToCap()
        const deletedId = uuidV7()
        await notes.create({ groupId, id: deletedId, title: "Gone", body: "" }, OWNER, null)
        await notes.delete({ groupId, id: deletedId, expectedVersion: 1 }, OWNER)
        const foreignId = uuidV7()
        await notes.create(
          { groupId: otherGroupId, id: foreignId, title: "Other", body: "" },
          OWNER,
          null,
        )
        const writes = notes.writes

        for (const candidate of [uuidV7(), deletedId, foreignId]) {
          const response = await app.request(`${API}/groups/${groupId}/notes`, {
            method: "POST",
            headers: headers(WRITER),
            body: JSON.stringify({ id: candidate, title: "Over cap", body: "" }),
          })
          expect(response.status).toBe(402)
          expect(await errorCode(response)).toBe("PLAN_LIMIT_REACHED")
        }
        expect(notes.writes).toBe(writes)
      })

      it("refuses an existing id with a changed title, body or creator with 409", async () => {
        const { app, notes } = await fillToCap()
        const changedTitle = await send(app, "Changed title")
        expect(changedTitle.status).toBe(409)
        expect(await errorCode(changedTitle)).toBe("ID_ALREADY_EXISTS")

        const changedBody = await app.request(`${API}/groups/${groupId}/notes`, {
          method: "POST",
          headers: headers(WRITER),
          body: JSON.stringify({ id, title: "From a script", body: "Changed body" }),
        })
        expect(changedBody.status).toBe(409)
        expect(await errorCode(changedBody)).toBe("ID_ALREADY_EXISTS")

        const otherCreatorId = uuidV7()
        await notes.delete({ groupId, id, expectedVersion: 1 }, OWNER)
        await notes.create(
          { groupId, id: otherCreatorId, title: "From a script", body: "Same body" },
          2,
          null,
        )
        const otherCreator = await app.request(`${API}/groups/${groupId}/notes`, {
          method: "POST",
          headers: headers(WRITER),
          body: JSON.stringify({ id: otherCreatorId, title: "From a script", body: "Same body" }),
        })
        expect(otherCreator.status).toBe(409)
        expect(await errorCode(otherCreator)).toBe("ID_ALREADY_EXISTS")
      })
    })
  })

  it("refuses a note body over 64 KiB with 400 INVALID_REQUEST saying it is too large", async () => {
    const { app, notes } = buildApp()
    const response = await app.request(`${API}/groups/${groupId}/notes`, {
      method: "POST",
      headers: headers(WRITER),
      body: JSON.stringify({
        id: uuidV7(),
        title: "Huge",
        body: "a".repeat(MAX_JSON_BODY_BYTES),
      }),
    })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      code: "bad_request",
      reason: "INVALID_REQUEST",
      message: "Request body is too large",
    })
    expect(notes.writes).toBe(0)
  })

  it("accepts tag ids on a created note and ignores the ones the group does not have", async () => {
    const { app, notes, tags } = buildApp()
    const tagId = uuidV7()
    await tags.create({ groupId, id: tagId, name: "Work", color: "#4b5563" }, OWNER)
    const response = await app.request(`${API}/groups/${groupId}/notes`, {
      method: "POST",
      headers: headers(WRITER),
      body: JSON.stringify({
        id: uuidV7(),
        title: "Tagged",
        body: "",
        tagIds: [tagId, uuidV7()],
      }),
    })

    expect(response.status).toBe(201)
    expect(((await response.json()) as { note: { tagIds: string[] } }).note.tagIds).toEqual([
      tagId,
    ])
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

describe("large answers of the token API", () => {
  const get = async (app: Hono<APIContext>, token: string, path: string) =>
    await app.request(`${API}/groups/${groupId}/${path}`, { headers: headers(token) })
  const statusOf = async (app: Hono<APIContext>, token: string, path: string) =>
    (await get(app, token, path)).status
  /** Opens one answer less than the owner may have open, and reads none of them. */
  const openAllButOne = async (app: Hono<APIContext>) => {
    for (let i = 1; i < OPEN_READS.perPerson; i++) {
      expect(await statusOf(app, READER, "notes")).toBe(200)
    }
  }

  it("count for the token's owner, whichever token asks, until they were read", async () => {
    for (const path of ["changes?after=0", "notes", "export"]) {
      const { app } = buildApp()
      await openAllButOne(app)
      const last = await get(app, READER, path)
      expect([path, last.status]).toEqual([path, 200])
      expect([path, await statusOf(app, WRITER, path)]).toEqual([path, 429])
      expect([path, await statusOf(app, WRITER, "members")]).toEqual([path, 200])

      await last.text()

      expect([path, await statusOf(app, WRITER, path)]).toEqual([path, 200])
    }
  })

  it("count a list of notes that an assistant asks for, and no single note", async () => {
    const { app } = buildApp()
    await openAllButOne(app)
    const last = await mcp(app, READER, call("list_notes"))

    const refused = await toolResult(await mcp(app, WRITER, call("list_notes")))
    expect(refused.isError).toBe(true)
    expect(refused.value).toMatchObject({
      error: "Too many large reads are open. Wait a moment",
      code: "rate_limited",
    })
    expect(await statusOf(app, WRITER, "notes")).toBe(429)
    const one = await toolResult(await mcp(app, WRITER, call("get_note", { id: noteId })))
    expect(one.value).toMatchObject({ reason: "NOTE_NOT_FOUND" })

    expect((await toolResult(last)).isError).toBe(false)
    expect((await toolResult(await mcp(app, WRITER, call("list_notes")))).isError).toBe(false)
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
    expect(response.headers.get("www-authenticate")).toBe(
      `Bearer resource_metadata="${RESOURCE_METADATA_URL}"`,
    )
    expect(await errorCode(response)).toBe("TOKEN_INVALID")
  })

  it("acts as the approval of an OAuth token, and spends the approval's own budget", async () => {
    const { app, counted } = buildApp(2, false, NOTES_OFF, [TOOL_RESOURCE])
    const { value } = await toolResult(await mcp(app, GRANT, call("whoami")))
    expect(value.actor.token).toEqual({ tokenId: "approval", groupId, canWrite: true })
    expect((await mcp(app, GRANT, LIST_TOOLS)).status).toBe(200)
    expect((await mcp(app, GRANT, LIST_TOOLS)).status).toBe(429)
    expect(counted).toEqual([groupId, groupId, groupId])
    expect((await mcp(app, READER, LIST_TOOLS)).status).toBe(200)
  })

  it("counts an OAuth token on any other route as an unknown one, spending the address's budget", async () => {
    const { app, counted } = buildApp(2)
    for (const path of [`groups/${groupId}/notes`, "mcp/notes"]) {
      const refused = await app.request(`${API}/${path}`, { headers: headers(GRANT) })
      expect(refused.status).toBe(401)
      expect(await errorCode(refused)).toBe("TOKEN_INVALID")
    }
    expect((await createNote(app, GRANT)).status).toBe(429)
    expect((await mcp(app, "unknown-oauth-token", LIST_TOOLS)).status).toBe(429)
    expect(counted).toEqual([])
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

describe("token API call counts", () => {
  const list = (app: Hono<APIContext>, token: string) =>
    app.request(`${API}/groups/${groupId}/notes`, { headers: headers(token) })

  it("counts nothing for a request without a token, with an unknown one or a malformed header", async () => {
    const { app, counted } = buildApp()
    const malformed = { ...headers(), authorization: `Basic ${READER}` }
    const requests = [
      app.request(`${API}/groups/${groupId}/notes`, { headers: headers() }),
      list(app, "tpl_unknown00000000000000"),
      list(app, "not-a-token"),
      app.request(`${API}/groups/${groupId}/notes`, { headers: malformed }),
      mcp(app, undefined, LIST_TOOLS),
    ]
    for (const response of await Promise.all(requests)) expect(response.status).toBe(401)
    expect(counted).toEqual([])
  })

  it("counts a served request once for its token's group", async () => {
    const { app, counted } = buildApp()
    expect((await createNote(app, WRITER)).status).toBe(201)
    expect(counted).toEqual([groupId])
  })

  it("counts a live token's request to a path no resource serves", async () => {
    const { app, counted } = buildApp()
    const response = await app.request(`${API}/nothing-here`, { headers: headers(READER) })
    expect(response.status).toBe(404)
    expect(counted).toEqual([groupId])
  })

  it("counts a request refused for the token's scope", async () => {
    const { app, counted } = buildApp()
    expect((await createNote(app, READER)).status).toBe(403)
    expect(counted).toEqual([groupId])
  })

  it("counts a request the token's own budget refuses with 429", async () => {
    const { app, counted } = buildApp(1)
    expect((await list(app, READER)).status).toBe(200)
    expect((await list(app, READER)).status).toBe(429)
    expect(counted).toEqual([groupId, groupId])
  })

  it("counts each MCP request once", async () => {
    const { app, counted } = buildApp()
    expect((await mcp(app, READER, LIST_TOOLS)).status).toBe(200)
    expect((await mcp(app, READER, call("list_notes"))).status).toBe(200)
    expect(counted).toEqual([groupId, groupId])
  })

  it("counts each request for its own token's group", async () => {
    const { app, counted } = buildApp()
    expect((await list(app, READER)).status).toBe(200)
    expect((await list(app, VIEWER_WRITER)).status).toBe(403)
    expect(counted).toEqual([groupId, viewerGroupId])
  })

  it("answers the request as usual and reports the error when the count fails", async () => {
    const failure = new Error(`count store down`)
    const { app, notes, reported } = buildApp(100, false, NOTES_ON, [], true, failure)

    expect((await createNote(app, WRITER)).status).toBe(201)

    expect(notes.notes.size).toBe(1)
    expect(reported).toEqual([failure])
  })
})
