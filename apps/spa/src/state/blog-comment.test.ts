import { expect } from "@std/expect"
import { afterEach, describe, it } from "@std/testing/bdd"
import { BLOG_COMMENT_MAX_LENGTH } from "@domain/blog"
import { guestRefusal, type User } from "@domain/identity"
import { REALTIME_USER_HEADER } from "@spy4x/realtime/operations"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { type Message, messageText } from "@ui/shell/message.ts"
import { createBlogCommentStore } from "./blog-comment.ts"
import { sessionState } from "./session.ts"

const english = (message: Message | null) => messageText(ENGLISH, message)

interface Answer {
  status: number
  body: unknown
  headers?: Record<string, string>
}

const POST = "GET /api/blog/posts/cron-jobs"
const SEND = "POST /api/blog/posts/cron-jobs/comments"
const live = (slug: string, title: string): Answer => ({
  status: 200,
  body: { post: { slug, title }, readNext: [] },
})
const refusal = (status: number, code: string, message = "No."): Answer => ({
  status,
  body: { error: { code, message } },
})
const created: Answer = { status: 201, body: { id: "c1", status: "pending" } }

/** The store of `cron-jobs` over a fake API; a route left out fails as a dead network does. */
function open(routes: Record<string, Answer>) {
  const sent: { call: string; init?: RequestInit }[] = []
  const store = createBlogCommentStore("cron-jobs", (url, init) => {
    const call = `${init?.method ?? "GET"} ${url}`
    sent.push({ call, init })
    const answer = routes[call]
    if (!answer) return Promise.reject(new TypeError("Failed to fetch"))
    const text = typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body)
    return Promise.resolve(new Response(text, { status: answer.status, headers: answer.headers }))
  })
  return { store, sent, routes }
}

/** The store with the post read and `draft` typed, whose send the API answers with `answer`. */
async function ready(answer?: Answer, draft = "Nice post") {
  const page = open({ [POST]: live("cron-jobs", "Cron jobs"), ...(answer && { [SEND]: answer }) })
  await page.store.load()
  page.store.draft.value = draft
  return page
}

const signedOut = sessionState.value
afterEach(() => {
  sessionState.value = signedOut
})

describe("blog comment store: the post", () => {
  it("reads the post's title", async () => {
    const { store } = open({ [POST]: live("cron-jobs", "Cron jobs") })
    expect(store.status.value).toBe("loading")
    await store.load()
    expect(store.status.value).toBe("ready")
    expect(store.post.value).toEqual({ slug: "cron-jobs", title: "Cron jobs" })
  })

  it("carries on at the current address of a post that moved, the send included", async () => {
    const { store, sent } = open({
      [POST]: { status: 200, body: { moved: { language: "en", slug: "crons" } } },
      "GET /api/blog/posts/crons": live("crons", "Cron jobs"),
      "POST /api/blog/posts/crons/comments": created,
    })
    await store.load()
    expect(store.post.value).toEqual({ slug: "crons", title: "Cron jobs" })
    store.draft.value = "Hello"
    await store.send()
    expect(sent.at(-1)?.call).toBe("POST /api/blog/posts/crons/comments")
    expect(store.sent.value).toBe(true)
  })

  it("says a post is gone apart from a read that failed, and a retry can succeed", async () => {
    const gone = open({ [POST]: refusal(404, "not_found") })
    await gone.store.load()
    expect(gone.store.status.value).toBe("gone")

    const page = open({})
    await page.store.load()
    expect(page.store.status.value).toBe("failed")
    page.routes[POST] = refusal(500, "internal")
    await page.store.load()
    expect(page.store.status.value).toBe("failed")
    page.routes[POST] = { status: 200, body: "<html>a hotel's sign-in page</html>" }
    await page.store.load()
    expect(page.store.status.value).toBe("failed")
    page.routes[POST] = live("cron-jobs", "Cron jobs")
    await page.store.load()
    expect(page.store.status.value).toBe("ready")
  })

  it("distinguishes a rate limit on load from a failed connection on retry", async () => {
    const page = open({ [POST]: refusal(429, "rate_limited") })
    await page.store.load()
    expect(page.store.status.value).toBe("limited")
    delete page.routes[POST]
    await page.store.load()
    expect(page.store.status.value).toBe("failed")
  })

  it("keeps the failure up while a retry runs, so the pressed button stays", async () => {
    const page = open({})
    await page.store.load()
    page.routes[POST] = live("cron-jobs", "Cron jobs")
    const retry = page.store.load()
    expect(page.store.status.value).toBe("failed")
    expect(page.store.reading.value).toBe(true)
    await retry
    expect(page.store.status.value).toBe("ready")
    expect(page.store.reading.value).toBe(false)
  })

  it("stops after one move, so two posts naming each other never loop", async () => {
    const { store, sent } = open({
      [POST]: { status: 200, body: { moved: { language: "en", slug: "cron-jobs" } } },
    })
    await store.load()
    expect(store.status.value).toBe("failed")
    expect(sent.length).toBe(2)
  })

  it("asks for the post under an encoded address", async () => {
    const calls: string[] = []
    await createBlogCommentStore("../me?x=1", (url) => {
      calls.push(url)
      return Promise.reject(new TypeError("Failed to fetch"))
    }).load()
    expect(calls).toEqual(["/api/blog/posts/..%2Fme%3Fx%3D1"])
  })
})

describe("blog comment store: the send", () => {
  it("sends the trimmed text once however often Send is pressed, as the page's user", async () => {
    sessionState.value = { ...signedOut, user: { id: 7 } as User }
    const { store, sent } = await ready(created, "  Nice post\n")
    const first = store.send()
    expect(store.sending.value).toBe(true)
    await Promise.all([first, store.send(), store.send()])

    const posts = sent.filter(({ call }) => call === SEND)
    expect(posts.length).toBe(1)
    expect(JSON.parse(posts[0].init?.body as string)).toEqual({ body: "Nice post" })
    const headers = new Headers(posts[0].init?.headers)
    expect(headers.get("content-type")).toBe("application/json")
    expect(headers.get(REALTIME_USER_HEADER)).toBe("7")
    expect(store.sent.value).toBe(true)
    expect(store.sending.value).toBe(false)
  })

  it("refuses an empty and a too long comment on the field, before any request", async () => {
    const { store, sent } = await ready(created, "  \n ")
    await store.send()
    expect(english(store.fieldError.value)).toBe("Fill this in.")
    store.draft.value = "😀".repeat(BLOG_COMMENT_MAX_LENGTH + 1)
    await store.send()
    expect(english(store.fieldError.value)).toBe("Use at most 2,000 characters.")
    expect(sent.some(({ call }) => call === SEND)).toBe(false)

    // Counted as the API counts: a comment of 2000 emoji is allowed.
    store.draft.value = "😀".repeat(BLOG_COMMENT_MAX_LENGTH)
    await store.send()
    expect(store.fieldError.value).toBe(null)
    expect(store.sent.value).toBe(true)
  })

  for (
    const [name, headers, words] of [
      ["rounds the wait up", { "retry-after": "61" }, "Try again in 2 minutes."],
      ["never says zero minutes", { "retry-after": "0" }, "Try again in 1 minute."],
      ["says ten minutes with no Retry-After", {}, "Try again in 10 minutes."],
      ["says ten minutes with a bad one", { "retry-after": "soon" }, "Try again in 10 minutes."],
      [
        "says ten minutes with one past the limit's own window",
        { "retry-after": "86400" },
        "Try again in 10 minutes.",
      ],
    ] as [string, Record<string, string>, string][]
  ) {
    it(`names the wait after too many comments: ${name}`, async () => {
      const { store } = await ready({ ...refusal(429, "rate_limited"), headers })
      await store.send()
      expect(english(store.formError.value)).toContain(words)
      expect(store.draft.value).toBe("Nice post")
      expect(store.sent.value).toBe(false)
    })
  }

  it("keeps the draft on every refusal and says which one it was", async () => {
    const said = async (answer?: Answer) => {
      const { store } = await ready(answer)
      await store.send()
      expect(store.draft.value).toBe("Nice post")
      expect(store.sent.value).toBe(false)
      expect(store.sending.value).toBe(false)
      return english(store.formError.value)
    }
    expect(await said(refusal(404, "not_found"))).toBe("This post is not there any more.")
    expect(await said()).toBe("Can't reach the server. Try again.")
    expect(await said({ status: 502, body: "<html>Bad gateway</html>" })).toBe(
      "Can't reach the server. Try again.",
    )
    // Only a 201 says the comment is stored.
    expect(await said({ status: 200, body: "<html>a hotel's sign-in page</html>" })).toBe(
      "Can't reach the server. Try again.",
    )
    // Any other refusal is the catalog's sentence for its code.
    const { store } = await ready(refusal(500, "internal", "raw server text"))
    await store.send()
    expect(english(store.formError.value)).toBe(ENGLISH.t("Code.internal"))
  })

  it("puts a refusal the API ties to the text on the field", async () => {
    const { store } = await ready({
      status: 400,
      body: {
        error: {
          code: "bad_request",
          message: "No.",
          fields: { body: { code: "maxLength", message: "Too long", values: { rule: 2000 } } },
        },
      },
    })
    await store.send()
    expect(english(store.fieldError.value)).toBe("Use at most 2,000 characters.")
    expect(store.formError.value).toBe(null)
    expect(store.draft.value).toBe("Nice post")
  })

  it("names a guest's refusal on Send, and keeps the draft", async () => {
    const { store } = await ready({ status: 403, body: guestRefusal("comment") })
    await store.send()
    expect(store.guestRefused.value).toBe(true)
    expect(store.formError.value).toBe(null)
    expect(store.draft.value).toBe("Nice post")
  })

  it("drops the last refusal when the next send starts", async () => {
    const page = await ready(refusal(404, "not_found"))
    await page.store.send()
    page.routes[SEND] = created
    await page.store.send()
    expect(page.store.formError.value).toBe(null)
    expect(page.store.sent.value).toBe(true)
  })
})
