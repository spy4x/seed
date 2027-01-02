/**
 * A post's sharing checklist, driven in a browser DOM (happy-dom): the groups, the link field that
 * marks a row posted, the status menu, the skip and results dialogs, the row keys and where focus
 * goes after a change.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { buttonClasses } from "@spy4x/preact-ui/button"
import type { AdminBlogShareRow, BlogChannel } from "@domain/blog"
import { AdminBlogSharingScreen } from "./blog-sharing.tsx"
import {
  automaticFailure,
  channelOf,
  DEVTO,
  NEWSLETTER,
  NOW,
  props,
  REDDIT,
  rowOf,
  ROWS,
  shareOf,
  sharingOf,
  TELEGRAM,
} from "./blog-sharing-fixtures.ts"

const window = new Window({ url: "http://admin.localhost/blog/x/sharing" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  KeyboardEvent: globalThis.KeyboardEvent,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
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

async function mount(node: VNode): Promise<HTMLElement> {
  if (!root) {
    root = document.createElement("div")
    document.body.append(root)
  }
  await act(() => render(node, root!))
  return root
}

function find<T extends Element = HTMLElement>(selector: string, scope: ParentNode = document): T {
  const element = scope.querySelector(selector)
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

async function type(field: HTMLInputElement, value: string): Promise<void> {
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function submit(element: Element): Promise<void> {
  const form = element.closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function press(target: Element, key: string): Promise<void> {
  await act(() => {
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      }) as unknown as Event,
    )
  })
}

/** The channel of the row that has focus, compared as text so a failure prints a short diff. */
function focusedChannel(): string | undefined {
  return (document.activeElement as HTMLElement | null)?.dataset.channel
}

/** The `data-e2e` hook of the element that has focus, as text for the same reason. */
function focusedHook(): string | null | undefined {
  return document.activeElement?.getAttribute("data-e2e")
}

function rowFor(channel: BlogChannel): HTMLElement {
  return find(`[data-e2e=blog-share-row][data-channel="${channel.id}"]`)
}

describe("the sharing checklist", () => {
  it("keeps the channel address left to right with the full link in its title (#2515)", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    const address = find(`[title="${TELEGRAM.address}"]`, rowFor(TELEGRAM))
    expect(address.textContent).toBe(TELEGRAM.address)
    expect(address.dir).toBe("ltr")
  })

  it("counts the shares in its subtitle and groups the rows by their next step", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    expect(find("[data-e2e=blog-sharing-subtitle]").textContent).toBe(
      "English · Shared on 1 of 4 · 2 to do · 1 suggested",
    )
    const groups = [...document.querySelectorAll("[data-e2e=blog-sharing-group]")]
    expect(groups.map((group) => group.querySelector("h2, summary")?.textContent)).toEqual([
      "To do 2",
      "Suggested 1",
      "Posted 1",
    ])
    expect(rowFor(DEVTO).querySelector("[data-e2e=blog-share-numbers]")?.textContent)
      .toContain("120")
  })

  it("says when the numbers were read, and by hand when they were typed", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    const numbers = find("[data-e2e=blog-share-numbers]", rowFor(DEVTO))
    expect(numbers.textContent).toContain("Numbers from")
    expect(numbers.textContent).not.toContain("entered by hand")
    const hand = ROWS.map((row) =>
      row.channel.id === DEVTO.id
        ? { ...row, result: { ...row.result!, source: "hand" as const } }
        : row
    )
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(hand) })} />)
    expect(find("[data-e2e=blog-share-numbers]", rowFor(DEVTO)).textContent)
      .toContain("entered by hand")
  })

  it("says a failed read shows older numbers, with the reason, or that none were read", async () => {
    const failed = (result: AdminBlogShareRow["result"]) =>
      ROWS.map((row) =>
        row.channel.id === DEVTO.id
          ? {
            ...row,
            result,
            share: { ...row.share!, readError: "Dev.to answered 503", readFailedAt: NOW },
          }
          : row
      )
    await mount(
      <AdminBlogSharingScreen {...props([], { sharing: sharingOf(failed(ROWS[3].result)) })} />,
    )
    const line = find("[data-e2e=blog-share-read-failed]", rowFor(DEVTO)).textContent ?? ""
    expect(line).toContain("Couldn't read new numbers from Dev.to. Showing numbers from")
    expect(line).toContain("Dev.to answered 503")
    expect(find("[data-e2e=blog-share-numbers]", rowFor(DEVTO)).textContent).toContain("120")

    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(failed(null)) })} />)
    expect(find("[data-e2e=blog-share-read-failed]", rowFor(DEVTO)).textContent)
      .toContain("Couldn't read numbers from Dev.to yet.")
  })

  it("copies the whole draft with t without expanding it", async () => {
    const copied: string[] = []
    await mount(<AdminBlogSharingScreen {...props([])} copy={(text) => void copied.push(text)} />)
    const row = rowFor(REDDIT)
    const toggle = find("button[aria-expanded][aria-controls]", row)
    row.focus()
    await press(document.body, "t")
    expect(copied).toEqual([ROWS[0].text])
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    await clickOn(toggle)
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)?.textContent)
      .toContain(ROWS[0].text)
  })

  it("marks a row posted with the pasted link on Enter", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    const field = find<HTMLInputElement>("[data-e2e=blog-share-link]", rowFor(REDDIT))
    await type(field, "  https://www.reddit.com/r/selfhosted/comments/1  ")
    await submit(field)
    expect(calls).toEqual([["change", {
      channelIds: [REDDIT.id],
      status: "posted",
      url: "https://www.reddit.com/r/selfhosted/comments/1",
    }]])
  })

  it("asks for the link when Mark posted is pressed with the field empty", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    const field = find<HTMLInputElement>("[data-e2e=blog-share-link]", rowFor(REDDIT))
    const hint = document.getElementById(field.getAttribute("aria-describedby")!)!
    const mark = find("[data-e2e=blog-share-mark-posted]", rowFor(REDDIT))
    expect(hint.compareDocumentPosition(mark)).toBe(window.Node.DOCUMENT_POSITION_FOLLOWING)
    await submit(field)
    expect(calls).toEqual([])
    const described = (field.getAttribute("aria-describedby") ?? "").split(" ")
      .map((id) => document.getElementById(id)?.textContent).join(" ")
    expect(described).toContain("Add the link.")
  })

  it("skips a row with the reason typed in the dialog", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(TELEGRAM)))
    await clickOn(find("[data-e2e=blog-share-skip]", rowFor(TELEGRAM)))
    const dialog = find("[data-e2e=blog-share-skip-dialog]")
    expect(dialog.textContent).toContain("Skip Seed channel for this post?")
    await type(find<HTMLInputElement>("[data-e2e=blog-share-skip-reason]"), " Off-topic ")
    await submit(find("[data-e2e=blog-share-skip-confirm]"))
    expect(calls).toEqual([["change", {
      channelIds: [TELEGRAM.id],
      status: "skipped",
      skipReason: "Off-topic",
    }]])
  })

  it("skips every row still to do from the page's menu", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    await clickOn(find("[data-e2e=blog-sharing-menu]"))
    await clickOn(find("[data-e2e=blog-sharing-skip-rest]"))
    expect(calls).toEqual([["change", {
      channelIds: [REDDIT.id, TELEGRAM.id],
      status: "skipped",
      skipReason: null,
    }]])
  })

  it("names the row and its status on the status menu's button", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    expect(find("[data-e2e=blog-share-status]", rowFor(NEWSLETTER)).getAttribute("aria-label"))
      .toBe("Status on Weekly: Suggested")
  })

  it("moves focus to the next row still to do once a change lands", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    const field = find<HTMLInputElement>("[data-e2e=blog-share-link]", rowFor(REDDIT))
    await type(field, "https://www.reddit.com/r/selfhosted/comments/1")
    await submit(field)
    await mount(<AdminBlogSharingScreen {...props(calls, { pending: REDDIT.id })} />)
    const after = [
      rowOf(REDDIT, "posted", { share: shareOf(REDDIT.id, {}) }),
      ...ROWS.slice(1),
    ]
    await mount(<AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(after) })} />)
    expect(focusedChannel()).toBe(TELEGRAM.id)
  })

  it("moves between rows with j and k and opens the skip dialog with s", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    rowFor(REDDIT).focus()
    await press(rowFor(REDDIT), "j")
    expect(focusedChannel()).toBe(TELEGRAM.id)
    await press(rowFor(TELEGRAM), "k")
    expect(focusedChannel()).toBe(REDDIT.id)
    await press(rowFor(REDDIT), "s")
    expect(find("[data-e2e=blog-share-skip-dialog]").textContent).toContain("r/selfhosted")
  })

  it("takes the row keys on a fresh load, with focus still on the page", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    await press(document.body, "j")
    expect(focusedChannel()).toBe(REDDIT.id)
    await press(document.body, "p")
    expect(focusedHook()).toBe("blog-share-link")
    expect(rowFor(REDDIT).contains(document.activeElement)).toBe(true)
  })

  it("leaves a row key that follows g to the shell's Go to sequence", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    rowFor(REDDIT).focus()
    await press(document.body, "g")
    await press(document.body, "j")
    expect(focusedChannel()).toBe(REDDIT.id)
  })

  it("takes a row key after g and a key that starts no Go to sequence", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    rowFor(REDDIT).focus()
    await press(document.body, "g")
    await press(document.body, "z")
    await press(document.body, "j")
    expect(focusedChannel()).toBe(TELEGRAM.id)
  })

  it("leaves a row key that follows G with Caps Lock on to the shell's Go to sequence", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    rowFor(REDDIT).focus()
    await press(document.body, "G")
    await press(document.body, "j")
    expect(focusedChannel()).toBe(REDDIT.id)
  })

  it("takes a row key after a g typed in a text field", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    await press(find("[data-e2e=blog-share-link]", rowFor(REDDIT)), "g")
    rowFor(REDDIT).focus()
    await press(document.body, "j")
    expect(focusedChannel()).toBe(TELEGRAM.id)
  })

  it("takes a row key that comes more than a second after g", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    rowFor(REDDIT).focus()
    const realNow = Date.now
    let now = realNow()
    Date.now = () => now
    try {
      await press(document.body, "g")
      now += 1001
      await press(document.body, "j")
    } finally {
      Date.now = realNow
    }
    expect(focusedChannel()).toBe(TELEGRAM.id)
  })

  it("moves focus to the row Undo puts back, opening its folded group", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    await mount(<AdminBlogSharingScreen {...props([], { pending: DEVTO.id })} />)
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf() })} />)
    expect(focusedChannel()).toBe(DEVTO.id)
    expect(rowFor(DEVTO).closest("details")?.open).toBe(true)
  })

  it("moves focus to the heading once the last row to do is handled", async () => {
    const calls: unknown[][] = []
    const one = [ROWS[0], ROWS[3]]
    await mount(<AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(one) })} />)
    const field = find<HTMLInputElement>("[data-e2e=blog-share-link]", rowFor(REDDIT))
    await type(field, "https://www.reddit.com/r/selfhosted/comments/1")
    await submit(field)
    await mount(
      <AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(one), pending: REDDIT.id })} />,
    )
    const done = [rowOf(REDDIT, "posted", { share: shareOf(REDDIT.id, {}) }), ROWS[3]]
    await mount(<AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(done) })} />)
    // A heading takes focus in a browser only with a tabindex; happy-dom does not check.
    expect(find("h1").getAttribute("tabindex")).toBe("-1")
    expect(document.activeElement?.tagName).toBe("H1")
  })

  it("opens each dialog on its first field", async () => {
    const firstFocus = () =>
      [...find("dialog").querySelectorAll("[autofocus]")].map((element) =>
        element.getAttribute("data-e2e")
      )
    await mount(<AdminBlogSharingScreen {...props([])} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(TELEGRAM)))
    await clickOn(find("[data-e2e=blog-share-skip]", rowFor(TELEGRAM)))
    // `showModal()` focuses the control marked `autofocus`.
    expect(firstFocus()).toEqual(["blog-share-skip-reason"])
    const cancel = () =>
      clickOn(
        [...find("dialog").querySelectorAll("button")].find((button) =>
          button.textContent === "Cancel"
        )!,
      )
    await cancel()
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    await clickOn(find("[data-e2e=blog-share-edit-link]", rowFor(DEVTO)))
    expect(firstFocus()).toEqual(["blog-share-link-edit"])
    await cancel()
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    await clickOn(find("[data-e2e=blog-share-results]", rowFor(DEVTO)))
    expect(firstFocus()).toEqual(["blog-share-result-views"])
  })

  it("offers Read numbers now on a posted row of a kind that reports numbers, and asks for it by channel", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    const item = find("[data-e2e=blog-share-read-now]", rowFor(DEVTO))
    expect(item.textContent).toContain("Read numbers now")
    await clickOn(item)
    expect(calls).toEqual([["readNow", DEVTO.id]])
  })

  it("offers no Read numbers now on a todo row or on a posted row of a kind nobody reads", async () => {
    const rows = [
      rowOf(TELEGRAM, "posted", {
        share: shareOf(TELEGRAM.id, { url: "https://t.me/seed/1" }),
      }),
      rowOf(REDDIT, "todo", { text: "Seed is out" }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    for (const channel of [TELEGRAM, REDDIT]) {
      await clickOn(find("[data-e2e=blog-share-status]", rowFor(channel)))
      expect(rowFor(channel).querySelector("[data-e2e=blog-share-read-now]") === null).toBe(true)
    }
  })

  it("offers no Read numbers now on a posted row with no link", async () => {
    const rows = [rowOf(DEVTO, "posted", { share: shareOf(DEVTO.id, { url: null }) })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    expect(rowFor(DEVTO).querySelector("[data-e2e=blog-share-read-now]") === null).toBe(true)
  })

  it("says why a change to a posted row was refused, in an alert on that row", async () => {
    const rowErrors = { [DEVTO.id]: "This copy has no link to read." }
    await mount(<AdminBlogSharingScreen {...props([], { rowErrors })} />)
    expect(rowFor(DEVTO).querySelector("[role=alert]")?.textContent).toBe(
      "This copy has no link to read.",
    )
  })

  it("says a todo row's refusal once, at its link field", async () => {
    const rowErrors = { [REDDIT.id]: "That link is not a web address." }
    await mount(<AdminBlogSharingScreen {...props([], { rowErrors })} />)
    const text = rowFor(REDDIT).textContent ?? ""
    expect(text.split("That link is not a web address.").length - 1).toBe(1)
    expect(rowFor(REDDIT).querySelector("[data-e2e=blog-share-error]") === null).toBe(true)
  })

  it("says Reading numbers… in place of the numbers' date while the row is reading, and disables the item", async () => {
    const rows = [{ ...ROWS[3], reading: true }]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(find("[data-e2e=blog-share-reading]", rowFor(DEVTO)).textContent).toBe(
      "Reading numbers…",
    )
    expect(rowFor(DEVTO).textContent).not.toContain("Numbers from")
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    expect(find("[data-e2e=blog-share-read-now]", rowFor(DEVTO)).hasAttribute("disabled")).toBe(
      true,
    )
  })

  it("names the post's language in English when no channel fits, and offers Add channel", async () => {
    const russian = { ...sharingOf([]), post: { ...sharingOf().post, language: "ru" as const } }
    await mount(<AdminBlogSharingScreen {...props([], { sharing: russian })} />)
    expect(document.body.textContent).toContain("No active channel takes posts in Russian.")
    const add = [...document.querySelectorAll("a")].find((link) =>
      link.textContent === "Add channel"
    )
    expect(add?.getAttribute("href")).toBe("/blog/channels/new")
  })

  it("says there is no ready-made text only for a row with no text and no submit form", async () => {
    const rows = [
      rowOf(REDDIT, "todo", { submitUrl: "https://www.reddit.com/r/selfhosted/submit?url=x" }),
      rowOf(TELEGRAM, "todo"),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(rowFor(REDDIT).textContent).not.toContain("No ready-made text")
    expect(rowFor(TELEGRAM).textContent).toContain("No ready-made text")
    expect(rowFor(TELEGRAM).textContent).toContain("Use the post's intro")
    expect(rowFor(TELEGRAM).textContent).not.toContain("MPA_DOMAIN")
  })

  it("explains how to set MPA_DOMAIN when the manual sharing link is relative", async () => {
    const rows = [rowOf(TELEGRAM, "todo", { link: "/ru/blog/post" })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const hint = rowFor(TELEGRAM).textContent
    expect(hint).toContain("Set MPA_DOMAIN in the server's env file and deploy")
    expect(hint).not.toContain("Use the post's intro")
  })

  it("shows the checklist's own header while it loads", async () => {
    await mount(<AdminBlogSharingScreen {...props([], { sharing: null })} />)
    expect(find("h1").textContent).toBe("Sharing checklist")
    expect(find("[data-e2e=page-back]").getAttribute("aria-label")).toBe("Back to post")
  })

  it("leaves the row keys alone while the link field has focus", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    const field = find<HTMLInputElement>("[data-e2e=blog-share-link]", rowFor(REDDIT))
    field.focus()
    await press(field, "s")
    expect(document.querySelectorAll("[data-e2e=blog-share-skip-dialog]").length).toBe(0)
  })

  it("sends only the numbers the channel shows from the results dialog", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogSharingScreen {...props(calls)} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(DEVTO)))
    await clickOn(find("[data-e2e=blog-share-results]", rowFor(DEVTO)))
    const dialog = find("[data-e2e=blog-share-results-dialog]")
    expect(dialog.querySelectorAll("[data-e2e=blog-share-result-score]").length).toBe(0)
    await type(find<HTMLInputElement>("[data-e2e=blog-share-result-views]"), "150")
    await type(find<HTMLInputElement>("[data-e2e=blog-share-result-comments]"), "")
    await submit(find("[data-e2e=blog-share-results-save]"))
    expect(calls).toEqual([["results", DEVTO.id, {
      views: 150,
      reactions: 4,
      comments: null,
      score: null,
    }]])
  })

  it("asks for a YouTube copy's views, reactions and comments, not a score", async () => {
    const youtube = channelOf("0195f0b4-3c1e-7a00-8000-000000000006", {
      name: "Seed on YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
    })
    const share = shareOf(youtube.id, { url: "https://youtu.be/abc" })
    const sharing = sharingOf([rowOf(youtube, "posted", { share })])
    await mount(<AdminBlogSharingScreen {...props([], { sharing })} />)
    await clickOn(find("[data-e2e=blog-share-status]", rowFor(youtube)))
    await clickOn(find("[data-e2e=blog-share-results]", rowFor(youtube)))
    const asked = ["views", "reactions", "comments", "score"].filter((field) =>
      document.querySelector(`[data-e2e=blog-share-result-${field}]`)
    )
    expect(asked).toEqual(["views", "reactions", "comments"])
  })

  it("says a draft lists no channels until it is live", async () => {
    const draft = { ...sharingOf([]), post: { ...sharingOf().post, status: "draft" as const } }
    await mount(<AdminBlogSharingScreen {...props([], { sharing: draft })} />)
    expect(document.body.textContent).toContain("Once this post is live")
    expect(document.querySelectorAll("[data-e2e=blog-share-row]").length).toBe(0)
  })

  it("names the missing Umami settings next to a posted row's visits", async () => {
    const off = {
      ...sharingOf(),
      visits: { setup: false, missing: ["UMAMI_API_TOKEN"], readAt: null, stale: false },
    }
    await mount(<AdminBlogSharingScreen {...props([], { sharing: off })} />)
    expect(find("[data-e2e=blog-share-umami-off]", rowFor(DEVTO)).textContent)
      .toContain("UMAMI_API_TOKEN")
  })

  it("shows Posting… on one line, as its own status, on a row whose automatic post waits, with no Try again", async () => {
    const auto = { ...TELEGRAM, autoPost: true }
    const rows = [rowOf(auto, "todo", { text: "Seed is out", posting: true })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const posting = find("[data-e2e=blog-share-posting]", rowFor(auto))
    expect(posting.textContent).toContain("Posting…")
    // One status region that says the words itself, not a spinner's own "Loading" region in a <p>.
    expect(posting.getAttribute("role")).toBe("status")
    expect(posting.tagName).toBe("DIV")
    expect(posting.querySelector("[role=status], div") === null).toBe(true)
    expect(rowFor(auto).querySelector("[data-e2e=blog-share-retry]")).toBeNull()
  })

  it("says why the automatic post failed and tries again through its callback", async () => {
    const calls: unknown[][] = []
    const auto = { ...TELEGRAM, autoPost: true }
    const failed = automaticFailure(auto.id, "Telegram answered 400: chat not found")
    const rows = [rowOf(auto, "todo", { text: "Seed is out", share: failed })]
    await mount(<AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(rows) })} />)
    expect(find("[data-e2e=blog-share-failed]", rowFor(auto)).textContent)
      .toContain("Couldn't post: Telegram answered 400: chat not found")
    await clickOn(find("[data-e2e=blog-share-retry]", rowFor(auto)))
    expect(calls).toEqual([["retryPost", auto.id]])
  })

  it("names only the env key the server lacks on a row waiting for keys, and says to press Try again", async () => {
    const auto = { ...TELEGRAM, autoPost: true }
    const waiting = automaticFailure(auto.id, "key-missing")
    const rows = [rowOf(auto, "todo", { text: "Seed is out", share: waiting })]
    const sharing = { ...sharingOf(rows), autoPostMissingKeys: { telegram: ["MPA_DOMAIN"] } }
    await mount(<AdminBlogSharingScreen {...props([], { sharing })} />)
    const note = find("[data-e2e=blog-share-key-missing]", rowFor(auto)).textContent
    expect(note).toBe(
      "Waiting for MPA_DOMAIN in the server's env file. Once set, deploy and press “Try again”. Until then, post it yourself.",
    )
    expect(find("[data-e2e=blog-share-retry]", rowFor(auto)).textContent).toBe("Try again")
  })

  it("names all of the kind's keys on a row waiting for keys the server no longer lacks", async () => {
    const auto = { ...TELEGRAM, autoPost: true }
    const waiting = automaticFailure(auto.id, "key-missing")
    const rows = [rowOf(auto, "todo", { text: "Seed is out", share: waiting })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(find("[data-e2e=blog-share-key-missing]", rowFor(auto)).textContent)
      .toContain("TELEGRAM_BOT_TOKEN")
  })

  it("shows no automatic note on a channel with Post automatically off", async () => {
    const rows = [rowOf(TELEGRAM, "todo", { text: "Seed is out", posting: false })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(rowFor(TELEGRAM).querySelector("[data-e2e=blog-share-key-missing]")).toBeNull()
    expect(rowFor(TELEGRAM).querySelector("[data-e2e=blog-share-retry]")).toBeNull()
  })

  it("says on a LinkedIn row that its sign-in expired, and offers Try again", async () => {
    const linkedin = channelOf("0195f0b4-3c1e-7a00-8000-000000000005", {
      name: "LinkedIn",
      kind: "linkedin",
      address: "https://www.linkedin.com/in/seed",
      autoPost: true,
    })
    const stopped = automaticFailure(linkedin.id, "sign-in-expired")
    const rows = [rowOf(linkedin, "todo", { text: "Seed is out", share: stopped })]
    const sharing = { ...sharingOf(rows), linkedinExpiresAt: "2026-10-30T00:00:00.000Z" }
    await mount(<AdminBlogSharingScreen {...props([], { sharing, now: Date.parse(NOW) })} />)
    const note = find("[data-e2e=blog-linkedin-sign-in]", rowFor(linkedin))
    expect(note.dataset.state).toBe("expired")
    expect(note.textContent).toContain("deno task linkedin:sign-in")
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-failed]")).toBeNull()
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-auto-idle]")).toBeNull()
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-retry]")).not.toBeNull()
  })

  it("says nothing is queued on a live post's automatic row that waits for nothing, and posts it on Post now", async () => {
    const calls: unknown[][] = []
    const auto = { ...TELEGRAM, autoPost: true }
    const rows = [rowOf(auto, "todo", { text: "Seed is out" })]
    await mount(<AdminBlogSharingScreen {...props(calls, { sharing: sharingOf(rows) })} />)
    expect(find("[data-e2e=blog-share-auto-idle]", rowFor(auto)).textContent).toBe(
      "Nothing is queued to post here. Post it now, or post it yourself and mark it posted.",
    )
    expect(rowFor(auto).querySelector("[data-e2e=blog-share-key-missing]")).toBeNull()
    const now = find("[data-e2e=blog-share-retry]", rowFor(auto))
    expect(now.textContent).toBe("Post now")
    await clickOn(now)
    expect(calls).toEqual([["retryPost", auto.id]])
  })

  it("shows only the expiry line on an idle LinkedIn row once the sign-in expired", async () => {
    const linkedin = channelOf("0195f0b4-3c1e-7a00-8000-000000000005", {
      name: "LinkedIn",
      kind: "linkedin",
      address: "https://www.linkedin.com/in/seed",
      autoPost: true,
    })
    const rows = [rowOf(linkedin, "todo", { text: "Seed is out" })]
    const sharing = { ...sharingOf(rows), linkedinExpiresAt: "2026-10-30T00:00:00.000Z" }
    await mount(<AdminBlogSharingScreen {...props([], { sharing, now: Date.parse(NOW) })} />)
    expect(find("[data-e2e=blog-linkedin-sign-in]", rowFor(linkedin)).dataset.state)
      .toBe("expired")
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-key-missing]")).toBeNull()
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-auto-idle]")).toBeNull()
    expect(rowFor(linkedin).querySelector("[data-e2e=blog-share-retry]")).toBeNull()
  })

  it("lists automatic rows after the manual ones in a group, each part in name order", async () => {
    const named = (id: string, name: string, autoPost: boolean) =>
      channelOf(`0195f0b4-3c1e-7a00-8000-0000000000${id}`, {
        name,
        kind: autoPost ? "telegram" : "reddit",
        autoPost,
      })
    const channels = [
      named("11", "Alpha", true),
      named("12", "Bravo", false),
      named("13", "Charlie", true),
      named("14", "Delta", false),
    ]
    const rows = channels.map((channel) => rowOf(channel, "todo", { text: "Seed is out" }))
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const shown = [...document.querySelectorAll("[data-e2e=blog-share-row] h3")]
    expect(shown.map((name) => name.textContent)).toEqual(["Bravo", "Delta", "Alpha", "Charlie"])
  })

  it("disables Mark posted while the row's automatic post is on its way", async () => {
    const auto = { ...TELEGRAM, autoPost: true }
    const rows = [rowOf(auto, "todo", { text: "Seed is out", posting: true })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(find<HTMLButtonElement>("[data-e2e=blog-share-mark-posted]", rowFor(auto)).disabled)
      .toBe(true)
  })

  it("makes Try again the row's emphasised action on a failed automatic row", async () => {
    const auto = { ...TELEGRAM, autoPost: true }
    const failed = automaticFailure(auto.id, "Telegram answered 400: chat not found")
    const rows = [rowOf(auto, "todo", { text: "Seed is out", share: failed })]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const primary = [...rowFor(auto).querySelectorAll("button, a")]
      .filter((control) => control.className.includes("bg-primary-fill"))
      .map((control) => control.getAttribute("data-e2e"))
    expect(primary).toEqual(["blog-share-retry"])
  })

  it("makes only the first failed automatic row's Try again accent-filled", async () => {
    const failedRow = (id: string, name: string) => {
      const channel = channelOf(`0195f0b4-3c1e-7a00-8000-0000000000${id}`, {
        name,
        kind: "telegram",
        autoPost: true,
      })
      const share = automaticFailure(channel.id, "x")
      return rowOf(channel, "todo", { text: "Seed is out", share })
    }
    const [first, second] = [failedRow("21", "Alpha"), failedRow("22", "Bravo")]
    const idle = { ...failedRow("23", "Charlie"), share: null }
    await mount(
      <AdminBlogSharingScreen {...props([], { sharing: sharingOf([first, second, idle]) })} />,
    )
    // Compare with the library variants without pinning any colour or sizing utility.
    const secondary = new Set(buttonClasses("secondary").split(" "))
    const accent = buttonClasses("primary").split(" ").filter((name) => !secondary.has(name))
    const emphasised = [first, second, idle].filter(({ channel }) => {
      const retry = find("[data-e2e=blog-share-retry]", rowFor(channel))
      return accent.some((name) => retry.classList.contains(name))
    })
    expect(emphasised.map((row) => row.channel.id)).toEqual([first.channel.id])
  })

  it("puts each folded group's heading in an h2 inside its summary", async () => {
    await mount(<AdminBlogSharingScreen {...props([])} />)
    const summaries = [...document.querySelectorAll("[data-e2e=blog-sharing-group] summary")]
    expect(summaries.map((summary) => summary.querySelector("h2")?.textContent)).toEqual([
      "Posted 1",
    ])
  })

  it("shows Open Short without duplicating Open copy when only the Short is sent", async () => {
    const shortUrl = "https://www.youtube.com/watch?v=shortOnly11"
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000099", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: shortUrl, automatic: true }),
        shortUrl,
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(yt)
    expect(row.querySelector("[data-e2e=blog-share-copy-link]")).toBeNull()
    const shortLink = find<HTMLAnchorElement>("[data-e2e=blog-share-short-link]", row)
    expect(shortLink.getAttribute("href")).toBe(shortUrl)
    expect(shortLink.textContent).toBe("Open Short")
  })

  it("shows both Open copy and Open Short when the long video and Short are both sent", async () => {
    const longUrl = "https://www.youtube.com/watch?v=longVideo11"
    const shortUrl = "https://www.youtube.com/watch?v=shortClip11"
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000098", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: longUrl, automatic: true }),
        shortUrl,
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(yt)
    expect(find<HTMLAnchorElement>("[data-e2e=blog-share-copy-link]", row).getAttribute("href"))
      .toBe(longUrl)
    expect(find<HTMLAnchorElement>("[data-e2e=blog-share-short-link]", row).getAttribute("href"))
      .toBe(shortUrl)
  })
})
