import { Hono, type MiddlewareHandler } from "hono"
import {
  type AdminSearchInsightsReport,
  type AdminSearchInsightsResponse,
  type SearchInsightsPeriod,
  searchInsightsPeriod,
} from "@domain/search-insights"
import { readSearchInsights } from "@server/search-insights/admin-search.ts"
import type { APIContext } from "../../_types.ts"
import type { AdminApiModule } from "./module.ts"

/** What the Search insights route calls. */
export interface AdminSearchInsightsRouteDependencies {
  limit: MiddlewareHandler<APIContext>
  /** Whether `SEARCH_INSIGHTS` is on for this server. */
  on: boolean
  read(days: SearchInsightsPeriod): Promise<AdminSearchInsightsReport>
}

/**
 * `GET /search-insights?days=7|30|90` answers {@link AdminSearchInsightsResponse}:
 * `{ state: "off" }` when `SEARCH_INSIGHTS=false`, otherwise `{ state: "ready", ...report }`
 * for the requested period (defaulting to 30 days for missing or invalid values).
 */
export function createAdminSearchInsightsRoutes(
  dependencies: AdminSearchInsightsRouteDependencies,
): Hono<APIContext> {
  return new Hono<APIContext>().get(`/search-insights`, dependencies.limit, async (c) => {
    if (!dependencies.on) {
      return c.json<AdminSearchInsightsResponse>({ state: `off` })
    }
    const days = searchInsightsPeriod(c.req.query(`days`))
    const report = await dependencies.read(days)
    return c.json<AdminSearchInsightsResponse>({ state: `ready`, ...report })
  })
}

/**
 * The Search insights module: aggregated palette searches, zero-result queries and picked
 * positions. Always on, like Stats, so the screen can explain `SEARCH_INSIGHTS=false`.
 */
export const searchAdminModule: AdminApiModule = {
  id: `search`,
  routes: ({ sql, limit, searchInsights = true }) =>
    createAdminSearchInsightsRoutes({
      limit,
      on: searchInsights,
      read: (days) => readSearchInsights(sql, days),
    }),
}
