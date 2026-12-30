import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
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

  for (const initial of [[], [image]]) {
    it(`refreshes ${initial.length} loaded files and group usage once on reconnect (#3231)`, async () => {
      let reads = 0
      const { dependencies, setOnline } = fakeCalls({
        list: () =>
          Promise.resolve(
            ++reads === 1
              ? { attachments: initial, usage }
              : { attachments: [scan], usage: { ...usage, files: 7 } },
          ),
      })
      const store = createAttachmentsStore(dependencies)
      await store.open(GROUP, NOTE)
      await store.flush()
      setOnline(false)
      await store.flush(`online`)
      expect(reads).toBe(1)
      setOnline(true)
      await Promise.all([store.flush(`online`), store.flush(`online`)])
      expect(reads).toBe(2)
      expect(store.rows.value.map((row) => row.id)).toEqual([scan.id])
      expect(store.usage.value?.files).toBe(7)
      await store.open(GROUP, null)
      await store.flush(`online`)
      expect(reads).toBe(2)
    })
  }

  it(`keeps refreshed usage when the new note's quota read arrives late`, async () => {
    const quota = deferred<AttachmentListResult>()
    const { dependencies } = fakeCalls({ list: () => quota.promise })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, null)
    const creating = store.created(NOTE)
    dependencies.list = () =>
      Promise.resolve({ attachments: [scan], usage: { ...usage, files: 7 } })
    await store.flush(`online`)
    quota.resolve({ attachments: [], usage })
    await creating
    expect(store.usage.value?.files).toBe(7)
  })

  it(`sends a waiting file on a queue change without rereading the loaded list`, async () => {
    const { dependencies, calls, setQueued } = fakeCalls()
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    setQueued(NOTE, true)
    store.add([file(scan.name)])
    setQueued(NOTE, false)
    await store.flush()
    expect(calls).toEqual([
      `list ${NOTE}`,
      `sign ${scan.name}`,
      `put ${scan.id}`,
      `confirm ${scan.id}`,
    ])
  })

  for (const first of [`refresh`, `confirm`]) {
    it(`counts a new upload absent from the snapshot once when ${first} finishes first`, async () => {
      const refresh = deferred<AttachmentListResult>()
      const confirm = deferred<{ attachment: Attachment }>()
      const { dependencies, setOnline } = fakeCalls({ confirm: () => confirm.promise })
      const store = createAttachmentsStore(dependencies)
      await store.open(GROUP, NOTE)
      dependencies.list = () => refresh.promise
      setOnline(false)
      store.add([file(scan.name)])
      const id = store.rows.value[0].id
      setOnline(true)
      const flushing = store.flush(`online`)
      await settle()
      if (first === `confirm`) {
        confirm.resolve({ attachment: scan })
        await settle()
      }
      refresh.resolve({ attachments: [image], usage })
      await settle()
      expect(store.rows.value.map((row) => row.id)).toEqual([image.id, id])
      confirm.resolve({ attachment: scan })
      await flushing
      expect(store.usage.value).toMatchObject({ files: 4, bytes: usage.bytes + scan.size })
    })
  }

  for (const outcome of [`success`, `not found`, `failure`]) {
    it(`ignores a late removal ${outcome} after switching notes`, async () => {
      const removal = deferred()
      const { dependencies } = fakeCalls({
        list: ({ recordId }) =>
          Promise.resolve({ attachments: recordId === NOTE ? [scan] : [image], usage }),
        remove: () => removal.promise,
      })
      const store = createAttachmentsStore(dependencies)
      await store.open(GROUP, NOTE)
      const removing = store.remove(scan.id)
      await store.open(GROUP, `0199c3a0-0000-7000-8000-000000000004`)
      if (outcome === `success`) removal.resolve()
      else if (outcome === `failure`) removal.reject(new Error(`offline`))
      else {
        removal.reject(
          new RealtimeRequestError(`not_found`, `gone`, { code: `ATTACHMENT_NOT_FOUND` }),
        )
      }
      expect(await removing).toBeNull()
      expect(store.usage.value).toEqual(usage)
      expect(store.rows.value.map((row) => row.id)).toEqual([image.id])
    })
  }

  for (const first of [`refresh`, `remove`]) {
    it(`accounts for a removal once when ${first} finishes first`, async () => {
      const removal = deferred()
      const refresh = deferred<AttachmentListResult>()
      const { dependencies } = fakeCalls({
        list: () => Promise.resolve({ attachments: [scan], usage }),
        remove: () => removal.promise,
      })
      const store = createAttachmentsStore(dependencies)
      await store.open(GROUP, NOTE)
      dependencies.list = () => refresh.promise
      const flushing = store.flush(`online`)
      const removing = store.remove(scan.id)
      const room = { ...usage, files: 2, bytes: usage.bytes - scan.size }
      if (first === `refresh`) {
        refresh.resolve({ attachments: [image], usage: room })
        await flushing
      }
      removal.resolve()
      await removing
      refresh.resolve({ attachments: [image, scan], usage })
      await flushing
      expect(store.rows.value.map((row) => row.id)).toEqual([image.id])
      expect(store.usage.value).toEqual(room)
    })
  }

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
