/**
 * Starts the API on Deno, Node or Bun: `serve` of `@spy4x/platform/server/serve` answers
 * every request with the Hono app of `index.ts` and hands it the connection's address, as
 * `deno serve` did, so the rate limits read the peer from the connection.
 *
 * It listens on `API_HOST` and `API_PORT`, by default `127.0.0.1` and `8000`, so an API started
 * on the host is not reachable from the network. The containers set `API_HOST=0.0.0.0`. The
 * WebSocket `/api/ws` has a port of its own, `API_WS_PORT` (`8001`), where a message is at most
 * `SOCKET_MESSAGE_BYTES` long. On the first SIGINT or SIGTERM both servers stop taking connections
 * and let the requests in flight finish; then it closes the database pools and exits with 0.
 */
import app from "./index.ts"
import { listenSql, sql } from "@api/services/db.ts"
import { log } from "@api/services/log.ts"
import { serve } from "@spy4x/platform/server/serve"
import { shutdownSignal } from "@spy4x/platform/server/shutdown-signal"
import { exitProcess, processEnv } from "@spy4x/platform/server/process"
import { apiListenAddress, runApi } from "./start.ts"

await runApi({
  fetch: app.fetch,
  serve,
  signal: shutdownSignal(),
  closePools: () => Promise.all([sql.end({ timeout: 5 }), listenSql.end({ timeout: 5 })]),
  log,
  ...apiListenAddress(processEnv),
})
// The hourly sweeps in index.ts keep timers; nothing else is left to finish.
exitProcess(0)
