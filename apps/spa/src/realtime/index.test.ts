import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { configureModules, startModules, stopChanges } from "../modules.ts"
import { onlineTags } from "../state/tags.ts"
import type { User } from "@domain/identity"
import {
  ClientTransport,
  createJsonCodec,
  PersistentCursorStore,
  RealtimeRequestError,
} from "@spy4x/realtime"
import {
  drainMicrotasks,
  FakeClock,
  FakeSocketFactory,
  MemoryKeyValueStore,
} from "@spy4x/realtime/testing"
// The codec of the app deployed before the server's error frames gained `reason` and `fields`:
// the one a page left open across that deploy still runs.
import { createJsonCodec as createJsonCodec1910 } from "@spy4x/realtime-1.91.0/protocol"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import {
  advanceGroupCursor,
  connectionDisplay,
  connectRealtime,
  disconnectRealtime,
  sessionGate,
  UPDATE_CHECK_GAP_MS,
  updateCheck,
  versionAwareCodec,
} from "./index.ts"
import { sessionState } from "../state/session.ts"

const realFetch = globalThis.fetch
const globals = globalThis as { document?: unknown; location?: unknown; WebSocket?: unknown }
const realWebSocket = globals.WebSocket
const originalServiceWorker = Object.getOwnPropertyDescriptor(navigator, "serviceWorker")
const signedOut = sessionState.value

function restoreServiceWorker() {
  if (originalServiceWorker) {
    Object.defineProperty(navigator, "serviceWorker", originalServiceWorker)
  } else {
    Reflect.deleteProperty(navigator, "serviceWorker")
  }
}

/** Installs a fake `navigator.serviceWorker` whose registration counts `update()` calls. */
function installServiceWorker(
  registration: { update: () => Promise<unknown> } | undefined,
) {
  const getRegistrationArgs: unknown[][] = []
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: {
      getRegistration: (...args: unknown[]) => {
        getRegistrationArgs.push(args)
        return Promise.resolve(registration)
      },
    },
  })
  return { getRegistrationArgs }
}

/** Lets chained promises and macrotasks of the update check settle. */
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

/** Minimal document stub for `connectRealtime` and `watchPageResume`. */
function visiblePage() {
  const listeners = new Set<() => void>()
  const page = {
    visibilityState: "visible",
    addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
  }
  globals.document = page
  return page
}

/** Minimal browser WebSocket stub that delivers server frames on demand. */
class FakeWebSocket {
  static opened: FakeWebSocket[] = []
  readyState = 0
  #listeners = new Map<string, Set<(event: unknown) => void>>()
  sent: Record<string, unknown>[] = []

  constructor(readonly url: string, readonly protocols?: string | string[]) {
    FakeWebSocket.opened.push(this)
  }

  addEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.set(type, (this.#listeners.get(type) ?? new Set()).add(listener))
  }

  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.#listeners.get(type)?.delete(listener)
  }

  send(data: string) {
    this.sent.push(JSON.parse(data))
  }

  close() {
    this.readyState = 3
  }

  /** Closes the socket as the server does, or, without a code, as a lost connection does. */
  drop(code = 1006) {
    this.close()
    this.#emit("close", { code, reason: "", wasClean: code !== 1006 })
  }

  #emit(type: string, event: unknown) {
    for (const listener of [...this.#listeners.get(type) ?? []]) listener(event)
  }

  accept() {
    this.readyState = 1
    this.#emit("open", {})
  }

  receive(frame: unknown) {
    this.receiveRaw(JSON.stringify(frame))
  }

  receiveRaw(data: string) {
    this.#emit("message", { data })
  }
}

function meAnswers(status: number, body: unknown) {
  globalThis.fetch = () =>
    Promise.resolve(
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      }),
    )
}

afterEach(() => {
  disconnectRealtime({ forget: true })
  globalThis.fetch = realFetch
  delete globals.document
  delete globals.location
  globals.WebSocket = realWebSocket
  restoreServiceWorker()
  sessionState.value = signedOut
})

describe("sessionGate", () => {
  const user = { id: 1 } as User
  const operator = { operatorId: 7, operatorName: "Ada" }
  const other = { ...operator, operatorId: 8 }

  for (
    const [change, viewAs, next] of [
      ["ends a view", operator, undefined],
      ["starts a view", undefined, operator],
      ["changes operators", operator, other],
    ] as const
  ) {
    it(`refuses and clears the same user's session when the cookie ${change}`, async () => {
      sessionState.value = { ...signedOut, user, viewAs }
      meAnswers(200, { id: 1, viewAs: next })
      expect((await sessionGate(1)()).allowed).toBe(false)
      expect(sessionState.value.user).toBeNull()
      expect(sessionState.value.viewAs).toBeUndefined()
    })
  }

  it("reconnects the same operator and refreshes their name", async () => {
    sessionState.value = { ...signedOut, user, viewAs: operator }
    const renamed = { ...operator, operatorName: null }
    meAnswers(200, { id: 1, viewAs: renamed })
    expect((await sessionGate(1)()).allowed).toBe(true)
    expect(sessionState.value.user).toBe(user)
    expect(sessionState.value.viewAs).toEqual(renamed)
  })

  for (const status of [200, 401]) {
    it(`ignores a late ${status} for a replaced view and stops the old socket`, async () => {
      sessionState.value = { ...signedOut, user, viewAs: operator }
      const denied = { error: { code: "unauthorized", message: "Signed out" } }
      meAnswers(status, status === 200 ? { id: 1, viewAs: operator } : denied)
      const pending = sessionGate(1)()
      const replacement = { ...signedOut, user, viewAs: other }
      sessionState.value = replacement
      expect((await pending).allowed).toBe(false)
      expect(sessionState.value).toBe(replacement)
    })
  }

  it("lets the socket reconnect while the cookie still belongs to the page's user", async () => {
    sessionState.value = { ...signedOut, user }
    meAnswers(200, { id: 1 })
    const pending = sessionGate(1)()
    const refreshed = { ...user }
    sessionState.value = { ...signedOut, user: refreshed }
    expect((await pending).allowed).toBe(true)
    expect(sessionState.value.user).toBe(refreshed)
  })

  it("refuses the reconnect and signs the page out when the cookie now belongs to another user", async () => {
    sessionState.value = { ...signedOut, user, viewAs: operator }
    meAnswers(200, { id: 2, viewAs: operator })
    expect((await sessionGate(1)()).allowed).toBe(false)
    expect(sessionState.value.user).toBeNull()
    expect(sessionState.value.viewAs).toBeUndefined()
  })

  for (const status of [401, 403]) {
    it(`refuses the reconnect and signs the page out when /me answers ${status}`, async () => {
      sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
      meAnswers(status, { error: { code: "unauthorized", message: "Signed out" } })
      expect((await sessionGate(1)()).allowed).toBe(false)
      expect(sessionState.value.user).toBeNull()
    })
  }

  it("refuses the reconnect when the page's user now owes the one-time code (202)", async () => {
    sessionState.value = { ...sessionState.value, user: { id: 1 } as User }
    meAnswers(202, { id: 1 })
    expect((await sessionGate(1)()).allowed).toBe(false)
    expect(sessionState.value.user).toBeNull()
  })

  for (const status of [500, 503]) {
    it(`lets the socket try again and keeps the user when /me answers ${status}`, async () => {
      sessionState.value = { ...signedOut, user, viewAs: operator }
      meAnswers(status, { error: { code: "internal", message: "Try again" } })
      expect((await sessionGate(1)()).allowed).toBe(true)
      expect(sessionState.value.user?.id).toBe(1)
      expect(sessionState.value.viewAs).toBe(operator)
    })
  }

  it("lets the socket try again when the server cannot be reached", async () => {
    sessionState.value = { ...signedOut, user, viewAs: operator }
    globalThis.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    expect((await sessionGate(1)()).allowed).toBe(true)
    expect(sessionState.value.user).toBe(user)
    expect(sessionState.value.viewAs).toBe(operator)
  })
})

describe("connectionDisplay", () => {
  it("shows the socket's own status when the page did not just return", () => {
    expect(connectionDisplay({ wsStatus: "closed", wsResume: "none" })).toBe("closed")
    expect(connectionDisplay({ wsStatus: "open", wsResume: "none" })).toBe("open")
  })

  it("shows no disconnect while the page has just returned and the socket is not open yet", () => {
    expect(connectionDisplay({ wsStatus: "closed", wsResume: "quiet" })).toBe("open")
    expect(connectionDisplay({ wsStatus: "connecting", wsResume: "quiet" })).toBe("open")
  })

  it("shows Reconnecting once the reconnect took longer than the quiet period", () => {
    expect(connectionDisplay({ wsStatus: "closed", wsResume: "slow" })).toBe("reconnecting")
  })

  it("shows open as soon as the socket is open, whatever the resume state", () => {
    expect(connectionDisplay({ wsStatus: "open", wsResume: "slow" })).toBe("open")
  })
})

/** A socket answering one command with a refusal that carries `reason`, as the server sends now. */
async function refuseOneCommand(codec: ReturnType<typeof createJsonCodec>) {
  const factory = new FakeSocketFactory()
  const clock = new FakeClock()
  const transport = new ClientTransport({
    url: "wss://app.example.test/api/ws",
    socketFactory: (url) => factory.open(url),
    clock,
    cursors: new PersistentCursorStore({ storage: new MemoryKeyValueStore(), clock }),
    pull: () => {},
    codec,
  })
  transport.connect()
  await drainMicrotasks()
  const frames = () => factory.latest.frames() as { kind: string; id: string }[]
  const sync = frames().find((frame) => frame.kind === "client.sync")!
  factory.latest.receive(JSON.stringify({ kind: "server.ack", ackId: sync.id }))
  await drainMicrotasks()
  let refusal: unknown = null
  transport.command("note.create", {}).catch((error) => refusal = error)
  await drainMicrotasks()
  const request = frames().find((frame) => frame.kind === "client.command")!
  factory.latest.receive(JSON.stringify({
    kind: "server.error",
    requestId: request.id,
    code: "forbidden",
    message: "Not allowed",
    reason: "FORBIDDEN",
  }))
  await drainMicrotasks()
  transport.stop()
  return refusal
}

describe("versionAwareCodec", () => {
  it("asks for the new version when a page from before #430 gets a refusal it cannot read", async () => {
    let checks = 0
    const refusal = await refuseOneCommand(versionAwareCodec(createJsonCodec1910(), () => checks++))
    expect(refusal).toBeNull()
    expect(checks).toBe(1)
  })

  it("shows the refusal and asks for nothing when the page speaks the server's protocol", async () => {
    let checks = 0
    const refusal = await refuseOneCommand(versionAwareCodec(createJsonCodec(), () => checks++))
    expect(refusal).toBeInstanceOf(RealtimeRequestError)
    expect((refusal as RealtimeRequestError).reason).toBe("FORBIDDEN")
    expect(checks).toBe(0)
  })
})

describe("updateCheck", () => {
  it("looks for a newer service worker once per gap, however many frames fail", () => {
    let time = 1_000
    let updates = 0
    const check = updateCheck(() => Promise.resolve(updates++), () => time)
    check()
    check()
    expect(updates).toBe(1)
    time += UPDATE_CHECK_GAP_MS
    check()
    expect(updates).toBe(2)
  })

  it("asks the browser's service worker registration to update by default", async () => {
    let updates = 0
    let receiver: unknown
    const registration = {
      update() {
        receiver = this
        updates++
        return Promise.resolve()
      },
    }
    const { getRegistrationArgs } = installServiceWorker(registration)

    const check = updateCheck()
    check()
    check()
    await settled()

    expect(getRegistrationArgs).toEqual([[]])
    expect(updates).toBe(1)
    expect(receiver).toBe(registration)
  })

  it("checks the default service worker registration again once the gap passes", async () => {
    let time = 1_000
    let updates = 0
    installServiceWorker({
      update: () => {
        updates++
        return Promise.resolve()
      },
    })

    const check = updateCheck(undefined, () => time)
    check()
    check()
    await settled()
    expect(updates).toBe(1)

    time += UPDATE_CHECK_GAP_MS
    check()
    await settled()
    expect(updates).toBe(2)
  })

  it("does nothing when the browser has no service worker or no registration", async () => {
    Reflect.deleteProperty(navigator, "serviceWorker")
    updateCheck()()
    await settled()

    const { getRegistrationArgs } = installServiceWorker(undefined)
    updateCheck()()
    await settled()

    expect(getRegistrationArgs).toEqual([[]])
  })

  it("swallows errors when looking up or updating the service worker fails", async () => {
    let lookups = 0
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistration: () => {
          lookups++
          return Promise.reject(new DOMException("denied", "SecurityError"))
        },
      },
    })
    updateCheck()()
    await settled()
    expect(lookups).toBe(1)

    let updates = 0
    installServiceWorker({
      update: () => {
        updates++
        return Promise.reject(new TypeError("Failed to fetch"))
      },
    })
    updateCheck()()
    await settled()

    expect(updates).toBe(1)
  })
})

describe(`online tag lists`, () => {
  let restore: () => void
  const requests: string[] = []
  beforeEach(() => {
    restore = installLocalStorage().restore
    FakeWebSocket.opened = []
    globals.location = { protocol: `https:`, host: `app.example.test` }
    globals.WebSocket = FakeWebSocket
    visiblePage()
    sessionState.value = { ...signedOut, user: { id: 7 } as User }
    requests.length = 0
    globalThis.fetch = (input, init) => {
      const user = new Headers(init?.headers).get(`x-realtime-user`)
      requests.push(`${init?.method ?? `GET`} ${input} as ${user}`)
      return Promise.resolve(Response.json({ tags: [{ id: `rest` }] }))
    }
  })
  afterEach(() => {
    stopChanges()
    configureModules({})
    restore()
  })

  const reads = { pull: () => {}, check: () => Promise.resolve() }

  it(`queries each group on the open socket and never retries a refusal over REST`, async () => {
    configureModules({ realtime: true, offline: false })
    startModules(7, reads)
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    await settled()
    const sync = socket.sent.find((frame) => frame.kind === `client.sync`)
    socket.receive({ kind: `server.ack`, ackId: sync?.id })
    await settled()

    const first = onlineTags.fetchList(`g1`)
    const empty = onlineTags.fetchList(`g2`)
    const denied = onlineTags.fetchList(`g3`).catch((error) => error)
    await settled()
    expect(requests).toEqual([])
    const queries = socket.sent.filter((frame) => frame.kind === `client.query`)
    expect(queries.map(({ name, payload }) => [name, payload])).toEqual([
      [`tag.list`, { groupId: `g1` }],
      [`tag.list`, { groupId: `g2` }],
      [`tag.list`, { groupId: `g3` }],
    ])
    socket.receive({
      kind: `server.error`,
      requestId: queries[2].id,
      code: `forbidden`,
      message: `Not allowed`,
      reason: `FORBIDDEN`,
    })
    socket.receive({ kind: `server.result`, requestId: queries[1].id, payload: { tags: [] } })
    const tags = [{ id: `t1`, groupId: `g1`, noteCount: 2 }]
    socket.receive({ kind: `server.result`, requestId: queries[0].id, payload: { tags } })
    expect(await first).toEqual(tags)
    expect(await empty).toEqual([])
    expect(await denied).toBeInstanceOf(RealtimeRequestError)
    expect(await denied).toMatchObject({ code: `forbidden`, reason: `FORBIDDEN` })
    expect(requests).toEqual([])
  })

  for (const state of [`off`, `connecting`, `closed`]) {
    it(`uses REST while the socket is ${state}`, async () => {
      configureModules({ realtime: state !== `off`, offline: false })
      startModules(7, reads)
      if (state === `closed`) FakeWebSocket.opened[0].drop()
      expect(await onlineTags.fetchList(`g1`)).toEqual([{ id: `rest` }])
      expect(requests).toEqual([`GET /api/groups/g1/tags as 7`])
      meAnswers(403, { error: { code: `forbidden`, message: `Denied`, reason: `FORBIDDEN` } })
      const error = await onlineTags.fetchList(`g1`).catch((error) => error)
      expect(error).toBeInstanceOf(ReadRefused)
      expect(error).toMatchObject({ status: 403, code: `FORBIDDEN`, failure: `Denied` })
    })
  }
})

describe("realtime cursors", () => {
  let storage: ReturnType<typeof installLocalStorage>
  let time: FakeTime
  let accesses: number

  beforeEach(() => {
    storage = installLocalStorage()
    accesses = 0
    Object.defineProperty(globalThis, `localStorage`, {
      configurable: true,
      get() {
        accesses++
        return storage.kept
      },
    })
    time = new FakeTime()
    FakeWebSocket.opened = []
    globals.location = { protocol: `https:`, host: `app.example.test` }
    globals.WebSocket = FakeWebSocket
    visiblePage()
  })

  afterEach(() => {
    disconnectRealtime({ forget: true })
    time.restore()
    storage.restore()
  })

  function connect(id: number, operatorId?: number) {
    const viewAs = operatorId === undefined ? undefined : { operatorId, operatorName: null }
    sessionState.value = { ...signedOut, user: { id } as User, viewAs }
    meAnswers(200, { id, viewAs })
    connectRealtime(id, () => {})
  }

  async function handshake() {
    const socket = FakeWebSocket.opened.at(-1)!
    socket.accept()
    await time.tickAsync(0)
    const sync = socket.sent.find((frame) => frame.kind === `client.sync`)!
    socket.receive({ kind: `server.ack`, ackId: sync.id })
    await time.tickAsync(0)
    return sync.cursors
  }

  for (const id of [1, 2]) {
    it(`never accesses browser storage during support for user ${id}, even on forget`, async () => {
      connect(1)
      advanceGroupCursor(`ordinary`, 3)
      accesses = 0
      connect(id, 7)
      expect(await handshake()).toEqual([])
      advanceGroupCursor(`support`, 5)
      disconnectRealtime({ forget: true })
      expect(accesses).toBe(0)
    })
  }

  it(`resumes ordinary cursors after a disconnect until forgotten`, async () => {
    connect(1)
    advanceGroupCursor(`ordinary`, 3)
    disconnectRealtime()
    connect(1)
    expect(await handshake()).toEqual([{ groupId: `ordinary`, sequence: 3 }])
    disconnectRealtime({ forget: true })
    connect(1)
    expect(await handshake()).toEqual([])
  })

  it(`resumes in memory on a socket reconnect for the same operator`, async () => {
    connect(1, 7)
    await handshake()
    advanceGroupCursor(`support`, 5)
    FakeWebSocket.opened[0].drop()
    for (let step = 0; step < 10; step++) await time.tickAsync(100)
    expect(FakeWebSocket.opened).toHaveLength(2)
    expect(await handshake()).toEqual([{ groupId: `support`, sequence: 5 }])
    expect(accesses).toBe(0)
  })

  it(`starts fresh when another operator views the same user`, async () => {
    connect(1, 7)
    advanceGroupCursor(`support`, 5)
    connect(1, 8)
    expect(await handshake()).toEqual([])
  })

  it(`restores the ordinary cursor on leaving support for the same user`, async () => {
    connect(1)
    advanceGroupCursor(`ordinary`, 3)
    connect(1, 7)
    advanceGroupCursor(`support`, 5)
    connect(1)
    expect(await handshake()).toEqual([{ groupId: `ordinary`, sequence: 3 }])
  })

  it(`keeps the socket when the user and operator repeat`, () => {
    connect(1, 7)
    connect(1, 7)
    expect(FakeWebSocket.opened).toHaveLength(1)
  })
})

describe("connectRealtime", () => {
  it("waits longer before each reconnect while the server keeps closing the socket for its message size", async () => {
    const storage = installLocalStorage()
    const time = new FakeTime()
    try {
      FakeWebSocket.opened = []
      globals.location = { protocol: "https:", host: "app.example.test" }
      globals.WebSocket = FakeWebSocket
      visiblePage()
      sessionState.value = { ...signedOut, user: { id: 7 } as User }
      meAnswers(200, { id: 7 })

      connectRealtime(7, () => {})
      const openedAt: number[] = []
      // Two minutes in which every socket opens, is answered and is closed at once with 1009.
      for (let step = 0; step < 1_200; step++) {
        if (FakeWebSocket.opened.length > openedAt.length) {
          openedAt.push(Date.now())
          const socket = FakeWebSocket.opened.at(-1)!
          socket.accept()
          await time.tickAsync(0)
          const sync = socket.sent.find((frame) => frame.kind === "client.sync")
          socket.receive({ kind: "server.ack", ackId: sync?.id })
          socket.drop(1009)
        }
        await time.tickAsync(100)
      }

      const waits = openedAt.slice(1).map((at, index) => at - openedAt[index])
      // It keeps trying; the waits double from half a second up to 30 seconds, each cut by up to
      // half at random.
      expect(waits.length).toBeGreaterThanOrEqual(6)
      expect(waits.length).toBeLessThanOrEqual(13)
      expect(waits[0]).toBeGreaterThanOrEqual(250)
      expect(waits[5]).toBeGreaterThanOrEqual(8_000)
    } finally {
      disconnectRealtime({ forget: true })
      time.restore()
      storage.restore()
    }
  })

  it("wires the version-aware codec so an undecodable server frame triggers a service worker update", async () => {
    const storage = installLocalStorage()
    try {
      FakeWebSocket.opened = []
      globals.location = { protocol: "https:", host: "app.example.test" }
      globals.WebSocket = FakeWebSocket
      visiblePage()

      let updates = 0
      const { getRegistrationArgs } = installServiceWorker({
        update: () => {
          updates++
          return Promise.resolve()
        },
      })

      connectRealtime(7, () => {})
      expect(FakeWebSocket.opened).toHaveLength(1)
      const socket = FakeWebSocket.opened[0]
      socket.accept()
      await settled()

      const sync = socket.sent.find((frame) => frame.kind === "client.sync")
      expect(sync).toBeDefined()
      socket.receive({ kind: "server.ack", ackId: sync?.id })
      await settled()

      expect(sessionState.value.wsStatus).toBe("open")
      expect(getRegistrationArgs).toEqual([])
      expect(updates).toBe(0)

      socket.receive({ kind: "server.future" })
      await settled()

      expect(getRegistrationArgs).toEqual([[]])
      expect(updates).toBe(1)

      // A burst of undecodable frames still triggers only one update check within the gap.
      socket.receiveRaw("not-json")
      await settled()

      expect(updates).toBe(1)
    } finally {
      disconnectRealtime({ forget: true })
      storage.restore()
    }
  })
})
