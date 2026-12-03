/**
 * `deno task signals:notify --title <title> --body <body>`: tells the owner what a self-improving
 * run decided (docs/self-improving.md). `SIGNALS_NOTIFY` picks the channel; `ntfy` is the first,
 * with the `ALERT_NTFY_*` settings the alerts already use. Fail-closed: a missing setting exits 1
 * and names the setting, never its value.
 *
 * @module
 */
import { NotificationSeverity, NtfyClient } from "@spy4x/integrations/ntfy"
import type { EnvReader } from "@spy4x/platform/server/process"

/** The setting that picks the channel. */
export const NOTIFY_SETTING = `SIGNALS_NOTIFY`

/** One notice: a title and a body. */
export interface Notice {
  title: string
  body: string
}

/** A channel that delivers a {@link Notice}. A new channel is one more implementation. */
export interface Notifier {
  send(notice: Notice): Promise<{ success: true; error: `` } | { success: false; error: string }>
}

/** A channel's notifier from `env`, or the names of the settings it misses. */
type NotifierSetup = (
  env: EnvReader,
  fetch: typeof globalThis.fetch,
) => { notifier: Notifier; missing: [] } | { notifier: null; missing: string[] }

/** ntfy, through `@spy4x/integrations/ntfy`: `ALERT_NTFY_URL`, `ALERT_NTFY_TOPIC` and the optional `ALERT_NTFY_TOKEN`. */
const ntfy: NotifierSetup = (env, fetch) => {
  const baseUrl = env.get(`ALERT_NTFY_URL`)?.trim() ?? ``
  const topic = env.get(`ALERT_NTFY_TOPIC`)?.trim() ?? ``
  const missing = [...(baseUrl ? [] : [`ALERT_NTFY_URL`]), ...(topic ? [] : [`ALERT_NTFY_TOPIC`])]
  if (missing.length > 0) return { notifier: null, missing }
  const client = new NtfyClient(
    { baseUrl, topic, token: env.get(`ALERT_NTFY_TOKEN`) },
    { fetcher: fetch, gate: NotificationSeverity.Info },
  )
  return {
    missing: [],
    notifier: {
      async send({ title, body }) {
        const result = await client.push({
          title,
          message: body,
          severity: NotificationSeverity.Info,
        })
        return result.ok
          ? { success: true, error: `` }
          : { success: false, error: `${result.code}: ${result.message}` }
      },
    },
  }
}

/** Every channel `SIGNALS_NOTIFY` may name. */
export const CHANNELS: Record<string, NotifierSetup> = { ntfy }

/** `--title <title> --body <body>` (or `--title=…`), or the reason they are refused. */
export function parseNotifyArgs(
  args: string[],
): { success: true; output: Notice } | { success: false; error: string } {
  const values: Record<string, string> = {}
  for (let i = 0; i < args.length; i++) {
    const [flag, inline] = args[i].split(/=(.*)/s, 2)
    if (flag !== `--title` && flag !== `--body`) {
      return { success: false, error: `unknown argument ${args[i]}` }
    }
    const value = inline ?? args[++i]
    if (value === undefined || value.trim() === ``) {
      return { success: false, error: `${flag} needs a value` }
    }
    values[flag] = value
  }
  if (!values[`--title`] || !values[`--body`]) {
    return { success: false, error: `both --title and --body are required` }
  }
  return { success: true, output: { title: values[`--title`], body: values[`--body`] } }
}

/** What {@link runNotify} needs from the outside. */
export interface NotifyDependencies {
  env: EnvReader
  fetch: typeof globalThis.fetch
  log(line: string): void
  error(line: string): void
}

/** Runs `deno task signals:notify` with `args`: 0 sent, 1 not configured or not delivered, 2 bad arguments. */
export async function runNotify(args: string[], deps: NotifyDependencies): Promise<number> {
  const parsed = parseNotifyArgs(args)
  if (!parsed.success) {
    deps.error(
      `signals:notify: ${parsed.error}. Usage: deno task signals:notify --title <title> --body <body>`,
    )
    return 2
  }
  const channel = deps.env.get(NOTIFY_SETTING)?.trim() ?? ``
  const setup = Object.hasOwn(CHANNELS, channel) ? CHANNELS[channel] : null
  if (!setup) {
    deps.error(
      `signals:notify: ${NOTIFY_SETTING} must name a channel: ${Object.keys(CHANNELS).join(`, `)}.`,
    )
    return 1
  }
  let made: ReturnType<NotifierSetup>
  try {
    made = setup(deps.env, deps.fetch)
  } catch {
    // The client refuses a URL it cannot parse or a token with spaces; its message may hold either.
    deps.error(`signals:notify: ${channel} refused its settings as they are written.`)
    return 1
  }
  const { notifier, missing } = made
  if (!notifier) {
    deps.error(`signals:notify: ${channel} needs ${missing.join(` and `)}.`)
    return 1
  }
  const sent = await notifier.send(parsed.output)
  if (!sent.success) {
    deps.error(`signals:notify: not delivered: ${sent.error}`)
    return 1
  }
  deps.log(`signals:notify: sent through ${channel}`)
  return 0
}
