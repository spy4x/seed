/** `/blog/:slug/comment` as the app wires it, in a browser DOM (happy-dom), over a fake API. */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import type { User } from "@domain/identity"
import { createBlogCommentStore } from "../state/blog-comment.ts"
import { siteOrigin } from "../state/demo.ts"
import { leaveGuard } from "../state/leave.ts"
import { sessionState } from "../state/session.ts"
import { BlogCommentView } from "./BlogCommentView.tsx"

const window = new Window({ url: "http://app.localhost/blog/crons/comment" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
  window: globalThis.window,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    location: window.location,
    window,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

const signedOut = sessionState.value
let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
  siteOrigin.value = null
  sessionState.value = signedOut
  await act(() => {
    window.dispatchEvent(new window.Event("online"))
  })
})

/** The page of a post that moved from `crons` to `cron-jobs`; `sent` collects the comments. */
async function page() {
  const sent: string[] = []
  const answers: Record<string, unknown> = {
    "/api/blog/posts/crons": { moved: { language: "en", slug: "cron-jobs" } },
    "/api/blog/posts/cron-jobs": { post: { slug: "cron-jobs", title: "Cron jobs" } },
  }
  const store = createBlogCommentStore("crons", (url, init) => {
    if (init?.method !== "POST") {
      const answer = answers[url]
      return Promise.resolve(answer instanceof Response ? answer : Response.json(answer))
    }
    sent.push(url)
    return Promise.resolve(Response.json({ comment: { status: "pending" } }, { status: 201 }))
  })
  const location = memoryLocation({ path: "/blog/crons/comment", record: true })
  root = document.createElement("div")
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={location.hook}>
        <BlogCommentView slug="crons" store={store} />
      </Router>,
      root!,
    )
  )
  // The page reads the post on its own.
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
  return { store, sent, location, answers }
}

const query = (name: string) => document.querySelector<HTMLElement>(`[data-e2e=${name}]`)

async function write(text: string): Promise<void> {
  const field = query("blog-comment-body") as HTMLTextAreaElement
  field.value = text
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function writeAndSend(text: string): Promise<void> {
  await write(text)
  const field = query("blog-comment-body")!
  await act(async () => {
    field.closest("form")!.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Whether closing the tab now would ask first. */
function asksBeforeLeaving(): boolean {
  const event = new Event("beforeunload", { cancelable: true })
  globalThis.dispatchEvent(event)
  return event.defaultPrevented
}

describe("BlogCommentView", () => {
  it("sends the comment to the post's current address and links back to it on the website", async () => {
    siteOrigin.value = "https://example.com"
    const { sent } = await page()
    expect(asksBeforeLeaving()).toBe(false)
    await writeAndSend("Nice post")

    expect(sent).toEqual(["/api/blog/posts/cron-jobs/comments"])
    expect(query("blog-comment-sent")).not.toBe(null)
    expect(query("blog-comment-back")?.getAttribute("href")).toBe(
      "https://example.com/blog/cron-jobs",
    )
    expect(asksBeforeLeaving()).toBe(false)
  })

  it("sends nothing while offline, says why, keeps the text and guards it", async () => {
    const { sent, store } = await page()
    await act(() => {
      window.dispatchEvent(new window.Event("offline"))
    })
    await writeAndSend("Nice post")

    expect(sent).toEqual([])
    expect(document.body.textContent?.match(/You need a connection/g)?.length).toBe(1)
    expect(document.activeElement === query("blog-comment-offline")).toBe(true)
    expect(store.draft.value).toBe("Nice post")
    expect(asksBeforeLeaving()).toBe(true)
  })

  it("keeps focus in the draft on a second network drop after an offline Send", async () => {
    await page()
    await act(() => {
      window.dispatchEvent(new window.Event("offline"))
    })
    await writeAndSend("Nice post")
    await act(() => {
      window.dispatchEvent(new window.Event("online"))
    })
    const field = query("blog-comment-body")!
    field.focus()
    await act(() => {
      window.dispatchEvent(new window.Event("offline"))
    })
    expect(document.activeElement === field).toBe(true)
  })

  it("clears the length error as soon as the writer edits the draft", async () => {
    await page()
    await writeAndSend("a".repeat(2001))
    const field = query("blog-comment-body")!
    expect(field.getAttribute("aria-invalid")).toBe("true")
    await write("a".repeat(1900))
    expect(field.getAttribute("aria-invalid")).not.toBe("true")
  })

  it("links a missing post to the blog only when the website address is known", async () => {
    const { store, answers } = await page()
    answers["/api/blog/posts/crons"] = new Response(null, { status: 404 })
    await act(() => store.load())
    const gone = query("blog-comment-gone")!
    expect(gone.querySelector("a")).toBe(null)
    await act(() => {
      siteOrigin.value = "https://example.com"
    })
    expect(gone.querySelector("a")?.href).toBe("https://example.com/blog")
    expect(gone.textContent).toContain("Go to the blog")
  })

  it("explains a rate limit on the redirected read and offers a retry", async () => {
    const { store, answers } = await page()
    answers["/api/blog/posts/cron-jobs"] = new Response(null, { status: 429 })
    await act(() => store.load())
    expect(query("blog-comment-failed")?.textContent).toContain(
      "Too many requests. Wait a moment and try again.",
    )
    expect(query("blog-comment-retry")).not.toBe(null)
  })

  it("reads the post again on Try again, busy meanwhile, then moves focus to the field", async () => {
    const { store, answers } = await page()
    const moved = answers["/api/blog/posts/crons"]
    answers["/api/blog/posts/crons"] = {}
    await act(() => store.load())
    const button = query("blog-comment-retry")!
    button.focus()
    await act(() => {
      store.reading.value = true
    })
    expect(button.getAttribute("aria-busy")).toBe("true")
    await act(() => {
      store.reading.value = false
    })

    answers["/api/blog/posts/crons"] = moved
    await act(async () => {
      button.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(document.activeElement === query("blog-comment-body")).toBe(true)
  })

  it("asks before a shortcut or the palette leaves an unsent comment, and not after Send", async () => {
    const { store, location } = await page()
    // The shell's shortcuts and palette navigate through this shared guard.
    const leave = () => act(() => leaveGuard.navigate(() => location.navigate("/profile")))
    await act(() => {
      store.draft.value = "Nice post"
    })
    await leave()
    expect(location.history).toEqual(["/blog/crons/comment"])
    expect(document.querySelector("dialog")?.textContent).toContain("Discard your comment?")

    await act(() => query("confirm-dialog-cancel")!.click())
    expect(document.querySelector("dialog") === null).toBe(true)
    expect(location.history).toEqual(["/blog/crons/comment"])
    expect((query("blog-comment-body") as HTMLTextAreaElement).value).toBe("Nice post")

    await writeAndSend("Nice post")
    await leave()
    expect(document.querySelector("dialog") === null).toBe(true)
    expect(location.history).toEqual(["/blog/crons/comment", "/profile"])
  })

  it("shows a guest the way to keep the account instead of the form", async () => {
    sessionState.value = {
      ...signedOut,
      user: { id: 7, guestSince: "2026-12-01T00:00:00.000Z" } as unknown as User,
    }
    await page()
    expect(query("blog-comment-guest")).not.toBe(null)
    expect(query("blog-comment-body") === null).toBe(true)
  })
})
