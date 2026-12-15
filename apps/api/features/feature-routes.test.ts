import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { GuestReminderKind } from "@domain/identity"
import { NoteCreateCommand, NoteListQuery } from "@domain/notes"
import { TagListQuery } from "@domain/tags"
import { createNoteListCursor } from "@server/notes/note-list-cursor.ts"
import { NOTES_OFF, NOTES_ON, type NotesSetup } from "@server/notes/setup.ts"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { API_URL, sameOriginHeaders, WEB_APP_URL } from "../_testing/mutation-requests.ts"
import {
  FEATURE_ROUTES,
  type FeatureRoute,
  type FeatureRouteContext,
  mountFeatureRoutes,
} from "./feature-routes.ts"

const USER = 7
const GROUP = `0190f3a0-0000-7000-8000-000000000001`
const NOTE = `0190f3a0-0000-7000-8000-000000000002`
const TEST_SECRET = `test-cookie-secret-for-feature-routes-0123456789`

/** A test app with `/api` and a signed-in user, wired through {@link mountFeatureRoutes}. */
function buildApp(
  options: {
    notes?: NotesSetup
    features?: readonly FeatureRoute[]
    onQuery?: (query: unknown) => unknown
    onCommand?: (command: unknown) => unknown
  } = {},
) {
  const dispatched: unknown[] = []
  const reminders: Array<{ userId: number; kind: GuestReminderKind }> = []
  const context: FeatureRouteContext = {
    commandBus: {
      execute: (command: unknown) => {
        dispatched.push(command)
        return Promise.resolve((options.onCommand ? options.onCommand(command) : {}) as never)
      },
    },
    queryBus: {
      execute: (query: unknown) => {
        dispatched.push(query)
        return Promise.resolve((options.onQuery ? options.onQuery(query) : {}) as never)
      },
    },
    cursorSecret: TEST_SECRET,
    expectedOrigin: WEB_APP_URL,
    notes: options.notes ?? NOTES_ON,
    remindGuest: (userId, kind) => {
      reminders.push({ userId, kind })
      return Promise.resolve()
    },
  }
  const app = new Hono<APIContext>().basePath(`/api`)
  app.use(`*`, async (c, next) => {
    c.set(`requestId`, `req-feature-routes-1`)
    c.set(`auth`, buildAuthData({ user: { id: USER }, session: { userId: USER } }))
    await next()
  })
  mountFeatureRoutes(app, context, options.features)
  return { app, dispatched, reminders }
}

describe(`feature routes registry`, () => {
  it(`mounts tags and notes routes when notes are on`, async () => {
    const { app, dispatched, reminders } = buildApp({
      notes: NOTES_ON,
      onQuery: (query) => {
        if (query instanceof TagListQuery) return { tags: [] }
        if (query instanceof NoteListQuery) return { notes: [], nextPageKey: null }
        return {}
      },
      onCommand: () => ({
        created: true,
        note: { id: NOTE, groupId: GROUP, title: `Hello`, body: ``, version: 1 },
      }),
    })

    const tags = await app.request(`${API_URL}/groups/${GROUP}/tags`)
    expect(tags.status).toBe(200)
    expect(await tags.json()).toEqual({ tags: [] })

    const notes = await app.request(`${API_URL}/groups/${GROUP}/notes`)
    expect(notes.status).toBe(200)
    expect(await notes.json()).toEqual({ notes: [], nextCursor: null })

    const created = await app.request(`${API_URL}/groups/${GROUP}/notes`, {
      method: `POST`,
      headers: sameOriginHeaders,
      body: JSON.stringify({ id: NOTE, title: `Hello`, body: `` }),
    })
    expect(created.status).toBe(201)
    expect(dispatched.some((m) => m instanceof NoteCreateCommand)).toBe(true)
    expect(reminders).toEqual([{ userId: USER, kind: GuestReminderKind.FirstNote }])
  })

  it(`decodes note cursors signed with cursorSecret`, async () => {
    const pageKey = { updatedAt: new Date(`2026-12-14T00:00:00.000Z`), id: NOTE }
    const token = await (await createNoteListCursor(TEST_SECRET)).encode(USER, GROUP, pageKey)
    const { app, dispatched } = buildApp({
      notes: NOTES_ON,
      onQuery: () => ({ notes: [], nextPageKey: null }),
    })

    const res = await app.request(
      `${API_URL}/groups/${GROUP}/notes?cursor=${encodeURIComponent(token)}`,
    )
    expect(res.status).toBe(200)
    const query = dispatched[0] as NoteListQuery
    expect(query).toBeInstanceOf(NoteListQuery)
    expect(query.data.page.after).toEqual(pageKey)
  })

  it(`keeps tags mounted and answers 404 for notes when notes are off`, async () => {
    const { app, dispatched } = buildApp({
      notes: NOTES_OFF,
      onQuery: () => ({ tags: [] }),
    })

    const tags = await app.request(`${API_URL}/groups/${GROUP}/tags`)
    expect(tags.status).toBe(200)
    expect(dispatched).toHaveLength(1)
    expect(dispatched[0]).toBeInstanceOf(TagListQuery)

    const notes = await app.request(`${API_URL}/groups/${GROUP}/notes`)
    expect(notes.status).toBe(404)
    expect(dispatched).toHaveLength(1)
  })

  it(`mounts an enabled custom aggregate route and skips a disabled one without building it`, async () => {
    let builtDisabled = false
    const custom: FeatureRoute[] = [
      {
        path: `/groups/:groupId/projects`,
        routes: () => new Hono<APIContext>().get(`/`, (c) => c.json({ ok: true })),
      },
      {
        path: `/groups/:groupId/hidden`,
        enabled: () => false,
        routes: () => {
          builtDisabled = true
          return new Hono<APIContext>().get(`/`, (c) => c.json({ ok: true }))
        },
      },
    ]

    const { app } = buildApp({ features: custom })
    expect(builtDisabled).toBe(false)
    const ok = await app.request(`${API_URL}/groups/${GROUP}/projects`)
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({ ok: true })
    expect((await app.request(`${API_URL}/groups/${GROUP}/hidden`)).status).toBe(404)
  })

  it(`refuses a route path that does not start with a slash`, () => {
    const bad: FeatureRoute[] = [{
      path: `groups/:groupId/projects`,
      routes: () => new Hono<APIContext>(),
    }]
    expect(() => buildApp({ features: bad })).toThrow(/must start with "\/"/)
  })

  it(`refuses duplicate route paths even when one is disabled`, () => {
    const duplicate: FeatureRoute[] = [
      {
        path: `/groups/:groupId/projects`,
        enabled: () => false,
        routes: () => new Hono<APIContext>(),
      },
      {
        path: `/groups/:groupId/projects`,
        routes: () => new Hono<APIContext>(),
      },
    ]
    expect(() => buildApp({ features: duplicate })).toThrow(/registered twice/)
  })

  it(`registers every built-in aggregate route under a unique path`, () => {
    const paths = FEATURE_ROUTES.map((feature) => feature.path)
    expect(paths).toContain(`/groups/:groupId/tags`)
    expect(paths).toContain(`/groups/:groupId/notes`)
    expect(new Set(paths).size).toBe(paths.length)
  })
})
