/**
 * The container healthcheck of every server service: the API, the MPA and the SPA's and admin
 * app's dev servers (`infra/compose`). It runs unchanged on Deno, Node and Bun. It exits 0 when the service is healthy, 1 when not.
 * The port comes from `HEALTHCHECK_PORT`, which each service sets in its environment.
 *
 * Given a path as its argument (`apps/healthcheck.ts /api/health`), it sends `GET` to that path on
 * the loopback address and is healthy only on a 200, so the API's `/api/health` turns the
 * container unhealthy when the database is gone. Without one, it only opens a connection to the
 * port, which is all a dev server can tell.
 *
 * It replaces `wget`, so the check needs nothing from the image beyond the runtime itself. On
 * Deno it may reach nothing but `127.0.0.1` (`--allow-net=127.0.0.1`).
 */
import {
  type HealthcheckOptions,
  resolveHealthcheckPort,
  runHealthcheck,
} from "@spy4x/server/healthcheck"
import { exitProcess, processArgs, processEnv } from "@spy4x/platform/server/process"

/**
 * How long the probe waits for an answer. The API's health route gives each check up to two
 * seconds before it calls it failed and answers "degraded", so the probe waits longer than that:
 * with the library's own two seconds, a slow file store turned a healthy API unhealthy.
 */
export const HEALTHCHECK_TIMEOUT_MS = 5000

/**
 * Runs the check with the command line's arguments and the environment it was given, then exits.
 * `probe` replaces the socket, the request and the exit; a test passes them, the script never does.
 */
export async function healthcheck(
  args: readonly string[],
  env: { get: (name: string) => string | undefined },
  probe: Pick<HealthcheckOptions, "connector" | "fetcher"> & { exit?: (code: number) => never } =
    {},
): Promise<void> {
  await runHealthcheck({
    port: resolveHealthcheckPort(env),
    path: args[0],
    timeoutMs: HEALTHCHECK_TIMEOUT_MS,
    exit: exitProcess,
    ...probe,
  })
}

if (import.meta.main) await healthcheck(processArgs(), processEnv)
