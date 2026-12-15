import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { Attachment, AttachmentListResult } from "@domain/attachments"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import app from "@i18n/app/en.ts"
import { messageText } from "@ui/message.ts"
import {
  attachmentCalls,
  type AttachmentDependencies,
  createAttachmentsStore,
  putWithProgress,
} from "./attachments.ts"

/** The store's message as an English screen shows it. */
const EN = createTranslator({ language: `en`, catalogs: [{ source: app }] })
const english = (message: Parameters<typeof messageText>[1]) => messageText(EN, message)

const GROUP = `0199c3a0-0000-7000-8000-000000000001`
const NOTE = `0199c3a0-0000-7000-8000-000000000002`
const MB = 1024 * 1024

const usage = {
  files: 3,
  bytes: 5 * MB,
  maxFiles: 100,
  maxBytes: 200 * MB,
  maxFileBytes: 2 * MB,
  maxPerRecord: 10,
}

function attachment(id: string, name: string, type = `application/pdf`, size = 1000): Attachment {
  return {
    id,
    recordId: NOTE,
    name,
    contentType: type,
    size,
    createdByUserId: 1,
    createdAt: new Date(0),
  }
}

const file = (name: string, type = `application/pdf`, size = 1000) =>
  new File([new Uint8Array(size)], name, { type })

function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

/** Fake calls that record what was sent; each one can be overridden. */
function fakeCalls(overrides: Partial<AttachmentDependencies> = {}) {
  const calls: string[] = []
  let signed = 0
  let online = true
  const queued = new Set<string>()
  const dependencies: AttachmentDependencies = {
    list: ({ recordId }) => {
      calls.push(`list ${recordId}`)
      return Promise.resolve<AttachmentListResult>({ attachments: [], usage })
    },
    sign: ({ name }) => {
      calls.push(`sign ${name}`)
      const id = `0199c3a0-0000-7000-8000-00000000010${++signed}`
      return Promise.resolve({
        id,
        url: `https://files.test/${id}`,
        headers: { "content-type": `x` },
      })
    },
    put: (upload, _file, onProgress) => {
      calls.push(`put ${upload.id}`)
      onProgress(50)
      onProgress(100)
      return Promise.resolve()
    },
    confirm: ({ id }) => {
      calls.push(`confirm ${id}`)
      return Promise.resolve({ attachment: attachment(id, `scan.pdf`) })
    },
    cancel: ({ id }) => {
      calls.push(`cancel ${id}`)
      return Promise.resolve({ id })
    },
    remove: ({ id }) => {
      calls.push(`remove ${id}`)
      return Promise.resolve({ id })
    },
    download: ({ id }) => {
      calls.push(`download ${id}`)
      return Promise.resolve({ url: `https://files.test/get/${id}` })
    },
    canCall: () => online,
    recordQueued: (recordId) => queued.has(recordId),
    locale: () => `en-GB`,
    ...overrides,
  }
  return {
    dependencies,
    calls,
    setOnline: (value: boolean) => (online = value),
    /** Puts the note's create in the notes queue, or takes it out as a send would. */
    setQueued: (noteId: string, value: boolean) =>
      value ? queued.add(noteId) : queued.delete(noteId),
  }
}

/** Lets every queued promise settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe(`note attachments store`, () => {
  it(`shows the note's files and the group's room, with a link for each image's thumbnail`, async () => {
    const image = attachment(`0199c3a0-0000-7000-8000-000000000003`, `map.png`, `image/png`)
    const pdf = attachment(`0199c3a0-0000-7000-8000-000000000004`, `scan.pdf`)
    const { dependencies, calls } = fakeCalls({
      list: () => Promise.resolve({ attachments: [image, pdf], usage }),
    })
    const store = createAttachmentsStore(dependencies)

    await store.open(GROUP, NOTE)
    await settle()

    expect(store.rows.value.map((row) => [row.name, row.status, row.src])).toEqual([
      [`map.png`, `ready`, `https://files.test/get/${image.id}`],
      [`scan.pdf`, `ready`, undefined],
    ])
    expect(store.usage.value).toEqual(usage)
    expect(calls).toEqual([`download ${image.id}`])
  })

  it(`signs, uploads with progress, confirms, then counts the file and announces it`, async () => {
    const progress: (number | undefined)[] = []
    const put = deferred()
    const { dependencies, calls } = fakeCalls({
      put: (_upload, _file, onProgress) => {
        onProgress(40)
        return put.promise
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([file(`scan.pdf`)])
    await settle()
    progress.push(store.rows.value[0].progress)
    expect(store.rows.value[0].status).toBe(`uploading`)
    put.resolve()
    await settle()

    expect(progress).toEqual([40])
    expect(store.rows.value.map((row) => [row.name, row.status])).toEqual([[`scan.pdf`, `ready`]])
    expect(calls).toEqual([
      `list ${NOTE}`,
      `sign scan.pdf`,
      `confirm 0199c3a0-0000-7000-8000-000000000101`,
    ])
    expect(store.usage.value).toMatchObject({ files: 4, bytes: 5 * MB + 1000 })
    expect(english(store.announcement.value)).toBe(`scan.pdf uploaded`)
  })

  it(`keeps an uploaded file's row id after its confirm, and links and removes it by the stored id`, async () => {
    const { dependencies, calls } = fakeCalls()
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    const rowId = store.rows.value[0].id
    await settle()
    await settle()
    const [row] = store.rows.value
    expect(row.status).toBe(`ready`)
    // The same row, so the page does not draw it anew and the focus in it stays.
    expect(row.id).toBe(rowId)
    expect(row.fileId).not.toBe(rowId)

    await store.link(row.id)
    expect(await store.remove(row.id)).toBeNull()
    expect(calls).toContain(`download ${row.fileId}`)
    expect(calls).toContain(`remove ${row.fileId}`)
    expect(store.rows.value).toEqual([])
  })

  it(`writes the sizes of a refusal in the person's locale`, async () => {
    const { dependencies } = fakeCalls({ locale: () => `de-DE` })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([file(`big.pdf`, `application/pdf`, 2.5 * MB)])
    await settle()

    expect(store.refusals.value).toMatchObject([{ values: { size: `2,5 MB`, max: `2 MB` } }])
  })

  it(`refuses a type, a size and a full note before anything is sent, naming each file`, async () => {
    const full = Array.from(
      { length: 9 },
      (_, i) => attachment(`0199c3a0-0000-7000-8000-00000000020${i}`, `${i}.pdf`),
    )
    const { dependencies, calls } = fakeCalls({
      list: () => Promise.resolve({ attachments: full, usage }),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([
      file(`photo.heic`, `image/heic`),
      file(`big.pdf`, `application/pdf`, 2 * MB + 1),
      file(`last.png`, `image/png`),
      file(`a.png`, `image/png`),
      file(`b.png`, `image/png`),
    ])
    await settle()

    expect(store.refusals.value.map(english)).toEqual([
      `photo.heic can't be attached. Only JPEG, PNG, WebP and GIF images and PDF files are allowed.`,
      `big.pdf is 2 MB. Each file can be up to 2 MB.`,
      `A note can hold up to 10 files. 2 weren't attached: a.png, b.png.`,
    ])
    expect(calls.filter((call) => call.startsWith(`sign`))).toEqual([`sign last.png`])
  })

  it(`keeps files chosen for a new note waiting, and uploads them once the note is created`, async () => {
    const signedFor: string[] = []
    const { dependencies, calls } = fakeCalls()
    const sign = dependencies.sign
    dependencies.sign = (input) => (signedFor.push(input.recordId), sign(input))
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, null)

    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value.map((row) => row.status)).toEqual([`waiting`])
    expect(calls).toEqual([])

    await store.created(NOTE)
    await settle()
    expect(store.rows.value.map((row) => row.status)).toEqual([`ready`])
    expect(calls).toContain(`sign scan.pdf`)
    expect(signedFor).toEqual([NOTE])
    expect(store.usage.value).toMatchObject({ maxFiles: 100 })
  })

  it(`keeps a new note's uploads when its own page opens it after the create`, async () => {
    const put = deferred()
    const { dependencies } = fakeCalls({ put: () => put.promise })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, null)
    store.add([file(`scan.pdf`)])
    void store.created(NOTE)
    await settle()
    expect(store.rows.value.map((row) => row.status)).toEqual([`uploading`])

    // The create page navigates to the note's page, which opens the same note.
    await store.open(GROUP, NOTE)
    expect(store.rows.value.map((row) => row.status)).toEqual([`uploading`])
    put.resolve()
    await settle()
    expect(store.rows.value.map((row) => row.status)).toEqual([`ready`])

    // Opened again later, the note is read afresh.
    await store.open(GROUP, NOTE)
    expect(store.rows.value).toEqual([])
  })

  it(`waits without a network and sends what waits once it is back`, async () => {
    const { dependencies, calls, setOnline } = fakeCalls()
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    setOnline(false)

    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value[0].status).toBe(`waiting`)

    setOnline(true)
    await store.flush()
    expect(store.rows.value[0].status).toBe(`ready`)
    expect(calls.filter((call) => call.startsWith(`sign`))).toEqual([`sign scan.pdf`])
  })

  it(`shows the plan's notice and drops the file when the group has no room`, async () => {
    const refusal = {
      code: `PLAN_LIMIT_REACHED`,
      entitlement: `maxAttachments`,
      limit: 100,
      canUpgrade: true,
    }
    const { dependencies } = fakeCalls({
      sign: () => Promise.reject(new RealtimeRequestError(`forbidden`, `full`, refusal)),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([file(`scan.pdf`)])
    await settle()

    expect(store.plan.value).toEqual(refusal)
    expect(store.rows.value).toEqual([])
  })

  it(`marks a file failed with its message when too many uploads wait or the hourly budget is spent`, async () => {
    for (
      const [code, message] of [
        [
          `UPLOADS_PENDING`,
          `scan.pdf wasn't attached: wait for the current uploads to finish, then try again.`,
        ],
        [
          `UPLOAD_BUDGET`,
          `scan.pdf wasn't attached: you've reached the hourly upload limit. Try again later.`,
        ],
      ] as const
    ) {
      const { dependencies } = fakeCalls({
        sign: () =>
          Promise.reject(
            new RealtimeRequestError(
              code === `UPLOADS_PENDING` ? `conflict` : `rate_limited`,
              `refused`,
              { code, limit: null },
            ),
          ),
      })
      const store = createAttachmentsStore(dependencies)
      await store.open(GROUP, NOTE)

      store.add([file(`scan.pdf`)])
      await settle()

      expect(store.rows.value).toHaveLength(1)
      expect(store.rows.value[0].status).toBe(`failed`)
      expect(english(store.rows.value[0].error)).toBe(message)
    }
  })

  it(`names a file whose bytes are not its type and keeps no row for it`, async () => {
    const { dependencies } = fakeCalls({
      confirm: () =>
        Promise.reject(
          new RealtimeRequestError(`bad_request`, `no`, { code: `FILE_CONTENT`, limit: null }),
        ),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([file(`invoice.pdf`)])
    await settle()

    expect(store.refusals.value.map(english)).toEqual([
      `invoice.pdf isn't really a PDF, so it wasn't attached.`,
    ])
    expect(store.rows.value).toEqual([])
  })

  it(`marks a file failed when the network drops, and sends it again on retry`, async () => {
    let tries = 0
    const { dependencies, calls } = fakeCalls({
      put: () => ++tries === 1 ? Promise.reject(new Error(`network`)) : Promise.resolve(),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value[0]).toMatchObject({ status: `failed`, error: undefined })

    await store.retry(store.rows.value[0].id)
    expect(store.rows.value[0].status).toBe(`ready`)
    expect(calls.filter((call) => call.startsWith(`sign`)).length).toBe(2)
  })

  it(`cancels an upload in flight: the PUT is aborted and nothing is confirmed`, async () => {
    let aborted = false
    const { dependencies, calls } = fakeCalls({
      put: (_upload, _file, _onProgress, signal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener(`abort`, () => {
            aborted = true
            reject(new DOMException(`canceled`, `AbortError`))
          })
        }),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()

    store.cancel(store.rows.value[0].id)
    await settle()

    expect(aborted).toBe(true)
    expect(store.rows.value).toEqual([])
    expect(calls.some((call) => call.startsWith(`confirm`))).toBe(false)
  })

  it(`sends no PUT for a file cancelled while it is being signed, and lets its upload go`, async () => {
    const signing = deferred<{ id: string; url: string; headers: { "content-type": string } }>()
    const id = `0199c3a0-0000-7000-8000-000000000101`
    const { dependencies, calls } = fakeCalls({
      sign: ({ name }) => {
        calls.push(`sign ${name}`)
        return signing.promise
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()

    store.cancel(store.rows.value[0].id)
    signing.resolve({ id, url: `https://files.test/${id}`, headers: { "content-type": `x` } })
    await settle()

    expect(store.rows.value).toEqual([])
    expect(calls).toEqual([`list ${NOTE}`, `sign scan.pdf`, `cancel ${id}`])
  })

  it(`removes a file cancelled during its check once the server confirms it, and counts nothing`, async () => {
    const confirming = deferred<{ attachment: Attachment }>()
    const id = `0199c3a0-0000-7000-8000-000000000101`
    const { dependencies, calls } = fakeCalls({
      confirm: ({ id }) => {
        calls.push(`confirm ${id}`)
        return confirming.promise
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value[0].status).toBe(`checking`)

    store.cancel(store.rows.value[0].id)
    confirming.resolve({ attachment: attachment(id, `scan.pdf`) })
    await settle()

    expect(store.rows.value).toEqual([])
    expect(store.usage.value).toEqual(usage)
    expect(store.announcement.value).toBe(``)
    expect(calls.at(-1)).toBe(`remove ${id}`)
  })

  it(`does not call remove when a file cancelled during its check is refused by the server (#1632)`, async () => {
    const confirming = deferred<{ attachment: Attachment }>()
    const id = `0199c3a0-0000-7000-8000-000000000101`
    const { dependencies, calls } = fakeCalls({
      confirm: ({ id }) => {
        calls.push(`confirm ${id}`)
        return confirming.promise
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value[0].status).toBe(`checking`)

    store.cancel(store.rows.value[0].id)
    confirming.reject(
      new RealtimeRequestError(`not_found`, `Upload not found`, { code: `UPLOAD_NOT_FOUND` }),
    )
    await settle()

    expect(store.rows.value).toEqual([])
    expect(store.usage.value).toEqual(usage)
    expect(store.announcement.value).toBe(``)
    expect(calls).toContain(`cancel ${id}`)
    expect(calls.some((call) => call.startsWith(`remove `))).toBe(false)
  })

  it(`lets the server go of a signed upload before a retry and on a cancel`, async () => {
    let tries = 0
    const { dependencies, calls } = fakeCalls({
      put: (upload, _file, _onProgress, signal) => {
        calls.push(`put ${upload.id}`)
        if (++tries === 1) return Promise.reject(new Error(`network`))
        return new Promise((_resolve, reject) =>
          signal.addEventListener(`abort`, () => reject(new DOMException(`canceled`, `AbortError`)))
        )
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    const first = `0199c3a0-0000-7000-8000-000000000101`
    const second = `0199c3a0-0000-7000-8000-000000000102`

    void store.retry(store.rows.value[0].id)
    await settle()
    expect(calls).toEqual([
      `list ${NOTE}`,
      `sign scan.pdf`,
      `put ${first}`,
      `cancel ${first}`,
      `sign scan.pdf`,
      `put ${second}`,
    ])

    store.cancel(store.rows.value[0].id)
    await settle()
    expect(calls.at(-1)).toBe(`cancel ${second}`)
  })

  it(`removes a file and frees its room; a failure keeps the row and says what to do`, async () => {
    const pdf = attachment(`0199c3a0-0000-7000-8000-000000000004`, `scan.pdf`)
    let fail = true
    const { dependencies } = fakeCalls({
      list: () => Promise.resolve({ attachments: [pdf], usage }),
      remove: () => fail ? Promise.reject(new Error(`network`)) : Promise.resolve({}),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)

    expect(english(await store.remove(pdf.id))).toBe(
      `Could not remove scan.pdf. Check your connection and try again.`,
    )
    expect(store.rows.value.length).toBe(1)
    fail = false
    expect(english(await store.remove(pdf.id))).toBe(null)
    expect(store.rows.value).toEqual([])
    expect(store.usage.value).toMatchObject({ files: 2, bytes: 5 * MB - 1000 })
  })

  it(`counts a file someone else removed a moment ago as removed`, async () => {
    const pdf = attachment(`0199c3a0-0000-7000-8000-000000000004`, `scan.pdf`)
    const { dependencies } = fakeCalls({
      list: () => Promise.resolve({ attachments: [pdf], usage }),
      remove: () =>
        Promise.reject(
          new RealtimeRequestError(`not_found`, `gone`, { code: `ATTACHMENT_NOT_FOUND` }),
        ),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    expect(english(await store.remove(pdf.id))).toBe(null)
    expect(store.rows.value).toEqual([])
  })

  it(`drops the files of a note the page has left`, async () => {
    const late = deferred<AttachmentListResult>()
    const other = `0199c3a0-0000-7000-8000-000000000009`
    const { dependencies } = fakeCalls({
      list: ({ recordId }) =>
        recordId === NOTE ? late.promise : Promise.resolve({ attachments: [], usage }),
    })
    const store = createAttachmentsStore(dependencies)
    const first = store.open(GROUP, NOTE)
    await store.open(GROUP, other)
    late.resolve({
      attachments: [attachment(`0199c3a0-0000-7000-8000-000000000004`, `x.pdf`)],
      usage,
    })
    await first
    expect(store.recordId.value).toBe(other)
    expect(store.rows.value).toEqual([])
  })

  it(`gives a fresh link to a file, and says the link expired when none comes`, async () => {
    let fail = false
    const { dependencies } = fakeCalls({
      download: ({ id }) =>
        fail
          ? Promise.reject(new Error(`x`))
          : Promise.resolve({ url: `https://files.test/${id}` }),
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    expect(await store.link(`abc`)).toBe(`https://files.test/abc`)
    fail = true
    const expired = await store.link(`abc`).then(() => null, (cause: Error) => cause.message)
    expect(english(expired)).toBe(`This link expired. Try again.`)
  })

  it(`says a full record is a full note when the server refuses a file for that reason`, async () => {
    const full = new RealtimeRequestError(`bad_request`, `full`, { code: `RECORD_FULL`, limit: 10 })
    const { dependencies } = fakeCalls({ sign: () => Promise.reject(full) })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    expect(english(store.rows.value[0].error!)).toBe(
      `A note can hold up to 10 files. scan.pdf wasn't attached.`,
    )
  })

  it(`words a full record with the kind's own sentence when one is given`, async () => {
    const full = new RealtimeRequestError(`bad_request`, `full`, { code: `RECORD_FULL`, limit: 3 })
    const { dependencies } = fakeCalls({ sign: () => Promise.reject(full) })
    const store = createAttachmentsStore(dependencies, { recordFull: `TaskFiles.full` })
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    expect(store.rows.value[0].error).toEqual({
      key: `TaskFiles.full`,
      values: { count: 3, name: `scan.pdf` },
    })
  })
})

describe(`attachment calls of a record kind`, () => {
  /** A calls port that records each operation's name and payload. */
  function recordingPort() {
    const sent: [string, unknown][] = []
    const answer = <T>(name: string, payload: unknown) => {
      sent.push([name, payload])
      return Promise.resolve(undefined as T)
    }
    return { sent, port: { query: answer, command: answer } }
  }

  it(`lists a note's files with attachment.list and the note's id`, async () => {
    const { sent, port } = recordingPort()
    const calls = attachmentCalls({ prefix: `attachment`, recordField: `noteId` }, port)
    await calls.list({ groupId: GROUP, recordId: NOTE })
    expect(sent).toEqual([[`attachment.list`, { groupId: GROUP, noteId: NOTE }]])
  })

  it(`calls a second kind's own operations, naming its record field in list and sign`, async () => {
    const { sent, port } = recordingPort()
    const calls = attachmentCalls({ prefix: `taskFile`, recordField: `taskId` }, port)
    const id = `0199c3a0-0000-7000-8000-000000000101`
    await calls.list({ groupId: GROUP, recordId: NOTE })
    await calls.sign({
      groupId: GROUP,
      recordId: NOTE,
      name: `a.pdf`,
      contentType: `application/pdf`,
      size: 1,
    })
    await calls.confirm({ groupId: GROUP, id })
    await calls.cancel({ groupId: GROUP, id })
    await calls.remove({ groupId: GROUP, id })
    await calls.download({ groupId: GROUP, id })
    expect(sent).toEqual([
      [`taskFile.list`, { groupId: GROUP, taskId: NOTE }],
      [`taskFile.sign`, {
        groupId: GROUP,
        taskId: NOTE,
        name: `a.pdf`,
        contentType: `application/pdf`,
        size: 1,
      }],
      [`taskFile.confirm`, { groupId: GROUP, id }],
      [`taskFile.cancel`, { groupId: GROUP, id }],
      [`taskFile.remove`, { groupId: GROUP, id }],
      [`taskFile.download`, { groupId: GROUP, id }],
    ])
  })
})

describe(`note attachments of a note whose create is still queued (#1687)`, () => {
  /** A new note with two files chosen, created while its create waits in the notes queue. */
  async function queuedNote() {
    const fake = fakeCalls()
    const store = createAttachmentsStore(fake.dependencies)
    await store.open(GROUP, null)
    store.add([file(`scan.pdf`), file(`map.pdf`)])
    fake.setQueued(NOTE, true)
    await store.created(NOTE)
    await settle()
    return { ...fake, store, signs: () => fake.calls.filter((call) => call.startsWith(`sign`)) }
  }

  it(`signs nothing when the note is created, and keeps its files waiting`, async () => {
    const { store, signs } = await queuedNote()

    expect(signs()).toEqual([])
    expect(store.rows.value.map((row) => row.status)).toEqual([`waiting`, `waiting`])
  })

  it(`signs nothing when the network comes back while the create is queued`, async () => {
    const { store, signs } = await queuedNote()

    await store.flush()

    expect(signs()).toEqual([])
    expect(store.rows.value.map((row) => row.status)).toEqual([`waiting`, `waiting`])
  })

  it(`uploads each waiting file once the create has left the queue`, async () => {
    const { store, signs, setQueued } = await queuedNote()

    setQueued(NOTE, false)
    await store.flush()

    expect(signs()).toEqual([`sign scan.pdf`, `sign map.pdf`])
    expect(store.rows.value.map((row) => row.status)).toEqual([`ready`, `ready`])
  })

  it(`puts a failed file back to waiting on retry while the create is queued, without signing`, async () => {
    let signs = 0
    const { dependencies, setQueued } = fakeCalls({
      sign: () => {
        signs++
        return Promise.reject(new Error(`offline`))
      },
    })
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    store.add([file(`scan.pdf`)])
    await settle()
    expect([store.rows.value[0].status, signs]).toEqual([`failed`, 1])

    setQueued(NOTE, true)
    await store.retry(store.rows.value[0].id)

    expect([store.rows.value[0].status, signs]).toEqual([`waiting`, 1])
  })

  it(`signs each file once when two flushes run at the same time`, async () => {
    const { dependencies, calls, setOnline } = fakeCalls()
    const store = createAttachmentsStore(dependencies)
    await store.open(GROUP, NOTE)
    setOnline(false)
    store.add([file(`scan.pdf`), file(`map.pdf`)])
    setOnline(true)

    await Promise.all([store.flush(), store.flush()])

    expect(calls.filter((call) => call.startsWith(`sign`))).toEqual([
      `sign scan.pdf`,
      `sign map.pdf`,
    ])
  })
})

describe(`note attachments unsent`, () => {
  it(`is false with no files and with only uploaded ones`, async () => {
    const pdf = attachment(`0199c3a0-0000-7000-8000-000000000004`, `scan.pdf`)
    const { dependencies } = fakeCalls({
      list: () => Promise.resolve({ attachments: [pdf], usage }),
    })
    const store = createAttachmentsStore(dependencies)
    expect(store.unsent.value).toBe(false)

    await store.open(GROUP, NOTE)

    expect(store.rows.value.map((row) => row.status)).toEqual([`ready`])
    expect(store.unsent.value).toBe(false)
  })

  it(`is true while a file is waiting, uploading, checking or failed`, async () => {
    const never = () => new Promise<never>(() => {})
    const cases: [string, Partial<AttachmentDependencies>][] = [
      [`waiting`, { canCall: () => false }],
      [`uploading`, { put: never }],
      [`checking`, { confirm: never }],
      [`failed`, { sign: () => Promise.reject(new Error(`offline`)) }],
    ]
    for (const [status, overrides] of cases) {
      const store = createAttachmentsStore(fakeCalls(overrides).dependencies)
      await store.open(GROUP, NOTE)
      store.add([file(`scan.pdf`)])
      await settle()

      expect([store.rows.value[0].status, store.unsent.value]).toEqual([status, true])
    }
  })
})

describe(`putWithProgress`, () => {
  it(`rejects at once without starting a request when its signal is already aborted (#1632)`, async () => {
    const original = globalThis.XMLHttpRequest
    let constructed = 0
    class FakeXHR {
      upload: { onprogress: ((event: ProgressEvent) => void) | null } = { onprogress: null }
      onload: (() => void) | null = null
      onerror: (() => void) | null = null
      onabort: (() => void) | null = null
      status = 200
      constructor() {
        constructed++
      }
      open() {}
      setRequestHeader() {}
      send() {
        this.onload?.()
      }
      abort() {
        this.onabort?.()
      }
    }
    globalThis.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest
    try {
      const error = await putWithProgress(
        {
          id: `0199c3a0-0000-7000-8000-000000000101`,
          url: `https://files.test/put`,
          headers: { "content-type": `application/pdf` },
        },
        file(`scan.pdf`),
        () => {},
        AbortSignal.abort(),
      ).then(() => null, (cause: unknown) => cause)

      expect(error).toBeInstanceOf(DOMException)
      expect((error as DOMException).name).toBe(`AbortError`)
      expect(constructed).toBe(0)
    } finally {
      globalThis.XMLHttpRequest = original
    }
  })
})
