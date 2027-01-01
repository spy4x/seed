/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { FakeTime } from "@std/testing/time"
import { StorageError } from "@spy4x/server/storage"
import { TELEGRAM_VIDEO_MAX } from "../blog/blog-video-telegram.ts"
import {
  createFileStore,
  createServerFiles,
  downloadDisposition,
  FILE_URL_SECONDS,
  FileRefusal,
  fileRule,
  FILES_OFF_MESSAGE,
  FILES_OFF_STORE,
  FilesOffError,
  type ObjectStore,
  s3ServerFiles,
  SERVER_MULTIPART_BYTES,
  SERVER_TRANSFER_TIMEOUT_MS,
  STAGING_PREFIX,
} from "./files.ts"

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])
const HTML = new TextEncoder().encode(`<html><script>alert(1)</script></html>`)

/** One object the fake store holds. */
interface Stored {
  bytes: Uint8Array
  contentType?: string
}

/** A store that keeps objects in a map and records every call. Nothing opens a socket. */
function fakeStore(objects = new Map<string, Stored>(), fail = false) {
  const calls: { method: string; args: unknown[] }[] = []
  const record = (method: string, args: unknown[]) => {
    calls.push({ method, args })
    if (fail) throw new StorageError(`request_failed`, `${method} failed`)
  }
  const store: ObjectStore = {
    presignPut(...args) {
      record(`presignPut`, args)
      return Promise.resolve(`https://app.example.test/put/${args[1]}`)
    },
    presignGet(...args) {
      record(`presignGet`, args)
      return Promise.resolve(`https://app.example.test/get/${args[1]}`)
    },
    head(...args) {
      record(`head`, args)
      const object = objects.get(args[1])
      return Promise.resolve(
        object ? { size: object.bytes.length, contentType: object.contentType } : null,
      )
    },
    getRange(...args) {
      record(`getRange`, args)
      const [, key, start, end] = args
      return Promise.resolve(objects.get(key)?.bytes.slice(start, end + 1) ?? new Uint8Array())
    },
    copy(...args) {
      record(`copy`, args)
      const [, from, to] = args
      const object = objects.get(from)
      if (!object) throw new StorageError(`request_failed`, `copy failed with HTTP 404`)
      objects.set(to, { ...object, bytes: object.bytes.slice() })
      return Promise.resolve()
    },
    delete(...args) {
      record(`delete`, args)
      objects.delete(args[1])
      return Promise.resolve()
    },
    list(...args) {
      return Promise.resolve().then(() => {
        record(`list`, args)
        return { objects: [] }
      })
    },
    createMultipartUpload(...args) {
      record(`createMultipartUpload`, args)
      return Promise.resolve(`upload-1`)
    },
    presignUploadPart(...args) {
      record(`presignUploadPart`, args)
      return Promise.resolve(`https://app.example.test/part/${args[1]}/${args[3]}`)
    },
    listParts(...args) {
      record(`listParts`, args)
      return Promise.resolve([{ partNumber: 1, etag: `"e1"`, size: 5 }])
    },
    completeMultipartUpload(...args) {
      record(`completeMultipartUpload`, args)
      return Promise.resolve()
    },
    abortMultipartUpload(...args) {
      record(`abortMultipartUpload`, args)
      return Promise.resolve()
    },
  }
  return { store, calls, objects }
}

const images = fileRule([`image/png`, `image/jpeg`], 1000)

Deno.test("a rule refuses a type whose bytes the store cannot check, and a limit below one byte", () => {
  expect(() => fileRule([`image/svg+xml`], 1000)).toThrow(`image/svg+xml`)
  expect(() => fileRule([], 1000)).toThrow()
  expect(() => fileRule([`image/png`], 0)).toThrow(`limit`)
  expect(() => fileRule([`image/png`], 1.5)).toThrow(`limit`)
})

Deno.test("an upload is signed to a new staging key with the exact type and size, on the browser's client, for five minutes", async () => {
  const internal = fakeStore()
  const browser = fakeStore()
  const files = createFileStore(internal.store, browser.store, `app-files`)

  const signed = await files.signUpload(images, { contentType: `image/png`, size: 12 })
  const again = await files.signUpload(images, { contentType: `image/png`, size: 12 })
  if (!signed.success || !again.success) throw new Error(`refused`)
  const { stagingKey } = signed.output

  expect(stagingKey).toMatch(/^uploads\/tmp\/[0-9a-f-]{36}$/)
  expect(again.output.stagingKey).not.toBe(stagingKey)
  expect(signed.output).toEqual({
    url: `https://app.example.test/put/${stagingKey}`,
    headers: { "content-type": `image/png` },
    stagingKey,
  })
  expect(browser.calls[0]).toEqual({
    method: `presignPut`,
    args: [`app-files`, stagingKey, {
      contentType: `image/png`,
      contentLength: 12,
      expiresIn: FILE_URL_SECONDS,
    }],
  })
  expect(internal.calls).toEqual([])
})

for (
  const [type, contentType, bytes] of [
    [`text/plain`, `text/plain;charset=utf-8`, new TextEncoder().encode(`hello`)],
    [`text/plain`, `text/plain;x=${`a`.repeat(87)}`, new TextEncoder().encode(`hello`)],
    [`image/png`, `IMAGE/PNG`, PNG],
    [`image/png`, `image/png`, PNG],
  ] as const
) {
  Deno.test(`the ${type} rule signs ${contentType} unchanged and confirms its bytes`, async () => {
    const internal = fakeStore()
    const browser = fakeStore()
    const files = createFileStore(internal.store, browser.store, `app-files`)
    const file = { contentType, size: bytes.length }
    const signed = await files.signUpload(fileRule([type], 1000), file)

    if (!signed.success) throw new Error(`refused ${contentType}`)
    expect(signed.output.headers).toEqual({ "content-type": contentType })
    expect(browser.calls[0].args[2]).toMatchObject({ contentType })
    internal.objects.set(signed.output.stagingKey, { contentType, bytes })
    expect(await files.confirmUpload(signed.output.stagingKey, `k`, file))
      .toEqual({ success: true, output: file })
  })
}

for (const contentType of [`text/html`, `application/pdf`, `text/plain;charset=utf-8`]) {
  Deno.test(`the image rule refuses ${contentType} before signing`, async () => {
    const browser = fakeStore()
    const files = createFileStore(fakeStore().store, browser.store, `app-files`)
    expect(await files.signUpload(images, { contentType, size: 10 }))
      .toEqual({ success: false, error: FileRefusal.Type })
    expect(browser.calls).toEqual([])
  })
}

Deno.test("a hand-built rule that names a type the bytes cannot confirm signs nothing", async () => {
  const browser = fakeStore()
  const files = createFileStore(fakeStore().store, browser.store, `app-files`)
  const loose = { types: [`text/html`], maxBytes: 1000 }

  expect(await files.signUpload(loose, { contentType: `text/html`, size: 10 }))
    .toEqual({ success: false, error: FileRefusal.Type })
  expect(browser.calls).toEqual([])
})

Deno.test("an upload larger than the limit, empty, or of no whole size is refused", async () => {
  const browser = fakeStore()
  const files = createFileStore(fakeStore().store, browser.store, `app-files`)

  for (const size of [1001, 0, -1, 2.5, Number.NaN]) {
    expect(await files.signUpload(images, { contentType: `image/png`, size }))
      .toEqual({ success: false, error: FileRefusal.Size })
  }
  expect(await files.signUpload(images, { contentType: `image/png`, size: 1000 }))
    .toMatchObject({ success: true })
  expect(browser.calls.length).toBe(1)
})

const STAGED = `${STAGING_PREFIX}0190a000-0000-7000-8000-000000000000`

Deno.test("a confirmed upload is moved from its staging key to the feature's key, and the copy is checked", async () => {
  const internal = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
  const files = createFileStore(internal.store, fakeStore().store, `app-files`)
  const signed = { contentType: `image/png`, size: PNG.length }

  expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({ success: true, output: signed })
  expect([...internal.objects.keys()]).toEqual([`k`])
  expect(internal.calls.find((call) => call.method === `copy`)?.args)
    .toEqual([`app-files`, STAGED, `k`])
  expect(internal.calls.find((call) => call.method === `getRange`)?.args)
    .toEqual([`app-files`, `k`, 0, 511])
})

Deno.test("an HTML page uploaded as a PNG is refused, and neither copy is kept", async () => {
  const internal = fakeStore(new Map([[STAGED, { bytes: HTML, contentType: `image/png` }]]))
  const files = createFileStore(internal.store, fakeStore().store, `app-files`)

  expect(await files.confirmUpload(STAGED, `k`, { contentType: `image/png`, size: HTML.length }))
    .toEqual({ success: false, error: FileRefusal.Content })
  expect(internal.objects.size).toBe(0)
})

Deno.test("confirm refuses a staging key outside the staging prefix and a feature key inside it", async () => {
  const internal = fakeStore(new Map([[`notes/a`, { bytes: PNG, contentType: `image/png` }]]))
  const files = createFileStore(internal.store, fakeStore().store, `app-files`)
  const signed = { contentType: `image/png`, size: PNG.length }

  await expect(files.confirmUpload(`notes/a`, `notes/b`, signed)).rejects.toThrow(STAGING_PREFIX)
  await expect(files.confirmUpload(STAGED, `${STAGING_PREFIX}x`, signed)).rejects
    .toThrow(STAGING_PREFIX)
  expect(internal.calls).toEqual([])
})

Deno.test("an upload of another size, another stored type or no stored type is refused, and neither copy is kept", async () => {
  for (
    const [stored, signed, error] of [
      [{ bytes: PNG, contentType: `image/png` }, { contentType: `image/png`, size: 99 }, 2],
      [{ bytes: PNG, contentType: `image/jpeg` }, { contentType: `image/png`, size: 12 }, 1],
      [{ bytes: PNG }, { contentType: `image/png`, size: 12 }, 1],
    ] as const
  ) {
    const internal = fakeStore(new Map([[STAGED, stored]]))
    const files = createFileStore(internal.store, fakeStore().store, `app-files`)

    expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({ success: false, error })
    expect(internal.objects.size).toBe(0)
  }
})

Deno.test("confirming a key nothing was uploaded to reports it missing and deletes nothing", async () => {
  const internal = fakeStore()
  const files = createFileStore(internal.store, fakeStore().store, `app-files`)

  expect(await files.confirmUpload(STAGED, `k`, { contentType: `image/png`, size: 12 }))
    .toEqual({ success: false, error: FileRefusal.Missing })
  expect(internal.calls.map((call) => call.method)).toEqual([`head`])
})

Deno.test("a store failure after the copy deletes the copied object instead of leaving it behind (#1602)", async () => {
  const signed = { contentType: `image/png`, size: PNG.length }

  for (const failingStep of [`head-copy`, `getRange-copy`] as const) {
    let fail = true
    const internal = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
    const store: ObjectStore = {
      ...internal.store,
      head(bucket, key) {
        if (fail && failingStep === `head-copy` && key === `k`) {
          return Promise.reject(new StorageError(`request_failed`, `head copy failed`))
        }
        return internal.store.head(bucket, key)
      },
      getRange(bucket, key, start, end) {
        if (fail && failingStep === `getRange-copy` && key === `k`) {
          return Promise.reject(new StorageError(`request_failed`, `getRange copy failed`))
        }
        return internal.store.getRange(bucket, key, start, end)
      },
    }
    const files = createFileStore(store, fakeStore().store, `app-files`)

    await expect(files.confirmUpload(STAGED, `k`, signed)).rejects.toThrow(/failed/)
    expect(internal.objects.has(`k`), failingStep).toBe(false)
    expect(internal.objects.has(STAGED), failingStep).toBe(true)
    fail = false
    expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({
      success: true,
      output: signed,
    })
    expect(internal.objects.has(STAGED), failingStep).toBe(false)
  }

  const down = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
  const storeDown: ObjectStore = {
    ...down.store,
    getRange: () => Promise.reject(new StorageError(`request_failed`, `getRange boom`)),
    delete(bucket, key) {
      if (key === `k`) return Promise.reject(new StorageError(`request_failed`, `delete boom`))
      return down.store.delete(bucket, key)
    },
  }
  const filesDown = createFileStore(storeDown, fakeStore().store, `app-files`)
  await expect(filesDown.confirmUpload(STAGED, `k`, signed)).rejects.toThrow(`getRange boom`)
  expect(down.objects.has(`k`)).toBe(true)
})

Deno.test("a failed delete of the staged upload after copy still confirms a valid copy", async () => {
  const signed = { contentType: `image/png`, size: PNG.length }
  const internal = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
  const store: ObjectStore = {
    ...internal.store,
    delete(bucket, key) {
      if (key === STAGED) {
        return Promise.reject(new StorageError(`request_failed`, `delete staging failed`))
      }
      return internal.store.delete(bucket, key)
    },
  }
  const files = createFileStore(store, fakeStore().store, `app-files`)

  expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({
    success: true,
    output: signed,
  })
  expect(internal.objects.has(`k`)).toBe(true)
  expect(internal.objects.has(STAGED)).toBe(true)
})

Deno.test("a failed delete of the staged upload still refuses a bad copy and deletes the copy", async () => {
  const signed = { contentType: `image/png`, size: PNG.length + 1 }
  const internal = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
  const store: ObjectStore = {
    ...internal.store,
    delete(bucket, key) {
      if (key === STAGED) {
        return Promise.reject(new StorageError(`request_failed`, `delete staging failed`))
      }
      return internal.store.delete(bucket, key)
    },
  }
  const files = createFileStore(store, fakeStore().store, `app-files`)

  expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({
    success: false,
    error: FileRefusal.Size,
  })
  expect(internal.objects.has(`k`)).toBe(false)
  expect(internal.objects.has(STAGED)).toBe(true)
})

Deno.test("a download is signed on the browser's client with the checked type and its disposition", async () => {
  const browser = fakeStore()
  const files = createFileStore(fakeStore().store, browser.store, `app-files`)

  await files.signDownload(`k`, { contentType: `text/plain`, filename: `notes.txt` })

  expect(browser.calls).toEqual([{
    method: `presignGet`,
    args: [`app-files`, `k`, {
      expiresIn: FILE_URL_SECONDS,
      responseContentType: `text/plain`,
      responseContentDisposition: `attachment; filename="notes.txt"; filename*=UTF-8''notes.txt`,
    }],
  }])
})

Deno.test("an image is shown in place and every other file is saved", () => {
  expect(downloadDisposition(`image/png`, `a.png`)).toMatch(/^inline;/)
  expect(downloadDisposition(`text/plain`, `a.txt`)).toMatch(/^attachment;/)
  expect(downloadDisposition(`application/pdf`, `a.pdf`)).toMatch(/^attachment;/)
})

Deno.test("an image a caller must have saved is served as an attachment", () => {
  expect(downloadDisposition(`image/png`, `a.png`, `attachment`)).toMatch(/^attachment;/)
})

Deno.test("a file name cannot break out of its header, and keeps its letters in the UTF-8 part", () => {
  expect(downloadDisposition(`text/plain`, `Отчёт "1"\r\n.txt`)).toBe(
    `attachment; filename="_____ _1___.txt"; ` +
      `filename*=UTF-8''%D0%9E%D1%82%D1%87%D1%91%D1%82%20%221%22%0D%0A.txt`,
  )
  expect(downloadDisposition(`text/plain`, ``)).toBe(
    `attachment; filename="file"; filename*=UTF-8''`,
  )
})

Deno.test("a file name with an apostrophe, parentheses or a star percent-encodes them in filename* (#1632)", () => {
  expect(downloadDisposition(`text/plain`, `Bob's (1)*.txt`)).toBe(
    `attachment; filename="Bob's (1)*.txt"; filename*=UTF-8''Bob%27s%20%281%29%2A.txt`,
  )
})

Deno.test("a multipart part is signed on the browser's client for five minutes; the other calls use the internal one", async () => {
  const internal = fakeStore()
  const browser = fakeStore()
  const files = createFileStore(internal.store, browser.store, `app-files`)

  expect(await files.startMultipart(`v/a.mp4`, `video/mp4`)).toBe(`upload-1`)
  expect(await files.signPart(`v/a.mp4`, `upload-1`, 3))
    .toBe(`https://app.example.test/part/v/a.mp4/3`)
  const parts = await files.listParts(`v/a.mp4`, `upload-1`)
  await files.completeMultipart(`v/a.mp4`, `upload-1`, parts)
  await files.abortMultipart(`v/a.mp4`, `upload-1`)

  expect(browser.calls).toEqual([{
    method: `presignUploadPart`,
    args: [`app-files`, `v/a.mp4`, `upload-1`, 3, { expiresIn: FILE_URL_SECONDS }],
  }])
  expect(internal.calls).toEqual([
    {
      method: `createMultipartUpload`,
      args: [`app-files`, `v/a.mp4`, { contentType: `video/mp4` }],
    },
    { method: `listParts`, args: [`app-files`, `v/a.mp4`, `upload-1`] },
    {
      method: `completeMultipartUpload`,
      args: [`app-files`, `v/a.mp4`, `upload-1`, [{ partNumber: 1, etag: `"e1"` }]],
    },
    { method: `abortMultipartUpload`, args: [`app-files`, `v/a.mp4`, `upload-1`] },
  ])
})

Deno.test("a stored object of the expected size, type and bytes passes the check, and any other is deleted", async () => {
  const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  const internal = fakeStore(
    new Map([
      [`good`, { bytes: MP4, contentType: `video/mp4` }],
      [`html`, { bytes: HTML, contentType: `video/mp4` }],
    ]),
  )
  const files = createFileStore(internal.store, fakeStore().store, `app-files`)

  expect(await files.checkStored(`good`, { contentType: `video/mp4`, size: MP4.length }))
    .toEqual({ success: true, output: { contentType: `video/mp4`, size: MP4.length } })
  expect(await files.checkStored(`html`, { contentType: `video/mp4`, size: HTML.length }))
    .toEqual({ success: false, error: FileRefusal.Content })
  expect(await files.checkStored(`gone`, { contentType: `video/mp4`, size: 1 }))
    .toEqual({ success: false, error: FileRefusal.Missing })
  expect([...internal.objects.keys()]).toEqual([`good`])
})

Deno.test("the store counts as reachable only when a listing succeeds", async () => {
  const up = createFileStore(fakeStore().store, fakeStore().store, `app-files`)
  const down = createFileStore(fakeStore(new Map(), true).store, fakeStore().store, `app-files`)

  expect(await up.isReachable()).toBe(true)
  expect(await down.isReachable()).toBe(false)
})

Deno.test("the store of a server with files off refuses every call with FilesOffError", async () => {
  const rule = fileRule([`image/png`], 10)
  const calls: [string, () => Promise<unknown>][] = [
    [`signUpload`, () => FILES_OFF_STORE.signUpload(rule, { contentType: `image/png`, size: 1 })],
    [`confirmUpload`, () =>
      FILES_OFF_STORE.confirmUpload(`${STAGING_PREFIX}a`, `b`, {
        contentType: `image/png`,
        size: 1,
      })],
    [
      `signDownload`,
      () => FILES_OFF_STORE.signDownload(`a`, { contentType: `image/png`, filename: `a` }),
    ],
    [`delete`, () => FILES_OFF_STORE.delete(`a`)],
    [`read`, () => FILES_OFF_STORE.read(`a`)],
    [`readRange`, () => FILES_OFF_STORE.readRange(`a`, () => null)],
    [`isReachable`, () => FILES_OFF_STORE.isReachable()],
    [`put`, () => FILES_OFF_STORE.put(`a`, new Uint8Array([1]))],
    [`putStream`, () => FILES_OFF_STORE.putStream!(`a`, async () => {})],
    [`deleteOlderThan`, () => FILES_OFF_STORE.deleteOlderThan(`a/`, new Date(0))],
    [`checkStored`, () => FILES_OFF_STORE.checkStored(`a`, { contentType: `video/mp4`, size: 1 })],
    [`startMultipart`, () => FILES_OFF_STORE.startMultipart(`a`, `video/mp4`)],
    [`signPart`, () => FILES_OFF_STORE.signPart(`a`, `u`, 1)],
    [`listParts`, () => FILES_OFF_STORE.listParts(`a`, `u`)],
    [`completeMultipart`, () => FILES_OFF_STORE.completeMultipart(`a`, `u`, [])],
    [`abortMultipart`, () => FILES_OFF_STORE.abortMultipart(`a`, `u`)],
  ]
  for (const [name, call] of calls) {
    const error = await call().then(() => null, (error: unknown) => error)
    expect(error, name).toBeInstanceOf(FilesOffError)
    expect((error as FilesOffError).message, name).toBe(FILES_OFF_MESSAGE)
  }
})

/** A fake server-files object store that supports single uploads and multipart uploads. */
function fakeServerStore(options: { failPart?: number; networkErrorPart?: number } = {}) {
  const objects = new Map<string, Uint8Array>()
  const parts = new Map<number, Uint8Array>()
  const calls: string[] = []
  const store = {
    ...fakeStore().store,
    upload(_bucket: string, key: string, body: Uint8Array | string) {
      calls.push(`upload:${key}`)
      const bytes = typeof body === `string` ? new TextEncoder().encode(body) : body.slice()
      objects.set(key, bytes)
      return Promise.resolve()
    },
    createMultipartUpload(_bucket: string, key: string) {
      calls.push(`createMultipart:${key}`)
      return Promise.resolve(`up-1`)
    },
    presignUploadPart(_bucket: string, key: string, _uploadId: string, partNumber: number) {
      calls.push(`signPart:${partNumber}`)
      return Promise.resolve(
        `https://s3.example.test/${key}?partNumber=${partNumber}&X-Amz-Signature=secret123`,
      )
    },
    completeMultipartUpload(
      _bucket: string,
      key: string,
      _uploadId: string,
      done: { partNumber: number; etag: string }[],
    ) {
      calls.push(`complete:${done.map((p) => `${p.partNumber}:${p.etag}`).join(`,`)}`)
      const joined = done.map((p) => parts.get(p.partNumber)!)
      const total = joined.reduce((sum, part) => sum + part.length, 0)
      const out = new Uint8Array(total)
      let offset = 0
      for (const part of joined) {
        out.set(part, offset)
        offset += part.length
      }
      objects.set(key, out)
      return Promise.resolve()
    },
    abortMultipartUpload(_bucket: string, key: string) {
      calls.push(`abort:${key}`)
      parts.clear()
      return Promise.resolve()
    },
  }
  const fetcher: typeof fetch = (input, init) => {
    const url = new URL(typeof input === `string` ? input : input.toString())
    const partNumber = Number(url.searchParams.get(`partNumber`))
    if (options.networkErrorPart === partNumber) {
      return Promise.reject(new TypeError(`fetch failed for ${url.toString()}`))
    }
    if (options.failPart === partNumber) {
      return Promise.resolve(new Response(`fail`, { status: 503 }))
    }
    const body = (init?.body as Uint8Array).slice()
    parts.set(partNumber, body)
    return Promise.resolve(
      new Response(null, { status: 200, headers: { etag: `"p${partNumber}"` } }),
    )
  }
  return { store, fetcher, objects, parts, calls }
}

Deno.test("readRange reads only the range the caller picks from the size, clamped to the object", async () => {
  const objects = new Map([[`v.mp4`, { bytes: Uint8Array.from({ length: 10 }, (_, i) => i) }]])
  const fake = fakeStore(objects)
  const files = createServerFiles(fake.store as never, `app-files`)

  const seen: number[] = []
  const answer = await files.readRange(`v.mp4`, (size) => (seen.push(size), { start: 7, end: 99 }))

  expect(seen).toEqual([10])
  expect(answer).toEqual({
    size: 10,
    range: { start: 7, end: 9 },
    bytes: new Uint8Array([7, 8, 9]),
  })
  expect(fake.calls.map((call) => call.method)).toEqual([`head`, `getRange`])
  expect(fake.calls[1].args).toEqual([`app-files`, `v.mp4`, 7, 9])
})

Deno.test("readRange answers null for a missing object and reads nothing when no range is picked", async () => {
  const objects = new Map([
    [`empty`, { bytes: new Uint8Array() }],
    [`v.mp4`, { bytes: new Uint8Array([1, 2]) }],
  ])
  const fake = fakeStore(objects)
  const files = createServerFiles(fake.store as never, `app-files`)

  expect(await files.readRange(`gone`, () => ({ start: 0, end: 0 }))).toBeNull()
  expect(await files.readRange(`empty`, () => ({ start: 0, end: 0 }))).toEqual({
    size: 0,
    range: null,
    bytes: new Uint8Array(),
  })
  expect(await files.readRange(`v.mp4`, () => null)).toEqual({
    size: 2,
    range: null,
    bytes: new Uint8Array(),
  })
  expect(fake.calls.map((call) => call.method)).toEqual([`head`, `head`, `head`])
})

Deno.test("putStream uses a single upload when the stream fits inside one part (#1604)", async () => {
  const fake = fakeServerStore()
  const files = createServerFiles(fake.store, `app-files`, {
    fetch: fake.fetcher,
    partSize: 16,
  })
  const size = await files.putStream!(`data-exports/a.zip`, async (push) => {
    await push(new Uint8Array([1, 2, 3, 4]))
    await push(new Uint8Array([5, 6, 7]))
  }, `application/zip`)

  expect(size).toBe(7)
  expect(fake.objects.get(`data-exports/a.zip`)).toEqual(new Uint8Array([1, 2, 3, 4, 5, 6, 7]))
  expect(fake.calls).toEqual([`upload:data-exports/a.zip`])
})

Deno.test("putStream uploads fixed-size parts and completes multipart when past one part (#1604)", async () => {
  const fake = fakeServerStore()
  const files = createServerFiles(fake.store, `app-files`, {
    fetch: fake.fetcher,
    partSize: 8,
  })
  const expected = Uint8Array.from({ length: 20 }, (_, i) => i + 1)
  const size = await files.putStream!(`data-exports/big.zip`, async (push) => {
    await push(expected.subarray(0, 5))
    await push(expected.subarray(5, 17))
    await push(expected.subarray(17))
  }, `application/zip`)

  expect(size).toBe(20)
  expect(fake.objects.get(`data-exports/big.zip`)).toEqual(expected)
  expect(fake.parts.get(1)?.length).toBe(8)
  expect(fake.parts.get(2)?.length).toBe(8)
  expect(fake.parts.get(3)?.length).toBe(4)
  expect(fake.calls).toEqual([
    `createMultipart:data-exports/big.zip`,
    `signPart:1`,
    `signPart:2`,
    `signPart:3`,
    `complete:1:"p1",2:"p2",3:"p3"`,
  ])
})

Deno.test("putStream aborts the multipart upload on failure without leaking the signed URL (#1604)", async () => {
  for (const options of [{ failPart: 2 }, { networkErrorPart: 2 }]) {
    const fake = fakeServerStore(options)
    const files = createServerFiles(fake.store, `app-files`, {
      fetch: fake.fetcher,
      partSize: 4,
    })
    const error = await files.putStream!(`data-exports/bad.zip`, async (push) => {
      await push(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]))
    }, `application/zip`).then(() => null, (err: unknown) => err as Error)

    expect(error).toBeInstanceOf(Error)
    expect(error!.message).not.toContain(`secret123`)
    expect(fake.calls).toContain(`abort:data-exports/bad.zip`)
    expect(fake.objects.size).toBe(0)
  }
})

/** A store that logs `<name>:<method>` for every call into `log`. */
function taggedStore(name: string, log: string[]) {
  const note = <T>(method: string, value: T) => () => (log.push(`${name}:${method}`), value)
  return {
    upload: () => Promise.resolve(note(`upload`, undefined)()),
    delete: () => Promise.resolve(note(`delete`, undefined)()),
    list: () => Promise.resolve(note(`list`, { objects: [] })()),
    head: () => Promise.resolve(note(`head`, { size: 3 })()),
    getRange: () => Promise.resolve(note(`getRange`, new Uint8Array([1, 2, 3]))()),
    createMultipartUpload: () => Promise.resolve(note(`createMultipartUpload`, `u`)()),
    presignUploadPart: () => Promise.resolve(note(`presignUploadPart`, `https://x.test/p`)()),
    completeMultipartUpload: () => Promise.resolve(note(`completeMultipartUpload`, undefined)()),
    abortMultipartUpload: () => Promise.resolve(note(`abortMultipartUpload`, undefined)()),
  } as never
}

Deno.test("the server transfer deadline fits the largest whole file", () => {
  expect(SERVER_TRANSFER_TIMEOUT_MS).toBe(600_000)
  // The slowest link a multipart part's one minute allows.
  const bytesPerMs = SERVER_MULTIPART_BYTES / 60_000
  expect(SERVER_TRANSFER_TIMEOUT_MS * bytesPerMs).toBeGreaterThanOrEqual(TELEGRAM_VIDEO_MAX)
})

Deno.test("whole-file transfers go to the transfer client and every other call to the main one", async () => {
  const log: string[] = []
  const files = createServerFiles(taggedStore(`main`, log), `app-files`, {
    transfer: taggedStore(`transfer`, log),
  })

  await files.put(`a`, new Uint8Array([1]))
  await files.read(`a`)
  await files.readRange(`a`, () => ({ start: 0, end: 1 }))
  await files.putStream!(`b`, (push) => push(new Uint8Array([1])), `application/zip`)
  await files.delete(`a`)
  await files.deleteOlderThan(`p/`, new Date())

  expect(log).toEqual([
    `transfer:upload`,
    `main:head`,
    `transfer:getRange`,
    `main:head`,
    `transfer:getRange`,
    `transfer:upload`,
    `main:delete`,
    `main:list`,
  ])
})

Deno.test("a multipart stream calls the main client for every step", async () => {
  const log: string[] = []
  const store = taggedStore(`main`, log)
  const files = createServerFiles(store, `app-files`, {
    transfer: taggedStore(`transfer`, log),
    partSize: 2,
    fetch: () => Promise.resolve(new Response(null, { headers: { etag: `"e"` } })),
  })

  await files.putStream!(`b`, (push) => push(new Uint8Array([1, 2, 3])), `application/zip`)

  expect(log).toEqual([
    `main:createMultipartUpload`,
    `main:presignUploadPart`,
    `main:presignUploadPart`,
    `main:completeMultipartUpload`,
  ])
})

Deno.test("without a transfer client every call goes to the one store", async () => {
  const log: string[] = []
  const files = createServerFiles(taggedStore(`main`, log), `app-files`)

  await files.put(`a`, new Uint8Array([1]))
  await files.read(`a`)

  expect(log).toEqual([`main:upload`, `main:head`, `main:getRange`])
})

Deno.test("read passes the caller's signal to both store calls, and none without one", async () => {
  const seen: (AbortSignal | undefined)[] = []
  const store = {
    head: (_bucket: string, _key: string, options?: { signal?: AbortSignal }) => {
      seen.push(options?.signal)
      return Promise.resolve({ size: 3 })
    },
    getRange: (
      _bucket: string,
      _key: string,
      _start: number,
      _end: number,
      options?: { signal?: AbortSignal },
    ) => {
      seen.push(options?.signal)
      return Promise.resolve(new Uint8Array([1, 2, 3]))
    },
  } as never
  const files = createServerFiles(store, `app-files`)
  const { signal } = new AbortController()

  await files.read(`a`, { signal })
  await files.read(`a`)

  expect(seen.map((one) => one === signal)).toEqual([true, true, false, false])
  expect(seen.slice(2)).toEqual([undefined, undefined])
})

Deno.test("s3ServerFiles gives a small call 30 seconds and a whole-file transfer ten minutes", async () => {
  const realFetch = globalThis.fetch
  const time = new FakeTime()
  let sent = 0
  globalThis.fetch = (_input, init) => {
    sent++
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener(`abort`, () => reject(new Error(`aborted`)))
    })
  }
  try {
    const files = s3ServerFiles({
      endpoint: `http://store.example.test`,
      region: `us-east-1`,
      accessKeyId: `key`,
      secretAccessKey: `secret`,
      bucket: `app-files`,
    })
    const outcome = (promise: Promise<unknown>) => {
      const result: { error?: Error } = {}
      promise.catch((error: Error) => void (result.error = error))
      return result
    }
    const deleted = outcome(files.delete(`a`))
    const put = outcome(files.put(`a`, new Uint8Array([1])))

    // Signing is async: both deadlines start only once both requests are sent.
    for (let i = 0; i < 1000 && sent < 2; i++) await time.tickAsync(0)
    expect(sent).toBe(2)
    await time.tickAsync(30_001)
    await time.tickAsync(0)
    expect(deleted.error).toBeInstanceOf(StorageError)
    expect(put.error).toBeUndefined()

    await time.tickAsync(SERVER_TRANSFER_TIMEOUT_MS - 30_001)
    await time.tickAsync(0)
    expect(put.error).toBeInstanceOf(StorageError)
  } finally {
    globalThis.fetch = realFetch
    time.restore()
  }
})
