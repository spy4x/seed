/**
 * `AppShell` search-insights wiring in a browser DOM (happy-dom): sends one event per completed
 * palette search when enabled, sends nothing for an empty opening, omits the callback when
 * `searchInsights` is off or in support view, and ignores failed sends so navigation proceeds.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { type User, UserMFAStatus, UserRole } from "@domain/identity"
import { GroupRole } from "@domain/groups"
import { configureModules } from "./modules.ts"
import { groupsStore } from "./state/groups.ts"
import { selectionStore } from "./state/selection.ts"
import { type SessionState, sessionState } from "./state/session.ts"
import { AppShell } from "./views/AppShell.tsx"
import { passTime } from "@ui/shell/clock-testing.ts"

const window = new Window({ url: `http://app.localhost/` })
const NAMES = [
  `document`,
  `location`,
  `history`,
  `getComputedStyle`,
  `requestAnimationFrame`,
  `cancelAnimationFrame`,
  `matchMedia`,
  `HTMLElement`,
  `Element`,
  `HTMLAnchorElement`,
  `HTMLInputElement`,
  `FormData`,
  `fetch`,
  `CSS`,
] as const
const own = Object.fromEntries(
  NAMES.map((name) => [name, (globalThis as Record<string, unknown>)[name]]),
)
const signedOut = sessionState.value
const USER: User = {
  id: 1,
  firstName: `Ada`,
  lastName: `Lovelace`,
  mfa: UserMFAStatus.NOT_CONFIGURED,
  role: UserRole.VIEWER,
  createdAt: new Date(`2026-10-01T00:00:00Z`),
  updatedAt: new Date(`2026-10-01T00:00:00Z`),
  deletedAt: null,
  lastLoginAt: new Date(`2026-10-01T00:00:00Z`),
}
const VIEW = { operatorId: 2, operatorName: `Grace Hopper` }

interface CapturedRequest {
  url: string
  method: string
  body: string
  keepalive: boolean
}

let requests: CapturedRequest[] = []
let searchEventAnswer: () => Promise<Response> = () =>
  Promise.resolve(new Response(null, { status: 204 }))
let root: HTMLElement | null = null

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    history: window.history,
    getComputedStyle: window.getComputedStyle.bind(window),
    requestAnimationFrame: window.requestAnimationFrame.bind(window),
    cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    matchMedia: window.matchMedia.bind(window),
    HTMLElement: window.HTMLElement,
    Element: window.Element,
    HTMLAnchorElement: window.HTMLAnchorElement,
    HTMLInputElement: window.HTMLInputElement,
    FormData: window.FormData,
    CSS: { supports: () => true },
    fetch: (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === `string`
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url
      const method = init?.method ?? `GET`
      if (url.endsWith(`/api/search-events`)) {
        requests.push({
          url,
          method,
          body: String(init?.body ?? ``),
          keepalive: Boolean(init?.keepalive),
        })
        return searchEventAnswer()
      }
      return Promise.reject(new TypeError(`Unexpected fetch in test: ${method} ${url}`))
    },
  })
})

afterAll(async () => {
  sessionState.value = signedOut
  configureModules({})
  groupsStore.reset()
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

/** The clock the palette's pauses run on, so a test moves it instead of sleeping. */
let time: FakeTime

beforeEach(() => {
  time = new FakeTime()
  requests = []
  searchEventAnswer = () => Promise.resolve(new Response(null, { status: 204 }))
  configureModules({})
  groupsStore.groups.value = [
    { id: `g1`, name: `Home`, role: GroupRole.OWNER } as typeof groupsStore.groups.value[number],
  ]
  selectionStore.groupId.value = `g1`
  sessionState.value = {
    ...signedOut,
    user: USER,
    viewAs: undefined,
  }
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
  sessionState.value = signedOut
  configureModules({})
  groupsStore.reset()
  time.restore()
})

async function mount(viewAs: SessionState["viewAs"] = undefined) {
  sessionState.value = { ...signedOut, user: USER, viewAs }
  const loc = memoryLocation({ path: `/notes`, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={loc.hook}>
        <AppShell user={USER} wsStatus="open">
          <p>page</p>
        </AppShell>
      </Router>,
      root!,
    )
  )
  return loc
}

/** Moves the clock past the palette's pause in typing, letting its search and renders finish. */
async function settle(): Promise<void> {
  await act(() => passTime(time, 260))
}

function dialog(): HTMLDialogElement {
  return document.querySelector<HTMLDialogElement>(`dialog[data-e2e=search]`)!
}

async function openPalette(): Promise<void> {
  const trigger = document.querySelector(`[data-e2e=search-open]`)!
  await act(() => {
    trigger.dispatchEvent(new window.MouseEvent(`click`, { bubbles: true }) as unknown as Event)
  })
  await settle()
}

async function typeQuery(text: string): Promise<void> {
  const input = dialog().querySelector(`input`)!
  input.value = text
  await act(() => {
    input.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
  await settle()
}

async function closePalette(): Promise<void> {
  await act(() => dialog().close())
  await settle()
}

describe(`AppShell search insights wiring`, () => {
  it(`sends one POST /api/search-events with keepalive when a search completes`, async () => {
    await mount()
    await openPalette()
    await typeQuery(`>zzz`)
    await closePalette()

    expect(requests).toHaveLength(1)
    expect(requests[0]).toMatchObject({
      method: `POST`,
      keepalive: true,
    })
    expect(requests[0].url).toContain(`/api/search-events`)
    expect(JSON.parse(requests[0].body)).toEqual({ query: `>zzz`, results: 0 })
  })

  it(`sends nothing for an empty palette session`, async () => {
    await mount()
    await openPalette()
    await closePalette()

    expect(requests).toEqual([])
  })

  it(`sends nothing when searchInsights is false`, async () => {
    configureModules({ searchInsights: false })
    await mount()
    await openPalette()
    await typeQuery(`>zzz`)
    await closePalette()

    expect(requests).toEqual([])
  })

  it(`sends nothing in support view`, async () => {
    await mount(VIEW)
    await openPalette()
    await typeQuery(`>zzz`)
    await closePalette()

    expect(requests).toEqual([])
  })

  it(`does not interrupt search or navigation when sending the event fails`, async () => {
    searchEventAnswer = () => Promise.reject(new TypeError(`network down`))
    const loc = await mount()
    await openPalette()
    await typeQuery(`>overview`)
    const option = [...dialog().querySelectorAll(`[role=option]`)].find((el) =>
      el.textContent?.includes(`Overview`)
    )
    expect(option).toBeDefined()
    await act(() => {
      option!.dispatchEvent(new window.MouseEvent(`click`, { bubbles: true }) as unknown as Event)
    })
    await settle()

    expect(requests).toHaveLength(1)
    expect(loc.history).toContain(`/overview`)
  })
})
