import type { CommandHandler } from "@spy4x/platform/cqrs"
import type { Operations } from "@spy4x/realtime/operations"
import type { RequestInfo } from "@spy4x/platform/request-info"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { expectNoPayload } from "@spy4x/realtime"
import {
  type Actor,
  AuthAuditEventType,
  parsePictureRequest,
  PICTURE_AUDIT,
  PICTURE_MAX_BYTES,
  PICTURE_TYPES,
  PictureCancelCommand,
  PictureConfirmCommand,
  PictureError,
  pictureObjectKey,
  PictureRemoveCommand,
  PictureSignCommand,
  pictureSignPayloadSchema,
  pictureUploadPayloadSchema,
  type SignedPictureUpload,
  type User,
} from "@domain/identity"
import type { AttachmentUploadBudget } from "@domain/attachments"
import type { StoredPicture } from "@server/auth/profile-pictures.ts"
import {
  deleteOrQueue,
  type FileFacts,
  FileRefusal,
  type FileResult,
  fileRule,
  FilesOffError,
  type FileStore,
} from "@server/files/files.ts"
import type { LedgerUpload, UploadRefusal } from "@server/files/upload-ledger.ts"
import { UserProfileUpdatedEvent } from "../../cqrs/events.ts"
import type { AppDbBase } from "../../services/db-base.ts"
import type { OperationBuses } from "../operation-buses.ts"
import { operationRequest } from "../../cqrs/actor.ts"

/** The `users` rows and signed uploads the picture handlers write (`AppDbBase.pictures`). */
export interface PictureStore {
  reserve(upload: LedgerUpload, budget: AttachmentUploadBudget): Promise<UploadRefusal | null>
  claim(id: string, userId: number): Promise<LedgerUpload | null>
  unclaim(id: string, userId: number): Promise<void>
  release(id: string, userId: number): Promise<void>
  /**
   * Sets or clears the picture and writes the person's `auth_audits` row, in one transaction.
   * Clearing when there is no picture writes nothing. `null` when the person is gone.
   */
  set(
    userId: number,
    picture: StoredPicture | null,
    request: RequestInfo,
  ): Promise<{ user: User; previous: string | null } | null>
  /** Queues an object for the worker to delete when the store did not answer. */
  queueDeletion(objectKey: string): Promise<void>
  /** Forgets the replaced picture's queued deletion once its object is gone. */
  forgetDeletion(objectKey: string): Promise<void>
}

export interface PictureHandlerDependencies {
  pictures: PictureStore
  files: FileStore
  /** What one person may sign per hour, attachments and pictures together. */
  budget: AttachmentUploadBudget
  emit(event: UserProfileUpdatedEvent): void
}

const RULE = fileRule(PICTURE_TYPES, PICTURE_MAX_BYTES)

/** The ledger's `name` for a picture's upload. */
export const PICTURE_AUDIT_IDENTIFIER = PICTURE_AUDIT.changed

/** The audit row's `identifier` for the person's own change of picture: a new one, or none. */
export function pictureAuditIdentifier(picture: StoredPicture | null): string {
  return picture === null ? PICTURE_AUDIT.removed : PICTURE_AUDIT.changed
}

/** The transaction slice {@link createPictureStore} needs: `AppDbBase` inside `begin()`. */
export interface PictureStoreTransaction {
  pictures: Pick<AppDbBase[`pictures`], `set`>
  authAudit: Pick<AppDbBase[`authAudit`], `insert`>
}

/** The database slice {@link createPictureStore} needs: `AppDbBase` in production and tests. */
export interface PictureStoreDatabase {
  pictures: Pick<
    AppDbBase[`pictures`],
    `reserve` | `claim` | `unclaim` | `release` | `queueDeletion` | `forgetDeletion`
  >
  begin<T>(work: (tx: PictureStoreTransaction) => Promise<T>): Promise<T>
}

/**
 * The picture store over `db`: sets or clears the person's picture and writes their `auth_audits`
 * row in one transaction. Removing a picture when the person has none writes no audit row.
 */
export function createPictureStore(db: PictureStoreDatabase): PictureStore {
  return {
    reserve: (upload, budget) => db.pictures.reserve(upload, budget),
    claim: (id, userId) => db.pictures.claim(id, userId),
    unclaim: (id, userId) => db.pictures.unclaim(id, userId),
    release: (id, userId) => db.pictures.release(id, userId),
    queueDeletion: (objectKey) => db.pictures.queueDeletion(objectKey),
    forgetDeletion: (objectKey) => db.pictures.forgetDeletion(objectKey),
    set: (userId, picture, request) =>
      db.begin(async (tx) => {
        const result = await tx.pictures.set(userId, picture)
        if (!result) return null
        // A removal with no picture to remove changed nothing, so it leaves no audit row.
        if (!picture && result.previous === null) return result
        await tx.authAudit.insert({
          userId,
          eventType: AuthAuditEventType.PROFILE_UPDATED,
          identifier: pictureAuditIdentifier(picture),
          ip: request.ip || null,
          userAgent: request.userAgent || null,
        })
        return result
      }),
  }
}

/** The file store's refusal, as the picture's error. */
function refusalError(refusal: FileRefusal): PictureError {
  switch (refusal) {
    case FileRefusal.Type:
      return new PictureError(`FILE_TYPE`, `A picture is a JPEG, PNG, WebP or HEIC image`)
    case FileRefusal.Size:
      return new PictureError(`FILE_TOO_LARGE`, `A picture can be up to ${PICTURE_MAX_BYTES} bytes`)
    case FileRefusal.Missing:
      return new PictureError(`FILE_MISSING`, `Nothing was uploaded`)
    case FileRefusal.Content:
      return new PictureError(`FILE_CONTENT`, `The file is not the image its type says`)
  }
}

/** The ledger's refusal, as the picture's error. */
function ledgerError(refusal: UploadRefusal): PictureError {
  return refusal === `UPLOADS_PENDING`
    ? new PictureError(`UPLOADS_PENDING`, `Finish the uploads already started first`)
    : new PictureError(
      `UPLOAD_BUDGET`,
      `You have uploaded as much as an hour allows. Try again later`,
    )
}

/**
 * Deletes a replaced picture's object and its queued deletion. A store that does not answer leaves
 * the queue row, and the worker tries again.
 */
async function deleteReplaced(
  { pictures, files }: Pick<PictureHandlerDependencies, `pictures` | `files`>,
  previous: string | null,
): Promise<void> {
  if (previous === null) return
  const key = pictureObjectKey(previous)
  try {
    await files.delete(key)
    await pictures.forgetDeletion(key)
  } catch {
    // The queue row stays for the worker.
  }
}

/**
 * `picture.sign`: the person asks to upload a picture of their own. The type and size are checked
 * before anything is signed, and again on the stored bytes at the confirm. The upload is kept in
 * the ledger every feature shares, under the person's lock, so their waiting uploads and hourly
 * budget count attachments of every kind and pictures together.
 */
export function createPictureSignHandler(
  { pictures, files, budget }: PictureHandlerDependencies,
): CommandHandler<PictureSignCommand> {
  return async ({ data }): Promise<SignedPictureUpload> => {
    const upload = await files.signUpload(RULE, { contentType: data.contentType, size: data.size })
    if (!upload.success) throw refusalError(upload.error)
    const id = uuidV7()
    const refusal = await pictures.reserve({
      id,
      recordKind: null,
      recordId: null,
      userId: data.actor.userId,
      stagingKey: upload.output.stagingKey,
      name: PICTURE_AUDIT_IDENTIFIER,
      contentType: data.contentType,
      size: data.size,
    }, budget)
    if (refusal) throw ledgerError(refusal)
    return { id, url: upload.output.url, headers: upload.output.headers }
  }
}

/**
 * `picture.confirm`: the PUT is done. The upload is taken first, so it confirms once however many
 * confirms arrive, and only for the person who signed it. The store moves the bytes to a key no
 * browser can write and checks them; then the picture replaces the person's old one, whose object
 * is deleted. A file refused at any step is deleted. A save that throws may have committed, so it
 * leaves the file, and the nightly clean-up deletes it if no person's picture names it.
 */
export function createPictureConfirmHandler(
  dependencies: PictureHandlerDependencies,
): CommandHandler<PictureConfirmCommand> {
  const { pictures, files, emit } = dependencies
  return async ({ data }): Promise<{ user: User }> => {
    const upload = await pictures.claim(data.id, data.actor.userId)
    if (!upload) throw new PictureError(`UPLOAD_NOT_FOUND`, `Upload not found`)
    const key = pictureObjectKey(upload.id)
    const queue = (objectKey: string) => pictures.queueDeletion(objectKey)
    let confirmed: FileResult<FileFacts>
    await pictures.forgetDeletion(key)
    try {
      confirmed = await files.confirmUpload(upload.stagingKey, key, {
        contentType: upload.contentType,
        size: upload.size,
      })
    } catch (error) {
      if (!(error instanceof FilesOffError)) {
        await deleteOrQueue(files, key, queue)
        await pictures.unclaim(upload.id, data.actor.userId).catch(() => {})
      }
      throw error
    }
    if (!confirmed.success) throw refusalError(confirmed.error)
    const result = await pictures.set(
      data.actor.userId,
      { id: upload.id, contentType: upload.contentType },
      data.request,
    )
    if (!result) {
      // The account went away meanwhile: nothing points at the file.
      await deleteOrQueue(files, key, queue)
      throw new PictureError(`UPLOAD_NOT_FOUND`, `Upload not found`)
    }
    await deleteReplaced(dependencies, result.previous)
    emit(new UserProfileUpdatedEvent({ user: result.user, request: data.request }))
    return { user: result.user }
  }
}

/** `picture.cancel`: the person drops an upload they signed. Only their own, and only while it waits. */
export function createPictureCancelHandler(
  { pictures }: Pick<PictureHandlerDependencies, `pictures`>,
): CommandHandler<PictureCancelCommand> {
  return async ({ data }): Promise<{ id: string }> => {
    await pictures.release(data.id, data.actor.userId)
    return { id: data.id }
  }
}

/**
 * `picture.remove`: the person's initials show again. Their picture's object is deleted now, or by
 * the worker. Removing when there is none answers the person as they are.
 */
export function createPictureRemoveHandler(
  dependencies: PictureHandlerDependencies,
): CommandHandler<PictureRemoveCommand> {
  const { pictures, emit } = dependencies
  return async ({ data }): Promise<{ user: User }> => {
    const result = await pictures.set(data.actor.userId, null, data.request)
    if (!result) throw new PictureError(`PICTURE_NOT_FOUND`, `Picture not found`)
    await deleteReplaced(dependencies, result.previous)
    if (result.previous !== null) {
      emit(new UserProfileUpdatedEvent({ user: result.user, request: data.request }))
    }
    return { user: result.user }
  }
}

/** What the picture operations need from the app: the buses. */
export interface PictureOperationDependencies {
  sign(command: PictureSignCommand): Promise<SignedPictureUpload>
  confirm(command: PictureConfirmCommand): Promise<{ user: User }>
  cancel(command: PictureCancelCommand): Promise<{ id: string }>
  remove(command: PictureRemoveCommand): Promise<{ user: User }>
}

/** {@link createPictureOperations} with each request dispatched on the command bus. */
export function pictureOperationsOnBuses(
  { commandBus }: Pick<OperationBuses, `commandBus`>,
): Operations<Actor> {
  return createPictureOperations({
    sign: (command) => commandBus.execute(command),
    confirm: (command) => commandBus.execute(command),
    cancel: (command) => commandBus.execute(command),
    remove: (command) => commandBus.execute(command),
  })
}

/**
 * The picture operations, listed once for the socket and `POST /api/call/<name>`. The person is
 * always the session's, never named in the payload.
 */
export function createPictureOperations(
  dependencies: PictureOperationDependencies,
): Operations<Actor> {
  return {
    "picture.sign": {
      kind: `command`,
      handle: async ({ actor, payload, idempotencyKey }) => {
        const input = parsePictureRequest(pictureSignPayloadSchema, payload)
        return await dependencies.sign(new PictureSignCommand({ actor, ...input, idempotencyKey }))
      },
    },
    "picture.confirm": {
      kind: `command`,
      handle: async ({ actor, requestId, payload, idempotencyKey }) => {
        const input = parsePictureRequest(pictureUploadPayloadSchema, payload)
        const request = operationRequest({ actor, requestId })
        return await dependencies.confirm(
          new PictureConfirmCommand({ actor, ...input, request, idempotencyKey }),
        )
      },
    },
    "picture.cancel": {
      kind: `command`,
      handle: async ({ actor, payload }) => {
        const input = parsePictureRequest(pictureUploadPayloadSchema, payload)
        return await dependencies.cancel(new PictureCancelCommand({ actor, ...input, request: {} }))
      },
    },
    "picture.remove": {
      kind: `command`,
      handle: async ({ actor, requestId, payload, idempotencyKey }) => {
        expectNoPayload(payload)
        const request = operationRequest({ actor, requestId })
        return await dependencies.remove(
          new PictureRemoveCommand({ actor, request, idempotencyKey }),
        )
      },
    },
  }
}
