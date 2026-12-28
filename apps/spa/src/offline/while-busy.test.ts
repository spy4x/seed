import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { RealtimeRequestError } from "@spy4x/realtime"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { type NoteItem, type NotesDependencies, onlineNotes } from "../state/notes.ts"
import { startOffline, stopOffline } from "./index.ts"
import { createChangesServer } from "./memory-changes.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import { offlineNotes } from "./notes-collection.ts"

const groupId = `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002`
const note: NoteItem = {
  id: `n-1`,
  groupId,
  title: `Plan`,
  body: ``,
  tagIds: [],
  version: 1,
  changeSequence: `1`,
  createdByUserId: 7,
  updatedByUserId: 7,
  createdAt: `2026-10-02T00:00:00.000Z`,
  updatedAt: `2026-10-02T00:00:00.000Z`,
}

/** The running layer of user 7, whose changes pulls fail with `failures` first and then answer. */
function layerAfter(failures: Error[], held: NoteItem[] = []) {
  const server = createChangesServer({ notes: [note] })
  const asked = { times: 0 }
  const storage = createMemoryStorage()
  const layer = startOffline(7, {
    calls: {
      command: () => Promise.reject(new Error(`the test writes nothing`)),
      query: (_name, payload) => {
        asked.times++
        const failure = failures.shift()
        return failure
          ? Promise.reject(failure)
          : Promise.resolve(server.answer(groupId, (payload as { after: number }).after))
      },
    },
    canSend: () => false,
  }, storage)
  return {
    layer,
    asked,
    seed: () => storage.of(7).copy.replace(groupId, { notes: held, tags: [] }, 1),
  }
}

const busy = () => new RealtimeRequestError(`rate_limited`, `Too many large reads are open`)

describe(`a read the server is too busy for`, () => {
  let time: FakeTime
  const globals = globalThis as { document?: unknown }

  beforeEach(() => {
    time = new FakeTime()
    globals.document = {
      visibilityState: `visible`,
      addEventListener: () => {},
      removeEventListener: () => {},
    }
  })
  afterEach(async () => {
    await stopOffline()
    delete globals.document
    time.restore()
  })

  it(`waits and brings the group's notes to the device without an error`, async () => {
    const { layer, asked } = layerAfter([busy(), busy()])

    const pull = layer.copy.pull(groupId)
    await time.tickAsync(1_000)
    await time.tickAsync(2_000)
    await pull

    expect(asked.times).toBe(3)
    expect((await layer.copy.notes.read(groupId)).map((held) => held.id)).toEqual([`n-1`])
  })

  it(`shows the notes on the device when the server stays busy`, async () => {
    const { layer, seed } = layerAfter([busy(), busy(), busy(), busy()], [note])
    await seed()

    const page = offlineNotes(onlineNotes, () => layer).fetchPage(groupId, null)
    for (const waitMs of [1_000, 2_000, 4_000]) await time.tickAsync(waitMs)

    expect((await page).notes.map((shown) => shown.id)).toEqual([`n-1`])
  })

  it(`waits and lists the notes of a page that keeps no copy`, async () => {
    let asked = 0
    const online: NotesDependencies = {
      ...onlineNotes,
      fetchPage: () =>
        ++asked === 1
          ? Promise.reject(new ReadRefused(`Too many large reads are open`, 429))
          : Promise.resolve({ notes: [note], nextCursor: null }),
    }

    const page = offlineNotes(online, () => null).fetchPage(groupId, null)
    await time.tickAsync(1_000)

    expect((await page).notes.map((shown) => shown.id)).toEqual([`n-1`])
  })

  it(`does not wait when the connection is lost`, async () => {
    const { layer, asked } = layerAfter([new TypeError(`Failed to fetch`)])

    await expect(layer.copy.pull(groupId)).rejects.toThrow(`Failed to fetch`)
    expect(asked.times).toBe(1)
  })
})
