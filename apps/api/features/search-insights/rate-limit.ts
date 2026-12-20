import { type Clock, createStoreLimiter, type RateLimitStore } from "@spy4x/platform/rate-limit"

/** Search events one person may send per {@link SEARCH_EVENT_WINDOW_MS}, from every device. */
export const SEARCH_EVENTS_PER_USER = 30

/** The window of the search event limit: one minute. */
export const SEARCH_EVENT_WINDOW_MS = 60_000

/** What the search event limit is built from. */
export interface SearchEventLimitSettings {
  /** Builds the store of one limiter; `name` is its key prefix. */
  store: (name: string) => RateLimitStore
  /** Injected by tests. */
  clock?: Clock
}

/**
 * Builds the per-person budget of search events: `true` while the person may send another. The
 * palette sends one event per session, so 30 a minute is far above a person and stops a script.
 *
 * It fails open: when the store is down the event is counted. The counts are analytics and hold no
 * one's data, so a missing limit costs a few rows' increments, and an outage of the store must not
 * turn the route into an error.
 */
export function createSearchEventLimit(
  settings: SearchEventLimitSettings,
): (userId: number) => Promise<boolean> {
  const limiter = createStoreLimiter(settings.store(`ratelimit-search-event`), {
    windowMs: SEARCH_EVENT_WINDOW_MS,
    limit: SEARCH_EVENTS_PER_USER,
    clock: settings.clock,
  })
  return async (userId) => {
    try {
      return (await limiter.check(`user:${userId}`)).allowed
    } catch {
      return true
    }
  }
}
