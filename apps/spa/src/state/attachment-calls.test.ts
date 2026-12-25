import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { attachmentCalls } from "./attachments.ts"

const GROUP = `0199c3a0-0000-7000-8000-000000000001`
const NOTE = `0199c3a0-0000-7000-8000-000000000002`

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
