/**
 * "App credentials" under the profile's tokens, driven in a browser DOM (happy-dom): what a row
 * says, the delete that asks first, and where focus goes when a row leaves.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render } from "preact"
import { act } from "preact/test-utils"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import type { AppCredentials } from "@domain/api-tokens"
import { ApiTokens } from "./api-tokens.tsx"
import { APP_CREDENTIALS_MESSAGES, type AppCredentialsProps } from "./app-credentials.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

const window = new Window({ url: `http://app.localhost/profile/api-tokens` })
const own = {
  document: globalThis.document,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
  CSS: globalThis.CSS,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    location: window.location,
    getComputedStyle: window.getComputedStyle.bind(window),
    CSS: window.CSS,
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

const first: AppCredentials = {
  id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111009`,
  name: `Gemini`,
  redirectUri: `https://oauth.example.com/r/some-project?x=1`,
  createdAt: `2026-10-04T10:00:00.000Z`,
}
const second = { ...first, id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d11100a`, name: `Helper` }
const third = { ...first, id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d11100b`, name: `Robot` }

/** The profile's section with no token and the given credentials. */
async function section(
  credentials: Partial<AppCredentialsProps>,
  { error = null as string | null, translator = ENGLISH } = {},
): Promise<void> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() =>
    render(
      <I18nContext.Provider value={translator}>
        <ApiTokens
          tokens={[]}
          canCreate
          error={error}
          revokingIds={new Set()}
          revokeFailures={[]}
          onRevoke={() => {}}
          credentials={{
            credentials: [first, second, third],
            error: null,
            savedAt: null,
            deletingIds: new Set(),
            deleteFailures: [],
            onDelete: () => {},
            ...credentials,
          }}
        />
      </I18nContext.Provider>,
      root!,
    )
  )
}

function find(selector: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element
}

async function click(element: Element): Promise<void> {
  await act(() => {
    element.dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
  })
}

const deleteButton = (one: AppCredentials) => find(`[data-e2e=app-credentials-delete-${one.id}]`)
const dialogButton = (label: string) =>
  [...document.querySelectorAll(`[data-e2e=app-credentials-delete-confirm] button`)]
    .find((button) => button.textContent?.trim() === label)!
const focused = () => document.activeElement?.getAttribute(`data-e2e`)

describe(`App credentials on the profile`, () => {
  it(`show each name, Client ID, the host it sends the person back to and its day`, async () => {
    await section({})
    const row = find(`[data-e2e=app-credentials-${first.id}]`).textContent
    expect(row).toContain(`Gemini`)
    expect(row).toContain(first.id)
    expect(row).toContain(`Sends you back to oauth.example.com`)
    expect(row).not.toContain(`some-project`)
    expect(row).toContain(`Created `)
    expect(find(`[data-e2e=app-credentials-${first.id}] time`).getAttribute(`datetime`))
      .toBe(first.createdAt)
  })

  it(`have no group when there are none`, async () => {
    for (const credentials of [[], null]) {
      await section({ credentials })
      expect(document.querySelectorAll(`[data-e2e=app-credentials]`).length).toBe(0)
    }
  })

  it(`are deleted only after the person confirms`, async () => {
    const deleted: string[] = []
    await section({ onDelete: ({ id }) => deleted.push(id) })
    expect(deleteButton(second).textContent).toBe(`Delete Helper`)
    await click(deleteButton(second))
    expect(find(`[data-e2e=app-credentials-delete-confirm]`).textContent)
      .toContain(`Delete the credentials “Helper”?`)
    await click(dialogButton(`Cancel`))
    expect(deleted).toEqual([])

    await click(deleteButton(second))
    await click(dialogButton(`Delete credentials`))
    expect(deleted).toEqual([second.id])
  })

  it(`tell two sets of one name apart in Delete and its question by their Client ID's start`, async () => {
    const twin = { ...first, id: `0197b4d3-6c2f-7f04-8ae4-b1ee5d111009` }
    await section({ credentials: [first, twin, second] })
    const named = `\u2068Gemini (\u20660197b4d3-6c2f…\u2069)\u2069`
    expect(deleteButton(twin).textContent).toBe(`Delete ${named}`)
    expect(deleteButton(second).textContent).toBe(`Delete Helper`)
    await click(deleteButton(twin))
    const question = find(`[data-e2e=app-credentials-delete-confirm]`)
    expect(question.textContent).toContain(`Delete the credentials “${named}”?`)
    expect(question.querySelector(`.whitespace-nowrap`)?.textContent)
      .toBe(`\u20660197b4d3-6c2f…\u2069`)
  })

  it(`move focus to the next row's Delete, and to Connect an app after the last`, async () => {
    await section({})
    deleteButton(second).focus()
    await section({ deletingIds: new Set([second.id]) })
    await section({ credentials: [first, third] })
    expect(focused()).toBe(`app-credentials-delete-${third.id}`)

    await section({ credentials: [first] })
    deleteButton(first).focus()
    await section({ credentials: [first], deletingIds: new Set([first.id]) })
    await section({ credentials: [] })
    expect(focused()).toBe(`app-connect-open`)
  })

  it(`keep the list and the focus when a delete fails, and say why above it`, async () => {
    await section({})
    deleteButton(second).focus()
    await section({ deletingIds: new Set([second.id]) })
    await section({
      deleteFailures: [{ id: second.id, name: `Helper`, message: APP_CREDENTIALS_MESSAGES.failed }],
    })
    expect(focused()).toBe(`app-credentials-delete-${second.id}`)
    expect(find(`[data-e2e=app-credentials-delete-failed-${second.id}][role=alert]`).textContent)
      .toBe(`Could not delete “Helper”. Could not load or delete your app credentials. Try again.`)
  })

  it(`say that credentials deleted elsewhere are gone, as a status and no error`, async () => {
    await section({ deleteFailures: [{ id: second.id, name: `Helper`, message: null }] })
    const line = find(`[data-e2e=app-credentials-delete-failed-${second.id}]`)
    expect(line.getAttribute(`role`)).toBe(`status`)
    expect(line.textContent).toBe(`The credentials “Helper” are already deleted.`)
  })

  it(`show only the deleted row's button busy`, async () => {
    await section({ deletingIds: new Set([second.id]) })
    expect(deleteButton(second).getAttribute(`aria-busy`)).toBe(`true`)
    expect(deleteButton(third).getAttribute(`aria-busy`)).toBeNull()
  })

  it(`say once that the server is away when both lists fail alike`, async () => {
    const away = `Can't reach the server. Try again.`
    await section({ credentials: null, error: away }, { error: away })
    expect(document.body.textContent?.split(away).length).toBe(2)
  })

  it(`say how old the copy saved on this device is`, async () => {
    await section({ savedAt: 1_760_000_000_000 })
    expect(find(`[data-e2e=api-tokens-saved-copy]`).textContent)
      .toContain(`Saved copy of your tokens and apps`)
  })

  it(`show no English outside the catalogs`, async () => {
    await section({ error: APP_CREDENTIALS_MESSAGES.failed }, { translator: PSEUDO })
    await click(deleteButton(first))
    const data = [first, second, third].flatMap((one) => [one.id, one.name])
    expect(englishLeft(document.body, [...data, `oauth.example.com`])).toEqual([])
    expect(document.body.textContent).toContain(PSEUDO.t(`AppCredentials.deleteMessage`))
  })
})
