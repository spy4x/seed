/**
 * The page that connects an app, drawn by the real view over a real store with a fake API: what the
 * screen's own tests cannot show is who gets the form, that the secret is gone after leaving, and
 * when leaving asks first.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { Router } from "wouter-preact"
import { memoryLocation } from "wouter-preact/memory-location"
import type { AppCredentialsCreateRequest } from "@domain/api-tokens"
import { GroupRole } from "@domain/groups"
import type { SignInMethod, User } from "@domain/identity"
import { ENGLISH } from "@ui/i18n-testing.ts"
import { APP_CREDENTIALS_MESSAGES } from "@ui/app-credentials.tsx"
import { createAppCredentialsStore } from "../state/app-credentials.ts"
import { groupsStore } from "../state/groups.ts"
import { sessionState } from "../state/session.ts"
import type { SignInMethodsHttp } from "../state/sign-in-methods.ts"
import { AppNewView } from "./AppNewView.tsx"

const window = new Window({ url: `http://app.localhost/apps/new` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  location: globalThis.location,
  window: globalThis.window,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    location: window.location,
    window,
  })
})

afterAll(async () => {
  Object.assign(globalThis, own)
  await window.happyDOM.close()
})

let root: HTMLElement | null = null

beforeEach(() => {
  groupsStore.groups.value = [{
    id: `7b6d8d6c-1af5-4f04-8ae4-b1ee5d111002`,
    name: `Personal`,
    role: GroupRole.OWNER,
    authorizationRevision: `1`,
    changeSequence: `1`,
    updatedAt: `2026-10-02T00:00:00.000Z`,
  }]
  groupsStore.loading.value = false
})

afterEach(async () => {
  if (root) await act(() => render(null, root!))
  document.body.innerHTML = ``
  root = null
  groupsStore.reset()
  await act(() => {
    window.dispatchEvent(new window.Event(`online`))
  })
})

const SECRET = `shown-once-secret`
const credentials = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111009`,
  name: `Gemini`,
  redirectUri: `https://oauth.example.com/callback`,
  createdAt: `2026-10-04T10:00:00.000Z`,
}
const PASSWORD: SignInMethod[] = [{ kind: `password` } as SignInMethod]

/** The page at `/apps/new` for an account with these sign-in methods; `null`: they cannot be read. */
async function page(
  { kinds = PASSWORD as SignInMethod[] | null, copy = (): boolean => true } = {},
) {
  const sent: AppCredentialsCreateRequest[] = []
  const store = createAppCredentialsStore({
    list: () => Promise.resolve({ ok: true, data: { credentials: [] } }),
    create: (request) => {
      sent.push(request)
      return Promise.resolve({ ok: true, data: { credentials, secret: SECRET } })
    },
    remove: () => Promise.resolve({ ok: true, data: null }),
  })
  const methods = {
    list: () =>
      Promise.resolve(
        kinds === null
          ? { ok: false, error: `No` }
          : { ok: true, methods: kinds, emailLink: false },
      ),
  } as unknown as SignInMethodsHttp
  const location = memoryLocation({ path: `/apps/new`, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() =>
    render(
      <Router hook={location.hook}>
        <AppNewView store={store} methods={methods} copy={copy} />
      </Router>,
      root!,
    )
  )
  // The sign-in methods are read once the page is on screen.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return { store, sent, location }
}

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

const count = (selector: string) => document.querySelectorAll(selector).length

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

async function create(): Promise<void> {
  for (
    const [name, value] of [
      [`name`, `Gemini`],
      [`redirectUri`, credentials.redirectUri],
      [`password`, `correct horse`],
    ]
  ) {
    const field = find(`[name=${name}]`) as HTMLInputElement
    field.value = value
    await act(() => {
      field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
    })
  }
  await act(async () => {
    find(`[name=name]`).closest(`form`)!.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>(`dialog button`)]
    .find((button) => button.textContent?.trim() === label)!

describe(`AppNewView`, () => {
  it(`gives the address of the server the app is served from`, async () => {
    await page()
    expect(find(`[data-e2e=app-address]`).textContent)
      .toContain(`http://app.localhost/api/v1/mcp`)
  })

  it(`leaves at once on Done when the secret was copied, and keeps it in no store, storage or address`, async () => {
    const { store, sent, location } = await page()
    await create()
    expect(sent.length).toBe(1)
    expect(find(`[data-e2e=app-client-secret]`).textContent).toContain(SECRET)

    await click(find(`[data-e2e=app-client-secret] button`))
    await click(find(`[data-e2e=app-done]`))
    expect(location.history).toEqual([`/apps/new`, `/profile/api-tokens`])
    const kept = Object.values(store).map((part) => typeof part === `function` ? null : part.value)
    const places = [kept, location.history, { ...localStorage }, { ...sessionStorage }]
    expect(JSON.stringify(places)).not.toContain(SECRET)
  })

  it(`asks on Done while the secret was never copied, whatever else was`, async () => {
    const { location } = await page({ copy: () => false })
    await create()
    await click(find(`[data-e2e=app-client-id] button`))
    await click(find(`[data-e2e=app-client-secret] button`))
    await click(find(`[data-e2e=app-done]`))
    expect(find(`dialog`).textContent).toContain(`Leave without copying?`)
    expect(location.history).toEqual([`/apps/new`])

    await click(dialogButton(`Stay`))
    expect(find(`[data-e2e=app-client-secret]`).textContent).toContain(SECRET)
    await click(find(`[data-e2e=app-done]`))
    await click(dialogButton(`Leave`))
    expect(location.history.at(-1)).toBe(`/profile/api-tokens`)
  })

  it(`offers a password instead of the form to an account that has none`, async () => {
    await page({ kinds: [{ kind: `google` } as SignInMethod] })
    expect(count(`[data-e2e=app-no-password]`)).toBe(1)
    expect(count(`form`)).toBe(0)
  })

  it(`shows the form when the sign-in methods cannot be read`, async () => {
    await page({ kinds: null })
    expect(count(`form`)).toBe(1)
  })

  it(`shows a person without a group how to make one`, async () => {
    groupsStore.groups.value = []
    await page()
    expect(count(`[data-e2e=app-no-group]`)).toBe(1)
  })

  it(`refuses a guest at once, and Not now goes back to the profile`, async () => {
    sessionState.value = {
      ...sessionState.value,
      user: { id: 7, guestSince: new Date(`2026-10-21T00:00:00.000Z`) } as User,
    }
    try {
      const { location } = await page()
      expect(count(`[data-e2e=app-password]`)).toBe(0)
      await click(find(`[data-e2e=guest-refusal-close]`))
      expect(location.history.at(-1)).toBe(`/profile/api-tokens`)
    } finally {
      sessionState.value = { ...sessionState.value, user: null }
    }
  })

  it(`sends nothing while offline and says why under the form`, async () => {
    const { sent } = await page()
    await act(() => {
      window.dispatchEvent(new window.Event(`offline`))
    })
    await create()
    expect(sent).toEqual([])
    expect(find(`[data-e2e=app-error]`).textContent)
      .toContain(ENGLISH.t(APP_CREDENTIALS_MESSAGES.offline))
  })
})
