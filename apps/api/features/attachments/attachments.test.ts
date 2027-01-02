/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { type AttachmentRules, type Entitlements, PlanError } from "@domain/billing"
import { GroupBusyError, GroupRole } from "@domain/groups"
import {
  type Attachment,
  ATTACHMENT_UPLOAD_BUDGET,
  AttachmentConfirmCommand,
  AttachmentDownloadQuery,
  AttachmentError,
  AttachmentListQuery,
  AttachmentRemoveCommand,
  type AttachmentRepository,
  AttachmentSignCommand,
  type PendingAttachmentUpload,
} from "@domain/attachments"
import { assertCanReadNotes, assertCanWriteNotes, NoteError } from "@domain/notes"
import { FileRefusal, FILES_OFF_STORE, FilesOffError, type FileStore } from "@server/files/files.ts"
import { rememberClient } from "../../cqrs/actor.ts"
import {
  type AttachmentHandlerDependencies,
  createAttachmentConfirmHandler,
  createAttachmentDownloadHandler,
  createAttachmentListHandler,
  createAttachmentOperations,
  createAttachmentRemoveHandler,
  createAttachmentSignHandler,
} from "./attachments.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { TEST_FREE_PLAN } from "../../../../libs/domain/billing/test-plans.ts"

const GROUP = `0190a000-0000-7000-8000-000000000001`
const OTHER_GROUP = `0190a000-0000-7000-8000-000000000002`
const NOTE = `0190a000-0000-7000-8000-000000000003`
const TASK = `0190a000-0000-7000-8000-000000000004`
const EDITOR = 1
const VIEWER = 2
const OTHER_EDITOR = 3
const MB = 1024 * 1024

const FREE = TEST_FREE_PLAN

/** The notes' rules, as `libs/server/notes/attachment-kind.ts` registers them. */
const NOTE_KIND = {
  name: `note`,
  assertCanRead: assertCanReadNotes,
  assertCanWrite: assertCanWriteNotes,
  recordNotFound: () => new NoteError(`NOTE_NOT_FOUND`, `Note not found`),
}
/** A second kind, the way a product would add one: its own record and its own error. */
const TASK_KIND = {
  name: `task`,
  assertCanRead: assertCanReadNotes,
  assertCanWrite: assertCanWriteNotes,
  recordNotFound: () => new Error(`TASK_NOT_FOUND`),
}

type StoredFile = Attachment & { objectKey: string; groupId: string; kind: string }
type WaitingUpload = PendingAttachmentUpload & { kind: string }

/**
 * One kind's attachments in memory, with one live record in {@link GROUP}. Kinds made from the
 * same `pending` and `stored` share them, as they share `file_uploads` and the group's usage.
 */
function memoryAttachments(
  kind: string,
  record: string,
  pending = new Map<string, WaitingUpload>(),
  stored = new Map<string, StoredFile>(),
) {
  const queued: string[] = []
  const forgotten: string[] = []
  const added: string[] = []
  const budgets: Parameters<AttachmentRepository[`createUpload`]>[1][] = []
  const clients: (string | undefined)[] = []
  let failAdd: Error | null = null
  let loseAnswer: Error | null = null
  let failUnclaim: Error | null = null
  const claimed = new Map<string, PendingAttachmentUpload & { kind: string }>()
  const cancelled = new Set<string>()
  const own = () => [...stored.values()].filter((a) => a.kind === kind)
  const repository: AttachmentRepository = {
    hasLiveRecord: (groupId, recordId) => Promise.resolve(groupId === GROUP && recordId === record),
    list: (groupId, recordId) =>
      Promise.resolve(own().filter((a) => a.groupId === groupId && a.recordId === recordId)),
    get: (groupId, id) => {
      const row = own().find((a) => a.id === id)
      return Promise.resolve(row && row.groupId === groupId ? row : null)
    },
    usage: () =>
      Promise.resolve({
        files: stored.size,
        bytes: [...stored.values()].reduce((sum, a) => sum + a.size, 0),
      }),
    countForRecord: (recordId) =>
      Promise.resolve(own().filter((a) => a.recordId === recordId).length),
    // The record lives in GROUP, so an upload is released or claimed only from there.
    releaseUpload: (groupId, id, userId) => {
      const upload = pending.get(id) ?? claimed.get(id)
      if (groupId === GROUP && upload?.userId === userId && upload.kind === kind) {
        pending.delete(id)
        claimed.delete(id)
        cancelled.add(id)
      }
      return Promise.resolve()
    },
    createUpload: (upload, budget, options) => {
      budgets.push(budget)
      clients.push(options?.client)
      pending.set(upload.id, { ...upload, kind })
      return Promise.resolve()
    },
    claimUpload: (groupId, id, userId) => {
      const upload = pending.get(id)
      if (!upload || groupId !== GROUP || upload.userId !== userId || upload.kind !== kind) {
        return Promise.resolve(null)
      }
      pending.delete(id)
      claimed.set(id, upload)
      return Promise.resolve(upload)
    },
    unclaimUpload: (groupId, id, userId) => {
      if (failUnclaim) return Promise.reject(failUnclaim)
      const upload = claimed.get(id)
      if (
        upload && !cancelled.has(id) && groupId === GROUP && upload.userId === userId &&
        upload.kind === kind
      ) {
        claimed.delete(id)
        pending.set(id, upload)
      }
      return Promise.resolve()
    },
    add: (groupId, upload, objectKey, _caps, actorId) => {
      if (failAdd) return Promise.reject(failAdd)
      if (groupId !== GROUP || upload.recordId !== record) {
        return Promise.reject(new Error(`the record is not live`))
      }
      const attachment: Attachment = {
        id: upload.id,
        recordId: upload.recordId,
        name: upload.name,
        contentType: upload.contentType,
        size: upload.size,
        createdByUserId: actorId,
        createdAt: new Date(0),
      }
      stored.set(upload.id, { ...attachment, objectKey, groupId, kind })
      added.push(objectKey)
      return loseAnswer ? Promise.reject(loseAnswer) : Promise.resolve(attachment)
    },
    remove: (groupId, id) => {
      const row = stored.get(id)
      if (!row || row.groupId !== groupId || row.kind !== kind) {
        return Promise.reject(new AttachmentError("ATTACHMENT_NOT_FOUND", "File not found"))
      }
      stored.delete(id)
      return Promise.resolve(row.objectKey)
    },
    queueDeletion: (key) => {
      queued.push(key)
      return Promise.resolve()
    },
    forgetDeletion: (key) => {
      forgotten.push(key)
      return Promise.resolve()
    },
  }
  return {
    repository,
    pending,
    stored,
    queued,
    forgotten,
    added,
    budgets,
    clients,
    failNextAdd: (error: Error) => (failAdd = error),
    failNextUnclaim: (error: Error) => (failUnclaim = error),
    /** The next add stores the row, then throws: the commit landed and its answer was lost. */
    loseNextAnswer: (error: Error) => (loseAnswer = error),
  }
}

/** A file store that records its calls; `confirm` says what the stored bytes turn out to be. */
function fakeFiles(
  confirm: FileRefusal | null = null,
  options: {
    confirmError?: Error
    failConfirmOnce?: boolean
    failDelete?: boolean
    onConfirm?: () => void
  } = {},
) {
  const calls: { method: string; args: unknown[] }[] = []
  const record = (method: string, ...args: unknown[]) => calls.push({ method, args })
  let staged = 0
  const files: FileStore = {
    // The multipart calls are not used here: each refuses, as with files off.
    ...FILES_OFF_STORE,
    bucket: `files`,
    signUpload(rule, file) {
      record(`signUpload`, rule, file)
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
          headers: { "content-type": file.contentType },
          stagingKey,
        },
      })
    },
    confirmUpload(stagingKey, key, signed) {
      record(`confirmUpload`, stagingKey, key, signed)
      if (options.onConfirm) options.onConfirm()
      if (options.confirmError) {
        const error = options.confirmError
        if (options.failConfirmOnce) options.confirmError = undefined
        return Promise.reject(error)
      }
      return Promise.resolve(
        confirm === null ? { success: true, output: signed } : { success: false, error: confirm },
      )
    },
    signDownload(key, file) {
      record(`signDownload`, key, file)
      return Promise.resolve(`https://app.example.test/get/${key}`)
    },
    delete(key) {
      record(`delete`, key)
      return options.failDelete ? Promise.reject(new Error(`store down`)) : Promise.resolve()
    },
    read: () => Promise.resolve(null),
    isReachable: () => Promise.resolve(true),
  }
  return { files, calls }
}

function setUp(
  options: {
    confirm?: FileRefusal | null
    confirmError?: Error
    failConfirmOnce?: boolean
    failDelete?: boolean
    onConfirm?: (setup: { cancelAs: (userId: number, id: string) => Promise<unknown> }) => void
    limits?: Partial<Entitlements["limits"]>
    rules?: Partial<AttachmentRules>
    /** Files are off (`FILES=false`): the handlers get `FILES_OFF_STORE`. */
    filesOff?: boolean
  } = {},
) {
  const memory = memoryAttachments(NOTE_KIND.name, NOTE)
  const tasks = memoryAttachments(TASK_KIND.name, TASK, memory.pending, memory.stored)
  const onConfirmHook = () =>
    options.onConfirm?.({
      cancelAs: (userId, id) => memory.repository.releaseUpload(GROUP, id, userId),
    })
  const store = fakeFiles(options.confirm ?? null, {
    confirmError: options.confirmError,
    failConfirmOnce: options.failConfirmOnce,
    failDelete: options.failDelete,
    onConfirm: onConfirmHook,
  })
  if (options.filesOff) store.files = FILES_OFF_STORE
  const roles = new Map([[EDITOR, GroupRole.EDITOR], [VIEWER, GroupRole.VIEWER], [
    OTHER_EDITOR,
    GroupRole.EDITOR,
  ]])
  const accesses: unknown[][] = []
  const dependencies: AttachmentHandlerDependencies = {
    recordFileAccess: (...args: unknown[]) => {
      accesses.push(args)
      return Promise.resolve()
    },
    kinds: [NOTE_KIND, TASK_KIND],
    attachments: (kind) => kind === TASK_KIND.name ? tasks.repository : memory.repository,
    files: store.files,
    groups: {
      roleOf: (groupId, userId) =>
        Promise.resolve(groupId === GROUP ? roles.get(userId) ?? null : null),
    },
    plans: {
      of: () =>
        Promise.resolve({
          limits: { ...FREE.entitlements.limits, ...options.limits },
          rules: { ...FREE.attachments, ...options.rules },
        }),
    },
    budget: ATTACHMENT_UPLOAD_BUDGET,
  }
  const sign = createAttachmentSignHandler(dependencies)
  const confirm = createAttachmentConfirmHandler(dependencies)
  const actor = (userId: number) => ({ userId, sessionId: `s`, role: 1 }) as never
  const signAs = (
    userId: number,
    file: { name?: string; contentType?: string; size?: number } = {},
    kind = NOTE_KIND.name,
    recordId = kind === TASK_KIND.name ? TASK : NOTE,
  ) =>
    sign(
      new AttachmentSignCommand({
        kind,
        actor: actor(userId),
        groupId: GROUP,
        recordId,
        name: file.name ?? `scan.pdf`,
        contentType: file.contentType ?? `application/pdf`,
        size: file.size ?? 1000,
      }),
    )
  const confirmAs = (userId: number, id: string, groupId = GROUP, kind = NOTE_KIND.name) =>
    confirm(new AttachmentConfirmCommand({ kind, actor: actor(userId), groupId, id }))
  return { ...memory, ...store, tasks, dependencies, actor, signAs, confirmAs, accesses }
}

Deno.test("an editor's upload is signed to a staging key and waits for its confirm", async () => {
  const { signAs, pending, calls, budgets } = setUp()

  const signed = await signAs(EDITOR)

  expect(signed.url).toBe(`https://app.example.test/uploads/tmp/1`)
  expect(pending.get(signed.id)).toMatchObject({ userId: EDITOR, stagingKey: `uploads/tmp/1` })
  expect(calls[0].args[0]).toMatchObject({ maxBytes: 2 * MB })
  expect(budgets).toEqual([ATTACHMENT_UPLOAD_BUDGET])
})

Deno.test("the sign handler forwards the remembered client address to createUpload", async () => {
  const { dependencies, actor, clients } = setUp()
  const sign = createAttachmentSignHandler(dependencies)
  const caller = actor(EDITOR)
  rememberClient(caller, `203.0.113.7`)

  await sign(
    new AttachmentSignCommand({
      kind: NOTE_KIND.name,
      actor: caller,
      groupId: GROUP,
      recordId: NOTE,
      name: `scan.pdf`,
      contentType: `application/pdf`,
      size: 1000,
    }),
  )

  expect(clients).toEqual([`203.0.113.7`])
})

Deno.test("a viewer and a stranger are refused before anything is signed", async () => {
  const { signAs, calls, actor, dependencies } = setUp()
  await expect(signAs(VIEWER)).rejects.toMatchObject({ code: `ROLE_INSUFFICIENT` })
  const stranger = createAttachmentSignHandler(dependencies)
  await expect(stranger(
    new AttachmentSignCommand({
      kind: NOTE_KIND.name,
      actor: actor(EDITOR),
      groupId: OTHER_GROUP,
      recordId: NOTE,
      name: `a.png`,
      contentType: `image/png`,
      size: 10,
    }),
  )).rejects.toMatchObject({ code: `GROUP_NOT_FOUND` })
  expect(calls).toEqual([])
})

Deno.test("each file rule refuses before signing: type, size and a full note", async () => {
  const typed = setUp()
  await expect(typed.signAs(EDITOR, { name: `photo.heic`, contentType: `image/heic` })).rejects
    .toMatchObject({ code: `FILE_TYPE` })
  await expect(typed.signAs(EDITOR, { contentType: `image/svg+xml` })).rejects
    .toMatchObject({ code: `FILE_TYPE` })
  await expect(typed.signAs(EDITOR, { size: 2 * MB + 1 })).rejects
    .toMatchObject({ code: `FILE_TOO_LARGE`, limit: 2 * MB })

  const full = setUp({ rules: { maxPerRecord: 1 } })
  await full.confirmAs(EDITOR, (await full.signAs(EDITOR)).id)
  await expect(full.signAs(EDITOR)).rejects.toMatchObject({ code: `RECORD_FULL`, limit: 1 })
})

Deno.test("a group at its plan's file or byte cap is refused with the plan's answer", async () => {
  const files = setUp({ limits: { maxAttachments: 1 } })
  await files.confirmAs(EDITOR, (await files.signAs(EDITOR)).id)
  const refusal = await files.signAs(EDITOR).catch((error) => error)
  expect(refusal).toBeInstanceOf(PlanError)
  expect(refusal).toMatchObject({ entitlement: `maxAttachments`, limit: 1, canUpgrade: false })

  const bytes = setUp({ limits: { storageBytes: 1500 } })
  await bytes.confirmAs(EDITOR, (await bytes.signAs(EDITOR, { size: 1000 })).id)
  await expect(bytes.signAs(EDITOR, { size: 501 })).rejects.toMatchObject({
    entitlement: `storageBytes`,
  })
  await bytes.signAs(EDITOR, { size: 500 })
})

Deno.test("a plan that raises the file size limit lets a larger file in, with no other change", async () => {
  const raised = setUp({ rules: { maxFileBytes: 5 * MB } })
  const signed = await raised.signAs(EDITOR, { size: 3 * MB })
  expect(raised.pending.get(signed.id)?.size).toBe(3 * MB)
})

Deno.test("only the person who signed an upload confirms it, and only once", async () => {
  const { signAs, confirmAs, calls, stored } = setUp()
  const { id } = await signAs(EDITOR)

  await expect(confirmAs(OTHER_EDITOR, id)).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })
  const [first, second] = await Promise.allSettled([confirmAs(EDITOR, id), confirmAs(EDITOR, id)])

  expect(first.status).toBe(`fulfilled`)
  expect(second).toMatchObject({ status: `rejected`, reason: { code: `UPLOAD_NOT_FOUND` } })
  expect(stored.size).toBe(1)
  expect(calls.filter((call) => call.method === `confirmUpload`)).toEqual([{
    method: `confirmUpload`,
    args: [`uploads/tmp/1`, `attachments/${id}`, { contentType: `application/pdf`, size: 1000 }],
  }])
})

Deno.test("a viewer cannot confirm, and the upload stays for its owner", async () => {
  const { signAs, confirmAs, pending } = setUp()
  const { id } = await signAs(EDITOR)
  await expect(confirmAs(VIEWER, id)).rejects.toMatchObject({ code: `ROLE_INSUFFICIENT` })
  expect(pending.has(id)).toBe(true)
})

Deno.test("a file whose bytes are not its type is refused and never added", async () => {
  const { signAs, confirmAs, stored } = setUp({ confirm: FileRefusal.Content })
  const { id } = await signAs(EDITOR, { name: `invoice.pdf` })
  await expect(confirmAs(EDITOR, id)).rejects.toMatchObject({ code: `FILE_CONTENT` })
  expect(stored.size).toBe(0)
})

Deno.test("a confirmed file the group has no room for is deleted from the store", async () => {
  const { signAs, confirmAs, calls, failNextAdd } = setUp()
  const { id } = await signAs(EDITOR)
  failNextAdd(new PlanError(`PLAN_LIMIT_REACHED`, `maxAttachments`, 1, false, `full`))

  await expect(confirmAs(EDITOR, id)).rejects.toBeInstanceOf(PlanError)
  expect(calls.at(-1)).toEqual({ method: `delete`, args: [`attachments/${id}`] })
})

Deno.test("a save that commits and then loses its connection keeps the file", async () => {
  const { signAs, confirmAs, calls, queued, stored, loseNextAnswer } = setUp()
  const { id } = await signAs(EDITOR)
  loseNextAnswer(new Error(`write CONNECTION_CLOSED`))

  await expect(confirmAs(EDITOR, id)).rejects.toThrow(`CONNECTION_CLOSED`)

  expect(stored.has(id)).toBe(true)
  expect(calls.filter((call) => call.method === `delete`)).toEqual([])
  expect(queued).toEqual([])
})

Deno.test("a save that fails with no known refusal leaves the file for the clean-up", async () => {
  const { signAs, confirmAs, calls, queued, failNextAdd } = setUp({ failDelete: true })
  const { id } = await signAs(EDITOR)
  failNextAdd(new Error(`terminating connection due to administrator command`))

  await expect(confirmAs(EDITOR, id)).rejects.toThrow(`terminating connection`)

  expect(calls.filter((call) => call.method === `delete`)).toEqual([])
  expect(queued).toEqual([])
})

Deno.test("a save refused by the attachment rules or the kind's own error deletes the file at once", async () => {
  for (
    const refusal of [
      new GroupBusyError(),
      new AttachmentError(`RECORD_FULL`, `full`, 1),
      new NoteError(`NOTE_NOT_FOUND`, `Note not found`),
    ]
  ) {
    const { signAs, confirmAs, calls, failNextAdd } = setUp()
    const { id } = await signAs(EDITOR)
    failNextAdd(refusal)

    await expect(confirmAs(EDITOR, id)).rejects.toBe(refusal)

    expect(calls.at(-1)).toEqual({ method: `delete`, args: [`attachments/${id}`] })
  }
})

Deno.test("a kind whose missing record is a plain Error does not make every Error a refusal", async () => {
  const { signAs, confirmAs, calls, tasks } = setUp()
  const { id } = await signAs(EDITOR, {}, TASK_KIND.name)
  tasks.failNextAdd(new Error(`connection reset`))

  await expect(confirmAs(EDITOR, id, GROUP, TASK_KIND.name)).rejects.toThrow(`connection reset`)

  expect(calls.filter((call) => call.method === `delete`)).toEqual([])
  expect(tasks.queued).toEqual([])
})

Deno.test("a store failure after the copy during attachment confirm deletes the copy or queues its deletion (#1602)", async () => {
  const transient = setUp({ confirmError: new Error(`getRange failed`), failConfirmOnce: true })
  const first = await transient.signAs(EDITOR)
  await expect(transient.confirmAs(EDITOR, first.id)).rejects.toThrow(`getRange failed`)
  expect(transient.calls.at(-1)).toEqual({ method: `delete`, args: [`attachments/${first.id}`] })
  expect(transient.queued).toEqual([])
  expect(transient.stored.size).toBe(0)
  // Transient error releases the claim so retrying succeeds and clears any queued deletion.
  expect((await transient.confirmAs(EDITOR, first.id)).attachment.id).toBe(first.id)
  expect(transient.forgotten).toContain(`attachments/${first.id}`)

  const down = setUp({ confirmError: new Error(`delete staging failed`), failDelete: true })
  const second = await down.signAs(EDITOR)
  await expect(down.confirmAs(EDITOR, second.id)).rejects.toThrow(`delete staging failed`)
  expect(down.queued).toEqual([`attachments/${second.id}`])
  expect(down.stored.size).toBe(0)

  const addFailedDown = setUp({ failDelete: true })
  const third = await addFailedDown.signAs(EDITOR)
  addFailedDown.failNextAdd(new PlanError(`PLAN_LIMIT_REACHED`, `maxAttachments`, 1, false, `full`))
  await expect(addFailedDown.confirmAs(EDITOR, third.id)).rejects.toBeInstanceOf(PlanError)
  expect(addFailedDown.queued).toEqual([`attachments/${third.id}`])

  // With files off, confirm refuses before any copy and queues nothing.
  const filesOff = setUp({ filesOff: true })
  const waiting = {
    id: `0190a000-0000-7000-8000-000000000099`,
    recordId: NOTE,
    userId: EDITOR,
    stagingKey: `uploads/tmp/99`,
    name: `scan.pdf`,
    contentType: `application/pdf`,
    size: 1000,
    kind: NOTE_KIND.name,
  }
  filesOff.pending.set(waiting.id, waiting)
  await expect(filesOff.confirmAs(EDITOR, waiting.id)).rejects.toBeInstanceOf(FilesOffError)
  expect(filesOff.queued).toEqual([])
  await expect(filesOff.confirmAs(EDITOR, waiting.id)).rejects.toMatchObject({
    code: `UPLOAD_NOT_FOUND`,
  })
})

Deno.test("attachment confirm keeps the claim on refusal, add error, cancel, and surfaces store error if unclaim throws", async () => {
  const refused = setUp({ confirm: FileRefusal.Content })
  const ref = await refused.signAs(EDITOR)
  await expect(refused.confirmAs(EDITOR, ref.id)).rejects.toMatchObject({ code: `FILE_CONTENT` })
  await expect(refused.confirmAs(EDITOR, ref.id)).rejects.toMatchObject({
    code: `UPLOAD_NOT_FOUND`,
  })

  const addErr = setUp()
  const ae = await addErr.signAs(EDITOR)
  addErr.failNextAdd(new Error(`db down`))
  await expect(addErr.confirmAs(EDITOR, ae.id)).rejects.toThrow(`db down`)
  await expect(addErr.confirmAs(EDITOR, ae.id)).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })

  const racing = setUp({
    confirmError: new Error(`s3 flake`),
    failConfirmOnce: true,
    onConfirm: ({ cancelAs }) => void cancelAs(EDITOR, rcId),
  })
  const rcId = (await racing.signAs(EDITOR)).id
  await expect(racing.confirmAs(EDITOR, rcId)).rejects.toThrow(`s3 flake`)
  await expect(racing.confirmAs(EDITOR, rcId)).rejects.toMatchObject({ code: `UPLOAD_NOT_FOUND` })

  const unclaimErr = setUp({ confirmError: new Error(`s3 down`) })
  const ue = await unclaimErr.signAs(EDITOR)
  unclaimErr.failNextUnclaim(new Error(`unclaim db down`))
  await expect(unclaimErr.confirmAs(EDITOR, ue.id)).rejects.toThrow(`s3 down`)
})

Deno.test("removing a file deletes its object and forgets the queued deletion", async () => {
  const setup = setUp()
  const { id } = await setup.signAs(EDITOR)
  await setup.confirmAs(EDITOR, id)
  // Ignore confirm's pre-emptive forgetDeletion so the assertion checks remove's call alone.
  setup.forgotten.length = 0
  const remove = createAttachmentRemoveHandler(setup.dependencies)

  await expect(
    remove(
      new AttachmentRemoveCommand({ kind: `note`, actor: setup.actor(VIEWER), groupId: GROUP, id }),
    ),
  )
    .rejects.toMatchObject({ code: `ROLE_INSUFFICIENT` })
  await remove(
    new AttachmentRemoveCommand({ kind: `note`, actor: setup.actor(EDITOR), groupId: GROUP, id }),
  )

  expect(setup.calls.at(-1)).toEqual({ method: `delete`, args: [`attachments/${id}`] })
  expect(setup.forgotten).toEqual([`attachments/${id}`])
})

Deno.test("a view-as download records the operator, group, file and request before returning the link", async () => {
  const { signAs, confirmAs, dependencies, accesses } = setUp()
  const { id } = await signAs(EDITOR)
  await confirmAs(EDITOR, id)
  const unused = () => Promise.resolve(null as never)
  const operations = createAttachmentOperations(attachmentKinds(NOTES_ON), {
    sign: unused,
    confirm: unused,
    cancel: unused,
    remove: unused,
    list: unused,
    download: createAttachmentDownloadHandler(dependencies),
  })
  const context = {
    actor: { userId: VIEWER, viewAs: { operatorId: 42 } } as never,
    requestId: `req`,
    signal: new AbortController().signal,
    payload: { groupId: GROUP, id },
  }
  const download = operations[`attachment.download`].handle
  await expect(download({ ...context, payload: { ...context.payload, actor: {} } }))
    .rejects.toMatchObject({ code: `INVALID_REQUEST` })
  expect(await download(context)).toEqual({ url: `https://app.example.test/get/attachments/${id}` })
  expect(accesses).toEqual([[
    { id: 42 },
    GROUP,
    { id, name: `scan.pdf`, kind: `note`, recordId: NOTE },
    `open`,
    `req`,
  ]])
  dependencies.recordFileAccess = () => Promise.reject(new Error(`audit unavailable`))
  await expect(download(context)).rejects.toThrow(`audit unavailable`)
})

Deno.test("a refused or unsigned view-as download records no file access", async () => {
  const { signAs, confirmAs, dependencies, accesses } = setUp()
  const { id } = await signAs(EDITOR)
  await confirmAs(EDITOR, id)
  const download = createAttachmentDownloadHandler(dependencies)
  const input = {
    actor: { userId: VIEWER, viewAs: { operatorId: 42 } } as never,
    kind: `note`,
    groupId: GROUP,
    id,
  }
  await expect(download(new AttachmentDownloadQuery({ ...input, groupId: OTHER_GROUP })))
    .rejects.toMatchObject({ code: `GROUP_NOT_FOUND` })
  for (const change of [{ id: NOTE }, { kind: `task` }]) {
    await expect(download(new AttachmentDownloadQuery({ ...input, ...change })))
      .rejects.toMatchObject({ code: `ATTACHMENT_NOT_FOUND` })
  }
  dependencies.files.signDownload = () => Promise.reject(new Error(`store down`))
  await expect(download(new AttachmentDownloadQuery(input))).rejects.toThrow(`store down`)
  expect(accesses).toEqual([])
})

Deno.test("a download is signed for a member of the file's group only, with its confirmed type", async () => {
  const setup = setUp()
  const { id } = await setup.signAs(EDITOR, { name: `scan.pdf` })
  await setup.confirmAs(EDITOR, id)
  const download = createAttachmentDownloadHandler(setup.dependencies)

  const { url } = await download(
    new AttachmentDownloadQuery({ kind: `note`, actor: setup.actor(VIEWER), groupId: GROUP, id }),
  )
  expect(url).toBe(`https://app.example.test/get/attachments/${id}`)
  expect(setup.accesses).toEqual([])
  expect(setup.calls.at(-1)?.args[1]).toEqual({
    contentType: `application/pdf`,
    filename: `scan.pdf`,
  })
  await expect(download(
    new AttachmentDownloadQuery({
      kind: `note`,
      actor: setup.actor(VIEWER),
      groupId: OTHER_GROUP,
      id,
    }),
  )).rejects.toMatchObject({ code: `GROUP_NOT_FOUND` })
})

Deno.test("with files off, an upload is refused with FilesOffError and nothing waits for a confirm", async () => {
  const { signAs, pending } = setUp({ filesOff: true })

  await expect(signAs(EDITOR)).rejects.toBeInstanceOf(FilesOffError)
  expect(pending.size).toBe(0)
})

Deno.test("the list gives a member the note's files and the group's room under its plan", async () => {
  const setup = setUp()
  await setup.confirmAs(EDITOR, (await setup.signAs(EDITOR, { size: 700 })).id)
  const list = createAttachmentListHandler(setup.dependencies)

  const result = await list(
    new AttachmentListQuery({
      kind: `note`,
      actor: setup.actor(VIEWER),
      groupId: GROUP,
      recordId: NOTE,
    }),
  )

  expect(result.attachments.map((a) => a.size)).toEqual([700])
  expect(result.usage).toEqual({
    files: 1,
    bytes: 700,
    maxFiles: 100,
    maxBytes: 200 * MB,
    maxFileBytes: 2 * MB,
    maxPerRecord: 10,
  })
})

Deno.test("an upload signed for one kind cannot be confirmed through another", async () => {
  const { signAs, confirmAs, pending, stored } = setUp()
  const { id } = await signAs(EDITOR)

  await expect(confirmAs(EDITOR, id, GROUP, TASK_KIND.name)).rejects.toMatchObject({
    code: `UPLOAD_NOT_FOUND`,
  })
  expect(pending.has(id)).toBe(true)
  await confirmAs(EDITOR, id)
  expect(stored.get(id)?.kind).toBe(NOTE_KIND.name)
})

Deno.test("a file of one kind cannot be removed or downloaded through another", async () => {
  const setup = setUp()
  const { id } = await setup.signAs(EDITOR)
  await setup.confirmAs(EDITOR, id)
  const actor = setup.actor(EDITOR)

  await expect(
    createAttachmentRemoveHandler(setup.dependencies)(
      new AttachmentRemoveCommand({ kind: TASK_KIND.name, actor, groupId: GROUP, id }),
    ),
  ).rejects.toMatchObject({ code: `ATTACHMENT_NOT_FOUND` })
  await expect(
    createAttachmentDownloadHandler(setup.dependencies)(
      new AttachmentDownloadQuery({ kind: TASK_KIND.name, actor, groupId: GROUP, id }),
    ),
  ).rejects.toMatchObject({ code: `ATTACHMENT_NOT_FOUND` })
  expect(setup.stored.has(id)).toBe(true)
})

Deno.test("the group's file and byte caps count the files of every kind together", async () => {
  const files = setUp({ limits: { maxAttachments: 1 } })
  await files.confirmAs(EDITOR, (await files.signAs(EDITOR)).id)
  await expect(files.signAs(EDITOR, {}, TASK_KIND.name)).rejects.toMatchObject({
    entitlement: `maxAttachments`,
  })

  const bytes = setUp({ limits: { storageBytes: 1500 } })
  await bytes.confirmAs(EDITOR, (await bytes.signAs(EDITOR, {}, TASK_KIND.name)).id, GROUP, `task`)
  await expect(bytes.signAs(EDITOR, { size: 501 })).rejects.toMatchObject({
    entitlement: `storageBytes`,
  })
})

Deno.test("the per-record cap counts one record's files, not another kind's", async () => {
  const setup = setUp({ rules: { maxPerRecord: 1 } })
  await setup.confirmAs(EDITOR, (await setup.signAs(EDITOR)).id)

  const signed = await setup.signAs(EDITOR, {}, TASK_KIND.name)
  expect(setup.pending.get(signed.id)).toMatchObject({ kind: TASK_KIND.name, recordId: TASK })
})

Deno.test("a record that is not live answers with its own kind's error before anything is signed", async () => {
  const { signAs, calls, pending, dependencies, actor } = setUp()
  await expect(signAs(EDITOR, {}, TASK_KIND.name, NOTE)).rejects.toThrow(`TASK_NOT_FOUND`)
  await expect(signAs(EDITOR, {}, NOTE_KIND.name, TASK)).rejects.toMatchObject({
    code: `NOTE_NOT_FOUND`,
  })
  expect(calls).toEqual([])
  expect(pending.size).toBe(0)

  const list = createAttachmentListHandler(dependencies)
  await expect(
    list(
      new AttachmentListQuery({
        kind: TASK_KIND.name,
        actor: actor(VIEWER),
        groupId: GROUP,
        recordId: NOTE,
      }),
    ),
  ).rejects.toThrow(`TASK_NOT_FOUND`)
  await expect(
    list(
      new AttachmentListQuery({
        kind: NOTE_KIND.name,
        actor: actor(VIEWER),
        groupId: GROUP,
        recordId: TASK,
      }),
    ),
  ).rejects.toMatchObject({ code: `NOTE_NOT_FOUND` })
})

Deno.test("a kind the API does not serve is refused before anything is signed", async () => {
  const { signAs, calls } = setUp()
  await expect(signAs(EDITOR, {}, `invoice`, NOTE)).rejects.toMatchObject({
    code: `INVALID_REQUEST`,
  })
  expect(calls).toEqual([])
})
