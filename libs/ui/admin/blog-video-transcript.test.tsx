/**
 * The video page's transcript, driven in a browser DOM (happy-dom): what it shows of a cut's
 * review, where a sentence moves the player, and what stands in for it.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { type PostVideoDetail, PostVideoKind, PostVideoStatus } from "@domain/blog"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { ADMIN_PSEUDO, englishLeft } from "../shell/i18n-testing.ts"
import { AdminBlogVideoScreen } from "./blog-video.tsx"

const window = new Window({ url: "http://admin.localhost/" })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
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

async function mount(node: VNode): Promise<void> {
  root = document.createElement("div")
  document.body.append(root)
  await act(() => render(node, root!))
}

const all = <T extends Element = HTMLElement>(selector: string) =>
  [...document.querySelectorAll(selector)] as unknown as T[]
const texts = (selector: string) => all(selector).map((one) => one.textContent)

const review: NonNullable<PostVideoDetail["review"]> = {
  recordingSeconds: 80,
  words: [
    { text: "Keep", start: 0, end: 0.4 },
    { text: "this.", start: 0.5, end: 0.9 },
    { text: "Drop", start: 1.2, end: 1.5 },
    { text: "that.", start: 1.6, end: 1.9 },
    { text: "Seek", start: 72.2, end: 72.6 },
    { text: "here.", start: 72.7, end: 73 },
  ],
  keeps: [{ start: 0, end: 1 }, { start: 2, end: 75 }],
  cuts: [{ start: 1, end: 2, reason: "retake", note: "Said again below." }],
  chapters: [],
  shorts: [],
  titles: [],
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
  approvedByName: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
  title: null,
  description: null,
  chapters: [],
  publishAt: null,
  captions: false,
  changesRequested: null,
  thumbnail: false,
  thumbnailCandidates: [],
  sends: [],
}

function page(one: Partial<PostVideoDetail> = {}) {
  const shown = { ...video, ...one }
  const nothing = () => {}
  return (
    <AdminBlogVideoScreen
      postId={shown.postId}
      postTitle="Fast forms"
      kind={shown.kind}
      onKindChange={nothing}
      videos={[shown]}
      loadError={null}
      onRetry={nothing}
      form={null}
      errors={{}}
      pending={null}
      assetErrors={{}}
      onUpload={nothing}
      withdrawError={null}
      onChange={nothing}
      onSave={nothing}
      onApprove={nothing}
      onWithdraw={nothing}
      onWithdrawClose={nothing}
      edits={null}
      changesError={null}
      onEdits={nothing}
      onRequestChanges={nothing}
      onCancelRequest={nothing}
      fileUrl={() => "/files/video"}
      onChoose={nothing}
      candidateUrl={() => "/files/candidate"}
    />
  )
}

const TRANSCRIPT = "[data-e2e=admin-blog-video-transcript]"
const KEPT = "[data-e2e=admin-blog-video-kept]"
const REMOVED = "[data-e2e=admin-blog-video-removed]"
const NOTE = "[data-e2e=admin-blog-video-no-transcript]"

/** Three kept sentences with a removed passage between the first two. */
const three: typeof review = {
  ...review,
  words: [
    { text: "One.", start: 0, end: 0.4 },
    { text: "Drop.", start: 1.2, end: 1.6 },
    { text: "Two.", start: 2, end: 2.4 },
    { text: "Three.", start: 3, end: 3.4 },
  ],
  keeps: [{ start: 0, end: 1 }, { start: 2, end: 5 }],
}

const buttons = () => all<HTMLButtonElement>(`${KEPT} button`)
/** Which sentences Tab stops on. */
const stops = () => buttons().flatMap((button, at) => button.tabIndex === 0 ? [at] : [])
const focused = () => buttons().indexOf(document.activeElement as unknown as HTMLButtonElement)

/** Presses `key` on the focused sentence and says whether the press was prevented. */
async function press(key: string, modifier: Record<string, boolean> = {}): Promise<boolean> {
  const event = new window.KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
    ...modifier,
  }) as unknown as Event
  await act(() => {
    document.activeElement!.dispatchEvent(event)
  })
  return event.defaultPrevented
}

describe("the video page's transcript", () => {
  it("shows kept sentences at their cut time and removed ones struck through with why", async () => {
    await mount(page())
    expect(texts(`${KEPT} button`)).toEqual(["0:00Keep this.", "1:11Seek here."])
    expect(texts(`${TRANSCRIPT} del`)).toEqual(["Drop that."])
    expect(texts(`${REMOVED} span`)).toEqual(["0:01", "Removed: retake"])
    expect(all(`${TRANSCRIPT} del button, ${TRANSCRIPT} button del, ${REMOVED} button`))
      .toEqual([])
    expect(all(`${TRANSCRIPT} ul`)[0].hasAttribute("tabindex")).toBe(false)
  })

  it("puts the editor's note on a line of its own that takes its direction from its text", async () => {
    await mount(page())
    const notes = all(`${REMOVED} p`)
    expect(notes.map((one) => [one.textContent, one.getAttribute("dir")])).toEqual([
      ["Said again below.", "auto"],
    ])
    for (const note of [undefined, ""]) {
      const cuts = [{ ...review.cuts[0], note }]
      await act(() => render(page({ review: { ...review, cuts } }), root!))
      expect(texts(`${REMOVED} p`)).toEqual([])
    }
  })

  it("makes the transcript one Tab stop, at first on the first kept sentence", async () => {
    await mount(page({ review: three }))
    expect(buttons().map((button) => button.tabIndex)).toEqual([0, -1, -1])
  })

  it("moves between kept sentences with the arrows, Home and End", async () => {
    await mount(page({ review: three }))
    await act(() => buttons()[0].focus())
    for (
      const [key, at] of [["ArrowDown", 1], ["ArrowDown", 2], ["ArrowUp", 1], ["Home", 0], [
        "End",
        2,
      ]] as const
    ) {
      expect(await press(key)).toBe(true)
      expect([key, focused(), stops()]).toEqual([key, at, [at]])
    }
  })

  it("stays on the last or first sentence and scrolls the box to that edge", async () => {
    await mount(page({ review: three }))
    const box = all(`${TRANSCRIPT} ul`)[0]
    Object.defineProperty(box, "scrollHeight", { value: 900 })
    for (
      const [sentence, key, top] of [[2, "ArrowDown", 900], [2, "End", 900], [0, "ArrowUp", 0], [
        0,
        "Home",
        0,
      ]] as const
    ) {
      await act(() => buttons()[sentence].focus())
      box.scrollTop = 300
      expect(await press(key)).toBe(true)
      expect([key, focused(), box.scrollTop]).toEqual([key, sentence, top])
    }
  })

  it("leaves a key with Ctrl, Meta, Alt or Shift, and any other key, to the browser", async () => {
    await mount(page({ review: three }))
    await act(() => buttons()[1].focus())
    for (const modifier of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) {
      expect(await press("ArrowDown", { [modifier]: true })).toBe(false)
      expect(focused()).toBe(1)
    }
    for (const key of ["Enter", " ", "Tab", "PageDown"]) {
      expect(await press(key)).toBe(false)
    }
  })

  it("makes a clicked sentence the Tab stop", async () => {
    await mount(page({ review: three }))
    await act(() => buttons()[2].click())
    expect(stops()).toEqual([2])
  })

  it("keeps exactly one Tab stop when a shorter review replaces the one shown", async () => {
    await mount(page({ review: three }))
    await act(() => buttons()[2].focus())
    await act(() => render(page({ review: { ...three, words: three.words.slice(0, 3) } }), root!))
    expect(buttons().length).toBe(2)
    expect(stops()).toEqual([0])
  })

  it("lets the box take focus when nothing was kept", async () => {
    await mount(page({ review: { ...review, keeps: [] } }))
    expect(all(`${TRANSCRIPT} button`)).toEqual([])
    expect(all(`${TRANSCRIPT} ul`)[0].getAttribute("tabindex")).toBe("0")
  })

  it("lets only the portrait Short's player take the full width past 48 rem", async () => {
    await mount(page())
    expect(all("video")[0].classList.contains("max-w-full")).toBe(false)
    expect(all("video")[0].classList.contains("max-w-3xl")).toBe(true)
    await act(() => render(page({ kind: PostVideoKind.SHORT, review: null }), root!))
    expect(all("video")[0].classList.contains("max-w-full")).toBe(true)
  })

  it("names each reason, and says so when a passage was cut without one", async () => {
    const words = ["One.", "Two.", "Three."].map((text, at) => ({
      text,
      start: at * 2 + 0.2,
      end: at * 2 + 0.8,
    }))
    const cuts = (["silence", "filler", "off-topic"] as const).map((reason, at) => ({
      start: at * 2,
      end: at * 2 + 1,
      reason,
      note: "",
    }))
    const removed = { ...review, words, cuts, keeps: [{ start: 20, end: 30 }] }
    await mount(page({ review: removed }))
    expect(texts(`${REMOVED} span`)).toEqual([
      "0:00",
      "Removed: silence",
      "0:00",
      "Removed: filler words",
      "0:00",
      "Removed: off topic",
    ])
    await mount(page({ review: { ...removed, cuts: [] } }))
    expect(texts(`${REMOVED} span`).at(-1)).toBe("Removed: no reason given")
  })

  it("moves the player to the sentence, leaving it paused and the focus on the sentence", async () => {
    await mount(page())
    const player = all<HTMLVideoElement>("video")[0]
    const paused = player.paused
    const sentence = all<HTMLButtonElement>(`${KEPT} button`)[1]
    sentence.focus()
    await act(() => sentence.click())
    expect(player.currentTime).toBe(71.2)
    expect(player.paused).toBe(paused)
    expect(document.activeElement).toBe(sentence)
  })

  it("tells a cut without review material from a recording with no speech", async () => {
    const states: [typeof review | null, string][] = [
      [
        null,
        "This cut has no transcript. Send the cut again with deno task video:send to add one.",
      ],
      [{ ...review, words: [] }, "This recording has no speech, so there is no transcript."],
    ]
    for (const [none, message] of states) {
      await mount(page({ review: none }))
      expect(texts(NOTE)).toEqual([message])
      expect(all(`${TRANSCRIPT} ul`)).toEqual([])
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })

  it("shows nothing of it on the Short", async () => {
    await mount(page({ kind: PostVideoKind.SHORT, review: null }))
    expect(all(TRANSCRIPT)).toEqual([])
  })

  it("leaves sentences as text in a box the keyboard can scroll once the player failed", async () => {
    await mount(page())
    await act(() => {
      all("video")[0].dispatchEvent(new window.Event("error") as unknown as Event)
    })
    expect(all(`${TRANSCRIPT} button`)).toEqual([])
    expect(texts(KEPT)).toEqual(["0:00Keep this.", "1:11Seek here."])
    expect(all(`${TRANSCRIPT} ul`)[0].getAttribute("tabindex")).toBe("0")
    expect(all(TRANSCRIPT)[0].textContent).not.toContain("Select a sentence")
  })

  it("leaves no English of its own in another language", async () => {
    // Data: the sentences and the cut's note.
    const data = ["Keep this.", "Drop that.", "Seek here.", review.cuts[0].note!]
    for (const one of [review, null, { ...review, words: [] }]) {
      await mount(
        <I18nContext.Provider value={ADMIN_PSEUDO}>{page({ review: one })}</I18nContext.Provider>,
      )
      expect(englishLeft(all(TRANSCRIPT)[0], data)).toEqual([])
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })
})
