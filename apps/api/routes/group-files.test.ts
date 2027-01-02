import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import type { MiddlewareHandler } from "hono"
import type postgres from "postgres"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  GROUP_EXPORT_FORMAT,
  GROUP_EXPORT_VERSION,
  GROUP_IMPORT_MAX_BYTES,
  GROUP_IMPORT_PART_BYTES,
  GroupError,
  type GroupFilePorter,
  type GroupImportResult,
  GroupRole,
  type GroupUploadPorter,
} from "@domain/groups"
import { notePortable } from "@server/notes/note-portable.ts"
import { tagPortable } from "@server/tags/tag-portable.ts"
import { PostgresGroupPorter } from "@server/groups/postgres-group-porter.ts"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import {
  createGroupExportHandler,
  createGroupImportCheckHandler,
  createGroupImportHandler,
  createGroupImportLimitsHandler,
  createGroupImportUploadCheckHandler,
  createGroupImportUploadDeleteHandler,
  createGroupImportUploadImportHandler,
  createGroupImportUploadPartHandler,
  createGroupImportUploadStartHandler,
  type GroupUploadHandlerDependencies,
} from "../features/groups/files.ts"
import {
  createGroupFileRateLimits,
  GROUP_EXPORTS_PER_USER,
  GROUP_IMPORTS_PER_USER,
  type GroupFileRateLimits,
} from "../features/groups/file-rate-limits.ts"
import { createGroupFilesRoute } from "./group-files.ts"
import { apiError } from "../_testing/api-error.ts"
import { slowBody } from "../_testing/slow-bodies.ts"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { CommandBus } from "@spy4x/platform/cqrs"
import { UserMFAStatus } from "@domain/identity"
import { refuseViewOnly } from "../cqrs/session-gate.ts"
import { OpenUploads } from "../middlewares/open-uploads.ts"

const GROUP_ID = uuidV7()
const OWNER = 7
const at = "2026-10-01T09:00:00.000Z"
const sameOrigin = {
  "content-type": "application/json",
  cookie: "sessionIdToken=1:token",
  origin: "http://local",
  "sec-fetch-site": "same-origin",
}

const pass: MiddlewareHandler<APIContext> = (_c, next) => next()
const noLimits: GroupFileRateLimits = { exportByUser: pass, checkByUser: pass, importByUser: pass }

/** A database that fails any use: a route that reaches it would have written something. */
const noDatabase = new Proxy(() => {}, {
  get: () => {
    throw new Error("The database was reached")
  },
  apply: () => {
    throw new Error("The database was reached")
  },
}) as unknown as postgres.Sql

function exportFile(notes: unknown[]) {
  return {
    format: GROUP_EXPORT_FORMAT,
    version: GROUP_EXPORT_VERSION,
    exportedAt: at,
    group: { name: "Family", description: "", color: null, emoji: null },
    aggregates: { tags: [], notes },
  }
}

function note(title: string) {
  return { id: uuidV7(), title, body: "", tagIds: [], createdAt: at, updatedAt: at }
}

interface Setup {
  roles?: Record<number, GroupRole>
  porter?: Partial<GroupFilePorter>
  uploads?: Partial<GroupUploadPorter>
  largeImports?: boolean
  limits?: GroupFileRateLimits
  openUploads?: OpenUploads
  guest?: boolean
  /** A session whose second factor is still to come. */
  halfSignedIn?: boolean
  /** `null` is a request with no session. */
  userId?: number | null
  /** Marks the session as an operator's read-only view. */
  viewAs?: { operatorId: number }
  /** The Free-group cap; it lets everyone through unless a test passes its own. */
  freeGroupCap?: GroupUploadHandlerDependencies["freeGroupCap"]
}

const unused = () => Promise.reject(new Error(`Not used`))
const noUploads: GroupUploadPorter = {
  start: unused,
  putPart: unused,
  check: unused,
  finished: unused,
  importUpload: unused,
  remove: unused,
}

function app(setup: Setup = {}) {
  const real = new PostgresGroupPorter(noDatabase, [tagPortable, notePortable])
  const dependencies: GroupUploadHandlerDependencies = {
    roleOf: (groupId, userId) =>
      Promise.resolve(groupId === GROUP_ID ? setup.roles?.[userId] ?? null : null),
    porter: {
      exportGroup: (...args) => real.exportGroup(...args),
      check: (...args) => real.check(...args),
      importGroup: (...args) => real.importGroup(...args),
      ...setup.porter,
    },
    newGroupAllowances: () => ({ maxNotes: null }),
    freeGroupCap: setup.freeGroupCap ?? (() => Promise.resolve()),
    uploads: { ...noUploads, ...setup.uploads },
    largeImports: () => setup.largeImports ?? true,
  }
  const hono = new Hono<APIContext>()
  hono.use("*", async (c, next) => {
    c.set("requestId", "req-files-1")
    if (setup.userId !== null) {
      c.set(
        "auth",
        {
          ...buildAuthData({
            user: {
              id: setup.userId ?? OWNER,
              ...(setup.halfSignedIn ? { mfa: UserMFAStatus.CONFIGURED } : {}),
            },
            session: setup.halfSignedIn ? { secondFactor: SecondFactorStatus.Pending } : {},
          }),
          ...(setup.viewAs ? { viewAs: setup.viewAs } : {}),
        },
      )
    }
    await next()
  })
  hono.route(
    "/groups",
    createGroupFilesRoute({
      exportGroup: (command) => {
        const bus = new CommandBus()
        bus.use(refuseViewOnly)
        bus.register(command.constructor as never, createGroupExportHandler(dependencies))
        return bus.execute(command)
      },
      check: createGroupImportCheckHandler(dependencies),
      importGroup: createGroupImportHandler(dependencies),
      limits: createGroupImportLimitsHandler(dependencies),
      startUpload: createGroupImportUploadStartHandler(dependencies),
      putPart: createGroupImportUploadPartHandler(dependencies),
      checkUpload: createGroupImportUploadCheckHandler(dependencies),
      importUpload: createGroupImportUploadImportHandler(dependencies),
      deleteUpload: createGroupImportUploadDeleteHandler(dependencies),
      rateLimits: setup.limits ?? noLimits,
      uploads: setup.openUploads ?? new OpenUploads(),
      isGuest: () => Promise.resolve(setup.guest ?? false),
    }),
  )
  return hono
}

function post(path: string, body: string, headers: Record<string, string> = sameOrigin) {
  return new Request(`http://local/groups${path}`, { method: "POST", headers, body })
}

function exportRequest(site = "same-origin", query = "") {
  return new Request(`http://local/groups/${GROUP_ID}/export${query}`, {
    headers: { "sec-fetch-site": site },
  })
}

/** A rate-limit store in memory, fresh for each test. */
function memoryStore(): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

describe("group export route", () => {
  const streaming: Partial<GroupFilePorter> = {
    exportGroup: () =>
      Promise.resolve({
        fileName: "family-2026-10-21.json",
        contentType: "application/json; charset=utf-8",
        chunks: (async function* () {
          yield `{"a":`
          yield `1}`
        })(),
      }),
  }

  it("streams the owner's file as an attachment", async () => {
    const response = await app({ roles: { [OWNER]: GroupRole.OWNER }, porter: streaming })
      .request(exportRequest())
    expect(response.status).toBe(200)
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="family-2026-10-21.json"`,
    )
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ a: 1 })
  })

  it("refuses every member but the owner, and a stranger as a missing group, in each format", async () => {
    for (const query of ["", "?format=json", "?format=csv"]) {
      for (
        const [role, status, code] of [
          [GroupRole.ADMIN, 403, "ROLE_INSUFFICIENT"],
          [GroupRole.EDITOR, 403, "ROLE_INSUFFICIENT"],
          [GroupRole.VIEWER, 403, "ROLE_INSUFFICIENT"],
          [undefined, 404, "GROUP_NOT_FOUND"],
        ] as const
      ) {
        const roles: Record<number, GroupRole> = role === undefined ? {} : { [OWNER]: role }
        const response = await app({ roles, porter: streaming })
          .request(exportRequest("same-origin", query))
        expect(response.status).toBe(status)
        expect((await apiError(response)).reason).toBe(code)
      }
    }
  })

  it("streams the spreadsheets as a ZIP attachment in the format and language asked for", async () => {
    let asked: unknown = null
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04])
    const response = await app({
      roles: { [OWNER]: GroupRole.OWNER },
      porter: {
        exportGroup: (_groupId, _actorId, _requestId, options) => {
          asked = options
          return Promise.resolve({
            fileName: "family-2026-10-21.zip",
            contentType: "application/zip",
            chunks: (async function* () {
              yield zip
            })(),
          })
        },
      },
    }).request(exportRequest("same-origin", "?format=csv&language=de"))
    expect(response.status).toBe(200)
    expect(asked).toEqual({ format: "csv", language: "de" })
    expect(response.headers.get("content-type")).toBe("application/zip")
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="family-2026-10-21.zip"`,
    )
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(zip)
  })

  it("refuses a format it does not write before the group is read", async () => {
    let reached = false
    const owner = app({
      roles: { [OWNER]: GroupRole.OWNER },
      porter: {
        exportGroup: () => {
          reached = true
          return streaming.exportGroup!(GROUP_ID, OWNER)
        },
      },
    })
    for (const query of ["?format=xlsx", "?format=", "?format=CSV"]) {
      const response = await owner.request(exportRequest("same-origin", query))
      expect(response.status).toBe(400)
      expect((await apiError(response)).reason).toBe("INVALID_REQUEST")
    }
    expect(reached).toBe(false)
  })

  it("answers a 500, not half a ZIP, when the first piece cannot be read", async () => {
    const response = await app({
      roles: { [OWNER]: GroupRole.OWNER },
      porter: {
        exportGroup: () =>
          Promise.resolve({
            fileName: "family-2026-10-21.zip",
            contentType: "application/zip",
            // deno-lint-ignore require-yield
            chunks: (async function* () {
              throw new Error("the database is down")
            })(),
          }),
      },
    }).request(exportRequest("same-origin", "?format=csv"))
    expect(response.status).toBe(500)
  })

  it("stops a person's exports past the hourly budget, which other sites cannot spend", async () => {
    const store = memoryStore()
    const porter: Partial<GroupFilePorter> = {
      exportGroup: () =>
        Promise.resolve({
          fileName: "family-2026-10-21.json",
          contentType: "application/json; charset=utf-8",
          chunks: (async function* () {
            yield `{}`
          })(),
        }),
    }
    const limited = app({
      roles: { [OWNER]: GroupRole.OWNER },
      porter,
      limits: createGroupFileRateLimits({ store: () => store }),
    })
    // Another site's requests are refused before the budget, so they cannot spend it.
    for (let index = 0; index < GROUP_EXPORTS_PER_USER; index++) {
      expect((await limited.request(exportRequest("cross-site"))).status).toBe(403)
    }
    for (let index = 0; index < GROUP_EXPORTS_PER_USER; index++) {
      expect((await limited.request(exportRequest())).status).toBe(200)
    }
    expect((await limited.request(exportRequest())).status).toBe(429)
  })

  it("refuses a download another site asks for, or one with no session", async () => {
    const owner = app({ roles: { [OWNER]: GroupRole.OWNER }, porter: streaming })
    expect((await owner.request(exportRequest("cross-site"))).status).toBe(403)
    const signedOut = app({ userId: null, porter: streaming })
    expect((await signedOut.request(exportRequest())).status).toBe(401)
  })

  it("refuses a group export in a view-as session with 403 VIEW_ONLY via commandBus refuseViewOnly", async () => {
    let exported = false
    const viewing = app({
      roles: { [OWNER]: GroupRole.OWNER },
      viewAs: { operatorId: 99 },
      porter: {
        exportGroup: () => {
          exported = true
          return streaming.exportGroup!(GROUP_ID, OWNER)
        },
      },
    })
    const response = await viewing.request(exportRequest())
    expect(response.status).toBe(403)
    expect(await apiError(response)).toMatchObject({
      code: "forbidden",
      reason: "VIEW_ONLY",
    })
    expect(exported).toBe(false)
  })
})

describe("group import routes", () => {
  it("answers what a valid file holds and writes nothing", async () => {
    const response = await app().request(
      post("/import/check", JSON.stringify(exportFile([note("A"), note("B")]))),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      name: "Family",
      parts: [
        { kind: "notes", count: 2, one: "note", other: "notes" },
        { kind: "tags", count: 0, one: "tag", other: "tags" },
      ],
      skipped: [],
    })
  })

  it("refuses a file that is not JSON, too large, or wrong content-type as before", async () => {
    const notJson = await app().request(post("/import/check", `{"format":`))
    expect(notJson.status).toBe(422)
    expect(await apiError(notJson)).toMatchObject({
      reason: "IMPORT_REFUSED",
      details: { problems: [{ kind: "not_export" }] },
    })
    const tooLarge = await app().request(
      post("/import/check", JSON.stringify(exportFile([])) + " ".repeat(GROUP_IMPORT_MAX_BYTES)),
    )
    expect(tooLarge.status).toBe(422)
    expect(((await apiError(tooLarge)).details as { problems: Record<string, unknown>[] }).problems)
      .toEqual([
        { kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES },
      ])
    const wrongType = await app().request(
      new Request("http://local/groups/import/check", {
        method: "POST",
        headers: { ...sameOrigin, "content-type": "text/plain" },
        body: JSON.stringify(exportFile([])),
      }),
    )
    expect(wrongType.status).toBe(400)
    expect((await apiError(wrongType)).reason).toBe("INVALID_REQUEST")
  })

  it("refuses a newer or invalid file on import before the database is reached", async () => {
    const newer = await app().request(
      post("/import", JSON.stringify({ file: { ...exportFile([]), version: 99 } })),
    )
    expect(newer.status).toBe(422)
    expect(((await apiError(newer)).details as { problems: Record<string, unknown>[] }).problems)
      .toEqual([{ kind: "newer_version" }])
    const invalid = await app().request(
      post("/import", JSON.stringify({ name: "Ours", file: exportFile([{ title: 5 }]) })),
    )
    expect(invalid.status).toBe(422)
    expect(
      ((await apiError(invalid)).details as { problems: Record<string, unknown>[] }).problems[0],
    ).toMatchObject({ where: "Note 1" })
  })

  it("creates the group with the name given and answers 201", async () => {
    let given: { name: string | null; file: unknown } | null = null
    const response = await app({
      porter: {
        importGroup: (input) => {
          given = input
          return Promise.resolve({ group: { id: GROUP_ID } as never, parts: [], skipped: [] })
        },
      },
    }).request(post("/import", JSON.stringify({ name: "Ours", file: exportFile([]) })))
    expect(response.status).toBe(201)
    expect(given!.name).toBe("Ours")
  })

  for (const code of ["FREE_GROUP_LIMIT_REACHED", "FREE_IMPORT_LIMIT_REACHED"] as const) {
    it(`refuses an import with 402 ${code} and creates nothing`, async () => {
      let imported = false
      const response = await app({
        freeGroupCap: () => Promise.reject(new GroupError(code, "The Free plan's room is used")),
        porter: {
          importGroup: () => {
            imported = true
            return Promise.resolve({ group: { id: GROUP_ID } as never, parts: [], skipped: [] })
          },
        },
      }).request(post("/import", JSON.stringify({ file: exportFile([]) })))

      expect(response.status).toBe(402)
      expect((await apiError(response)).reason).toBe(code)
      expect(imported).toBe(false)
    })
  }

  const slowPost = (path: string, body: ReadableStream) =>
    new Request(`http://local/groups${path}`, { method: "POST", headers: sameOrigin, body })
  const slowFile = (finishAfterMs?: number) =>
    slowBody(new TextEncoder().encode(JSON.stringify(exportFile([]))), finishAfterMs)

  it("refuses who may not upload before the file is read", async () => {
    for (
      const [setup, path, reason] of [
        [{ halfSignedIn: true }, "/import/check", "MFA_REQUIRED"],
        [{ halfSignedIn: true }, "/import", "MFA_REQUIRED"],
        [{ guest: true }, "/import", "GUEST_NEEDS_SIGN_IN_METHOD"],
      ] as const
    ) {
      const file = slowFile()
      const response = await app(setup).request(slowPost(path, file.body))
      expect((await apiError(response)).reason).toBe(reason)
      expect(file.wasRead()).toBe(false)
    }
  })

  it("lets a guest check a file, as before", async () => {
    const response = await app({ guest: true })
      .request(post("/import/check", JSON.stringify(exportFile([]))))
    expect(response.status).toBe(200)
  })

  it("takes one file at a time from a person across both routes", async () => {
    const groups = app()
    for (const path of ["/import/check", "/import"]) {
      const file = slowFile()
      const pending = groups.request(slowPost(path, file.body))
      await file.read
      for (const other of ["/import/check", "/import"]) {
        expect((await groups.request(post(other, "{}"))).status).toBe(429)
      }
      file.finish()
      expect((await pending).status).not.toBe(429)
    }
  })

  it("gives up a file still arriving at the deadline and takes the next one", async () => {
    const groups = app({ openUploads: new OpenUploads(100) })
    // An empty file gets each route's own answer, so it was let in.
    for (const [path, next] of [["/import/check", 422], ["/import", 400]] as const) {
      const late = await groups.request(slowPost(path, slowFile(2000).body))
      expect(late.status).toBe(408)
      const error = await apiError(late)
      expect(error).toMatchObject({ code: "timeout", reason: "UPLOAD_TIMEOUT" })
      expect(error.message).toMatch(/took too long|time/i)
      expect((await groups.request(post(path, "{}"))).status).toBe(next)
    }
  })

  it("refuses an import from another origin", async () => {
    const response = await app().request(
      post("/import", JSON.stringify({ file: exportFile([]) }), {
        ...sameOrigin,
        origin: "http://evil.example",
        "sec-fetch-site": "cross-site",
      }),
    )
    expect(response.status).toBe(403)
  })

  it("answers a file of a million empty notes at once, without reading them", async () => {
    const empty = JSON.stringify(exportFile([]))
    const header = empty.slice(0, empty.indexOf(`"notes":[`) + `"notes":[`.length)
    const count = Math.floor((GROUP_IMPORT_MAX_BYTES - header.length - 4) / 3)
    const body = `${header}${Array(count).fill("{}").join(",")}]}}`
    expect(body.length).toBeLessThan(GROUP_IMPORT_MAX_BYTES)
    // The limit grows with what parsing the body takes on this machine right now, so a loaded
    // machine slows both alike; reading every note costs far more than parsing them.
    const parseStarted = performance.now()
    JSON.parse(body)
    const parsing = performance.now() - parseStarted
    const started = performance.now()
    const response = await app().request(post("/import/check", body))
    expect(performance.now() - started).toBeLessThan(Math.max(1_000, 20 * parsing))
    expect(response.status).toBe(422)
    expect(
      ((await apiError(response)).details as { problems: Record<string, unknown>[] }).problems[0],
    ).toMatchObject({ where: "Notes" })
  })

  it("stops a person's imports past the hourly budget", async () => {
    const store = memoryStore()
    const limited = app({
      limits: createGroupFileRateLimits({ store: () => store }),
      porter: {
        importGroup: () =>
          Promise.resolve({ group: { id: GROUP_ID } as never, parts: [], skipped: [] }),
      },
    })
    const body = JSON.stringify({ file: exportFile([]) })
    for (let index = 0; index < GROUP_IMPORTS_PER_USER; index++) {
      expect((await limited.request(post("/import", body))).status).toBe(201)
    }
    expect((await limited.request(post("/import", body))).status).toBe(429)
  })
})

describe("the routes of a large import", () => {
  const id = uuidV7()
  const json = (method: string, path: string, body?: unknown, headers = sameOrigin) =>
    new Request(`http://local/groups/import${path}`, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
  const part = (number: string, body: Uint8Array<ArrayBuffer>, type = "application/octet-stream") =>
    new Request(`http://local/groups/import/uploads/${id}/parts/${number}`, {
      method: "PUT",
      headers: { ...sameOrigin, "content-type": type },
      body,
    })

  it("checks the second factor and guest status before accepting upload bytes", async () => {
    for (
      const request of [
        json("POST", "/uploads", { byteSize: 1 }),
        part("0", new Uint8Array(1)),
        json("POST", `/uploads/${id}/import`, {}),
      ]
    ) {
      expect((await apiError(await app({ guest: true }).request(request.clone()))).reason)
        .toBe("GUEST_NEEDS_SIGN_IN_METHOD")
      expect((await apiError(await app({ halfSignedIn: true }).request(request))).reason)
        .toBe("MFA_REQUIRED")
    }
  })

  it("shares the upload slot and deadline with small imports while a part arrives", async () => {
    const groups = app({ openUploads: new OpenUploads(100) })
    const file = slowBody(new Uint8Array(1), 2000)
    const pending = groups.request(new Request(part("0", new Uint8Array(1)), { body: file.body }))
    await file.read
    expect((await groups.request(json("POST", "/check", {}))).status).toBe(429)
    expect((await pending).status).toBe(400)
    expect((await groups.request(json("POST", "/check", {}))).status).toBe(422)
  })

  it("says there is no limit where large imports are on, and 5 MiB where they are off", async () => {
    const on = await app({ userId: OWNER }).request(json("GET", "/limits"))
    expect(await on.json()).toEqual({ maxBytes: null })
    const off = await app({ userId: OWNER, largeImports: false }).request(json("GET", "/limits"))
    expect(await off.json()).toEqual({ maxBytes: GROUP_IMPORT_MAX_BYTES })
  })

  it("refuses an upload as too large where large imports are off", async () => {
    const response = await app({ userId: OWNER, largeImports: false })
      .request(json("POST", "/uploads", { byteSize: 1 }))
    expect(response.status).toBe(422)
    expect((await response.json()).error.details.problems).toEqual([
      { kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES },
    ])
  })

  it("refuses a size that is not a whole number of at least 1", async () => {
    for (const body of [{}, { byteSize: 0 }, { byteSize: 1.5 }, { byteSize: "9" }]) {
      const response = await app({ userId: OWNER }).request(json("POST", "/uploads", body))
      expect(response.status).toBe(400)
    }
  })

  it("refuses every unfinished step after large imports are switched off, but allows deletion", async () => {
    const api = app({
      userId: OWNER,
      largeImports: false,
      uploads: { finished: () => Promise.resolve(null), remove: () => Promise.resolve() },
    })
    for (
      const request of [
        part("0", new Uint8Array(1)),
        json("POST", `/uploads/${id}/check`),
        json("POST", `/uploads/${id}/import`, {}),
      ]
    ) {
      const response = await api.request(request)
      expect(response.status).toBe(422)
      expect((await response.json()).error.details.problems).toEqual([
        { kind: "too_large", maxBytes: GROUP_IMPORT_MAX_BYTES },
      ])
    }
    expect((await api.request(json("DELETE", `/uploads/${id}`))).status).toBe(204)
  })

  it("accepts every part offset through the largest safe file size", async () => {
    const last = Math.floor(Number.MAX_SAFE_INTEGER / GROUP_IMPORT_PART_BYTES)
    const received: number[] = []
    const api = app({
      userId: OWNER,
      uploads: { putPart: (_user, _id, index) => Promise.resolve(void received.push(index)) },
    })
    expect((await api.request(part(String(last), new Uint8Array(1)))).status).toBe(204)
    expect(received).toEqual([last])
    for (const invalid of [String(last + 1), "1.5", "1e2", "9007199254740993"]) {
      expect((await api.request(part(invalid, new Uint8Array(1)))).status).toBe(400)
    }
  })

  it("refuses another site, and no session, on every write", async () => {
    const requests = () => [
      json("POST", "/uploads", { byteSize: 1 }),
      part("0", new Uint8Array(1)),
      json("POST", `/uploads/${id}/check`),
      json("POST", `/uploads/${id}/import`, {}),
      json("DELETE", `/uploads/${id}`),
    ]
    for (const request of requests()) {
      request.headers.set("origin", "http://evil.example")
      request.headers.set("sec-fetch-site", "cross-site")
      expect((await app({ userId: OWNER }).request(request)).status).toBe(403)
    }
    for (const request of requests()) {
      expect((await app({ userId: null }).request(request)).status).toBe(401)
    }
  })

  it("refuses a part of another type, over 1 MiB or with no number", async () => {
    const big = new Uint8Array(1024 * 1024 + 1)
    for (
      const request of [
        part("0", new Uint8Array(1), "text/plain"),
        part("0", big),
        part("-1", new Uint8Array(1)),
      ]
    ) {
      expect((await app({ userId: OWNER }).request(request)).status).toBe(400)
    }
  })

  it("answers a finished upload's result without asking for room for another group", async () => {
    const result = { group: {}, parts: [], skipped: [] } as unknown as GroupImportResult
    const response = await app({
      userId: OWNER,
      uploads: { finished: () => Promise.resolve(result) },
      largeImports: false,
      freeGroupCap: () => Promise.reject(new Error(`Full`)),
    }).request(json("POST", `/uploads/${id}/import`, {}))
    expect(response.status).toBe(201)
    expect(await response.json()).toEqual(result)
  })

  it("asks to retry a busy import in 5 seconds", async () => {
    const response = await app({
      userId: OWNER,
      uploads: { check: () => Promise.reject(new GroupError("IMPORT_BUSY", "busy")) },
    }).request(json("POST", `/uploads/${id}/check`))
    expect(response.status).toBe(409)
    expect(response.headers.get("retry-after")).toBe("5")
    expect((await response.json()).error.reason).toBe("IMPORT_BUSY")
  })
})
