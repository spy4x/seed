/**
 * Changing a cut on its transcript, driven in a browser DOM (happy-dom): what each row and state
 * shows, what the buttons and the keys ask for, when a cut can be approved and where focus goes.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { useState } from "preact/hooks"
import {
  type PostVideoDetail,
  type PostVideoEditList,
  type PostVideoEdits,
  PostVideoKind,
  PostVideoStatus,
} from "@domain/blog"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import { AdminBlogVideoScreen, type AdminBlogVideoScreenProps } from "./blog-video.tsx"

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

/** Ten sentences of 10 s: the second is a retake, the fourth a silence, the Short is the first six. */
const TEXTS = Array.from({ length: 10 }, (_, i) => `Sentence ${i}.`)
const review: NonNullable<PostVideoDetail["review"]> = {
  recordingSeconds: 100,
  words: TEXTS.map((text, i) => ({ text, start: i * 10, end: i * 10 + 9 })),
  keeps: [{ start: 0, end: 10 }, { start: 20, end: 30 }, { start: 40, end: 100 }],
  cuts: [
    { start: 10, end: 20, reason: "retake", note: "Said again below." },
    { start: 30, end: 40, reason: "silence" },
  ],
  chapters: [{ start: 0, title: "Intro" }],
  shorts: [{ start: 0, end: 60, title: "The Short" }],
  titles: ["First title", "Second title", "Third title"],
}
/** The open request: the retake is back. */
const asked: PostVideoEditList = {
  cuts: [],
  chapters: review.chapters,
  shorts: review.shorts,
}

const video: PostVideoDetail = {
  id: "0195f0b4-3c1e-7a00-8000-0000000000bb",
  postId: "0195f0b4-3c1e-7a00-8000-0000000000aa",
  kind: PostVideoKind.VIDEO,
  contentType: "video/mp4",
  size: 12,
  status: PostVideoStatus.DRAFT,
  cutVersion: 2,
  approvedAt: null,
  review,
  changesRequested: null,
  approvedByName: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  title: "Fast forms",
  description: "Words",
  chapters: [],
  publishAt: null,
  captions: false,
  thumbnail: false,
  thumbnailCandidates: [],
  sends: [],
}
const short: PostVideoDetail = {
  ...video,
  id: "0195f0b4-3c1e-7a00-8000-0000000000cc",
  kind: PostVideoKind.SHORT,
  review: null,
}
const requested: PostVideoDetail = { ...video, changesRequested: asked }

let calls: unknown[][] = []
/** Changes the mounted page's props, as the app's answer would. */
let set: (extra: Partial<AdminBlogVideoScreenProps>) => Promise<void>

/** The page as the app wires it: the edits, the tab and the form are kept, the rest is recorded. */
function Page({ initial }: { initial: Partial<AdminBlogVideoScreenProps> }) {
  const [extra, setExtra] = useState(initial)
  const [edits, setEdits] = useState<PostVideoEdits | null>(null)
  const [kind, setKind] = useState(initial.kind ?? PostVideoKind.VIDEO)
  const [form, setForm] = useState({
    title: "Fast forms",
    description: "Words",
    chapters: [],
    publishAt: null as string | null,
  } as NonNullable<AdminBlogVideoScreenProps["form"]>)
  set = (more) => act(() => setExtra({ ...extra, ...more }))
  return (
    <AdminBlogVideoScreen
      postId={video.postId}
      postTitle="Fast forms"
      videos={[video, short]}
      loadError={null}
      onRetry={() => {}}
      errors={{}}
      pending={null}
      assetErrors={{}}
      onUpload={() => {}}
      onChoose={() => {}}
      candidateUrl={() => "/files/candidate"}
      withdrawError={null}
      onSave={() => void calls.push(["save"])}
      onApprove={() => void calls.push(["approve"])}
      onWithdraw={() => {}}
      onWithdrawClose={() => {}}
      fileUrl={() => "/files/video"}
      changesError={null}
      onRequestChanges={() => void calls.push(["request"])}
      onCancelRequest={() => void calls.push(["cancel"])}
      form={form}
      {...extra}
      kind={kind}
      onKindChange={setKind}
      onChange={setForm}
      edits={extra.edits ?? edits}
      onEdits={(next) => {
        calls.push(["edits", next])
        setEdits(next)
      }}
    />
  )
}

async function open(extra: Partial<AdminBlogVideoScreenProps> = {}, pseudo = false) {
  calls = []
  root = document.createElement("div")
  document.body.append(root)
  const page = <Page initial={extra} />
  await act(() =>
    render(
      pseudo ? <I18nContext.Provider value={ADMIN_PSEUDO}>{page}</I18nContext.Provider> : page,
      root!,
    )
  )
}

const e2e = (name: string) => `[data-e2e=admin-blog-video-${name}]`
const TRANSCRIPT = e2e("transcript")
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)]
const has = (selector: string) => all(selector).length > 0
function find<T extends HTMLElement = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}
const text = (name: string) => find(e2e(name)).textContent
const rows = () => all(`${TRANSCRIPT} li button`)
const last = (kind: string) => calls.findLast(([one]) => one === kind)?.[1] as PostVideoEdits | null
const isOff = (name: string) => find<HTMLButtonElement>(e2e(name)).disabled
const focused = () => document.activeElement as HTMLElement | null

async function click(target: string | HTMLElement): Promise<void> {
  const element = typeof target === "string" ? find(target) : target
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
  })
}

/** Presses the key at `code`, which types `key`, on what has focus. */
async function press(code: string, key = code, more: Record<string, boolean> = {}) {
  const event = new window.KeyboardEvent("keydown", {
    code,
    key,
    bubbles: true,
    cancelable: true,
    ...more,
  }) as unknown as Event
  await act(() => void focused()!.dispatchEvent(event))
}

describe("picking a row", () => {
  it("shows the first row picked, and the pick stays when focus goes to the buttons", async () => {
    await open()
    expect(rows().map((row) => row.getAttribute("aria-current"))[0]).toBe("true")
    expect(text("row-actions")).toContain(TEXTS[0])
    await click(rows()[2])
    expect(rows().flatMap((row, i) => row.getAttribute("aria-current") ? [i] : [])).toEqual([2])
    await act(() => find(e2e("toggle")).focus())
    expect(rows().flatMap((row, i) => row.getAttribute("aria-current") ? [i] : [])).toEqual([2])
    expect(text("row-actions")).toContain(TEXTS[2])
  })

  it("is one Tab stop, and the arrows pick removed rows too", async () => {
    await open()
    await act(() => rows()[0].focus())
    await press("ArrowDown")
    expect(rows().indexOf(focused()!)).toBe(1)
    expect(rows().flatMap((row, i) => row.tabIndex === 0 ? [i] : [])).toEqual([1])
    expect(text("toggle")).toBe("Restore")
    await press("End")
    expect(rows().indexOf(focused()!)).toBe(9)
    await press("Home")
    expect(rows().indexOf(focused()!)).toBe(0)
  })

  it("moves the player to a kept row's start and to where a removed one was", async () => {
    await open()
    const player = find<HTMLVideoElement>("video")
    await click(rows()[1])
    expect(player.currentTime).toBe(10)
    await click(rows()[4])
    expect(player.currentTime).toBe(20)
  })

  it("still takes changes when the player failed", async () => {
    await open()
    await act(() => void find("video").dispatchEvent(new window.Event("error") as unknown as Event))
    await click(rows()[1])
    await click(e2e("toggle"))
    expect(last("edits")?.cuts).toEqual([])
  })

  it("offers nothing for a silence and says why", async () => {
    await open()
    await click(rows()[3])
    expect(text("row-actions")).toContain("Silences are always removed.")
    expect(all(`${e2e("row-actions")} button`)).toEqual([])
    await press("KeyR", "r")
    expect(last("edits")).toBe(undefined)
  })

  it("offers a removed row only Restore, and its keys do no more", async () => {
    await open()
    await click(rows()[1])
    expect(all(`${e2e("row-actions")} button`).map((one) => one.textContent)).toEqual(["Restore"])
    await act(() => rows()[1].focus())
    await press("KeyS", "s")
    await press("KeyE", "e")
    expect(last("edits")).toBe(undefined)
  })
})

describe("changing the cut", () => {
  it("marks what will be restored and removed in words, and keeps the editor's reason", async () => {
    await open()
    await click(rows()[1])
    await click(e2e("toggle"))
    expect(rows()[1].textContent).toContain("Will be restored")
    expect(rows()[1].textContent).toContain("Removed: retakeSaid again below.")
    expect(rows()[1].querySelector("del")).toBe(null)
    expect(text("said")).toBe("Will be restored. Short: 50 s (30 to 55 s)")
    await click(rows()[7])
    await click(e2e("toggle"))
    expect(rows()[7].textContent).toContain("Will be removed")
    expect(rows()[7].querySelector("del")?.textContent).toBe(TEXTS[7])
    expect(text("changes-count")).toBe("2 changes not requested yet")
    expect(last("edits")).toEqual({
      cuts: [{ start: 70, end: 80, reason: "off-topic" }],
      short: { start: 0, end: 60 },
    })
  })

  it("undoes a change with the opposite one, which leaves nothing to request", async () => {
    await open()
    await click(rows()[1])
    await click(e2e("toggle"))
    expect(text("toggle")).toBe("Remove")
    await click(e2e("toggle"))
    expect(last("edits")).toBe(null)
    expect(has(e2e("request"))).toBe(false)
    expect(has(e2e("changes-count"))).toBe(false)
  })

  it("starts and ends the Short at a row and shows where", async () => {
    await open()
    await click(rows()[2])
    await click(e2e("short-start"))
    await click(rows()[6])
    await click(e2e("short-end"))
    expect(last("edits")?.short).toEqual({ start: 20, end: 70 })
    expect(rows().flatMap((row, i) => row.textContent!.includes("Short starts") ? [i] : []))
      .toEqual([2])
    expect(rows().flatMap((row, i) => row.textContent!.includes("Short ends") ? [i] : []))
      .toEqual([6])
    expect(rows().flatMap((row, i) => row.textContent!.includes("In the Short") ? [i] : []))
      .toEqual([3, 4, 5])
    expect(text("short-length")).toBe("Short: 40 s (30 to 55 s)")
  })

  it("takes R, S and E by the key's place, only without modifiers and not held down", async () => {
    await open()
    await act(() => rows()[1].focus())
    await press("KeyR", "r", { ctrlKey: true })
    await press("KeyR", "R", { shiftKey: true })
    await press("KeyR", "r", { repeat: true })
    expect(last("edits")).toBe(undefined)
    await press("KeyR", "\u043a")
    expect(last("edits")?.cuts).toEqual([])
    expect(rows().indexOf(focused()!)).toBe(1)
    await press("KeyS", "\u0633")
    expect(last("edits")?.short).toEqual({ start: 10, end: 60 })
    await act(() => rows()[5].focus())
    await press("KeyE", "e")
    expect(rows()[5].textContent).toContain("Short ends")
    calls = []
    await act(() => find(e2e("toggle")).focus())
    await press("KeyR", "r")
    expect(calls).toEqual([])
  })

  it("sends nothing while the Short's length is not allowed, and focuses the line that says so", async () => {
    await open()
    await click(rows()[7])
    await click(e2e("short-end"))
    expect(text("short-length")).toBe("Short: 60 s. Too long, it can be at most 55 s.")
    await click(e2e("request"))
    expect(focused()?.dataset.e2e).toBe("admin-blog-video-short-length")
    await click(rows()[2])
    await click(e2e("short-end"))
    expect(text("short-length")).toBe("Short: 20 s. Too short, it needs at least 30 s.")
    await click(e2e("request"))
    expect(calls).not.toContainEqual(["request"])
  })

  it("sends nothing when every sentence is removed, and focuses the line that says so", async () => {
    await open()
    for (const i of [0, 2, 4, 5, 6, 7, 8, 9]) {
      await click(rows()[i])
      await click(e2e("toggle"))
    }
    expect(text("nothing-left")).toContain("Nothing would be left in the video.")
    await click(e2e("request"))
    expect(focused()?.dataset.e2e).toBe("admin-blog-video-nothing-left")
    expect(calls).not.toContainEqual(["request"])
  })

  it("asks before discarding, then goes back to what was saved and to the status", async () => {
    await open()
    await click(rows()[1])
    await click(e2e("toggle"))
    await click(e2e("discard"))
    expect(text("changes-dialog")).toContain("The transcript goes back to what was last saved.")
    await click(e2e("changes-confirm"))
    expect(last("edits")).toBe(null)
    expect(has(e2e("changes-dialog"))).toBe(false)
    expect(focused()?.id).toBe("blog-video-status")
  })
})

describe("requesting the changes", () => {
  it("sends once, then lands on the status, which says what comes next", async () => {
    await open()
    await click(rows()[1])
    await click(e2e("toggle"))
    await click(e2e("request"))
    await set({ pending: "request" })
    expect(text("request")).toContain("Requesting…")
    await click(e2e("request"))
    expect(calls.filter(([one]) => one === "request").length).toBe(1)
    calls = []
    await click(e2e("toggle"))
    await act(() => rows()[1].focus())
    for (const code of ["KeyR", "KeyS", "KeyE"]) await press(code)
    expect(calls).toEqual([])
    await set({ pending: null, videos: [requested, short] })
    expect(focused()?.id).toBe("blog-video-status")
    expect(text("status")).toContain("Changes requested")
    expect(text("status")).toContain("Next, make a new cut")
  })

  it("shows a refusal in the transcript, focuses it and keeps the edits", async () => {
    await open()
    await click(rows()[1])
    await click(e2e("toggle"))
    await set({ pending: "request" })
    await set({ pending: null, changesError: "You are offline." })
    expect(text("changes-error")).toContain("You are offline.")
    expect(find(e2e("changes-error")).contains(focused())).toBe(true)
    expect(text("changes-count")).toBe("1 change not requested yet")
    expect(has(`form ${e2e("changes-error")}`)).toBe(false)
  })

  it("shows why it was refused when no change can be made any more", async () => {
    await open({ videos: [{ ...video, review: null, cutVersion: 3 }, short] })
    await set({ changesError: "A newer cut arrived." })
    expect(text("changes-error")).toContain("A newer cut arrived.")
  })

  it("counts an open request's changes, and offers to update it once it is edited", async () => {
    await open({ videos: [requested, short] })
    expect(text("changes-count")).toBe("1 change requested")
    expect(rows()[1].textContent).toContain("Will be restored")
    expect(has(e2e("request"))).toBe(false)
    await click(rows()[7])
    await click(e2e("toggle"))
    expect(text("changes-count")).toBe("1 change not requested yet")
    expect(text("request")).toBe("Update request")
  })

  it("offers to cancel a request edited back to the cut on screen", async () => {
    await open({ videos: [requested, short] })
    await click(rows()[1])
    await click(e2e("toggle"))
    expect(rows()[1].textContent).not.toContain("Will be")
    expect(has(e2e("request"))).toBe(false)
    await click(e2e("undo-request"))
    await click(e2e("changes-confirm"))
    expect(calls).toContainEqual(["cancel"])
  })

  it("asks before cancelling a request, then lands on the status", async () => {
    await open({ videos: [requested, short] })
    await click(e2e("cancel-request"))
    expect(text("changes-dialog")).toContain("The requested changes will be lost.")
    expect(text("changes-dialog")).toContain("Keep request")
    expect(calls).toEqual([])
    await click(e2e("changes-confirm"))
    expect(calls).toEqual([["cancel"]])
    await set({ pending: "cancelRequest" })
    expect(text("cancel-request")).toContain("Cancelling…")
    await set({ pending: null, videos: [video, short] })
    expect(focused()?.id).toBe("blog-video-status")
    expect(has(e2e("cancel-request"))).toBe(false)
    expect(isOff("approve")).toBe(false)
  })
})

describe("approving while the cut may change", () => {
  it("is off for the video and the Short while a request is open, and leads to it", async () => {
    for (const kind of [PostVideoKind.VIDEO, PostVideoKind.SHORT]) {
      await open({ videos: [requested, short], kind })
      expect(isOff("approve")).toBe(true)
      expect(text("status")).toContain("Changes requested")
      expect(text("approve-reason")).toBe(
        "To approve, wait for the new cut or cancel the request.",
      )
      expect(find(e2e("approve")).getAttribute("aria-describedby")).toBe(
        find(e2e("approve-reason")).id,
      )
      await click(e2e("approve-go"))
      expect(focused()?.id).toBe("blog-video-status")
      expect(has(e2e("cancel-request"))).toBe(true)
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })

  it("is off on both tabs while edits are not requested, and leads to the picked row", async () => {
    for (const kind of [PostVideoKind.VIDEO, PostVideoKind.SHORT]) {
      await open({ kind, edits: { cuts: [], short: { start: 0, end: 60 } } })
      expect(isOff("approve")).toBe(true)
      expect(text("approve-reason")).toContain("first request or discard")
      await click(e2e("approve-go"))
      expect(rows().indexOf(focused()!)).toBe(0)
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })

  it("leaves Save draft on", async () => {
    await open({ videos: [requested, short] })
    expect(isOff("save")).toBe(false)
    const form = find(e2e("save")).closest("form")!
    await act(async () => {
      form.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }) as unknown as Event,
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(calls).toEqual([["save"]])
  })

  it("leaves an approved Short as it is beside a video with a request", async () => {
    const approved = {
      ...short,
      status: PostVideoStatus.APPROVED,
      approvedByName: "Anton",
      approvedAt: "2026-12-02T10:00:00.000Z",
    }
    await open({ videos: [requested, approved], kind: PostVideoKind.SHORT, form: null })
    expect(text("status")).toContain("Approved by Anton")
    expect(text("status")).not.toContain("Changes requested")
  })

  it("shows no more than one filled button besides the page's own while editing", async () => {
    await open()
    const filled = find(e2e("approve")).className
    await click(rows()[1])
    await click(e2e("toggle"))
    expect(find(e2e("approve")).className).not.toBe(filled)
    expect(find(e2e("approve")).className).toBe(find(e2e("save")).className)
  })
})

describe("a transcript that takes no changes", () => {
  it("is read-only once approved or published, or when no request can be made from it", async () => {
    const states: Partial<PostVideoDetail>[] = [
      { status: PostVideoStatus.APPROVED },
      { status: PostVideoStatus.PUBLISHED },
      { review: { ...review, shorts: [] } },
      { review: { ...review, chapters: [] } },
    ]
    for (const state of states) {
      await open({ videos: [{ ...video, ...state }] })
      expect(rows().length).toBe(8)
      expect(has(e2e("row-actions"))).toBe(false)
      expect(has(e2e("summary"))).toBe(false)
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })
})

describe("the suggested titles", () => {
  it("fill the title field, check the one in it and send nothing", async () => {
    await open()
    const options = () => all(e2e("title-option"))
    expect(options().map((one) => one.textContent)).toEqual(review.titles)
    expect(options().map((one) => one.getAttribute("aria-pressed"))).toEqual(
      ["false", "false", "false"],
    )
    await click(options()[1])
    expect(find<HTMLInputElement>(e2e("title-field")).value).toBe("Second title")
    expect(options().map((one) => one.getAttribute("aria-pressed"))).toEqual(
      ["false", "true", "false"],
    )
    expect(calls).toEqual([])
  })

  it("are left out when the review has none", async () => {
    await open({ videos: [{ ...video, review: { ...review, titles: [] } }, short] })
    expect(has(e2e("title-option"))).toBe(false)
    expect(document.body.textContent).not.toContain("Suggested titles")
  })
})

it("every word of a changed and of a requested cut comes from the catalog", async () => {
  const data = [...TEXTS, "Said again below.", ...review.titles, "Fast forms", "Words"]
  await open({ videos: [requested, short] }, true)
  await click(rows()[1])
  await click(e2e("toggle"))
  await click(rows()[7])
  await click(e2e("toggle"))
  for (const part of ["transcript", "status", "approve-reason", "approve-go", "summary"]) {
    expect(englishLeft(find(e2e(part)), data)).toEqual([])
  }
  await click(e2e("discard"))
  expect(englishLeft(find(e2e("changes-dialog")), data)).toEqual([])
})
