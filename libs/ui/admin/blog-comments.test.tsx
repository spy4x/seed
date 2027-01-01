/**
 * The blog's comments queue, driven in a browser DOM (happy-dom): what each row shows, the moves
 * each status offers, the removal's confirmation and focus, the filter, and the page's states.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { useState } from "preact/hooks"
import { act } from "preact/test-utils"
import type { AdminBlogComment, BlogCommentStatus } from "@domain/blog"
import { AdminBlogCommentsScreen, type AdminBlogCommentsScreenProps } from "./blog-comments.tsx"

const window = new Window({ url: "http://admin.localhost/blog/comments" })
const own = {
  document: globalThis.document,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    getComputedStyle: window.getComputedStyle.bind(window),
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

async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function clickOn(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const A = "0195f0b4-3c1e-7a00-8000-0000000000a1"
const B = "0195f0b4-3c1e-7a00-8000-0000000000b2"

function commentOf(id: string, overrides: Partial<AdminBlogComment> = {}): AdminBlogComment {
  return {
    id,
    authorName: "Ada Lovelace",
    body: "Nice post",
    createdAt: "2026-12-01T10:00:00.000Z",
    status: "pending",
    moderatedAt: null,
    postId: "0195f0b4-3c1e-7a00-8000-0000000000c3",
    postTitle: "Hello world",
    postSlug: "hello-world",
    authorId: 7,
    authorEmail: "ada@example.com",
    ...overrides,
  }
}

function props(
  calls: unknown[][],
  overrides: Partial<AdminBlogCommentsScreenProps> = {},
): AdminBlogCommentsScreenProps {
  return {
    status: "pending",
    comments: [commentOf(A), commentOf(B, { authorName: "Grace" })],
    error: null,
    busy: [],
    hasMore: false,
    loadingMore: false,
    onMore: () => calls.push(["more"]),
    onStatus: (status) => calls.push(["status", status]),
    onRetry: () => calls.push(["retry"]),
    onApprove: (id) => calls.push(["approve", id]),
    onRemove: (id) => calls.push(["remove", id]),
    ...overrides,
  }
}

function rows(): Element[] {
  return [...document.querySelectorAll("[data-e2e=admin-blog-comment]")]
}

/** The `data-e2e` of each button of each row. */
function buttons(row: Element): string[] {
  return [...row.querySelectorAll("button")].map((one) => one.getAttribute("data-e2e") ?? "")
}

const C = "0195f0b4-3c1e-7a00-8000-0000000000c9"
const MORE = "[data-e2e=admin-blog-comments-more]"

/** A queue of one comment with more left that, as the app's state does, loads on a press. */
function paging() {
  let arrive = (_more: AdminBlogComment[], _hasMore: boolean) => {}
  let fail = () => {}
  function Queue() {
    const [list, setList] = useState([commentOf(A)])
    const [more, setMore] = useState({ hasMore: true, loadingMore: false })
    arrive = (added, hasMore) => {
      setList((before) => [...before, ...added])
      setMore({ hasMore, loadingMore: false })
    }
    fail = () => setMore({ hasMore: true, loadingMore: false })
    return (
      <AdminBlogCommentsScreen
        {...props([], {
          comments: list,
          ...more,
          onMore: () => setMore({ hasMore: true, loadingMore: true }),
        })}
      />
    )
  }
  return {
    Queue,
    arrive: (added: AdminBlogComment[], hasMore: boolean) => arrive(added, hasMore),
    fail: () => fail(),
    /** Focuses and presses the button, as a keyboard does; happy-dom's click focuses nothing. */
    press: async () => {
      find<HTMLElement>(MORE).focus()
      await clickOn(find(MORE))
    },
  }
}

describe("the comments queue", () => {
  it("shows each comment's author, address, post and text, in the order given", async () => {
    await mount(<AdminBlogCommentsScreen {...props([])} />)
    expect(rows()).toHaveLength(2)
    const first = rows()[0].textContent ?? ""
    expect(first).toContain("Ada Lovelace")
    expect(first).toContain("ada@example.com")
    expect(first).toContain("On Hello world")
    expect(first).toContain("Nice post")
    expect(rows()[1].textContent).toContain("Grace")
  })

  it("shows a body with markup as the text it is, and builds no element from it", async () => {
    const body = "<b>x</b>\n[a](http://evil.example)\n**bold**"
    await mount(<AdminBlogCommentsScreen {...props([], { comments: [commentOf(A, { body })] })} />)
    const text = find("[data-e2e=admin-blog-comment-body]")
    expect(text.textContent).toBe(body)
    expect(text.querySelector("b, a")).toBeNull()
  })

  it("lets each body follow its own text direction, not the page's", async () => {
    await mount(<AdminBlogCommentsScreen {...props([])} />)
    expect(find("[data-e2e=admin-blog-comment-body]").getAttribute("dir")).toBe("auto")
  })

  it("names an author without a name by their address, else by 'No name'", async () => {
    await mount(
      <AdminBlogCommentsScreen
        {...props([], {
          comments: [
            commentOf(A, { authorName: null }),
            commentOf(B, { authorName: null, authorEmail: null }),
          ],
        })}
      />,
    )
    expect(rows()[0].textContent).toContain("ada@example.com")
    expect(rows()[0].textContent).not.toContain("No name")
    expect(rows()[1].textContent).toContain("No name")
  })

  it("offers each status only the moves that can happen", async () => {
    const approve = "admin-blog-comment-approve"
    const remove = "admin-blog-comment-remove"
    const of = async (status: BlogCommentStatus) => {
      await mount(
        <AdminBlogCommentsScreen
          {...props([], { status, comments: [commentOf(A, { status })] })}
        />,
      )
      return buttons(rows()[0])
    }
    expect(await of("pending")).toEqual([approve, remove])
    expect(await of("approved")).toEqual([remove])
    expect(await of("removed")).toEqual([approve])
  })

  it("approves the comment whose button is pressed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls)} />)
    await clickOn(rows()[1].querySelector("[data-e2e=admin-blog-comment-approve]")!)
    expect(calls).toEqual([["approve", B]])
  })

  it("removes a comment only after the dialog is confirmed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls)} />)
    await clickOn(rows()[0].querySelector("[data-e2e=admin-blog-comment-remove]")!)
    expect(find("dialog").textContent).toContain("Remove this comment?")
    expect(calls).toEqual([])
    await clickOn(find("[data-e2e=admin-blog-comment-remove-confirm]"))
    expect(calls).toEqual([["remove", A]])
    expect(document.querySelector("dialog")).toBeNull()
  })

  it("calls nothing and gives focus back to the Remove button when the dialog is cancelled", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls)} />)
    const opener = rows()[0].querySelector<HTMLElement>("[data-e2e=admin-blog-comment-remove]")!
    opener.focus()
    await clickOn(opener)
    const cancel = [...find("dialog").querySelectorAll("button")]
      .find((one) => one.textContent?.trim() === "Cancel")!
    await clickOn(cancel)
    expect(document.querySelector("dialog")).toBeNull()
    expect(calls).toEqual([])
    expect(document.activeElement === opener).toBe(true)
  })

  it("refuses a second press while the comment is being moved", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls, { busy: [A] })} />)
    await clickOn(rows()[0].querySelector("[data-e2e=admin-blog-comment-approve]")!)
    expect(calls).toEqual([])
    expect(
      rows()[0].querySelector("[data-e2e=admin-blog-comment-approve]")!.getAttribute("aria-busy"),
    ).toBe("true")
  })

  it("moves focus to the next row when a comment leaves the list", async () => {
    // A page that, as the app's state does, marks the comment busy at once and drops it later.
    let finish = () => {}
    function Queue() {
      const [list, setList] = useState([commentOf(A), commentOf(B)])
      const [busy, setBusy] = useState<string[]>([])
      finish = () => {
        setList([commentOf(B)])
        setBusy([])
      }
      return (
        <AdminBlogCommentsScreen
          {...props([], { comments: list, busy, onApprove: (id) => setBusy([id]) })}
        />
      )
    }
    await mount(<Queue />)
    await clickOn(rows()[0].querySelector("[data-e2e=admin-blog-comment-approve]")!)
    await act(() => finish())
    expect(rows()).toHaveLength(1)
    expect(document.activeElement === rows()[0].querySelector("button")).toBe(true)
  })

  it("offers more comments only when some are left", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls)} />)
    expect(document.querySelectorAll(MORE).length).toBe(0)
    await mount(<AdminBlogCommentsScreen {...props(calls, { hasMore: true })} />)
    expect(find(MORE).textContent).toContain("Show more comments")
    await clickOn(find(MORE))
    expect(calls).toEqual([["more"]])
  })

  it("moves focus to the first new comment when a page arrives, the last one too", async () => {
    const page = paging()
    await mount(<page.Queue />)
    await page.press()
    await act(() => page.arrive([commentOf(B)], true))
    expect(document.activeElement === rows()[1].querySelector("button")).toBe(true)

    await page.press()
    await act(() => page.arrive([commentOf(C)], false))
    expect(document.querySelectorAll(MORE).length).toBe(0)
    expect(document.activeElement === rows()[2].querySelector("button")).toBe(true)
  })

  it("leaves focus on the button when the next page fails", async () => {
    const page = paging()
    await mount(<page.Queue />)
    await page.press()
    await act(() => page.fail())
    expect(document.activeElement === find(MORE)).toBe(true)
  })

  it("does not take focus from where the person went while a page loaded", async () => {
    const page = paging()
    await mount(<page.Queue />)
    await page.press()
    const filter = find<HTMLElement>("[role=radio]")
    filter.focus()
    await act(() => page.arrive([commentOf(B)], true))
    expect(rows()).toHaveLength(2)
    expect(document.activeElement === filter).toBe(true)
  })

  it("moves focus to the first row after an emptied page is read again", async () => {
    // As the app's state does: busy at once, then no list while it is read again.
    let read = (_list: AdminBlogComment[] | null) => {}
    function Queue() {
      const [list, setList] = useState<AdminBlogComment[] | null>([commentOf(A)])
      const [busy, setBusy] = useState<string[]>([])
      read = (next) => {
        setList(next)
        setBusy([])
      }
      return (
        <AdminBlogCommentsScreen
          {...props([], { comments: list, busy, onApprove: (id) => setBusy([id]) })}
        />
      )
    }
    await mount(<Queue />)
    await clickOn(rows()[0].querySelector("[data-e2e=admin-blog-comment-approve]")!)
    await act(() => read(null))
    await act(() => read([commentOf(C)]))
    expect(document.activeElement === rows()[0].querySelector("button")).toBe(true)
  })

  it("asks for the status chosen in the filter", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogCommentsScreen {...props(calls)} />)
    const radios = [
      ...find("[data-e2e=admin-blog-comments-filter]").querySelectorAll("[role=radio]"),
    ]
    expect(radios.map((one) => one.textContent?.trim())).toEqual(["Waiting", "Approved", "Removed"])
    expect(radios[0].getAttribute("aria-checked")).toBe("true")
    await clickOn(radios[1])
    expect(calls).toEqual([["status", "approved"]])
  })

  it("says in its own words that no comment is in the status shown", async () => {
    const empty = async (status: BlogCommentStatus) => {
      await mount(<AdminBlogCommentsScreen {...props([], { status, comments: [] })} />)
      return find("[data-e2e=admin-blog-comments-empty]").textContent
    }
    expect(await empty("pending")).toContain("No comments waiting")
    expect(await empty("approved")).toContain("No approved comments")
    expect(await empty("removed")).toContain("No removed comments")
  })

  it("shows a loading state while the comments are read", async () => {
    await mount(<AdminBlogCommentsScreen {...props([], { comments: null })} />)
    expect(find("[role=status]").getAttribute("aria-label")).toBe("Loading comments")
    expect(rows()).toHaveLength(0)
  })

  it("says the list failed and tries again", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBlogCommentsScreen {...props(calls, { comments: null, error: "Server said no" })} />,
    )
    const failed = find("[data-e2e=admin-blog-comments-error]")
    expect(failed.textContent).toContain("Couldn't load comments")
    expect(document.querySelector("[role=status]")).toBeNull()
    await clickOn(failed.querySelector("button")!)
    expect(calls).toEqual([["retry"]])
  })
})
