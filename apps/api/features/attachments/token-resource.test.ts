import { GroupBusyError } from "@domain/groups"
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { IdempotencyError } from "@spy4x/server/idempotency"
import { PlanError } from "@domain/billing"
import { FilesOffError } from "@server/files/files.ts"
import { TEST_PLANS, testUsage } from "../../../../libs/domain/billing/test-plans.ts"
import { apiError } from "../../_testing/api-error.ts"
import { DemoResetError } from "../../services/error-response.ts"
import { MAX_JSON_BODY_BYTES } from "../../services/json-body.ts"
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
import type { TokenApiContext } from "../../routes/token-api.ts"
import { NOTE_ATTACHMENTS_TOKEN_RESOURCE } from "./token-resource.ts"

const buildApp = tokenApiAppOn(TEST_PLANS, testUsage)

/**
 * A note's files over the token API, through the real buses, gate and attachment handlers, with
 * the files and the file store in memory (`_testing/token-api-app.ts`).
 */

type Built = ReturnType<typeof buildApp>
type App = Built[`app`]

const FILE = { name: `scan.pdf`, contentType: `application/pdf`, size: 4 }
const BYTES = new Uint8Array([1, 2, 3, 4])

function request(
  app: App,
  token: string,
  method: string,
  path: string,
  body?: unknown,
  key?: string,
) {
  return app.request(`${API}/groups/${path}`, {
    method,
    headers: { ...headers(token), ...(key ? { "idempotency-key": key } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const list = (app: App, token: string, group = groupId, note = noteId) =>
  request(app, token, `GET`, `${group}/notes/${note}/attachments`)
const sign = (app: App, token: string, body: unknown = FILE, group = groupId, key?: string) =>
  request(app, token, `POST`, `${group}/notes/${noteId}/attachments`, body, key)
const confirm = (app: App, token: string, id: string, group = groupId, key?: string) =>
  request(app, token, `POST`, `${group}/attachments/${id}/confirm`, undefined, key)
const cancel = (app: App, token: string, id: string, group = groupId) =>
  request(app, token, `POST`, `${group}/attachments/${id}/cancel`)
const download = (app: App, token: string, id: string, group = groupId) =>
  request(app, token, `GET`, `${group}/attachments/${id}/download`)
const remove = (app: App, token: string, id: string, group = groupId, key?: string) =>
  request(app, token, `DELETE`, `${group}/attachments/${id}`, undefined, key)

/** The app with one live note, `noteId`, in `group`. */
async function withNote(group = groupId, built: Built = buildApp()) {
  await built.notes.create({ groupId: group, id: noteId, title: `Trip`, body: `` }, OWNER, null)
  return built
}

interface Signed {
  id: string
  url: string
  headers: Record<string, string>
}

/** Signs `FILE`, PUTs its bytes to the signed URL and confirms it with `WRITER`: its id. */
async function upload({ app, files }: Built): Promise<string> {
  const signed = (await (await sign(app, WRITER)).json()) as Signed
  files.put(signed.url, BYTES)
  expect((await confirm(app, WRITER, signed.id)).status).toBe(200)
  return signed.id
}

describe(`token API: a note's files`, () => {
  it(`uploads a file in three steps, then lists, downloads and removes it`, async () => {
    const built = await withNote()
    const { app, files } = built
    const signed = await sign(app, WRITER)
    expect(signed.status).toBe(200)
    const { id, url, headers: put } = (await signed.json()) as Signed
    expect(put).toEqual({ "content-type": FILE.contentType })
    files.put(url, BYTES)

    const confirmed = await confirm(app, WRITER, id)
    expect(confirmed.status).toBe(200)
    expect(((await confirmed.json()) as { attachment: unknown }).attachment)
      .toMatchObject({ id, recordId: noteId, name: FILE.name, size: 4 })

    const listed = (await (await list(app, READER)).json()) as {
      attachments: { id: string }[]
      usage: { files: number }
    }
    expect(listed.attachments.map((file) => file.id)).toEqual([id])
    expect(listed.usage.files).toBe(1)

    const link = await download(app, READER, id)
    expect(link.status).toBe(200)
    expect(await link.json()).toEqual({
      url: `https://files.example.test/attachments/${id}?signed`,
    })

    const removed = await remove(app, WRITER, id)
    expect([removed.status, await removed.json()]).toEqual([200, { id }])
    expect(((await (await list(app, READER)).json()) as { attachments: [] }).attachments)
      .toEqual([])
    expect(files.objects.size).toBe(0)
  })

  it(`answers a sign retried with the same Idempotency-Key with the same upload`, async () => {
    const { app } = await withNote()
    const key = uuidV7()
    const first = (await (await sign(app, WRITER, FILE, groupId, key)).json()) as Signed
    const retry = (await (await sign(app, WRITER, FILE, groupId, key)).json()) as Signed

    expect(retry.id).toBe(first.id)
  })

  it(`refuses a reused Idempotency-Key with a different payload on sign, confirm and remove with 422`, async () => {
    const forSign = await withNote()
    const signKey = uuidV7()
    expect((await sign(forSign.app, WRITER, FILE, groupId, signKey)).status).toBe(200)
    const reusedSign = await sign(
      forSign.app,
      WRITER,
      { ...FILE, name: `other.pdf` },
      groupId,
      signKey,
    )
    expect(reusedSign.status).toBe(422)
    expect(await apiError(reusedSign)).toMatchObject({
      code: `bad_request`,
      reason: `IDEMPOTENCY_KEY_REUSED`,
    })

    const { app, files } = await withNote()
    const first = (await (await sign(app, WRITER)).json()) as Signed
    const second = (await (await sign(app, WRITER)).json()) as Signed
    files.put(first.url, BYTES)
    files.put(second.url, BYTES)
    const confirmKey = uuidV7()
    expect((await confirm(app, WRITER, first.id, groupId, confirmKey)).status).toBe(200)
    const reusedConfirm = await confirm(app, WRITER, second.id, groupId, confirmKey)
    expect(reusedConfirm.status).toBe(422)
    expect(await apiError(reusedConfirm)).toMatchObject({
      code: `bad_request`,
      reason: `IDEMPOTENCY_KEY_REUSED`,
    })
    expect((await confirm(app, WRITER, second.id)).status).toBe(200)

    const removeKey = uuidV7()
    expect((await remove(app, WRITER, first.id, groupId, removeKey)).status).toBe(200)
    const reusedRemove = await remove(app, WRITER, second.id, groupId, removeKey)
    expect(reusedRemove.status).toBe(422)
    expect(await apiError(reusedRemove)).toMatchObject({
      code: `bad_request`,
      reason: `IDEMPOTENCY_KEY_REUSED`,
    })
  })

  it(`refuses a sign body over 64 KiB with 400 INVALID_REQUEST saying it is too large`, async () => {
    const { app, files } = await withNote()
    const response = await sign(app, WRITER, { ...FILE, name: `a`.repeat(MAX_JSON_BODY_BYTES) })

    expect(response.status).toBe(400)
    expect(await apiError(response)).toMatchObject({
      code: `bad_request`,
      reason: `INVALID_REQUEST`,
      message: `Request body is too large`,
    })
    expect(files.objects.size).toBe(0)
  })

  it(`cancels an upload, after which its confirm finds nothing`, async () => {
    const { app, files } = await withNote()
    const { id, url } = (await (await sign(app, WRITER)).json()) as Signed
    files.put(url, BYTES)

    const cancelled = await cancel(app, WRITER, id)
    expect([cancelled.status, await cancelled.json()]).toEqual([200, { id }])
    const late = await confirm(app, WRITER, id)
    expect(late.status).toBe(404)
    expect(await errorCode(late)).toBe(`UPLOAD_NOT_FOUND`)
  })

  it(`refuses a confirm before the bytes are uploaded with FILE_MISSING`, async () => {
    const { app } = await withNote()
    const { id } = (await (await sign(app, WRITER)).json()) as Signed
    const response = await confirm(app, WRITER, id)

    expect(response.status).toBe(400)
    expect(await errorCode(response)).toBe(`FILE_MISSING`)
  })

  it(`refuses a sign past the person's upload budget with UPLOAD_BUDGET, as the SPA's`, async () => {
    const { app } = await withNote()
    // The test app's budget is two files (`UPLOAD_BUDGET`); the socket answers `rate_limited`.
    expect((await sign(app, WRITER)).status).toBe(200)
    expect((await sign(app, WRITER)).status).toBe(200)
    const third = await sign(app, WRITER)

    expect(third.status).toBe(429)
    expect(((await third.json()) as { error: { code: string; reason: string } }).error)
      .toMatchObject({ code: `rate_limited`, reason: `UPLOAD_BUDGET` })
  })

  it(`answers NOTE_NOT_FOUND for a note the group does not have, and ATTACHMENT_NOT_FOUND for a file`, async () => {
    const { app } = buildApp()
    const listed = await list(app, READER)
    const signed = await sign(app, WRITER)
    const link = await download(app, READER, uuidV7())
    const removed = await remove(app, WRITER, uuidV7())

    expect([listed.status, signed.status, link.status, removed.status])
      .toEqual([404, 404, 404, 404])
    expect([
      await errorCode(listed),
      await errorCode(signed),
      await errorCode(link),
      await errorCode(removed),
    ]).toEqual([`NOTE_NOT_FOUND`, `NOTE_NOT_FOUND`, `ATTACHMENT_NOT_FOUND`, `ATTACHMENT_NOT_FOUND`])
  })

  it(`refuses an id in the path that is not a UUID with INVALID_REQUEST`, async () => {
    const { app } = await withNote()
    const answers = [
      await list(app, READER, `nope`),
      await list(app, READER, groupId, `nope`),
      await sign(app, WRITER, FILE, `nope`),
      await confirm(app, WRITER, `nope`),
      await cancel(app, WRITER, `nope`),
      await download(app, READER, `nope`),
      await remove(app, WRITER, `nope`),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(400)
      expect(await errorCode(answer)).toBe(`INVALID_REQUEST`)
    }
  })

  it(`refuses a sign body that is not a file's facts with INVALID_REQUEST, and signs nothing`, async () => {
    const { app, files } = await withNote()
    const bodies = [
      [FILE],
      `scan.pdf`,
      { ...FILE, size: 0 },
      { ...FILE, size: 1.5 },
      { ...FILE, name: ` ` },
      { ...FILE, kind: `task` },
      { ...FILE, recordId: noteId },
    ]
    for (const body of bodies) {
      const answer = await sign(app, WRITER, body)
      expect(answer.status).toBe(400)
      expect(await errorCode(answer)).toBe(`INVALID_REQUEST`)
    }
    expect(files.objects.size).toBe(0)
  })

  it(`signs for the path's note when the body names another note or group`, async () => {
    const { app, files } = await withNote()
    const signed = await sign(app, WRITER, { ...FILE, noteId: uuidV7(), groupId: otherGroupId })
    const { id, url } = (await signed.json()) as Signed
    files.put(url, BYTES)

    expect(((await (await confirm(app, WRITER, id)).json()) as { attachment: unknown }).attachment)
      .toMatchObject({ id, recordId: noteId })
  })

  it(`refuses a sign of a type no note may hold with FILE_TYPE`, async () => {
    const { app } = await withNote()
    const answer = await sign(app, WRITER, { ...FILE, contentType: `text/html` })

    expect(answer.status).toBe(400)
    expect(await errorCode(answer)).toBe(`FILE_TYPE`)
  })

  it(`refuses every file write with a read-only token, and writes nothing`, async () => {
    const built = await withNote()
    const { app, files } = built
    const id = await upload(built)
    const answers = [
      await sign(app, READER),
      await confirm(app, READER, id),
      await cancel(app, READER, id),
      await remove(app, READER, id),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(await errorCode(answer)).toBe(`TOKEN_SCOPE`)
    }
    expect([...files.objects.keys()]).toEqual([`attachments/${id}`])
  })

  it(`refuses every file route in another group, even one its owner belongs to`, async () => {
    const built = await withNote(otherGroupId)
    const { app, files } = built
    const answers = [
      await list(app, WRITER, otherGroupId),
      await sign(app, WRITER, FILE, otherGroupId),
      await confirm(app, WRITER, uuidV7(), otherGroupId),
      await cancel(app, WRITER, uuidV7(), otherGroupId),
      await download(app, WRITER, uuidV7(), otherGroupId),
      await remove(app, WRITER, uuidV7(), otherGroupId),
    ]

    for (const answer of answers) {
      expect(answer.status).toBe(403)
      expect(await errorCode(answer)).toBe(`TOKEN_SCOPE`)
    }
    expect(files.objects.size).toBe(0)
  })

  it(`refuses a read-write token's sign when its owner is only a viewer`, async () => {
    const { app } = await withNote(viewerGroupId)
    const answer = await sign(app, VIEWER_WRITER, FILE, viewerGroupId)

    expect(answer.status).toBe(403)
    expect(await errorCode(answer)).toBe(`ROLE_INSUFFICIENT`)
  })

  it(`answers 404 on every file route while the files are off`, async () => {
    const built = await withNote(groupId, buildApp(100, false, undefined, [], false))
    const { app } = built
    const id = uuidV7()
    const answers = [
      await list(app, WRITER),
      await sign(app, WRITER),
      await confirm(app, WRITER, id),
      await cancel(app, WRITER, id),
      await download(app, WRITER, id),
      await remove(app, WRITER, id),
    ]

    expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404, 404, 404, 404])
  })
})

describe(`token API: a note's files' errors`, () => {
  /** `error` as the resource answers it, with the shape `/api/call` gives it. */
  async function answer(error: Error) {
    const app = new Hono<TokenApiContext>()
      .get(`/`, () => {
        throw error
      })
      .onError((error, c) => NOTE_ATTACHMENTS_TOKEN_RESOURCE.errorResponse(c, error))
    const response = await app.request(`/`)
    return { status: response.status, ...((await response.json()) as { error: object }).error }
  }

  it(`answers a busy group with a retryable timeout`, async () => {
    expect(await answer(new GroupBusyError())).toEqual({
      status: 504,
      code: `timeout`,
      message: `The group is busy. Try again in a few seconds.`,
    })
  })

  it(`answers files off with 409 conflict FILES_OFF`, async () => {
    expect(await answer(new FilesOffError())).toMatchObject({
      status: 409,
      code: `conflict`,
      reason: `FILES_OFF`,
    })
  })

  it(`answers a plan refusal with 402 forbidden and the limit it names, as a note's`, async () => {
    const error = new PlanError(`PLAN_LIMIT_REACHED`, `storageBytes`, 10, true, `Full`)
    expect(await answer(error)).toMatchObject({
      status: 402,
      code: `forbidden`,
      reason: `PLAN_LIMIT_REACHED`,
      details: { entitlement: `storageBytes`, limit: 10 },
    })
  })

  it(`answers a reused idempotency key with 422 bad_request IDEMPOTENCY_KEY_REUSED`, async () => {
    expect(await answer(new IdempotencyError(`KEY_REUSED`, `already used`))).toMatchObject({
      status: 422,
      code: `bad_request`,
      reason: `IDEMPOTENCY_KEY_REUSED`,
      message: `already used`,
    })
  })

  it(`answers an in-progress idempotency key with 409 conflict IDEMPOTENCY_IN_PROGRESS`, async () => {
    expect(await answer(new IdempotencyError(`IN_PROGRESS`, `still running`))).toMatchObject({
      status: 409,
      code: `conflict`,
      reason: `IDEMPOTENCY_IN_PROGRESS`,
    })
  })

  it(`answers an invalid idempotency key with 400 bad_request IDEMPOTENCY_KEY_INVALID`, async () => {
    expect(await answer(new IdempotencyError(`INVALID_KEY`, `bad key`))).toMatchObject({
      status: 400,
      code: `bad_request`,
      reason: `IDEMPOTENCY_KEY_INVALID`,
    })
  })

  it(`answers an error it does not know with 500 INTERNAL_ERROR and a sentence that names nothing`, async () => {
    for (
      const error of [
        new Error(`secret detail`),
        new IdempotencyError(`INVALID_COMMAND`, `command name too long`),
      ]
    ) {
      expect(await answer(error)).toMatchObject({
        status: 500,
        code: `internal`,
        reason: `INTERNAL_ERROR`,
        message: `Request failed`,
      })
    }
  })

  it(`keeps DemoResetError and HTTPException answers from unhandledErrorResponse`, async () => {
    expect(await answer(new DemoResetError())).toMatchObject({
      status: 503,
      code: `internal`,
    })
    expect(await answer(new HTTPException(413, { message: `Payload Too Large` }))).toMatchObject({
      status: 413,
      code: `bad_request`,
      message: `Payload Too Large`,
    })
  })
})
