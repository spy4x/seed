/**
 * The Stats page in the admin app, wired as `app.tsx` wires it, driven in a browser DOM
 * (happy-dom): an address naming a source the server does not know drops that source.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { signal } from "@preact/signals"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import { createToastStore } from "@spy4x/preact-signals/toast"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import { FormatContext } from "@spy4x/preact-ui/format"
import { createFormatters, type Formatters } from "@spy4x/time/format"
import { type AdminStatsResponse, type User, UserRole } from "@domain/identity"
import type { AdminApiResult, AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { statsModule } from "./module.tsx"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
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
  document.body.innerHTML = ``
  root = null
})

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

/** A quiet period's answer, with `source` as the report's chart source. */
const answer = (source: string | null): AdminStatsResponse => ({
  activation: { state: `off`, missing: [`SPA_UMAMI_WEBSITE_ID`] },
  state: `ready`,
  umamiUrl: `https://umami.example.com/websites/w1`,
  report: {
    days: 7,
    visits: { current: 0, previous: 0 },
    orderClicks: { current: 0, previous: 0 },
    orderRate: { current: 0, previous: 0 },
    fewVisits: true,
    source,
    perDay: [],
    previousPerDay: [],
    sources: [],
    hasSources: false,
    items: null,
    channels: [],
    minSourceVisits: 20,
    minItemViews: 10,
  },
  updatedAt: `2026-10-28T12:00:00.000Z`,
  stale: false,
})

/** The Stats page on `path`; its API knows the sources in `known` and drops any other. */
async function openStats(path: string, known: string[] = [`zalo-a`]) {
  const request = ((asked: string) => {
    const source = new URL(asked, `http://admin.localhost`).searchParams.get(`source`)
    const data = answer(source && known.includes(source) ? source : null)
    return Promise.resolve({ ok: true, status: 200, data }) as Promise<AdminApiResult<unknown>>
  }) as AdminFetch
  // wouter's memory location has a search hook that its types leave out; the page reads the query.
  const memory = memoryLocation({ path, record: true }) as
    & ReturnType<typeof memoryLocation>
    & { searchHook: () => string }
  const context: AdminContext = {
    request,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7, role: UserRole.OPERATOR } as User,
    navigate: memory.navigate,
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: signal(null),
    format: () => ({}) as Formatters,
  }
  const View = statsModule.routes[0].View
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <FormatContext.Provider
        value={createFormatters({ locale: `en-GB`, timeZone: `UTC`, hourCycle: null })}
      >
        <Router hook={memory.hook} searchHook={memory.searchHook}>
          <View context={context} params={{}} />
        </Router>
      </FormatContext.Provider>,
      root!,
    )
  )
  await settle()
  return { memory }
}

describe(`the Stats page's address`, () => {
  it(`drops a source the server does not know, keeping the period and replacing the entry`, async () => {
    const { memory } = await openStats(`/stats?days=90&source=bogus`)
    expect(memory.history).toEqual([`/stats?days=90`])
  })

  it(`keeps a source the server knows`, async () => {
    const { memory } = await openStats(`/stats?source=zalo-a`)
    expect(memory.history).toEqual([`/stats?source=zalo-a`])
  })

  it(`keeps a known source picked after All sources, before its answer arrives`, async () => {
    const { memory } = await openStats(`/stats`)
    await act(() => memory.navigate(`/stats?source=zalo-a`))
    await settle()
    expect(memory.history).toEqual([`/stats`, `/stats?source=zalo-a`])
  })
})
