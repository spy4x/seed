/**
 * The operator area's video page of one post, driven in a browser DOM (happy-dom): what each cut
 * state shows and offers, what it sends through its callbacks and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import {
  type PostVideoDetail,
  PostVideoKind,
  type PostVideoSend,
  PostVideoSendStatus,
  PostVideoStatus,
} from "@domain/blog"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createFormatters } from "@spy4x/time/format"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import {
  ADMIN_BLOG_VIDEO_PATH,
  type AdminBlogVideoForm,
  AdminBlogVideoScreen,
  type AdminBlogVideoScreenProps,
} from "./blog-video.tsx"

const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    location: window.location,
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

/** Renders `node`, into the same root when one is mounted already, as a prop change would. */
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

function has(selector: string): boolean {
  return document.querySelector(selector) !== null
}

async function click(selector: string): Promise<void> {
  await act(() => {
    find(selector).dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event("input", { bubbles: true }) as unknown as Event)
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest("form")!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** Chooses `files` in the hidden file input `selector`, as the browser's picker would. */
async function choose(selector: string, files: File[]): Promise<void> {
  const input = find<HTMLInputElement>(selector)
  Object.defineProperty(input, "files", { value: files, configurable: true })
  await act(() => {
    input.dispatchEvent(new window.Event("change", { bubbles: true }) as unknown as Event)
  })
}

function focused(): string | null | undefined {
  const element = document.activeElement
  return element?.getAttribute("data-e2e") ?? element?.tagName
}

const POST_ID = "0195f0b4-3c1e-7a00-8000-0000000000aa"
const POST_TIME = "2027-01-10T09:00:00.000Z"

const draft: PostVideoDetail = {
  id: "0195f0b4-3c1e-7a00-8000-0000000000bb",
  postId: POST_ID,
  kind: PostVideoKind.VIDEO,
  contentType: "video/mp4",
  size: 12,
  status: PostVideoStatus.DRAFT,
  cutVersion: 2,
  approvedAt: null,
  review: null,
  changesRequested: null,
  approvedByName: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  title: "Fast forms, in three minutes",
  description: "Words",
  chapters: [{ start: 0, title: "Intro" }],
  publishAt: null,
  captions: false,
  thumbnail: false,
  thumbnailCandidates: [],
  sends: [],
}
const approved: PostVideoDetail = {
  ...draft,
  status: PostVideoStatus.APPROVED,
  approvedAt: "2026-12-02T10:00:00.000Z",
  approvedByName: "Anton",
  publishAt: POST_TIME,
}
const published: PostVideoDetail = { ...approved, status: PostVideoStatus.PUBLISHED }

function send(status: PostVideoSendStatus, extra: Partial<PostVideoSend> = {}): PostVideoSend {
  return {
    id: `0195f0b4-3c1e-7a00-8000-00000000010${status}`,
    channelId: `0195f0b4-3c1e-7a00-8000-00000000020${status}`,
    channelName: `Channel ${status}`,
    channelKind: "devto",
    cutVersion: 2,
    status,
    url: null,
    error: null,
    updatedAt: "2026-12-03T10:00:00.000Z",
    ...extra,
  }
}

const draftForm: AdminBlogVideoForm = {
  title: draft.title!,
  description: "Words",
  chapters: [{ start: "0", title: "Intro" }],
  publishAt: POST_TIME,
}

function props(
  calls: unknown[][],
  extra: Partial<AdminBlogVideoScreenProps> = {},
): AdminBlogVideoScreenProps {
  return {
    postId: POST_ID,
    postTitle: "Fast forms",
    kind: PostVideoKind.VIDEO,
    onKindChange: (kind) => void calls.push(["kind", kind]),
    videos: [draft],
    loadError: null,
    onRetry: () => void calls.push(["retry"]),
    form: draftForm,
    errors: {},
    pending: null,
    assetErrors: {},
    onUpload: (asset, file) => void calls.push(["upload", asset, file]),
    onChoose: (name) => void calls.push(["choose", name]),
    candidateUrl: (kind, name) =>
      `/files/${kind === PostVideoKind.VIDEO ? "video" : "short"}/candidates/${name}`,
    withdrawError: null,
    onChange: (form) => void calls.push(["change", form]),
    onSave: () => void calls.push(["save"]),
    onApprove: () => void calls.push(["approve"]),
    onWithdraw: () => void calls.push(["withdraw"]),
    onWithdrawClose: () => void calls.push(["close"]),
    edits: null,
    changesError: null,
    onEdits: (edits) => void calls.push(["edits", edits]),
    onRequestChanges: () => void calls.push(["request"]),
    onCancelRequest: () => void calls.push(["cancel"]),
    fileUrl: (kind) => `/files/${kind === PostVideoKind.VIDEO ? "video" : "short"}`,
    takesVideo: true,
    navigate: (to) => void calls.push(["navigate", to]),
    ...extra,
  }
}

/** The page of an approved cut, read-only: no form. */
const read = (video: PostVideoDetail, extra: Partial<AdminBlogVideoScreenProps> = {}) =>
  props([], { videos: [video], form: null, ...extra })

describe("AdminBlogVideoScreen", () => {
  it("names the page, the post it belongs to and the way back to it", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    expect(find("[data-e2e=admin-blog-video-title]").textContent).toBe("Video and Short")
    expect(find("[data-e2e=admin-blog-video-subtitle]").textContent).toBe("Fast forms")
    const back = find("[data-e2e=page-back]")
    expect(back.getAttribute("aria-label")).toBe("Back to post")
    expect(back.getAttribute("href")).toBe(`/blog/${POST_ID}`)
  })

  it("keeps the Short's tab in the address, the video's without one", () => {
    expect(ADMIN_BLOG_VIDEO_PATH(POST_ID)).toBe(`/blog/${POST_ID}/video`)
    expect(ADMIN_BLOG_VIDEO_PATH(POST_ID, PostVideoKind.SHORT)).toBe(
      `/blog/${POST_ID}/video?kind=short`,
    )
  })

  it("switches between the video and the Short through its callback", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    const tabs = [...document.querySelectorAll("[data-e2e=admin-blog-video-tab]")]
    expect(tabs.map((tab) => [
      tab.textContent,
      tab.getAttribute("aria-selected"),
      tab.getAttribute("aria-keyshortcuts"),
      tab.nextElementSibling?.querySelector("[data-hotkey-hint]")?.textContent,
    ])).toEqual([
      ["Video", "true", "1", "1"],
      ["Short", "false", "2", "2"],
    ])
    await act(() => {
      tabs[1]!.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, button: 0 }) as unknown as Event,
      )
    })
    expect(calls).toContainEqual(["kind", PostVideoKind.SHORT])
    await mount(<AdminBlogVideoScreen {...props(calls, { kind: PostVideoKind.SHORT })} />)
    expect(find("[role=tab][aria-selected=true]").textContent).toBe("Short")
    await act(() => {
      window.document.body.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "1", bubbles: true }),
      )
    })
    expect(calls).toContainEqual(["kind", PostVideoKind.VIDEO])
  })

  it("says it is loading while the cuts are read", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { videos: null, form: null })} />)
    expect(find("[role=status]").getAttribute("aria-label")).toBe("Loading the video")
  })

  it("shows a failed read with a way to try again", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBlogVideoScreen
        {...props(calls, { videos: null, form: null, loadError: "Something went wrong." })}
      />,
    )
    expect(find("[data-e2e=admin-blog-video-load-error]").textContent).toContain(
      "Something went wrong.",
    )
    await click("[data-e2e=admin-blog-video-retry]")
    expect(calls).toEqual([["retry"]])
  })

  it("plays the cut of each kind from its own address, named by kind and cut number", async () => {
    const short = { ...draft, kind: PostVideoKind.SHORT, cutVersion: 5 }
    await mount(<AdminBlogVideoScreen {...props([], { videos: [draft, short] })} />)
    const player = find<HTMLVideoElement>("video")
    expect(player.getAttribute("src")).toBe("/files/video?v=2")
    expect(player.hasAttribute("controls")).toBe(true)
    expect(player.getAttribute("preload")).toBe("metadata")
    expect(player.getAttribute("aria-label")).toBe("Video, Cut 2")

    await mount(
      <AdminBlogVideoScreen
        {...props([], { videos: [draft, short], kind: PostVideoKind.SHORT })}
      />,
    )
    const shortPlayer = find<HTMLVideoElement>("video")
    expect(shortPlayer.getAttribute("src")).toBe("/files/short?v=5")
    expect(shortPlayer.getAttribute("aria-label")).toBe("Short, Cut 5")
  })

  it("replaces a player that failed with a message, and offers a new cut's player again", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    await act(() => {
      find("video").dispatchEvent(new window.Event("error") as unknown as Event)
    })
    expect(has("video")).toBe(false)
    expect(find("[data-e2e=admin-blog-video-player-error]").textContent).toContain(
      "The video could not be played",
    )

    await mount(<AdminBlogVideoScreen {...props([], { videos: [{ ...draft, cutVersion: 3 }] })} />)
    expect(find("video").getAttribute("src")).toBe("/files/video?v=3")
    expect(has("[data-e2e=admin-blog-video-player-error]")).toBe(false)
  })

  it("a kind with no cut says how to send one, and offers neither approve nor withdraw", async () => {
    await mount(
      <AdminBlogVideoScreen {...props([], { kind: PostVideoKind.SHORT, form: null })} />,
    )
    const empty = find("[data-e2e=admin-blog-video-empty]")
    expect(empty.textContent).toContain("No Short for this post yet")
    expect(empty.textContent).toContain("deno task video:send")
    expect(has("[data-e2e=admin-blog-video-approve]")).toBe(false)
    expect(has("[data-e2e=admin-blog-video-menu]")).toBe(false)
    expect(has("input:not([type=file]), textarea")).toBe(false)
  })

  it("a draft opens its text to edit, and every edit goes through its callback", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    expect(find("[data-e2e=admin-blog-video-status]").textContent).toContain("Draft")
    expect(find("[data-e2e=admin-blog-video-status]").textContent).toContain("Cut 2")
    expect(find<HTMLInputElement>("[data-e2e=admin-blog-video-title-field]").value).toBe(
      draft.title,
    )
    await type("[data-e2e=admin-blog-video-title-field]", "New title")
    expect(calls.at(-1)).toEqual(["change", { ...draftForm, title: "New title" }])
    await type("[data-e2e=admin-blog-video-description-field]", "More words")
    expect(calls.at(-1)).toEqual(["change", { ...draftForm, description: "More words" }])
    await type("[data-e2e=admin-blog-video-chapter-start-0]", "5")
    expect(calls.at(-1)).toEqual([
      "change",
      { ...draftForm, chapters: [{ start: "5", title: "Intro" }] },
    ])
  })

  it("adds and removes a chapter", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    await click("[data-e2e=admin-blog-video-chapter-add]")
    expect(calls.at(-1)).toEqual([
      "change",
      { ...draftForm, chapters: [...draftForm.chapters, { start: "", title: "" }] },
    ])
    await click("[data-e2e=admin-blog-video-chapter-remove-0]")
    expect(calls.at(-1)).toEqual(["change", { ...draftForm, chapters: [] }])
  })

  it("a draft's one primary action is Approve and schedule; Enter in a field saves instead", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    const approve = find<HTMLButtonElement>("[data-e2e=admin-blog-video-approve]")
    expect(approve.textContent).toBe("Approve and schedule")
    expect(approve.getAttribute("type")).toBe("button")
    expect(approve.disabled).toBe(false)
    expect(has("[data-e2e=admin-blog-video-menu]")).toBe(false)
    await click("[data-e2e=admin-blog-video-approve]")
    expect(calls).toEqual([["approve"]])
    await submit("[data-e2e=admin-blog-video-title-field]")
    expect(calls).toEqual([["approve"], ["save"]])
  })

  it("an approved cut shows its text read-only and offers Withdraw only in the menu, confirmed", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls, { videos: [approved], form: null })} />)
    expect(has("input:not([type=file]), textarea")).toBe(false)
    expect(has("[data-e2e=admin-blog-video-approve]")).toBe(false)
    const facts = find("[data-e2e=admin-blog-video-facts]").textContent
    expect(facts).toContain(draft.title)
    expect(facts).toContain("0:00 Intro")
    expect(find("[data-e2e=admin-blog-video-status]").textContent).toContain("Approved")
    expect(find("[data-e2e=admin-blog-video-status]").textContent).toContain("Anton")
    await click("[data-e2e=admin-blog-video-menu]")
    await click("[data-e2e=admin-blog-video-withdraw]")
    expect(calls).toEqual([])
    expect(find("[data-e2e=admin-blog-video-withdraw-dialog]").textContent).toContain(
      "Withdraw the approval?",
    )
    await click("[data-e2e=admin-blog-video-withdraw-confirm]")
    expect(calls).toEqual([["withdraw"]])
  })

  it("an approved cut a channel already sent cannot be withdrawn, and says why", async () => {
    const sent = { ...approved, sends: [send(PostVideoSendStatus.SENT)] }
    await mount(<AdminBlogVideoScreen {...read(sent)} />)
    await click("[data-e2e=admin-blog-video-menu]")
    const item = find<HTMLButtonElement>("[data-e2e=admin-blog-video-withdraw]")
    expect(item.disabled).toBe(true)
    expect(item.textContent).toContain("A channel already sent it")
  })

  it("a published cut is read-only, with neither approve nor withdraw", async () => {
    await mount(<AdminBlogVideoScreen {...read(published)} />)
    expect(find("[data-e2e=admin-blog-video-status]").textContent).toContain("Published")
    expect(has("input:not([type=file]), textarea")).toBe(false)
    expect(has("[data-e2e=admin-blog-video-approve]")).toBe(false)
    expect(has("[data-e2e=admin-blog-video-menu]")).toBe(false)
  })

  it("while an approve is on its way the form is disabled, refuses a second submit and shows busy", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls, { pending: "approve" })} />)
    expect(find("fieldset").hasAttribute("disabled")).toBe(true)
    expect(find("[data-e2e=admin-blog-video-approve]").getAttribute("aria-busy")).toBe("true")
    await submit("[data-e2e=admin-blog-video-title-field]")
    await click("[data-e2e=admin-blog-video-approve]")
    expect(calls).toEqual([])
  })

  it("while a withdraw is on its way the menu item is disabled and the dialog busy", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls, { videos: [approved], form: null })} />)
    await click("[data-e2e=admin-blog-video-menu]")
    await click("[data-e2e=admin-blog-video-withdraw]")
    await mount(
      <AdminBlogVideoScreen
        {...props(calls, { videos: [approved], form: null, pending: "withdraw" })}
      />,
    )
    expect(find("[data-e2e=admin-blog-video-withdraw-confirm]").getAttribute("aria-busy")).toBe(
      "true",
    )
    await click("[data-e2e=admin-blog-video-menu]")
    expect(find<HTMLButtonElement>("[data-e2e=admin-blog-video-withdraw]").disabled).toBe(true)
  })

  it("a refused withdraw says why in its dialog, which stays open", async () => {
    const calls: unknown[][] = []
    const why = "A channel already sent this video, so it can't be withdrawn."
    await mount(<AdminBlogVideoScreen {...props(calls, { videos: [approved], form: null })} />)
    await click("[data-e2e=admin-blog-video-menu]")
    await click("[data-e2e=admin-blog-video-withdraw]")
    await mount(
      <AdminBlogVideoScreen
        {...props(calls, { videos: [approved], form: null, withdrawError: why })}
      />,
    )
    expect(find("[data-e2e=admin-blog-video-withdraw-dialog]").textContent).toContain(why)
  })

  it("ties each field's message to its field and lands on the first one", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    await mount(
      <AdminBlogVideoScreen
        {...props([], {
          errors: { title: "Fill this in.", "chapters.0.start": "Use a whole number of seconds." },
        })}
      />,
    )
    const title = find("[data-e2e=admin-blog-video-title-field]")
    const titleError = document.getElementById(
      title.getAttribute("aria-describedby")!.split(" ").find((id) => id.endsWith("error"))!,
    )
    expect(titleError?.textContent).toContain("Fill this in.")
    const start = find("[data-e2e=admin-blog-video-chapter-start-0]")
    expect(
      start.getAttribute("aria-describedby")!.split(" ").map((id) =>
        document.getElementById(id)?.textContent
      ).join(" "),
    ).toContain("Use a whole number of seconds.")
    expect(focused()).toBe("admin-blog-video-title-field")
  })

  it("a refusal tied to no field shows under the form and takes focus: a newer cut on approve", async () => {
    const why = "A new cut arrived since you watched this one. Watch the new cut, then approve it."
    await mount(<AdminBlogVideoScreen {...props([])} />)
    await mount(<AdminBlogVideoScreen {...props([], { errors: { form: why } })} />)
    const error = find("[data-e2e=admin-blog-video-error]")
    expect(error.textContent).toContain(why)
    expect(error.contains(document.activeElement as unknown as Node)).toBe(true)
  })

  it("after an approve, focus lands on the cut's new status", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { pending: "approve" })} />)
    await mount(<AdminBlogVideoScreen {...read(approved)} />)
    expect(focused()).toBe("admin-blog-video-status")
  })

  it("after a withdraw, the dialog closes and focus lands on the title to edit", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls, { videos: [approved], form: null })} />)
    await click("[data-e2e=admin-blog-video-menu]")
    await click("[data-e2e=admin-blog-video-withdraw]")
    await mount(
      <AdminBlogVideoScreen
        {...props(calls, { videos: [approved], form: null, pending: "withdraw" })}
      />,
    )
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    expect(has("[data-e2e=admin-blog-video-withdraw-dialog]")).toBe(false)
    expect(focused()).toBe("admin-blog-video-title-field")
  })

  it("says no channel takes videos yet while none can", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { takesVideo: false })} />)
    expect(find("[data-e2e=admin-blog-video-sends-empty]").textContent).toContain(
      "No channel takes videos yet",
    )
  })

  it("says nothing was sent yet while a channel could take it", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    expect(find("[data-e2e=admin-blog-video-sends-empty]").textContent).toContain(
      "Nothing sent yet",
    )
  })

  it("lists each send with its channel and status, the link once sent and the reason it failed", async () => {
    const sends = [
      send(PostVideoSendStatus.QUEUED),
      send(PostVideoSendStatus.SENT, { url: "https://video.example.com/watch/1" }),
      send(PostVideoSendStatus.WITHDRAWN),
      send(PostVideoSendStatus.FAILED, { error: "The channel refused the file." }),
    ]
    await mount(<AdminBlogVideoScreen {...read({ ...approved, sends })} />)
    expect(has("[data-e2e=admin-blog-video-sends-empty]")).toBe(false)
    const rows = [...document.querySelectorAll("[data-e2e=admin-blog-video-send]")]
    expect(rows.map((row) =>
      row.querySelector("[data-e2e=admin-blog-video-send-status]")
        ?.textContent
    )).toEqual(["Queued", "Sent", "Withdrawn", "Failed"])
    expect(rows[0]!.textContent).toContain("Channel 1")
    expect(rows[1]!.querySelector("a")?.getAttribute("href")).toBe(
      "https://video.example.com/watch/1",
    )
    expect(rows[0]!.querySelector("a")).toBe(null)
    expect(rows[3]!.textContent).toContain("The channel refused the file.")
  })

  it("shows each of captions and thumbnail as Added or Missing, with Upload or Replace", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { videos: [{ ...draft, captions: true }] })} />)
    const captions = find("[data-e2e=admin-blog-video-captions-state]")
    const thumbnail = find("[data-e2e=admin-blog-video-thumbnail-state]")
    expect(captions.textContent).toBe("Added")
    expect(thumbnail.textContent).toBe("Missing")
    expect(find("#blog-video-captions").textContent).toContain("Replace captions")
    expect(find("#blog-video-thumbnail").textContent).toContain("Upload thumbnail")
  })

  it("passes the chosen file on with its asset, and nothing when the choice is empty", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    const talk = new File(["WEBVTT\n"], "talk.vtt", { type: "text/vtt" })
    await choose("#blog-video-captions-input", [talk])
    await choose("#blog-video-thumbnail-input", [])
    expect(calls).toEqual([["upload", "captions", talk]])
  })

  it("passes a file the picker would refuse on too, so the server says why", async () => {
    const calls: unknown[][] = []
    await mount(<AdminBlogVideoScreen {...props(calls)} />)
    const srt = new File(["1\n"], "talk.srt", { type: "application/x-subrip" })
    await choose("#blog-video-captions-input", [srt])
    expect(calls).toEqual([["upload", "captions", srt]])
  })

  it("shows the server's refusal next to its row, tied to the button", async () => {
    const why = "This is not a WebVTT file."
    await mount(<AdminBlogVideoScreen {...props([], { assetErrors: { captions: why } })} />)
    const error = find("[data-e2e=admin-blog-video-captions-error]")
    expect(error.textContent).toBe(why)
    expect(find("#blog-video-captions").getAttribute("aria-describedby")).toBe(error.id)
    expect(find("[data-e2e=admin-blog-video-thumbnail-error]").textContent).toBe("")
  })

  it("busies its own button and disables the other while an upload is on its way", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { pending: "captions" })} />)
    expect(find("#blog-video-captions").getAttribute("aria-busy")).toBe("true")
    expect(find<HTMLButtonElement>("#blog-video-thumbnail").disabled).toBe(true)
  })

  it("warns before an upload that an approved cut becomes a draft; a draft shows no warning", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    expect(find("[data-e2e=admin-blog-video-assets]").textContent).not.toContain("draft again")
    await mount(<AdminBlogVideoScreen {...read(approved)} />)
    expect(find("[data-e2e=admin-blog-video-assets]").textContent).toContain(
      "Replacing either file makes this cut a draft again. It then needs a new approval.",
    )
    expect(has("#blog-video-captions")).toBe(true)
  })

  it("locks the files, keeping their badges, once a channel sent the cut or it is published", async () => {
    const sent = { ...approved, captions: true, sends: [send(PostVideoSendStatus.SENT)] }
    for (const video of [sent, { ...published, captions: true }]) {
      await mount(<AdminBlogVideoScreen {...read(video)} />)
      expect(has("#blog-video-captions")).toBe(false)
      expect(has("#blog-video-thumbnail")).toBe(false)
      expect(find("[data-e2e=admin-blog-video-captions-state]").textContent).toBe("Added")
      expect(find("[data-e2e=admin-blog-video-assets]").textContent).toContain("locked")
    }
  })

  it("leaves focus where it was after an upload finishes", async () => {
    await mount(<AdminBlogVideoScreen {...props([], { pending: "thumbnail" })} />)
    find("#blog-video-thumbnail").focus()
    await mount(<AdminBlogVideoScreen {...props([])} />)
    expect(document.activeElement?.id).toBe("blog-video-thumbnail")
  })

  const candidates: PostVideoDetail["thumbnailCandidates"] = [
    { name: "thumb-1", chosen: true },
    { name: "thumb-2", chosen: false },
    { name: "thumb-2-text", chosen: false },
  ]
  const tile = (name: string) => `[data-e2e=admin-blog-video-candidate-${name}]`

  it(`keeps badges without the replacement warning or candidate images when Files is off`, async () => {
    const cut = { ...approved, captions: true, thumbnail: false, thumbnailCandidates: candidates }
    await mount(<AdminBlogVideoScreen {...read(cut, { onUpload: undefined })} />)
    expect(find("[data-e2e=admin-blog-video-captions-state]").textContent).toBe("Added")
    expect(find("[data-e2e=admin-blog-video-thumbnail-state]").textContent).toBe("Missing")
    expect(find("[data-e2e=admin-blog-video-assets]").textContent).not.toContain("draft again")
    expect(has("[data-e2e=admin-blog-video-candidates]")).toBe(false)
  })

  it("shows each thumbnail candidate of the cut, the chosen one pressed", async () => {
    await mount(
      <AdminBlogVideoScreen
        {...props([], { videos: [{ ...draft, thumbnailCandidates: candidates }] })}
      />,
    )
    const buttons = [...document.querySelectorAll("[data-e2e=admin-blog-video-candidates] button")]
    expect(buttons.map((button) => [button.textContent, button.getAttribute("aria-pressed")]))
      .toEqual([["Image 1", "true"], ["Image 2", "false"], ["Image 2 with text", "false"]])
    expect(find(`${tile("thumb-2-text")} img`).getAttribute("src")).toBe(
      "/files/video/candidates/thumb-2-text?v=2",
    )
  })

  it("shows no image picker for a cut without candidates", async () => {
    await mount(<AdminBlogVideoScreen {...props([])} />)
    expect(has("[data-e2e=admin-blog-video-candidates]")).toBe(false)
  })

  it("passes a picked candidate on, and nothing when the chosen one is pressed", async () => {
    const calls: unknown[][] = []
    await mount(
      <AdminBlogVideoScreen
        {...props(calls, { videos: [{ ...draft, thumbnailCandidates: candidates }] })}
      />,
    )
    await click(`${tile("thumb-1")} button`)
    await click(`${tile("thumb-2")} button`)
    expect(calls).toEqual([["choose", "thumb-2"]])
  })

  it("busies the picked candidate, keeps its focus and disables the others", async () => {
    const videos = [{ ...draft, thumbnailCandidates: candidates }]
    await mount(<AdminBlogVideoScreen {...props([], { videos })} />)
    const picked = find<HTMLButtonElement>(`${tile("thumb-2")} button`)
    picked.focus()
    await mount(<AdminBlogVideoScreen {...props([], { videos, pending: "thumb-2" })} />)
    expect(picked.getAttribute("aria-busy")).toBe("true")
    expect(find<HTMLButtonElement>(`${tile("thumb-1")} button`).disabled).toBe(true)
    await mount(<AdminBlogVideoScreen {...props([], { videos })} />)
    expect(document.activeElement).toBe(picked)
  })

  it("shows the candidates of a locked cut without buttons, the chosen one named so", async () => {
    await mount(
      <AdminBlogVideoScreen {...read({ ...published, thumbnailCandidates: candidates })} />,
    )
    expect(has("[data-e2e=admin-blog-video-candidates] button")).toBe(false)
    expect(find(tile("thumb-1")).textContent).toBe("Image 1Chosen")
    expect(find(tile("thumb-2")).textContent).toBe("Image 2")
  })

  it("shows no English outside the catalog", async () => {
    const sends = [send(PostVideoSendStatus.FAILED, { error: "Refused." })]
    const format = createFormatters({ locale: "en-GB", timeZone: "UTC", hourCycle: "h23" })
    await mount(
      <I18nContext.Provider value={ADMIN_PSEUDO}>
        <FormatContext.Provider value={format}>
          <AdminBlogVideoScreen
            {...props([], { videos: [{ ...draft, sends, thumbnailCandidates: candidates }] })}
          />
        </FormatContext.Provider>
      </I18nContext.Provider>,
    )
    // Data: the post's, the channel's and the chapter's names, the refusal and the zone's name.
    const data = ["Fast forms", "Channel 4", "Refused.", "Intro", "UTC · GMT+0"]
    expect(englishLeft(document.body, data)).toEqual([])
  })
})
