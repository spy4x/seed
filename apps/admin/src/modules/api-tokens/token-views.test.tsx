/**
 * The blog upload tokens and operator tokens routes, drawn by `apiTokensModule` over a fake API:
 * each route calls its own endpoint, shows its own screen, links to its own create page, revokes
 * its own token, and clears its secret on Done.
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
import { ApiTokenAccess } from "@domain/api-tokens"
import type { BlogUploadToken } from "@domain/blog"
import { type User, UserRole } from "@domain/identity"
import type { OperatorToken } from "@domain/operator-tokens"
import { ADMIN_ENGLISH } from "@ui/shell/i18n-testing.ts"
import type { AdminFetch } from "../../state.ts"
import type { AdminContext } from "../types.ts"
import { apiTokensModule } from "./module.tsx"

const window = new Window({ url: `http://admin.localhost/` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  window: globalThis.window,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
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

const UPLOAD_API = `/api/admin/blog/upload-tokens`
const OPERATOR_API = `/api/admin/operator-tokens`
const UPLOAD_SECRET = `tpu_route-test-secret`
const OPERATOR_SECRET = `tpo_route-test-secret`

const uploadToken: BlogUploadToken = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111011`,
  name: `Studio laptop`,
  createdBy: 7,
  createdAt: `2026-10-01T10:00:00.000Z`,
  expiresAt: `2026-12-30T10:00:00.000Z`,
  lastUsedAt: null,
}

const operatorToken: OperatorToken = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111012`,
  name: `Support bot`,
  role: UserRole.SUPERVISOR,
  access: ApiTokenAccess.WRITE,
  createdBy: 7,
  createdAt: `2026-10-02T10:00:00.000Z`,
  expiresAt: `2026-12-31T10:00:00.000Z`,
  lastUsedAt: null,
}

interface Call {
  method: string
  path: string
  body: unknown
}

async function open(path: string) {
  const calls: Call[] = []
  let uploads = [uploadToken]
  let operators = [operatorToken]
  const request = ((asked: string, init?: RequestInit): Promise<unknown> => {
    const method = init?.method ?? `GET`
    const body = typeof init?.body === `string` ? JSON.parse(init.body) : undefined
    calls.push({ method, path: asked, body })
    if (asked === `/api/auth/demo`) {
      return Promise.resolve({ ok: true, status: 200, data: { admin: null } })
    }
    if (asked === UPLOAD_API && method === `GET`) {
      return Promise.resolve({ ok: true, status: 200, data: { tokens: uploads } })
    }
    if (asked === OPERATOR_API && method === `GET`) {
      return Promise.resolve({ ok: true, status: 200, data: { tokens: operators } })
    }
    if (asked.startsWith(`${UPLOAD_API}/`) && method === `DELETE`) {
      uploads = uploads.filter((row) => !asked.endsWith(`/${row.id}`))
      return Promise.resolve({ ok: true, status: 200, data: null })
    }
    if (asked.startsWith(`${OPERATOR_API}/`) && method === `DELETE`) {
      operators = operators.filter((row) => !asked.endsWith(`/${row.id}`))
      return Promise.resolve({ ok: true, status: 200, data: null })
    }
    if (asked === UPLOAD_API && method === `POST`) {
      return Promise.resolve({
        ok: true,
        status: 201,
        data: { token: uploadToken, secret: UPLOAD_SECRET },
      })
    }
    if (asked === OPERATOR_API && method === `POST`) {
      return Promise.resolve({
        ok: true,
        status: 201,
        data: { token: operatorToken, secret: OPERATOR_SECRET },
      })
    }
    return Promise.resolve({ ok: false, status: 404, error: { status: 404, message: asked } })
  }) as unknown as AdminFetch

  const memory = memoryLocation({ path, record: true })
  const context: AdminContext = {
    request,
    signedOut: () => {},
    toasts: createToastStore(),
    operator: { id: 7, role: UserRole.ADMIN } as User,
    navigate: memory.navigate,
    leaveGuard: createLeaveGuard(),
    personTabs: [],
    moduleIds: signal(new Set()),
    format: () => ({}) as Formatters,
  }
  const renderRoute = async (routePath: string) => {
    const route = apiTokensModule.routes.find((entry) => entry.path === routePath)
    if (!route) throw new Error(`no route for ${routePath}`)
    const View = route.View
    if (!root) {
      root = document.createElement(`div`)
      document.body.append(root)
    }
    await act(() =>
      render(
        <I18nContext.Provider value={ADMIN_ENGLISH}>
          <Router hook={memory.hook}>
            <View context={context} params={{}} />
          </Router>
        </I18nContext.Provider>,
        root!,
      )
    )
    await settle()
    await settle()
  }
  await renderRoute(path)
  return { calls, memory, renderRoute }
}

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

async function click(selector: string): Promise<void> {
  await act(() => find<HTMLElement>(selector).click())
  await settle()
}

async function type(selector: string, value: string): Promise<void> {
  const field = find<HTMLInputElement>(selector)
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  await settle()
}

describe(`apiTokensModule token routes`, () => {
  it(`wires /api-tokens/upload to the upload tokens API and create page`, async () => {
    const { calls } = await open(`/api-tokens/upload`)
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `GET ${UPLOAD_API}`,
      `GET /api/auth/demo`,
    ])
    expect(find(`[data-e2e=admin-upload-tokens-title]`).textContent).toBe(`Blog upload tokens`)
    expect(find(`[data-e2e=admin-upload-tokens-new]`).getAttribute(`href`)).toBe(
      `/api-tokens/upload/new`,
    )
    await click(`[data-e2e=admin-upload-token-revoke-${uploadToken.id}]`)
    await click(`[data-e2e=admin-upload-tokens-confirm]`)
    expect(calls.slice(2).map((call) => `${call.method} ${call.path}`)).toEqual([
      `DELETE ${UPLOAD_API}/${uploadToken.id}`,
      `GET ${UPLOAD_API}`,
    ])
  })

  it(`creates an upload token on /api-tokens/upload/new, shows the secret once and navigates back on Done`, async () => {
    const { calls, memory, renderRoute } = await open(`/api-tokens/upload/new`)
    await type(`[data-e2e=admin-upload-token-name-input]`, `Studio laptop`)
    await type(`[data-e2e=admin-upload-token-password]`, `Passw0rd!`)
    await submit(`[data-e2e=admin-upload-token-name-input]`)
    expect(calls).toEqual([
      {
        method: `POST`,
        path: UPLOAD_API,
        body: { name: `Studio laptop`, expiresInDays: 90, password: `Passw0rd!` },
      },
    ])
    expect(find(`[data-e2e=admin-upload-token-secret]`).textContent).toContain(UPLOAD_SECRET)
    await click(`[data-e2e=admin-upload-token-done]`)
    expect(memory.history.at(-1)).toBe(`/api-tokens/upload`)
    await renderRoute(`/api-tokens/upload/new`)
    expect(document.body.textContent).not.toContain(UPLOAD_SECRET)
    expect(document.querySelector(`[data-e2e=admin-upload-token-name-input]`)).not.toBe(null)
  })

  it(`wires /api-tokens/operator to the operator tokens API and create page`, async () => {
    const { calls } = await open(`/api-tokens/operator`)
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      `GET ${OPERATOR_API}`,
      `GET /api/auth/demo`,
    ])
    expect(find(`[data-e2e=admin-operator-tokens-title]`).textContent).toBe(`Operator tokens`)
    expect(find(`[data-e2e=admin-operator-tokens-new]`).getAttribute(`href`)).toBe(
      `/api-tokens/operator/new`,
    )
    await click(`[data-e2e=admin-operator-token-revoke-${operatorToken.id}]`)
    await click(`[data-e2e=admin-operator-tokens-confirm]`)
    expect(calls.slice(2).map((call) => `${call.method} ${call.path}`)).toEqual([
      `DELETE ${OPERATOR_API}/${operatorToken.id}`,
      `GET ${OPERATOR_API}`,
    ])
  })

  it(`creates an operator token on /api-tokens/operator/new, shows the secret once and navigates back on Done`, async () => {
    const { calls, memory, renderRoute } = await open(`/api-tokens/operator/new`)
    await type(`[data-e2e=admin-operator-token-name-input]`, `Support bot`)
    await click(`[name=role][value='${UserRole.SUPERVISOR}']`)
    await click(`[name=access][value='${ApiTokenAccess.WRITE}']`)
    await type(`[data-e2e=admin-operator-token-password]`, `Passw0rd!`)
    await submit(`[data-e2e=admin-operator-token-name-input]`)
    expect(calls).toEqual([
      {
        method: `POST`,
        path: OPERATOR_API,
        body: {
          name: `Support bot`,
          role: UserRole.SUPERVISOR,
          access: ApiTokenAccess.WRITE,
          expiresInDays: 90,
          password: `Passw0rd!`,
        },
      },
    ])
    expect(find(`[data-e2e=admin-operator-token-secret]`).textContent).toContain(OPERATOR_SECRET)
    await click(`[data-e2e=admin-operator-token-done]`)
    expect(memory.history.at(-1)).toBe(`/api-tokens/operator`)
    await renderRoute(`/api-tokens/operator/new`)
    expect(document.body.textContent).not.toContain(OPERATOR_SECRET)
    expect(document.querySelector(`[data-e2e=admin-operator-token-name-input]`)).not.toBe(null)
  })
})
