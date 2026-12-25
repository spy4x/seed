/** Optional operations reads for the daily review. Only grouped log messages leave this module. */
import { type GatusResult, readGatusStatuses } from "@spy4x/integrations/gatus"
import { type OpsReadResult, readGlitchTipIssues } from "@spy4x/integrations/glitchtip"
import { countVictoriaLogsHits } from "@spy4x/integrations/victorialogs"
import { queryVictoriaMetrics, readFiringVmalertAlerts } from "@spy4x/integrations/victoriametrics"
import { readWoodpeckerPipelines } from "@spy4x/integrations/woodpecker"
import type { EnvReader } from "@spy4x/platform/server/process"
import { CollectorError, type SignalsPeriod } from "./bundle.ts"
import type { PeriodCount } from "./product.ts"
import type { Collector } from "./run.ts"
import { scrubText } from "./scrub.ts"

interface Errors {
  total: number
  top: { message: string; count: number }[]
}

export interface OpsSignals {
  errors?: { current: Errors; previous: Errors }
  slowRequests?: PeriodCount
  failedPipelines?: PeriodCount
  firingAlertsNow?: number
  unresolvedNow?: number
  failingChecksNow?: number
}

function output<T>(result: OpsReadResult<T>): T {
  if (!result.success) throw new Error()
  return result.output
}

/** A source is off only if all its settings are blank. Never propagate a service's error text. */
export function opsCollector(env: EnvReader): Collector | null {
  const project = env.get(`PROJECT`)?.trim()
  const sources: {
    name: string
    read: (period: SignalsPeriod, previous: SignalsPeriod) => Promise<OpsSignals>
  }[] = []
  const privateValues: string[] = []
  /** Register a configured source without making a request until the collector runs. */
  function source(
    name: string,
    prefix: string,
    extra: string[],
    read: (
      options: { baseUrl: string; auth?: { token: string } },
      values: string[],
      period: SignalsPeriod,
      previous: SignalsPeriod,
    ) => Promise<OpsSignals>,
  ) {
    const [baseUrl, token, ...values] = [`URL`, `TOKEN`, ...extra].map((key) =>
      env.get(`SIGNALS_${prefix}_${key}`)?.trim() ?? ``
    )
    if (!baseUrl && !token && !values.some(Boolean)) return
    if (baseUrl) privateValues.push(baseUrl)
    if (token) privateValues.push(token)
    sources.push({
      name,
      read: (period, previous) =>
        read({ baseUrl, auth: token ? { token } : undefined }, values, period, previous),
    })
  }

  source(`VictoriaLogs`, `VLOGS`, [], async (options, _, period, previous) => {
    if (!project) throw new Error()
    /** Group after redaction so different addresses in the same message count together. */
    async function errors(window: SignalsPeriod) {
      const groups = output(
        await countVictoriaLogsHits({
          ...options,
          field: `msg`,
          // VictoriaLogs rounds `start` and `end` out to whole days, so `_time` holds the window. The
          // app's JSON lines each hold their own time, so they group by their `msg`.
          query: [
            `_time:[${window.from}, ${window.to}) project:=${
              JSON.stringify(project)
            } AND (i(error) OR i(fatal))`,
            `unpack_json from _msg fields (msg, level)`,
            `filter level:"" OR level:i(error) OR level:i(fatal)`,
            `format if (msg:"") "<_msg>" as msg`,
          ].join(` | `),
          start: Date.parse(window.from),
          end: Date.parse(window.to),
        }),
      )
      const counts = new Map<string, number>()
      let total = 0
      for (const { value, hits } of groups) {
        const message = value.length > 4096 || privateValues.some((setting) =>
            value.includes(setting)
          )
          ? `[omitted]`
          : scrubText(value)
        total += hits
        counts.set(message, (counts.get(message) ?? 0) + hits)
      }
      const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([message, count]) => ({
        message,
        count,
      }))
      return { total, top }
    }
    return { errors: { current: await errors(period), previous: await errors(previous) } }
  })
  source(`VictoriaMetrics`, `VM`, [], async (options, _, period, previous) => {
    if (!project) throw new Error()
    /** Evaluate the cumulative histogram at each window's end, independent of the server clock. */
    async function slow(window: SignalsPeriod) {
      const count = (le: string) =>
        `sum(increase(http_server_request_duration_seconds_bucket{project=${
          JSON.stringify(project)
        },le="${le}"}[${window.days}d] @ ${Date.parse(window.to) / 1000}))`
      const samples = output(
        await queryVictoriaMetrics({ ...options, query: `${count(`+Inf`)} - ${count(`1`)}` }),
      )
      const value = samples[0]?.value ?? 0
      if (samples.length > 1 || !Number.isFinite(value) || value < 0) throw new Error()
      return Math.round(value)
    }
    return { slowRequests: { current: await slow(period), previous: await slow(previous) } }
  })
  source(`vmalert`, `VMALERT`, [], async (options) => {
    if (!project) throw new Error()
    const alerts = output(await readFiringVmalertAlerts(options))
    return { firingAlertsNow: alerts.filter((alert) => alert.labels.project === project).length }
  })
  source(
    `GlitchTip`,
    `GLITCHTIP`,
    [`ORG`, `PROJECT`],
    async ({ baseUrl, auth }, [organization, project]) => {
      const issues = output(
        await readGlitchTipIssues({ baseUrl, token: auth?.token ?? ``, organization, project }),
      )
      return { unresolvedNow: new Set(issues.map((issue) => issue.id)).size }
    },
  )
  source(`Gatus`, `GATUS`, [], async (options) => {
    const endpoints = output(await readGatusStatuses(options))
    const latest = new Map<string, GatusResult>()
    for (const { key, results } of endpoints) {
      for (const result of results) {
        if (result.timestamp > (latest.get(key)?.timestamp ?? ``)) latest.set(key, result)
      }
    }
    return { failingChecksNow: [...latest.values()].filter((result) => !result.success).length }
  })
  source(
    `Woodpecker`,
    `WOODPECKER`,
    [`REPO_ID`, `BRANCH`],
    async ({ baseUrl, auth }, [repo, branch], period, previous) => {
      if (!branch) throw new Error()
      const pipelines = output(
        await readWoodpeckerPipelines({ baseUrl, token: auth?.token ?? ``, repoId: Number(repo) }),
      )
      const failures = pipelines.filter((p) =>
        p.branch === branch && p.event !== `pull_request` &&
        (p.status === `failure` || p.status === `error`)
      )
      const count = (window: SignalsPeriod) =>
        new Set(
          failures.filter((p) => p.createdAt >= window.from && p.createdAt < window.to).map((p) =>
            p.number
          ),
        ).size
      return { failedPipelines: { current: count(period), previous: count(previous) } }
    },
  )
  if (!sources.length) return null
  return {
    name: `ops`,
    async read(period, previous, fail) {
      const signals: OpsSignals = {}
      const failures: string[] = []
      for (const source of sources) {
        try {
          Object.assign(signals, await source.read(period, previous))
        } catch {
          failures.push(`${source.name} read failed`)
        }
      }
      if (failures.length === sources.length) {
        failures.slice(0, -1).forEach(fail)
        throw new CollectorError(failures.at(-1)!)
      }
      failures.forEach(fail)
      return signals
    },
  }
}
