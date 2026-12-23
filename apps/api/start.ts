import { ShutdownSignalError } from "@spy4x/platform/server/shutdown-signal"

/**
 * The address the API listens on: `API_HOST` (default `127.0.0.1`) and `API_PORT` (default `8000`).
 * Throws when `API_PORT` is not an integer from 0 to 65535.
 */
export function apiListenAddress(
  env: { get(name: string): string | undefined },
): { hostname: string; port: number } {
  const port = Number(env.get(`API_PORT`) || 8000)
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new Error(`API_PORT must be a port number, got "${env.get(`API_PORT`)}"`)
  }
  return { hostname: env.get(`API_HOST`) || `127.0.0.1`, port }
}

/**
 * Serves `fetch` until `signal` aborts, waits for the requests in flight to finish, then closes
 * the database pools and logs that the API stopped, naming the signal when an operating-system
 * signal caused it. The pools close only after the server has finished, so no request in flight
 * loses its connection.
 */
export async function runApi(deps: {
  fetch: (request: Request, env?: unknown) => Response | Promise<Response>
  serve: (
    fetch: (request: Request, env?: unknown) => Response | Promise<Response>,
    options: { hostname: string; port: number; signal: AbortSignal },
  ) => Promise<{ finished: Promise<unknown> }>
  signal: AbortSignal
  closePools: () => Promise<unknown>
  log: (line: string) => void
  hostname: string
  port: number
}): Promise<void> {
  const { signal } = deps
  const server = await deps.serve(deps.fetch, {
    hostname: deps.hostname,
    port: deps.port,
    signal,
  })
  await server.finished
  await deps.closePools()
  const reason = signal.reason instanceof ShutdownSignalError ? ` on ${signal.reason.signal}` : ``
  deps.log(`API stopped${reason}`)
}
