/// <reference lib="deno.ns" />
/**
 * The API's two ports over real connections: `runApi` with the real `serve`, the app every route
 * stands behind (`createApiApp`), the socket route and `Realtime`, with a session that needs no
 * database.
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { serve } from "@spy4x/platform/server/serve"
import { createApiApp } from "./app.ts"
import { buildAuthData } from "./_testing/fake-auth.ts"
import { testSessionGuards, WEB_APP_URL } from "./_testing/mutation-requests.ts"
import { requestClientIp } from "@server/http/client-ip.ts"
import { createSocketRoute } from "./services/socket-route.ts"
import { Realtime, type RealtimeOptions } from "./services/realtime.ts"
import { runApi, SOCKET_MESSAGE_BYTES } from "./start.ts"

/** Rejects when `promise` takes over 20 s: room for a loaded machine. */
async function within<T>(what: string, promise: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} took over 20 s`)), 20_000)
  })
  return await Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

const next = <E extends Event>(target: EventTarget, type: string): Promise<E> =>
  within(
    `the ${type} event`,
    new Promise((resolve) =>
      target.addEventListener(type, (event) => resolve(event as E), { once: true })
    ),
  )

interface TestApi {
  port: number
  socketPort: number
  /** The visitor's address of each socket the app accepted. */
  clients: (string | undefined)[]
  /** What happened, in order: `slow answered`, `pools closed`. */
  events: string[]
  logs: string[]
  /** Lets `GET /api/slow` answer. */
  release(): void
  /** Settles once the sockets' server has finished. */
  socketFinished(): Promise<unknown>
  /** Sends the shutdown signal. */
  stop(): void
  stopped: Promise<void>
}

/** Runs `use` against an API on two free ports, then stops the API. */
async function withApi(
  options: { proxyPeer?: string; registry?: RealtimeOptions["registry"] },
  use: (api: TestApi) => Promise<void>,
): Promise<void> {
  const { proxyPeer = `127.0.0.1`, registry } = options
  const auth = buildAuthData({ user: { id: 7 } })
  const clients: (string | undefined)[] = []
  const events: string[] = []
  const logs: string[] = []
  let release = () => {}
  let socketFinished: Promise<unknown> | undefined
  const released = new Promise<void>((resolve) => release = resolve)

  const realtime = new Realtime({
    entitledSession: () => Promise.resolve(auth),
    memberUserIds: () => Promise.resolve([]),
    operations: { "group.list": { kind: "query", handle: () => Promise.resolve({ groups: [] }) } },
    log: () => {},
    registry,
  })
  const app = await createApiApp({
    write: () => {},
    parseAuth: async (c, next) => {
      c.set(`auth`, c.req.header(`cookie`) === `sessionIdToken=1:token` ? auth : null)
      await next()
    },
    isProxyPeer: (peer) => Promise.resolve(peer === proxyPeer),
  })
  app.get(`/client`, (c) => c.text(requestClientIp(c)))
  app.get(`/slow`, async (c) => {
    events.push(`slow asked`)
    await released
    events.push(`slow answered`)
    return c.text(`done`)
  })
  app.route(
    `/ws`,
    createSocketRoute({
      auth: testSessionGuards(),
      expectedOrigin: WEB_APP_URL,
      realtime: {
        attach: (socket, auth, client) => {
          clients.push(client)
          return realtime.attach(socket, auth, client)
        },
      },
    }),
  )

  const ports: Record<string, number> = {}
  const controller = new AbortController()
  let ready = () => {}
  const listening = new Promise<void>((resolve) => ready = resolve)
  const stopped = runApi({
    fetch: app.fetch,
    serve: async (handler, options) => {
      const server = await serve(handler, {
        ...options,
        onListen: ({ port }) => {
          ports[options.maxWebSocketMessageBytes ? `socket` : `main`] = port
          if (Object.keys(ports).length === 2) ready()
        },
      })
      if (options.maxWebSocketMessageBytes) socketFinished = server.finished
      return server
    },
    signal: controller.signal,
    closePools: () => {
      events.push(`pools closed`)
      return Promise.resolve()
    },
    log: (line) => logs.push(line),
    hostname: `127.0.0.1`,
    port: 0,
    socketPort: 0,
  })
  try {
    await within(`starting`, Promise.race([listening, stopped]))
    await use({
      port: ports.main,
      socketPort: ports.socket,
      clients,
      events,
      logs,
      release,
      socketFinished: () => socketFinished!,
      stop: () => controller.abort(),
      stopped,
    })
  } finally {
    release()
    controller.abort()
    await within(`stopping`, stopped)
    realtime.shutdown()
  }
}

/** The headers a signed-in browser's handshake arrives with behind the proxy. */
const HANDSHAKE = {
  origin: WEB_APP_URL,
  cookie: `sessionIdToken=1:token`,
  "x-real-ip": `192.0.2.7`,
}

/** Sends a WebSocket handshake by hand and answers the whole response up to the server's end. */
async function handshake(
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<string> {
  using connection = await Deno.connect({ hostname: `127.0.0.1`, port })
  const lines = Object.entries({
    host: `app.example.com`,
    connection: `Upgrade, close`,
    upgrade: `websocket`,
    "sec-websocket-key": `dGhlIHNhbXBsZSBub25jZQ==`,
    "sec-websocket-version": `13`,
    "sec-websocket-protocol": `user.7`,
    ...HANDSHAKE,
    ...headers,
  }).map(([name, value]) => `${name}: ${value}`)
  await connection.write(
    new TextEncoder().encode([`GET ${path} HTTP/1.1`, ...lines, ``, ``].join(`\r\n`)),
  )
  // An accepted socket never ends, so its status line is enough; a refusal is read to its end.
  let answer = ``
  const decoder = new TextDecoder()
  const buffer = new Uint8Array(16_384)
  while (!answer.startsWith(`HTTP/1.1 101`)) {
    const read = await within(`the answer`, connection.read(buffer))
    if (read === null) break
    answer += decoder.decode(buffer.subarray(0, read), { stream: true })
    if (/content-length: 0\r\n/i.test(answer) || answer.trimEnd().endsWith(`}`)) break
  }
  return answer
}

const statusOf = (answer: string): number => Number(answer.split(` `)[1])

/** Opens a socket as {@link HANDSHAKE}'s browser, with more `headers` when given. */
async function open(port: number, headers: Record<string, string> = {}): Promise<WebSocket> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/ws`, {
    headers: { ...HANDSHAKE, ...headers },
    protocols: [`user.7`],
    // Deno takes headers here; the DOM's types, loaded beside Deno's, do not know them.
  } as unknown as string[])
  await next(socket, `open`)
  return socket
}

/** Closes `socket` and waits for its end. */
async function close(socket: WebSocket): Promise<void> {
  if (socket.readyState === WebSocket.CLOSED) return
  const closed = next(socket, `close`)
  socket.close()
  await closed
}

/** Asks for the groups in a message of `bytes` bytes (JSON may end in spaces). */
async function ask(socket: WebSocket, id: string, bytes = 0): Promise<unknown> {
  const answer = new Promise((resolve) => {
    socket.addEventListener(`message`, function listener(event) {
      const frame = JSON.parse(event.data)
      if (frame.requestId !== id) return
      socket.removeEventListener(`message`, listener)
      resolve(frame.kind)
    })
  })
  socket.send(JSON.stringify({ kind: `client.query`, id, name: `group.list` }).padEnd(bytes))
  return await within(`the answer to ${id}`, answer)
}

describe("the API's main port", () => {
  it("refuses every WebSocket handshake with a sentence that names API_WS_PORT", async () => {
    await withApi({}, async ({ port, clients, logs }) => {
      for (
        const [path, upgrade] of [
          [`/api/ws`, `websocket`],
          [`/api/ws`, `WebSocket`],
          [`/api/ws?a=1`, `h2c, WEBSOCKET`],
          [`/api/ws/`, `websocket`],
          [`/API/ws`, `websocket`],
          [`/api/client`, `websocket`],
          [`/`, `websocket`],
        ]
      ) {
        const answer = await handshake(port, path, { upgrade })
        expect([path, upgrade, statusOf(answer)]).toEqual([path, upgrade, 426])
        const { error } = JSON.parse(answer.slice(answer.indexOf(`{`), answer.lastIndexOf(`}`) + 1))
        expect(error.code).toBe(`bad_request`)
        expect(error.message).toContain(`API_WS_PORT`)
        expect(logs.at(-1)).toBe(error.message)
      }
      expect(clients).toEqual([])
    })
  })

  it("still answers every other request", async () => {
    await withApi({}, async ({ port }) => {
      const get = (path: string) =>
        fetch(`http://127.0.0.1:${port}${path}`, { headers: { "x-real-ip": `192.0.2.7` } })
      expect(await (await get(`/api/client`)).text()).toBe(`192.0.2.7`)
      const unknown = await get(`/api/no-such-route`)
      expect([unknown.status, (await unknown.json()).error.code]).toEqual([404, `not_found`])
    })
  })
})

describe("the API's socket port", () => {
  it("answers nothing but the socket's path", async () => {
    await withApi({}, async ({ socketPort }) => {
      for (const path of [`/api/client`, `/api/ws/`, `/api/wsx`, `/api/no-such-route`, `/`]) {
        const plain = await fetch(`http://127.0.0.1:${socketPort}${path}`)
        expect([path, plain.status, (await plain.json()).error.code]).toEqual([
          path,
          404,
          `not_found`,
        ])
        expect([path, statusOf(await handshake(socketPort, path))]).toEqual([path, 404])
      }
    })
  })

  it("closes only the socket whose message is over the limit, and answers one at the limit", async () => {
    // The registry's own limit is lower; raised here, so only the port's can close the socket.
    const registry = { maxMessageBytes: 10 * SOCKET_MESSAGE_BYTES }
    await withApi({ registry }, async ({ socketPort }) => {
      const [loud, quiet] = [await open(socketPort), await open(socketPort)]
      expect(await ask(loud, `r1`, SOCKET_MESSAGE_BYTES)).toBe(`server.result`)

      const closed = next<CloseEvent>(loud, `close`)
      loud.send(` `.repeat(SOCKET_MESSAGE_BYTES + 1))
      expect((await closed).code).toBe(1009)

      expect(await ask(quiet, `r2`)).toBe(`server.result`)
      await close(quiet)
    })
  })

  it("closes a socket whose client has gone silent", async () => {
    const registry = { heartbeatIntervalMs: 20, livenessTimeoutMs: 60 }
    await withApi({ registry }, async ({ socketPort }) => {
      const socket = await open(socketPort)
      expect((await next<CloseEvent>(socket, `close`)).reason).toBe(`liveness timeout`)
    })
  })

  it("counts a socket under the visitor's address the proxy names", async () => {
    await withApi({}, async ({ socketPort, clients }) => {
      await close(await open(socketPort))
      expect(clients).toEqual([`192.0.2.7`])
    })
  })

  it("refuses a visitor's address named by a peer that is not the proxy", async () => {
    await withApi({ proxyPeer: `192.0.2.1` }, async ({ socketPort, clients }) => {
      expect(statusOf(await handshake(socketPort, `/api/ws`))).toBe(403)
      expect(clients).toEqual([])
    })
  })

  it("refuses a handshake with a foreign Origin, and one without the session cookie", async () => {
    await withApi({}, async ({ socketPort, clients }) => {
      const foreign = await handshake(socketPort, `/api/ws`, { origin: `https://other.example` })
      const signedOut = await handshake(socketPort, `/api/ws`, { cookie: `other=1` })
      expect([statusOf(foreign), statusOf(signedOut)]).toEqual([403, 401])
      expect(clients).toEqual([])
    })
  })

  it("opens a socket whose handshake carries a request id of the proxy's", async () => {
    await withApi({}, async ({ socketPort }) => {
      const socket = await open(socketPort, { "x-request-id": `abc` })
      expect(await ask(socket, `r1`)).toBe(`server.result`)
      await close(socket)
    })
  })
})

describe("starting and stopping the API's two ports", () => {
  it("stops both on one signal, finishes the request in flight, then closes the pools", async () => {
    await withApi({}, async (api) => {
      const { port, socketPort, events, release, stop, stopped } = api
      const socket = await open(socketPort)
      const slow = fetch(`http://127.0.0.1:${port}/api/slow`)
      while (!events.includes(`slow asked`)) await new Promise((done) => setTimeout(done, 5))

      const closed = next(socket, `close`)
      stop()
      await closed
      // The pools must wait for the main server as well. One turn of the event loop lets whatever
      // the sockets' server finishing sets off run first.
      await within(`the sockets' server finishing`, api.socketFinished())
      await new Promise((done) => setTimeout(done, 0))
      expect(events).toEqual([`slow asked`])

      release()
      expect(await (await slow).text()).toBe(`done`)
      await within(`stopping`, stopped)
      expect(events).toEqual([`slow asked`, `slow answered`, `pools closed`])
    })
  })

  for (const taken of [`API_PORT`, `API_WS_PORT`]) {
    it(`leaves no port open and names ${taken} when it cannot listen there`, async () => {
      using busy = Deno.listen({ hostname: `127.0.0.1`, port: 0 })
      let other = 0
      const running = runApi({
        fetch: () => new Response(),
        serve: (handler, options) =>
          serve(handler, { ...options, onListen: ({ port }) => other = port }),
        signal: new AbortController().signal,
        closePools: () => Promise.resolve(),
        log: () => {},
        hostname: `127.0.0.1`,
        port: taken === `API_PORT` ? busy.addr.port : 0,
        socketPort: taken === `API_WS_PORT` ? busy.addr.port : 0,
      })
      await expect(within(`failing`, running)).rejects.toThrow(
        `The API cannot listen on 127.0.0.1:${busy.addr.port} (${taken})`,
      )
      // Listening on the other port again shows that nothing holds it any more.
      if (other) Deno.listen({ hostname: `127.0.0.1`, port: other }).close()
    })
  }
})
