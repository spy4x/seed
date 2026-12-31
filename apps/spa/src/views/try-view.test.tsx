/** Guest entry through `/try`. */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { configureModules, rememberUser } from "../modules.ts"
import { configUnavailable, demoMode } from "../state/demo.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { TryView } from "./GuestViews.tsx"

const window = new Window({ url: "http://app.localhost/try" })
const NAMES = ["document", "location", "history", "HTMLElement", "Element"] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const realFetch = globalThis.fetch
const initial = sessionState.value
const guest = { id: 7, guestSince: new Date(0) } as SessionUser

let root: HTMLElement
let restoreStorage = () => {}
const requests: string[] = []
const replaced: string[] = []
let reloads = 0

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(
      NAMES.map((name) => [name, (window as unknown as Record<string, unknown>)[name]]),
    ),
    { location: { replace: (path: string) => replaced.push(path), reload: () => reloads++ } },
  )
  globalThis.fetch = (input, init) => {
    requests.push(`${init?.method ?? "GET"} ${input}`)
    return String(input).endsWith("/auth/guest")
      ? Promise.resolve(Response.json({ guest: "already-guest", userId: 7 }))
      : Promise.reject(new TypeError("offline"))
  }
})

beforeEach(() => {
  restoreStorage = installLocalStorage().restore
})

afterEach(async () => {
  configureModules({})
  await act(() => render(null, root))
  root.remove()
  restoreStorage()
  demoMode.value = false
  configUnavailable.value = false
  reloads = 0
  sessionState.value = initial
  requests.length = 0
  replaced.length = 0
})

afterAll(async () => {
  globalThis.fetch = realFetch
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function mount(path = "/try?next=/profile") {
  const { hook } = memoryLocation({ path })
  root = window.document.createElement("div") as unknown as HTMLElement
  window.document.body.appendChild(root as never)
  await act(() =>
    render(
      <Router hook={hook}>
        <TryView />
      </Router>,
      root,
    )
  )
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}

describe("the try page", () => {
  it("opens the overview for a guest without next when notes are off", async () => {
    configureModules({ notes: false })
    sessionState.value = { ...initial, isReady: true, user: guest }
    await mount(`/try`)
    expect(replaced).toEqual([`/overview`])
  })

  it("waits for the demo visitor to start, then opens next after a single request", async () => {
    demoMode.value = true
    rememberUser(guest)
    await mount()
    expect(requests).toEqual([])
    const start = root.querySelector<HTMLButtonElement>("button")!
    await act(async () => {
      start.click()
      start.click()
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(requests).toEqual(["POST /api/auth/guest", "GET /api/auth/me"])
    expect(replaced).toEqual(["/profile"])
  })

  it("lets the demo visitor retry after a failed start", async () => {
    demoMode.value = true
    await mount()
    for (const selector of ["button", "[data-e2e=try-again]"]) {
      await act(async () => {
        root.querySelector<HTMLElement>(selector)!.click()
        await new Promise((resolve) => setTimeout(resolve, 0))
      })
    }
    expect(requests.filter((request) => request === "POST /api/auth/guest")).toHaveLength(2)
  })

  it("opens the app as the guest this device remembers when the profile read fails", async () => {
    rememberUser(guest)
    await mount()

    expect({ requests, replaced, failed: root.querySelector("[data-e2e=try-failed]") !== null })
      .toEqual({
        requests: ["POST /api/auth/guest", "GET /api/auth/me"],
        replaced: ["/profile"],
        failed: false,
      })
  })

  it("reloads on retry without starting a guest when config is unavailable", async () => {
    configUnavailable.value = true
    await mount()
    expect(requests).toEqual([])
    expect(root.querySelector("[data-e2e=try-failed]")).not.toBeNull()
    expect(reloads).toBe(0)
    await act(() => root.querySelector<HTMLElement>("[data-e2e=try-again]")!.click())
    expect(reloads).toBe(1)
    expect(requests).toEqual([])
  })

  for (const demo of [false, true, undefined]) {
    it(`opens next without a request for a known guest (demo=${demo})`, async () => {
      demoMode.value = demo === true
      configUnavailable.value = demo === undefined
      sessionState.value = { ...initial, isReady: true, user: guest }
      await mount()
      expect({ requests, replaced }).toEqual({ requests: [], replaced: ["/profile"] })
    })

    it(`keeps a full account signed in without a request (demo=${demo})`, async () => {
      demoMode.value = demo === true
      configUnavailable.value = demo === undefined
      sessionState.value = { ...initial, isReady: true, user: { ...guest, guestSince: null } }
      await mount()
      expect(root.querySelector("[data-e2e=try-signed-in]")).not.toBeNull()
      expect({ requests, replaced }).toEqual({ requests: [], replaced: [] })
    })
  }
})
