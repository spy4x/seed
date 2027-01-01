import { signal } from "@preact/signals"
import { createReadGuard } from "@spy4x/preact-signals/guarded-read"
import type { AdminSearchInsightsResponse, SearchInsightsPeriod } from "@domain/search-insights"
import type { AdminFetch } from "../../state.ts"

/** What the Search insights page shows: the last answer, kept while the next one loads. */
export interface SearchInsightsState {
  response: AdminSearchInsightsResponse | null
  pending: boolean
  error: string | null
}

/** The API path for a period read. */
export function searchInsightsPath(days: SearchInsightsPeriod): string {
  return `/api/admin/search-insights?days=${days}`
}

/**
 * State for the Search insights module. Keeps the previous answer visible (dimmed by `pending`)
 * while reloading, and drops stale out-of-order responses using `createReadGuard`.
 */
export function createSearchInsightsState(request: AdminFetch) {
  const insights = signal<SearchInsightsState>({ response: null, pending: false, error: null })
  const readGuard = createReadGuard()

  return {
    insights,

    async load(days: SearchInsightsPeriod): Promise<void> {
      const isCurrent = readGuard.start()
      insights.value = { ...insights.value, pending: true, error: null }
      const result = await request<AdminSearchInsightsResponse>(searchInsightsPath(days))
      if (!isCurrent()) return
      insights.value = result.ok
        ? { response: result.data, pending: false, error: null }
        : { ...insights.value, pending: false, error: result.error.message }
    },
  }
}

export type SearchInsightsModuleState = ReturnType<typeof createSearchInsightsState>
