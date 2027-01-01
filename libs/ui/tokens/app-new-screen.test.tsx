/**
 * The page that connects an app (`/apps/new`), driven in a browser DOM (happy-dom): the server's
 * address, the form, what the app receives, where focus goes and the credentials shown once.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { compile } from "tailwindcss"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { APP_CREDENTIALS_MESSAGES } from "./app-credentials.tsx"
import type { Message } from "../shell/message.ts"
import { AppNewScreen, type AppNewScreenProps } from "./app-new-screen.tsx"
import { ENGLISH, englishLeft, PSEUDO } from "../shell/i18n-testing.ts"

const window = new Window({ url: `http://app.localhost/apps/new` })
const own = {
  document: globalThis.document,
  FormData: globalThis.FormData,
  location: globalThis.location,
  getComputedStyle: globalThis.getComputedStyle,
}

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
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

/** Renders `node`, into the same root when one is mounted already, as a prop change would. */
async function mount(node: VNode): Promise<void> {
  if (!root) {
    root = document.createElement(`div`)
    document.body.append(root)
  }
  await act(() => render(node, root!))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector(selector)
  if (!element) throw new Error(`nothing matches ${selector}`)
  return element as unknown as T
}

const count = (selector: string) => document.querySelectorAll(selector).length

async function click(selector: string): Promise<void> {
  await act(async () => {
    find(selector).dispatchEvent(
      new window.MouseEvent(`click`, {
        bubbles: true,
        cancelable: true,
        button: 0,
      }) as unknown as Event,
    )
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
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
}

const focusedName = () => (document.activeElement as HTMLInputElement | null)?.name

const ADDRESS = `https://app.example.com/api/v1/mcp`
const NO_ERRORS = { name: null, redirectUri: null, password: null, form: null }
const CREATED = {
  credentials: {
    id: `0197a3c2-5b1e-7f04-8ae4-b1ee5d111009`,
    name: `Gemini`,
    redirectUri: `https://oauth.example.com/callback`,
    createdAt: `2026-10-04T10:00:00.000Z`,
  },
  secret: `shown-once-secret`,
}

function pageProps(
  calls: unknown[][],
  props: Partial<AppNewScreenProps> = {},
): AppNewScreenProps {
  return {
    address: ADDRESS,
    access: `ready`,
    values: { name: ``, redirectUri: ``, password: `` },
    onValueChange: (field, value) => calls.push([`value`, field, value]),
    errors: NO_ERRORS,
    pending: false,
    created: null,
    onCreate: () => calls.push([`create`]),
    onSecretCopied: () => calls.push([`secret copied`]),
    onDone: () => calls.push([`done`]),
    copy: (text) => void calls.push([`copy`, text]),
    navigate: (href) => calls.push([`navigate`, href]),
    ...props,
  }
}

describe(`The page that connects an app`, () => {
  it(`shows the server's address first and copies it, online or not`, async () => {
    const calls: unknown[][] = []
    await mount(<AppNewScreen {...pageProps(calls, { offline: true })} />)

    expect(find(`[data-e2e=app-address]`).textContent).toContain(ADDRESS)
    expect(find(`[data-e2e=app-offline]`).textContent).toContain(`You're offline`)
    const controls = [...document.querySelectorAll(`button, input`)]
    expect(controls[0].getAttribute(`aria-label`)).toBe(`Copy address`)
    await click(`[data-e2e=app-address] button`)
    expect(calls).toEqual([[`copy`, ADDRESS]])
  })

  it(`stacks Cancel above Create in keyboard order on a phone`, async () => {
    await mount(<AppNewScreen {...pageProps([])} />)
    const cancel = find(`[data-e2e=app-cancel]`)
    const footer = cancel.parentElement!
    const css = await compile(`@tailwind utilities;`)
    const style = document.createElement(`style`)
    style.textContent = css.build([...footer.classList])
    document.body.append(style)

    expect(cancel.nextElementSibling?.getAttribute(`data-e2e`)).toBe(`app-create`)
    expect(getComputedStyle(footer).flexDirection).toBe(`column`)
  })

  it(`hands each typed value and the submit to the app`, async () => {
    const calls: unknown[][] = []
    await mount(<AppNewScreen {...pageProps(calls)} />)
    await type(`[name=name]`, `Gemini`)
    await type(`[name=redirectUri]`, `https://oauth.example.com/callback`)
    await type(`[name=password]`, `correct horse`)
    await submit(`[name=name]`)

    expect(calls).toEqual([
      [`value`, `name`, `Gemini`],
      [`value`, `redirectUri`, `https://oauth.example.com/callback`],
      [`value`, `password`, `correct horse`],
      [`create`],
    ])
  })

  it(`focuses the first wrong field and ties each message to its own`, async () => {
    await mount(<AppNewScreen {...pageProps([])} />)
    const errors = {
      ...NO_ERRORS,
      redirectUri: APP_CREDENTIALS_MESSAGES.redirectInvalid,
      password: APP_CREDENTIALS_MESSAGES.passwordMissing,
    }
    await mount(<AppNewScreen {...pageProps([], { errors })} />)

    expect(focusedName()).toBe(`redirectUri`)
    const described = (find(`[name=redirectUri]`).getAttribute(`aria-describedby`) ?? ``)
      .split(` `).map((id) => document.getElementById(id)?.textContent)
    expect(described).toContain(`Enter the full address, starting with https://.`)
    expect(find(`[name=redirectUri]`).getAttribute(`aria-invalid`)).toBe(`true`)
  })

  it(`shows a failed create under the form and moves focus to it`, async () => {
    await mount(<AppNewScreen {...pageProps([])} />)
    const errors = { ...NO_ERRORS, form: APP_CREDENTIALS_MESSAGES.limit }
    await mount(<AppNewScreen {...pageProps([], { errors })} />)

    expect(find(`[data-e2e=app-error]`).textContent).toContain(`You can have 10 sets`)
    expect(find(`[data-e2e=app-error]`).contains(document.activeElement)).toBe(true)
  })

  it(`leads from the limit to the list in the profile, and from no other refusal`, async () => {
    const calls: unknown[][] = []
    const refused = (form: Message) => ({ errors: { ...NO_ERRORS, form } })
    await mount(
      <AppNewScreen {...pageProps(calls, refused(APP_CREDENTIALS_MESSAGES.createFailed))} />,
    )
    expect(count(`[data-e2e=app-error-list]`)).toBe(0)
    await mount(<AppNewScreen {...pageProps(calls, refused(APP_CREDENTIALS_MESSAGES.limit))} />)
    expect(find(`[data-e2e=app-error-list]`).hasAttribute(`data-unsaved-ok`)).toBe(true)
    await click(`[data-e2e=app-error-list]`)
    expect(calls).toEqual([[`navigate`, `/profile/api-tokens`]])
  })

  it(`takes no second submit while a create runs`, async () => {
    const calls: unknown[][] = []
    await mount(<AppNewScreen {...pageProps(calls, { pending: true })} />)
    await submit(`[name=name]`)
    expect(calls).toEqual([])
  })

  it(`offers a password in place of the form to an account without one`, async () => {
    await mount(<AppNewScreen {...pageProps([], { access: `noPassword` })} />)
    expect(count(`form`)).toBe(0)
    expect(find(`[data-e2e=app-address]`).textContent).toContain(ADDRESS)
    expect(find(`[data-e2e=app-no-password] a`).getAttribute(`href`)).toBe(`/profile/security`)
  })

  it(`offers a group in place of the page to a person without one`, async () => {
    await mount(<AppNewScreen {...pageProps([], { access: `noGroup` })} />)
    expect(count(`form, [data-e2e=app-address]`)).toBe(0)
    expect(find(`[data-e2e=app-no-group] a`).getAttribute(`href`)).toBe(`/groups/new`)
  })

  it(`shows no form while it is unknown who may use it`, async () => {
    await mount(<AppNewScreen {...pageProps([], { access: `loading` })} />)
    expect(count(`form`)).toBe(0)
    expect(count(`[data-e2e=app-address]`)).toBe(1)
  })
})

describe(`The credentials just created`, () => {
  it(`open with a warning that the secret shows only now`, async () => {
    await mount(<AppNewScreen {...pageProps([], { created: CREATED })} />)
    expect(find(`[data-e2e=app-copy-now]`).textContent)
      .toContain(`Copy the Client secret now. You won't be able to see it again.`)
  })

  it(`focus the address's copy control, and each value is copied by its own`, async () => {
    const calls: unknown[][] = []
    await mount(<AppNewScreen {...pageProps(calls)} />)
    await mount(<AppNewScreen {...pageProps(calls, { created: CREATED })} />)

    expect(document.activeElement?.getAttribute(`aria-label`)).toBe(`Copy address`)
    expect(count(`form`)).toBe(0)
    await click(`[data-e2e=app-address] button`)
    await click(`[data-e2e=app-client-id] button`)
    expect(calls).toEqual([[`copy`, ADDRESS], [`copy`, CREATED.credentials.id]])
    await click(`[data-e2e=app-client-secret] button`)
    expect(calls.slice(2)).toEqual([[`copy`, CREATED.secret], [`secret copied`]])
    expect(find(`[data-e2e=app-client-secret] [role=status]`).textContent).toBe(`Copied`)
    await click(`[data-e2e=app-done]`)
    expect(calls.at(-1)).toEqual([`done`])
  })

  for (
    const [how, copy] of [
      [`answers false`, () => false],
      [`rejects`, () => Promise.reject(new Error(`denied`))],
    ] as const
  ) {
    it(`never claim a copy when the clipboard ${how}, and say how to go on`, async () => {
      const calls: unknown[][] = []
      await mount(<AppNewScreen {...pageProps(calls, { created: CREATED, copy })} />)
      await click(`[data-e2e=app-client-secret] button`)

      const secret = find(`[data-e2e=app-client-secret]`)
      expect(calls).toEqual([])
      expect(secret.textContent).not.toContain(`Copied`)
      expect(secret.querySelector(`p[aria-hidden]`)?.textContent)
        .toBe(`Could not copy. Select the text and copy it yourself.`)
      expect(secret.querySelector(`code`)?.textContent).toBe(CREATED.secret)
    })
  }

  it(`count a copy of the selected secret, and none of a part of it`, async () => {
    const calls: unknown[][] = []
    await mount(<AppNewScreen {...pageProps(calls, { created: CREATED })} />)
    const code = find(`[data-e2e=app-client-secret] code`)
    const copyOf = async (selected: string) => {
      document.getSelection = () => ({ toString: () => selected }) as Selection
      await act(() => {
        code.dispatchEvent(new window.Event(`copy`, { bubbles: true }) as unknown as Event)
      })
    }
    await copyOf(`shown-once`)
    expect(calls).toEqual([])
    await copyOf(CREATED.secret)
    expect(calls).toEqual([[`secret copied`]])
  })
})

describe(`Every word on the page that connects an app`, () => {
  it(`comes from the catalog`, async () => {
    const data = [ADDRESS, `https://`, CREATED.credentials.id, CREATED.secret]
    const errors = {
      name: APP_CREDENTIALS_MESSAGES.nameMissing,
      redirectUri: APP_CREDENTIALS_MESSAGES.redirectMissing,
      password: APP_CREDENTIALS_MESSAGES.passwordMissing,
      form: APP_CREDENTIALS_MESSAGES.createFailed,
    }
    for (
      const props of [
        { errors, offline: true, docsHref: `https://example.com/docs/api` },
        { access: `noPassword` as const },
        { access: `noGroup` as const },
        { created: CREATED },
      ]
    ) {
      await mount(
        <I18nContext.Provider value={PSEUDO}>
          <AppNewScreen {...pageProps([], props)} />
        </I18nContext.Provider>,
      )
      expect(englishLeft(document.body, data)).toEqual([])
    }
    expect(document.body.textContent).toContain(PSEUDO.t(`AppNewScreen.copyNow`))
    expect(ENGLISH.t(`AppNewScreen.copyNow`)).toContain(`Client secret`)
  })
})
