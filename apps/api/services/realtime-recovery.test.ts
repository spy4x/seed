import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type postgres from "postgres"
import { listenForPictureStates } from "@server/auth/picture-state.ts"
import { connect, type Harness, harness } from "../_testing/realtime-harness.ts"
import { listenForGroupNews } from "./group-news.ts"
import { listenForInboxNews } from "./inbox-news.ts"

/** Simulates Postgres dropping notifications during an outage and resubscribing without replay. */
async function listen(h: Harness, expectedChannel = "user_notification") {
  let online = true
  let change!: (payload: string) => void
  let subscribed!: () => void
  const sql = {
    listen(channel: string, message: typeof change, onListen: () => void) {
      expect(channel).toBe(expectedChannel)
      change = message
      subscribed = () => onListen?.()
      subscribed()
      // Like a reconnected client, retain both callbacks even after unlisten.
      return Promise.resolve({ unlisten: () => Promise.resolve() })
    },
  } as postgres.Sql
  const stop = expectedChannel === "user_picture"
    ? await listenForPictureStates(
      sql,
      (id) => h.realtime.notifyUserChange(id),
      () => h.realtime.refreshInboxes(),
    )
    : await listenForInboxNews(sql, h.realtime)
  return {
    stop,
    notify(userId: number) {
      if (online) change(JSON.stringify({ userId }))
    },
    disconnect() {
      online = false
    },
    reconnect() {
      online = true
      subscribed()
    },
  }
}

for (const channel of ["user_picture", "user_notification"]) {
  it(`recovers a missed ${channel} change with staggered hints to each user's own tabs`, async () => {
    const h = harness()
    const first = connect(h, 1)
    const second = connect(h, 1, 11)
    const other = connect(h, 2)
    const db = await listen(h, channel)
    await h.clock.advance(3_000)
    expect(first.frames()).toEqual([])
    expect(other.frames()).toEqual([])

    db.notify(1)
    const hint = { kind: "change.hint", groupId: "user:1", aggregate: "user", sequence: 3_000 }
    expect(first.frames()).toEqual([hint])
    expect(second.frames()).toEqual([hint])
    expect(other.frames()).toEqual([])
    db.disconnect()
    db.notify(2)
    expect(other.frames()).toEqual([])
    db.reconnect()
    const newcomer = connect(h, 3)
    await h.clock.advance(3_000)
    expect(other.frames()).toEqual([{ ...hint, groupId: "user:2", sequence: 3_200 }])
    expect(first.frames()).toEqual([hint, { ...hint, sequence: 3_100 }])
    expect(second.frames()).toEqual(first.frames())
    expect(newcomer.frames()).toEqual([])
    await db.stop()
    db.reconnect()
    db.notify(3)
    await h.clock.advance(3_000)
    expect(newcomer.frames()).toEqual([])
    h.realtime.shutdown()
  })
}

describe("inbox listener", () => {
  it("refreshes 31 connected users within three seconds", async () => {
    const h = harness()
    const tabs = Array.from({ length: 31 }, (_, i) => connect(h, i + 1))
    const db = await listen(h)
    db.reconnect()
    await h.clock.advance(3_000)
    for (const tab of tabs) expect(tab.frames()).toHaveLength(1)
    await db.stop()
    h.realtime.shutdown()
  })

  it("coalesces pending users and refreshes already served users after another gap", async () => {
    const h = harness()
    const first = connect(h, 1)
    const other = connect(h, 2)
    const db = await listen(h)
    const timers = h.clock.pendingTimers
    db.reconnect()
    await h.clock.advance(100)
    expect(first.frames()).toHaveLength(1)
    expect(other.frames()).toHaveLength(0)
    db.reconnect()
    db.reconnect()
    expect(h.clock.pendingTimers).toBe(timers + 1)
    await h.clock.advance(3_000)
    expect(first.frames()).toHaveLength(2)
    expect(other.frames()).toHaveLength(1)
    expect(h.clock.pendingTimers).toBe(timers)
    await db.stop()
    h.realtime.shutdown()
  })

  it("skips empty and closed sockets and cancels pending hints on shutdown", async () => {
    const h = harness()
    const db = await listen(h)
    const timers = h.clock.pendingTimers
    db.reconnect()
    expect(h.clock.pendingTimers).toBe(timers)
    const closed = connect(h, 1)
    const live = connect(h, 2)
    db.reconnect()
    closed.close()
    await h.clock.advance(3_000)
    expect(closed.frames()).toEqual([])
    expect(live.frames()).toHaveLength(1)
    db.reconnect()
    h.realtime.shutdown()
    expect(h.clock.pendingTimers).toBe(0)
    await h.clock.advance(3_000)
    expect(live.frames()).toHaveLength(1)
    await db.stop()
  })
})

/** Like {@link listen}, for the two group channels, which drop and resubscribe independently. */
async function listenGroups(h: Harness) {
  const channels = new Map<
    string,
    { online: boolean; message(payload: string): void; subscribed(): void }
  >()
  const sql = {
    listen(channel: string, message: (payload: string) => void, onListen?: () => void) {
      const state = { online: true, message, subscribed: () => onListen?.() }
      channels.set(channel, state)
      state.subscribed()
      return Promise.resolve({ unlisten: () => Promise.resolve() })
    },
  } as postgres.Sql
  const stop = await listenForGroupNews(sql, h.realtime, () => {})
  return {
    stop,
    notify(channel: string, payload: unknown) {
      const state = channels.get(channel)!
      if (state.online) state.message(JSON.stringify(payload))
    },
    disconnect(channel: string) {
      channels.get(channel)!.online = false
    },
    reconnect(channel: string) {
      const state = channels.get(channel)!
      state.online = true
      state.subscribed()
    },
  }
}

describe("group listeners", () => {
  const recovery = { kind: "change.hint", groupId: "groups:recovery", aggregate: "group" }
  const groupId = "0b1f3c58-7f55-4a5d-8f6e-6a3a5a9d1a01"

  for (const channel of ["group_change", "group_access_lost"]) {
    it(`sends every open tab one recovery hint after ${channel} loses a change`, async () => {
      // Whoever lost the group is no longer a member when the listener returns, and must hear.
      const members = [1]
      const h = harness({}, members)
      const first = connect(h, 1)
      const second = connect(h, 1, 11)
      const other = connect(h, 2)
      const db = await listenGroups(h)
      await h.clock.advance(3_000)
      expect(first.frames()).toEqual([])

      db.disconnect(channel)
      members.length = 0
      db.notify(channel, { groupId, sequence: 4, userIds: [1] })
      await h.clock.advance(3_000)
      expect(first.frames()).toEqual([])
      db.reconnect(channel)
      await h.clock.advance(3_000)

      expect(first.frames()).toEqual([{ ...recovery, sequence: 6_100 }])
      expect(second.frames()).toEqual(first.frames())
      expect(other.frames()).toEqual([{ ...recovery, sequence: 6_200 }])
      await db.stop()
      db.reconnect(channel)
      await h.clock.advance(3_000)
      expect(first.frames()).toHaveLength(1)
      h.realtime.shutdown()
    })
  }

  it("serves 31 users within three seconds on one timer however often the gaps repeat", async () => {
    const h = harness()
    const tabs = Array.from({ length: 31 }, (_, i) => connect(h, i + 1))
    const db = await listenGroups(h)
    const timers = h.clock.pendingTimers
    db.reconnect("group_change")
    db.reconnect("group_access_lost")
    await h.clock.advance(100)
    const served = tabs.map((tab) => tab.frames().length)
    expect(served.filter(Boolean)).toHaveLength(2)
    db.reconnect("group_change")
    db.reconnect("group_access_lost")
    expect(h.clock.pendingTimers).toBe(timers + 1)

    await h.clock.advance(2_900)

    // Those already served are queued again; those still waiting are not queued twice.
    expect(tabs.map((tab) => tab.frames().length)).toEqual(served.map((count) => count + 1))
    expect(h.clock.pendingTimers).toBe(timers)
    await db.stop()
    h.realtime.shutdown()
  })

  it("keeps the inbox queue and the group queue apart", async () => {
    const h = harness()
    const tab = connect(h, 1)
    const inbox = await listen(h)
    const db = await listenGroups(h)
    const groupIds = () => tab.frames().map((frame) => (frame as { groupId: string }).groupId)

    inbox.reconnect()
    await h.clock.advance(3_000)
    expect(groupIds()).toEqual(["user:1"])
    db.reconnect("group_change")
    await h.clock.advance(3_000)
    expect(groupIds()).toEqual(["user:1", "groups:recovery"])

    await inbox.stop()
    await db.stop()
    h.realtime.shutdown()
  })

  it("skips empty and closed sockets and cancels both queues on shutdown", async () => {
    const h = harness()
    const inbox = await listen(h)
    const db = await listenGroups(h)
    const timers = h.clock.pendingTimers
    db.reconnect("group_change")
    expect(h.clock.pendingTimers).toBe(timers)
    const closed = connect(h, 1)
    const live = connect(h, 2)
    const waiting = connect(h, 3)
    db.reconnect("group_change")
    closed.close()
    await h.clock.advance(200)
    expect(closed.frames()).toEqual([])
    expect(live.frames()).toHaveLength(1)
    inbox.reconnect()

    h.realtime.shutdown()

    expect(h.clock.pendingTimers).toBe(0)
    await h.clock.advance(3_000)
    expect(waiting.frames()).toEqual([])
    await inbox.stop()
    await db.stop()
  })
})
