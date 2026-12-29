/**
 * The way back to an app's approval page (`/authorize?…`) through each view that signs a person in,
 * in a browser DOM (happy-dom) over a fake API: the address comes out as it went in, as a page load
 * and never an in-app route, and a person the app already takes for signed in is sent on once. Also
 * where a sign-up by code lands when it was started from an invitation link.
 */
import { expect } from "@std/expect"
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "@std/testing/bdd"
import { Window } from "happy-dom"
import { render, type VNode } from "preact"
import { act } from "preact/test-utils"
import { Route, Router } from "wouter-preact"
import { stub } from "@std/testing/mock"
import { startBotCheck } from "../state/bot-check.ts"
import { memoryLocation } from "wouter-preact/memory-location"
import appEn from "@i18n/app/en.ts"
import { memoryStorage } from "@spy4x/platform/browser/storage"
import { withNext } from "@ui/shell/progressive.tsx"
import { ResetPasswordScreen } from "@ui/auth/password-reset-screen.tsx"
import { configureModules, startModules, stopChanges } from "../modules.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { forgetSentCode } from "../state/sign-in-code.ts"
import { rememberKeep } from "../state/guest.ts"
import { takeHandedOffAddress } from "../state/address-handoff.ts"
import { forgetApprovalSignIn } from "../state/approval-return.ts"
import { AuthView } from "./AuthView.tsx"
import { ConfirmSignUpView } from "./ConfirmSignUpView.tsx"
import { GuestTakenView, KeepView, withKept } from "./GuestViews.tsx"
import { ForgotPasswordView } from "./PasswordResetView.tsx"
import { SignInCodeView } from "./SignInCodeView.tsx"
import { SignUpCodeView } from "./SignUpCodeView.tsx"

/** An app's request with everything a careless hop would change: `%26`, `%2F`, `+`, a long state. */
const APPROVAL = `/authorize?client_id=https%3A%2F%2Fapp.example%2Fclient.json` +
  `&redirect_uri=https%3A%2F%2Fapp.example%2Fcb%3Fa%3D1%26b%3D2&scope=notes%3Aread+notes%3Awrite` +
  `&state=${`aB3-_%2F%2B%3D`.repeat(180)}`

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
let tabKept: ReturnType<typeof memoryStorage> | null = memoryStorage()
/** Every page load the views asked for, in order. */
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
  replace: (to: string) => void loads.push(to),
}
/** The body of each `POST`, by path. */
let posted: Record<string, unknown> = {}
let root: HTMLElement

beforeAll(() => {
  Object.assign(globalThis, {
    document: window.document,
    FormData: window.FormData,
    getComputedStyle: window.getComputedStyle.bind(window),
    HTMLElement: window.HTMLElement,
  })
  Object.defineProperty(globalThis, `location`, { configurable: true, get: () => page })
  Object.defineProperty(globalThis, `sessionStorage`, {
    configurable: true,
    get: () => {
      if (tabKept === null) throw new DOMException(`blocked`, `SecurityError`)
      return tabKept
    },
  })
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
  tabKept = memoryStorage()
  loads = []
  posted = {}
})

afterEach(async () => {
  await act(() => render(null, root))
  root.remove()
  stopChanges()
  configureModules({})
  sessionState.value = signedOut
  globalThis.fetch = own.fetch
  forgetApprovalSignIn()
  forgetSentCode()
  forgetSentCode(`sign-up`)
})

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

const ACCOUNT = { id: 1, email: `ada@example.com`, guestSince: null } as unknown as SessionUser
const GUEST = { id: 2, email: null, guestSince: `2026-12-01T00:00:00Z` } as unknown as SessionUser

function signedInAs(user: SessionUser): void {
  sessionState.value = { ...sessionState.value, user }
}

/** A guest whose device holds no unsent edits, so `/keep/taken` switches without asking. */
function guestWithNothingUnsent(): void {
  configureModules({ realtime: false, offline: false })
  signedInAs(GUEST)
  const databases = { list: () => Promise.resolve([]), delete: () => Promise.resolve() }
  startModules(GUEST.id, { pull: () => {}, check: () => Promise.resolve() }, { databases })
}

/** The Google account the guest tried belongs to someone else, with nothing left to prove. */
const TAKEN = {
  "GET /api/auth/guest/switch": () =>
    Response.json({
      switch: {
        method: `google`,
        maskedEmail: `a***@example.com`,
        needsPassword: false,
        needsCode: false,
        groups: [],
        notes: 0,
      },
    }),
}

/** Opens `view` at `path` over an API that answers `answers` by `<method> <path>`, else `{}`. */
async function open(
  view: VNode,
  path: string,
  answers: Record<string, () => Response | Promise<Response>> = {},
): Promise<string[]> {
  globalThis.fetch = ((input: string, init?: RequestInit) => {
    const at = new URL(input, `http://app.localhost`).pathname
    const method = init?.method ?? `GET`
    if (method === `POST`) posted[at] = init?.body ? JSON.parse(String(init.body)) : null
    return Promise.resolve(answers[`${method} ${at}`]?.() ?? Response.json({}))
  }) as typeof fetch
  const { hook, history } = memoryLocation({ path, record: true })
  root = document.createElement(`div`)
  document.body.append(root)
  await act(() => render(<Router hook={hook}>{view}</Router>, root))
  await act(settle)
  return history
}

const find = (selector: string) => {
  const found = root.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`no ${selector} in ${root.textContent}`)
  return found
}

async function type(selector: string, value: string): Promise<void> {
  const field = find(selector) as HTMLInputElement
  field.value = value
  await act(async () => {
    field.dispatchEvent(new window.Event(`input`, { bubbles: true }) as unknown as Event)
    await settle()
  })
  await act(settle)
}

async function submit(selector: string): Promise<void> {
  const form = find(selector).closest(`form`)!
  await act(async () => {
    form.dispatchEvent(
      new window.SubmitEvent(`submit`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await settle()
  })
  await act(settle)
}

async function press(selector: string): Promise<void> {
  await act(async () => {
    find(selector).dispatchEvent(
      new window.MouseEvent(`click`, { bubbles: true, cancelable: true }) as unknown as Event,
    )
    await settle()
  })
  await act(settle)
}

const links = () =>
  [...root.querySelectorAll<HTMLAnchorElement>(`a[href]`)].map((link) => link.getAttribute(`href`))
const waiting = (email: string | null) => () => Response.json({ email })
const pendingSignUp = () => Response.json({ pending: { email: `ada@example.com` } })

describe(`signing in on the way to an app's approval`, () => {
  it(`loads the approval, unchanged, after a password`, async () => {
    const history = await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL), {
      "POST /api/auth/password/check": () => Response.json(ACCOUNT),
    })
    await type(`input[name=login]`, `ada@example.com`)
    await type(`input[name=password]`, `Passw0rd!`)
    await submit(`input[name=login]`)

    expect(loads).toEqual([APPROVAL])
    expect(history).toHaveLength(1)
  })

  it(`carries the approval through a second factor and loads it after the code`, async () => {
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL), {
      "POST /api/auth/password/check": () =>
        Response.json({ secondFactor: `Pending` }, { status: 202 }),
    })
    await type(`input[name=login]`, `ada@example.com`)
    await type(`input[name=password]`, `Passw0rd!`)
    await submit(`input[name=login]`)
    const [codePage] = loads
    expect(new URL(codePage, `http://app.localhost`).pathname).toBe(`/totp`)

    await act(() => render(null, root))
    root.remove()
    loads = []
    sessionState.value = { ...sessionState.value, isMfaRequired: true }
    await open(<AuthView screen="one-time-code" />, codePage, {
      "POST /api/auth/totp/check": () => Response.json(ACCOUNT),
    })
    await type(`input[name=otp]`, `123456`)
    if (loads.length === 0) await submit(`input[name=otp]`)

    expect(loads).toEqual([APPROVAL])
  })

  it(`loads the approval after a passkey, and the code page first when a second factor is owed`, async () => {
    const credentials = Object.getOwnPropertyDescriptor(navigator, `credentials`)
    const picked = { id: `cred-1`, toJSON: () => ({ id: `cred-1` }) }
    Object.assign(globalThis, {
      PublicKeyCredential: Object.assign(() => {}, {
        parseCreationOptionsFromJSON: (options: unknown) => options,
        parseRequestOptionsFromJSON: (options: unknown) => options,
      }),
    })
    Object.defineProperty(navigator, `credentials`, {
      configurable: true,
      value: { get: () => Promise.resolve(picked), create: () => Promise.resolve(picked) },
    })
    try {
      const answers = [
        [() => Response.json(ACCOUNT), APPROVAL],
        [
          () => Response.json({ secondFactor: `Pending` }, { status: 202 }),
          withNext(`/totp`, APPROVAL),
        ],
      ] as const
      for (const [answer, lands] of answers) {
        loads = []
        await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL), {
          "POST /api/auth/passkeys/sign-in/options": () => Response.json({ challenge: `c` }),
          "POST /api/auth/passkeys/sign-in": answer,
        })
        const button = [...root.querySelectorAll(`button`)]
          .find((one) => one.textContent === `Sign in with a passkey`)!
        await act(async () => {
          button.click()
          await settle()
        })
        await act(settle)
        expect(loads).toEqual([lands])
        await act(() => render(null, root))
        root.remove()
        sessionState.value = { ...signedOut, isReady: true, user: null, isMfaRequired: false }
      }
    } finally {
      delete (globalThis as { PublicKeyCredential?: unknown }).PublicKeyCredential
      if (credentials) Object.defineProperty(navigator, `credentials`, credentials)
      else delete (navigator as { credentials?: unknown }).credentials
    }
  })

  it(`starts each provider with the approval as the page to return to`, async () => {
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL), {
      "GET /api/auth/providers": () => Response.json({ providers: [`google`, `github`] }),
    })
    for (const provider of [`google`, `github`]) {
      const href = find(`[data-e2e=provider-${provider}]`).getAttribute(`href`)!
      expect(new URL(href, `http://app.localhost`).searchParams.get(`next`)).toBe(APPROVAL)
    }
  })

  it(`loads the page's own approval after a mailed code, and leaves no copy with the code`, async () => {
    let mailed = false
    await open(<SignInCodeView />, withNext(`/sign-in/code`, APPROVAL), {
      "GET /api/auth/code": () => Response.json({ email: mailed ? `ada@example.com` : null }),
      "POST /api/auth/code": () => {
        mailed = true
        return Response.json({ ok: true })
      },
      "POST /api/auth/code/verify": () =>
        Response.json({
          email: `ada@example.com`,
          next: null,
          created: false,
          secondFactorPending: false,
        }),
    })
    await type(`[data-e2e=sign-in-code-email]`, `ada@example.com`)
    await submit(`[data-e2e=sign-in-code-email]`)
    expect(Object.keys(posted[`/api/auth/code`] as object)).not.toContain(`next`)
    await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)

    expect(loads).toEqual([APPROVAL])
  })

  it(`loads the approval after a sign-up by code, for a new account and for a guest`, async () => {
    for (const user of [null, GUEST]) {
      loads = []
      sessionState.value = { ...sessionState.value, user }
      const history = await open(<SignUpCodeView />, withNext(`/sign-up/code`, APPROVAL), {
        "GET /api/auth/password/sign-up": pendingSignUp,
        "POST /api/auth/password/sign-up/verify": () => Response.json(ACCOUNT),
      })
      await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)

      expect(loads).toEqual([APPROVAL])
      expect(history).toHaveLength(1)
      await act(() => render(null, root))
      root.remove()
    }
  })

  it(`loads the approval after a provider's first sign-in made the account`, async () => {
    await open(<ConfirmSignUpView />, withNext(`/sign-up/confirm`, APPROVAL), {
      "GET /api/auth/sign-up/pending": () =>
        Response.json({
          pending: {
            provider: `google`,
            email: `ada@example.com`,
            name: `Ada`,
            avatarUrl: null,
            expiresAt: `2099-01-01T00:00:00.000Z`,
            unconfirmedAccount: false,
          },
        }),
      "POST /api/auth/sign-up/confirm": () => Response.json(ACCOUNT),
    })
    await submit(`[data-e2e=confirm-sign-up-create]`)

    expect(loads).toEqual([APPROVAL])
  })

  it(`keeps the approval on the way back from a provider sign-up that ran out`, async () => {
    await open(<ConfirmSignUpView />, withNext(`/sign-up/confirm`, APPROVAL), {
      "GET /api/auth/sign-up/pending": () => Response.json({ pending: null }),
    })
    expect(links()).toEqual([withNext(`/sign-in`, APPROVAL)])
  })

  it(`keeps the approval on every way back from a password reset`, async () => {
    await open(<ForgotPasswordView />, withNext(`/forgot-password`, APPROVAL), {
      "GET /api/auth/password/reset": waiting(null),
    })
    expect(links()).toEqual([withNext(`/sign-in`, APPROVAL)])
    await act(() => render(null, root))
    root.remove()
    await open(
      <ResetPasswordScreen
        email="ada@example.com"
        newPassword=""
        onNewPasswordChange={() => {}}
        done
        error={null}
        pending={false}
        onStartOver={() => {}}
        next={APPROVAL}
      />,
      `/forgot-password`,
    )
    expect(links()).toEqual([withNext(`/sign-in`, APPROVAL)])
  })

  it(`refuses an address on another site and an API path on every page that reads one`, async () => {
    for (const next of [`https://evil.example/authorize`, `//evil.example/authorize`, `/api/x`]) {
      loads = []
      signedInAs(ACCOUNT)
      await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, next))
      expect(loads).toEqual([])
      expect(links()).toEqual([`/profile`])
      await act(() => render(null, root))
      root.remove()
    }
  })
})

describe(`Turnstile on mail forms`, () => {
  beforeEach(() => {
    Object.assign(globalThis, { window })
    startBotCheck(`test-key`)
  })
  afterEach(() => {
    startBotCheck(undefined)
    Reflect.deleteProperty(globalThis, `window`)
    Reflect.deleteProperty(globalThis, `turnstile`)
  })

  it(`loads no script on password sign-in and hands the email to the code form`, async () => {
    using append = stub(document.head, `append`)
    const signIn = () => <AuthView screen="sign-in" />
    const history = await open(
      <>
        <Route path="/sign-in" component={signIn} />
        <Route path="/sign-in/code" component={SignInCodeView} />
      </>,
      withNext(`/sign-in`, APPROVAL),
    )
    await type(`input[name=login]`, `ada@example.com`)
    expect(append.calls).toHaveLength(0)
    await press(`[data-e2e=link-sign-in]`)
    expect(posted).toEqual({})
    expect(history.at(-1)).toBe(withNext(`/sign-in/code`, APPROVAL))
    const email = find(`[data-e2e=sign-in-code-email]`) as HTMLInputElement
    expect(email.value).toBe(`ada@example.com`)
    const script = append.calls[0].args[0] as HTMLScriptElement
    expect(script.src).toContain(`challenges.cloudflare.com`)
  })

  it(`renders Send a new code with the password-reset action after expiry`, async () => {
    const actions: string[] = []
    const render = (_: HTMLElement, { action }: { action: string }) => void actions.push(action)
    Object.assign(globalThis, { turnstile: { render } })
    await open(<ForgotPasswordView />, `/forgot-password`, {
      "GET /api/auth/password/reset": waiting(`ada@example.com`),
      "POST /api/auth/password/reset/verify": () => Response.json({}, { status: 410 }),
    })
    actions.length = 0
    await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)
    expect(actions).toEqual([`password-reset`])
  })
})

describe(`requesting another code after expiry`, () => {
  const flows = [
    [`/sign-in/code`, SignInCodeView, `code`, `code`, appEn["SignInCodeScreen.sendFailed"]],
    [
      `/forgot-password`,
      ForgotPasswordView,
      `password/reset`,
      `password/forgot`,
      appEn["PasswordResetScreen.forgotFailed"],
    ],
  ] as const
  for (const [path, View, waitingAt, sendTo, message] of flows) {
    it(`${path} focuses each resend failure and clears it as the retry starts`, async () => {
      let request = Promise.withResolvers<Response>()
      await open(<View />, path, {
        [`GET /api/auth/${waitingAt}`]: waiting(`ada@example.com`),
        [`POST /api/auth/${waitingAt}/verify`]: () => Response.json({}, { status: 410 }),
        [`POST /api/auth/${sendTo}`]: () => request.promise,
      })
      const field = `[data-e2e=mailed-code-step-code]`
      const resend = `[data-e2e=code-dead-new]`
      await type(field, `Ab3_-x9Z`)
      expect(document.activeElement).toBe(find(resend))
      expect(root.querySelectorAll(`[role=alert]`).length).toBe(0)
      await press(resend)
      for (let attempt = 0; attempt < 2; attempt++) {
        request.resolve(Response.json({}, { status: 503 }))
        await act(settle)
        const alert = find(`[role=alert]`)
        expect(alert.textContent).toContain(message)
        expect(document.activeElement).toBe(alert)

        request = Promise.withResolvers<Response>()
        await press(resend)
        expect(root.querySelectorAll(`[role=alert]`).length).toBe(0)
        expect(find(resend).getAttribute(`aria-busy`)).toBe(`true`)
      }
      request.resolve(Response.json({ ok: true }))
      await act(settle)
      expect(document.activeElement).toBe(find(field))
      expect(root.textContent).not.toContain(message)
    })
  }
})

describe(`signing up by code from an invitation link`, () => {
  const invite = `/invite/abc`
  /** Where the new account lands, by whether the sign-up accepted the invitation. */
  const landings = [[true, `/`], [false, invite]] as const

  it(`loads the home after a sign-in code's sign-up joined the group, else the invitation`, async () => {
    for (const [invitationAccepted, lands] of landings) {
      loads = []
      await open(<SignInCodeView />, withNext(`/sign-in/code`, invite), {
        "GET /api/auth/code": waiting(`ada@example.com`),
        "POST /api/auth/code/verify": () =>
          Response.json({
            email: `ada@example.com`,
            next: invite,
            created: true,
            secondFactorPending: false,
            invitationAccepted,
          }),
      })
      await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)

      expect(loads).toEqual([lands])
      await act(() => render(null, root))
      root.remove()
      forgetSentCode()
    }
  })

  it(`loads the home after a password sign-up joined the group, else the invitation`, async () => {
    for (const [invitationAccepted, lands] of landings) {
      loads = []
      sessionState.value = { ...sessionState.value, user: null }
      await open(<SignUpCodeView />, withNext(`/sign-up/code`, invite), {
        "GET /api/auth/password/sign-up": pendingSignUp,
        "POST /api/auth/password/sign-up/verify": () =>
          Response.json(invitationAccepted ? { ...ACCOUNT, invitationAccepted } : ACCOUNT),
      })
      await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)

      expect(loads).toEqual([lands])
      await act(() => render(null, root))
      root.remove()
      forgetSentCode(`sign-up`)
    }
  })
})

describe(`opening a sign-in page for an approval while signed in`, () => {
  const views: [string, () => VNode][] = [
    [`/sign-in`, () => <AuthView screen="sign-in" />],
    [`/sign-up`, () => <AuthView screen="sign-up" />],
    [`/sign-in/code`, () => <SignInCodeView />],
    [`/sign-up/code`, () => <SignUpCodeView />],
  ]
  for (const [path, view] of views) {
    it(`goes on to the approval from ${path}, with a link should the load be slow`, async () => {
      signedInAs(ACCOUNT)
      const history = await open(view(), withNext(path, APPROVAL), {
        "GET /api/auth/password/sign-up": pendingSignUp,
      })
      expect(loads).toEqual([APPROVAL])
      expect(history).toHaveLength(1)
      expect(links()).toEqual([APPROVAL])
      // A click the page takes over would go to the app's router, which has no such page.
      const click = new window.MouseEvent(`click`, { bubbles: true, cancelable: true })
      find(`a[href]`).dispatchEvent(click as unknown as Event)
      expect(click.defaultPrevented).toBe(false)
      expect(history).toHaveLength(1)
    })
  }

  it(`shows the form, once, when the approval sent the person back, instead of going round`, async () => {
    signedInAs(ACCOUNT)
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    expect(loads).toEqual([APPROVAL])
    await act(() => render(null, root))
    root.remove()

    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL), {
      "POST /api/auth/password/check": () => Response.json(ACCOUNT),
    })
    expect(loads).toEqual([APPROVAL])
    expect(root.textContent).toContain(appEn["AuthScreen.connectAgain"])
    await type(`input[name=login]`, `ada@example.com`)
    await type(`input[name=password]`, `Passw0rd!`)
    await submit(`input[name=login]`)
    expect(loads).toEqual([APPROVAL, APPROVAL])
  })

  it(`leaves the way on to the form when the app mounts the page again after signing in`, async () => {
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    await act(() => render(null, root))
    root.remove()
    signedInAs(ACCOUNT)
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    expect(loads).toEqual([])
    expect(links()).toEqual([APPROVAL])
  })

  it(`goes on to another app's approval in the same tab`, async () => {
    signedInAs(ACCOUNT)
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    await act(() => render(null, root))
    root.remove()
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, `/authorize?state=2`))
    expect(loads).toEqual([APPROVAL, `/authorize?state=2`])
  })

  it(`shows the form when the tab's storage is blocked, since a loop could not be noticed`, async () => {
    tabKept = null
    signedInAs(ACCOUNT)
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    expect(loads).toEqual([])
    find(`input[name=password]`)
  })

  it(`still says "You're signed in" for any other page, and never goes on by itself`, async () => {
    signedInAs(ACCOUNT)
    for (const next of [null, `/notes/abc`, `/invite/abc`, `/authorizeX?a=1`, `/authorize/x`]) {
      await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, next))
      expect(links()).toEqual([`/profile`])
      await act(() => render(null, root))
      root.remove()
    }
    expect(loads).toEqual([])
  })

  it(`never takes a later sign-in without the address to the approval`, async () => {
    signedInAs(ACCOUNT)
    await open(<AuthView screen="sign-in" />, withNext(`/sign-in`, APPROVAL))
    await act(() => render(null, root))
    root.remove()
    loads = []
    sessionState.value = { ...sessionState.value, user: null }
    await open(<AuthView screen="sign-in" />, `/sign-in`, {
      "POST /api/auth/password/check": () => Response.json(ACCOUNT),
    })
    await type(`input[name=login]`, `ada@example.com`)
    await type(`input[name=password]`, `Passw0rd!`)
    await submit(`input[name=login]`)
    expect(loads).toEqual([`/`])
  })
})

describe(`returning to the address form from a sign-up code`, () => {
  for (
    const [name, guest, next, back] of [
      [
        `a guest keeping an account for approval`,
        true,
        withKept(APPROVAL),
        withNext(`/keep`, APPROVAL),
      ],
      [`a guest with no return page`, true, withKept(null), `/keep`],
      [`a guest with a direct return page`, true, `/notes/abc`, withNext(`/keep`, `/notes/abc`)],
      [
        `a guest with an unsafe nested page`,
        true,
        withKept(`//evil.example`),
        withNext(`/keep`, `/notes`),
      ],
      [`a new account`, false, APPROVAL, withNext(`/sign-up`, APPROVAL)],
    ] as const
  ) {
    it(`changes the address for ${name}`, async () => {
      if (guest) signedInAs(GUEST)
      const history = await open(<SignUpCodeView />, withNext(`/sign-up/code`, next), {
        "GET /api/auth/password/sign-up": pendingSignUp,
      })
      await press(`[data-e2e=mailed-code-step-change-email]`)
      const handed = takeHandedOffAddress()
      expect(history.at(-1)).toBe(back)
      expect(posted).toHaveProperty(`/api/auth/password/sign-up/cancel`)
      expect(handed).toBe(guest ? null : `ada@example.com`)
    })

    it(`starts again after expiry for ${name}`, async () => {
      if (guest) signedInAs(GUEST)
      await open(<SignUpCodeView />, withNext(`/sign-up/code`, next), {
        "GET /api/auth/password/sign-up": () => Response.json({ pending: null }),
      })
      expect(find(`[data-e2e=sign-up-expired] a`).getAttribute(`href`)).toBe(back)
    })
  }
})

describe(`a guest on the way to an app's approval`, () => {
  it(`keeps the approval when the address belongs to another account`, async () => {
    signedInAs(GUEST)
    const history = await open(<SignUpCodeView />, withNext(`/sign-up/code`, APPROVAL), {
      "GET /api/auth/password/sign-up": pendingSignUp,
      "POST /api/auth/password/sign-up/verify": () => Response.json({ guestTaken: true }),
    })
    await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)
    expect(history.at(-1)).toBe(withNext(`/keep/taken`, APPROVAL))
  })

  it(`keeps the approval when the address typed on /keep belongs to another account`, async () => {
    signedInAs(GUEST)
    const history = await open(<SignUpCodeView />, withNext(`/sign-up/code`, withKept(APPROVAL)), {
      "GET /api/auth/password/sign-up": pendingSignUp,
      "POST /api/auth/password/sign-up/verify": () => Response.json({ guestTaken: true }),
    })
    await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)
    expect(history.at(-1)).toBe(withNext(`/keep/taken`, APPROVAL))
  })

  it(`goes on to the choice without an address when /keep carried no approval`, async () => {
    const others = [
      null,
      `/notes`,
      `/authorize/x?a=1`,
      `//evil.example/authorize`,
      `/api/authorize`,
    ]
    for (const other of others) {
      signedInAs(GUEST)
      const history = await open(<SignUpCodeView />, withNext(`/sign-up/code`, withKept(other)), {
        "GET /api/auth/password/sign-up": pendingSignUp,
        "POST /api/auth/password/sign-up/verify": () => Response.json({ guestTaken: true }),
      })
      await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)
      expect({ other, at: history.at(-1) }).toEqual({ other, at: `/keep/taken` })
      await act(() => render(null, root))
      root.remove()
    }
  })

  it(`keeps the approval /keep carried on the mailed code page too, and leaves no copy with the code`, async () => {
    signedInAs(GUEST)
    const history = await open(<SignInCodeView />, withNext(`/sign-in/code`, withKept(APPROVAL)), {
      "GET /api/auth/code": () => Response.json({ email: null }),
      "POST /api/auth/code": () => Response.json({ ok: true }),
      "POST /api/auth/code/verify": () => Response.json({ guestTaken: true }),
    })
    await type(`[data-e2e=sign-in-code-email]`, `ada@example.com`)
    await submit(`[data-e2e=sign-in-code-email]`)
    expect(Object.keys(posted[`/api/auth/code`] as object)).not.toContain(`next`)
    await type(`[data-e2e=mailed-code-step-code]`, `Ab3_-x9Z`)
    expect(history.at(-1)).toBe(withNext(`/keep/taken`, APPROVAL))
  })

  it(`loads the approval after switching to that account`, async () => {
    guestWithNothingUnsent()
    await open(<GuestTakenView />, withNext(`/keep/taken`, APPROVAL), {
      ...TAKEN,
      "POST /api/auth/guest/switch": () =>
        Response.json({ secondFactorPending: false, movedGroups: 0 }),
      "GET /api/auth/me": () => Response.json(ACCOUNT),
    })
    await press(`input[value=move]`)
    await submit(`input[value=move]`)
    expect(loads).toEqual([APPROVAL])
  })

  it(`loads the approval after a provider said the account is taken, whose way back has no query`, async () => {
    guestWithNothingUnsent()
    rememberKeep({ method: `google`, next: APPROVAL })
    await open(<GuestTakenView />, `/keep/taken`, {
      ...TAKEN,
      "POST /api/auth/guest/switch": () =>
        Response.json({ secondFactorPending: true, movedGroups: 0 }),
    })
    await press(`input[value=move]`)
    await submit(`input[value=move]`)
    expect(loads).toEqual([withNext(`/totp`, APPROVAL)])
  })

  it(`leaves out an approval kept for another provider's attempt`, async () => {
    guestWithNothingUnsent()
    rememberKeep({ method: `github`, next: APPROVAL })
    await open(<GuestTakenView />, `/keep/taken`, {
      ...TAKEN,
      "POST /api/auth/guest/switch": () =>
        Response.json({ secondFactorPending: true, movedGroups: 0 }),
    })
    await press(`input[value=move]`)
    await submit(`input[value=move]`)
    expect(loads).toEqual([`/profile?moved=0`])
  })

  it(`loads the approval from "Done" once the account is kept`, async () => {
    signedInAs(ACCOUNT)
    const history = await open(
      <KeepView />,
      `/keep?${new URLSearchParams({ kept: `email`, next: APPROVAL })}`,
    )
    await press(`[data-e2e=keep-done-button]`)
    expect(loads).toEqual([APPROVAL])
    expect(history.at(-1)).toBe(`/keep`)
  })

  it(`checks the address kept for a provider's round trip again when it is read back`, async () => {
    signedInAs(ACCOUNT)
    rememberKeep({ method: `google`, next: `//evil.example/authorize` })
    const history = await open(<KeepView />, `/keep?oauth=kept`)
    await press(`[data-e2e=keep-done-button]`)
    expect(loads).toEqual([])
    expect(history.at(-1)).toBe(`/notes`)
  })
})
