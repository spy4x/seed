import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { NOTIFICATION_MESSAGES, type NotificationRow } from "@ui/shell/notifications-screen.tsx"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { messageText } from "@ui/shell/message.ts"

const english = (message: Parameters<typeof messageText>[1]) => messageText(ENGLISH, message)
import { memoryReads } from "./memory-reads.ts"
import {
  createNotificationsStore,
  type NotificationDependencies,
  type NotificationPageResult,
  notificationsHttp,
} from "./notifications.ts"

function row(id: number, read = false): NotificationRow {
  return {
    id: String(id),
    kind: "group.removed",
    payload: { groupName: "Family" },
    link: "/groups",
    readAt: read ? "2026-10-01T10:00:00.000Z" : null,
    createdAt: "2026-10-01T09:00:00.000Z",
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function dependencies(overrides: Partial<NotificationDependencies> = {}): NotificationDependencies {
  return {
    list: () => Promise.resolve({ notifications: [], nextCursor: null, unreadCount: 0 }),
    unreadCount: () => Promise.resolve(0),
    markRead: () => Promise.resolve(0),
    markAllRead: () => Promise.resolve(0),
    ...overrides,
  }
}

describe("notifications store", () => {
  it("shows the first page, then adds the next one under it, once each", async () => {
    const asked: (string | null)[] = []
    const store = createNotificationsStore(dependencies({
      list: ({ cursor }) => {
        asked.push(cursor)
        return Promise.resolve(
          cursor === null
            ? { notifications: [row(3), row(2)], nextCursor: "c1", unreadCount: 3 }
            : { notifications: [row(2), row(1)], nextCursor: null, unreadCount: 3 },
        )
      },
    }))
    await store.open()
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2"])
    expect(store.unreadCount.value).toBe(3)

    await store.loadMore()
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2", "1"])
    expect(asked).toEqual([null, "c1"])

    await store.loadMore()
    expect(asked.length).toBe(2)
  })

  it("reads only the count while the page is closed, and the first page while it is open", async () => {
    const calls: string[] = []
    const store = createNotificationsStore(dependencies({
      unreadCount: () => {
        calls.push("count")
        return Promise.resolve(4)
      },
      list: () => {
        calls.push("list")
        return Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 5 })
      },
    }))
    await store.refresh()
    expect(calls).toEqual(["count"])
    expect(store.unreadCount.value).toBe(4)
    expect(store.notifications.value).toEqual([])

    await store.open()
    await store.refresh()
    expect(calls).toEqual(["count", "list", "list"])
    expect(store.unreadCount.value).toBe(5)

    store.close()
    await store.refresh()
    expect(calls[calls.length - 1]).toBe("count")
  })

  it("a check with the page closed brings the bell's number up to date", async () => {
    const store = createNotificationsStore(dependencies({ unreadCount: () => Promise.resolve(2) }))

    await store.check()

    expect(store.unreadCount.value).toBe(2)
  })

  /** An open inbox over a server list of `ids`, unread unless in `read`, answered two to a page. */
  async function openInbox(ids: number[]) {
    const server = { ids, read: new Set<number>(), answer: Promise.resolve() as Promise<void> }
    const unread = () => server.ids.filter((id) => !server.read.has(id)).length
    const store = createNotificationsStore(dependencies({
      list: async ({ cursor }) => {
        const rest = server.ids.slice(cursor === null ? 0 : server.ids.indexOf(Number(cursor)) + 1)
        const page = {
          notifications: rest.slice(0, 2).map((id) => row(id, server.read.has(id))),
          nextCursor: rest.length > 2 ? String(rest[1]) : null,
          unreadCount: unread(),
        }
        await server.answer
        return page
      },
      markRead: (id) => {
        server.read.add(Number(id))
        return Promise.resolve(unread())
      },
      markAllRead: () => {
        server.read = new Set(server.ids)
        return Promise.resolve(unread())
      },
    }))
    await store.open()
    return { store, server, shown: () => store.notifications.value.map((n) => n.id) }
  }

  it("a hint after Load more updates known rows and keeps older rows and their cursor", async () => {
    const { store, server, shown } = await openInbox([5, 4, 3, 2, 1])
    await store.loadMore()
    server.ids.unshift(6)
    server.read.add(5)
    server.read.add(1)

    await store.refresh()

    expect(store.notifications.value).toEqual([row(6), row(5, true), row(4), row(3), row(2)])
    expect(store.unreadCount.value).toBe(4)
    expect(store.nextCursor.value).toBe("2")
    await store.loadMore()
    expect(shown()).toEqual(["6", "5", "4", "3", "2", "1"])
  })

  it("a hint after Mark all as read keeps every loaded row read", async () => {
    const { store, shown } = await openInbox([3, 2, 1])
    await store.loadMore()
    await store.markAllRead()

    await store.refresh()

    expect(shown()).toEqual(["3", "2", "1"])
    expect(store.notifications.value.every((n) => n.readAt !== null)).toBe(true)
    expect(store.unreadCount.value).toBe(0)
    expect(store.nextCursor.value).toBeNull()
  })

  it("a hint with no overlap starts over and later hints replace the first page", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    await store.loadMore()
    server.ids.unshift(6, 5, 4)
    await store.refresh()
    expect(shown()).toEqual(["6", "5"])
    expect(store.nextCursor.value).toBe("5")

    server.ids.unshift(7)
    await store.refresh()
    expect(shown()).toEqual(["7", "6"])
    expect(store.nextCursor.value).toBe("6")
  })

  it("an empty check clears loaded pages even when the unread count stays zero", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    await store.loadMore()
    await store.markAllRead()
    server.ids = []
    await store.check()
    expect(shown()).toEqual([])
    expect(store.nextCursor.value).toBeNull()
  })

  it("reopening the inbox starts at the first page again", async () => {
    const { store, shown } = await openInbox([3, 2, 1])
    await store.loadMore()
    store.close()
    await store.open()
    expect(shown()).toEqual(["3", "2"])
    expect(store.nextCursor.value).toBe("2")
  })

  it("a check of the open page keeps the loaded pages while nothing changed", async () => {
    const { store, shown } = await openInbox([3, 2, 1])
    await store.loadMore()

    await store.check()

    expect(shown()).toEqual(["3", "2", "1"])
  })

  it("a check of the open page shows a new notification", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    server.ids = [4, 3, 2, 1]

    await store.check()

    expect(shown()).toEqual(["4", "3"])
    expect(store.unreadCount.value).toBe(4)
  })

  it("a check adds a new notification above the older ones just loaded", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    server.ids = [4, 3, 2, 1]
    await store.loadMore()

    await store.check()

    expect(shown()).toEqual(["4", "3", "2", "1"])
    expect(store.nextCursor.value).toBeNull()
  })

  it("a check shows a new notification listed below the first one", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    server.ids = [3, 4, 2, 1]
    await store.markRead("3")

    await store.check()

    expect(shown()).toEqual(["3", "4"])
  })

  it("a check brings the bell up to date with a read of a row not shown", async () => {
    const { store, server } = await openInbox([3, 2, 1])
    server.read.add(1)

    await store.check()

    expect(store.unreadCount.value).toBe(2)
  })

  it("a check shows a read made on another device before older ones were loaded", async () => {
    const { store, server } = await openInbox([3, 2, 1])
    server.read.add(2)
    await store.loadMore()

    await store.check()

    const updated = store.notifications.value.find((n) => n.id === "2")
    expect(updated).toBeDefined()
    expect(updated?.readAt).not.toBeNull()
  })

  it("drops a deleted tail row from a one-page open inbox even when unread count is unchanged", async () => {
    const { store, server, shown } = await openInbox([2, 1])
    await store.markAllRead()
    server.ids = [2]

    await store.check()

    expect(shown()).toEqual(["2"])
    expect(store.unreadCount.value).toBe(0)
  })

  it("clears a one-page open inbox when all rows are deleted and unread count stays zero", async () => {
    const { store, server, shown } = await openInbox([2, 1])
    await store.markAllRead()
    server.ids = []

    await store.check()

    expect(shown()).toEqual([])
    expect(store.unreadCount.value).toBe(0)
  })

  it("drops deleted tail rows when a paginated inbox shrinks to one page and does not refetch again", async () => {
    let listCalls = 0
    const server = { ids: [3, 2, 1], read: new Set<number>([3, 2, 1]) }
    const store = createNotificationsStore(dependencies({
      list: ({ cursor }) => {
        listCalls++
        const rest = server.ids.slice(cursor === null ? 0 : server.ids.indexOf(Number(cursor)) + 1)
        return Promise.resolve({
          notifications: rest.slice(0, 2).map((id) => row(id, server.read.has(id))),
          nextCursor: rest.length > 2 ? String(rest[1]) : null,
          unreadCount: server.ids.filter((id) => !server.read.has(id)).length,
        })
      },
    }))
    await store.open()
    await store.loadMore()
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2", "1"])

    server.ids = [3, 2]
    listCalls = 0
    await store.check()
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2"])
    expect(store.nextCursor.value).toBeNull()
    expect(listCalls).toBe(2)

    listCalls = 0
    await store.check()
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2"])
    expect(listCalls).toBe(1)
  })

  it("updates the bell without refetching when the inbox closes during a check", async () => {
    let listCalls = 0
    const answer = deferred<NotificationPageResult>()
    const store = createNotificationsStore(dependencies({
      list: () =>
        ++listCalls === 1
          ? Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 })
          : answer.promise,
    }))
    await store.open()

    const checking = store.check()
    store.close()
    answer.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 })
    await checking

    expect(store.unreadCount.value).toBe(2)
    expect(store.notifications.value.map((n) => n.id)).toEqual(["1"])
    expect(listCalls).toBe(2)
  })

  it("drops a check answer when signed out during the check", async () => {
    const { store, server } = await openInbox([2, 1])
    const answer = deferred<void>()
    server.answer = answer.promise

    const checking = store.check()
    store.reset()
    server.answer = Promise.resolve()
    answer.resolve()
    await checking

    expect(store.unreadCount.value).toBe(0)
    expect(store.notifications.value).toEqual([])
  })

  it("drops a stale check answer when the inbox closes and refreshes during the check", async () => {
    const answer = deferred<NotificationPageResult>()
    let listCalls = 0
    const store = createNotificationsStore(dependencies({
      list: () =>
        ++listCalls === 1
          ? Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 })
          : answer.promise,
      unreadCount: () => Promise.resolve(5),
    }))
    await store.open()

    const checking = store.check()
    store.close()
    await store.refresh()
    answer.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 })
    await checking

    expect(store.unreadCount.value).toBe(5)
    expect(listCalls).toBe(2)
  })

  it("keeps the last bell count and no error when a check fails offline after close", async () => {
    const { store, server } = await openInbox([2, 1])
    const answer = deferred<void>()
    server.answer = answer.promise

    const checking = store.check()
    store.close()
    answer.reject(new TypeError("Failed to fetch"))
    await checking

    expect(store.unreadCount.value).toBe(2)
    expect(store.error.value).toBeNull()
  })

  it("drops a check's answer when a notification was marked read meanwhile", async () => {
    const { store, server, shown } = await openInbox([3, 2, 1])
    await store.loadMore()
    const answer = deferred<void>()
    server.answer = answer.promise

    const checking = store.check()
    await store.markRead("3")
    server.answer = Promise.resolve()
    answer.resolve()
    await checking

    expect(shown()).toEqual(["3", "2", "1"])
    expect(store.unreadCount.value).toBe(2)
  })

  it("a check that cannot reach the server leaves the open page as it is", async () => {
    const { store, server, shown } = await openInbox([1])
    server.answer = Promise.reject(new TypeError("Failed to fetch"))

    await store.check()

    expect(shown()).toEqual(["1"])
    expect(store.error.value).toBeNull()
  })

  it("shows a notification as read at once and takes the server's count for the bell", async () => {
    const answer = deferred<number>()
    const store = createNotificationsStore(dependencies({
      list: () =>
        Promise.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 }),
      markRead: () => answer.promise,
    }))
    await store.open()

    const marking = store.markRead("2")
    expect(store.notifications.value.find((n) => n.id === "2")?.readAt).not.toBeNull()
    expect(store.notifications.value.find((n) => n.id === "1")?.readAt).toBeNull()
    answer.resolve(1)
    await marking
    expect(store.unreadCount.value).toBe(1)
  })

  it("keeps a notification shown as read when a page asked for earlier answers after it", async () => {
    const stale = deferred<NotificationPageResult>()
    let reads = 0
    const store = createNotificationsStore(dependencies({
      list: () =>
        ++reads === 1
          ? Promise.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 })
          : stale.promise,
      markRead: () => Promise.resolve(1),
    }))
    await store.open()

    const refreshing = store.refresh()
    await store.markRead("2")
    stale.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 })
    await refreshing

    expect(store.notifications.value.find((n) => n.id === "2")?.readAt).not.toBeNull()
    expect(store.unreadCount.value).toBe(1)
    expect(store.loading.value).toBe(false)
  })

  it("still shows the list when every notification is marked read while it first loads", async () => {
    const first = deferred<NotificationPageResult>()
    let reads = 0
    const store = createNotificationsStore(dependencies({
      list: () =>
        ++reads === 1
          ? first.promise
          : Promise.resolve({ notifications: [row(2), row(1)], nextCursor: "c", unreadCount: 0 }),
      markAllRead: () => Promise.resolve(0),
    }))
    const opening = store.open()

    await store.markAllRead()
    first.resolve({ notifications: [row(2), row(1)], nextCursor: "c", unreadCount: 2 })
    await opening

    expect(store.notifications.value.map((n) => n.id)).toEqual(["2", "1"])
    expect(store.nextCursor.value).toBe("c")
  })

  it("puts a notification back to unread and says why when the server refuses to mark it", async () => {
    const store = createNotificationsStore(dependencies({
      list: () => Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 }),
      markRead: () =>
        Promise.reject(new ReadRefused("Notification not found", 404, "NOTIFICATION_NOT_FOUND")),
    }))
    await store.open()

    await store.markRead("1")

    expect(store.notifications.value[0].readAt).toBeNull()
    expect(store.unreadCount.value).toBe(1)
    expect(store.error.value).toEqual({ key: `Reason.NOTIFICATION_NOT_FOUND` })
  })

  it("marks every notification read and zeroes the bell", async () => {
    const store = createNotificationsStore(dependencies({
      list: () =>
        Promise.resolve({ notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 }),
    }))
    await store.open()

    await store.markAllRead()

    expect(store.notifications.value.every((n) => n.readAt !== null)).toBe(true)
    expect(store.unreadCount.value).toBe(0)
  })

  it("sends the newest shown id as upToId and keeps remaining unread count", async () => {
    const sent: (string | undefined)[] = []
    let listCalls = 0
    const store = createNotificationsStore(dependencies({
      list: () => {
        listCalls++
        return Promise.resolve(
          listCalls === 1
            ? { notifications: [row(2), row(1)], nextCursor: null, unreadCount: 2 }
            : {
              notifications: [row(3), row(2, true), row(1, true)],
              nextCursor: null,
              unreadCount: 1,
            },
        )
      },
      markAllRead: (upToId) => {
        sent.push(upToId)
        return Promise.resolve(1)
      },
    }))
    await store.open()

    await store.markAllRead()

    expect(sent).toEqual(["2"])
    expect(store.unreadCount.value).toBe(1)
    expect(store.notifications.value.map((n) => n.id)).toEqual(["3", "2", "1"])
  })

  it("sends undefined upToId when no notifications are loaded", async () => {
    const sent: (string | undefined)[] = []
    const store = createNotificationsStore(dependencies({
      markAllRead: (upToId) => {
        sent.push(upToId)
        return Promise.resolve(0)
      },
    }))

    await store.markAllRead()

    expect(sent).toEqual([undefined])
  })

  for (const method of [`markRead`, `markAllRead`] as const) {
    for (const outcome of [`success`, `failure`]) {
      const mark = () =>
        outcome === `success` ? Promise.resolve(7) : Promise.reject(new Error(`refused`))

      it(`ignores a late ${method} ${outcome} after sign-out`, async () => {
        const store = createNotificationsStore(dependencies({
          list: () =>
            Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 }),
          [method]: mark,
        }))
        await store.open()

        const marking = store[method](`1`)
        store.reset()
        await marking

        expect(store.notifications.value).toEqual([])
        expect(store.unreadCount.value).toBe(0)
        expect(store.error.value).toBeNull()
      })

      it(`keeps the next inbox intact after a late ${method} ${outcome}`, async () => {
        const first = deferred<NotificationPageResult>()
        const done = deferred<void>()
        let reads = 0
        const store = createNotificationsStore(dependencies({
          list: () =>
            ++reads === 1
              ? first.promise
              : Promise.resolve({ notifications: [row(2)], nextCursor: null, unreadCount: 1 }),
          [method]: () => done.promise.then(mark),
        }))
        const opening = store.open()
        const marking = store[method](`1`)
        store.reset()
        await store.open()
        done.resolve()
        await marking
        first.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 7 })
        await opening

        expect(reads).toBe(2)
        expect(store.notifications.value).toEqual([row(2)])
        expect(store.unreadCount.value).toBe(1)
        expect(store.error.value).toBeNull()
      })
    }
  }

  it(`applies both counts when marks overlap in one session`, async () => {
    const answer = deferred<number>()
    const store = createNotificationsStore(dependencies({
      markRead: () => Promise.resolve(2),
      markAllRead: () => answer.promise,
    }))
    const one = store.markRead(`1`)
    const all = store.markAllRead()
    await one
    expect(store.unreadCount.value).toBe(2)
    answer.resolve(1)
    await all
    expect(store.unreadCount.value).toBe(1)
  })

  it("drops a page that answers after the person signed out", async () => {
    const late = deferred<NotificationPageResult>()
    const store = createNotificationsStore(dependencies({ list: () => late.promise }))
    const opening = store.open()

    store.reset()
    late.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 })
    await opening

    expect(store.notifications.value).toEqual([])
    expect(store.unreadCount.value).toBe(0)
  })

  it("says the server cannot be reached, not the browser's words, offline with nothing saved", async () => {
    const store = createNotificationsStore(
      dependencies({ list: () => Promise.reject(new TypeError("Failed to fetch")) }),
      memoryReads(),
    )
    await store.open()

    expect(english(store.error.value)).toBe("Can't reach the server. Try again.")
    expect(store.loading.value).toBe(false)
  })

  it("keeps the list and says the server cannot be reached when the next page fails offline", async () => {
    const entries = new Map<string, { value: unknown; savedAt: number }>()
    const first = { notifications: [row(2)], nextCursor: "c", unreadCount: 1 }
    const store = createNotificationsStore(
      dependencies({
        list: ({ cursor }) =>
          cursor === null
            ? Promise.resolve(first)
            : Promise.reject(new TypeError("Failed to fetch")),
      }),
      memoryReads(() => 0, entries),
    )
    await store.open()

    await store.loadMore()

    expect(store.notifications.value.map((n) => n.id)).toEqual(["2"])
    expect(english(store.error.value)).toBe("Can't reach the server. Try again.")
    expect(entries.get(`notifications:`)?.value).toEqual(first)
  })

  it("says why the next page was refused and keeps the first page's copy", async () => {
    const entries = new Map<string, { value: unknown; savedAt: number }>()
    const first = { notifications: [row(2)], nextCursor: "c", unreadCount: 1 }
    const store = createNotificationsStore(
      dependencies({
        list: ({ cursor }) =>
          cursor === null
            ? Promise.resolve(first)
            : Promise.reject(new ReadRefused("Session expired", 401, "UNAUTHORIZED")),
      }),
      memoryReads(() => 0, entries),
    )
    await store.open()

    await store.loadMore()

    expect(store.notifications.value.map((n) => n.id)).toEqual(["2"])
    expect(english(store.error.value)).toBe("Session expired")
    expect(entries.get(`notifications:`)?.value).toEqual(first)
  })

  it("saves the first page on the device and reads a later page without saving it", async () => {
    const entries = new Map<string, { value: unknown; savedAt: number }>()
    const store = createNotificationsStore(
      dependencies({
        list: ({ cursor }) =>
          Promise.resolve(
            cursor === null
              ? { notifications: [row(2)], nextCursor: "c1", unreadCount: 2 }
              : { notifications: [row(1)], nextCursor: null, unreadCount: 2 },
          ),
      }),
      memoryReads(() => 0, entries),
    )
    await store.open()
    expect([...entries.keys()]).toEqual([`notifications:`])

    await store.loadMore()

    expect(store.notifications.value.map((n) => n.id)).toEqual(["2", "1"])
    expect([...entries.keys()]).toEqual([`notifications:`])
  })

  it("puts the notifications back and says the server cannot be reached when marking fails offline", async () => {
    const store = createNotificationsStore(dependencies({
      list: () => Promise.resolve({ notifications: [row(1)], nextCursor: null, unreadCount: 1 }),
      markAllRead: () => Promise.reject(new TypeError("Failed to fetch")),
    }))
    await store.open()

    await store.markAllRead()

    expect(store.notifications.value[0].readAt).toBeNull()
    expect(english(store.error.value)).toBe("Can't reach the server. Try again.")
  })

  it("keeps its own message key when the read fails for another reason", async () => {
    const store = createNotificationsStore(
      dependencies({ list: () => Promise.reject(new Error("bug")) }),
    )
    await store.open()

    expect(store.error.value).toBe(NOTIFICATION_MESSAGES.load)
  })
})

describe("notificationsHttp.markAllRead", () => {
  it("sends JSON upToId with application/json when provided and no body when omitted", async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const originalFetch = globalThis.fetch
    globalThis.fetch = (input, init) => {
      calls.push({ url: String(input), init })
      return Promise.resolve(
        new Response(JSON.stringify({ unreadCount: 0 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      )
    }
    try {
      await notificationsHttp.markAllRead("42")
      await notificationsHttp.markAllRead()
    } finally {
      globalThis.fetch = originalFetch
    }

    expect(calls).toHaveLength(2)
    expect(calls[0].url).toBe("/api/notifications/read-all")
    expect(calls[0].init?.method).toBe("POST")
    expect(new Headers(calls[0].init?.headers).get("content-type")).toBe("application/json")
    expect(calls[0].init?.body).toBe(JSON.stringify({ upToId: "42" }))

    expect(calls[1].url).toBe("/api/notifications/read-all")
    expect(calls[1].init?.method).toBe("POST")
    expect(calls[1].init?.body).toBeUndefined()
  })
})
