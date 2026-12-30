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
  GroupError,
  type GroupFilePorter,
  GroupRole,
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
  type GroupFileHandlerDependencies,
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
import { UserMFAStatus } from "@domain/identity"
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
  limits?: GroupFileRateLimits
  uploads?: OpenUploads
  guest?: boolean
  /** A session whose second factor is still to come. */
  halfSignedIn?: boolean
  /** `null` is a request with no session. */
  userId?: number | null
  /** The Free-group cap; it lets everyone through unless a test passes its own. */
  freeGroupCap?: GroupFileHandlerDependencies["freeGroupCap"]
}

function app(setup: Setup = {}) {
  const real = new PostgresGroupPorter(noDatabase, [tagPortable, notePortable])
  const dependencies: GroupFileHandlerDependencies = {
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
  }
  const hono = new Hono<APIContext>()
  hono.use("*", async (c, next) => {
    c.set("requestId", "req-files-1")
    if (setup.userId !== null) {
      c.set(
        "auth",
        buildAuthData({
          user: {
            id: setup.userId ?? OWNER,
            ...(setup.halfSignedIn ? { mfa: UserMFAStatus.CONFIGURED } : {}),
          },
          session: setup.halfSignedIn ? { secondFactor: SecondFactorStatus.Pending } : {},
        }),
      )
    }
    await next()
  })
  hono.route(
    "/groups",
    createGroupFilesRoute({
      exportGroup: createGroupExportHandler(dependencies),
      check: createGroupImportCheckHandler(dependencies),
      importGroup: createGroupImportHandler(dependencies),
      rateLimits: setup.limits ?? noLimits,
      uploads: setup.uploads ?? new OpenUploads(),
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

  it("refuses a file that is not JSON, or too large, as a bad file", async () => {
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
    const groups = app({ uploads: new OpenUploads(100) })
    // An empty file gets each route's own answer, so it was let in.
    for (const [path, next] of [["/import/check", 422], ["/import", 400]] as const) {
      expect((await groups.request(slowPost(path, slowFile(2000).body))).status).toBe(422)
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
