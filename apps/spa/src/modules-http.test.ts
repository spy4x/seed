import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { ConnectionLostError, RealtimeRequestError } from "@spy4x/realtime"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import {
  callCommandOverHttp,
  callQueryOverHttp,
  configureModules,
  startModules,
  stopChanges,
} from "./modules.ts"
import { sessionState, type SessionUser } from "./state/session.ts"

const realFetch = globalThis.fetch
const globals = globalThis as { document?: unknown; location?: unknown; WebSocket?: unknown }
const realWebSocket = globals.WebSocket
const signedOut = sessionState.value
const user = (id: number) => ({ id }) as SessionUser
const UNAUTHORIZED = { error: { code: `unauthorized`, message: `another user` } }

function visiblePage() {
  const listeners = new Set<() => void>()
  const page = {
    visibilityState: `visible`,
    addEventListener: (_type: string, listener: () => void) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => void listeners.delete(listener),
  }
  globals.document = page
  return page
}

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
  #emit(type: string, event: unknown) {
    for (const listener of [...this.#listeners.get(type) ?? []]) listener(event)
  }
  accept() {
    this.readyState = 1
    this.#emit(`open`, {})
  }
  receive(frame: unknown) {
    this.#emit(`message`, { data: JSON.stringify(frame) })
  }
}

function pageWithSockets() {
  FakeWebSocket.opened = []
  globals.location = { protocol: `https:`, host: `app.example.com` }
  globals.WebSocket = FakeWebSocket
  return visiblePage()
}

async function until(done: () => boolean): Promise<void> {
  for (let turns = 0; !done(); turns++) {
    if (turns > 200) throw new Error(`the condition never held`)
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}

async function acknowledge(socket: FakeWebSocket) {
  await until(() => socket.sent.some((frame) => frame.kind === `client.sync`))
  const frame = socket.sent.find((sent) => sent.kind === `client.sync`)
  socket.receive({ kind: `server.ack`, ackId: frame?.id })
}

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

describe(`HTTP-only calls with socket module on`, () => {
  it(`callQueryOverHttp sends via fetch even while the socket is open and forwards RetryOptions`, async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    const calls: { url: string; signal?: AbortSignal | null }[] = []
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      calls.push({ url, signal: init?.signal })
      return calls.length === 1
        ? Promise.reject(new TypeError(`network down`))
        : Promise.resolve(Response.json({ result: { answer: 42 } }))
    }) as unknown as typeof fetch

    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    await acknowledge(socket)
    const beforeCall = socket.sent.length

    const result = await callQueryOverHttp<{ answer: number }>(`ai.ask`, { q: `hi` }, {
      attempts: 2,
      timeoutMs: 5_000,
      sleep: () => Promise.resolve(),
    })

    expect(result).toEqual({ answer: 42 })
    expect(calls.map((c) => c.url)).toEqual([`/api/call/ai.ask`, `/api/call/ai.ask`])
    expect(calls.every((c) => c.signal instanceof AbortSignal)).toBe(true)
    expect(socket.sent.slice(beforeCall)).toEqual([])
  })

  it(`callCommandOverHttp sends via fetch even while the socket is open and forwards RetryOptions`, async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    const keys: (string | null)[] = []
    const urls: string[] = []
    const signals: (AbortSignal | null | undefined)[] = []
    let keyIndex = 0
    globalThis.fetch = ((url: string, init?: RequestInit) => {
      urls.push(url)
      keys.push(new Headers(init?.headers).get(`idempotency-key`))
      signals.push(init?.signal)
      return urls.length === 1
        ? Promise.reject(new TypeError(`network down`))
        : Promise.resolve(Response.json({ result: { imported: 3 } }))
    }) as unknown as typeof fetch

    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    const socket = FakeWebSocket.opened[0]
    socket.accept()
    await acknowledge(socket)
    const beforeCall = socket.sent.length

    const result = await callCommandOverHttp<{ imported: number }>(`ai.import`, { rows: 3 }, {
      attempts: 2,
      timeoutMs: 5_000,
      newKey: () => `custom-key-${++keyIndex}`,
      sleep: () => Promise.resolve(),
    })

    expect(result).toEqual({ imported: 3 })
    expect(urls).toEqual([`/api/call/ai.import`, `/api/call/ai.import`])
    expect(keys).toEqual([`custom-key-1`, `custom-key-1`])
    expect(signals.every((s) => s instanceof AbortSignal)).toBe(true)
    expect(socket.sent.slice(beforeCall)).toEqual([])
  })

  it(`callCommandOverHttp keeps sending x-realtime-user for the user who started it when another signs in`, async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    const sentAs: (string | null)[] = []
    globalThis.fetch = ((_url: string, init?: RequestInit) => {
      sentAs.push(new Headers(init?.headers).get(`x-realtime-user`))
      return sentAs.length === 1
        ? Promise.reject(new TypeError(`network down`))
        : Promise.resolve(Response.json({ result: { ok: true } }))
    }) as unknown as typeof fetch
    const reads = { pull: () => {}, check: () => Promise.resolve() }
    startModules(7, reads)

    await callCommandOverHttp(`ai.import`, { rows: 1 }, {
      attempts: 2,
      sleep: () => {
        stopChanges()
        startModules(8, reads)
        return Promise.resolve()
      },
    })

    expect(sentAs).toEqual([`7`, `7`])
  })

  it(`callQueryOverHttp signs the page out on 401 unauthorized`, async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    sessionState.value = { ...signedOut, user: user(7) }
    globalThis.fetch =
      (() =>
        Promise.resolve(Response.json(UNAUTHORIZED, { status: 401 }))) as unknown as typeof fetch

    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    await expect(callQueryOverHttp(`ai.ask`, {}, { attempts: 1 })).rejects.toBeInstanceOf(
      RealtimeRequestError,
    )
    expect(sessionState.value.user).toBeNull()
  })

  it(`callCommandOverHttp signs the page out on 401 unauthorized`, async () => {
    pageWithSockets()
    configureModules({ realtime: true, offline: false })
    sessionState.value = { ...signedOut, user: user(7) }
    globalThis.fetch =
      (() =>
        Promise.resolve(Response.json(UNAUTHORIZED, { status: 401 }))) as unknown as typeof fetch

    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    await expect(callCommandOverHttp(`ai.import`, {}, { attempts: 1 })).rejects.toBeInstanceOf(
      RealtimeRequestError,
    )
    expect(sessionState.value.user).toBeNull()
  })
})

describe(`HTTP-only calls without a socket`, () => {
  it(`callCommandOverHttp kicks the polling runner for a cheap check after the write`, async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    const urls: string[] = []
    globalThis.fetch = ((url: string) => {
      urls.push(url)
      return Promise.resolve(Response.json({ result: { saved: true } }))
    }) as unknown as typeof fetch
    const checks: boolean[] = []

    startModules(7, {
      pull: () => {},
      check: (full) => Promise.resolve(void checks.push(full)),
    })
    await until(() => checks.length === 1)
    const result = await callCommandOverHttp(`ai.import`, { rows: 1 })
    await until(() => checks.length === 2)

    expect(result).toEqual({ saved: true })
    expect(checks).toEqual([true, false])
    expect(urls).toEqual([`/api/call/ai.import`])
  })

  it(`callQueryOverHttp sends via HTTP with realtime false without opening a socket`, async () => {
    pageWithSockets()
    configureModules({ realtime: false, offline: false })
    const urls: string[] = []
    globalThis.fetch = ((url: string) => {
      urls.push(url)
      return Promise.resolve(Response.json({ result: { ok: true } }))
    }) as unknown as typeof fetch

    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    const result = await callQueryOverHttp(`ai.ask`, { q: `hi` })

    expect(result).toEqual({ ok: true })
    expect(urls).toEqual([`/api/call/ai.ask`])
    expect(FakeWebSocket.opened).toEqual([])
  })

  it(`rejects both helpers with ConnectionLostError when signed out`, async () => {
    visiblePage()
    configureModules({ realtime: false, offline: false })
    startModules(7, { pull: () => {}, check: () => Promise.resolve() })
    stopChanges()

    await expect(callQueryOverHttp(`ai.ask`, undefined, { attempts: 1 })).rejects.toBeInstanceOf(
      ConnectionLostError,
    )
    await expect(callCommandOverHttp(`ai.import`, {}, { attempts: 1 })).rejects.toBeInstanceOf(
      ConnectionLostError,
    )
  })
})
