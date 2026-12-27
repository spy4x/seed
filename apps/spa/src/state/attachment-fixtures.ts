import type { Attachment, AttachmentListResult } from "@domain/attachments"
import type { AttachmentDependencies } from "./attachments.ts"

export const GROUP = `0199c3a0-0000-7000-8000-000000000001`
export const NOTE = `0199c3a0-0000-7000-8000-000000000002`
export const MB = 1024 * 1024

export const usage = {
  files: 3,
  bytes: 5 * MB,
  maxFiles: 100,
  maxBytes: 200 * MB,
  maxFileBytes: 2 * MB,
  maxPerRecord: 10,
}

export function attachment(
  id: string,
  name: string,
  type = `application/pdf`,
  size = 1000,
): Attachment {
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

export const file = (name: string, type = `application/pdf`, size = 1000) =>
  new File([new Uint8Array(size)], name, { type })

export function deferred<T = void>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

/** Fake calls that record what was sent; each one can be overridden. */
export function fakeCalls(overrides: Partial<AttachmentDependencies> = {}) {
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
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0))
