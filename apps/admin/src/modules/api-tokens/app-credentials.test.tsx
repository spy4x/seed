/**
 * The operator's app credentials page, drawn by the module's own route over a fake API: what a row
 * says, whose credentials offer Delete, the confirm, and the page numbers in the address.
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
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { createLeaveGuard } from "@spy4x/preact-ui/unsaved-guard"
import type { Formatters } from "@spy4x/time/format"
import type { AdminAppCredentials } from "@domain/api-tokens"
import { type User, UserRole } from "@domain/identity"
import { ADMIN_ENGLISH, ADMIN_PSEUDO, englishLeft } from "@ui/shell/i18n-testing.ts"
import type { AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { apiTokensModule } from "./module.tsx"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  window: globalThis.window,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    window,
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
  document.body.innerHTML = ``
  root = null
})

const PATH = `/api/admin/app-credentials`
const theirs: AdminAppCredentials = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111009`,
  name: `Gemini`,
  redirectUri: `https://oauth.example.com/r/project`,
  createdAt: `2026-10-04T10:00:00.000Z`,
  owner: { id: 42, firstName: `Ada`, lastName: `Lovelace`, email: `ada@example.com` },
}
const mine: AdminAppCredentials = {
  ...theirs,
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d11100a`,
  name: `My helper`,
  owner: { ...theirs.owner, id: 7 },
}

interface Setup {
  /** Every credential there is; a delete takes one out. */
  rows?: AdminAppCredentials[]
  pageSize?: number
  path?: string
  /** The delete's refusal. */
  refusal?: { status: number; message: string }
  translator?: typeof ADMIN_ENGLISH
}

async function open(
  { rows = [theirs, mine], pageSize = 25, path = `/api-tokens/apps`, refusal, translator }: Setup =
    {},
) {
  let left = rows
  const calls: string[] = []
  const request = ((asked: string, init?: RequestInit): Promise<unknown> => {
    calls.push(`${init?.method ?? `GET`} ${asked}`)
    const url = new URL(asked, `http://admin.localhost`)
    if (init?.method === `POST`) {
      if (refusal) return Promise.resolve({ ok: false, status: refusal.status, error: refusal })
      left = left.filter((row) => !asked.includes(row.id))
      return Promise.resolve({ ok: true, status: 200, data: null })
    }
    const page = Number(url.searchParams.get(`page`) ?? 1)
    const credentials = left.slice((page - 1) * pageSize, page * pageSize)
    const data = { credentials, total: left.length, page, pageSize }
    return Promise.resolve({ ok: true, status: 200, data })
  }) as unknown as AdminFetch
  const memory = memoryLocation({ path })
  const toasts = createToastStore()
  const context: AdminContext = {
    request,
    signedOut: () => {},
    toasts,
    operator: { id: 7, role: UserRole.OPERATOR } as User,
    navigate: memory.navigate,
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: signal(new Set()),
    format: () => ({}) as Formatters,
  }
  const View = apiTokensModule.routes.find((route) => route.path === `/api-tokens/apps`)!.View
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <I18nContext.Provider value={translator ?? ADMIN_ENGLISH}>
        <Router hook={memory.hook}>
          <View context={context} params={{}} />
        </Router>
      </I18nContext.Provider>,
      root!,
    )
  )
  await settle()
  await settle()
  return { calls, toasts }
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

const has = (selector: string) => document.querySelector(selector) !== null

async function click(selector: string): Promise<void> {
  await act(() => find(selector).click())
  await settle()
}

const deleteOf = (row: AdminAppCredentials) => `[data-e2e=admin-app-credentials-delete-${row.id}]`
const DIALOG = `[data-e2e=admin-app-credentials-dialog]`
const CONFIRM = `[data-e2e=admin-app-credentials-confirm]`

describe(`the operator's app credentials page`, () => {
  it(`says who owns each Client ID and where its app sends them back`, async () => {
    await open()
    const text = find(`[data-e2e=admin-app-credentials-list]`).textContent
    for (
      const said of [`Gemini`, `Ada Lovelace`, `ada@example.com`, theirs.id, theirs.redirectUri]
    ) {
      expect(text).toContain(said)
    }
    expect(find(`h1`).textContent).toBe(`App credentials`)
    expect(find(`a[href="/api-tokens"]`).getAttribute(`aria-label`)).toBe(
      `Back to API tokens and apps`,
    )
  })

  it(`names the tab after the page, not after the section it is under`, () => {
    const route = apiTokensModule.routes.find((route) => route.path === `/api-tokens/apps`)!
    expect(ADMIN_ENGLISH.t(route.title!)).toBe(`App credentials`)
  })

  it(`offers Delete on other people's credentials only`, async () => {
    await open()
    expect(has(deleteOf(theirs))).toBe(true)
    expect(has(deleteOf(mine))).toBe(false)
  })

  it(`deletes after the confirm, says so, reads the page again and moves focus to the list`, async () => {
    const { calls, toasts } = await open()
    await click(deleteOf(theirs))
    expect(find(DIALOG).textContent).toContain(`Gemini, owned by Ada Lovelace, loses access`)
    expect(calls).toEqual([`GET ${PATH}`])

    await click(CONFIRM)
    expect(calls.slice(1)).toEqual([`POST ${PATH}/${theirs.id}/delete`, `GET ${PATH}`])
    expect(has(DIALOG)).toBe(false)
    expect(has(deleteOf(theirs))).toBe(false)
    expect(toasts.list.value.map((toast) => toast.body)).toEqual([`Gemini deleted.`])
    expect(document.activeElement?.getAttribute(`data-e2e`)).toBe(`admin-app-credentials-list`)
  })

  it(`keeps the dialog open with the refusal`, async () => {
    const refusal = { status: 403, message: `Not on a peer.` }
    const { calls } = await open({ refusal })
    await click(deleteOf(theirs))
    await click(CONFIRM)
    expect(find(DIALOG).textContent).toContain(`Not on a peer.`)
    expect(calls.length).toBe(2)
  })

  it(`reads the page again when someone else deleted them first`, async () => {
    const { calls } = await open({ refusal: { status: 404, message: `Already gone.` } })
    await click(deleteOf(theirs))
    await click(CONFIRM)
    expect(find(DIALOG).textContent).toContain(`Already gone.`)
    expect(calls.at(-1)).toBe(`GET ${PATH}`)
  })

  it(`opens the page the address names, and the last one when that page is empty`, async () => {
    const { calls } = await open({ path: `/api-tokens/apps?page=2`, pageSize: 1 })
    expect(calls).toEqual([`GET ${PATH}?page=2`])
    expect(find(`[data-e2e=admin-app-credentials-list]`).textContent).toContain(`My helper`)

    await act(() => render(null, root!))
    const past = await open({ path: `/api-tokens/apps?page=9`, pageSize: 1 })
    expect(past.calls).toEqual([`GET ${PATH}?page=9`, `GET ${PATH}?page=2`])
    expect(find(`[data-e2e=admin-app-credentials-list]`).textContent).toContain(`My helper`)
  })

  it(`goes to the page before when a delete empties the last one, and focus to its list`, async () => {
    const rows = [mine, theirs]
    const { calls } = await open({ rows, path: `/api-tokens/apps?page=2`, pageSize: 1 })
    await click(deleteOf(theirs))
    await click(CONFIRM)
    await settle()
    expect(calls.slice(2)).toEqual([`GET ${PATH}?page=2`, `GET ${PATH}`])
    const list = find(`[data-e2e=admin-app-credentials-list]`)
    expect(list.textContent).toContain(`My helper`)
    expect(document.activeElement === list).toBe(true)
  })

  it(`says who creates them when there are none`, async () => {
    await open({ rows: [] })
    expect(find(`[data-e2e=admin-app-credentials-list]`).textContent)
      .toContain(`No app credentials yet`)
  })

  it(`shows no English outside the catalogs`, async () => {
    await open({ translator: ADMIN_PSEUDO })
    await click(deleteOf(theirs))
    const data = [theirs, mine].flatMap((row) => [row.id, row.name, row.redirectUri])
    expect(englishLeft(document.body, [...data, `Ada Lovelace`, `ada@example.com`, `AL`]))
      .toEqual([])
  })
})
