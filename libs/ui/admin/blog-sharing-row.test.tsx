/**
 * Sharing checklist rows for delayed full-copy posts, driven in a browser DOM (happy-dom): the
 * scheduled date display, active posting spinner, and cleared states (posted, cancelled, failed).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import type { BlogChannel } from "@domain/blog"
import { AdminBlogSharingScreen } from "./blog-sharing.tsx"
import { automaticFailure, DEVTO, props, rowOf, sharingOf } from "./blog-sharing-fixtures.ts"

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

function rowFor(channel: BlogChannel): HTMLElement {
  return find(`[data-e2e=blog-share-row][data-channel="${channel.id}"]`)
}

describe("AdminBlogSharingScreen delayed copy rows", () => {
  const SCHEDULED_AT = "2026-11-09T10:00:00.000Z"

  it("shows the scheduled date and time with clock icon, no spinner or retry, and keeps Mark posted enabled when scheduledAt is set", async () => {
    const auto = { ...DEVTO, autoPost: true, copyDelayDays: 3 }
    const rows = [
      rowOf(auto, "todo", { text: null, posting: true, scheduledAt: SCHEDULED_AT }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(auto)
    const scheduled = find("[data-e2e=blog-share-scheduled]", row)
    expect(scheduled.getAttribute("role")).toBe("status")
    expect(scheduled.textContent).toContain("Scheduled for")
    expect(scheduled.querySelector("svg")).not.toBeNull()
    const time = find<HTMLTimeElement>("time", scheduled)
    expect(time.getAttribute("dateTime")).toBe(SCHEDULED_AT)
    expect(time.getAttribute("title")).toBeTruthy()
    expect(time.textContent).toBeTruthy()
    expect(row.querySelector("[data-e2e=blog-share-posting]")).toBeNull()
    expect(row.querySelector("[data-e2e=blog-share-retry]")).toBeNull()
    expect(find<HTMLInputElement>("[data-e2e=blog-share-link]", row).disabled).toBe(false)
    expect(find<HTMLButtonElement>("[data-e2e=blog-share-mark-posted]", row).disabled).toBe(false)
  })

  it("shows Posting… spinner and disables LinkForm when posting is true and scheduledAt is null", async () => {
    const auto = { ...DEVTO, autoPost: true, copyDelayDays: 0 }
    const rows = [
      rowOf(auto, "todo", { text: null, posting: true, scheduledAt: null }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(rows) })} />)
    const row = rowFor(auto)
    expect(find("[data-e2e=blog-share-posting]", row).textContent).toContain("Posting…")
    expect(row.querySelector("[data-e2e=blog-share-scheduled]")).toBeNull()
    expect(find<HTMLInputElement>("[data-e2e=blog-share-link]", row).disabled).toBe(true)
    expect(find<HTMLButtonElement>("[data-e2e=blog-share-mark-posted]", row).disabled).toBe(true)
  })

  it("clears the scheduled display after cancellation, failure, or delivery", async () => {
    const auto = { ...DEVTO, autoPost: true, copyDelayDays: 3 }
    const cancelled = [
      rowOf(auto, "todo", { text: null, posting: false, scheduledAt: null }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(cancelled) })} />)
    expect(rowFor(auto).querySelector("[data-e2e=blog-share-scheduled]")).toBeNull()
    expect(find("[data-e2e=blog-share-auto-idle]", rowFor(auto))).toBeTruthy()

    const failed = [
      rowOf(auto, "todo", {
        text: null,
        posting: false,
        scheduledAt: null,
        share: automaticFailure(auto.id, "Dev.to answered 500"),
      }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(failed) })} />)
    expect(rowFor(auto).querySelector("[data-e2e=blog-share-scheduled]")).toBeNull()
    expect(find("[data-e2e=blog-share-failed]", rowFor(auto)).textContent)
      .toContain("Dev.to answered 500")

    const delivered = [
      rowOf(auto, "posted", { text: null, posting: false, scheduledAt: null }),
    ]
    await mount(<AdminBlogSharingScreen {...props([], { sharing: sharingOf(delivered) })} />)
    expect(rowFor(auto).querySelector("[data-e2e=blog-share-scheduled]")).toBeNull()
    expect(rowFor(auto).getAttribute("data-state")).toBe("posted")
  })
})
