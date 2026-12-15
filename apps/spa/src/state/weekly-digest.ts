import { WEEKLY_DIGEST_TOKEN_MAX_LENGTH } from "@domain/notifications"
import type { SubscribersFetch } from "./subscribers.ts"

/** What the digest's unsubscribe link ended in; see `DigestUnsubscribeState` for the page. */
export type DigestUnsubscribeResult = "done" | "not-recognised" | "unavailable"

/** Whether `token` is worth posting: the API reads no token longer than this, and none is empty. */
export function digestTokenUsable(token: string): boolean {
  return token !== `` && token.length <= WEEKLY_DIGEST_TOKEN_MAX_LENGTH
}

/** The call behind the weekly digest's unsubscribe page. */
export function createWeeklyDigestApi(
  fetcher: SubscribersFetch = (url, init) => fetch(url, init),
) {
  return {
    /**
     * Turns the digest off for the person a link's token names. The token goes in the form body,
     * not the URL. A 404 is a link nobody recognises; a 503 (links off), any other answer and a
     * network failure are `unavailable`, which a retry may fix.
     */
    async unsubscribe(token: string): Promise<DigestUnsubscribeResult> {
      if (!digestTokenUsable(token)) return `not-recognised`
      try {
        const response = await fetcher(`/api/weekly-digest/unsubscribe`, {
          method: `POST`,
          credentials: `include`,
          body: new URLSearchParams({ token }),
        })
        if (response.status === 404) return `not-recognised`
        if (!response.ok) return `unavailable`
        const body = await response.json() as { state?: unknown }
        return body.state === `done` ? `done` : `unavailable`
      } catch {
        return `unavailable`
      }
    },
  }
}

export const weeklyDigestApi = createWeeklyDigestApi()
