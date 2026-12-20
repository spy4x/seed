import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { canRead, type WidgetDefinition } from "@domain/groups"
import { NoteError } from "@domain/notes"
import { UserRole } from "@domain/identity"
import { DEFAULT_GRACE_DAYS } from "@domain/billing"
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
import {
  ADMIN_GROUP_NOT_FOUND,
  type AdminWidgetReader,
  type AdminWidgets,
  createAdminGroups,
  createAdminGroupsRoutes,
  noteAdminReaders,
} from "./groups.ts"
import type { AppDbBase } from "@api/services/db-base.ts"
import { apiError } from "../../_testing/api-error.ts"

const GROUP_ID = `0199c3a0-0000-7000-8000-000000000001`

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const operator = () => buildAuthData({ user: { id: 7, role: UserRole.OPERATOR } })

describe(`admin group widgets: what the operator may read`, () => {
  const widget = (
    id: string,
    operatorView: WidgetDefinition["operatorView"],
  ): WidgetDefinition => ({
    id,
    titleKey: `Test.title`,
    size: `stat`,
    canView: canRead,
    operation: `test.widget`,
    operatorView,
  })

  const recorded = (reads: string[]): AdminWidgetReader => async () => reads.push(`read`)

  /** The real service over the given database, with the given readers by widget id. */
  function buildWidgetApp(
    definitions: WidgetDefinition[],
    readers: AdminWidgets["readers"],
    db = {} as AppDbBase,
  ) {
    const groups = createAdminGroups(
      db,
      25,
      { graceDays: DEFAULT_GRACE_DAYS },
      () => Promise.resolve({ maxFiles: null, maxBytes: null }),
      () => Promise.resolve(null),
      { definitions, readers },
    )
    const route = createAdminRoute({
      auth: testSessionGuards(),
      mutationGuards: testMutationGuards,
      modules: [
        createAdminGroupsRoutes({ limit: passThrough, thumbnailLimit: passThrough, groups }),
      ],
    })
    return mountRoute(`/admin`, route, operator())
  }

  const ask = (app: ReturnType<typeof buildWidgetApp>, id: string) =>
    app.request(
      `${API_URL}/admin/groups/${GROUP_ID}/widgets/${id}?from=2026-10-01&to=2026-10-21&timeZone=UTC`,
      { headers: { ...sameOriginHeaders } },
    )

  it(`answers a counts widget from a reader of another aggregate, with no notes in the database`, async () => {
    const fake = { fakeAggregate: { count: () => Promise.resolve({ current: 4 }) } }
    const app = buildWidgetApp(
      [widget(`test.counts`, `counts`)],
      { [`test.counts`]: (db) => (db as unknown as typeof fake).fakeAggregate.count() },
      fake as unknown as AppDbBase,
    )
    const response = await ask(app, `test.counts`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ current: 4 })
  })

  it(`answers 404 when the reader finds no group`, async () => {
    const app = buildWidgetApp([widget(`test.counts`, `counts`)], {
      [`test.counts`]: () => Promise.resolve(null),
    })
    const response = await ask(app, `test.counts`)
    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_GROUP_NOT_FOUND)
  })

  it(`answers 404 for a members-only widget without calling its reader`, async () => {
    const reads: string[] = []
    const app = buildWidgetApp([widget(`test.never`, `never`)], { [`test.never`]: recorded(reads) })
    const response = await ask(app, `test.never`)
    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_GROUP_NOT_FOUND)
    expect(reads).toEqual([])
  })

  it(`answers 404 for a reader whose widget has no definition, reading nothing`, async () => {
    const reads: string[] = []
    const app = buildWidgetApp([], { [`test.orphan`]: recorded(reads) })
    expect((await ask(app, `test.orphan`)).status).toBe(404)
    expect(reads).toEqual([])
  })

  it(`answers 404 for an id of Object.prototype, which is no reader of its own`, async () => {
    const app = buildWidgetApp([widget(`toString`, `counts`)], {})
    const response = await ask(app, `toString`)
    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_GROUP_NOT_FOUND)
  })

  it(`answers 400 when the reader refuses the time zone`, async () => {
    const app = buildWidgetApp([widget(`test.counts`, `counts`)], {
      [`test.counts`]: () => {
        throw new NoteError(`INVALID_REQUEST`, `The time zone is unknown`)
      },
    })
    const response = await ask(app, `test.counts`)
    expect(response.status).toBe(400)
    expect((await apiError(response)).message).toBe(`The time zone is unknown`)
  })

  const range = { from: `2026-10-01`, to: `2026-10-21` }
  const request = { groupId: GROUP_ID, range, timeZone: `UTC` }

  /** A notes overview whose `startDay` answers `day`, and the note reader's calls. */
  function build(day: string | null) {
    const calls: unknown[][] = []
    const noteOverview = { startDay: () => Promise.resolve(day) }
    const db = { noteOverview } as unknown as AppDbBase
    const readers = noteAdminReaders({
      [`test.notes`]: (...args) => (calls.push(args), Promise.resolve({ current: 7 })),
    })
    return { read: readers[`test.notes`], db, noteOverview, calls }
  }

  it(`reads no note widget when the group has no start day: answers null`, async () => {
    const { read, db, calls } = build(null)
    expect(await read(db, request)).toBeNull()
    expect(calls).toEqual([])
  })

  it(`reads a note widget through the notes overview when the group exists`, async () => {
    const { read, db, noteOverview, calls } = build(`2026-01-01`)
    expect(await read(db, request)).toEqual({ current: 7 })
    expect(calls).toEqual([[noteOverview, request]])
  })
})
