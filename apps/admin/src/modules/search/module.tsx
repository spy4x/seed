import type { JSX } from "preact"
import { useEffect, useMemo } from "preact/hooks"
import { useSearch } from "wouter-preact"
import { IconLens } from "@spy4x/preact-icons"
import {
  SEARCH_INSIGHTS_DEFAULT_PERIOD,
  type SearchInsightsPeriod,
  searchInsightsPeriod,
} from "@domain/search-insights"
import { ADMIN_SEARCH_PATH, AdminSearchScreen } from "@ui/admin/search-screen.tsx"
import type { AdminContext, AdminModule } from "../types.ts"
import { createSearchInsightsState, type SearchInsightsModuleState } from "./state.ts"

/** One state per signed-in session, so revisiting shows the last numbers immediately. */
const states = new WeakMap<AdminContext, SearchInsightsModuleState>()

function searchInsightsState(context: AdminContext): SearchInsightsModuleState {
  let state = states.get(context)
  if (!state) {
    state = createSearchInsightsState(context.request)
    states.set(context, state)
  }
  return state
}

/** The address of a period; the default 30-day period stays out of the URL. */
function searchHref(days: SearchInsightsPeriod): string {
  return days === SEARCH_INSIGHTS_DEFAULT_PERIOD
    ? ADMIN_SEARCH_PATH
    : `${ADMIN_SEARCH_PATH}?days=${days}`
}

/** The Search insights page. The period lives in the URL query string. */
function SearchInsightsView({ context }: { context: AdminContext }): JSX.Element {
  const state = searchInsightsState(context)
  const search = useSearch()
  const params = useMemo(() => new URLSearchParams(search), [search])
  const days = searchInsightsPeriod(params.get(`days`))
  useEffect(() => {
    state.load(days)
  }, [state, days])
  const { response, pending, error } = state.insights.value
  return (
    <AdminSearchScreen
      days={days}
      response={response}
      pending={pending}
      error={error}
      onPeriod={(next) => context.navigate(searchHref(next))}
      onRefresh={() => state.load(days)}
    />
  )
}

/** Aggregated palette search insights: zero-result queries, top searches, and picked positions. */
export const searchModule: AdminModule = {
  id: `search`,
  nav: { name: `AdminNav.search`, href: ADMIN_SEARCH_PATH, Icon: IconLens },
  routes: [{ path: ADMIN_SEARCH_PATH, View: SearchInsightsView }],
}
