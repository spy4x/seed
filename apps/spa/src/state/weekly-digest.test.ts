import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { WEEKLY_DIGEST_TOKEN_MAX_LENGTH } from "@domain/notifications"
import { createWeeklyDigestApi, digestTokenUsable } from "./weekly-digest.ts"
import type { SubscribersFetch } from "./subscribers.ts"

/** A fake API that answers every call with `answer` and records each request. */
function harness(answer: () => Response | Promise<Response>) {
  const calls: { url: string; method: string; body: string }[] = []
  const fetch: SubscribersFetch = async (url, init) => {
    const request = new Request(new URL(url, "http://app.localhost"), init)
    const parsed = new URL(request.url)
    calls.push({
      url: parsed.pathname + parsed.search,
      method: request.method,
      body: await request.text(),
    })
    return answer()
  }
  return { api: createWeeklyDigestApi(fetch), calls }
}

describe("weekly digest api", () => {
  it("posts the token in the form body, never in the URL", async () => {
    const { api, calls } = harness(() => Response.json({ state: "done" }))

    expect(await api.unsubscribe("a.b/c")).toBe("done")

    expect(calls).toEqual([{
      url: "/api/weekly-digest/unsubscribe",
      method: "POST",
      body: "token=a.b%2Fc",
    }])
  })

  it("reads a 404 as not recognised", async () => {
    const { api } = harness(() =>
      Response.json(
        { error: { code: "not_found", message: "No.", reason: "not-recognised" } },
        { status: 404 },
      )
    )

    expect(await api.unsubscribe("t")).toBe("not-recognised")
  })

  it("reads a 503 as unavailable", async () => {
    const { api } = harness(() => new Response("off", { status: 503 }))

    expect(await api.unsubscribe("t")).toBe("unavailable")
  })

  it("reads a network failure as unavailable", async () => {
    const { api } = harness(() => Promise.reject(new TypeError("offline")))

    expect(await api.unsubscribe("t")).toBe("unavailable")
  })

  it("reads a 200 without the done state as unavailable", async () => {
    const { api } = harness(() => Response.json({ state: "other" }))

    expect(await api.unsubscribe("t")).toBe("unavailable")
  })

  it("does not post a token longer than the API reads", async () => {
    const { api, calls } = harness(() => Response.json({ state: "done" }))

    expect(await api.unsubscribe("x".repeat(WEEKLY_DIGEST_TOKEN_MAX_LENGTH + 1)))
      .toBe("not-recognised")
    expect(await api.unsubscribe("")).toBe("not-recognised")
    expect(calls).toHaveLength(0)
  })

  it("accepts a token of exactly the longest length", () => {
    expect(digestTokenUsable("x".repeat(WEEKLY_DIGEST_TOKEN_MAX_LENGTH))).toBe(true)
    expect(digestTokenUsable("x".repeat(WEEKLY_DIGEST_TOKEN_MAX_LENGTH + 1))).toBe(false)
    expect(digestTokenUsable("")).toBe(false)
  })
})
