/** `/try` in a browser that already has a guest. */
import "@preact/signals"
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { installLocalStorage } from "@spy4x/platform/browser/testing"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { rememberUser } from "../modules.ts"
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

beforeAll(() => {
  Object.assign(
    globalThis,
    Object.fromEntries(
      NAMES.map((name) => [name, (window as unknown as Record<string, unknown>)[name]]),
    ),
    { location: { replace: (path: string) => replaced.push(path) } },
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
  await act(() => render(null, root))
  root.remove()
  restoreStorage()
  sessionState.value = initial
  requests.length = 0
  replaced.length = 0
})

afterAll(async () => {
  globalThis.fetch = realFetch
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

async function mount() {
  const { hook } = memoryLocation({ path: "/try?next=/notes" })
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

describe("the try page in a browser that already has a guest", () => {
  it("opens the app as the guest this device remembers when the profile read fails", async () => {
    rememberUser(guest)
    await mount()

    expect({ requests, replaced, failed: root.querySelector("[data-e2e=try-failed]") !== null })
      .toEqual({
        requests: ["POST /api/auth/guest", "GET /api/auth/me"],
        replaced: ["/notes"],
        failed: false,
      })
  })

  it("goes straight in, asking the server nothing, when the guest is known already", async () => {
    sessionState.value = { ...initial, isReady: true, user: guest }
    await mount()

    expect({ requests, replaced }).toEqual({ requests: [], replaced: ["/notes"] })
  })
})
