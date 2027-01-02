/**
 * The page the Android app's sign-in link opens (`/app-sign-in?code=…`), drawn by the real views
 * over a fake API and a fake native bridge in a browser DOM (happy-dom): what it asks the API for,
 * and where the person ends for each answer.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { FakeTime } from "@std/testing/time"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Route, Router, Switch } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { OAUTH_NOTICES } from "@domain/identity"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { AppSignInView } from "./AppSignInView.tsx"
import { AuthView } from "./AuthView.tsx"
import { passTime } from "@ui/shell/clock-testing.ts"

const ORIGIN = `http://app.localhost`
const VERIFIER_KEY = `app-sign-in:verifier`
const VERIFIER = `v`.repeat(43)
const CODE = `c`.repeat(43)
/** The sentence `POST /api/auth/app-sign-in` refuses a used or late code with. */
const EXPIRED = `This sign-in took too long or was already used. Start again.`

const window = new Window({ url: `${ORIGIN}/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  fetch: globalThis.fetch,
  location: Object.getOwnPropertyDescriptor(globalThis, `location`),
  localStorage: Object.getOwnPropertyDescriptor(globalThis, `localStorage`),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, `sessionStorage`),
}
let kept = memoryStorage()
/** Every page the view opened with a full load, by `location.replace`. */
let loaded: string[] = []

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
  Object.defineProperty(globalThis, `location`, {
    configurable: true,
    value: { origin: ORIGIN, replace: (url: string) => void loaded.push(url) },
  })
  Object.defineProperty(globalThis, `localStorage`, { configurable: true, get: () => kept })
  Object.defineProperty(globalThis, `sessionStorage`, {
    configurable: true,
    value: memoryStorage(),
  })
})

afterAll(async () => {
  const { location, localStorage, sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
  for (const [name, descriptor] of Object.entries({ location, localStorage, sessionStorage })) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete (globalThis as Record<string, unknown>)[name]
  }
  await window.happyDOM.close()
})

let root: HTMLElement | null = null
/** The clock the page's effects run on, so a test moves it instead of sleeping. */
let time: FakeTime

beforeEach(() => {
  time = new FakeTime()
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
  globalThis.fetch = own.fetch
  delete (globalThis as { Capacitor?: unknown }).Capacitor
  kept = memoryStorage()
  loaded = []
  time.restore()
})

/** Lets the pending requests answer and the page draw what they changed. */
const settle = () => passTime(time, 100)

/** A native bridge with `plugins` available, as Capacitor injects it; it is never called here. */
function inApp(plugins = [`App`, `Browser`]) {
  Object.assign(globalThis, {
    Capacitor: {
      isPluginAvailable: (name: string) => plugins.includes(name),
      nativePromise: () => Promise.resolve({}),
      addListener: () => ({ remove: () => Promise.resolve() }),
    },
  })
}

/**
 * An API that answers `POST /api/auth/app-sign-in` with `answer` (a status and a body, or an
 * error to throw as a dropped connection does) and anything else with an empty 200. Returns the
 * JSON bodies the page posted to it.
 */
function api(answer: [number, unknown] | Error): unknown[] {
  const posted: unknown[] = []
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input, ORIGIN)
    if (url.pathname !== `/api/auth/app-sign-in`) return Promise.resolve(Response.json({}))
    posted.push(JSON.parse(String(init?.body)))
    if (answer instanceof Error) return Promise.reject(answer)
    return Promise.resolve(Response.json(answer[1], { status: answer[0] }))
  }) as typeof fetch
  return posted
}

/** The app's sign-in pages at `path`, with a router that records where the app went. */
async function open(path: string) {
  const { hook, history } = memoryLocation({ path, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={hook}>
        <Switch>
          <Route path="/app-sign-in">{() => <AppSignInView />}</Route>
          <Route path="/sign-in">{() => <AuthView screen="sign-in" />}</Route>
        </Switch>
      </Router>,
      root!,
    )
  )
  await settle()
  return history
}

describe("the app sign-in page in a browser", () => {
  it("says to open the app, links to sign-in here, and sends nothing", async () => {
    const posted = api([200, { next: `/notes` }])
    kept.setItem(VERIFIER_KEY, VERIFIER)

    await open(`/app-sign-in?code=${CODE}`)

    expect(document.querySelector(`h1`)?.textContent).toBe(`Finish in the app`)
    expect(document.querySelector(`[data-e2e=app-sign-in] a`)?.getAttribute(`href`))
      .toBe(`/sign-in`)
    expect(posted).toEqual([])
    expect(kept.getItem(VERIFIER_KEY)).toBe(VERIFIER)
  })

  it("says the same in the iOS app, which has no Browser plugin", async () => {
    inApp([`App`])
    const posted = api([200, { next: `/notes` }])

    await open(`/app-sign-in?code=${CODE}`)

    expect(document.querySelector(`h1`)?.textContent).toBe(`Finish in the app`)
    expect(posted).toEqual([])
  })
})

describe("the app sign-in page in the Android app", () => {
  it("trades the code and the kept verifier for the session, then loads the page the API names", async () => {
    inApp()
    const posted = api([200, { next: `/notes` }])
    kept.setItem(VERIFIER_KEY, VERIFIER)

    await open(`/app-sign-in?code=${CODE}`)

    expect(posted).toEqual([{ code: CODE, verifier: VERIFIER }])
    expect(kept.getItem(VERIFIER_KEY)).toBe(null)
    expect(loaded).toEqual([`/notes`])
  })

  it("loads the app's home instead of a page on another site", async () => {
    inApp()
    api([200, { next: `//evil.example` }])
    kept.setItem(VERIFIER_KEY, VERIFIER)

    await open(`/app-sign-in?code=${CODE}`)

    expect(loaded).toEqual([`/`])
  })

  it("says it is signing in while the API answers", async () => {
    inApp()
    globalThis.fetch = (() => new Promise<Response>(() => {})) as typeof fetch
    kept.setItem(VERIFIER_KEY, VERIFIER)

    await open(`/app-sign-in?code=${CODE}`)

    expect(document.querySelector(`h1`)?.textContent).toBe(`Signing you in…`)
  })

  it("shows the API's sentence on the sign-in page when it refuses the code", async () => {
    inApp()
    api([400, { error: { code: `bad_request`, message: EXPIRED } }])
    kept.setItem(VERIFIER_KEY, VERIFIER)

    const history = await open(`/app-sign-in?code=${CODE}`)

    expect(kept.getItem(VERIFIER_KEY)).toBe(null)
    expect(history.at(-1)).toBe(`/sign-in`)
    expect(document.body.textContent).toContain(EXPIRED)
    expect(loaded).toEqual([])
  })

  it("says sign-in failed on the sign-in page when the API cannot be reached", async () => {
    inApp()
    api(new TypeError(`Failed to fetch`))
    kept.setItem(VERIFIER_KEY, VERIFIER)

    const history = await open(`/app-sign-in?code=${CODE}`)

    expect(kept.getItem(VERIFIER_KEY)).toBe(null)
    expect(history.at(-1)).toBe(`/sign-in`)
    expect(document.body.textContent).toContain(`Could not sign you in. Try again.`)
  })

  it("sends a link with no verifier kept to the sign-in page's notice, without asking the API", async () => {
    inApp()
    const posted = api([200, { next: `/notes` }])

    const history = await open(`/app-sign-in?code=${CODE}`)

    expect(posted).toEqual([])
    expect(history.at(-1)).toBe(`/sign-in?oauth=failed`)
    expect(document.body.textContent).toContain(OAUTH_NOTICES.failed)
  })
})
