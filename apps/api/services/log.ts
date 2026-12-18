import { getContext } from "hono/context-storage"
import { createLogger } from "@spy4x/platform/universal/logger"
import type { LogLevel } from "@spy4x/platform/universal/logger"
import type { APIContext } from "../_types.ts"

/**
 * The API's logger: one JSON line per call. Inside a request every line carries its `requestId`,
 * `userId` (when signed in), `groupId` (when the route names one), `method` and `route`, so one
 * query on a request id from an error body finds every line of that request. Outside a request
 * (startup, cron ticks) the request fields are left out.
 */
export const logger = createLogger({
  fields: { service: `api` },
  // `getContext` throws outside a request; the logger treats a throwing context as no fields.
  context: () => {
    const c = getContext<APIContext>()
    return {
      requestId: c.var.requestId,
      userId: c.var.auth?.user.id,
      groupId: c.req.param(`groupId`),
      method: c.req.method,
      route: c.req.routePath,
    }
  },
})

const PREFIXES: [string, LogLevel][] = [[`error: `, `error`], [`warn: `, `warn`]]

/**
 * Writes `data` as one line, for callers that pass `console.log`-style arguments. A string first
 * argument is the message, and a leading `error: ` or `warn: ` sets the level and is dropped
 * (else `info`). The rest is the field `error` for a single Error, `data` for one other value, or
 * `data` as a list for several. A first argument that is not a string leaves the message empty
 * and is part of the rest.
 */
export function log(...data: unknown[]): void {
  const [first, ...others] = data
  let level: LogLevel = `info`
  if (typeof first !== `string`) return write(level, data)
  let msg = first
  for (const [prefix, prefixLevel] of PREFIXES) {
    if (msg.startsWith(prefix)) {
      msg = msg.slice(prefix.length)
      level = prefixLevel
    }
  }
  write(level, [msg, ...others])
}

/**
 * `console`-style methods for a library that takes a `console`: `error("msg", detail)` writes one
 * error line, its arguments read as in `log()` without the prefix rule.
 */
export const consoleLog = {
  info: (...data: unknown[]) => write(`info`, data),
  warn: (...data: unknown[]) => write(`warn`, data),
  error: (...data: unknown[]) => write(`error`, data),
}

/** Writes `data` at `level`: a string first argument is the message, the rest as in `log()`. */
function write(level: LogLevel, data: unknown[]): void {
  const [first, ...others] = data
  const msg = typeof first === `string` ? first : ``
  const rest = typeof first === `string` ? others : data
  const fields = rest.length === 0
    ? undefined
    : rest.length > 1
    ? { data: rest }
    : rest[0] instanceof Error
    ? { error: rest[0] }
    : { data: rest[0] }
  logger[level](msg, fields)
}
