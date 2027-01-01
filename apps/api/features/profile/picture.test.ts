/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  AuthAuditEventType,
  PICTURE_MAX_BYTES,
  PictureCancelCommand,
  PictureConfirmCommand,
  PictureError,
  PictureRemoveCommand,
  PictureSignCommand,
  type User,
} from "@domain/identity"
import { ATTACHMENT_UPLOAD_BUDGET } from "@domain/attachments"
import { FileRefusal, FILES_OFF_STORE, FilesOffError, type FileStore } from "@server/files/files.ts"
import type { LedgerUpload, UploadRefusal } from "@server/files/upload-ledger.ts"
import type { UserProfileUpdatedEvent } from "../../cqrs/events.ts"
import {
  createPictureCancelHandler,
  createPictureConfirmHandler,
  createPictureRemoveHandler,
  createPictureSignHandler,
  createPictureStore,
  pictureAuditIdentifier,
  type PictureHandlerDependencies,
  type PictureStoreDatabase,
} from "./picture.ts"

const OLD_PICTURE = `0190a000-0000-7000-8000-0000000000aa`

/**
 * The handlers over an in-memory ledger and `users` row, and a file store that records its calls.
 * `confirm` makes the store refuse the moved bytes; `refuse` makes the ledger refuse the sign;
 * `storeDown` makes every delete fail.
 */
function setUp(
  options: {
    confirm?: FileRefusal
    confirmError?: Error
    failSet?: Error
    /** `set` stores the picture, then throws: the commit landed and its answer was lost. */
    loseAnswer?: Error
    refuse?: UploadRefusal
    storeDown?: boolean
    picture?: string | null
    gone?: boolean
    /** Throw from `pictures.unclaim` to verify the original store error still propagates. */
    failUnclaim?: Error
    /** Throw `confirmError` once so a retry can succeed. */
    failConfirmOnce?: boolean
    onConfirm?: (cancel: (id: string) => Promise<unknown>) => void
    /** Files are off (`FILES=false`): the handlers get `FILES_OFF_STORE`. */
    filesOff?: boolean
  } = {},
) {
  const calls: string[] = []
  const uploads = new Map<string, LedgerUpload & { settled: boolean; cancelled: boolean }>()
  let cancelUpload: (id: string) => Promise<unknown> = () => Promise.resolve()
  const emitted: UserProfileUpdatedEvent[] = []
  let picture: string | null = options.picture ?? null
  const queued: string[] = []
  const forgotten: string[] = []
  let staged = 0
  const files: FileStore = {
    // The multipart calls are not used here: each refuses, as with files off.
    ...FILES_OFF_STORE,
    bucket: `files`,
    signUpload(rule, file) {
      calls.push(`signUpload ${file.contentType} ${file.size}`)
      if (!rule.types.includes(file.contentType)) {
        return Promise.resolve({ success: false, error: FileRefusal.Type })
      }
      if (file.size > rule.maxBytes) {
        return Promise.resolve({ success: false, error: FileRefusal.Size })
      }
      const stagingKey = `uploads/tmp/${++staged}`
      return Promise.resolve({
        success: true,
        output: {
          url: `https://app.example.test/${stagingKey}`,
          headers: {
            "content-type": file.contentType,
          },
          stagingKey,
        },
      })
    },
    confirmUpload(stagingKey, key, signed) {
      calls.push(`confirmUpload ${stagingKey} ${key}`)
      if (options.onConfirm) options.onConfirm(cancelUpload)
      if (options.confirmError) {
        const error = options.confirmError
        if (options.failConfirmOnce) options.confirmError = undefined
        return Promise.reject(error)
      }
      return Promise.resolve(
        options.confirm === undefined
          ? { success: true, output: signed }
          : { success: false, error: options.confirm },
      )
    },
    signDownload: () => Promise.reject(new Error(`not used`)),
    delete(key) {
      calls.push(`delete ${key}`)
      return options.storeDown ? Promise.reject(new Error(`store down`)) : Promise.resolve()
    },
    read: () => Promise.reject(new Error(`not used`)),
    isReachable: () => Promise.resolve(true),
  }
  const dependencies: PictureHandlerDependencies = {
    files: options.filesOff ? FILES_OFF_STORE : files,
    budget: ATTACHMENT_UPLOAD_BUDGET,
    emit: (event) => emitted.push(event),
    pictures: {
      reserve(upload) {
        if (options.refuse) return Promise.resolve(options.refuse)
        uploads.set(upload.id, { ...upload, settled: false, cancelled: false })
        return Promise.resolve(null)
      },
      claim(id, userId) {
        const upload = uploads.get(id)
        if (!upload || upload.settled || upload.userId !== userId) return Promise.resolve(null)
        upload.settled = true
        return Promise.resolve(upload)
      },
      unclaim(id, userId) {
        if (options.failUnclaim) return Promise.reject(options.failUnclaim)
        const upload = uploads.get(id)
        if (upload && upload.settled && !upload.cancelled && upload.userId === userId) {
          upload.settled = false
        }
        return Promise.resolve()
      },
      release(id, userId) {
        const upload = uploads.get(id)
        if (upload && upload.userId === userId) {
          upload.settled = true
          upload.cancelled = true
        }
        return Promise.resolve()
      },
      set(userId, next) {
        if (options.failSet) return Promise.reject(options.failSet)
        if (options.gone) return Promise.resolve(null)
        const previous = picture
        picture = next?.id ?? null
        if (options.loseAnswer) return Promise.reject(options.loseAnswer)
        const user = { id: userId, pictureId: picture } as unknown as User
        return Promise.resolve({ user, previous })
      },
      queueDeletion(key) {
        queued.push(key)
        return Promise.resolve()
      },
      forgetDeletion(key) {
        forgotten.push(key)
        return Promise.resolve()
      },
    },
  }
  const actor = (userId: number) => ({ userId, sessionId: `s`, role: 1 }) as never
  const sign = (userId = 7, contentType = `image/png`, size = 1000) =>
    createPictureSignHandler(dependencies)(
      new PictureSignCommand({ actor: actor(userId), contentType, size }),
    )
  const confirm = (id: string, userId = 7) =>
    createPictureConfirmHandler(dependencies)(
      new PictureConfirmCommand({ actor: actor(userId), id, request: {} }),
    )
  const cancel = (id: string, userId = 7) =>
    createPictureCancelHandler(dependencies)(
      new PictureCancelCommand({ actor: actor(userId), id, request: {} }),
    )
  cancelUpload = (id) => cancel(id)
  const remove = (userId = 7) =>
    createPictureRemoveHandler(dependencies)(
      new PictureRemoveCommand({ actor: actor(userId), request: {} }),
    )
  return {
    calls,
    emitted,
    queued,
    forgotten,
    uploads,
    picture: () => picture,
    sign,
    confirm,
    cancel,
    remove,
  }
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  const error = await promise.then(() => null, (cause) => cause)
  expect(error).toBeInstanceOf(PictureError)
  return (error as PictureError).code
}

Deno.test("a picture is signed to a staging key and kept in the ledger with no record", async () => {
  const { sign, uploads } = setUp()
  const signed = await sign()
  expect(signed.url).toBe(`https://app.example.test/uploads/tmp/1`)
  expect(signed.headers).toEqual({ "content-type": `image/png` })
  expect(uploads.get(signed.id)).toMatchObject({
    recordKind: null,
    recordId: null,
    userId: 7,
    size: 1000,
  })
})

Deno.test("a phone's HEIC photo of 10 MiB is signed like any picture", async () => {
  const { sign } = setUp()
  const signed = await sign(7, `image/heic`, 10 * 1024 * 1024)
  expect(signed.headers).toEqual({ "content-type": `image/heic` })
})

Deno.test("a GIF, a PDF and a file over the limit are refused before anything is kept", async () => {
  const { sign, uploads } = setUp()
  expect(await refusal(sign(7, `image/gif`))).toBe(`FILE_TYPE`)
  expect(await refusal(sign(7, `application/pdf`))).toBe(`FILE_TYPE`)
  expect(await refusal(sign(7, `image/jpeg`, PICTURE_MAX_BYTES + 1))).toBe(`FILE_TOO_LARGE`)
  expect(uploads.size).toBe(0)
})

Deno.test("with files off, a picture upload is refused with FilesOffError and nothing is kept", async () => {
  const { sign, uploads } = setUp({ filesOff: true })
  const error = await sign().then(() => null, (cause) => cause)
  expect(error).toBeInstanceOf(FilesOffError)
  expect(uploads.size).toBe(0)
})

Deno.test("the shared ledger's refusals reach the person as the picture's own", async () => {
  expect(await refusal(setUp({ refuse: `UPLOAD_BUDGET` }).sign())).toBe(`UPLOAD_BUDGET`)
  expect(await refusal(setUp({ refuse: `UPLOADS_PENDING` }).sign())).toBe(`UPLOADS_PENDING`)
})

Deno.test("a confirm moves the bytes to pictures/<id>, deletes the old picture and tells the person's tabs", async () => {
  const { sign, confirm, calls, emitted, forgotten, picture } = setUp({ picture: OLD_PICTURE })
  const { id } = await sign()
  const { user } = await confirm(id)
  expect(user.pictureId).toBe(id)
  expect(picture()).toBe(id)
  expect(calls).toContain(`confirmUpload uploads/tmp/1 pictures/${id}`)
  expect(calls).toContain(`delete pictures/${OLD_PICTURE}`)
  expect(forgotten).toEqual([`pictures/${id}`, `pictures/${OLD_PICTURE}`])
  expect(emitted.map((event) => event.data.user.pictureId)).toEqual([id])
})

Deno.test("only the person who signed a picture confirms it", async () => {
  const { sign, confirm } = setUp()
  const { id } = await sign(7)
  expect(await refusal(confirm(id, 8))).toBe(`UPLOAD_NOT_FOUND`)
  await confirm(id, 7)
  expect(await refusal(confirm(id, 7))).toBe(`UPLOAD_NOT_FOUND`)
})

Deno.test("a file whose bytes are not the image it claims is refused and the picture stays", async () => {
  const { sign, confirm, emitted, picture } = setUp({
    confirm: FileRefusal.Content,
    picture: OLD_PICTURE,
  })
  const { id } = await sign()
  expect(await refusal(confirm(id))).toBe(`FILE_CONTENT`)
  expect(picture()).toBe(OLD_PICTURE)
  expect(emitted).toEqual([])
})

Deno.test("a picture confirmed after its account went away is deleted from the store", async () => {
  const { sign, confirm, calls } = setUp({ gone: true })
  const { id } = await sign()
  expect(await refusal(confirm(id))).toBe(`UPLOAD_NOT_FOUND`)
  expect(calls).toContain(`delete pictures/${id}`)
})

Deno.test("a picture saved by a commit whose answer was lost keeps its file", async () => {
  const { sign, confirm, calls, queued, picture } = setUp({
    loseAnswer: new Error(`write CONNECTION_CLOSED`),
  })
  const { id } = await sign()

  await expect(confirm(id)).rejects.toThrow(`CONNECTION_CLOSED`)

  expect(picture()).toBe(id)
  expect(calls).not.toContain(`delete pictures/${id}`)
  expect(queued).toEqual([])
})

Deno.test("a store failure after the copy during picture confirm deletes the copy or queues its deletion (#1602)", async () => {
  const transient = setUp({
    confirmError: new Error(`getRange failed`),
    failConfirmOnce: true,
    picture: OLD_PICTURE,
  })
  const first = await transient.sign()
  await expect(transient.confirm(first.id)).rejects.toThrow(`getRange failed`)
  expect(transient.calls).toContain(`delete pictures/${first.id}`)
  expect(transient.queued).toEqual([])
  expect(transient.picture()).toBe(OLD_PICTURE)
  // Transient error releases the claim so retrying succeeds and clears any queued deletion.
  expect((await transient.confirm(first.id)).user.pictureId).toBe(first.id)
  expect(transient.forgotten).toContain(`pictures/${first.id}`)

  const down = setUp({
    confirmError: new Error(`delete staging failed`),
    storeDown: true,
    picture: OLD_PICTURE,
  })
  const second = await down.sign()
  await expect(down.confirm(second.id)).rejects.toThrow(`delete staging failed`)
  expect(down.queued).toEqual([`pictures/${second.id}`])
  expect(down.picture()).toBe(OLD_PICTURE)

  const setFailedDown = setUp({
    failSet: new Error(`db unavailable`),
    storeDown: true,
    picture: OLD_PICTURE,
  })
  const third = await setFailedDown.sign()
  await expect(setFailedDown.confirm(third.id)).rejects.toThrow(`db unavailable`)
  expect(setFailedDown.queued).toEqual([])
  expect(setFailedDown.calls).not.toContain(`delete pictures/${third.id}`)

  const goneDown = setUp({ gone: true, storeDown: true })
  const fourth = await goneDown.sign()
  expect(await refusal(goneDown.confirm(fourth.id))).toBe(`UPLOAD_NOT_FOUND`)
  expect(goneDown.queued).toEqual([`pictures/${fourth.id}`])

  // With files off, confirm refuses before any copy and queues nothing.
  const filesOff = setUp({ filesOff: true })
  const offId = `0190a000-0000-7000-8000-000000000098`
  filesOff.uploads.set(offId, {
    id: offId,
    recordKind: null,
    recordId: null,
    userId: 7,
    stagingKey: `uploads/tmp/98`,
    name: `picture`,
    contentType: `image/png`,
    size: 1000,
    settled: false,
    cancelled: false,
  })
  await expect(filesOff.confirm(offId)).rejects.toBeInstanceOf(FilesOffError)
  expect(filesOff.queued).toEqual([])
  expect(await refusal(filesOff.confirm(offId))).toBe(`UPLOAD_NOT_FOUND`)
})

Deno.test("picture confirm keeps the claim on refusal, set error, cancel, and surfaces store error if unclaim throws", async () => {
  const refused = setUp({ confirm: FileRefusal.Content })
  const ref = await refused.sign()
  expect(await refusal(refused.confirm(ref.id))).toBe(`FILE_CONTENT`)
  expect(await refusal(refused.confirm(ref.id))).toBe(`UPLOAD_NOT_FOUND`)

  const setErr = setUp({ failSet: new Error(`db down`) })
  const se = await setErr.sign()
  await expect(setErr.confirm(se.id)).rejects.toThrow(`db down`)
  expect(await refusal(setErr.confirm(se.id))).toBe(`UPLOAD_NOT_FOUND`)

  let racingId = ``
  const racing = setUp({
    confirmError: new Error(`s3 flake`),
    failConfirmOnce: true,
    onConfirm: (cancel) => void cancel(racingId),
  })
  racingId = (await racing.sign()).id
  await expect(racing.confirm(racingId)).rejects.toThrow(`s3 flake`)
  expect(await refusal(racing.confirm(racingId))).toBe(`UPLOAD_NOT_FOUND`)

  const unclaimErr = setUp({
    confirmError: new Error(`s3 down`),
    failUnclaim: new Error(`unclaim db down`),
  })
  const ue = await unclaimErr.sign()
  await expect(unclaimErr.confirm(ue.id)).rejects.toThrow(`s3 down`)
})

Deno.test("a store that does not answer leaves the old picture queued for the worker", async () => {
  const { sign, confirm, forgotten } = setUp({ picture: OLD_PICTURE, storeDown: true })
  const { id } = await sign()
  await confirm(id)
  expect(forgotten).toEqual([`pictures/${id}`])
})

Deno.test("a cancelled upload can no longer be confirmed, and only its signer cancels it", async () => {
  const { sign, cancel, confirm } = setUp()
  const mine = await sign(7)
  await cancel(mine.id, 8)
  await cancel(mine.id, 7)
  expect(await refusal(confirm(mine.id))).toBe(`UPLOAD_NOT_FOUND`)
})

Deno.test("removing the picture deletes its file and tells the person's tabs; with none it changes nothing", async () => {
  const withPicture = setUp({ picture: OLD_PICTURE })
  const { user } = await withPicture.remove()
  expect(user.pictureId).toBe(null)
  expect(withPicture.calls).toEqual([`delete pictures/${OLD_PICTURE}`])
  expect(withPicture.emitted.length).toBe(1)

  const without = setUp()
  await without.remove()
  expect(without.calls).toEqual([])
  expect(without.emitted).toEqual([])
})

Deno.test("the audit row of a new picture and of a removed one say which it was (#453)", () => {
  expect(pictureAuditIdentifier({ id: OLD_PICTURE, contentType: `image/png` })).toBe(`picture`)
  expect(pictureAuditIdentifier(null)).toBe(`picture-removed`)
})

/** An in-memory database slice for {@link createPictureStore}: records every audit row written. */
function pictureStoreDb(options: { picture?: string | null; gone?: boolean } = {}) {
  let current: string | null = options.picture ?? null
  let transactions = 0
  const audits: Parameters<
    Parameters<PictureStoreDatabase[`begin`]>[0] extends (tx: infer Tx) => unknown
      ? Tx extends { authAudit: { insert: infer Insert } } ? Insert : never
      : never
  >[0][] = []
  const db: PictureStoreDatabase = {
    pictures: {
      reserve: () => Promise.resolve(null),
      claim: () => Promise.resolve(null),
      unclaim: () => Promise.resolve(),
      release: () => Promise.resolve(),
      queueDeletion: () => Promise.resolve(),
      forgetDeletion: () => Promise.resolve(),
    },
    begin: (work) => {
      transactions++
      return work({
        pictures: {
          set(userId, next) {
            if (options.gone) return Promise.resolve(null)
            const previous = current
            current = next?.id ?? null
            const user = { id: userId, pictureId: current } as unknown as User
            return Promise.resolve({ user, previous })
          },
        },
        authAudit: {
          insert(row) {
            audits.push(row)
            return Promise.resolve({ id: audits.length } as never)
          },
        },
      })
    },
  }
  return {
    store: createPictureStore(db),
    audits,
    transactions: () => transactions,
  }
}

Deno.test("createPictureStore audits a new picture and a removed one, and writes no audit row when removing none (#1623)", async () => {
  const { store, audits, transactions } = pictureStoreDb()

  // Removing when the person has no picture changes nothing and writes no audit row.
  const noop = await store.set(7, null, { ip: `192.0.2.1`, userAgent: `Firefox` })
  expect(noop?.previous).toBe(null)
  expect(audits).toEqual([])

  // Setting a picture writes the `picture` audit row inside the transaction.
  const added = await store.set(
    7,
    { id: OLD_PICTURE, contentType: `image/png` },
    { ip: `192.0.2.2`, userAgent: `Safari` },
  )
  expect(added?.previous).toBe(null)
  expect(added?.user.pictureId).toBe(OLD_PICTURE)
  expect(audits).toEqual([
    {
      userId: 7,
      eventType: AuthAuditEventType.PROFILE_UPDATED,
      identifier: `picture`,
      ip: `192.0.2.2`,
      userAgent: `Safari`,
    },
  ])

  // Removing an existing picture writes the `picture-removed` audit row inside the transaction.
  const removed = await store.set(7, null, { ip: `192.0.2.3`, userAgent: `Chrome` })
  expect(removed?.previous).toBe(OLD_PICTURE)
  expect(removed?.user.pictureId).toBe(null)
  expect(audits).toEqual([
    {
      userId: 7,
      eventType: AuthAuditEventType.PROFILE_UPDATED,
      identifier: `picture`,
      ip: `192.0.2.2`,
      userAgent: `Safari`,
    },
    {
      userId: 7,
      eventType: AuthAuditEventType.PROFILE_UPDATED,
      identifier: `picture-removed`,
      ip: `192.0.2.3`,
      userAgent: `Chrome`,
    },
  ])
  expect(transactions()).toBe(3)

  // Removing again now that the picture is gone writes nothing more.
  await store.set(7, null, {})
  expect(audits).toHaveLength(2)

  // A missing account returns null and writes no audit row.
  const missing = pictureStoreDb({ gone: true })
  expect(await missing.store.set(99, { id: OLD_PICTURE, contentType: `image/png` }, {})).toBe(null)
  expect(missing.audits).toEqual([])
})
