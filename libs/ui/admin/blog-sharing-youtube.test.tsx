/**
 * YouTube analytics display and expired sign-in state on the sharing checklist, driven in a
 * browser DOM (happy-dom).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { BlogChannel } from "@domain/blog"
import { AdminBlogSharingScreen } from "./blog-sharing.tsx"
import { channelOf, NOW, props, rowOf, shareOf, sharingOf } from "./blog-sharing-fixtures.ts"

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

function rowFor(channel: BlogChannel): HTMLElement {
  return find(`[data-e2e=blog-share-row][data-channel="${channel.id}"]`)
}

describe("sharing checklist YouTube analytics", () => {
  it("shows YouTube analytics metrics in order with formatted duration and sorted traffic sources", async () => {
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000097", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: "https://www.youtube.com/watch?v=vid1" }),
        result: {
          readAt: NOW,
          source: "job",
          views: 1200,
          reactions: 40,
          comments: 5,
          score: null,
          minutesWatched: 3450,
          averageViewDurationSeconds: 225,
          subscribersGained: 12,
          trafficSources: [
            { source: "EXT_URL", views: 50 },
            { source: "CUSTOM_CODE", views: 50 },
            { source: "SUBSCRIBER", views: 300 },
            { source: "YT_SEARCH", views: 800 },
          ],
        },
        visits: 18,
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(yt)
    const terms = [...row.querySelectorAll("dt")].map((el) => el.textContent)
    expect(terms).toEqual([
      "Views",
      "Average view duration",
      "Minutes watched",
      "Subscribers gained",
      "Reactions",
      "Comments",
      "Visits",
    ])
    const time = find("time", row)
    expect(time.textContent).toBe("3:45")
    expect(time.getAttribute("dateTime")).toBe("PT3M45S")
    expect(row.textContent).toContain("3,450")
    expect(row.textContent).not.toContain("+12")

    const sources = find("[data-e2e=blog-share-traffic-sources]", row)
    const listItems = () => [...sources.querySelectorAll("li")].map((li) => li.textContent)
    // Sorted by views desc, ties alphabetically by translated label ("CUSTOM_CODE" < "External").
    expect(listItems()).toEqual([
      "YouTube search800",
      "Browse features300",
      "CUSTOM_CODE50",
    ])
    const unknown = [...sources.querySelectorAll("span")].find((el) =>
      el.textContent === "CUSTOM_CODE"
    )
    expect(unknown?.getAttribute("dir")).toBe("ltr")
    expect(unknown?.querySelector("bdi")?.getAttribute("translate")).toBe("no")

    const toggle = find("button[aria-expanded][aria-controls]", sources)
    expect(toggle.textContent).toBe("Show 1 more")
    expect(toggle.getAttribute("aria-expanded")).toBe("false")
    await clickOn(toggle)
    expect(toggle.textContent).toBe("Show fewer")
    expect(toggle.getAttribute("aria-expanded")).toBe("true")
    expect(listItems()).toEqual([
      "YouTube search800",
      "Browse features300",
      "CUSTOM_CODE50",
      "External50",
    ])
  })

  it("formats hour-long and zero YouTube durations and shows zero counts instead of dashes", async () => {
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000096", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const makeRow = (views: number, duration: number, minutes: number, subs: number) =>
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: "https://www.youtube.com/watch?v=vid2" }),
        result: {
          readAt: NOW,
          source: "job",
          views,
          reactions: null,
          comments: null,
          score: null,
          minutesWatched: minutes,
          averageViewDurationSeconds: duration,
          subscribersGained: subs,
          trafficSources: [{ source: "YT_SEARCH", views }],
        },
      })
    await mount(
      <AdminBlogSharingScreen
        {...props([], { sharing: sharingOf([makeRow(500, 3735, 900, 3)]) })}
      />,
    )
    const longTime = find("time", rowFor(yt))
    expect(longTime.textContent).toBe("1:02:15")
    expect(longTime.getAttribute("dateTime")).toBe("PT1H2M15S")
    expect(find("[data-e2e=blog-share-traffic-sources]", rowFor(yt)).querySelector("button"))
      .toBeNull()

    await mount(
      <AdminBlogSharingScreen {...props([], { sharing: sharingOf([makeRow(0, 0, 0, 0)]) })} />,
    )
    const values = [...rowFor(yt).querySelectorAll("dd")].map((el) => el.textContent)
    expect(values).toEqual(["0", "0:00", "0", "0", "–", "–", "–"])
  })

  it("omits YouTube-only analytics metrics and traffic sources when all three are null", async () => {
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000095", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: "https://www.youtube.com/watch?v=vid3" }),
        result: {
          readAt: NOW,
          source: "hand",
          views: 15,
          reactions: 2,
          comments: 1,
          score: null,
          minutesWatched: null,
          averageViewDurationSeconds: null,
          subscribersGained: null,
          trafficSources: null,
        },
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(yt)
    const terms = [...row.querySelectorAll("dt")].map((el) => el.textContent)
    expect(terms).toEqual(["Views", "Reactions", "Comments", "Visits"])
    expect(row.querySelector("[data-e2e=blog-share-traffic-sources]")).toBeNull()
  })

  it("shows sign in again instead of numbers when YouTube sign-in expired, and offers Read numbers now", async () => {
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000094", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, {
          url: "https://www.youtube.com/watch?v=vid4",
          readError: "sign-in-expired",
          readFailedAt: NOW,
        }),
        result: {
          readAt: NOW,
          source: "job",
          views: 500,
          reactions: null,
          comments: null,
          score: null,
          minutesWatched: 1000,
          averageViewDurationSeconds: 120,
          subscribersGained: 5,
          trafficSources: [{ source: "YT_SEARCH", views: 500 }],
        },
      }),
    ]
    const off = { setup: false, missing: ["UMAMI_API_TOKEN"], readAt: null, stale: false }
    await mount(
      <AdminBlogSharingScreen {...props([], { sharing: { ...sharingOf(rows), visits: off } })} />,
    )
    const row = rowFor(yt)
    const failed = find("[data-e2e=blog-share-read-failed]", row)
    expect(failed.dataset.state).toBe("sign-in-expired")
    expect(failed.textContent).toContain("sign in again")
    expect(failed.textContent).toContain("deno task youtube:sign-in")
    expect(row.querySelector("dl")).toBeNull()
    expect(row.querySelector("[data-e2e=blog-share-traffic-sources]")).toBeNull()
    expect(row.querySelector("[data-e2e=blog-share-umami-off]")).toBeNull()

    await clickOn(find("[data-e2e=blog-share-status]", row))
    expect(find("[data-e2e=blog-share-read-now]", row)).not.toBeNull()

    // While reading, shows the spinner and numbers instead of the expired notice.
    const readingRows = [{ ...rows[0], reading: true }]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(readingRows) })} />)
    expect(find("[data-e2e=blog-share-reading]", rowFor(yt)).textContent).toBe(
      "Reading numbers…",
    )
    expect(rowFor(yt).querySelector("[data-e2e=blog-share-read-failed]")).toBeNull()
    expect(rowFor(yt).querySelector("dl")).not.toBeNull()
  })

  it("handles prototype-named traffic source codes safely and scopes YouTube sign-in notice to YouTube rows", async () => {
    const yt = channelOf("0195f0b4-3c1e-7a00-8000-000000000095", {
      name: "YouTube",
      kind: "youtube",
      address: "https://www.youtube.com/@seed",
      utmSource: "youtube",
    })
    const other = channelOf("0195f0b4-3c1e-7a00-8000-000000000096", {
      name: "Dev.to",
      kind: "devto",
      address: "https://dev.to/seed",
      utmSource: "devto",
    })
    const rows = [
      rowOf(yt, "posted", {
        share: shareOf(yt.id, { url: "https://www.youtube.com/watch?v=vid5" }),
        result: {
          readAt: NOW,
          source: "job",
          views: 10,
          reactions: null,
          comments: null,
          score: null,
          minutesWatched: 20,
          averageViewDurationSeconds: 120,
          subscribersGained: 1,
          trafficSources: [{ source: "toString", views: 5 }],
        },
      }),
      rowOf(other, "posted", {
        share: shareOf(other.id, {
          url: "https://dev.to/seed/post",
          readError: "sign-in-expired",
          readFailedAt: NOW,
        }),
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    expect(find("[data-e2e=blog-share-traffic-sources]", rowFor(yt)).textContent).toContain(
      "toString",
    )
    const otherFailed = find("[data-e2e=blog-share-read-failed]", rowFor(other))
    expect(otherFailed.dataset.state).toBeUndefined()
    expect(otherFailed.textContent).not.toContain("deno task youtube:sign-in")
  })
})
