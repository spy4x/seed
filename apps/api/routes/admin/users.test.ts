import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import {
  type AdminUserDetail,
  type AdminUserFilter,
  type AdminUserRow,
  AuthAuditEventType,
  DEFAULT_PREFERENCES,
  PictureState,
  type User,
  UserRole,
} from "@domain/identity"
import { UserProfileUpdatedEvent, UserSignedOutEvent } from "@api/cqrs/events.ts"
import {
  type AdminActInput,
  AdminActionKind,
  AdminActOutcome,
  type AdminService,
} from "@api/services/admin.ts"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  crossSiteHeaders,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminRoute } from "./+routes.ts"
import {
  ADMIN_EXPORT_CROSS_SITE,
  ADMIN_NO_PASSWORD,
  ADMIN_NO_PICTURE,
  ADMIN_NOT_ADMINISTRATOR,
  ADMIN_ROLE_TOO_HIGH,
  ADMIN_SAME_ROLE,
  ADMIN_SESSION_NOT_FOUND,
  ADMIN_TOO_MANY_RESETS,
  createAdminUsersRoutes,
} from "./users.ts"
import { apiError } from "../../_testing/api-error.ts"

/**
 * The people actions behind the real operator gate: one session, a role, a reset link and
 * the CSV export. The service is a fake; what it decides is tested against Postgres in
 * `tests/integration/admin-users.integration.test.ts`.
 */

const person: AdminUserRow = {
  id: 42,
  firstName: "Ada",
  lastName: "Lovelace",
  email: "ada@example.com",
  role: UserRole.VIEWER,
  blockedAt: null,
  createdAt: "2026-10-01T10:00:00.000Z",
  lastSeenAt: null,
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

const administrator = () => buildAuthData({ user: { id: 7, role: UserRole.ADMIN } })

function buildApp(
  auth: APIContext["Variables"]["auth"] = administrator(),
  {
    outcome = AdminActOutcome.Done,
    retryAfterMs = undefined as number | undefined,
    rows = [[person]] as AdminUserRow[][],
    listRows = [person] as AdminUserRow[],
    actUser = person as AdminUserRow,
    exportError = undefined as Error | undefined,
    pictures = new Map<string, { contentType: string; bytes: Uint8Array }>(),
    profile = undefined as User | undefined,
    detail = null as AdminUserDetail | null,
    publicDemo = false,
  } = {},
) {
  const calls: unknown[][] = []
  const emitted: (UserSignedOutEvent | UserProfileUpdatedEvent)[] = []
  const admin: AdminService = {
    list: () => Promise.resolve({ users: listRows, total: listRows.length, page: 1, pageSize: 25 }),
    detail: () => Promise.resolve(detail),
    act: (_c, actor, id, action, input?: AdminActInput) => (
      calls.push(["act", actor.user.id, id, action, input]),
        Promise.resolve({
          outcome,
          retryAfterMs,
          user: outcome === AdminActOutcome.Done ? actUser : undefined,
          profile,
        })
    ),
    export: (_c, actor, filter: AdminUserFilter) => {
      calls.push(["export", actor.user.id, filter])
      return Promise.resolve((async function* () {
        // The database refuses the first read, after the audit row is written.
        if (exportError) throw exportError
        for (const batch of rows) yield batch
      })())
    },
  }
  const route = createAdminRoute({
    auth: testSessionGuards(),
    mutationGuards: testMutationGuards,
    modules: [
      createAdminUsersRoutes({
        limit: passThrough,
        admin,
        emit: (event) => emitted.push(event),
        now: () => new Date("2026-10-16T09:00:00.000Z"),
        dataExports: (userId) => (calls.push(["dataExports", userId]), Promise.resolve([])),
        picture: (id) => {
          calls.push(["picture", id])
          const stored = pictures.get(id)
          return Promise.resolve(
            stored ? { id, contentType: stored.contentType, objectKey: `pictures/${id}` } : null,
          )
        },
        readFile: (key) => {
          calls.push(["readFile", key])
          return Promise.resolve(pictures.get(key.replace(/^pictures\//, ""))?.bytes ?? null)
        },
      }),
    ],
    isPublicDemoAdmin: () => Promise.resolve(publicDemo),
  })
  return { app: mountRoute("/admin", route, auth), calls, emitted }
}

const PICTURE = "0190a000-0000-7000-8000-0000000000a1"
/** A WebP's first bytes, as the store would answer them. */
const PICTURE_BYTES = new Uint8Array([82, 73, 70, 70, 0, 0, 0, 0, 87, 69, 66, 80])

const resetTotp = { method: "POST", path: "/admin/users/42/totp/reset" }

/** Every people-action path, and the profile picture's. */
const ROUTES = [
  { method: "POST", path: "/admin/users/42/sessions/9/end" },
  { method: "POST", path: "/admin/users/42/role", body: { role: UserRole.OPERATOR } },
  { method: "POST", path: "/admin/users/42/password-reset" },
  { method: "GET", path: "/admin/users/export.csv?q=ada" },
  { method: "GET", path: "/admin/users/42/data-exports" },
  { method: "POST", path: "/admin/users/42/picture/remove" },
  { method: "GET", path: `/admin/users/pictures/${PICTURE}` },
  resetTotp,
]

function send(
  app: ReturnType<typeof buildApp>["app"],
  { method, path, body }: { method: string; path: string; body?: unknown },
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}${path}`, {
    method,
    headers: { ...headers, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

describe("the people actions of the operator area", () => {
  for (const route of ROUTES) {
    it(`answers 404 to a viewer on ${route.method} ${route.path} and does nothing`, async () => {
      const viewer = buildAuthData({ user: { id: 7, role: UserRole.VIEWER } })
      const { app, calls, emitted } = buildApp(viewer)
      const response = await send(app, route)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
      expect(emitted).toEqual([])
    })
  }

  for (const route of ROUTES) {
    it(`answers 401 without a session on ${route.method} ${route.path}`, async () => {
      const { app, calls, emitted } = buildApp(null)
      const response = await send(app, route, sameOriginWithoutCookieHeaders)

      expect(response.status).toBe(401)
      expect(calls).toEqual([])
      expect(emitted).toEqual([])
    })
  }

  for (const route of ROUTES.filter((route) => route.method === "POST")) {
    it(`refuses a cross-site ${route.path} with 403 and does nothing`, async () => {
      const { app, calls } = buildApp()
      const response = await send(app, route, crossSiteHeaders)

      expect(response.status).toBe(403)
      expect(calls).toEqual([])
    })
  }

  it("lists the person's data exports, and answers 404 for an id that is no number", async () => {
    const { app, calls } = buildApp()
    const listed = await send(app, { method: "GET", path: "/admin/users/42/data-exports" })
    expect(listed.status).toBe(200)
    expect(await listed.json()).toEqual({ exports: [] })
    const bad = await send(app, { method: "GET", path: "/admin/users/abc/data-exports" })
    expect(bad.status).toBe(404)
    expect(calls).toEqual([["dataExports", 42]])
  })

  it("ends one session of the person, then closes their sockets", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, ROUTES[0])

    expect(response.status).toBe(200)
    expect(calls).toEqual([["act", 7, 42, AdminActionKind.EndSession, { sessionId: 9 }]])
    expect(emitted.map((event) => event instanceof UserSignedOutEvent && event.data.userId))
      .toEqual([42])
  })

  it("answers 404 for a session id that is no number, and for one the person does not have", async () => {
    const { app, calls } = buildApp()
    const bad = await send(app, { method: "POST", path: "/admin/users/42/sessions/x/end" })
    expect(bad.status).toBe(404)
    expect(calls).toEqual([])

    const missing = buildApp(administrator(), { outcome: AdminActOutcome.SessionNotFound })
    const response = await send(missing.app, ROUTES[0])
    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(ADMIN_SESSION_NOT_FOUND)
    expect(missing.emitted).toEqual([])
  })

  it("passes a valid role to the service and closes no socket", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, ROUTES[1])

    expect(response.status).toBe(200)
    expect((await response.json()).user).toEqual(person)
    expect(calls).toEqual([["act", 7, 42, AdminActionKind.ChangeRole, { role: UserRole.OPERATOR }]])
    expect(emitted).toEqual([])
  })

  it("emits UserSignedOutEvent when demoting a person below operator", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, {
      method: "POST",
      path: "/admin/users/42/role",
      body: { role: UserRole.VIEWER },
    })

    expect(response.status).toBe(200)
    expect(calls).toEqual([["act", 7, 42, AdminActionKind.ChangeRole, { role: UserRole.VIEWER }]])
    expect(emitted.map((event) => event instanceof UserSignedOutEvent && event.data.userId))
      .toEqual([42])
  })

  it("refuses a role that is no role's number with 400, before the service", async () => {
    const { app, calls } = buildApp()
    for (const body of [{ role: 5 }, { role: "operator" }, { role: "2" }, {}, { role: 0 }]) {
      const response = await send(app, { method: "POST", path: "/admin/users/42/role", body })
      expect([body, response.status]).toEqual([body, 400])
    }
    expect(calls).toEqual([])
  })

  it("answers each refusal of a role change with its own status and message", async () => {
    const cases = [
      [AdminActOutcome.NotAdministrator, 403, ADMIN_NOT_ADMINISTRATOR],
      [AdminActOutcome.RoleTooHigh, 403, ADMIN_ROLE_TOO_HIGH],
      [AdminActOutcome.Unchanged, 409, ADMIN_SAME_ROLE],
    ] as const
    for (const [outcome, status, error] of cases) {
      const { app } = buildApp(administrator(), { outcome })
      const response = await send(app, ROUTES[1])
      expect([outcome, response.status, (await apiError(response)).message]).toEqual([
        outcome,
        status,
        error,
      ])
    }
  })

  it("removes the person's profile picture, then tells their open tabs and closes no socket", async () => {
    const profile = { id: 42, pictureId: null } as User
    const { app, calls, emitted } = buildApp(administrator(), { profile })
    const response = await send(app, ROUTES[5])

    expect(response.status).toBe(200)
    expect(calls).toEqual([["act", 7, 42, AdminActionKind.RemovePicture, undefined]])
    expect(emitted.map((event) => [event.constructor, event.data])).toEqual([
      [UserProfileUpdatedEvent, { user: profile, request: expect.anything() }],
    ])
  })

  it("answers 409 to a picture removal for someone with no picture", async () => {
    const { app } = buildApp(administrator(), { outcome: AdminActOutcome.Unchanged })
    const response = await send(app, ROUTES[5])

    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({ code: `conflict`, message: ADMIN_NO_PICTURE })
  })

  it("answers a picture's bytes as its type, never as a page, and 404 for one that is not there", async () => {
    const pictures = new Map([[PICTURE, { contentType: "image/webp", bytes: PICTURE_BYTES }]])
    const { app } = buildApp(administrator(), { pictures })
    const response = await send(app, ROUTES[6])

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PICTURE_BYTES)
    expect(response.headers.get("content-type")).toBe("image/webp")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(response.headers.get("content-security-policy")).toBe("sandbox; default-src 'none'")
    for (const id of ["0190a000-0000-7000-8000-0000000000a2", "abc"]) {
      const missing = await send(app, { method: "GET", path: `/admin/users/pictures/${id}` })
      expect([id, missing.status]).toEqual([id, 404])
    }
  })

  it("explains a missing authenticator without closing sockets", async () => {
    const { app, emitted } = buildApp(administrator(), { outcome: AdminActOutcome.Unchanged })
    const response = await send(app, resetTotp)
    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({
      code: `conflict`,
      message: "This user has no confirmed authenticator",
    })
    expect(emitted).toEqual([])
  })

  it("sends a reset link through the service and closes no socket", async () => {
    const { app, calls, emitted } = buildApp()
    const response = await send(app, ROUTES[2])

    expect(response.status).toBe(200)
    expect(calls).toEqual([["act", 7, 42, AdminActionKind.SendPasswordReset, undefined]])
    expect(emitted).toEqual([])
  })

  it("answers 409 to a reset for someone with no password address", async () => {
    const { app } = buildApp(administrator(), { outcome: AdminActOutcome.NoPassword })
    const response = await send(app, ROUTES[2])

    expect(response.status).toBe(409)
    expect((await apiError(response)).message).toBe(ADMIN_NO_PASSWORD)
  })

  it("answers 429 with Retry-After when the address has had its reset links for now", async () => {
    const { app } = buildApp(administrator(), {
      outcome: AdminActOutcome.TooManyResets,
      retryAfterMs: 61_500,
    })
    const response = await send(app, ROUTES[2])

    expect(response.status).toBe(429)
    expect(response.headers.get("retry-after")).toBe("62")
    expect((await apiError(response)).message).toBe(ADMIN_TOO_MANY_RESETS)
  })

  it("answers 500, not a file of headers only, when the export's first read fails", async () => {
    const { app } = buildApp(administrator(), { exportError: new Error("database gone") })
    const response = await send(app, ROUTES[3])

    expect(response.status).toBe(500)
    expect(response.headers.get("content-disposition")).toBeNull()
  })

  it("exports the filtered rows of every batch as a CSV download, every page and no secret", async () => {
    const grace = { ...person, id: 43, firstName: "Grace", lastName: "Hopper", email: null }
    const { app, calls } = buildApp(administrator(), { rows: [[person], [grace]] })
    const response = await send(app, {
      method: "GET",
      path: "/admin/users/export.csv?q=ada&role=1&blocked=active&page=3",
    })

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8")
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="users-2026-10-16.csv"`,
    )
    expect(calls).toEqual([["export", 7, {
      query: "ada",
      role: UserRole.VIEWER,
      blocked: "active",
      sort: [{ key: "createdAt", direction: "desc" }],
      page: 3,
    }]])
    const bytes = new Uint8Array(await response.arrayBuffer())
    // The UTF-8 byte-order mark first, which tells Excel the file is UTF-8.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
    expect(new TextDecoder().decode(bytes)).toBe(
      "ID,First name,Last name,Address,Role,Status,Created,Last seen,Blocked at\r\n" +
        "42,Ada,Lovelace,ada@example.com,viewer,active,2026-10-01T10:00:00.000Z,,\r\n" +
        "43,Grace,Hopper,,viewer,active,2026-10-01T10:00:00.000Z,,\r\n",
    )
  })

  it("refuses an export another site starts, or one with no Sec-Fetch-Site, before it is audited", async () => {
    const { "sec-fetch-site": _, ...noFetchSite } = sameOriginHeaders
    for (const headers of [crossSiteHeaders, noFetchSite]) {
      const { app, calls } = buildApp()
      const response = await send(app, ROUTES[3], headers)

      expect(response.status).toBe(403)
      expect((await apiError(response)).message).toBe(ADMIN_EXPORT_CROSS_SITE)
      // The service writes the audit row, so no call means no row.
      expect(calls).toEqual([])
    }
  })

  it("keeps the export out of every cache", async () => {
    const { app } = buildApp()
    const response = await send(app, ROUTES[3])

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    await response.body?.cancel()
  })

  it("writes a cell that would open as a formula as text, with a quote before it", async () => {
    const attacker = {
      ...person,
      firstName: '=HYPERLINK("http://x.test")',
      lastName: "+1",
      email: "@evil",
    }
    const { app } = buildApp(administrator(), { rows: [[attacker, { ...person, lastName: "-2" }]] })
    const lines = (await (await send(app, ROUTES[3])).text()).split("\r\n")

    expect(lines[1]).toBe(
      `42,"'=HYPERLINK(""http://x.test"")",'+1,'@evil,viewer,active,2026-10-01T10:00:00.000Z,,`,
    )
    expect(lines[2]).toBe(`42,Ada,'-2,ada@example.com,viewer,active,2026-10-01T10:00:00.000Z,,`)
  })
})

describe("one person's page on the public demo", () => {
  // The private admin's own audit trail holds their newsletter removals and resends, and only they
  // can take those actions (the demo guard refuses the public account), so each address is real.
  const audit = (id: number, eventType: AuthAuditEventType, identifier: string) => ({
    id,
    eventType,
    identifier,
    ip: null,
    createdAt: "2026-10-15T10:00:00.000Z",
  })
  const detail: AdminUserDetail = {
    user: person,
    methods: [],
    sessions: [],
    groups: [],
    audits: [
      audit(3, AuthAuditEventType.NEWSLETTER_SUBSCRIBER_REMOVED, "news:j***@e***.com"),
      audit(2, AuthAuditEventType.NEWSLETTER_CONFIRMATION_RESENT, "news:m***@e***.org"),
      audit(1, AuthAuditEventType.NEWSLETTER_SUBSCRIBERS_EXPORTED, "news:12"),
    ],
    trialUsedAt: null,
    twoFactorOn: false,
    preferences: {
      value: DEFAULT_PREFERENCES,
      version: 0,
      updatedAt: null,
      firstTimeZone: null,
      firstLocale: null,
    },
  }

  async function identifiersOn(publicDemo: boolean) {
    const { app } = buildApp(administrator(), { detail, publicDemo })
    const body: AdminUserDetail = await (await send(app, { method: "GET", path: "/admin/users/7" }))
      .json()
    return body.audits.map((row) => row.identifier)
  }

  it("hides the subscriber's address of a removal and a resend from the public admin", async () => {
    expect(await identifiersOn(true)).toEqual(["news:***", "news:***", "news:12"])
  })

  it("shows the private admin the masked address as it is stored", async () => {
    expect(await identifiersOn(false)).toEqual([
      "news:j***@e***.com",
      "news:m***@e***.org",
      "news:12",
    ])
  })
})

describe("profile pictures on the public demo", () => {
  const picturedUsers: AdminUserRow[] = [
    { ...person, id: 42, pictureId: PICTURE, pictureState: PictureState.Ready },
    {
      ...person,
      id: 43,
      pictureId: "0190a000-0000-7000-8000-0000000000a2",
      pictureState: PictureState.Preparing,
    },
    {
      ...person,
      id: 44,
      pictureId: "0190a000-0000-7000-8000-0000000000a3",
      pictureState: PictureState.Refused,
    },
    { ...person, id: 45, pictureId: null, pictureState: null },
    { ...person, id: 46 },
  ]
  const picturedDetail: AdminUserDetail = {
    user: picturedUsers[0],
    methods: [],
    sessions: [],
    groups: [],
    audits: [],
    trialUsedAt: null,
    twoFactorOn: false,
    preferences: {
      value: DEFAULT_PREFERENCES,
      version: 0,
      updatedAt: null,
      firstTimeZone: null,
      firstLocale: null,
    },
  }
  const pictures = new Map([[PICTURE, { contentType: "image/webp", bytes: PICTURE_BYTES }]])

  it("refuses reading or removing a picture for the public demo admin without touching the store", async () => {
    const { app, calls } = buildApp(administrator(), { pictures, publicDemo: true })
    const read = await send(app, { method: "GET", path: `/admin/users/pictures/${PICTURE}` })
    expect(read.status).toBe(403)
    expect(await apiError(read)).toMatchObject({ reason: "DEMO_REFUSED" })

    const removed = await send(app, { method: "POST", path: "/admin/users/42/picture/remove" })
    expect(removed.status).toBe(403)
    expect(await apiError(removed)).toMatchObject({ reason: "DEMO_REFUSED" })
    expect(calls).toEqual([])
  })

  it("serves and removes pictures normally for a private operator", async () => {
    const { app, calls } = buildApp(administrator(), { pictures, publicDemo: false })
    const read = await send(app, { method: "GET", path: `/admin/users/pictures/${PICTURE}` })
    expect(read.status).toBe(200)
    expect(new Uint8Array(await read.arrayBuffer())).toEqual(PICTURE_BYTES)

    const removed = await send(app, { method: "POST", path: "/admin/users/42/picture/remove" })
    expect(removed.status).toBe(200)
    expect(calls).toEqual([
      ["picture", PICTURE],
      ["readFile", `pictures/${PICTURE}`],
      ["act", 7, 42, AdminActionKind.RemovePicture, undefined],
    ])
  })

  it("hides pictureId and pictureState from the public demo admin on list, detail and actions", async () => {
    const { app } = buildApp(administrator(), {
      listRows: picturedUsers,
      detail: picturedDetail,
      actUser: picturedUsers[0],
      publicDemo: true,
    })
    const listBody = await (await send(app, { method: "GET", path: "/admin/users" })).json()
    expect(listBody.users.map((row: AdminUserRow) => [row.id, row.pictureId, row.pictureState]))
      .toEqual([
        [42, null, null],
        [43, null, null],
        [44, null, null],
        [45, null, null],
        [46, null, null],
      ])

    const detailBody: AdminUserDetail = await (await send(app, {
      method: "GET",
      path: "/admin/users/42",
    })).json()
    expect(detailBody.user.pictureId).toBeNull()
    expect(detailBody.user.pictureState).toBeNull()

    const blocked = await (await send(app, { method: "POST", path: "/admin/users/42/block" }))
      .json()
    expect(blocked.user.pictureId).toBeNull()
    expect(blocked.user.pictureState).toBeNull()

    const unblocked = await (await send(app, { method: "POST", path: "/admin/users/42/unblock" }))
      .json()
    expect(unblocked.user.pictureId).toBeNull()
    expect(unblocked.user.pictureState).toBeNull()
  })

  it("keeps pictureId and pictureState for a private operator on list, detail and actions", async () => {
    const { app } = buildApp(administrator(), {
      listRows: picturedUsers,
      detail: picturedDetail,
      actUser: picturedUsers[0],
      publicDemo: false,
    })
    const listBody = await (await send(app, { method: "GET", path: "/admin/users" })).json()
    expect(listBody.users.map((row: AdminUserRow) => [row.id, row.pictureId, row.pictureState]))
      .toEqual([
        [42, PICTURE, PictureState.Ready],
        [43, "0190a000-0000-7000-8000-0000000000a2", PictureState.Preparing],
        [44, "0190a000-0000-7000-8000-0000000000a3", PictureState.Refused],
        [45, null, null],
        [46, undefined, undefined],
      ])

    const detailBody: AdminUserDetail = await (await send(app, {
      method: "GET",
      path: "/admin/users/42",
    })).json()
    expect(detailBody.user.pictureId).toBe(PICTURE)
    expect(detailBody.user.pictureState).toBe(PictureState.Ready)

    const blocked = await (await send(app, { method: "POST", path: "/admin/users/42/block" }))
      .json()
    expect(blocked.user.pictureId).toBe(PICTURE)
    expect(blocked.user.pictureState).toBe(PictureState.Ready)
  })

  it("returns the conflict refusal without a user when an action is refused in the public demo", async () => {
    const { app } = buildApp(administrator(), {
      outcome: AdminActOutcome.Unchanged,
      publicDemo: true,
    })
    const response = await send(app, { method: "POST", path: "/admin/users/42/block" })
    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({ code: "conflict" })
  })
})
