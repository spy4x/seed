import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { assertRoomFor, readPlanRefusal } from "@domain/billing"
import { GROUP_IMPORT_PART_BYTES, GroupRole } from "@domain/groups"
import type { Actor } from "@domain/identity"
import {
  IMPORT_FILE_MAX_BYTES,
  IMPORT_REVIEW_ROWS_MAX,
  ImportCheckQuery,
  ImportError,
  ImportStatus,
  type ImportSummary,
} from "@domain/imports"
import { ok } from "@spy4x/platform/universal/result"
import { importKind, type ImportReadContext, readRows } from "@server/imports/import-kind.ts"
import { noteImportKind } from "@server/notes/note-import.ts"
import type { APIContext } from "../_types.ts"
import { buildAuthData } from "../_testing/fake-auth.ts"
import { apiError } from "../_testing/api-error.ts"
import { slowBody } from "../_testing/slow-bodies.ts"
import { OpenUploads } from "../middlewares/open-uploads.ts"
import {
  createImportCancelHandler,
  createImportCheckHandler,
  createImportCommitHandler,
  createImportCreateHandler,
  createImportGetHandler,
  createImportListHandler,
  createImportMayCreateHandler,
  createImportOptionsHandler,
  createImportUndoHandler,
  createImportUploadCompleteHandler,
  createImportUploadDeleteHandler,
  createImportUploadPartHandler,
  createImportUploadStartHandler,
  type ImportHandlerDependencies,
  importReadLimit,
} from "../features/imports/handlers.ts"
import { createImportsRoute } from "./imports.ts"

const GROUP_ID = uuidV7()
const IMPORT_ID = uuidV7()
const STARTER = 7
const OTHER_EDITOR = 8
const ADMIN = 9
const STRANGER = 10
const ROLES: Record<number, GroupRole> = {
  [STARTER]: GroupRole.EDITOR,
  [OTHER_EDITOR]: GroupRole.EDITOR,
  [ADMIN]: GroupRole.ADMIN,
}
const FILE = new TextEncoder().encode(`title,body\nFirst,One\n,Missing title\n`)
const origin = {
  cookie: `sessionIdToken=1:token`,
  origin: `http://local`,
  "sec-fetch-site": `same-origin`,
}
const json = { ...origin, "content-type": `application/json` }
/** What the jobs would hand a kind's read for {@link IMPORT_ID}; these tests never touch the tx. */
const READ_CONTEXT = {
  tx: null,
  importId: IMPORT_ID,
  groupId: GROUP_ID,
  actorId: STARTER,
  options: null,
} as unknown as ImportReadContext
const NO_OPTIONS = { ...noteImportKind, readOptions: undefined }

/** The notes kind, taking one `account` option, as a kind that asks for input would. */
const ASKING = importKind({
  ...noteImportKind,
  readOptions: (_tx, raw) => Promise.resolve(raw),
})

/** A read import of {@link FILE}, started by {@link STARTER}. */
function readImport(): ImportSummary {
  const at = new Date(`2026-11-01T09:00:00Z`)
  return {
    id: IMPORT_ID,
    groupId: GROUP_ID,
    kind: `notes`,
    status: ImportStatus.READY,
    userId: STARTER,
    fileName: `notes.csv`,
    fileSize: FILE.byteLength,
    fields: [...noteImportKind.fields],
    preview: {
      columns: [`title`, `body`],
      sample: [],
      mapping: { title: 0, body: 1 },
      choices: {},
      keep: [],
    },
    rowCount: 2,
    savedCount: null,
    errorCount: null,
    skippedCount: null,
    options: null,
    input: null,
    failure: null,
    refusal: null,
    keptUntil: at,
    createdAt: at,
    readAt: at,
    failedAt: null,
    commitRequestedAt: null,
    committedAt: null,
    undoneAt: null,
  }
}

/** The route on the real handlers, over an in-memory store that records every write. */
function app(
  userId: number | null = STARTER,
  kind = noteImportKind,
  readLimit = importReadLimit(),
  refuseCreate?: ImportError,
  { uploads = new OpenUploads(), guest = false, noRoom = false, largeImports = true } = {},
) {
  const writes: string[] = []
  const stored = readImport()
  const dependencies: ImportHandlerDependencies = {
    roleOf: (groupId, user) => Promise.resolve(groupId === GROUP_ID ? ROLES[user] ?? null : null),
    kinds: [kind],
    readLimit,
    uploads: {
      start: (_userId, byteSize) => {
        writes.push(`start ${byteSize}`)
        return Promise.resolve({ id: IMPORT_ID, partBytes: GROUP_IMPORT_PART_BYTES })
      },
      putPart: (_userId, _id, part, bytes) => {
        writes.push(`part ${part} ${bytes.byteLength}`)
        return Promise.resolve()
      },
      remove: () => Promise.resolve(),
    },
    largeImports: () => largeImports,
    imports: {
      assertRoom: (_kind, _groupId, role) => {
        if (noRoom) assertRoomFor(`maxNotes`, 10, 10, role)
        return Promise.resolve()
      },
      create: (input) => {
        if (refuseCreate) return Promise.reject(refuseCreate)
        writes.push(`create ${input.fileName} ${input.file.byteLength}`)
        return Promise.resolve({ ...stored, id: input.id, status: ImportStatus.READING })
      },
      // The files here are stored whole; tests/integration/import-uploads sends one in parts.
      completeUpload: () => Promise.reject(new Error(`no upload`)),
      uploadColumns: () => Promise.resolve(null),
      readUpload: () => Promise.reject(new Error(`no upload`)),
      get: (groupId, id) =>
        Promise.resolve(groupId === GROUP_ID && id === IMPORT_ID ? stored : null),
      listForUser: (_groupId, user) => Promise.resolve(user === STARTER ? [stored] : []),
      read: (kind) => readRows(kind, FILE, READ_CONTEXT),
      // A check reviews through the repository; here no row's title is taken.
      review: (_kind, values) =>
        Promise.resolve(values.map(() => ({ skip: null, suggestions: {} }))),
      requestRead: (_groupId, _id, _actor, raw) => {
        writes.push(`read again ${JSON.stringify(raw)}`)
        return Promise.resolve({ ...stored, status: ImportStatus.READING })
      },
      requestCommit: (_groupId, _id, _actor, mapping, _choices, keep) => {
        writes.push(
          `commit ${JSON.stringify(mapping)}${keep ? ` keep ${JSON.stringify(keep)}` : ``}`,
        )
        return Promise.resolve({ ...stored, status: ImportStatus.COMMITTING })
      },
      undo: () => {
        writes.push(`undo`)
        return Promise.resolve({ ...stored, status: ImportStatus.UNDONE })
      },
      cancel: (groupId, id) => {
        writes.push(`cancel ${groupId === GROUP_ID && id === IMPORT_ID}`)
        return Promise.resolve()
      },
    },
  }
  const hono = new Hono<APIContext>()
  hono.use(`*`, async (c, next) => {
    c.set(`requestId`, `req-imports-1`)
    if (userId !== null) c.set(`auth`, buildAuthData({ user: { id: userId } }))
    await next()
  })
  hono.route(
    `/groups/:groupId/imports`,
    createImportsRoute({
      isGuest: () => Promise.resolve(guest),
      uploads,
      mayCreate: createImportMayCreateHandler(dependencies),
      create: createImportCreateHandler(dependencies),
      list: createImportListHandler(dependencies),
      get: createImportGetHandler(dependencies),
      check: createImportCheckHandler(dependencies),
      commit: createImportCommitHandler(dependencies),
      options: createImportOptionsHandler(dependencies),
      undo: createImportUndoHandler(dependencies),
      cancel: createImportCancelHandler(dependencies),
      startUpload: createImportUploadStartHandler(dependencies),
      putPart: createImportUploadPartHandler(dependencies),
      completeUpload: createImportUploadCompleteHandler(dependencies),
      deleteUpload: createImportUploadDeleteHandler(dependencies),
    }),
  )
  return { hono, writes }
}

const base = `http://local/groups/${GROUP_ID}/imports`

describe("uploading a file", () => {
  it("stores the file and answers 201 with the import", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
      method: `POST`,
      headers: origin,
      body: FILE,
    })
    expect(response.status).toBe(201)
    expect((await response.json()).status).toBe(ImportStatus.READING)
    expect(writes).toEqual([`create notes.csv ${FILE.byteLength}`])
  })

  it("refuses who may not upload before the file is read", async () => {
    const viewer = { ...noteImportKind, canCreate: () => false }
    const cases: [ReturnType<typeof app>, number, string][] = [
      [app(STRANGER), 404, `GROUP_NOT_FOUND`],
      [app(STARTER, viewer), 403, `ROLE_INSUFFICIENT`],
      [
        app(STARTER, noteImportKind, importReadLimit(), undefined, { guest: true }),
        403,
        `GUEST_NEEDS_SIGN_IN_METHOD`,
      ],
    ]
    for (const [{ hono, writes }, status, reason] of cases) {
      const file = slowBody(FILE)
      const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
        method: `POST`,
        headers: origin,
        body: file.body,
      })
      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(reason)
      expect(file.wasRead()).toBe(false)
      expect(writes).toEqual([])
    }
  })

  it("answers 402 with the plan's refusal before the file is read", async () => {
    const { hono, writes } = app(STARTER, noteImportKind, importReadLimit(), undefined, {
      noRoom: true,
    })
    const file = slowBody(FILE)
    const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
      method: `POST`,
      headers: origin,
      body: file.body,
    })
    expect(response.status).toBe(402)
    const error = await apiError(response)
    expect(error.reason).toBe(`PLAN_LIMIT_REACHED`)
    expect(readPlanRefusal(error.details)).toEqual({
      code: `PLAN_LIMIT_REACHED`,
      entitlement: `maxNotes`,
      limit: 10,
      canUpgrade: false,
    })
    expect(file.wasRead()).toBe(false)
    expect(writes).toEqual([])
  })

  it("answers a stranger and a viewer about their role, never about the group's plan", async () => {
    const viewer = { ...noteImportKind, canCreate: () => false }
    const cases: [number, typeof noteImportKind, string][] = [
      [STRANGER, noteImportKind, `GROUP_NOT_FOUND`],
      [STARTER, viewer, `ROLE_INSUFFICIENT`],
    ]
    for (const [user, kind, reason] of cases) {
      const { hono } = app(user, kind, importReadLimit(), undefined, { noRoom: true })
      const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
        method: `POST`,
        headers: origin,
        body: FILE,
      })
      expect((await apiError(response)).reason).toBe(reason)
    }
  })

  it("gives up a file that is still arriving at the deadline, and takes the next one", async () => {
    const { hono, writes } = app(STARTER, noteImportKind, importReadLimit(), undefined, {
      uploads: new OpenUploads(100),
    })
    const upload = (body: BodyInit) =>
      hono.request(`${base}?kind=notes&name=notes.csv`, { method: `POST`, headers: origin, body })
    const late = await upload(slowBody(FILE, 2000).body)
    expect(late.status).toBe(422)
    expect((await apiError(late)).reason).toBe(`IMPORT_REFUSED`)
    expect(writes).toEqual([])
    expect((await upload(FILE)).status).toBe(201)
  })

  it("refuses a second file while the person's first still arrives", async () => {
    const { hono } = app()
    const upload = (body: BodyInit) =>
      hono.request(`${base}?kind=notes&name=notes.csv`, { method: `POST`, headers: origin, body })
    const first = slowBody(FILE)
    const pending = upload(first.body)
    await first.read
    expect((await upload(FILE)).status).toBe(429)
    first.finish()
    expect((await pending).status).toBe(201)
  })

  it("refuses a body declared larger than the cap with 413", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
      method: `POST`,
      headers: { ...origin, "content-length": String(IMPORT_FILE_MAX_BYTES + 1) },
      body: FILE,
    })
    expect(response.status).toBe(413)
    expect((await apiError(response)).reason).toBe(`FILE_TOO_LARGE`)
    expect(writes).toEqual([])
  })

  it("answers 409 UPLOADS_PENDING with the repository's words when the group has too many waiting imports", async () => {
    const message = `This group already has 5 imports waiting. Finish or cancel one first.`
    const { hono } = app(
      STARTER,
      noteImportKind,
      importReadLimit(),
      new ImportError(`UPLOADS_PENDING`, message),
    )
    const response = await hono.request(`${base}?kind=notes&name=notes.csv`, {
      method: `POST`,
      headers: origin,
      body: FILE,
    })
    expect(response.status).toBe(409)
    expect(await apiError(response)).toMatchObject({ reason: `UPLOADS_PENDING`, message })
  })

  it("refuses a file past the kind's own cap, an ending it does not take and an unknown kind", async () => {
    const { hono, writes } = app()
    const big = new Uint8Array(noteImportKind.maxBytes + 1)
    const cases: [string, Uint8Array<ArrayBuffer>, number, string][] = [
      [`kind=notes&name=big.csv`, big, 413, `FILE_TOO_LARGE`],
      [`kind=notes&name=notes.xlsx`, FILE, 422, `IMPORT_REFUSED`],
      [`kind=invoices&name=notes.csv`, FILE, 400, `INVALID_REQUEST`],
      [`kind=Notes&name=notes.csv`, FILE, 400, `INVALID_REQUEST`],
    ]
    for (const [query, body, status, reason] of cases) {
      const response = await hono.request(`${base}?${query}`, {
        method: `POST`,
        headers: origin,
        body,
      })
      expect([query, response.status, (await apiError(response)).reason]).toEqual([
        query,
        status,
        reason,
      ])
    }
    expect(writes).toEqual([])
  })

  it("refuses options for a kind that reads none, and options past their limits, storing nothing", async () => {
    const { hono, writes } = app(STARTER, NO_OPTIONS)
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, `v`]))
    for (
      const options of [
        { account: `a` },
        { account: `a`.repeat(2048) },
        many,
        { "1st": `a` },
        { account: 1 },
        [`a`],
      ]
    ) {
      const query = new URLSearchParams({
        kind: `notes`,
        name: `a.csv`,
        options: JSON.stringify(options),
      })
      const response = await hono.request(`${base}?${query}`, {
        method: `POST`,
        headers: origin,
        body: FILE,
      })
      expect([options, response.status, (await apiError(response)).reason])
        .toEqual([options, 400, `INVALID_REQUEST`])
    }
    expect(writes).toEqual([])
  })

  it("refuses wrong file ending, unsupported options, or malformed name/options before reading the body", async () => {
    const cases: [string, typeof noteImportKind, number, string][] = [
      [`kind=notes&name=notes.xlsx`, noteImportKind, 422, `IMPORT_REFUSED`],
      [
        `kind=notes&name=notes.csv&options=${encodeURIComponent(JSON.stringify({ account: "a" }))}`,
        NO_OPTIONS,
        400,
        `INVALID_REQUEST`,
      ],
      [`kind=notes&name=`, noteImportKind, 400, `INVALID_REQUEST`],
      [
        `kind=notes&name=notes.csv&options=${encodeURIComponent("{bad")}`,
        noteImportKind,
        400,
        `INVALID_REQUEST`,
      ],
    ]
    for (const [query, kind, status, reason] of cases) {
      const { hono, writes } = app(STARTER, kind)
      const file = slowBody(FILE)
      const response = await hono.request(`${base}?${query}`, {
        method: `POST`,
        headers: origin,
        body: file.body,
      })
      expect([query, response.status, (await apiError(response)).reason]).toEqual([
        query,
        status,
        reason,
      ])
      expect(file.wasRead()).toBe(false)
      expect(writes).toEqual([])
    }
  })

  it("answers a stranger and a viewer about their role before checking the file ending", async () => {
    const viewer = { ...noteImportKind, canCreate: () => false }
    const cases: [number, typeof noteImportKind, number, string][] = [
      [STRANGER, noteImportKind, 404, `GROUP_NOT_FOUND`],
      [STARTER, viewer, 403, `ROLE_INSUFFICIENT`],
    ]
    for (const [user, kind, status, reason] of cases) {
      const { hono, writes } = app(user, kind)
      const file = slowBody(FILE)
      const response = await hono.request(`${base}?kind=notes&name=notes.xlsx`, {
        method: `POST`,
        headers: origin,
        body: file.body,
      })
      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(reason)
      expect(file.wasRead()).toBe(false)
      expect(writes).toEqual([])
    }
  })

  it("asks for a session first", async () => {
    const { hono } = app(null)
    const response = await hono.request(`${base}?kind=notes&name=a.csv`, {
      method: `POST`,
      body: FILE,
    })
    expect(response.status).toBe(401)
  })
})

describe("who sees and acts on an import", () => {
  it("answers the starter and an admin, and tells another editor and a stranger it does not exist", async () => {
    const statuses: Record<number, number> = {}
    for (const user of [STARTER, ADMIN, OTHER_EDITOR, STRANGER]) {
      statuses[user] = (await app(user).hono.request(`${base}/${IMPORT_ID}`)).status
    }
    expect(statuses).toEqual({ [STARTER]: 200, [ADMIN]: 200, [OTHER_EDITOR]: 404, [STRANGER]: 404 })
  })

  it("lets neither another editor nor a stranger check, save, answer or undo it", async () => {
    for (const user of [OTHER_EDITOR, STRANGER]) {
      const { hono, writes } = app(user, ASKING)
      for (const step of [`check`, `commit`, `options`, `undo`]) {
        const response = await hono.request(`${base}/${IMPORT_ID}/${step}`, {
          method: `POST`,
          headers: json,
          body: JSON.stringify({ mapping: { title: 0 }, options: { account: `a` } }),
        })
        const { reason } = await apiError(response)
        expect([user, step, response.status]).toEqual([user, step, 404])
        expect([`GROUP_NOT_FOUND`, `ITEM_NOT_FOUND`]).toContain(reason)
      }
      expect(writes).toEqual([])
    }
  })
})

describe("answering what a read asked for", () => {
  const answer = (hono: Hono<APIContext>, body: unknown) =>
    hono.request(`${base}/${IMPORT_ID}/options`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify(body),
    })

  it("queues the read again with the new options and answers 202", async () => {
    const { hono, writes } = app(STARTER, ASKING)
    const response = await answer(hono, { options: { account: `Main` } })
    expect(response.status).toBe(202)
    expect(writes).toEqual([`read again {"account":"Main"}`])
  })

  it("refuses options past the upload's limits, and a kind that reads none, queueing nothing", async () => {
    const { hono, writes } = app(STARTER, ASKING)
    for (const body of [{}, { options: { account: 1 } }, { options: { "1st": `a` } }, [`a`]]) {
      const response = await answer(hono, body)
      expect([body, response.status, (await apiError(response)).reason])
        .toEqual([body, 400, `INVALID_REQUEST`])
    }
    const notes = app(STARTER, NO_OPTIONS)
    const response = await answer(notes.hono, { options: { account: `Main` } })
    expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect([...writes, ...notes.writes]).toEqual([])
  })
})

describe("checking and saving", () => {
  it("answers every refused row under the mapping and saves nothing", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}/${IMPORT_ID}/check`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify({ mapping: { title: 0, body: 1 } }),
    })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body).toMatchObject({
      rowCount: 2,
      valid: 1,
      withErrors: 1,
      rows: [{ row: 2 }],
    })
    // The notes kind's review answers each valid row with its cells, numbered as in the file.
    expect(body.reviews).toEqual([
      { row: 1, cells: [`First`, `One`], skip: null, suggestions: {}, overridable: false },
    ])
    expect(writes).toEqual([])
  })

  it("answers 429 IMPORT_BUSY with Retry-After while the same import is being checked", async () => {
    const readLimit = importReadLimit()
    const release = readLimit.tryEnter(`check:${IMPORT_ID}`)
    const { hono } = app(STARTER, noteImportKind, readLimit)
    const response = await hono.request(`${base}/${IMPORT_ID}/check`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify({ mapping: { title: 0, body: 1 } }),
    })
    release?.()
    expect([response.status, response.headers.get(`retry-after`)]).toEqual([429, `1`])
    expect(await apiError(response)).toMatchObject({ reason: `IMPORT_BUSY` })
  })

  it("refuses a mapping to a column the file lacks before queueing the save", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}/${IMPORT_ID}/commit`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify({ mapping: { title: 5 } }),
    })
    expect(response.status).toBe(400)
    expect(writes).toEqual([])
  })

  it("refuses choices for a field that is not a choice before queueing the save", async () => {
    const { hono, writes } = app()
    for (const choices of [{ "1": { title: `Picked` } }, { "2": { body: `Picked` } }]) {
      const response = await hono.request(`${base}/${IMPORT_ID}/commit`, {
        method: `POST`,
        headers: json,
        body: JSON.stringify({ mapping: { title: 0 }, choices }),
      })
      expect([choices, response.status, (await apiError(response)).reason])
        .toEqual([choices, 400, `INVALID_REQUEST`])
    }
    expect(writes).toEqual([])
  })

  it("queues the save with the mapping and answers 202", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}/${IMPORT_ID}/commit`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify({ mapping: { title: 0 } }),
    })
    expect(response.status).toBe(202)
    expect(writes).toEqual([`commit {"title":0}`])
  })

  it("refuses keep of a row past the file or below 1 before queueing the save", async () => {
    const { hono, writes } = app()
    for (const keep of [[3], [0], [1, 3]]) {
      const response = await hono.request(`${base}/${IMPORT_ID}/commit`, {
        method: `POST`,
        headers: json,
        body: JSON.stringify({ mapping: { title: 0 }, keep }),
      })
      expect([keep, response.status, (await apiError(response)).reason])
        .toEqual([keep, 400, `INVALID_REQUEST`])
    }
    expect(writes).toEqual([])
  })

  it("queues the save with the rows to keep", async () => {
    const { hono, writes } = app()
    const response = await hono.request(`${base}/${IMPORT_ID}/commit`, {
      method: `POST`,
      headers: json,
      body: JSON.stringify({ mapping: { title: 0 }, keep: [2] }),
    })
    expect(response.status).toBe(202)
    expect(writes).toEqual([`commit {"title":0} keep [2]`])
  })
})

describe("cancelling an unsaved import", () => {
  const cancel = (hono: Hono<APIContext>, id = IMPORT_ID, headers: HeadersInit = origin) =>
    hono.request(`${base}/${id}`, { method: `DELETE`, headers })

  it("deletes it and answers 204 with no body", async () => {
    const { hono, writes } = app()
    const response = await cancel(hono)
    expect(response.status).toBe(204)
    expect(await response.text()).toBe(``)
    expect(writes).toEqual([`cancel true`])
  })

  it("refuses an import id that is not a UUID with 400 before anything runs", async () => {
    const { hono, writes } = app()
    const response = await cancel(hono, `not-an-id`)
    expect([response.status, (await apiError(response)).reason]).toEqual([400, `INVALID_REQUEST`])
    expect(writes).toEqual([])
  })

  it("refuses a request from another origin with 403", async () => {
    const { hono, writes } = app()
    const response = await cancel(hono, IMPORT_ID, {
      ...origin,
      origin: `http://evil.example`,
      "sec-fetch-site": `cross-site`,
    })
    expect([response.status, (await apiError(response)).reason])
      .toEqual([403, `REQUEST_ORIGIN_INVALID`])
    expect(writes).toEqual([])
  })

  it("tells another editor and a stranger it does not exist, deleting nothing", async () => {
    for (const user of [OTHER_EDITOR, STRANGER]) {
      const { hono, writes } = app(user)
      const response = await cancel(hono)
      expect([user, response.status]).toEqual([user, 404])
      expect([`GROUP_NOT_FOUND`, `ITEM_NOT_FOUND`]).toContain((await apiError(response)).reason)
      expect(writes).toEqual([])
    }
  })
})

describe("sending a file in parts", () => {
  const query = `kind=notes&name=notes.csv`
  const start = (hono: Hono<APIContext>, search = query, headers: HeadersInit = json) =>
    hono.request(`${base}/uploads?${search}`, {
      method: `POST`,
      headers,
      body: JSON.stringify({ byteSize: IMPORT_FILE_MAX_BYTES * 10 }),
    })
  const put = (hono: Hono<APIContext>, body: BodyInit) =>
    hono.request(`${base}/uploads/${IMPORT_ID}/parts/3`, {
      method: `PUT`,
      headers: { ...origin, "content-type": `application/octet-stream` },
      body,
    })
  const complete = (hono: Hono<APIContext>) =>
    hono.request(`${base}/uploads/${IMPORT_ID}/complete?${query}`, {
      method: `POST`,
      headers: origin,
    })

  it("starts a file past every cap of a whole one, and stores a part", async () => {
    const { hono, writes } = app()
    const started = await start(hono)
    expect(started.status).toBe(201)
    expect(await started.json()).toEqual({ id: IMPORT_ID, partBytes: GROUP_IMPORT_PART_BYTES })
    expect((await put(hono, FILE)).status).toBe(204)
    expect(writes).toEqual([`start ${IMPORT_FILE_MAX_BYTES * 10}`, `part 3 ${FILE.byteLength}`])
  })

  it("is refused at every step where large imports are off, and to a kind that cannot stream", async () => {
    const hosted = app(undefined, undefined, undefined, undefined, { largeImports: false })
    const buffered = app(STARTER, { ...noteImportKind, readStream: undefined })
    for (
      const response of [
        await start(hosted.hono),
        await put(hosted.hono, FILE),
        await complete(hosted.hono),
        await start(buffered.hono),
        await complete(buffered.hono),
      ]
    ) {
      expect(response.status).toBe(413)
      expect((await apiError(response)).reason).toBe(`FILE_TOO_LARGE`)
    }
    expect([...hosted.writes, ...buffered.writes]).toEqual([])
  })

  it("starts nothing for a stranger, a guest, a full plan, a wrong ending or another site", async () => {
    const guest = app(STARTER, noteImportKind, importReadLimit(), undefined, { guest: true })
    const full = app(STARTER, noteImportKind, importReadLimit(), undefined, { noRoom: true })
    const stranger = app(STRANGER)
    const own = app()
    const other = { ...json, origin: `http://evil.example`, "sec-fetch-site": `cross-site` }
    const cases: [Response, number, string][] = [
      [await start(stranger.hono), 404, `GROUP_NOT_FOUND`],
      [await start(guest.hono), 403, `GUEST_NEEDS_SIGN_IN_METHOD`],
      [await put(guest.hono, FILE), 403, `GUEST_NEEDS_SIGN_IN_METHOD`],
      [await complete(guest.hono), 403, `GUEST_NEEDS_SIGN_IN_METHOD`],
      [await start(full.hono), 402, `PLAN_LIMIT_REACHED`],
      [await start(own.hono, `kind=notes&name=notes.xlsx`), 422, `IMPORT_REFUSED`],
      [await start(own.hono, query, other), 403, `REQUEST_ORIGIN_INVALID`],
    ]
    for (const [response, status, reason] of cases) {
      expect(response.status).toBe(status)
      expect((await apiError(response)).reason).toBe(reason)
    }
    for (const { writes } of [stranger, guest, full, own]) expect(writes).toEqual([])
  })

  it("shares the one-upload-at-a-time limit with whole files", async () => {
    const { hono } = app()
    const first = slowBody(FILE)
    const pending = put(hono, first.body)
    await first.read
    expect((await put(hono, FILE)).status).toBe(429)
    expect((await start(hono)).status).toBe(429)
    first.finish()
    expect((await pending).status).toBe(204)
  })

  it("refuses a part longer than one part", async () => {
    const { hono, writes } = app()
    const response = await put(hono, new Uint8Array(GROUP_IMPORT_PART_BYTES + 1))
    expect(response.status).toBe(400)
    expect((await apiError(response)).reason).toBe(`INVALID_REQUEST`)
    expect(writes).toEqual([])
  })
})

describe("a check of a kind with a review", () => {
  it("reviews and answers only the first valid rows, numbered as in the file", async () => {
    const rows = [[``], ...Array.from({ length: IMPORT_REVIEW_ROWS_MAX + 1 }, (_, i) => [`T${i}`])]
    const kind = importKind({
      ...noteImportKind,
      read: () => ok({ columns: null, rows, mapping: { title: 0 } }),
      review: () => Promise.reject(new Error(`a check reviews through the repository`)),
    })
    let reviewed = 0
    const dependencies = {
      roleOf: () => Promise.resolve(GroupRole.EDITOR),
      kinds: [kind],
      readLimit: importReadLimit(),
      imports: {
        uploadColumns: () => Promise.resolve(null),
        get: () => Promise.resolve(readImport()),
        read: (kind: Parameters<typeof readRows>[0]) => readRows(kind, FILE, READ_CONTEXT),
        review: (_kind: unknown, values: readonly unknown[]) => {
          reviewed = values.length
          return Promise.resolve(
            values.map((_, i) => ({
              skip: null,
              suggestions: {},
              ...(i === 0 ? { overridable: true } : {}),
            })),
          )
        },
      },
    } as unknown as ImportHandlerDependencies
    const result = await createImportCheckHandler(dependencies)(
      new ImportCheckQuery({
        actor: { userId: STARTER } as Actor,
        groupId: GROUP_ID,
        importId: IMPORT_ID,
        mapping: { title: 0 },
      }),
    )
    expect(reviewed).toBe(IMPORT_REVIEW_ROWS_MAX)
    expect(result.valid).toBe(IMPORT_REVIEW_ROWS_MAX + 1)
    expect(result.reviews).toHaveLength(IMPORT_REVIEW_ROWS_MAX)
    // `overridable` passes through, and a review that leaves it out answers `false`.
    expect(result.reviews?.slice(0, 2)).toEqual([
      { row: 2, cells: [`T0`], skip: null, suggestions: {}, overridable: true },
      { row: 3, cells: [`T1`], skip: null, suggestions: {}, overridable: false },
    ])
  })
})
