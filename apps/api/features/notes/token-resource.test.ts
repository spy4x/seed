import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { NOTE_SEARCH_MAX_LENGTH } from "@domain/notes"
import { TEST_PLANS, testUsage } from "../../../../libs/domain/billing/test-plans.ts"
import {
  API,
  errorCode,
  groupId,
  headers,
  noteId,
  otherGroupId,
  OWNER,
  READER,
  tokenApiAppOn,
  VIEWER_WRITER,
  viewerGroupId,
  WRITER,
} from "../../_testing/token-api-app.ts"
import { NOTE_SEARCHES_PER_USER } from "./search-rate-limit.ts"

const buildApp = tokenApiAppOn(TEST_PLANS, testUsage)

/**
 * The notes' delete, restore, search and widget routes of the token API, over the real buses, gate
 * and handlers (`_testing/token-api-app.ts`). The first four routes are in `token-api.test.ts`.
 */

type App = ReturnType<typeof buildApp>[`app`]

const RANGE = `from=2026-12-01&to=2026-12-07&timeZone=Asia%2FSaigon`
const WIDGETS = [`total`, `added`, `series`] as const

function deleteNote(app: App, token: string, query: string, group = groupId, key?: string) {
  return app.request(`${API}/groups/${group}/notes/${noteId}${query}`, {
    method: `DELETE`,
    headers: { ...headers(token), ...(key ? { "idempotency-key": key } : {}) },
  })
}

function restoreNote(app: App, token: string, group = groupId) {
  return app.request(`${API}/groups/${group}/notes/${noteId}/restore`, {
    method: `POST`,
    headers: headers(token),
  })
}

function search(app: App, token: string, q: string, group = groupId) {
  return app.request(
    `${API}/groups/${group}/notes/search?q=${encodeURIComponent(q)}`,
    { headers: headers(token) },
  )
}

function widget(app: App, token: string, name: string, query = RANGE, group = groupId) {
  return app.request(`${API}/groups/${group}/notes/widgets/${name}?${query}`, {
    headers: headers(token),
  })
}

/** The app with one note, `noteId`, at version 1 in the token's group. */
async function withNote(group = groupId) {
  const built = buildApp()
  await built.notes.create({ groupId: group, id: noteId, title: `Plan`, body: `` }, OWNER, null)
  return built
}

describe(`token API: note delete and restore`, () => {
  it(`deletes a note at its current version with a read-write token`, async () => {
    const { app, notes } = await withNote()
    const response = await deleteNote(app, WRITER, `?version=1`)

    expect(response.status).toBe(200)
    expect(((await response.json()) as { note: { id: string; version: number } }).note)
      .toMatchObject({ id: noteId, version: 2 })
    expect(notes.notes.has(noteId)).toBe(false)
    expect(notes.deleted.has(noteId)).toBe(true)
  })

  it(`refuses a delete at a stale version with VERSION_CONFLICT`, async () => {
    const { app, notes } = await withNote()
    const response = await deleteNote(app, WRITER, `?version=2`)

    expect(response.status).toBe(409)
    expect(await errorCode(response)).toBe(`VERSION_CONFLICT`)
    expect(notes.notes.has(noteId)).toBe(true)
  })

  it(`refuses a delete whose version is missing or not a whole number from 1`, async () => {
    const { app, notes } = await withNote()
    for (
      const query of [
        ``,
        `?version=`,
        `?version=abc`,
        `?version=0`,
        `?version=1.5`,
        `?version=-1`,
        `?version=1e0`,
        `?version=2147483648`,
      ]
    ) {
      const response = await deleteNote(app, WRITER, query)
      expect([query, response.status]).toEqual([query, 400])
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
    expect(notes.writes).toBe(1)
  })

  it(`answers a retried delete with the same Idempotency-Key once, deleting once`, async () => {
    const { app, notes } = await withNote()
    const key = uuidV7()
    const first = await deleteNote(app, WRITER, `?version=1`, groupId, key)
    const retry = await deleteNote(app, WRITER, `?version=1`, groupId, key)

    expect([first.status, retry.status]).toEqual([200, 200])
    expect(await retry.json()).toEqual(await first.json())
    expect(notes.writes).toBe(2)
  })

  it(`restores a deleted note with a read-write token`, async () => {
    const { app, notes } = await withNote()
    await notes.delete({ groupId, id: noteId, expectedVersion: 1 }, OWNER)
    const response = await restoreNote(app, WRITER)

    expect(response.status).toBe(200)
    expect(((await response.json()) as { note: { id: string } }).note.id).toBe(noteId)
    expect(notes.notes.has(noteId)).toBe(true)
  })

  it(`refuses a delete and a restore with a read-only token, and writes nothing`, async () => {
    const { app, notes } = await withNote()
    const deleted = await deleteNote(app, READER, `?version=1`)
    expect(deleted.status).toBe(403)
    expect(await errorCode(deleted)).toBe(`TOKEN_SCOPE`)

    await notes.delete({ groupId, id: noteId, expectedVersion: 1 }, OWNER)
    const restored = await restoreNote(app, READER)
    expect(restored.status).toBe(403)
    expect(await errorCode(restored)).toBe(`TOKEN_SCOPE`)
    expect(notes.writes).toBe(2)
  })

  it(`refuses a read-write token's delete when its owner is only a viewer`, async () => {
    const { app, notes } = await withNote(viewerGroupId)
    const response = await deleteNote(app, VIEWER_WRITER, `?version=1`, viewerGroupId)

    expect(response.status).toBe(403)
    expect(await errorCode(response)).toBe(`ROLE_INSUFFICIENT`)
    expect(notes.notes.has(noteId)).toBe(true)
  })
})

describe(`token API: note search and widgets`, () => {
  it(`searches only the token's group, though its owner has a match in another`, async () => {
    const { app, notes } = buildApp()
    await notes.create({ groupId, id: noteId, title: `Kayak trip`, body: `` }, OWNER, null)
    await notes.create(
      { groupId: otherGroupId, id: uuidV7(), title: `Kayak repair`, body: `` },
      OWNER,
      null,
    )
    const response = await search(app, READER, `kayak`)

    expect(response.status).toBe(200)
    const { notes: hits } = (await response.json()) as { notes: { id: string }[] }
    expect(hits.map((hit) => hit.id)).toEqual([noteId])
  })

  it(`refuses a search whose text is empty, missing or too long`, async () => {
    const { app } = buildApp()
    const tooLong = `a`.repeat(NOTE_SEARCH_MAX_LENGTH + 1)
    for (const q of [``, `   `, `a`, tooLong]) {
      const response = await search(app, READER, q)
      expect([q.length, response.status]).toEqual([q.length, 400])
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
    const missing = await app.request(`${API}/groups/${groupId}/notes/search`, {
      headers: headers(READER),
    })
    expect(missing.status).toBe(400)
  })

  it(`answers SEARCH_RATE_LIMITED once the owner's search budget is spent`, async () => {
    const { app } = buildApp(NOTE_SEARCHES_PER_USER + 10)
    for (let i = 0; i < NOTE_SEARCHES_PER_USER; i++) {
      expect((await search(app, READER, `kayak`)).status).toBe(200)
    }
    const limited = await search(app, READER, `kayak`)

    expect(limited.status).toBe(429)
    expect(await errorCode(limited)).toBe(`SEARCH_RATE_LIMITED`)
  })

  it(`reads each note widget of its group with a read-only token`, async () => {
    const { app } = await withNote()
    const answers = await Promise.all(WIDGETS.map((name) => widget(app, READER, name)))

    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200])
    const [total, added, series] = await Promise.all(answers.map((answer) => answer.json()))
    expect(total).toEqual({ current: 1, previous: null })
    expect(added).toEqual({ current: 1, previous: null })
    expect(series.current).toEqual([1, 1, 1, 1, 1, 1, 1])
    expect(series.days.length).toBe(7)
  })

  it(`refuses a widget range that is missing, reversed or too long, and an unknown zone`, async () => {
    const { app } = buildApp()
    for (
      const query of [
        ``,
        `from=2026-12-07&to=2026-12-01&timeZone=UTC`,
        `from=2024-01-01&to=2026-12-01&timeZone=UTC`,
        `from=2026-02-30&to=2026-03-01&timeZone=UTC`,
        `from=2026-12-01&to=2026-12-07&timeZone=Mars%2FOlympus`,
        `from=2026-12-01&to=2026-12-07&timeZone=${`A`.repeat(65)}`,
      ]
    ) {
      const response = await widget(app, READER, `total`, query)
      expect([query, response.status]).toEqual([query, 400])
      expect(await errorCode(response)).toBe(`INVALID_REQUEST`)
    }
    expect((await widget(app, READER, `unknown`)).status).toBe(404)
  })

  it(`refuses every new route in another group, even one its owner belongs to`, async () => {
    const { app, notes } = await withNote(otherGroupId)
    const answers = [
      await deleteNote(app, WRITER, `?version=1`, otherGroupId),
      await restoreNote(app, WRITER, otherGroupId),
      await search(app, WRITER, `plan`, otherGroupId),
      ...await Promise.all(
        WIDGETS.map((name) => widget(app, WRITER, name, RANGE, otherGroupId)),
      ),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(await errorCode(answer)).toBe(`TOKEN_SCOPE`)
    }
    expect(notes.writes).toBe(1)
  })
})
