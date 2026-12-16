import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createUnsubscribeApi } from "./unsubscribe.ts"
import type { SubscribersFetch } from "./subscribers.ts"

const path = "/api/example/unsubscribe"
const maxLength = 10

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
  return { api: createUnsubscribeApi({ path, maxLength }, fetch), calls }
}

describe("unsubscribe api", () => {
  it("finds an empty token unusable", () => {
    expect(harness(() => Response.json({})).api.usable("")).toBe(false)
  })

  it("finds a token of the longest length usable", () => {
    expect(harness(() => Response.json({})).api.usable("a".repeat(maxLength))).toBe(true)
  })

  it("finds a token one over the longest length unusable", () => {
    expect(harness(() => Response.json({})).api.usable("a".repeat(maxLength + 1))).toBe(false)
  })

  it("answers not recognised for an unusable token without a request", async () => {
    const { api, calls } = harness(() => Response.json({ state: "done" }))

    expect(await api.unsubscribe("")).toBe("not-recognised")
    expect(await api.unsubscribe("a".repeat(maxLength + 1))).toBe("not-recognised")
    expect(calls).toEqual([])
  })

  it("posts the token in the form body, never in the URL, to the configured path", async () => {
    const { api, calls } = harness(() => Response.json({ state: "done" }))

    expect(await api.unsubscribe("a.b/c")).toBe("done")

    expect(calls).toEqual([{ url: path, method: "POST", body: "token=a.b%2Fc" }])
  })

  it("reads a 200 without the done state as unavailable", async () => {
    const { api } = harness(() => Response.json({ state: "other" }))

    expect(await api.unsubscribe("t")).toBe("unavailable")
  })

  it("reads a 404 as not recognised", async () => {
    const { api } = harness(() => new Response("no", { status: 404 }))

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
})
