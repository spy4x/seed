/**
 * The sign-up's code page when it cannot read the sign-up that waits, in a browser DOM (happy-dom)
 * over a fake API: it says why, and "Try again" reads it once more without mailing another code
 * (https://github.com/spy4x/seed/issues/3175).
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { withNext } from "@ui/shell/progressive.tsx"
import { sessionState } from "../state/session.ts"
import { readSentCode, rememberSentCode } from "../state/sign-in-code.ts"
import { SignUpCodeView } from "./SignUpCodeView.tsx"

const window = new Window({ url: `http://app.localhost/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLElement: globalThis.HTMLElement,
  fetch: globalThis.fetch,
  location: Object.getOwnPropertyDescriptor(globalThis, `location`),
  sessionStorage: Object.getOwnPropertyDescriptor(globalThis, `sessionStorage`),
}
const signedOut = sessionState.value
/** Every page load the view asked for, in order. */
let loads: string[] = []
const page = {
  hostname: `app.localhost`,
  protocol: `http:`,
  origin: `http://app.localhost`,
  get href() {
    return `http://app.localhost/`
  },
  set href(to: string) {
    loads.push(to)
  },
}
/** Every request the view sent, as `<method> <path>`. */
let requests: string[] = []
let root: HTMLElement

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
  Object.defineProperty(globalThis, `location`, { configurable: true, get: () => page })
})

afterAll(async () => {
  const { location, sessionStorage, ...rest } = own
  Object.assign(globalThis, rest)
  for (const [name, descriptor] of Object.entries({ location, sessionStorage })) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete (globalThis as Record<string, unknown>)[name]
  }
  await window.happyDOM.close()
})

beforeEach(() => {
  sessionState.value = { ...signedOut, isReady: true, user: null, isMfaRequired: false }
  Object.defineProperty(globalThis, `sessionStorage`, {
    configurable: true,
    value: memoryStorage(),
  })
  loads = []
  requests = []
})

afterEach(async () => {
  await act(() => render(null, root))
  root.remove()
  sessionState.value = signedOut
  globalThis.fetch = own.fetch
})

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const READ = `GET /api/auth/password/sign-up`
const RESEND = `POST /api/auth/password/sign-up/resend`
const NEXT = `/groups/new?plan=team`
const PATH = withNext(`/sign-up/code`, NEXT)
const RETRY = `[data-e2e=sign-up-code-retry]`
const CODE = `[data-e2e=mailed-code-step-code]`
const OFFLINE = `Can't reach the server. Try again.`
const SERVER_FAILED = `Something went wrong on our side. Try again.`

type Answer = () => Response | Promise<Response>
const unreachable: Answer = () => Promise.reject(new TypeError(`Failed to fetch`))
const refused = (status: number, code: string, message: string): Answer => () =>
  Response.json({ error: { code, message } }, { status })
const waits: Answer = () =>
  Response.json({
    pending: { email: `ada@example.com`, expiresAt: `2099-01-01T00:00:00.000Z`, label: `🐢🍉🍌` },
  })
const noneWaits: Answer = () => Response.json({ pending: null })

/** What the server answers a request for a new code while its mail is off. */
const noNewCode: Answer = () =>
  Response.json({
    error: { code: `internal`, reason: `SIGN_UP_CODES_UNAVAILABLE`, message: `boom` },
  }, { status: 503 })

/** Opens the page; each read of the waiting sign-up takes the next of `reads`. */
async function open(...reads: Answer[]): Promise<string[]> {
  globalThis.fetch = (async (input: string, init?: RequestInit) => {
    const request = `${init?.method ?? `GET`} ${new URL(input, page.origin).pathname}`
    requests.push(request)
    if (request === `POST /api/auth/password/sign-up/verify`) return Response.json({ id: 1 })
    if (request === RESEND) return await noNewCode()
    const read = request === READ ? reads.shift() : undefined
    if (!read) throw new Error(`unexpected request: ${request}`)
    return await read()
  }) as typeof fetch
  const { hook, history } = memoryLocation({ path: PATH, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={hook}>
        <SignUpCodeView />
      </Router>,
      root,
    )
  )
  await act(settle)
  return history
}

const find = (selector: string) => {
  const found = root.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`no ${selector} in ${root.textContent}`)
  return found
}

const alertText = () => find(`[role=alert]`).textContent
const focused = () => document.activeElement?.getAttribute(`data-e2e`)

/** Presses "Try again" as the keyboard does: focus on it, then the click Enter makes. */
async function retry(): Promise<void> {
  find(RETRY).focus()
  await act(async () => {
    find(RETRY).click()
    await settle()
  })
  await act(settle)
}

describe(`the sign-up's code page when the waiting sign-up cannot be read`, () => {
  it(`opens the code form after a retry, mails nothing, and lands where the person was going`, async () => {
    const sent = { email: `ada@example.com`, sentAt: Date.now() }
    rememberSentCode(sent, `sign-up`)
    const history = await open(unreachable, waits)
    expect(alertText()).toBe(OFFLINE)
    expect(readSentCode(`sign-up`)).toEqual(sent)

    await retry()

    expect(find(`[data-e2e=mailed-code-step]`).textContent)
      .toContain(`We sent a code to ada@example.com.`)
    expect(focused()).toBe(`mailed-code-step-code`)
    expect(requests).toEqual([READ, READ])
    // The minute before a new code still runs from the code the form sent.
    expect(readSentCode(`sign-up`)).toEqual(sent)
    find(`[data-e2e=resend-button-waiting]`)
    expect(history).toEqual([PATH])

    const field = find(CODE) as HTMLInputElement
    field.value = `Ab3_-x9Z`
    await act(async () => {
      field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
      await settle()
    })
    await act(settle)

    expect(loads).toEqual([NEXT])
  })

  for (
    const [status, code, message, shown] of [
      [
        429,
        `rate_limited`,
        `Too many requests. Wait a minute.`,
        `Too many requests. Wait a minute.`,
      ],
      [500, `internal`, `boom`, SERVER_FAILED],
    ] as const
  ) {
    it(`says why the server refused with a ${status}, and recovers on a retry`, async () => {
      await open(refused(status, code, message), waits)
      expect(alertText()).toBe(shown)

      await retry()

      expect(focused()).toBe(`mailed-code-step-code`)
    })
  }

  it(`keeps the message and the focus after a second failure, and a third read still works`, async () => {
    await open(unreachable, refused(500, `internal`, `boom`), waits)

    await retry()
    expect(alertText()).toBe(SERVER_FAILED)
    expect(focused()).toBe(`sign-up-code-retry`)

    await retry()
    expect(focused()).toBe(`mailed-code-step-code`)
  })

  it(`says the sign-up expired, with a fresh start, when a retry finds none waiting`, async () => {
    rememberSentCode({ email: `ada@example.com`, sentAt: Date.now() }, `sign-up`)
    await open(unreachable, noneWaits)

    await retry()

    const start = find(`[data-e2e=sign-up-expired] a`)
    expect(start.getAttribute(`href`)).toBe(withNext(`/sign-up`, NEXT))
    expect(document.activeElement === start).toBe(true)
    expect(readSentCode(`sign-up`)).toBe(null)
  })

  it(`says the sign-up expired at once when the first read finds none waiting`, async () => {
    await open(noneWaits)

    expect(find(`[data-e2e=sign-up-expired] a`).getAttribute(`href`))
      .toBe(withNext(`/sign-up`, NEXT))
    expect(root.querySelectorAll(RETRY).length).toBe(0)
  })
})

describe(`the sign-up's code page when no new code can be sent`, () => {
  it(`says so, keeps the form, and does not start the wait before the next code`, async () => {
    await open(waits)

    await act(async () => {
      find(`[data-e2e=resend-button-send]`).click()
      await settle()
    })

    expect(requests).toEqual([READ, RESEND])
    expect(find(`[data-e2e=mailed-code-step]`).textContent)
      .toContain(`We can't email sign-up codes right now. Try again later.`)
    find(CODE)
    find(`[data-e2e=resend-button-send]`)
    expect(find(`[data-e2e=resend-button-sent]`).textContent).toBe(``)
    expect(root.querySelectorAll(`[data-e2e=resend-button-waiting]`).length).toBe(0)
    expect(readSentCode(`sign-up`)).toBe(null)
  })
})
