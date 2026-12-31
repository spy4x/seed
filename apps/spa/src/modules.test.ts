import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { ConnectionLostError, type GapReport } from "@spy4x/realtime"
import {
  advanceGroupCursor,
  callCommand,
  callQuery,
  configureModules,
  connectionDisplay,
  moduleSwitches,
  offlineTransportFor,
  startModules,
  type StartOptions,
  stopChanges,
} from "./modules.ts"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { userChangeGroupId } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { signal } from "@preact/signals"
import { createGroupsStore, onlineGroups } from "./state/groups.ts"
import { createPull } from "./state/pull.ts"
import { sessionState, type SessionUser } from "./state/session.ts"

const realFetch = globalThis.fetch
const globals = globalThis as { document?: unknown; location?: unknown; WebSocket?: unknown }
const realWebSocket = globals.WebSocket
const signedOut = sessionState.value
const user = (id: number) => ({ id }) as SessionUser

/** The page as the sync runner reads it: visible, and able to hide and show itself. */
function visiblePage() {
  const listeners = new Set<() => void>()
  const page = {
    visibilityState: "visible",
    addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
    /** Hides or shows the tab, as the browser does, and tells whoever listens. */
    show(visible: boolean) {
      page.visibilityState = visible ? "visible" : "hidden"
      for (const listener of [...listeners]) listener()
    },
  }
  globals.document = page
  return page
}

/** A browser socket that opens and drops only when the test says so. */
class FakeWebSocket {
  static opened: FakeWebSocket[] = []
  readyState = 0
  #listeners = new Map<string, Set<(event: unknown) => void>>()
  constructor(readonly url: string, readonly protocols?: string | string[]) {
    FakeWebSocket.opened.push(this)
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.set(type, (this.#listeners.get(type) ?? new Set()).add(listener))
  }
  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.get(type)?.delete(listener)
  }
  /** The frames the page sent, parsed. */
  sent: Record<string, unknown>[] = []
  send(data: string) {
    this.sent.push(JSON.parse(data))
  }
  close() {
    this.readyState = 3
  }
  #emit(type: string, event: unknown) {
    for (const listener of [...this.#listeners.get(type) ?? []]) listener(event)
  }
  /** The server accepted the socket. */
  accept() {
    this.readyState = 1
    this.#emit("open", {})
  }
  /** The server sent `frame`. */
  receive(frame: unknown) {
    this.#emit("message", { data: JSON.stringify(frame) })
  }
  /** The network dropped the socket. */
  drop() {
    this.readyState = 3
    this.#emit("close", { code: 1006, reason: "", wasClean: false })
  }
}

/** A page that can open sockets, all of them {@link FakeWebSocket}s. */
function pageWithSockets() {
  FakeWebSocket.opened = []
  globals.location = { protocol: "https:", host: "app.example.com" }
  globals.WebSocket = FakeWebSocket
  return visiblePage()
}

/** Waits for `done`, one macrotask at a time; fails rather than wait for ever. */
async function until(done: () => boolean): Promise<void> {
  for (let turns = 0; !done(); turns++) {
    if (turns > 200) throw new Error("the condition never held")
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

/** Waits for the sync handshake on `socket`, then answers it as a server that adopted it. */
async function acknowledge(socket: FakeWebSocket) {
  await until(() => socket.sent.some((frame) => frame.kind === `client.sync`))
  const frame = socket.sent.find((sent) => sent.kind === `client.sync`)
  socket.receive({ kind: `server.ack`, ackId: frame?.id })
}

/** Lets `ms` pass, timers included. */
function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// The modules read who is remembered and whose copies are owed a deletion: nobody, in every test.
let restoreLocalStorage = () => {}
beforeEach(() => {
  restoreLocalStorage = installLocalStorage().restore
})

afterEach(() => {
  restoreLocalStorage()
  stopChanges()
  configureModules({})
  sessionState.value = signedOut
  globalThis.fetch = realFetch
  delete globals.document
  delete globals.location
  globals.WebSocket = realWebSocket
})

describe("the module switches", () => {
  it("run both modules unless the configuration says false", () => {
    configureModules({})
    const byDefault = { ...moduleSwitches() }
    configureModules({ realtime: false, offline: false })
    const off = { ...moduleSwitches() }
    configureModules({ realtime: true, offline: true })

    expect(byDefault).toEqual({ realtime: true, offline: true })
    expect(off).toEqual({ realtime: false, offline: false })
    expect(moduleSwitches()).toEqual({ realtime: true, offline: true })
  })

  it("show the browser's network, not the socket, for a page with no socket", () => {
    const state = { wsStatus: "closed", wsResume: "none" } as const
    const withSocket = connectionDisplay(state)
    configureModules({ realtime: false })

    expect([withSocket, connectionDisplay(state)]).toEqual(["closed", "open"])
  })

  it("follow the browser's offline and online events on a started page with no socket, until it stops", () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const state = { wsStatus: "open", wsResume: "none" } as const
    startModules(7, { pull: () => {}, check: () => Promise.resolve() })

    dispatchEvent(new Event("offline"))
    const offline = connectionDisplay(state)
    dispatchEvent(new Event("online"))
    const online = connectionDisplay(state)
    stopChanges()
    dispatchEvent(new Event("offline"))

    expect([offline, online, connectionDisplay(state)]).toEqual(["closed", "open", "open"])
  })
})

describe("a page with no socket", () => {
  it("runs the pull at the start and the cheap check after its own write, and never opens a socket", async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const urls: string[] = []
    globalThis.fetch = ((url: string) => {
      urls.push(url)
      return Promise.resolve(Response.json({ result: { created: true } }))
    }) as unknown as typeof fetch
    const checks: boolean[] = []

    startModules(7, {
      pull: () => Promise.reject(new Error("the hints' pull belongs to the socket")),
      check: (full) => Promise.resolve(void checks.push(full)),
    })
    await until(() => checks.length === 1)
    const result = await callCommand("note.create", { title: "A" })
    await until(() => checks.length === 2)

    expect(checks).toEqual([true, false])
    expect(result).toEqual({ created: true })
    expect(urls).toEqual(["/api/call/note.create"])
  })

  it("checks again on a timer, and the timer's check is the cheap one", async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const checks: boolean[] = []

    startModules(7, {
      pull: () => {},
      check: (full) => Promise.resolve(void checks.push(full)),
    }, { pollIntervalMs: 2 })
    await until(() => checks.length >= 3)

    expect(checks.slice(0, 3)).toEqual([true, false, false])
  })

  it("reads nothing while the tab is hidden, and pulls when it is shown again", async () => {
    const page = visiblePage()
    configureModules({ realtime: false, offline: false })
    const checks: boolean[] = []
    startModules(7, {
      pull: () => {},
      check: (full) => Promise.resolve(void checks.push(full)),
    }, { pollIntervalMs: 2 })
    await until(() => checks.length >= 2)

    const whenHidden = checks.length
    page.show(false)
    await pause(30)
    const afterHidden = checks.length
    page.show(true)
    await until(() => checks.length > afterHidden)

    expect(afterHidden).toBe(whenHidden)
    expect(checks[afterHidden]).toBe(true)
  })

  it("sends every try of a command as the user who started it, whoever signs in meanwhile", async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const sentAs: (string | null)[] = []
    globalThis.fetch = ((_url: string, init: RequestInit) => {
      sentAs.push(new Headers(init.headers).get("x-realtime-user"))
      // The first try's outcome is unknown; the second is answered.
      return sentAs.length === 1
        ? Promise.reject(new TypeError("network down"))
        : Promise.resolve(Response.json({ result: { created: true } }))
    }) as unknown as typeof fetch
    const reads = { pull: () => {}, check: () => Promise.resolve() }
    startModules(7, reads)

    await callCommand("note.create", { title: "A" }, {
      // Between the tries user 7 leaves and user 8 signs in on the same page.
      sleep: () => {
        stopChanges()
        startModules(8, reads)
        return Promise.resolve()
      },
    })

    expect(sentAs).toEqual(["7", "7"])
  })

  it("fails a call as a dropped connection once nobody is signed in", async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    stopChanges()

    await expect(callQuery("group.list", undefined, { attempts: 1 })).rejects.toBeInstanceOf(
      ConnectionLostError,
    )
  })
})

describe("the queue of writes", () => {
  const port = { command: () => Promise.resolve(), query: () => Promise.resolve() }

  it("may be sent only while its user is the one signed in on a started page", () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const transport = offlineTransportFor(7, port)
    const answers: boolean[] = []
    const reads = { pull: () => {}, check: () => Promise.resolve() }

    sessionState.value = { ...signedOut, user: user(7) }
    answers.push(transport.canSend()) // signed in, but the modules are not started
    startModules(7, reads)
    answers.push(transport.canSend())
    sessionState.value = { ...signedOut, user: user(7), isMfaRequired: true }
    answers.push(transport.canSend()) // the second factor is owed
    sessionState.value = { ...signedOut, user: user(8) }
    answers.push(transport.canSend()) // the cookie's user changed under the page
    startModules(8, reads)
    answers.push(transport.canSend()) // the page restarted for the other user

    expect(answers).toEqual([false, true, false, false, false])
    expect(transport.calls).toBe(port)
  })
})

describe("a page whose socket module is on", () => {
  const checksOf = (checks: boolean[]) => ({
    pull: () => {},
    check: (full: boolean) => Promise.resolve(void checks.push(full)),
  })

  it("opens its socket naming the page's user as a subprotocol", () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })

    startModules(7, checksOf([]))

    expect(FakeWebSocket.opened.map((socket) => [socket.url, socket.protocols])).toEqual([
      ["wss://app.example.com/api/ws", ["user.7"]],
    ])
  })

  it("sends the start-up pull's call over the socket once it opens, not over HTTP beside it", async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    const overHttp: string[] = []
    globalThis.fetch = ((input: string | URL | Request) => {
      overHttp.push(String(input instanceof Request ? input.url : input))
      return Promise.resolve(Response.json({ result: { groups: ["over HTTP"] } }))
    }) as typeof fetch
    let answer: Promise<unknown> | undefined
    // The start-up pull makes the page's first call, in the same turn as the start.
    const reads = {
      pull: () => {},
      check: async () => void await (answer ??= callQuery("group.list", {})),
    }

    startModules(7, reads)
    const socket = FakeWebSocket.opened[0]
    await pause(5)
    socket.accept()
    await acknowledge(socket)
    await until(() =>
      socket.sent.some((frame) => frame.name === "group.list") || overHttp.length > 0
    )
    const frame = socket.sent.find((sent) => sent.name === "group.list")
    socket.receive({ kind: "server.result", requestId: frame?.id, payload: { groups: [] } })

    expect(await answer).toEqual({ groups: [] })
    expect(overHttp).toEqual([])
  })

  it("checks on the timer while the socket is not open, stops once it opens, and starts again when it drops", async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    globalThis.fetch = (() => Promise.resolve(Response.json({ id: 7 }))) as typeof fetch
    const checks: boolean[] = []

    // The start-up pull waits for the blocked socket only until its deadline.
    startModules(7, checksOf(checks), { pollIntervalMs: 2, firstSyncDeadlineMs: 1 })
    // The socket is blocked: it stays connecting, and the page keeps itself up to date.
    await until(() => checks.length >= 3)
    const whileBlocked = checks.slice(0, 3)

    const whenOpen = checks.length
    FakeWebSocket.opened[0].accept()
    await pause(30)
    const afterOpen = checks.length

    FakeWebSocket.opened[0].drop()
    await until(() => checks.length >= afterOpen + 2)

    expect(whileBlocked).toEqual([true, false, false])
    expect(afterOpen).toBe(whenOpen)
  })
})

describe("the start-up reads of a page whose socket module is on", () => {
  /**
   * Every read that fetches the groups list, in order: the runner's full pull (`full`), its cheap
   * check (`check`), and the socket's pulls (`pull <group>`, `since-received` when it is a hint's
   * gap). Each of them reads the groups list (`state/pull.ts`), except the user's own group.
   */
  const readsInto = (log: string[]) => ({
    pull: (gap?: GapReport) =>
      void log.push(gap ? `pull ${gap.groupId} ${gap.since}-${gap.received}` : `pull all`),
    check: (full: boolean) => Promise.resolve(void log.push(full ? `full` : `check`)),
  })

  /** Starts user 7 holding cursors for two groups, as a browser that visited before does. */
  function startWarm(log: string[], options: StartOptions = {}) {
    startModules(7, readsInto(log), options)
    advanceGroupCursor(`g1`, 5)
    advanceGroupCursor(`g2`, 3)
    return FakeWebSocket.opened[0]
  }

  beforeEach(() => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    sessionState.value = { ...signedOut, user: user(7) }
    globalThis.fetch = (() => Promise.resolve(Response.json({ id: 7 }))) as typeof fetch
  })

  it("reads the groups list once on a warm start, after the server acknowledges the socket", async () => {
    const log: string[] = []
    const socket = startWarm(log)
    await pause(5)
    socket.accept()
    await pause(5)
    const beforeAck = [...log]

    await acknowledge(socket)
    await pause(30)

    expect(beforeAck).toEqual([])
    expect(log).toEqual([`full`])
  })

  it("still pulls the person's own group on a warm start, which the full pull does not read", async () => {
    const log: string[] = []
    const socket = startWarm(log)
    advanceGroupCursor(userChangeGroupId(7), 4)
    socket.accept()

    await acknowledge(socket)
    await until(() => log.length >= 2)
    await pause(30)

    expect(log).toEqual([`full`, `pull ${userChangeGroupId(7)} 4-4`])
  })

  it("still makes its full pull on a first visit, with no cursors", async () => {
    const log: string[] = []
    startModules(7, readsInto(log))
    const socket = FakeWebSocket.opened[0]
    socket.accept()

    await acknowledge(socket)
    await pause(30)

    expect(log).toEqual([`full`])
  })

  it("reads the groups list once when the handshake fails while the socket stays open", async () => {
    const log: string[] = []
    const socket = startWarm(log, { firstSyncDeadlineMs: 60_000 })
    // The socket cannot send the handshake: the transport reports the sync as degraded at once.
    socket.send = (data: string) => {
      if (JSON.parse(data).kind === `client.sync`) throw new Error(`the send failed`)
      FakeWebSocket.prototype.send.call(socket, data)
    }
    socket.accept()

    await until(() => log.length > 0)
    await pause(30)

    expect(log).toEqual([`full`])
  })

  it("reads at the deadline when no outcome comes, and the later outcome's pulls run", async () => {
    const log: string[] = []
    const socket = startWarm(log, { firstSyncDeadlineMs: 20 })
    socket.accept()
    await until(() => log.length > 0)
    const atDeadline = [...log]

    await acknowledge(socket)
    await until(() => log.length >= 3)

    expect(atDeadline).toEqual([`full`])
    expect(log).toEqual([`full`, `pull g1 5-5`, `pull g2 3-3`])
  })

  it("reads without waiting for the deadline when the first socket closes before its outcome", async () => {
    const log: string[] = []
    const socket = startWarm(log, { firstSyncDeadlineMs: 60_000 })
    socket.accept()
    await pause(5)

    socket.drop()
    await until(() => log.includes(`full`))

    expect(log[0]).toBe(`full`)
  })

  it("reads without waiting for the deadline when the first socket closes before it opens", async () => {
    const log: string[] = []
    const socket = startWarm(log, { firstSyncDeadlineMs: 60_000 })
    await pause(5)

    socket.drop()
    await until(() => log.includes(`full`))

    expect(log[0]).toBe(`full`)
  })

  it("pulls the held cursors it skipped when the start-up read fails, while the socket stays open", async () => {
    const log: string[] = []
    let failFirst = true
    const reads = {
      ...readsInto(log),
      check: (full: boolean) => {
        log.push(full ? `full` : `check`)
        if (!failFirst) return Promise.resolve()
        failFirst = false
        return Promise.reject(new TypeError(`fetch failed`))
      },
    }
    startModules(7, reads)
    advanceGroupCursor(`g1`, 5)
    advanceGroupCursor(`g2`, 3)
    const socket = FakeWebSocket.opened[0]
    socket.accept()

    await acknowledge(socket)
    await until(() => log.length >= 3)
    await pause(30)

    expect(log).toEqual([`full`, `pull g1 5-5`, `pull g2 3-3`])
    expect(sessionState.value.wsStatus).toBe(`open`)
  })

  it("does not pull the skipped held cursors again when the socket reconnected before the start-up read failed", async () => {
    ;(globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__ = {
      baseMs: 1,
      maxMs: 1,
    }
    try {
      const log: string[] = []
      let failStartUp = (_error: Error) => {}
      let first = true
      const reads = {
        ...readsInto(log),
        check: (full: boolean) => {
          log.push(full ? `full` : `check`)
          if (!first) return Promise.resolve()
          first = false
          return new Promise<void>((_resolve, reject) => failStartUp = reject)
        },
      }
      startModules(7, reads)
      advanceGroupCursor(`g1`, 5)
      advanceGroupCursor(`g2`, 3)
      const socket = FakeWebSocket.opened[0]
      socket.accept()
      await acknowledge(socket)
      await until(() => log.includes(`full`))
      await pause(30)

      socket.drop()
      await until(() => FakeWebSocket.opened.length === 2)
      FakeWebSocket.opened[1].accept()
      await until(() => log.filter((read) => read.startsWith(`pull`)).length >= 2)
      failStartUp(new TypeError(`fetch failed`))
      await pause(30)

      expect(log.filter((read) => read.startsWith(`pull`))).toEqual([`pull g1 5-5`, `pull g2 3-3`])
    } finally {
      delete (globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__
    }
  })

  it("still skips the held cursors' pulls when an error is reported while the socket stays open", async () => {
    const log: string[] = []
    let finishHintPull = () => {}
    const reads = {
      ...readsInto(log),
      pull: (gap?: GapReport) => {
        readsInto(log).pull(gap)
        // The hint's pull holds the transport's queue, so its held pulls run after the error.
        if (gap && gap.since !== gap.received) {
          return new Promise<void>((resolve) => finishHintPull = resolve)
        }
      },
    }
    startModules(7, reads)
    advanceGroupCursor(`g1`, 5)
    advanceGroupCursor(`g2`, 3)
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    socket.receive({ kind: `change.hint`, groupId: `g1`, sequence: 9 })
    await until(() => log.includes(`pull g1 5-9`))

    await acknowledge(socket)
    await until(() => log.includes(`full`))
    socket.receive({ kind: `no.such.frame` })
    finishHintPull()
    await pause(30)

    expect(sessionState.value.wsStatus).toBe(`open`)
    expect(log).toEqual([`pull g1 5-9`, `full`])
  })

  it("pulls for a hint's gap after a warm start", async () => {
    const log: string[] = []
    const socket = startWarm(log)
    socket.accept()
    await acknowledge(socket)
    await until(() => log.length > 0)

    socket.receive({ kind: `change.hint`, groupId: `g1`, sequence: 9 })
    await until(() => log.length > 1)
    await pause(30)

    expect(log).toEqual([`full`, `pull g1 5-9`])
  })

  /** Drive serialized hints through the socket, using an account hint as a completion marker. */
  function groupHints() {
    const requests: string[] = []
    let marker = 0
    let fail = false
    let sequence = 7
    const groups = createGroupsStore({
      ...onlineGroups,
      fetchPage() {
        requests.push("groups")
        return Promise.resolve({
          groups: ["a", "b"].map((id) => ({
            id,
            name: id,
            role: GroupRole.OWNER,
            authorizationRevision: "1",
            changeSequence: String(sequence),
            updatedAt: "2026-01-01T00:00:00.000Z",
          })),
          nextCursor: null,
        })
      },
      fetchDeleted: () => Promise.resolve({ groups: [] }),
    })
    const refresh = () => Promise.resolve()
    const reads = {
      userId: 7,
      groups,
      advance: advanceGroupCursor,
      flushOutbox: refresh,
      selection: { refresh, groupId: signal<string | null>(null) },
      notifications: { refresh },
      profile: { refresh: () => Promise.resolve(void marker++) },
      members: { groupId: signal(null), refresh },
      notes: {
        groupId: signal("b"),
        refresh() {
          requests.push("notes")
          return fail ? Promise.reject(new Error("read failed")) : refresh()
        },
      },
    }
    const pull = createPull(reads)
    startModules(7, { pull, check: refresh })
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    return {
      ready: acknowledge(socket),
      groups,
      requests,
      pull,
      async send(ids: string[], hint = 7, reject = false) {
        requests.length = 0
        fail = reject
        if (ids.some((id) => id === "a" || id === "b")) sequence = Math.max(sequence, hint)
        const next = marker + 1
        for (const groupId of ids) socket.receive({ kind: "change.hint", groupId, sequence: hint })
        socket.receive({ kind: "change.hint", groupId: userChangeGroupId(7), sequence: next })
        await until(() => marker === next)
        return [...requests]
      },
    }
  }

  it("pulls B on reconnect after joining it between full reads", async () => {
    ;(globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__ = {
      baseMs: 1,
      maxMs: 1,
    }
    try {
      const hints = groupHints()
      await hints.ready
      await hints.groups.refreshFromUser()
      FakeWebSocket.opened[0].drop()
      await until(() => FakeWebSocket.opened.length === 2)
      FakeWebSocket.opened[1].accept()
      await until(() => hints.requests.includes("notes"))
      expect(hints.requests).toEqual(["groups", "groups", "groups", "notes"])
    } finally {
      delete (globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__
    }
  })

  it("reads open B after A and B change together (#2647)", async () => {
    const hints = groupHints()
    await hints.ready
    expect(await hints.send(["a", "b"])).toEqual(["groups", "groups", "notes"])
  })

  it("recovers open notes through the socket without swallowing the next group hint", async () => {
    const hints = groupHints()
    await hints.ready
    expect(await hints.send(["groups:recovery"], 100)).toEqual(["groups", "notes"])
    expect(await hints.send(["b"], 7)).toEqual([])
    expect(await hints.send(["b"], 8)).toEqual(["groups", "notes"])
    expect(await hints.send(["groups:recovery"], 101)).toEqual(["groups", "notes"])
    expect(await hints.send(["groups:recovery:other"], 102)).toEqual(["groups"])
  })

  it("retries B's hint after its notes failed", async () => {
    const hints = groupHints()
    await hints.ready
    expect(await hints.send(["b"], 7, true)).toEqual(["groups", "notes"])
    expect(await hints.send(["b"])).toEqual(["groups", "notes"])
  })

  it("skips hints through the successful read and reads a newer one", async () => {
    const hints = groupHints()
    await hints.ready
    expect(await hints.send(["b"], 5)).toEqual(["groups", "notes"])
    expect(await hints.send(["b"])).toEqual([])
    expect(await hints.send(["b"], 8)).toEqual(["groups", "notes"])
  })

  it("skips B's repeat after a full pull", async () => {
    const hints = groupHints()
    await hints.ready
    await hints.pull()
    expect(await hints.send(["b"])).toEqual([])
  })

  it("a burst of hints costs one pull while it runs, and one more for a hint after it", async () => {
    const log: string[] = []
    let release = () => {}
    const reads = {
      // The hinted group's read finishes at sequence 10 when released.
      pull: (gap?: GapReport) => {
        if (!gap) return
        log.push(`pull ${gap.groupId} ${gap.since}-${gap.received}`)
        return new Promise<void>((resolve) => {
          release = () => {
            advanceGroupCursor(gap.groupId, 10)
            resolve()
          }
        })
      },
      check: (full: boolean) => Promise.resolve(void log.push(full ? `full` : `check`)),
    }
    startModules(7, reads, {})
    advanceGroupCursor(`g1`, 5)
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    await acknowledge(socket)
    await until(() => log.length > 0)

    for (const sequence of [6, 7, 8, 9, 10]) {
      socket.receive({ kind: `change.hint`, groupId: `g1`, sequence })
    }
    await until(() => log.length > 1)
    await pause(30)
    const whileHeld = [...log]

    release()
    await pause(30)
    const afterRelease = [...log]

    socket.receive({ kind: `change.hint`, groupId: `g1`, sequence: 11 })
    await until(() => log.length > 2)
    await pause(30)

    expect(whileHeld).toEqual([`full`, `pull g1 5-6`])
    expect(afterRelease).toEqual([`full`, `pull g1 5-6`])
    expect(log).toEqual([`full`, `pull g1 5-6`, `pull g1 10-11`])
  })

  it("pulls every held cursor after a reconnect that follows a warm start", async () => {
    ;(globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__ = {
      baseMs: 1,
      maxMs: 1,
    }
    try {
      const log: string[] = []
      const socket = startWarm(log)
      socket.accept()
      await acknowledge(socket)
      await until(() => log.length > 0)
      await pause(30)

      socket.drop()
      await until(() => FakeWebSocket.opened.length === 2)
      FakeWebSocket.opened[1].accept()
      await until(() => log.filter((read) => read.startsWith(`pull`)).length >= 2)

      expect(log.filter((read) => read.startsWith(`pull`))).toEqual([`pull g1 5-5`, `pull g2 3-3`])
    } finally {
      delete (globalThis as { __REALTIME_BACKOFF__?: unknown }).__REALTIME_BACKOFF__
    }
  })
})

describe("the start-up reads of a page with no socket", () => {
  it("start in the same turn as the page, waiting for nothing", () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const checks: boolean[] = []

    startModules(7, { pull: () => {}, check: (full) => Promise.resolve(void checks.push(full)) })

    expect(checks).toEqual([true])
  })
})
