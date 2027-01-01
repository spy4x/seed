import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { AdminStatsResponse, WebsiteStatsPeriod } from "@domain/identity"
import type { AdminFetch } from "../../state.ts"

/** What the Stats page shows: the last answer, kept while the next one loads. */
export interface StatsState {
  response: AdminStatsResponse | null
  pending: boolean
  error: string | null
}

/** One read of the Stats screen: its period, its chart's source and whether it skips the cache. */
export interface StatsQuery {
  days: WebsiteStatsPeriod
  source: string | null
  fresh?: boolean
}

/** The API path of `query`. */
export function statsPath({ days, source, fresh }: StatsQuery): string {
  const params = new URLSearchParams({ days: String(days) })
  if (source) params.set(`source`, source)
  if (fresh) params.set(`fresh`, `1`)
  return `/api/admin/website-stats?${params}`
}

/**
 * Whether the address names a source the server does not know: the read for `source` settled
 * without an error, and its report has no source, as the server answers for an unknown slug.
 */
export function unknownSource(
  source: string | null,
  { response, pending, error }: StatsState,
): boolean {
  return source !== null && !pending && error === null && response?.state === `ready` &&
    response.report.source === null
}

/**
 * The Stats module's state. A new read keeps the old numbers on screen, dimmed by `pending`, so a
 * period switch never blanks the page; an answer to a read that a later one replaced is dropped.
 */
export function createStatsState(request: AdminFetch) {
  const stats = signal<StatsState>({ response: null, pending: false, error: null })
  const readGuard = createReadGuard()

  return {
    stats,

    async load(query: StatsQuery): Promise<void> {
      const isCurrent = readGuard.start()
      stats.value = { ...stats.value, pending: true, error: null }
      const result = await request<AdminStatsResponse>(statsPath(query))
      if (!isCurrent()) return
      stats.value = result.ok
        ? { response: result.data, pending: false, error: null }
        : { ...stats.value, pending: false, error: result.error.message }
    },
  }
}

export type StatsModuleState = ReturnType<typeof createStatsState>
