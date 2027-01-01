import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import type { SelectedGroup } from "@domain/groups"
import { createSelectionStore, type SelectionCache } from "./selection.ts"

const USER = 7

/** A store over fakes. `server` is what the server holds; `reachable` switches the network. */
function harness(options: { server?: SelectedGroup; cache?: SelectionCache } = {}) {
  const server = { value: options.server ?? { groupId: "home", version: 1 } }
  const state = { reachable: true, refuse: false, viewing: false }
  const sent: string[] = []
  const cache = new Map<number, SelectionCache | null>()
  if (options.cache) cache.set(USER, options.cache)
  const store = createSelectionStore({
    fetch() {
      if (!state.reachable) return Promise.reject(new TypeError("Failed to fetch"))
      return Promise.resolve(server.value)
    },
    send(groupId) {
      sent.push(groupId)
      if (!state.reachable) return Promise.reject(new ConnectionLostError("the socket is not open"))
      if (state.refuse) {
        return Promise.reject(new RealtimeRequestError("not_found", "Group not found"))
      }
      server.value = { groupId, version: server.value.version + 1 }
      return Promise.resolve(server.value)
    },
    readCache: (userId) => cache.get(userId) ?? null,
    writeCache: (userId, value) => void cache.set(userId, value),
    viewing: () => state.viewing,
  })
  store.start(USER)
  return { store, server, state, sent, cache }
}

describe("selection store", () => {
  it(`keeps a choice made in a support view on the page, unsent and uncached`, async () => {
    const { cache, sent, state, store } = harness()
    // What the app does when a view opens: the store is reset and not started.
    store.reset({ keepCache: true })
    state.viewing = true
    await store.refresh()
    expect(store.groupId.value).toBe(`home`)

    await store.select(`team`)
    await store.refresh()

    expect(store.groupId.value).toBe(`team`)
    expect(store.known.value).toBe(true)
    expect(sent).toEqual([])
    expect(cache.get(USER)).toBeUndefined()

    store.reset({ keepCache: true })
    await store.refresh()
    expect(store.groupId.value).toBe(`home`)
  })

  it(`keeps a choice made in a support view while a read is out`, async () => {
    const { state, store } = harness()
    store.reset({ keepCache: true })
    state.viewing = true
    const read = store.refresh()
    await store.select(`team`)
    await read
    expect(store.groupId.value).toBe(`team`)
  })

  it(`detaches a pending choice and ignores the previous session's delayed read`, async () => {
    const { cache, store } = harness({ cache: { groupId: `team`, pending: true } })
    store.reset({ keepCache: true })
    expect(cache.get(USER)).toEqual({ groupId: `team`, pending: true })
    const late = store.refresh()
    await Promise.resolve()
    store.reset()
    await late
    expect(store.known.value).toBe(false)
    expect(store.groupId.value).toBeNull()
    expect(cache.get(USER)).toEqual({ groupId: `team`, pending: true })
  })

  it("shows what the device cached until the server answers, then the server's group", async () => {
    const { store, cache } = harness({ cache: { groupId: "team", pending: false } })
    expect(store.groupId.value).toBe("team")

    await store.refresh()

    expect(store.groupId.value).toBe("home")
    expect(cache.get(USER)).toEqual({ groupId: "home", pending: false })
  })

  it("tells a selection not read yet from none, until the first read answers, even offline", async () => {
    const online = harness({ server: { groupId: null, version: 0 } })
    expect(online.store.known.value).toBe(false)
    await online.store.refresh()
    expect(online.store.known.value).toBe(true)
    expect(online.store.groupId.value).toBeNull()

    const offline = harness()
    offline.state.reachable = false
    await offline.store.refresh()
    expect(offline.store.known.value).toBe(true)

    expect(harness({ cache: { groupId: "team", pending: false } }).store.known.value).toBe(true)
    offline.store.reset()
    expect(offline.store.known.value).toBe(false)
  })

  it("takes a choice as the answer before any read, also with the server unreachable", async () => {
    const { state, store } = harness()
    state.reachable = false
    const choice = store.select("team")
    expect(store.known.value).toBe(true)
    await choice
    expect(store.known.value).toBe(true)
  })

  it("keeps a choice made before the store started, and caches it", async () => {
    const { store, cache } = harness({ cache: { groupId: "old", pending: false } })
    store.reset()
    const early = store.select("team")
    store.start(USER)
    await early

    expect(store.groupId.value).toBe("team")
    expect(cache.get(USER)).toEqual({ groupId: "team", pending: false })
  })

  it("shows a choice at once and stores it on the server", async () => {
    const { store, sent, server, cache } = harness()
    await store.refresh()

    const switching = store.select("team")
    expect(store.groupId.value).toBe("team")
    await switching

    expect(sent).toEqual(["team"])
    expect(server.value.groupId).toBe("team")
    expect(store.pending.value).toBe(false)
    expect(cache.get(USER)).toEqual({ groupId: "team", pending: false })
  })

  it("sends one selection when a refresh overlaps the pick (#2068)", async () => {
    const { store, sent, cache } = harness()
    await Promise.all([store.select("club"), store.refresh(), store.select("club")])
    expect(sent).toEqual(["club"])
    expect(cache.get(USER)).toEqual({ groupId: "club", pending: false })
  })

  it("sends nothing when the group is already selected", async () => {
    const { store, sent } = harness()
    await store.refresh()

    await store.select("home")

    expect(sent).toEqual([])
  })

  it("keeps a choice made offline, and a read with no network does not undo it", async () => {
    const { store, state, cache } = harness()
    await store.refresh()
    state.reachable = false

    await store.select("team")
    await store.refresh()

    expect(store.groupId.value).toBe("team")
    expect(store.pending.value).toBe(true)
    expect(cache.get(USER)).toEqual({ groupId: "team", pending: true })
  })

  it("sends the offline choice first when the network is back, so the server's old group does not win", async () => {
    const { store, state, server, sent } = harness()
    await store.refresh()
    state.reachable = false
    await store.select("team")
    state.reachable = true

    await store.refresh()

    expect(sent).toEqual(["team", "team"])
    expect(server.value.groupId).toBe("team")
    expect(store.groupId.value).toBe("team")
    expect(store.pending.value).toBe(false)
  })

  it("falls back to the group the server picks when it refuses the choice", async () => {
    const { store, state, server } = harness()
    await store.refresh()
    state.refuse = true
    server.value = { groupId: "home", version: 5 }

    await store.select("gone")

    expect(store.groupId.value).toBe("home")
    expect(store.pending.value).toBe(false)
  })

  it("drops an offline choice the server refuses once the network is back", async () => {
    const { store, state } = harness()
    await store.refresh()
    state.reachable = false
    await store.select("gone")
    state.reachable = true
    state.refuse = true

    await store.refresh()

    expect(store.groupId.value).toBe("home")
    expect(store.pending.value).toBe(false)
  })

  it("rejects a read the server answered with an error", async () => {
    const failing = createSelectionStore({
      fetch: () => Promise.reject(new Error("boom")),
      send: () => Promise.reject(new Error("unused")),
      readCache: () => null,
      writeCache: () => {},
      viewing: () => false,
    })

    await expect(failing.refresh()).rejects.toThrow("boom")
  })

  it("forgets the person on sign-out, on screen and on the device", async () => {
    const { store, cache } = harness()
    await store.refresh()

    store.reset()

    expect(store.groupId.value).toBeNull()
    expect(cache.get(USER)).toBeNull()
  })

  describe("an offline choice sent while the person picks another group", () => {
    /** A store with a pending "team" choice whose sends answer only when told to. */
    function flushing() {
      const sends: PromiseWithResolvers<SelectedGroup>[] = []
      const store = createSelectionStore({
        fetch: () => Promise.resolve({ groupId: "team", version: 2 }),
        send: () => {
          const send = Promise.withResolvers<SelectedGroup>()
          sends.push(send)
          return send.promise
        },
        readCache: () => ({ groupId: "team", pending: true }),
        writeCache: () => {},
        viewing: () => false,
      })
      store.start(USER)
      return { store, sends }
    }

    it("sends the offline choice once across simultaneous refreshes", async () => {
      const { store, sends } = flushing()
      const reads = Promise.all([store.refresh(), store.refresh()])
      expect(sends).toHaveLength(1)
      sends[0].resolve({ groupId: "team", version: 2 })
      await reads
      expect(store.pending.value).toBe(false)
    })

    it("ignores a late refusal after picking the same group again", async () => {
      const { store, sends } = flushing()
      const read = store.refresh()
      const other = store.select("other")
      const back = store.select("team")
      sends[0].reject(new RealtimeRequestError("not_found", "Group not found"))
      sends[1].resolve({ groupId: "other", version: 3 })
      await Promise.all([read, other])
      expect(store.pending.value).toBe(true)
      const refresh = store.refresh()
      expect(sends).toHaveLength(3)
      sends[2].resolve({ groupId: "team", version: 4 })
      await Promise.all([back, refresh])
    })

    it("keeps the new session's send active when the previous one finishes", async () => {
      const { store, sends } = flushing()
      const first = store.select("other")
      store.reset()
      store.start(USER)
      const second = store.select("other")
      sends[0].resolve({ groupId: "other", version: 3 })
      await first
      const refresh = store.refresh()
      expect(sends).toHaveLength(2)
      sends[1].resolve({ groupId: "other", version: 4 })
      await Promise.all([second, refresh])
    })

    it("keeps the newer pick when the server takes the offline choice late", async () => {
      const { store, sends } = flushing()
      const read = store.refresh()
      const pick = store.select("other")

      sends[0].resolve({ groupId: "team", version: 2 })
      await read

      expect(store.groupId.value).toBe("other")
      expect(store.pending.value).toBe(true)
      sends[1].resolve({ groupId: "other", version: 3 })
      await pick
    })

    it("keeps the newer pick pending when the server refuses the offline choice late", async () => {
      const { store, sends } = flushing()
      const read = store.refresh()
      const pick = store.select("other")

      sends[0].reject(new RealtimeRequestError("not_found", "Group not found"))
      await read

      expect(store.groupId.value).toBe("other")
      expect(store.pending.value).toBe(true)
      sends[1].resolve({ groupId: "other", version: 3 })
      await pick
    })
  })

  describe("a read in flight while the person picks a group", () => {
    /** A store whose fetch and send answer only when told to. */
    function slow() {
      let answerFetch: (value: SelectedGroup) => void = () => {}
      let answerSend: (value: SelectedGroup) => void = () => {}
      const store = createSelectionStore({
        fetch: () => new Promise<SelectedGroup>((resolve) => (answerFetch = resolve)),
        send: () => new Promise<SelectedGroup>((resolve) => (answerSend = resolve)),
        readCache: () => null,
        writeCache: () => {},
        viewing: () => false,
      })
      store.start(USER)
      return {
        store,
        answerFetch: (value: SelectedGroup) => answerFetch(value),
        answerSend: (value: SelectedGroup) => answerSend(value),
      }
    }
    const old = { groupId: "home", version: 1 }
    const picked = { groupId: "team", version: 2 }

    for (const order of ["the read answers first", "the pick answers first"]) {
      it(`ends showing the picked group when ${order}`, async () => {
        const { store, answerFetch, answerSend } = slow()
        const read = store.refresh()
        const pick = store.select("team")
        await new Promise((resolve) => setTimeout(resolve, 0))

        if (order === "the read answers first") {
          answerFetch(old)
          await read
          answerSend(picked)
        } else {
          answerSend(picked)
          await pick
          answerFetch(old)
        }
        await Promise.all([read, pick])

        expect(store.groupId.value).toBe("team")
        expect(store.pending.value).toBe(false)
      })
    }
  })
})
