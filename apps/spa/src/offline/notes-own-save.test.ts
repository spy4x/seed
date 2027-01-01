import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import { NOTE_TAG_MAX } from "@domain/notes"
import type { NoteItem } from "../state/notes.ts"
import type { NotePayload } from "./notes-cache.ts"
import { groupId, layerWith, note } from "./offline-notes-fixture.ts"

const first = { groupId, title: `First`, body: `Draft`, tagIds: [`b`, `a`] }
const latest = { groupId, title: `Last`, body: `Revised`, tagIds: [`c`] }
const saved = { ...note(`n`, 2), ...first, tagIds: [`a`, `b`] }

/** Lose the first reply, edit offline, then read the current note after a version refusal. */
async function reconnect(payload: NotePayload, server: NoteItem) {
  const online = { socket: true }
  const { calls, notes: { outbox } } = layerWith(online)
  const sent: unknown[] = []
  calls.command = (_name, input) => {
    sent.push(input)
    if (sent.length === 1) return Promise.reject(new ConnectionLostError(`reply lost`))
    if (sent.length === 2) {
      return Promise.reject(
        new RealtimeRequestError(`conflict`, `refused`, { code: `VERSION_CONFLICT` }),
      )
    }
    return Promise.resolve({ note: { ...note(`n`, 3), ...latest } })
  }
  calls.query = () => Promise.resolve({ note: server })
  await outbox.submit({ kind: `update`, entityId: `n`, version: 1, payload })
  online.socket = false
  await outbox.submit({ kind: `update`, entityId: `n`, version: 1, payload: latest })
  online.socket = true
  await outbox.flush()
  return { sent, entries: outbox.entries() }
}

for (
  const tagIds of [
    first.tagIds,
    [],
    Array.from({ length: NOTE_TAG_MAX }, (_, i) => String(i)),
  ]
) {
  it(`a lost note reply with ${tagIds.length} tags retries the latest edit without conflict`, async () => {
    const payload = { ...first, tagIds }
    const { sent, entries } = await reconnect(payload, { ...saved, tagIds: tagIds.toSorted() })
    expect(sent).toEqual([
      { ...payload, id: `n`, version: 1 },
      { ...latest, id: `n`, version: 1 },
      { ...latest, id: `n`, version: 2 },
    ])
    expect(entries).toEqual([])
  })
}

for (
  const [reason, payload, server] of [
    [`a different group`, first, { ...saved, groupId: `other` }],
    [`a different title`, first, { ...saved, title: `Other` }],
    [`a different body`, first, { ...saved, body: `Other` }],
    [`a replaced tag`, first, { ...saved, tagIds: [`a`, `c`] }],
    [`an extra tag`, first, { ...saved, tagIds: [`a`, `b`, `c`] }],
    [`duplicate tags masking a missing tag`, { ...first, tagIds: [`a`, `a`] }, saved],
    [`a legacy edit without tags`, { groupId, title: first.title, body: first.body }, {
      ...saved,
      tagIds: [],
    }],
    [`another version`, first, { ...saved, version: 3 }],
  ] satisfies [string, NotePayload, NoteItem][]
) {
  it(`a lost note reply keeps the conflict for ${reason}`, async () => {
    const { sent, entries } = await reconnect(payload, server)
    expect(sent).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      status: `conflict`,
      payload: latest,
      conflict: { reason: `version`, server },
    })
  })
}
