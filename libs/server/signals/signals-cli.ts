/**
 * The entry point of `deno task signals` (deno.jsonc): wires {@link runSignals} to the process.
 *
 * @module
 */
import { exitProcess, processArgs, processEnv } from "@spy4x/platform/server/process"
import { runtimeFileSystem } from "@spy4x/platform/server/runtime-fs"
import { runSignals } from "./run.ts"

exitProcess(
  await runSignals(processArgs(), {
    env: processEnv,
    now: new Date(),
    files: {
      mkdirp: (path) => runtimeFileSystem.mkdirp(path),
      writeText: (path, content) => runtimeFileSystem.writeText(path, content),
    },
    log: console.log,
    error: console.error,
  }),
)
