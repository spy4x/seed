/**
 * `AdminSearchScreen` in a happy-dom page: off state, global empty state, partial empty states,
 * small-sample notice, low-sample muting, untrusted query rendering, period switching, CopyButton
 * behavior, loading skeleton delay, and initial/reload errors.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters } from "@spy4x/time/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import type { AdminSearchInsightsReport } from "@domain/search-insights"
import { ADMIN_ENGLISH } from "../shell/i18n-testing.ts"
import {
  ADMIN_SEARCH_SETUP_URL,
  AdminSearchScreen,
  type AdminSearchScreenProps,
  SEARCH_SKELETON_DELAY_MS,
} from "./search-screen.tsx"

const NOW = Date.UTC(2027, 0, 2, 12, 0, 0)
const LONG_QUERY = `a`.repeat(64)
const XSS_QUERY = `<img src=x onerror=alert(1)>`

const FULL_REPORT: AdminSearchInsightsReport = {
  days: 30,
  totalSessions: 45,
  totalEmpty: 6,
  totalPicked: 25,
  foundNothing: [
    { query: XSS_QUERY, count: 4, lastDay: `2027-01-01` },
    { query: LONG_QUERY, count: 2, lastDay: `2026-12-30` },
  ],
  foundNothingTotal: 2,
  topSearches: [
    { query: `invoice`, count: 20, picked: 16 },
    { query: `invite`, count: 3, picked: 2 },
  ],
  topSearchesTotal: 2,
  pickedPositions: { first: 14, second: 6, third: 3, fourthPlus: 2 },
}

const window = new Window({ url: `http://admin.localhost/search` })
const saved = {
  document: globalThis.document,
  window: globalThis.window,
  Element: globalThis.Element,
  HTMLElement: globalThis.HTMLElement,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    window,
    Element: window.Element,
    HTMLElement: window.HTMLElement,
  })
})

afterAll(async () => {
  Object.assign(globalThis, saved)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
})

async function mount(props: Partial<AdminSearchScreenProps> = {}) {
  root = document.createElement(`div`)
  document.body.append(root)
  const calls = {
    periods: [] as number[],
    refreshes: 0,
    copied: [] as string[],
  }
  const merged: AdminSearchScreenProps = {
    days: 30,
    response: { state: `ready`, ...FULL_REPORT },
    pending: false,
    error: null,
    onPeriod: (days) => void calls.periods.push(days),
    onRefresh: () => void calls.refreshes++,
    copy: (text) => {
      calls.copied.push(text)
      return Promise.resolve(true)
    },
    now: NOW,
    ...props,
  }
  await act(() =>
    render(
      <I18nContext.Provider value={ADMIN_ENGLISH}>
        <FormatContext.Provider value={createFormatters({ locale: `en-US`, timeZone: `UTC` })}>
          <AdminSearchScreen {...merged} />
        </FormatContext.Provider>
      </I18nContext.Provider>,
      root!,
    )
  )
  return calls
}

function find(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector)
  if (!el) throw new Error(`missing ${selector}`)
  return el
}

describe("AdminSearchScreen", () => {
  it("renders the off state without period picker or refresh menu", async () => {
    await mount({ response: { state: `off` } })
    expect(find(`[data-e2e=admin-search-off]`).textContent).toContain(`Search insights are off`)
    expect(find(`[data-e2e=admin-search-off] a`).getAttribute(`href`)).toBe(ADMIN_SEARCH_SETUP_URL)
    expect(document.querySelector(`[role=radiogroup]`)).toBeNull()
    expect(document.querySelector(`[data-e2e=admin-search-refresh]`)).toBeNull()
  })

  it("renders global empty state with Show 90 days when period is 30, and hides it at 90", async () => {
    const calls = await mount({
      days: 30,
      response: {
        state: `ready`,
        ...FULL_REPORT,
        totalSessions: 0,
        totalEmpty: 0,
        totalPicked: 0,
        foundNothing: [],
        foundNothingTotal: 0,
        topSearches: [],
        topSearchesTotal: 0,
        pickedPositions: { first: 0, second: 0, third: 0, fourthPlus: 0 },
      },
    })
    const empty = find(`[data-e2e=admin-search-empty]`)
    expect(empty.textContent).toContain(`No searches in the last 30 days`)
    const btn = [...empty.querySelectorAll(`button`)].find((b) =>
      b.textContent?.includes(`Show 90 days`)
    )!
    await act(() => btn.click())
    expect(calls.periods).toEqual([90])

    await act(() => render(null, root!))
    await mount({
      days: 90,
      response: {
        state: `ready`,
        ...FULL_REPORT,
        days: 90,
        totalSessions: 0,
        totalEmpty: 0,
        totalPicked: 0,
        foundNothing: [],
        foundNothingTotal: 0,
        topSearches: [],
        topSearchesTotal: 0,
        pickedPositions: { first: 0, second: 0, third: 0, fourthPlus: 0 },
      },
    })
    expect(find(`[data-e2e=admin-search-empty]`).textContent).not.toContain(`Show 90 days`)
  })

  it("renders partial empty states and small sample notice without NaN", async () => {
    await mount({
      response: {
        state: `ready`,
        ...FULL_REPORT,
        totalSessions: 12,
        totalEmpty: 0,
        totalPicked: 0,
        foundNothing: [],
        foundNothingTotal: 0,
        pickedPositions: { first: 0, second: 0, third: 0, fourthPlus: 0 },
      },
    })
    expect(find(`[data-e2e=admin-search-small-sample]`).textContent).toContain(`Small sample (12`)
    expect(find(`[data-e2e=admin-search-found-nothing]`).textContent).toContain(
      `Every search found at least one result`,
    )
    expect(find(`[data-e2e=admin-search-positions]`).textContent).toContain(
      `No results were picked`,
    )
    expect(document.body.textContent).not.toContain(`NaN`)
  })

  it("renders full report, escapes untrusted query text inside bdi, wraps 64-char query, and mutes low-sample rows", async () => {
    await mount()
    const fn = find(`[data-e2e=admin-search-found-nothing]`)
    expect(fn.querySelector(`img`)).toBeNull()
    const bdi = fn.querySelector(`bdi`)!
    expect(bdi.getAttribute(`dir`)).toBe(`auto`)
    expect(bdi.textContent).toBe(XSS_QUERY)
    expect(fn.textContent).toContain(LONG_QUERY)
    // Current UTC year (2027) omits year; prior UTC year (2026) includes it.
    const times = [...fn.querySelectorAll(`time`)]
    expect(times[0].getAttribute(`datetime`)).toBe(`2027-01-01`)
    expect(times[0].textContent).not.toContain(`2027`)
    expect(times[1].getAttribute(`datetime`)).toBe(`2026-12-30`)
    expect(times[1].textContent).toContain(`2026`)

    const top = find(`[data-e2e=admin-search-top]`)
    expect(top.textContent).toContain(`invoice`)
    expect(top.textContent).toContain(`80%`)
    expect(top.textContent).toContain(`invite`)
    expect(top.textContent).toContain(`–`)
  })

  it("copies the exact plain query text with a unique aria-label", async () => {
    const calls = await mount()
    const buttons = [
      ...document.querySelectorAll<HTMLButtonElement>(`[data-e2e=admin-search-copy-alias]`),
    ]
    expect(buttons[0].getAttribute(`aria-label`)).toBe(`Copy “${XSS_QUERY}” as alias idea`)
    await act(async () => {
      buttons[0].click()
      await Promise.resolve()
    })
    expect(calls.copied).toEqual([XSS_QUERY])
    expect(buttons[0].textContent).toContain(`Copied`)
  })

  it("switches period when a segmented control option is selected", async () => {
    const calls = await mount({ days: 30 })
    const btn = [...document.querySelectorAll<HTMLButtonElement>(`button[role=radio]`)]
      .find((b) => b.textContent?.includes(`7 days`))!
    await act(() => btn.click())
    expect(calls.periods).toEqual([7])
  })

  it("delays the loading skeleton by 300ms and dims content while reloading", async () => {
    await mount({ response: null, pending: true })
    expect(find(`[data-e2e=admin-search-loading]`)).toBeTruthy()
    expect(document.querySelector(`[data-e2e=admin-search-skeleton]`)).toBeNull()
    await act(() => new Promise((resolve) => setTimeout(resolve, SEARCH_SKELETON_DELAY_MS + 40)))
    expect(find(`[data-e2e=admin-search-skeleton]`)).toBeTruthy()

    await act(() => render(null, root!))
    await mount({ pending: true })
    const body = find(`[data-e2e=admin-search-body]`)
    expect(body.getAttribute(`aria-busy`)).toBe(`true`)
    expect(body.className).toContain(`opacity-60`)
  })

  it("shows initial load error and inline reload error with prior data kept", async () => {
    const init = await mount({ response: null, error: `boom` })
    expect(find(`[data-e2e=admin-search-error]`).textContent).toContain(`Could not load`)
    const retry = find(`[data-e2e=admin-search-error] button`)
    await act(() => retry.click())
    expect(init.refreshes).toBe(1)

    await act(() => render(null, root!))
    const reload = await mount({ error: `offline` })
    expect(find(`[data-e2e=admin-search-error]`).textContent).toContain(`Could not refresh`)
    expect(find(`[data-e2e=admin-search-found-nothing]`)).toBeTruthy()
    await act(() => find(`[data-e2e=admin-search-error] button`).click())
    expect(reload.refreshes).toBe(1)
  })
})
