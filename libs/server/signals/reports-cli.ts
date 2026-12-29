/** Operator entry point for deno task signals:reports. */
import { exitProcess, processArgs, processEnv, writeStderr } from "@spy4x/platform/server/process"
import { runReports } from "./reports.ts"
import { readWebSetup } from "./web.ts"

const result = await runReports(processArgs(), readWebSetup(processEnv))
writeStderr(`${result.output}\n`)
exitProcess(result.success ? 0 : 1)
