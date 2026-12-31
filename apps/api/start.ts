import type { ApiErrorBody } from "@domain/errors"
import { ShutdownSignalError } from "@spy4x/platform/server/shutdown-signal"

/**
 * The most bytes one WebSocket message may have: twice what `ConnectionRegistry` accepts
 * (`maxMessageBytes`, 64 KiB), so the registry still answers for a message just over its own limit.
 */
export const SOCKET_MESSAGE_BYTES = 128 * 1024

/** The one address the socket port answers. */
const SOCKET_PATH = `/api/ws`

const HANDSHAKE_REFUSAL =
  `WebSockets are served on another port: make your proxy send ${SOCKET_PATH} to the API's API_WS_PORT (8001 by default).`

type Fetch = (request: Request, env?: unknown) => Response | Promise<Response>

/**
 * The address the API listens on: `API_HOST` (default `127.0.0.1`), `API_PORT` (default `8000`)
 * for requests and `API_WS_PORT` (default `8001`) for WebSockets. Throws when a port is not an
 * integer from 0 to 65535.
 */
export function apiListenAddress(
  env: { get(name: string): string | undefined },
): { hostname: string; port: number; socketPort: number } {
  const portOf = (setting: string, fallback: number) => {
    const port = Number(env.get(setting) || fallback)
    if (!Number.isInteger(port) || port < 0 || port > 65_535) {
      throw new Error(`${setting} must be a port number, got "${env.get(setting)}"`)
    }
    return port
  }
  return {
    hostname: env.get(`API_HOST`) || `127.0.0.1`,
    port: portOf(`API_PORT`, 8000),
    socketPort: portOf(`API_WS_PORT`, 8001),
  }
}

/** An error in the API's one error body (docs/api-errors.md), from outside the Hono app. */
function refusal(status: number, error: ApiErrorBody["error"]): Response {
  return Response.json({ error } satisfies ApiErrorBody, { status })
}

/**
 * Serves `fetch` on two ports until `signal` aborts, waits for the requests in flight on both to
 * finish, then closes the database pools and logs that the API stopped, naming the signal when an
 * operating-system signal caused it. The pools close only after both servers have finished, so no
 * request in flight loses its connection.
 *
 * WebSockets have a port of their own, because the limit on the size of one message
 * ({@link SOCKET_MESSAGE_BYTES}) belongs to a whole server and plain requests stay on the runtime's
 * own. The socket port answers {@link SOCKET_PATH} only. `port` answers everything but a WebSocket
 * handshake, which it refuses and logs, so a proxy that still sends sockets there is noticed.
 *
 * When one port cannot be opened, the other is closed again and the error names the setting.
 */
export async function runApi(deps: {
  fetch: Fetch
  serve: (
    fetch: Fetch,
    options: {
      hostname: string
      port: number
      signal: AbortSignal
      maxWebSocketMessageBytes?: number
    },
  ) => Promise<{ finished: Promise<unknown>; shutdown(): Promise<unknown> }>
  signal: AbortSignal
  closePools: () => Promise<unknown>
  log: (line: string) => void
  hostname: string
  port: number
  socketPort: number
}): Promise<void> {
  const { fetch, hostname, log, signal } = deps
  const listeners: {
    setting: string
    port: number
    fetch: Fetch
    maxWebSocketMessageBytes?: number
  }[] = [
    // First, so sockets work by the time the health check on `port` passes.
    {
      setting: `API_WS_PORT`,
      port: deps.socketPort,
      maxWebSocketMessageBytes: SOCKET_MESSAGE_BYTES,
      fetch: (request, env) =>
        new URL(request.url).pathname === SOCKET_PATH
          ? fetch(request, env)
          : refusal(404, { code: `not_found`, message: `Not found` }),
    },
    {
      setting: `API_PORT`,
      port: deps.port,
      fetch: (request, env) => {
        if (!request.headers.get(`upgrade`)?.toLowerCase().includes(`websocket`)) {
          return fetch(request, env)
        }
        log(HANDSHAKE_REFUSAL)
        return refusal(426, { code: `bad_request`, message: HANDSHAKE_REFUSAL })
      },
    },
  ]
  const servers: Awaited<ReturnType<typeof deps.serve>>[] = []
  for (const { setting, fetch, ...options } of listeners) {
    try {
      servers.push(await deps.serve(fetch, { ...options, hostname, signal }))
    } catch (cause) {
      await Promise.all(servers.map((server) => server.shutdown()))
      const address = `${hostname}:${options.port}`
      const reason = cause instanceof Error ? cause.message : cause
      throw new Error(`The API cannot listen on ${address} (${setting}): ${reason}`, { cause })
    }
  }
  await Promise.all(servers.map((server) => server.finished))
  await deps.closePools()
  const reason = signal.reason instanceof ShutdownSignalError ? ` on ${signal.reason.signal}` : ``
  log(`API stopped${reason}`)
}
