import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { Attachment, AttachmentListResult } from "@domain/attachments"
import {
  attachment,
  deferred,
  fakeCalls,
  file,
  GROUP,
  NOTE,
  settle,
  usage,
} from "./attachment-fixtures.ts"
import { createAttachmentsStore } from "./attachments.ts"

describe(`reconnecting to a note's files (#2704)`, () => {
  const image = attachment(`0199c3a0-0000-7000-8000-000000000003`, `map.png`, `image/png`)
  const scan = attachment(`0199c3a0-0000-7000-8000-000000000101`, `scan.pdf`)

  for (const first of [`list`, `confirm`]) {
    it(`restores files once and keeps the upload's row when ${first} arrives first`, async () => {
      let reads = 0
      const retry = deferred<AttachmentListResult>()
      const confirm = deferred<{ attachment: Attachment }>()
      const { dependencies, setOnline } = fakeCalls({
        list: () => ++reads === 1 ? Promise.reject(new Error(`offline`)) : retry.promise,
        confirm: () => confirm.promise,
      })
      const store = createAttachmentsStore(dependencies)
      setOnline(false)
      await store.open(GROUP, NOTE)
      store.add([file(scan.name)])
      const id = store.rows.value[0].id
      setOnline(true)
      const flushing = Promise.all([store.flush(), store.flush()])
      expect(reads).toBe(2)
      await settle()
      expect(store.rows.value[0].status).toBe(`checking`)
      if (first === `confirm`) {
        confirm.resolve({ attachment: scan })
        await settle()
      }
      retry.resolve({ attachments: [image, scan], usage })
      await settle()
      expect(store.rows.value.map((row) => row.id)).toEqual([image.id, id])
      confirm.resolve({ attachment: scan })
      await flushing
      expect(store.error.value).toBeNull()
      expect(store.usage.value).toEqual(usage)
      expect(store.rows.value).toMatchObject([
        { status: `ready`, src: `https://files.test/get/${image.id}` },
        { status: `ready`, id, fileId: scan.id },
      ])
    })
  }

  it(`does not bring a cancelled upload back from a stale list`, async () => {
    const retry = deferred<AttachmentListResult>()
    const confirm = deferred<{ attachment: Attachment }>()
    const { dependencies, calls } = fakeCalls({
      list: () => Promise.reject(new Error(`offline`)),
      confirm: () => confirm.promise,
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    dependencies.list = () => retry.promise
    store.add([file(scan.name)])
    const flushing = store.flush()
    await settle()
    store.cancel(store.rows.value[0].id)
    retry.resolve({ attachments: [scan], usage })
    confirm.resolve({ attachment: scan })
    await flushing
    expect(calls).toContain(`remove ${scan.id}`)
    expect(store.rows.value).toEqual([])
    expect(store.usage.value).toMatchObject({ files: 2, bytes: usage.bytes - scan.size })
  })

  it(`uploads through a second failure and stops reading after an empty success`, async () => {
    let reads = 0
    const { dependencies, setOnline } = fakeCalls({
      list: () =>
        ++reads < 3
          ? Promise.reject(new Error(`failed ${reads}`))
          : Promise.resolve({ attachments: [], usage }),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    setOnline(false)
    store.add([file(scan.name)])
    await store.flush()
    expect(reads).toBe(1)
    setOnline(true)
    await store.flush()
    expect(store.error.value).toEqual({ text: `failed 2` })
    expect(store.rows.value[0].status).toBe(`ready`)
    await store.flush()
    await store.flush()
    expect(store.error.value).toBeNull()
    expect(store.rows.value[0].fileId).toBe(scan.id)
    expect(store.usage.value).toMatchObject({ files: 4, bytes: usage.bytes + scan.size })
    await store.open(GROUP, null)
    await store.flush()
    expect(reads).toBe(3)
  })

  for (const outcome of [`success`, `failure`]) {
    it(`remembers reconnect during open and ignores late retry ${outcome} on a draft`, async () => {
      const initial = deferred<AttachmentListResult>()
      const retry = deferred<AttachmentListResult>()
      let reads = 0
      const { dependencies, setOnline } = fakeCalls({
        list: () => ++reads === 1 ? initial.promise : retry.promise,
      })
      const store = createAttachmentsStore(dependencies)
      setOnline(false)
      const opening = store.open(GROUP, NOTE)
      setOnline(true)
      const flushing = store.flush()
      initial.reject(new Error(`offline`))
      await settle()
      expect(reads).toBe(2)
      await store.open(GROUP, null)
      if (outcome === `success`) retry.resolve({ attachments: [image], usage })
      else retry.reject(new Error(`late`))
      await Promise.all([opening, flushing])
      expect(store.loading.value).toBe(false)
      expect(store.rows.value).toEqual([])
      expect(store.error.value).toBeNull()
      expect(store.usage.value).toBeNull()
    })
  }
})
