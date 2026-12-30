import { expect } from "@std/expect"
import { afterEach, beforeEach, describe, it } from "@std/testing/bdd"
import { type Stub, stub } from "@std/testing/mock"
import { FakeTime } from "@std/testing/time"
import { BOT_CHECK_FIELD } from "@domain/identity"
import { startPassedBotCheck } from "./bot-check-testing.ts"
import {
  createSubscribersApi,
  createSubscribeSender,
  type SubscribersFetch,
} from "./subscribers.ts"

/** A fake API that answers every call with `answer` and records each request. */
function harness(answer: (path: string) => Response | Promise<Response>) {
  const calls: { url: string; method: string; body: string | null }[] = []
  const fetch: SubscribersFetch = async (url, init) => {
    const request = new Request(new URL(url, "http://app.localhost"), init)
    const parsed = new URL(request.url)
    calls.push({
      url: parsed.pathname + parsed.search,
      method: request.method,
      body: init?.body === undefined ? null : await request.text(),
    })
    return answer(parsed.pathname)
  }
  return { api: createSubscribersApi(fetch), calls }
}

const issued = (ticket: string) => Response.json({ ticket })
const refusedWith = (reason: string) =>
  Response.json({ error: { code: "bad_request", message: "No.", reason } }, { status: 400 })
const NOT_READY = "This form wasn't ready, so nothing was sent. Wait a few seconds, then try again."

/**
 * A subscribe form opened over a fake API: each ticket request gets the next of `tickets`, each
 * post the next of `posts`, and the last of each repeats.
 */
function openForm(
  tickets: (() => Response | Promise<Response>)[],
  posts: (() => Response)[] = [() => Response.json({}, { status: 202 })],
) {
  let [asked, posted] = [0, 0]
  const { api, calls } = harness((path) =>
    path === "/api/subscribers/ticket"
      ? tickets[Math.min(asked++, tickets.length - 1)]()
      : posts[Math.min(posted++, posts.length - 1)]()
  )
  const send = createSubscribeSender(api)
  return {
    send: () => send("ann@example.com", "news", ""),
    /** The ticket of every post so far. */
    posted: () =>
      calls.filter((call) => call.method === "POST").map((call) => JSON.parse(call.body!).ticket),
  }
}

describe("the subscribe form's send", () => {
  let time: FakeTime
  let now: Stub
  beforeEach(() => {
    time = new FakeTime()
    // The fake timers leave `performance.now` alone.
    now = stub(performance, "now", () => Date.now())
  })
  afterEach(() => {
    now.restore()
    time.restore()
  })

  it("posts at once with a ticket that arrived over two seconds ago", async () => {
    const form = openForm([() => issued("first")])
    await time.tickAsync(2_500)

    const result = form.send()
    await time.tickAsync(0)

    expect(form.posted()).toEqual(["first"])
    expect(await result).toEqual({ ok: true })
  })

  it("holds a younger ticket until it is two seconds old, then posts once", async () => {
    const form = openForm([() => issued("first")])
    await time.tickAsync(500)

    const result = form.send()
    await time.tickAsync(1_499)
    expect(form.posted()).toEqual([])
    await time.tickAsync(1)
    // The fake API reads a post's body a turn after it is sent.
    await time.tickAsync(0)

    expect(form.posted()).toEqual(["first"])
    expect(await result).toEqual({ ok: true })
  })

  it("waits for a ticket still being fetched and ages it from its arrival", async () => {
    const slow = Promise.withResolvers<Response>()
    const form = openForm([() => slow.promise])

    const result = form.send()
    await time.tickAsync(3_000)
    slow.resolve(issued("late"))
    await time.tickAsync(0)
    await time.tickAsync(1_999)
    expect(form.posted()).toEqual([])
    await time.tickAsync(1)
    await time.tickAsync(0)

    expect(form.posted()).toEqual(["late"])
    expect(await result).toEqual({ ok: true })
  })

  it("fetches a ticket again on the press when the fetch failed as the form opened", async () => {
    const form = openForm([() => Response.json({}, { status: 503 }), () => issued("second")])
    await time.tickAsync(10_000)

    const result = form.send()
    await time.tickAsync(0)
    await time.tickAsync(1_999)
    expect(form.posted()).toEqual([])
    await time.tickAsync(1)
    await time.tickAsync(0)

    expect(form.posted()).toEqual(["second"])
    expect(await result).toEqual({ ok: true })
  })

  it("posts nothing while no ticket can be fetched, says so, and asks again on the next press", async () => {
    const fail = () => Promise.reject(new TypeError("offline"))
    const form = openForm([fail, fail, () => issued("third")])
    await time.tickAsync(0)

    const failed = form.send()
    await time.tickAsync(5_000)
    expect(await failed).toMatchObject({ ok: false, error: NOT_READY })
    expect(form.posted()).toEqual([])

    const retried = form.send()
    await time.tickAsync(2_000)
    expect(await retried).toEqual({ ok: true })
    expect(form.posted()).toEqual(["third"])
  })

  it("drops a refused ticket, so the next press sends a new one", async () => {
    const form = openForm(
      [() => issued("first"), () => issued("second")],
      [() => refusedWith("SUBSCRIBE_TICKET_REFUSED"), () => Response.json({}, { status: 202 })],
    )
    await time.tickAsync(2_000)

    const refused = form.send()
    await time.tickAsync(0)
    expect(await refused).toMatchObject({ ok: false, error: NOT_READY })
    const retried = form.send()
    await time.tickAsync(2_000)

    expect(await retried).toEqual({ ok: true })
    expect(form.posted()).toEqual(["first", "second"])
  })

  it("keeps the ticket after another refusal", async () => {
    const form = openForm(
      [() => issued("first"), () => issued("second")],
      [() => refusedWith("validation"), () => Response.json({}, { status: 202 })],
    )
    await time.tickAsync(2_000)

    const refused = form.send()
    await time.tickAsync(0)
    expect((await refused).ok).toBe(false)
    const retried = form.send()
    // Long enough for a new ticket to age, so a wrongly dropped one shows as a second ticket.
    await time.tickAsync(2_000)

    expect(await retried).toEqual({ ok: true })
    expect(form.posted()).toEqual(["first", "first"])
  })
})

describe("subscribers api", () => {
  it("sends the bot check's token with a subscription, once", async () => {
    const stop = startPassedBotCheck("token-1")
    try {
      const { api, calls } = harness(() => Response.json({ success: true }))

      await api.subscribe("ann@example.com", "news", "", null)
      await api.subscribe("ann@example.com", "news", "", null)

      expect(calls.map((call) => JSON.parse(call.body!)[BOT_CHECK_FIELD])).toEqual(["token-1", ""])
    } finally {
      stop()
    }
  })

  it("reads a refused confirm link's state from the reason of its 400", async () => {
    const { api } = harness(() =>
      Response.json(
        { error: { code: "bad_request", message: "This link has expired.", reason: "expired" } },
        { status: 400 },
      )
    )

    expect(await api.previewConfirm("news", "t")).toEqual({ state: "expired" })
  })

  it("keeps the address a link previews, for the page to show", async () => {
    const { api } = harness(() => Response.json({ state: "confirm", email: "ada@example.com" }))

    expect(await api.previewUnsubscribe("news", "t"))
      .toEqual({ state: "confirm", email: "ada@example.com" })
  })

  it("reads a state it does not know, a body that is not JSON and a network failure as error", async () => {
    const limited = harness(() =>
      Response.json(
        { error: { code: "rate_limited", message: "Too many tries.", reason: "limited" } },
        { status: 429 },
      )
    )
    const broken = harness(() => new Response("<html>", { status: 502 }))
    const offline = harness(() => Promise.reject(new TypeError("Failed to fetch")))

    expect(await limited.api.unsubscribe("news", "t")).toEqual({ state: "error" })
    expect(await broken.api.confirm("news", "t")).toEqual({ state: "error" })
    expect(await offline.api.previewConfirm("news", "t")).toEqual({ state: "error" })
  })

  it("sends the unsubscribe token in the form body, never in the address", async () => {
    const { api, calls } = harness(() => Response.json({ state: "done" }))

    expect(await api.unsubscribe("news", "secret-token")).toEqual({ state: "done" })

    expect(calls).toEqual([
      { url: "/api/subscribers/unsubscribe?list=news", method: "POST", body: "token=secret-token" },
    ])
  })

  it("passes on the API's message when it refuses a subscribe", async () => {
    const { api } = harness(() =>
      Response.json(
        { error: { code: "bad_request", message: "Enter a valid e-mail address" } },
        { status: 400 },
      )
    )

    expect(await api.subscribe("nope", "news", "", null))
      .toEqual({
        ok: false,
        error: "Enter a valid e-mail address",
        refusal: { code: "bad_request", message: "Enter a valid e-mail address" },
      })
  })

  it("sends the form's ticket with a subscribe, and none when the page has none", async () => {
    const { api, calls } = harness(() => Response.json({}, { status: 202 }))

    expect(await api.subscribe("ada@example.com", "news", "", "signed-ticket")).toEqual({
      ok: true,
    })
    await api.subscribe("ada@example.com", "news", "", null)

    const bodies = calls.map((call) => JSON.parse(call.body ?? "null"))
    expect(bodies[0].ticket).toBe("signed-ticket")
    expect("ticket" in bodies[1]).toBe(false)
  })

  it("gets a form ticket from the API, and none when the API gives none", async () => {
    const issued = harness(() => Response.json({ ticket: "signed-ticket" }))
    expect(await issued.api.ticket()).toBe("signed-ticket")
    expect(issued.calls).toEqual([{ url: "/api/subscribers/ticket", method: "GET", body: null }])

    const failures = [
      () => Response.json({ error: { code: "internal", message: "off" } }, { status: 503 }),
      () => new Response("not json"),
      () => Promise.reject(new TypeError("offline")),
    ]
    for (const answer of failures) {
      expect(await harness(answer).api.ticket()).toBeNull()
    }
  })
})
