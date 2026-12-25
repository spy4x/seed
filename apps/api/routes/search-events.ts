import { Hono } from "hono"
import { type } from "arktype"
import { foldSearchQuery, type SearchEvent, searchEventSchema } from "@domain/search-insights"
import { createSameOriginMutationGuard } from "@spy4x/server/http/same-origin"
import type { APIContext } from "../_types.ts"
import { errorResponse, validationResponse } from "../services/error-response.ts"
import { readFeatureJson } from "../services/json-body.ts"

export interface SearchEventsRouteDependencies {
  /** `SEARCH_INSIGHTS` (`isSearchInsightsOn`): off, the route is not mounted and answers 404. */
  on: boolean
  /** Adds the session to today's row of the folded query. */
  record(query: string, event: SearchEvent): Promise<void>
  /** `false` once the person has sent too many events this minute. */
  allow(userId: number): Promise<boolean>
  /** The origin the browser sends; see `GroupsRouteDependencies.expectedOrigin`. */
  expectedOrigin?: string
}

/**
 * `POST /api/search-events`, mounted at `/search-events` (docs/search-insights.md): the palette
 * reports one session of a signed-in person, which is added to the day's count of its folded query.
 * Nothing about the person is kept. It answers 204 for a query that is not stored (too short,
 * e-mail-like, phone-like or holding six digits in a row) and for a person over their budget, since
 * the palette must never show an error for analytics; 400 for a body that is not an event.
 */
export function createSearchEventsRoute(deps: SearchEventsRouteDependencies): Hono<APIContext> {
  const app = new Hono<APIContext>()
  if (!deps.on) return app
  const requireSameOrigin = createSameOriginMutationGuard<APIContext>({
    expectedOrigin: deps.expectedOrigin,
    onReject: (c) =>
      errorResponse(c, `forbidden`, {
        message: `Mutation origin check failed`,
        reason: `REQUEST_ORIGIN_INVALID`,
      }),
  })
  return app.post("/", requireSameOrigin, async (c) => {
    const auth = c.get("auth")
    if (!auth) return errorResponse(c, `unauthorized`, { message: `Missing session` })
    let body: unknown
    try {
      body = await readFeatureJson(c, (message) => new Error(message))
    } catch (error) {
      return errorResponse(c, `bad_request`, { message: (error as Error).message })
    }
    const event = searchEventSchema(body)
    if (event instanceof type.errors) return validationResponse(c, event)
    const query = foldSearchQuery(event.query)
    if (query !== null && await deps.allow(auth.user.id)) await deps.record(query, event)
    return c.body(null, 204)
  })
}
