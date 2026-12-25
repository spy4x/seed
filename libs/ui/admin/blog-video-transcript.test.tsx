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
      fileUrl={() => "/files/video"}
      onChoose={nothing}
      candidateUrl={() => "/files/candidate"}
    />
  )
}

const TRANSCRIPT = "[data-e2e=admin-blog-video-transcript]"
const KEPT = "[data-e2e=admin-blog-video-kept]"
const NOTE = "[data-e2e=admin-blog-video-no-transcript]"

describe("the video page's transcript", () => {
  it("shows kept sentences at their cut time and removed ones struck through with why", async () => {
    await mount(page())
    expect(texts(`${KEPT} button`)).toEqual(["0:00Keep this.", "1:11Seek here."])
    expect(texts(`${TRANSCRIPT} del`)).toEqual(["Drop that."])
    expect(texts("[data-e2e=admin-blog-video-removed] span")).toEqual([
      "Cut: retake · Said again below.",
    ])
    expect(all(`${TRANSCRIPT} del button, ${TRANSCRIPT} button del`)).toEqual([])
    expect(all(`${TRANSCRIPT} ul`)[0].hasAttribute("tabindex")).toBe(false)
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
    expect(texts("[data-e2e=admin-blog-video-removed] span")).toEqual([
      "Cut: silence",
      "Cut: filler words",
      "Cut: off topic",
    ])
    await mount(page({ review: { ...removed, cuts: [] } }))
    expect(texts("[data-e2e=admin-blog-video-removed] span").at(-1)).toBe("Cut: no reason given")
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

  it("says a long cut without review material has no transcript", async () => {
    for (const none of [null, { ...review, words: [] }]) {
      await mount(page({ review: none }))
      expect(texts(NOTE)).toEqual([
        "This cut has no transcript. Send the cut again with deno task video:send to add one.",
      ])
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
    for (const one of [review, null]) {
      await mount(
        <I18nContext.Provider value={ADMIN_PSEUDO}>{page({ review: one })}</I18nContext.Provider>,
      )
      expect(englishLeft(all(TRANSCRIPT)[0], data)).toEqual([])
      await act(() => render(null, root!))
      document.body.innerHTML = ""
    }
  })
})
