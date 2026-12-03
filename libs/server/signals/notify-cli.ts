/**
 * The entry point of `deno task signals:notify` (deno.jsonc): wires {@link runNotify} to the
 * process.
 *
 * @module
 */
import { exitProcess, processArgs, processEnv } from "@spy4x/platform/server/process"
import { runNotify } from "./notify.ts"

exitProcess(
  await runNotify(processArgs(), {
    env: processEnv,
    fetch: globalThis.fetch,
    log: console.log,
    error: console.error,
  }),
)
