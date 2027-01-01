import type { Attachment, AttachmentRepository, PendingAttachmentUpload } from "@domain/attachments"
import { AttachmentError } from "@domain/attachments"
import { FileRefusal, FILES_OFF_STORE, type FileStore } from "@server/files/files.ts"
import { uploadLimitRefusal } from "@server/files/upload-ledger.ts"
import { uploadRefusalError } from "@server/attachments/postgres-attachment-repository.ts"
import type { MemoryNoteRepository } from "./memory-notes.ts"

/**
 * A note's files in memory, on the live notes of `notes`, with the Postgres repository's rules for
 * the waiting uploads: claimed or released once, only by their signer and only from the group of
 * their note, and refused past the hourly budget (`uploadLimitRefusal`) with its error. Every
 * upload ever signed counts against that budget, as if all were signed in the same hour.
 */
export function memoryNoteAttachments(notes: MemoryNoteRepository): AttachmentRepository {
  const pending = new Map<string, PendingAttachmentUpload>()
  const claimed = new Map<string, PendingAttachmentUpload>()
  const cancelled = new Set<string>()
  const signed: PendingAttachmentUpload[] = []
  const stored = new Map<string, Attachment & { groupId: string; objectKey: string }>()
  const inGroup = (groupId: string, recordId: string) =>
    notes.notes.get(recordId)?.groupId === groupId
  const take = (groupId: string, id: string, userId: number) => {
    const upload = pending.get(id)
    if (!upload || upload.userId !== userId || !inGroup(groupId, upload.recordId)) return null
    pending.delete(id)
    return upload
  }
  return {
    hasLiveRecord: (groupId, recordId) => Promise.resolve(inGroup(groupId, recordId)),
    list: (groupId, recordId) =>
      Promise.resolve(
        [...stored.values()].filter((a) => a.groupId === groupId && a.recordId === recordId),
      ),
    get: (groupId, id) => {
      const row = stored.get(id)
      return Promise.resolve(row?.groupId === groupId ? row : null)
    },
    usage: (groupId) => {
      const rows = [...stored.values()].filter((a) => a.groupId === groupId)
      return Promise.resolve({
        files: rows.length,
        bytes: rows.reduce((sum, a) => sum + a.size, 0),
      })
    },
    countForRecord: (recordId) =>
      Promise.resolve([...stored.values()].filter((a) => a.recordId === recordId).length),
    releaseUpload: (groupId, id, userId) => {
      const upload = take(groupId, id, userId) ?? claimed.get(id)
      if (upload && upload.userId === userId && inGroup(groupId, upload.recordId)) {
        cancelled.add(id)
        claimed.delete(id)
      }
      return Promise.resolve()
    },
    createUpload: (upload, budget) => {
      const mine = signed.filter((one) => one.userId === upload.userId)
      const refusal = uploadLimitRefusal(
        {
          pending: [...pending.values()].filter((one) => one.userId === upload.userId).length,
          hourlyFiles: mine.length,
          hourlyBytes: mine.reduce((sum, one) => sum + one.size, 0),
        },
        upload.size,
        budget,
      )
      if (refusal) return Promise.reject(uploadRefusalError(refusal))
      signed.push(upload)
      pending.set(upload.id, upload)
      return Promise.resolve()
    },
    claimUpload: (groupId, id, userId) => {
      const upload = take(groupId, id, userId)
      if (upload) claimed.set(id, upload)
      return Promise.resolve(upload)
    },
    unclaimUpload: (groupId, id, userId) => {
      const upload = claimed.get(id)
      if (
        upload && !cancelled.has(id) && upload.userId === userId &&
        inGroup(groupId, upload.recordId)
      ) {
        claimed.delete(id)
        pending.set(id, upload)
      }
      return Promise.resolve()
    },
    add: (groupId, upload, objectKey, _caps, actorId) => {
      const attachment: Attachment = {
        id: upload.id,
        recordId: upload.recordId,
        name: upload.name,
        contentType: upload.contentType,
        size: upload.size,
        createdByUserId: actorId,
        createdAt: new Date(0),
      }
      stored.set(upload.id, { ...attachment, groupId, objectKey })
      return Promise.resolve(attachment)
    },
    remove: (groupId, id) => {
      const row = stored.get(id)
      if (row?.groupId !== groupId) {
        return Promise.reject(new AttachmentError(`ATTACHMENT_NOT_FOUND`, `File not found`))
      }
      stored.delete(id)
      return Promise.resolve(row.objectKey)
    },
    queueDeletion: () => Promise.resolve(),
    forgetDeletion: () => Promise.resolve(),
  }
}

/**
 * A file store in memory. A signed URL is `https://files.example.test/<staging key>`; `put` stores
 * bytes there as the client's PUT would, and a confirm finds them or refuses with `Missing`.
 */
export function memoryFiles() {
  const objects = new Map<string, Uint8Array>()
  let staged = 0
  const store: FileStore = {
    // The multipart calls are not used here: each refuses, as with files off.
    ...FILES_OFF_STORE,
    bucket: `files`,
    signUpload: (rule, file) => {
      if (!rule.types.includes(file.contentType)) {
        return Promise.resolve({ success: false, error: FileRefusal.Type })
      }
      const stagingKey = `uploads/tmp/${++staged}`
      return Promise.resolve({
        success: true,
        output: {
          url: `https://files.example.test/${stagingKey}`,
          headers: { "content-type": file.contentType },
          stagingKey,
        },
      })
    },
    confirmUpload: (stagingKey, key, file) => {
      const bytes = objects.get(stagingKey)
      if (!bytes) return Promise.resolve({ success: false, error: FileRefusal.Missing })
      objects.delete(stagingKey)
      objects.set(key, bytes)
      return Promise.resolve({ success: true, output: { ...file, size: bytes.length } })
    },
    signDownload: (key) => Promise.resolve(`https://files.example.test/${key}?signed`),
    delete: (key) => Promise.resolve(void objects.delete(key)),
    read: (key) => Promise.resolve(objects.get(key) ?? null),
  }
  return {
    store,
    objects,
    /** Stores `bytes` at a URL `signUpload` answered, as the client's PUT does. */
    put: (url: string, bytes: Uint8Array) =>
      void objects.set(new URL(url).pathname.slice(1), bytes),
  }
}
