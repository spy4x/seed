/**
 * The file store (docs/files.md): where a feature keeps a file, through the S3 API. Browsers
 * upload and download with signed URLs and never send a file through the API.
 *
 * A feature names what it accepts in a {@link FileRule}: the types and the largest size. Then:
 *
 * 1. {@link FileStore.signUpload} checks the browser's type and size against the rule and signs a
 *    PUT to a new staging key under {@link STAGING_PREFIX}, which the store accepts only with
 *    exactly that type and size.
 * 2. The browser PUTs the file and tells the API it is done.
 * 3. {@link FileStore.confirmUpload} copies the staging object, inside the store, to the feature's
 *    key, deletes the staging object, and checks the copy: its size, its type and its first bytes.
 *    A copy that is not what was signed is deleted and refused. No browser ever had a URL for the
 *    feature's key, so the bytes checked are the bytes kept: a PUT to the old upload URL lands
 *    on the staging key, never on a confirmed file.
 * 4. {@link FileStore.signDownload} signs a GET with the type the feature confirmed: an image is
 *    shown in place, any other file is saved as an attachment.
 *
 * What keeps a file from running as a page of the app is not the byte check but how it is served:
 * the forced `Content-Type`, `X-Content-Type-Options: nosniff`, the sandbox policy on every answer
 * of the store's route, and the attachment disposition for anything but an image.
 *
 * Two clients, one bucket: the API reaches the store at `S3_ENDPOINT`, and browsers at
 * `S3_PUBLIC_ENDPOINT`. A signature covers the host, so each URL is signed for the host that uses
 * it.
 *
 * @module
 */

import {
  matchesContentType,
  type S3CallOptions,
  S3Storage,
  SNIFF_BYTES,
  SNIFFABLE_CONTENT_TYPES,
} from "@spy4x/server/storage"
import type { ByteRange } from "@spy4x/server/http/range"
import type { Logger } from "@spy4x/platform/universal/logger"
import { uuidV7 } from "@spy4x/platform/universal/uuid"

/** The S3 calls the file store makes. `S3Storage` has them all; a test passes a fake. */
export type ObjectStore = Pick<
  S3Storage,
  | `presignPut`
  | `presignGet`
  | `head`
  | `getRange`
  | `copy`
  | `delete`
  | `list`
  | `createMultipartUpload`
  | `presignUploadPart`
  | `listParts`
  | `completeMultipartUpload`
  | `abortMultipartUpload`
>

/** One part of a multipart upload the store holds. */
export interface StoredPart {
  partNumber: number
  etag: string
  size: number
}

/** The file store's settings, read from the API's environment (`apps/api/services/config.ts`). */
export interface FileStoreSettings {
  /** Where the API reaches the store, such as `http://app-garage:3900`. */
  endpoint: string
  /** Where browsers reach it, such as `https://app.example.com`. */
  publicEndpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

/** What a feature accepts: the types, and the largest size in bytes. */
export interface FileRule {
  types: readonly string[]
  maxBytes: number
}

/** The file as the browser describes it, or as it was signed. */
export interface FileFacts {
  contentType: string
  size: number
}

/** Why the store refused a file. */
export enum FileRefusal {
  /** The type is not one the rule accepts, or not the one signed. */
  Type = 1,
  /** Empty, over the rule's limit, or not the size signed. */
  Size = 2,
  /** Nothing was uploaded under the key. */
  Missing = 3,
  /** The bytes are not the type the file claims. */
  Content = 4,
}

/**
 * A signed upload: the browser PUTs the file to `url` with these headers. `stagingKey` is where it
 * lands; the feature keeps it with the upload's owner and passes it to `confirmUpload`.
 */
export interface SignedUpload {
  url: string
  headers: { "content-type": string }
  stagingKey: string
}

/** `{ success, output, error }`: the value, or why the file was refused. */
export type FileResult<T> =
  | { success: true; output: T; error?: undefined }
  | { success: false; output?: undefined; error: FileRefusal }

/** Where browser uploads land until they are confirmed. A feature's keys are never under it. */
export const STAGING_PREFIX = `uploads/tmp/`

/** How long a signed upload or download stays valid: five minutes. */
export const FILE_URL_SECONDS = 300

/**
 * A rule for a feature's files.
 * @throws {Error} When a type cannot be confirmed by its bytes, or the limit is not a positive
 * whole number: a rule the store cannot enforce must not exist.
 */
export function fileRule(types: readonly string[], maxBytes: number): FileRule {
  const unknown = types.filter((type) => !SNIFFABLE_CONTENT_TYPES.includes(type))
  if (types.length === 0 || unknown.length > 0) {
    throw new Error(`A file rule needs types the store can confirm; not: ${unknown.join(`, `)}`)
  }
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new Error(`A file rule's limit must be a positive whole number of bytes`)
  }
  return { types, maxBytes }
}

/** The bare type of a `Content-Type` value: lower case, without parameters. */
function bareType(contentType: string): string {
  return contentType.split(`;`)[0].trim().toLowerCase()
}

/** Why `file` breaks `rule`, or `null` when it does not. */
function breaks(rule: FileRule, file: FileFacts): FileRefusal | null {
  // A rule built by hand could name a type the bytes cannot confirm: refuse it here too.
  const type = bareType(file.contentType)
  if (!rule.types.includes(type) || !SNIFFABLE_CONTENT_TYPES.includes(type)) {
    return FileRefusal.Type
  }
  if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > rule.maxBytes) {
    return FileRefusal.Size
  }
  return null
}

/**
 * The `Content-Disposition` a download is served with. An image is shown in place (`inline`); any
 * other file is saved (`attachment`), since text that passed the check can still be markup. A
 * caller that must have the file saved, such as a "Download" button, passes `kind`. The name comes
 * twice: an ASCII fallback with quotes, backslashes and control characters replaced, and the full
 * name in UTF-8 (RFC 6266 / RFC 5987).
 */
export function downloadDisposition(
  contentType: string,
  filename: string,
  kind: `inline` | `attachment` = bareType(contentType).startsWith(`image/`)
    ? `inline`
    : `attachment`,
): string {
  const fallback = filename.replace(/[^\x20-\x7e]|["\\]/g, `_`) || `file`
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )
  return `${kind}; filename="${fallback}"; filename*=UTF-8''${encoded}`
}

/** The file store a feature uses. */
export interface FileStore {
  readonly bucket: string
  /** Signs one browser upload of `file` to a new staging key, when `rule` accepts it. */
  signUpload(rule: FileRule, file: FileFacts): Promise<FileResult<SignedUpload>>
  /**
   * Moves the upload at `stagingKey` to `key` and checks the moved file against what was signed:
   * its size, its type and its first bytes. A file that fails is deleted. After a successful copy
   * the staging object is deleted too, and later PUTs to its URL never reach `key`.
   * @throws {Error} When `stagingKey` is not under {@link STAGING_PREFIX} or `key` is.
   */
  confirmUpload(stagingKey: string, key: string, signed: FileFacts): Promise<FileResult<FileFacts>>
  /**
   * Checks the object at `key` against what the server expected: its size, its stored type and
   * its first bytes. An object that fails is deleted; a missing one answers `Missing`.
   */
  checkStored(key: string, expected: FileFacts): Promise<FileResult<FileFacts>>
  /**
   * Starts a multipart upload to `key`, a key the server made, and answers its upload id. Parts
   * go up through {@link FileStore.signPart} URLs, straight from the client to the store.
   */
  startMultipart(key: string, contentType: string): Promise<string>
  /** Signs one browser `PUT` of part `partNumber`, valid {@link FILE_URL_SECONDS}. */
  signPart(key: string, uploadId: string, partNumber: number): Promise<string>
  /** Every part the store holds for the upload, in part-number order. */
  listParts(key: string, uploadId: string): Promise<StoredPart[]>
  /** Joins `parts` into the object at `key`. */
  completeMultipart(key: string, uploadId: string, parts: StoredPart[]): Promise<void>
  /** Drops the upload and its parts; one already gone is not an error. */
  abortMultipart(key: string, uploadId: string): Promise<void>
  /**
   * Signs one download of `key`, a file `confirmUpload` accepted as `contentType`. The store
   * answers with that type, never the stored one, and with {@link downloadDisposition}.
   */
  signDownload(key: string, file: { contentType: string; filename: string }): Promise<string>
  /** Deletes `key`; a missing one is not an error. */
  delete(key: string): Promise<void>
  /**
   * The bytes of a confirmed file, read whole into memory, or `null` when it is gone. Only for a
   * small file, such as a profile picture's small width, that a page of another host shows.
   */
  read(key: string): Promise<Uint8Array | null>
  /** Whether the store answers, for the health route and the operator's System page. */
  isReachable(): Promise<boolean>
}

/** The whole object at `key`, or `null` when it is gone. */
async function readWhole(
  store: Pick<S3Storage, `head`>,
  transfer: Pick<S3Storage, `getRange`>,
  bucket: string,
  key: string,
  options?: Pick<S3CallOptions, `signal`>,
): Promise<Uint8Array | null> {
  const info = await store.head(bucket, key, options)
  if (info === null) return null
  if (info.size === 0) return new Uint8Array()
  return await transfer.getRange(bucket, key, 0, info.size - 1, options)
}

/** Optional overrides for {@link createFileStore} and {@link s3FileStore}. */
export interface FileStoreOptions {
  log?: Pick<Logger, `warn`>
}

/**
 * The file store over two clients for one bucket: `internal` for the API's own calls, and
 * `browser` for the URLs it signs for browsers.
 */
export function createFileStore(
  internal: ObjectStore,
  browser: ObjectStore,
  bucket: string,
  options: FileStoreOptions = {},
): FileStore {
  const checkStored = async (key: string, expected: FileFacts): Promise<FileResult<FileFacts>> => {
    const info = await internal.head(bucket, key)
    if (info === null) return { success: false, error: FileRefusal.Missing }
    let refusal: FileRefusal | null = null
    if (info.size !== expected.size) refusal = FileRefusal.Size
    else if (bareType(info.contentType ?? ``) !== bareType(expected.contentType)) {
      refusal = FileRefusal.Type
    } else {
      const head = await internal.getRange(bucket, key, 0, SNIFF_BYTES - 1)
      if (!matchesContentType(head, expected.contentType)) refusal = FileRefusal.Content
    }
    if (refusal === null) return { success: true, output: expected }
    await internal.delete(bucket, key)
    return { success: false, error: refusal }
  }
  return {
    bucket,
    checkStored,
    startMultipart: (key, contentType) =>
      internal.createMultipartUpload(bucket, key, { contentType }),
    signPart: (key, uploadId, partNumber) =>
      browser.presignUploadPart(bucket, key, uploadId, partNumber, {
        expiresIn: FILE_URL_SECONDS,
      }),
    listParts: (key, uploadId) => internal.listParts(bucket, key, uploadId),
    completeMultipart: (key, uploadId, parts) =>
      internal.completeMultipartUpload(
        bucket,
        key,
        uploadId,
        parts.map(({ partNumber, etag }) => ({ partNumber, etag })),
      ),
    abortMultipart: (key, uploadId) => internal.abortMultipartUpload(bucket, key, uploadId),
    async signUpload(rule, file) {
      const refusal = breaks(rule, file)
      if (refusal !== null) return { success: false, error: refusal }
      const stagingKey = `${STAGING_PREFIX}${uuidV7()}`
      const url = await browser.presignPut(bucket, stagingKey, {
        contentType: file.contentType,
        contentLength: file.size,
        expiresIn: FILE_URL_SECONDS,
      })
      const headers = { "content-type": file.contentType }
      return { success: true, output: { url, headers, stagingKey } }
    },
    async confirmUpload(stagingKey, key, signed) {
      if (!stagingKey.startsWith(STAGING_PREFIX) || key.startsWith(STAGING_PREFIX)) {
        throw new Error(`confirmUpload moves a key under ${STAGING_PREFIX} to one outside it`)
      }
      if (await internal.head(bucket, stagingKey) === null) {
        return { success: false, error: FileRefusal.Missing }
      }
      await internal.copy(bucket, stagingKey, key)
      let result: FileResult<FileFacts>
      try {
        // The checks read the copy: nothing a browser PUTs from here on can change it.
        result = await checkStored(key, signed)
      } catch (error) {
        // The copy already exists: drop it best-effort so a failure after copy does not strand it.
        // Keep stagingKey until checkStored returns so a retry after a transient error succeeds.
        await internal.delete(bucket, key).catch((deleteError) => {
          options.log?.warn(`could not delete copied upload after confirm error`, {
            bucket,
            key,
            error: deleteError,
          })
        })
        throw error
      }
      // A failed staging delete leaves only a temp object for the nightly clean-up; keep the copy.
      await internal.delete(bucket, stagingKey).catch((error) => {
        options.log?.warn(`could not delete staged upload after copy`, {
          bucket,
          stagingKey,
          error,
        })
      })
      return result
    },
    signDownload(key, file) {
      return browser.presignGet(bucket, key, {
        expiresIn: FILE_URL_SECONDS,
        responseContentType: file.contentType,
        responseContentDisposition: downloadDisposition(file.contentType, file.filename),
      })
    },
    delete(key) {
      return internal.delete(bucket, key)
    },
    read: (key) => readWhole(internal, internal, bucket, key),
    async isReachable() {
      try {
        await internal.list(bucket, ``, { maxKeys: 1 })
        return true
      } catch {
        return false
      }
    },
  }
}

/**
 * Deletes an unkept object at `key`, or queues it for the worker when the store does not answer.
 * A failure to queue is swallowed so clean-up never hides the error that caused it, and warned
 * through `log` when provided.
 */
export async function deleteOrQueue(
  files: Pick<FileStore, `delete`>,
  key: string,
  queue: (objectKey: string) => Promise<void>,
  log?: Pick<Logger, `warn`>,
): Promise<void> {
  try {
    await files.delete(key)
  } catch (deleteError) {
    await queue(key).catch((error) => {
      log?.warn(`could not queue failed file deletion`, { key, error, deleteError })
    })
  }
}

/**
 * The file store for `settings`. Path-style addressing (`<endpoint>/<bucket>/<key>`) on both
 * clients: Garage serves no bucket host names, and the browser's URLs stay on the app's host.
 */
export function s3FileStore(settings: FileStoreSettings, options?: FileStoreOptions): FileStore {
  const client = (endpoint: string) =>
    new S3Storage({
      endpoint,
      region: settings.region,
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
      forcePathStyle: true,
    })
  return createFileStore(
    client(settings.endpoint),
    client(settings.publicEndpoint),
    settings.bucket,
    options,
  )
}

/** Minimum S3 multipart part size (5 MiB): smaller streams go up in one PUT. */
export const SERVER_MULTIPART_BYTES = 5 * 1024 * 1024

/** Initial staging buffer size for {@link ServerFiles.putStream}: grows up to one part. */
const STREAM_INITIAL_BYTES = 64 * 1024

/** Deadline for uploading one multipart part so a stuck store cannot hang the worker. */
const PART_UPLOAD_TIMEOUT_MS = 60_000

/**
 * What a worker job needs to keep a file it made itself, such as a data export: no browser
 * takes part, so nothing is signed and nothing is confirmed. `deleteOlderThan` removes every object
 * under `prefix` stored before `before`, the safety net for a file whose row or job was lost.
 */
export interface ServerFiles {
  put(key: string, body: Uint8Array): Promise<void>
  /**
   * Streams a file to `key` without holding the whole body in memory: calls `write` with a sink
   * that accepts chunks, uploads in multipart parts once past one part size (or with one PUT when
   * smaller), and returns the total byte count written.
   */
  putStream?(
    key: string,
    write: (push: (chunk: Uint8Array) => Promise<void>) => Promise<void>,
    contentType?: string,
  ): Promise<number>
  /**
   * The bytes of `key`, read whole into memory, or `null` when it is gone. Aborting `signal` ends
   * the read with the signal's reason.
   */
  read(key: string, options?: Pick<S3CallOptions, `signal`>): Promise<Uint8Array | null>
  /**
   * One slice of `key`, or `null` when it is gone: one `head`, then one `getRange` of the bytes
   * `pick(size)` chose, with its `end` cut to the last byte. `pick` answering `null` (or an empty
   * object) reads nothing. `range` is the slice read, `null` when none was.
   */
  readRange(
    key: string,
    pick: (size: number) => ByteRange | null,
  ): Promise<{ size: number; range: ByteRange | null; bytes: Uint8Array } | null>
  delete(key: string): Promise<void>
  deleteOlderThan(prefix: string, before: Date): Promise<number>
}

/**
 * The deadline of one whole-file transfer a {@link ServerFiles} call makes. The largest whole file
 * it moves is a 50 MiB video for Telegram (`TELEGRAM_VIDEO_MAX`), and ten minutes fits it at about
 * 700 kbit/s, as one minute fits a multipart part. Small calls keep the library's 30 second default.
 */
export const SERVER_TRANSFER_TIMEOUT_MS = 10 * 60_000

/** Optional overrides for {@link createServerFiles}. */
export interface ServerFilesOptions {
  fetch?: typeof fetch
  partSize?: number
  /** The client for whole-file `put`, `read` and `readRange` bytes, with a longer deadline. */
  transfer?: Pick<S3Storage, `upload` | `getRange`>
}

/** {@link ServerFiles} over the store's internal client. */
export function createServerFiles(
  store: Pick<
    S3Storage,
    | `upload`
    | `delete`
    | `list`
    | `head`
    | `getRange`
    | `createMultipartUpload`
    | `presignUploadPart`
    | `completeMultipartUpload`
    | `abortMultipartUpload`
  >,
  bucket: string,
  options: ServerFilesOptions = {},
): ServerFiles {
  const fetcher = options.fetch ?? globalThis.fetch
  const transfer = options.transfer ?? store
  const partSize = options.partSize ?? SERVER_MULTIPART_BYTES
  if (!Number.isSafeInteger(partSize) || partSize < 1) {
    throw new Error(`partSize must be a positive whole number of bytes`)
  }
  return {
    put: (key, body) => transfer.upload(bucket, key, body),
    async putStream(key, write, contentType) {
      let uploadId: string | null = null
      const parts: { partNumber: number; etag: string }[] = []
      let buffer = new ArrayBuffer(Math.min(STREAM_INITIAL_BYTES, partSize))
      let view = new Uint8Array(buffer)
      let filled = 0
      let total = 0

      const uploadPart = async (body: Uint8Array<ArrayBuffer>) => {
        if (uploadId === null) {
          uploadId = await store.createMultipartUpload(bucket, key, { contentType })
        }
        const partNumber = parts.length + 1
        const url = await store.presignUploadPart(bucket, key, uploadId, partNumber, {
          expiresIn: FILE_URL_SECONDS,
        })
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), PART_UPLOAD_TIMEOUT_MS)
        let response: Response
        try {
          response = await fetcher(url, {
            method: `PUT`,
            body,
            signal: controller.signal,
          })
          await response.body?.cancel().catch(() => {})
        } catch {
          throw new Error(`multipart part ${partNumber} upload failed for ${key}`)
        } finally {
          clearTimeout(timer)
        }
        if (!response.ok) {
          throw new Error(
            `multipart part ${partNumber} upload failed for ${key} with HTTP ${response.status}`,
          )
        }
        const etag = response.headers.get(`etag`)
        if (!etag) {
          throw new Error(`multipart part ${partNumber} upload for ${key} returned no ETag`)
        }
        parts.push({ partNumber, etag })
      }

      const push = async (chunk: Uint8Array) => {
        if (chunk.length === 0) return
        total += chunk.length
        let offset = 0
        while (offset < chunk.length) {
          const space = partSize - filled
          const take = Math.min(space, chunk.length - offset)
          if (filled + take > buffer.byteLength) {
            let next = buffer.byteLength || Math.min(STREAM_INITIAL_BYTES, partSize)
            while (next < filled + take) next = Math.min(partSize, next * 2)
            buffer = buffer.transfer(next)
            view = new Uint8Array(buffer)
          }
          view.set(chunk.subarray(offset, offset + take), filled)
          filled += take
          offset += take
          if (filled === partSize) {
            await uploadPart(view)
            filled = 0
          }
        }
      }

      try {
        await write(push)
        if (uploadId === null) {
          await transfer.upload(bucket, key, new Uint8Array(buffer.transfer(filled)))
        } else {
          if (filled > 0) await uploadPart(new Uint8Array(buffer.transfer(filled)))
          await store.completeMultipartUpload(bucket, key, uploadId, parts)
        }
        return total
      } catch (error) {
        if (uploadId !== null) {
          await store.abortMultipartUpload(bucket, key, uploadId).catch(() => {})
        }
        throw error
      }
    },
    read: (key, options) => readWhole(store, transfer, bucket, key, options),
    async readRange(key, pick) {
      const info = await store.head(bucket, key)
      if (info === null) return null
      const picked = info.size === 0 ? null : pick(info.size)
      if (picked === null) return { size: info.size, range: null, bytes: new Uint8Array() }
      const range = { start: picked.start, end: Math.min(picked.end, info.size - 1) }
      const bytes = await transfer.getRange(bucket, key, range.start, range.end)
      return { size: info.size, range, bytes }
    },
    delete: (key) => store.delete(bucket, key),
    async deleteOlderThan(prefix, before) {
      let removed = 0
      let continuationToken: string | undefined
      do {
        const page = await store.list(bucket, prefix, { continuationToken })
        for (const object of page.objects) {
          if (object.lastModified && object.lastModified < before) {
            await store.delete(bucket, object.key)
            removed++
          }
        }
        continuationToken = page.continuationToken
      } while (continuationToken)
      return removed
    },
  }
}

/** {@link ServerFiles} for `settings`, reaching the store at `endpoint` as the API does. */
export function s3ServerFiles(settings: Omit<FileStoreSettings, `publicEndpoint`>): ServerFiles {
  const client = (timeoutMs?: number) =>
    new S3Storage({
      endpoint: settings.endpoint,
      region: settings.region,
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
      forcePathStyle: true,
      timeoutMs,
    })
  return createServerFiles(client(), settings.bucket, {
    transfer: client(SERVER_TRANSFER_TIMEOUT_MS),
  })
}

/** What a person reads when files are off (`FILES=false`) and a call needs the store. */
export const FILES_OFF_MESSAGE = `Files are not set up on this server.`

/**
 * A call that needs the file store while files are off (`FILES=false`, docs/files.md). The API
 * answers it as `conflict` with reason `FILES_OFF` on every transport (`toRequestError`,
 * `unhandledErrorResponse`).
 */
export class FilesOffError extends Error {
  readonly code = `FILES_OFF`
  constructor() {
    super(FILES_OFF_MESSAGE)
    this.name = `FilesOffError`
  }
}

/** Refuses the call: files are off. */
const refuse = (): Promise<never> => Promise.reject(new FilesOffError())

/**
 * The store of a server whose files are off: every call is refused with {@link FilesOffError}
 * and none reaches a store, so a feature that needs one fails fast instead of waiting on an address
 * nobody answers at.
 */
export const FILES_OFF_STORE: FileStore & ServerFiles = {
  bucket: ``,
  signUpload: refuse,
  confirmUpload: refuse,
  checkStored: refuse,
  startMultipart: refuse,
  signPart: refuse,
  listParts: refuse,
  completeMultipart: refuse,
  abortMultipart: refuse,
  signDownload: refuse,
  delete: refuse,
  read: refuse,
  readRange: refuse,
  isReachable: refuse,
  put: refuse,
  putStream: refuse,
  deleteOlderThan: refuse,
}
