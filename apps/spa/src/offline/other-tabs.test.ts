import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeChannel } from "@spy4x/realtime/testing"
import { browserChannels, type OfflineTransport, startOffline, stopOffline } from "./index.ts"
import { createMemoryStorage } from "./memory-storage.ts"
import type { NoteEntry } from "./notes-cache.ts"

/** A channel that throws on a post after `close`, as a browser's `BroadcastChannel` does. */
class ClosingChannel extends FakeChannel {
  override postMessage(message: unknown): void {
    if (this.closed) throw new DOMException(`the channel is closed`, `InvalidStateError`)
    super.postMessage(message)
  }
}

/** A transport that may never send, so every write stays in the queue. */
const offline: OfflineTransport = {
  calls: { command: () => Promise.resolve(), query: () => Promise.resolve() } as never,
  canSend: () => false,
}

const QUEUED: NoteEntry = {
  key: `key-from-the-other-tab`,
  entityId: `n-1`,
  kind: `update`,
  payload: { groupId: `g-1`, title: `Written in the other tab`, body: `` },
  baseVersion: 1,
  attempted: false,
  status: `pending`,
  queuedAt: `2026-12-02T08:00:00.000Z`,
}

/** Lets the queue's reads and the channel's deliveries run. */
async function settle(): Promise<void> {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setTimeout(resolve, 0))
}

/**
 * A device whose queues each have a second tab on the other end of their channel: `tab(name)` is
 * that tab's end for the `notes` or `tags` queue.
 */
function twoTabs() {
  const storage = createMemoryStorage()
  const ends = new Map<string, [ClosingChannel, ClosingChannel]>()
  for (const name of [`notes`, `tags`, `notes-copy`]) {
    const here = new ClosingChannel()
    const there = new ClosingChannel()
    here.peer = there
    there.peer = here
    ends.set(name, [here, there])
  }
  const opened: string[] = []
  return {
    storage: {
      ...storage,
      openChannel(userId: number, collection: string) {
        opened.push(`${userId}:${collection}`)
        return ends.get(collection)![0]
      },
    },
    device: storage.of(7),
    opened,
    here: (name: string) => ends.get(name)![0],
    tab: (name: string) => ends.get(name)![1],
  }
}

const globals = globalThis as { document?: unknown }

// The sync runner watches the page's visibility, which Deno has no document for.
beforeEach(() => {
  globals.document = {
    visibilityState: `visible`,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
})

afterEach(async () => {
  await stopOffline()
  delete globals.document
})

describe(`the queue shared by the tabs of one browser`, () => {
  it(`shows a write another tab queued, without a write of its own`, async () => {
    const { storage, device, opened, tab } = twoTabs()
    const layer = startOffline(7, offline, storage)
    await layer.loaded
    expect(opened.toSorted()).toEqual([`7:notes`, `7:notes-copy`, `7:tags`])
    expect(layer.entries.value).toEqual([])

    // The other tab writes to the store both tabs share, then tells this one.
    await device.queue.putEntry(QUEUED)
    tab(`notes`).postMessage(`changed`)
    await settle()

    expect(layer.entries.value.map((entry) => entry.key)).toEqual([`key-from-the-other-tab`])
  })

  it(`tells the other tab about its own write`, async () => {
    const { storage, tab } = twoTabs()
    const heard: string[] = []
    tab(`notes`).addEventListener(`message`, () => heard.push(`notes`))
    const layer = startOffline(7, offline, storage)
    await layer.loaded

    await layer.notes.outbox.submit({
      kind: `update`,
      entityId: `n-1`,
      payload: { groupId: `g-1`, title: `Edited here`, body: `` },
      version: 1,
    })
    await settle()

    expect(heard).toEqual([`notes`])
  })

  it(`tells the other tab when a write to the device copy has settled`, async () => {
    const { storage, tab } = twoTabs()
    const heard: string[] = []
    tab(`notes-copy`).addEventListener(`message`, () => heard.push(`notes-copy`))
    const layer = startOffline(7, offline, storage)
    await layer.loaded

    await layer.copy.notes.clear()
    await settle()

    expect(heard).toEqual([`notes-copy`])
  })

  it(`closes its channels when it stops, and then neither hears the other tab nor fails a write still in flight`, async () => {
    const { storage, device, here, tab } = twoTabs()
    const layer = startOffline(7, offline, storage)
    await layer.loaded

    await stopOffline()
    expect([here(`notes`).closed, here(`tags`).closed, here(`notes-copy`).closed]).toEqual([
      true,
      true,
      true,
    ])
    // A copy write settling after the stop posts on the closed copy channel without failing.
    await expect(layer.copy.notes.clear()).resolves.toBeUndefined()

    // A write that was in flight at the sign-out lands in the store and posts to a closed channel.
    const written = layer.notes.outbox.submit({
      kind: `update`,
      entityId: `n-2`,
      payload: { groupId: `g-1`, title: `Saved while signing out`, body: `` },
      version: 1,
    })
    await expect(written).resolves.toBeDefined()

    // The other tab's later message does not make the stopped layer read the queue again.
    await device.queue.putEntry(QUEUED)
    tab(`notes`).postMessage(`changed`)
    await settle()
    expect(layer.entries.value.map((entry) => entry.key)).not.toContain(`key-from-the-other-tab`)
  })

  it(`starts on a storage with no channels, and its own writes still show`, async () => {
    const storage = createMemoryStorage()
    const layer = startOffline(7, offline, storage)
    await layer.loaded

    await layer.notes.outbox.submit({
      kind: `update`,
      entityId: `n-1`,
      payload: { groupId: `g-1`, title: `Edited here`, body: `` },
      version: 1,
    })

    expect(layer.channels).toEqual([])
    expect(layer.entries.value.map((entry) => entry.entityId)).toEqual([`n-1`])
  })
})

describe(`the browser's channels`, () => {
  it(`are one per user and queue`, () => {
    const names: string[] = []
    class Recorded {
      constructor(name: string) {
        names.push(name)
      }
    }
    const browser = { BroadcastChannel: Recorded as unknown as typeof BroadcastChannel }
    browserChannels(browser)!(7, `notes`)

    expect(names).toEqual([`offline-outbox:7:notes`])
  })

  it(`are none where the browser has no BroadcastChannel`, () => {
    expect(browserChannels({})).toBeUndefined()
  })
})
