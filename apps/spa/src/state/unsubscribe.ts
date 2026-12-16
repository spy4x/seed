import { publicFetch, type SubscribersFetch } from "./subscribers.ts"

/** What an e-mail's unsubscribe link ended in; see `EmailUnsubscribeState` for the page. */
export type UnsubscribeResult = "done" | "not-recognised" | "unavailable"

/** The call behind one kind of e-mail's unsubscribe page: its API `path` and its token's cap. */
export function createUnsubscribeApi(
  { path, maxLength }: { path: string; maxLength: number },
  fetcher: SubscribersFetch = publicFetch,
) {
  /** Whether `token` is worth posting: not empty and no longer than the API reads (`maxLength`). */
  const usable = (token: string): boolean => token !== `` && token.length <= maxLength
  return {
    usable,
    /**
     * Turns the e-mail off for the person a link's token names. The token goes in the form body,
     * not the URL. A 404 is a link nobody recognises; a 503 (links off), any other answer and a
     * network failure are `unavailable`, which a retry may fix.
     */
    async unsubscribe(token: string): Promise<UnsubscribeResult> {
      if (!usable(token)) return `not-recognised`
      try {
        const response = await fetcher(path, {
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
