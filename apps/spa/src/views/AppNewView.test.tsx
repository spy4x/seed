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
import { guardNavigate } from "@platform/leave.ts"
import { pageTitle } from "@ui/shell/brand.ts"
import { ENGLISH } from "@ui/shell/i18n-testing.ts"
import { APP_CREDENTIALS_MESSAGES } from "@ui/tokens/app-credentials.tsx"
import { createAppCredentialsStore } from "../state/app-credentials.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { demoMode, demoSignUpUrl } from "../state/demo.ts"
import { sessionState } from "../state/session.ts"
import type { SignInMethodsHttp } from "../state/sign-in-methods.ts"
import { AppNewView } from "./AppNewView.tsx"
import { type ChoicePorts, runChoice } from "./palette-choice.ts"
import { spaShortcutRows } from "./shortcuts.ts"

const window = new Window({ url: `http://app.localhost/apps/new` })
const own = {
  document: globalThis.document,
  Element: globalThis.Element,
  FormData: globalThis.FormData,
  getComputedStyle: globalThis.getComputedStyle,
  HTMLAnchorElement: globalThis.HTMLAnchorElement,
  location: globalThis.location,
  window: globalThis.window,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    // The leave guard asks what was clicked.
    Element: window.Element,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLAnchorElement: window.HTMLAnchorElement,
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

/**
 * The page at `/apps/new` for an account with these sign-in methods; `null`: they cannot be read. With
 * `lost` the answer to a create never arrives; otherwise it arrives once `answered` settles.
 */
async function page(
  {
    kinds = PASSWORD as SignInMethod[] | null,
    copy = (): boolean => true,
    lost = false,
    answered = Promise.resolve(),
    reply,
  }: {
    kinds?: SignInMethod[] | null
    copy?: () => boolean
    lost?: boolean
    answered?: Promise<void>
    reply?: (call: number) => Promise<
      | { ok: true; data: { credentials: typeof credentials; secret: string } }
      | { ok: false; code?: string; status?: number; error: string }
    >
  } = {},
) {
  const sent: AppCredentialsCreateRequest[] = []
  const store = createAppCredentialsStore({
    list: () => Promise.resolve({ ok: true, data: { credentials: [] } }),
    create: async (request) => {
      sent.push(request)
      if (reply) return await reply(sent.length)
      if (lost) throw new TypeError(`Failed to fetch`)
      await answered
      return { ok: true, data: { credentials, secret: SECRET } }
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

async function type(name: string, value: string): Promise<void> {
  const field = find(`[name=${name}]`) as HTMLInputElement
  field.value = value
  await act(() => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
  })
}

async function create(): Promise<void> {
  await type(`name`, `Gemini`)
  await type(`redirectUri`, credentials.redirectUri)
  await type(`password`, `correct horse`)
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

  it(`asks before a g shortcut or a palette pick takes an uncopied secret away`, async () => {
    const { location } = await page()
    await create()
    // The shell's own ways to leave from code, wired as `AppShell` wires them.
    const go = guardNavigate(leaveGuard, location.navigate)
    const shortcut = spaShortcutRows({
      navigate: go,
      openShortcuts: () => {},
      openNewNote: () => {},
      openFeedback: () => {},
      activityGroupId: null,
    }).find((row) => row.keys === `g t`)!
    const pick = () =>
      runChoice(
        { kind: `page`, href: `/tags` },
        { navigate: location.navigate, leave: leaveGuard.navigate } as unknown as ChoicePorts,
      )
    for (const leave of [() => shortcut.run!(), pick]) {
      await act(async () => {
        await leave()
      })
      expect(find(`dialog`).textContent).toContain(`Leave without copying?`)
      expect(location.history).toEqual([`/apps/new`])
      await click(dialogButton(`Stay`))
      expect(find(`[data-e2e=app-client-secret]`).textContent).toContain(SECRET)
    }
    await act(() => shortcut.run!())
    await click(dialogButton(`Leave`))
    expect(location.history).toEqual([`/apps/new`, `/tags`])
  })

  it(`asks before a filled-in form is left, and not before an empty one`, async () => {
    const { location } = await page()
    const go = guardNavigate(leaveGuard, location.navigate)
    await type(`name`, `Gemini`)
    await act(() => go(`/tags`))
    expect(find(`dialog`).textContent).toContain(`You haven't created these credentials yet.`)
    expect(location.history).toEqual([`/apps/new`])

    await click(dialogButton(`Keep editing`))
    expect((find(`[name=name]`) as HTMLInputElement).value).toBe(`Gemini`)
    await type(`name`, ``)
    await act(() => go(`/tags`))
    expect(location.history).toEqual([`/apps/new`, `/tags`])
  })

  it(`names the tab after the credentials to copy once they exist`, async () => {
    await page()
    await create()
    expect(document.title).toBe(pageTitle(`Copy your credentials`))
  })

  it(`keeps the secret when the answer arrives while the page asks about leaving`, async () => {
    const answer = Promise.withResolvers<void>()
    const { location } = await page({ answered: answer.promise })
    await create()
    await act(() => guardNavigate(leaveGuard, location.navigate)(`/tags`))
    expect(find(`dialog`).textContent).toContain(`Leave while creating?`)
    expect(find(`dialog`).textContent).toContain(`These credentials are still being created.`)
    // Outside `act`, which would draw the emptied form and the new secret as one update.
    answer.resolve()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(location.history).toEqual([`/apps/new`])
    expect(find(`dialog`).textContent).toContain(`Leave without copying?`)
  })

  it(`releases submitting after a failed create so clearing leaves freely and retrying works`, async () => {
    const { location } = await page({
      reply: (call) =>
        call === 1
          ? Promise.resolve({ ok: false, code: `NO`, status: 500, error: `Refused.` })
          : Promise.resolve({ ok: true, data: { credentials, secret: SECRET } }),
    })
    await create()
    await type(`name`, ``)
    await type(`redirectUri`, ``)
    await type(`password`, ``)
    await act(() => guardNavigate(leaveGuard, location.navigate)(`/tags`))
    expect(location.history).toEqual([`/apps/new`, `/tags`])

    // Submitting again still works and creates the credentials.
    await create()
    expect(find(`[data-e2e=app-client-secret]`).textContent).toContain(SECRET)
  })

  it(`opens the tokens list from TOO_MANY_CREDENTIALS without a discard prompt`, async () => {
    const { location } = await page({
      reply: () =>
        Promise.resolve({
          ok: false,
          code: `TOO_MANY_CREDENTIALS`,
          status: 409,
          error: `Too many credentials.`,
        }),
    })
    await create()
    // Name and redirect URI stay filled after failure (only password is cleared), so the form is still dirty.
    const link = find(`[data-e2e=app-error-list]`)
    expect(link.hasAttribute(`data-unsaved-ok`)).toBe(true)
    await click(link)
    expect(location.history).toEqual([`/apps/new`, `/profile/api-tokens`])
  })

  it(`says a lost answer may have created credentials, and shows where to look`, async () => {
    const { location } = await page({ lost: true })
    await create()
    expect(find(`[data-e2e=app-error]`).textContent)
      .toContain(`The credentials may have been created`)
    // "You haven't created these credentials yet" would contradict the message, so nothing asks.
    await click(find(`[data-e2e=app-error-list]`))
    expect(location.history).toEqual([`/apps/new`, `/profile/api-tokens`])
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
      demoMode.value = true
      demoSignUpUrl.value = "https://app.example.com/sign-up"

      const { location } = await page()
      expect(find("[data-e2e=guest-refusal] a").getAttribute("href")).toBe(demoSignUpUrl.value)
      expect(count(`[data-e2e=app-password]`)).toBe(0)
      await click(find(`[data-e2e=guest-refusal-close]`))
      expect(location.history.at(-1)).toBe(`/profile/api-tokens`)
    } finally {
      demoMode.value = false
      demoSignUpUrl.value = null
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
