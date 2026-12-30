/**
 * The page that writes a blog comment (`/blog/:slug/comment`), driven in a browser DOM (happy-dom):
 * what the app receives, how each refusal is tied to the text, where focus goes, and the states in
 * place of the form.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { BlogCommentScreen, type BlogCommentScreenProps } from "./blog-comment-screen.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

const window = new Window({ url: "http://app.localhost/blog/cron-jobs/comment" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ""
  root = null
})

const POST = "https://example.com/blog/cron-jobs"
const calls: unknown[][] = []

/** Renders the page, into the same root when one is mounted already, as a prop change would. */
async function mount(
  props: Partial<BlogCommentScreenProps> = {},
  translator = ENGLISH,
): Promise<void> {
  if (!root) {
    calls.length = 0
    root = document.createElement("div")
    document.body.append(root)
  }
  const screen = (
    <BlogCommentScreen
      status="ready"
      postTitle="Cron jobs"
      postHref={POST}
      blogHref={null}
      guest={false}
      sent={false}
      draft="Nice post"
      onDraftChange={(draft) => void calls.push(["draft", draft])}
      sending={false}
      fieldError={null}
      formError={null}
      guestRefused={false}
      offline={false}
      onSend={() => void calls.push(["send"])}
      retrying={false}
      onRetry={() => void calls.push(["retry"])}
      navigate={(to) => void calls.push(["navigate", to])}
      {...props}
    />
  )
  await act(() =>
    render(
      <I18nContext.Provider value={translator}>{screen}</I18nContext.Provider>,
      root!,
    )
  )
}

const query = (name: string) => document.querySelector<HTMLElement>(`[data-e2e=${name}]`)

function find(name: string): HTMLElement {
  const element = query(name)
  if (!element) throw new Error(`the page has no data-e2e="${name}"`)
  return element
}

/** The text of every element that describes the comment's field. */
const description = () =>
  (find("blog-comment-body").getAttribute("aria-describedby") ?? "").split(" ")
    .map((id) => document.getElementById(id)?.textContent).join(" | ")

describe("BlogCommentScreen", () => {
  it("names the page, the post and the field, and hands the app what is typed and sent", async () => {
    await mount()
    expect(document.querySelector("h1")?.textContent).toBe("Write a comment")
    expect(find("blog-comment-post").textContent).toBe("Cron jobs")
    expect(document.querySelector("label")?.getAttribute("for")).toBe(find("blog-comment-body").id)
    expect(description()).toBe("A person reads each comment before it appears.")
    expect(find("blog-comment-back").getAttribute("href")).toBe(POST)

    const field = find("blog-comment-body") as HTMLTextAreaElement
    field.value = "Hello"
    await act(() => {
      field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
    })
    await act(() => {
      field.closest("form")!.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
    })
    expect(calls).toEqual([["draft", "Hello"], ["send"]])
  })

  it("shows a title and a draft that hold markup as text", async () => {
    const markup = `<img src=x onerror=alert(1)>`
    await mount({ postTitle: markup, draft: markup })
    expect(document.querySelector("img") === null).toBe(true)
    expect(find("blog-comment-post").textContent).toBe(markup)
    expect((find("blog-comment-body") as HTMLTextAreaElement).value).toBe(markup)
  })

  it("ties a refused text to the field and moves focus there each time", async () => {
    await mount()
    for (let press = 0; press < 2; press++) {
      find("blog-comment-send").focus()
      await mount({ fieldError: { key: "Field.required" } })
      expect(document.activeElement === find("blog-comment-body")).toBe(true)
      expect(find("blog-comment-body").getAttribute("aria-invalid")).toBe("true")
      expect(description()).toContain("Fill this in.")
    }
  })

  it("ties any other refusal to the field too, keeps the draft and moves focus to it", async () => {
    await mount()
    await mount({ formError: { key: "BlogComment.tooMany", values: { count: 1 } } })
    expect(description()).toContain("Try again in 1 minute.")
    expect(document.activeElement === find("blog-comment-refusal")).toBe(true)
    expect((find("blog-comment-body") as HTMLTextAreaElement).value).toBe("Nice post")
  })

  it("replaces the form after Send with the wait for approval, and moves focus to it", async () => {
    await mount()
    await mount({ sent: true, draft: "" })
    expect(document.querySelector("form") === null).toBe(true)
    expect(document.activeElement === find("blog-comment-sent")).toBe(true)
    expect(find("blog-comment-sent").textContent).toContain("Your comment is waiting for approval")
    expect(find("blog-comment-back").getAttribute("href")).toBe(POST)
  })

  it("has no way back when the app does not know the website's address", async () => {
    await mount({ postHref: null })
    expect(query("blog-comment-back") === null).toBe(true)
    await mount({ postHref: null, sent: true })
    expect(query("blog-comment-back") === null).toBe(true)
  })

  it("tells a guest why there is no form, with the way to keep the account", async () => {
    await mount({ guest: true })
    expect(document.querySelector("form") === null).toBe(true)
    expect(find("blog-comment-guest").textContent).toContain("Comments need a sign-in method")
    const links = () =>
      [...find("blog-comment-guest").querySelectorAll("a")].map((link) => link.getAttribute("href"))
    expect(links()).toEqual([POST, "/keep"])
    await mount({ guest: true, postHref: null })
    expect(links()).toEqual(["/keep"])
  })

  it("tells a guest refused on Send to copy the draft before leaving", async () => {
    await mount()
    await mount({ guestRefused: true })
    expect((find("blog-comment-body") as HTMLTextAreaElement).value).toBe("Nice post")
    expect(description()).toContain("Comments need a sign-in method")
    expect(description()).toContain("Copy your comment")
    expect(document.activeElement === find("blog-comment-guest")).toBe(true)
    // One way back on the page, and Send stays its one filled button.
    expect(document.querySelectorAll("[data-e2e=blog-comment-back]").length).toBe(1)
    expect(find("blog-comment-guest").querySelector("a")?.className)
      .toBe(find("blog-comment-back").className)
  })

  it("keeps the draft and links to the blog instead of the missing post on Send", async () => {
    const formError = { key: "BlogComment.gone" }
    const links = () => [...document.querySelectorAll("a")].map((link) => link.href)
    await mount({ formError, blogHref: "https://example.com/de/blog" })
    expect(links()).toEqual(["https://example.com/de/blog"])
    expect((find("blog-comment-body") as HTMLTextAreaElement).value).toBe("Nice post")
    await mount({ formError, blogHref: null, postHref: null })
    expect(links()).toEqual([])
  })

  it("tells a post that is gone from a read that failed, which can be tried again", async () => {
    await mount({ status: "gone", postTitle: null })
    expect(document.querySelector("form") === null).toBe(true)
    expect(find("blog-comment-gone").textContent).toBe("This post is not there any more.")

    await mount({ status: "failed", postTitle: null })
    expect(query("blog-comment-gone") === null).toBe(true)
    await act(() => find("blog-comment-retry").click())
    expect(calls).toEqual([["retry"]])
  })

  it("keeps focus on Try again while the retry runs, and when it fails too", async () => {
    await mount({ status: "failed", postTitle: null })
    const button = find("blog-comment-retry")
    button.focus()
    await mount({ status: "failed", postTitle: null, retrying: true })
    expect(find("blog-comment-failed").textContent).toContain("We couldn't load the post.")
    expect(button.getAttribute("aria-busy")).toBe("true")
    expect(document.activeElement === button).toBe(true)
    await act(() => button.click())
    expect(calls).toEqual([])

    await mount({ status: "failed", postTitle: null })
    expect(button.getAttribute("aria-busy")).toBe(null)
    expect(document.activeElement === button).toBe(true)
  })

  for (
    const [name, props, target] of [
      ["the comment field", {}, "blog-comment-body"],
      ["the message that the post is gone", { status: "gone" }, "blog-comment-gone"],
      ["the guest's message", { guest: true }, "blog-comment-guest"],
    ] as [string, Partial<BlogCommentScreenProps>, string][]
  ) {
    it(`moves focus to ${name} after a retry, never after the first load`, async () => {
      await mount({ status: "loading", postTitle: null })
      await mount(props)
      expect(find(target).contains(document.activeElement)).toBe(false)

      await mount({ status: "failed", postTitle: null })
      find("blog-comment-retry").focus()
      await mount(props)
      expect(document.activeElement === find(target)).toBe(true)
    })
  }

  it("counts the characters near the limit as the API does, and never cuts the text", async () => {
    await mount({ draft: "a".repeat(1799) })
    expect(description()).not.toContain("/ 2,000")
    // An emoji is one character, and the spaces around the text are not sent.
    await mount({ draft: `  ${"😀".repeat(1800)}\n` })
    expect(description()).toContain("1,800 / 2,000")
    await mount({ draft: "a".repeat(2001) })
    expect(description()).toContain("2,001 / 2,000")
    expect(find("blog-comment-body").hasAttribute("maxlength")).toBe(false)
  })

  it("says above the form that sending needs a connection", async () => {
    await mount({ offline: true })
    expect(find("blog-comment-offline").textContent).toContain("You need a connection")
    expect(query("blog-comment-send")).not.toBe(null)
  })

  it("speaks the person's language in every state", async () => {
    const states: Partial<BlogCommentScreenProps>[] = [
      { offline: true, formError: { key: "BlogComment.gone" } },
      { sent: true },
      { guest: true },
      { status: "gone", blogHref: "https://example.com/blog" },
      { status: "limited" },
      { guestRefused: true },
      { status: "failed" },
      { status: "failed", retrying: true },
    ]
    for (const state of states) {
      await mount({ ...state, postTitle: null, draft: "" }, PSEUDO)
      expect(englishLeft(root!)).toEqual([])
    }
  })
})
