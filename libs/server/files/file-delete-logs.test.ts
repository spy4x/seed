/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { StorageError } from "@spy4x/server/storage"
import { createFileStore, deleteOrQueue, type ObjectStore, STAGING_PREFIX } from "./files.ts"

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d])
const STAGED = `${STAGING_PREFIX}0190a000-0000-7000-8000-000000000000`

interface Stored {
  bytes: Uint8Array
  contentType?: string
}

function fakeStore(objects = new Map<string, Stored>()) {
  const store: ObjectStore = {
    presignPut: () => Promise.resolve(`https://app.example.test/put`),
    presignGet: () => Promise.resolve(`https://app.example.test/get`),
    head: (_bucket, key) => {
      const object = objects.get(key)
      return Promise.resolve(
        object ? { size: object.bytes.length, contentType: object.contentType } : null,
      )
    },
    getRange: (_bucket, key, start, end) =>
      Promise.resolve(objects.get(key)?.bytes.slice(start, end + 1) ?? new Uint8Array()),
    copy: (_bucket, from, to) => {
      const object = objects.get(from)
      if (!object) return Promise.reject(new StorageError(`request_failed`, `copy failed`))
      objects.set(to, { ...object, bytes: object.bytes.slice() })
      return Promise.resolve()
    },
    delete: (_bucket, key) => {
      objects.delete(key)
      return Promise.resolve()
    },
    list: () => Promise.resolve({ objects: [] }),
    createMultipartUpload: () => Promise.resolve(`upload-1`),
    presignUploadPart: () => Promise.resolve(`https://app.example.test/part`),
    listParts: () => Promise.resolve([]),
    completeMultipartUpload: () => Promise.resolve(),
    abortMultipartUpload: () => Promise.resolve(),
  }
  return { store, objects }
}

function spyLog() {
  const warnings: { message: string; fields?: Record<string, unknown> }[] = []
  return {
    warnings,
    log: {
      warn: (message: string, fields?: Record<string, unknown>) =>
        warnings.push({ message, fields }),
    },
  }
}

Deno.test("confirmUpload logs a warning when deleting the staged upload fails after copy", async () => {
  const signed = { contentType: `image/png`, size: PNG.length }
  const makeStore = () => {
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
    return { internal, store }
  }

  const { internal, store } = makeStore()
  const { warnings, log } = spyLog()
  const files = createFileStore(store, fakeStore().store, `app-files`, { log })
  expect(await files.confirmUpload(STAGED, `k`, signed)).toEqual({
    success: true,
    output: signed,
  })
  expect(internal.objects.has(`k`)).toBe(true)
  expect(internal.objects.has(STAGED)).toBe(true)
  expect(warnings).toHaveLength(1)
  expect(warnings[0].message).toBe(`could not delete staged upload after copy`)
  expect(warnings[0].fields).toMatchObject({ bucket: `app-files`, stagingKey: STAGED })
  expect((warnings[0].fields?.error as Error).message).toBe(`delete staging failed`)

  // Without log, still confirms without crashing.
  const noLog = makeStore()
  const filesNoLog = createFileStore(noLog.store, fakeStore().store, `app-files`)
  expect(await filesNoLog.confirmUpload(STAGED, `k`, signed)).toEqual({
    success: true,
    output: signed,
  })
})

Deno.test("confirmUpload logs a warning when post-copy cleanup delete fails after checkStored throws", async () => {
  const signed = { contentType: `image/png`, size: PNG.length }
  const makeStore = () => {
    const down = fakeStore(new Map([[STAGED, { bytes: PNG, contentType: `image/png` }]]))
    const store: ObjectStore = {
      ...down.store,
      getRange: () => Promise.reject(new StorageError(`request_failed`, `getRange boom`)),
      delete(bucket, key) {
        if (key === `k`) return Promise.reject(new StorageError(`request_failed`, `delete boom`))
        return down.store.delete(bucket, key)
      },
    }
    return { down, store }
  }

  const { down, store } = makeStore()
  const { warnings, log } = spyLog()
  const files = createFileStore(store, fakeStore().store, `app-files`, { log })
  await expect(files.confirmUpload(STAGED, `k`, signed)).rejects.toThrow(`getRange boom`)
  expect(down.objects.has(`k`)).toBe(true)
  expect(warnings).toHaveLength(1)
  expect(warnings[0].message).toBe(`could not delete copied upload after confirm error`)
  expect(warnings[0].fields).toMatchObject({ bucket: `app-files`, key: `k` })
  expect((warnings[0].fields?.error as Error).message).toBe(`delete boom`)

  // Without log, still rethrows original error without crashing.
  const noLog = makeStore()
  const filesNoLog = createFileStore(noLog.store, fakeStore().store, `app-files`)
  await expect(filesNoLog.confirmUpload(STAGED, `k`, signed)).rejects.toThrow(`getRange boom`)
})

Deno.test("deleteOrQueue skips queue and warning when delete succeeds", async () => {
  const queued: string[] = []
  const { warnings, log } = spyLog()
  await deleteOrQueue(
    { delete: () => Promise.resolve() },
    `pictures/1`,
    (key) => (queued.push(key), Promise.resolve()),
    log,
  )
  expect(queued).toEqual([])
  expect(warnings).toEqual([])
})

Deno.test("deleteOrQueue queues without warning when delete fails and queue succeeds", async () => {
  const queued: string[] = []
  const { warnings, log } = spyLog()
  await deleteOrQueue(
    { delete: () => Promise.reject(new Error(`delete down`)) },
    `pictures/1`,
    (key) => (queued.push(key), Promise.resolve()),
    log,
  )
  expect(queued).toEqual([`pictures/1`])
  expect(warnings).toEqual([])
})

Deno.test("deleteOrQueue swallows queue failure and logs warning with both errors", async () => {
  const { warnings, log } = spyLog()
  const deleteError = new Error(`delete down`)
  const queueError = new Error(`db down`)
  await deleteOrQueue(
    { delete: () => Promise.reject(deleteError) },
    `pictures/1`,
    () => Promise.reject(queueError),
    log,
  )
  expect(warnings).toHaveLength(1)
  expect(warnings[0].message).toBe(`could not queue failed file deletion`)
  expect(warnings[0].fields).toEqual({
    key: `pictures/1`,
    error: queueError,
    deleteError,
  })

  // Without log, still resolves without throwing.
  await deleteOrQueue(
    { delete: () => Promise.reject(deleteError) },
    `pictures/1`,
    () => Promise.reject(queueError),
  )
})
