import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { NoteGetQuery, NoteListQuery } from "@domain/notes"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { createNotesRoute, type NotesRouteDependencies } from "./notes.ts"
import { apiError } from "../_testing/api-error.ts"

const groupId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002"
const noteId = "7b6d8d6c-1af5-4f04-8ae4-b1ee5d111001"
const at = new Date("2026-10-02T10:00:00.000Z")
const note = {
  id: noteId,
  groupId,
  title: "Plan",
  body: "",
  tagIds: [],
  version: 1,
  changeSequence: "2",
  createdByUserId: 7,
  updatedByUserId: 7,
  createdAt: at,
  updatedAt: at,
}

function harness(auth: APIContext["Variables"]["auth"] = buildAuthData({ user: { id: 7 } })) {
  const seen: { get: NoteGetQuery | null; list: NoteListQuery | null } = { get: null, list: null }
  const dependencies: NotesRouteDependencies = {
    get(query) {
      seen.get = query
      return Promise.resolve({ note })
    },
    list(query) {
      seen.list = query
      return Promise.resolve({ notes: [note], nextPageKey: { updatedAt: at, id: noteId } })
    },
    cursor: {
      encode: (userId, group) => Promise.resolve(`cursor-${userId}-${group}`),
      decode: () => Promise.resolve({ updatedAt: at, id: noteId }),
    },
  }
  const app = new Hono<APIContext>()
  app.use("*", async (c, next) => {
    c.set("requestId", "req-notes")
    c.set("auth", auth)
    await next()
  })
  app.route("/groups/:groupId/notes", createNotesRoute(dependencies))
  const request = (method: string, path: string, body?: unknown) =>
    app.request(`http://local/groups/${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        cookie: "sessionIdToken=1:token",
        origin: "http://local",
        "sec-fetch-site": "same-origin",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  return { request, seen }
}

describe("notes route", () => {
  it("lists the deleted notes only for `deleted=true`", async () => {
    const { request, seen } = harness()

    await request("GET", `${groupId}/notes?deleted=true`)
    const deleted = seen.list?.data.deleted
    await request("GET", `${groupId}/notes`)
    const live = seen.list?.data.deleted

    expect([deleted, live]).toEqual([true, false])
  })

  it("lists a page with a cursor bound to the user and the group", async () => {
    const { request, seen } = harness()

    const response = await request("GET", `${groupId}/notes?limit=10`)

    expect(response.status).toBe(200)
    expect(seen.list?.data.page.limit).toBe(10)
    expect((await response.json()).nextCursor).toBe(`cursor-7-${groupId}`)
  })

  it("refuses a malformed group or note id, a bad limit and a bad filter", async () => {
    const { request, seen } = harness()

    const responses = [
      await request("GET", "not-a-uuid/notes"),
      await request("GET", `${groupId}/notes/not-a-uuid`),
      await request("GET", `${groupId}/notes?limit=101`),
      await request("GET", `${groupId}/notes?deleted=yes`),
    ]

    expect(responses.map((response) => response.status)).toEqual([400, 400, 400, 400])
    expect(seen).toEqual({ get: null, list: null })
  })

  it("answers 404 to each write it no longer has, and dispatches nothing", async () => {
    const { request, seen } = harness()
    const writes: [method: string, path: string, body: unknown][] = [
      ["POST", `${groupId}/notes`, { id: noteId, title: "Plan", body: "" }],
      ["POST", `${groupId}/notes/move`, { toGroupId: groupId, noteIds: [noteId] }],
      ["PATCH", `${groupId}/notes/${noteId}`, { title: "Plan", body: "", version: 1 }],
      ["DELETE", `${groupId}/notes/${noteId}`, { version: 1 }],
      ["POST", `${groupId}/notes/${noteId}/restore`, {}],
    ]

    for (const [method, path, body] of writes) {
      const { status } = await request(method, path, body)
      expect({ method, path, status }).toEqual({ method, path, status: 404 })
    }
    expect(seen).toEqual({ get: null, list: null })
  })

  it("refuses a request without a session", async () => {
    const { request } = harness(null)

    const response = await request("GET", `${groupId}/notes`)

    expect(response.status).toBe(401)
    expect(await apiError(response)).toMatchObject({
      reason: "AUTH_REQUIRED",
      message: "Authentication required",
    })
  })
})
