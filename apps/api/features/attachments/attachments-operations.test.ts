/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { createAttachmentOperations } from "./attachments.ts"
import { attachmentKinds } from "@server/attachments/registry.ts"
import { NOTES_OFF, NOTES_ON } from "@server/notes/setup.ts"

const GROUP = `0190a000-0000-7000-8000-000000000001`
const NOTE = `0190a000-0000-7000-8000-000000000003`
const TASK = `0190a000-0000-7000-8000-000000000004`
const EDITOR = 1

/** A second kind's operations, as a product would register them. */
const TASK_OPERATIONS = { name: `task`, prefix: `taskFile`, recordField: `taskId` }

/** Operations whose buses record the commands they get. */
function recordingOperations(
  kinds: Parameters<typeof createAttachmentOperations>[0],
  download?: Parameters<typeof createAttachmentOperations>[1][`download`],
) {
  const sent: { kind: string; recordId?: string }[] = []
  const take = (command: { data: { kind: string; recordId?: string } }) => {
    sent.push({ kind: command.data.kind, recordId: command.data.recordId })
    return Promise.resolve(null as never)
  }
  const operations = createAttachmentOperations(kinds, {
    sign: take,
    confirm: take,
    cancel: take,
    remove: take,
    list: take,
    download: download ?? take,
  })
  const run = (name: string, payload: unknown) =>
    operations[name].handle({ actor: { userId: EDITOR }, payload } as never)
  return { operations, sent, run }
}

Deno.test("with the notes off, attachment operations are unknown and another kind's stay", () => {
  const on = Object.keys(recordingOperations(attachmentKinds(NOTES_ON)).operations)
  expect(on).toEqual([
    `attachment.sign`,
    `attachment.confirm`,
    `attachment.cancel`,
    `attachment.remove`,
    `attachment.list`,
    `attachment.download`,
  ])
  const off = recordingOperations([...attachmentKinds(NOTES_OFF), TASK_OPERATIONS])
  expect(Object.keys(off.operations).sort()).toEqual([
    `taskFile.cancel`,
    `taskFile.confirm`,
    `taskFile.download`,
    `taskFile.list`,
    `taskFile.remove`,
    `taskFile.sign`,
  ])
})

Deno.test("an operation names its kind from its registration, and a payload naming one is refused", async () => {
  const { run, sent } = recordingOperations([...attachmentKinds(NOTES_ON), TASK_OPERATIONS])
  const file = { groupId: GROUP, name: `scan.pdf`, contentType: `application/pdf`, size: 10 }

  await run(`attachment.sign`, { ...file, noteId: NOTE })
  await run(`taskFile.list`, { groupId: GROUP, taskId: TASK })
  expect(sent).toEqual([{ kind: `note`, recordId: NOTE }, { kind: `task`, recordId: TASK }])

  for (
    const payload of [
      { ...file, noteId: NOTE, kind: `task` },
      { ...file, recordId: NOTE },
      { ...file, taskId: NOTE },
    ]
  ) {
    await expect(run(`attachment.sign`, payload)).rejects.toMatchObject({
      code: `INVALID_REQUEST`,
    })
  }
  expect(sent).toHaveLength(2)
})
