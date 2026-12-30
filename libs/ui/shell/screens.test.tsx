import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { VNode } from "preact"
import { renderToString } from "preact-render-to-string"
import { authFailureKey, AuthScreen, type AuthScreenProps } from "../auth/auth-screen.tsx"
import appEn from "@i18n/app/en.ts"
import { FORM_ACTIONS, SCREEN_PATHS } from "./progressive.tsx"
import { ForgotPasswordScreen, ResetPasswordScreen } from "../auth/password-reset-screen.tsx"
import { subscribeSchema, subscriptionConfirmSchema, unsubscribeSchema } from "@domain/subscribers"
import { BOT_CHECK_FIELD } from "@domain/identity"
import {
  SubscribeForm,
  SubscriptionConfirmScreen,
  UnsubscribeScreen,
} from "../newsletter/subscribe-screen.tsx"
import { SignInCodeScreen } from "../auth/sign-in-code-screen.tsx"

/** One `<form>` in rendered HTML: its attributes and the names of the fields it submits. */
interface RenderedForm {
  action: string | undefined
  method: string | undefined
  fields: string[]
}

/** The rendered page, reduced to what works without JavaScript: forms, links, loose buttons. */
interface NoScriptSurface {
  forms: RenderedForm[]
  links: string[]
  /** `data-e2e` of every button outside a form, or of a non-submit button inside one. */
  scriptOnlyButtons: string[]
}

function attribute(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
}

/** Renders `node` on the server and lists what a browser without JavaScript can act on. */
function noScriptSurface(node: VNode): NoScriptSurface {
  const html = renderToString(node)
  const forms: RenderedForm[] = []
  const outside = html.replace(/<form\b([^>]*)>([\s\S]*?)<\/form>/g, (_all, attrs, body) => {
    forms.push({
      action: attribute(` ${attrs}`, "action"),
      method: attribute(` ${attrs}`, "method"),
      fields: [...body.matchAll(/<(?:input|select|textarea)\b[^>]*>/g)]
        .map(([tag]) => attribute(tag, "name"))
        .filter((name): name is string => name !== undefined)
        .sort(),
    })
    // Keep the non-submit buttons inside forms visible to the button scan below.
    return [...body.matchAll(/<button\b[^>]*>/g)]
      .map(([tag]) => tag)
      .filter((tag) => attribute(tag, "type") !== "submit")
      .join("")
  })
  const links = [...html.matchAll(/<a\b[^>]*>/g)].map(([tag]) => attribute(tag, "href") ?? "")
  // A disabled button is not an action: it does nothing with or without JavaScript.
  const scriptOnlyButtons = [...outside.matchAll(/<button\b[^>]*>/g)]
    .filter(([tag]) => !/\sdisabled(\s|=|>)/.test(tag))
    .map(([tag]) => attribute(tag, "data-e2e") ?? "(unnamed)")
  return { forms, links, scriptOnlyButtons }
}

/** The keys an API schema accepts, sorted: what a form's field names must be. */
function schemaKeys(schema: { props: readonly { key: string | symbol }[] }): string[] {
  return schema.props.map((prop) => String(prop.key)).sort()
}

function formAt(surface: NoScriptSurface, action: string): RenderedForm {
  const form = surface.forms.find((candidate) => candidate.action === action)
  if (!form) throw new Error(`no form posts to ${action}; forms: ${JSON.stringify(surface.forms)}`)
  return form
}

const authDefaults: AuthScreenProps = {
  screen: "sign-in",
  isSignedIn: false,
  isMfaRequired: false,
  busy: false,
  error: null,
}

describe("AuthScreen links", () => {
  it("links sign-in to a password reset and to sign-up", () => {
    const surface = noScriptSurface(<AuthScreen {...authDefaults} />)
    expect(surface.links).toEqual([SCREEN_PATHS.forgotPassword, SCREEN_PATHS.signUp])
  })

  it("switches between sign in and sign up with a plain link", () => {
    // Sign-in also links to a password reset.
    expect(noScriptSurface(<AuthScreen {...authDefaults} />).links).toEqual([
      SCREEN_PATHS.forgotPassword,
      "/sign-up",
    ])
    expect(noScriptSurface(<AuthScreen {...authDefaults} screen="sign-up" />).links)
      .toEqual(["/sign-in"])
  })

  it("offers recovery without leaving the one-time code step", () => {
    const screen = <AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired />
    expect(renderToString(screen)).toContain(appEn["AuthScreen.lostDevice"])
    expect(renderToString(screen)).toContain('data-e2e="use-recovery"')
    expect(noScriptSurface(screen).links).toEqual([])
  })

  it("keeps next on every link between the auth screens", () => {
    const next = "/notes/abc"
    const withNextQuery = (path: string) => `${path}?next=%2Fnotes%2Fabc`
    const signIn = noScriptSurface(<AuthScreen {...authDefaults} next={next} />)
    const signUp = noScriptSurface(<AuthScreen {...authDefaults} screen="sign-up" next={next} />)
    const code = noScriptSurface(
      <AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired next={next} />,
    )
    expect(signIn.links)
      .toEqual([withNextQuery(SCREEN_PATHS.forgotPassword), withNextQuery(SCREEN_PATHS.signUp)])
    expect(signUp.links).toEqual([withNextQuery(SCREEN_PATHS.signIn)])
    expect(code.links).toEqual([])
  })

  it("links a signed-in user on to the profile instead of asking again", () => {
    const signedIn = noScriptSurface(<AuthScreen {...authDefaults} isSignedIn />)
    const noCodeOwed = noScriptSurface(<AuthScreen {...authDefaults} screen="one-time-code" />)
    for (const surface of [signedIn, noCodeOwed]) {
      expect(surface.forms).toEqual([])
      expect(surface.links).toEqual([SCREEN_PATHS.profile])
    }
  })
})

describe("AuthScreen copy", () => {
  /** The rendered text of `node`, tags dropped and the server's entities read back. */
  const text = (node: VNode) =>
    renderToString(node).replace(/<[^>]*>/g, " ").replaceAll("&#39;", "'").replaceAll("&amp;", "&")

  it("titles and describes each screen with its own words", () => {
    const shown = {
      "sign-in": text(<AuthScreen {...authDefaults} />),
      "sign-up": text(<AuthScreen {...authDefaults} screen="sign-up" />),
      "one-time-code": text(<AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired />),
    }
    const own = {
      "sign-in": [appEn["AuthScreen.signInTitle"], appEn["AuthScreen.signInDescription"]],
      "sign-up": [appEn["AuthScreen.signUpTitle"], appEn["AuthScreen.signUpDescription"]],
      "one-time-code": [appEn["AuthScreen.codeTitle"], appEn["AuthScreen.codeDescription"]],
    }
    for (const [screen, html] of Object.entries(shown)) {
      for (const [other, words] of Object.entries(own)) {
        for (const message of words) {
          expect({ screen, message, shown: html.includes(message) })
            .toEqual({ screen, message, shown: screen === other })
        }
      }
    }
  })

  it("tells a person who followed an invitation what each screen does for it", () => {
    const next = "/invite/abc"
    const signIn = text(<AuthScreen {...authDefaults} next={next} />)
    const signUp = text(<AuthScreen {...authDefaults} screen="sign-up" next={next} />)
    expect(signIn).toContain(appEn["AuthScreen.invitedTitle"])
    expect(signIn).toContain(appEn["AuthScreen.invitedSignIn"])
    expect(signIn).not.toContain(appEn["AuthScreen.invitedSignUp"])
    expect(signUp).toContain(appEn["AuthScreen.invitedTitle"])
    expect(signUp).toContain(appEn["AuthScreen.invitedSignUp"])
    expect(signUp).not.toContain(appEn["AuthScreen.invitedSignIn"])
  })

  it("says that signing in goes on connecting the app, on sign-in and only for an approval", () => {
    const words = appEn["AuthScreen.connectSignIn"]
    const signIn = text(<AuthScreen {...authDefaults} next="/authorize?state=1" />)
    expect(signIn).toContain(appEn["AuthScreen.signInTitle"])
    expect(signIn).toContain(words)
    expect(signIn).not.toContain(appEn["AuthScreen.signInDescription"])
    for (const next of [null, "/notes/abc", "/invite/abc", "/authorizeX?a=1"]) {
      expect(text(<AuthScreen {...authDefaults} next={next} />)).not.toContain(words)
    }
    const signUp = text(
      <AuthScreen {...authDefaults} guest screen="sign-up" next="/authorize?state=1" />,
    )
    expect(signUp).not.toContain(words)
    expect(signUp).toContain(appEn["AuthScreen.connectSignUp"])
    // The approval asks for a password, which a guest has not got.
    expect(signUp).not.toContain(appEn["GuestScreens.tryNow"])
  })

  it("asks a person the approval sent back to sign in again, without a guest entry", () => {
    const props = { ...authDefaults, guest: true, next: "/authorize?state=1" }
    const first = text(<AuthScreen {...props} />)
    const again = text(<AuthScreen {...props} signInAgain />)
    expect(first).not.toContain(appEn["GuestScreens.tryWithout"])
    expect(first).not.toContain(appEn["AuthScreen.connectAgain"])
    expect(again).toContain(appEn["AuthScreen.connectAgain"])
    expect(again).not.toContain(appEn["AuthScreen.connectSignIn"])
    expect(again).not.toContain(appEn["GuestScreens.tryWithout"])
  })

  it("names each screen's own failure for an attempt that failed without a message", () => {
    expect({
      "sign-in": authFailureKey("sign-in"),
      "sign-up": authFailureKey("sign-up"),
      "one-time-code": authFailureKey("one-time-code"),
    }).toEqual({
      "sign-in": `AuthScreen.signInFailed`,
      "sign-up": `AuthScreen.signUpFailed`,
      "one-time-code": `AuthScreen.codeFailed`,
    })
  })
})

describe("ForgotPasswordScreen links", () => {
  const props = { email: "", onEmailChange: () => {}, error: null, pending: false }

  it("links back to sign in", () => {
    const surface = noScriptSurface(<ForgotPasswordScreen {...props} />)
    expect(surface.links).toEqual([SCREEN_PATHS.signIn])
  })
})

describe("ResetPasswordScreen links", () => {
  const props = {
    email: "ada@example.com",
    newPassword: "",
    onNewPasswordChange: () => {},
    done: false,
    error: null,
    pending: false,
    onStartOver: () => {},
  }

  it("points to sign-in once the password is changed", () => {
    const surface = noScriptSurface(<ResetPasswordScreen {...props} done />)
    expect(surface.forms).toEqual([])
    expect(surface.links).toEqual([SCREEN_PATHS.signIn])
  })
})

describe("SubscribeForm without JavaScript", () => {
  const props = { email: "", onEmailChange: () => {}, list: "news", error: null, pending: false }

  it("posts the address, the list and the page's ticket to the subscribe route", () => {
    const node = <SubscribeForm {...props} ticket="signed-ticket" sent={false} />
    const surface = noScriptSurface(node)
    // The bot-check token is the one field the page does not render: Cloudflare's script adds it.
    const fields = schemaKeys(subscribeSchema).filter((key) => key !== BOT_CHECK_FIELD)
    expect(surface.forms).toEqual([{ action: FORM_ACTIONS.subscribe, method: "post", fields }])
    expect(surface.scriptOnlyButtons).toEqual([])
    expect(renderToString(node)).toContain(`name="list" value="news"`)
    expect(renderToString(node)).toContain(`name="ticket" value="signed-ticket"`)
  })

  it("renders no ticket field when the page could not get one", () => {
    expect(renderToString(<SubscribeForm {...props} sent={false} />)).not.toContain(`"ticket"`)
  })

  it("says the link is on its way and asks nothing more once it is sent", () => {
    const surface = noScriptSurface(<SubscribeForm {...props} sent />)
    expect(surface.forms).toEqual([])
  })
})

describe("SubscriptionConfirmScreen without JavaScript", () => {
  const props = {
    state: "confirm" as const,
    list: "news",
    token: "token-from-the-link",
    error: null,
    pending: false,
  }

  it("posts the link's list and token to the confirm route", () => {
    const node = <SubscriptionConfirmScreen {...props} />
    const surface = noScriptSurface(node)
    expect(surface.forms).toEqual([
      {
        action: FORM_ACTIONS.subscribeConfirm,
        method: "post",
        fields: schemaKeys(subscriptionConfirmSchema),
      },
    ])
    expect(surface.scriptOnlyButtons).toEqual([])
    const html = renderToString(node)
    expect(html).toContain(`name="list" value="news"`)
    expect(html).toContain(`name="token" value="token-from-the-link"`)
  })

  it("keeps the form after a failed confirm, so the click can be tried again", () => {
    const surface = noScriptSurface(<SubscriptionConfirmScreen {...props} state="error" />)
    expect(formAt(surface, FORM_ACTIONS.subscribeConfirm).fields)
      .toEqual(schemaKeys(subscriptionConfirmSchema))
  })

  it("offers a new link instead of a form when the link expired, broke or lacks its token", () => {
    for (
      const broken of [{ state: "expired" as const }, { state: "invalid" as const }, { token: "" }]
    ) {
      const surface = noScriptSurface(<SubscriptionConfirmScreen {...props} {...broken} />)
      expect(surface.forms).toEqual([])
      expect(surface.links).toEqual([SCREEN_PATHS.subscribe])
    }
  })

  it("asks nothing more once the subscription is confirmed, and links nowhere unless told", () => {
    const surface = noScriptSurface(<SubscriptionConfirmScreen {...props} state="done" />)
    expect(surface.forms).toEqual([])
    expect(surface.links).toEqual([])
  })

  it("links onward once the subscription is confirmed when given a link", () => {
    const node = (
      <SubscriptionConfirmScreen
        {...props}
        state="done"
        onward={{ href: "/catalog", label: "Back to the catalog" }}
      />
    )
    expect(noScriptSurface(node).links).toEqual(["/catalog"])
    expect(renderToString(node)).toContain("Back to the catalog")
  })
})

describe("UnsubscribeScreen without JavaScript", () => {
  const props = {
    state: "confirm" as const,
    list: "news",
    token: "token-from-the-link",
    error: null,
    pending: false,
  }

  it("posts the link's list and token to the unsubscribe route", () => {
    const node = <UnsubscribeScreen {...props} />
    const surface = noScriptSurface(node)
    expect(surface.forms).toEqual([
      { action: FORM_ACTIONS.unsubscribe, method: "post", fields: schemaKeys(unsubscribeSchema) },
    ])
    expect(surface.scriptOnlyButtons).toEqual([])
    expect(renderToString(node)).toContain(`name="token" value="token-from-the-link"`)
  })

  it("links to subscribing again once the address is removed", () => {
    const surface = noScriptSurface(<UnsubscribeScreen {...props} state="done" />)
    expect(surface.forms).toEqual([])
    expect(surface.links).toEqual([SCREEN_PATHS.subscribe])
  })

  it("shows no form for a link it does not recognise", () => {
    for (const broken of [{ state: "not-recognised" as const }, { token: "" }]) {
      expect(noScriptSurface(<UnsubscribeScreen {...props} {...broken} />).forms).toEqual([])
    }
  })
})

describe("the newsletter's result pages", () => {
  const link = { list: "news", token: "token-from-the-link", error: null, pending: false }

  it("open with focus on their result sentence, so a screen reader reads it first", () => {
    const results = [
      <SubscribeForm
        key="sent"
        email=""
        onEmailChange={() => {}}
        list="news"
        sent
        error={null}
        pending={false}
      />,
      <SubscriptionConfirmScreen key="confirmed" {...link} state="done" />,
      <SubscriptionConfirmScreen key="expired" {...link} state="expired" />,
      <UnsubscribeScreen key="unsubscribed" {...link} state="done" />,
      <UnsubscribeScreen key="not-recognised" {...link} state="not-recognised" />,
    ]
    for (const result of results) {
      const status = renderToString(result).match(/<p\b[^>]*role="status"[^>]*>/)?.[0]
      expect(status).toMatch(/\sautofocus(\s|=|>)/)
    }
  })
})

describe("signed-out cards' layout", () => {
  const forms = {
    "sign-in": <AuthScreen {...authDefaults} />,
    "sign-up": <AuthScreen {...authDefaults} screen="sign-up" />,
    "forgot-password": (
      <ForgotPasswordScreen
        email=""
        onEmailChange={() => {}}
        error={null}
        pending={false}
      />
    ),
    "subscription-confirm": (
      <SubscriptionConfirmScreen
        state="confirm"
        list="news"
        token="t"
        error={null}
        pending={false}
      />
    ),
    "unsubscribe": (
      <UnsubscribeScreen state="confirm" list="news" token="t" error={null} pending={false} />
    ),
    "subscribe": (
      <SubscribeForm
        key="sent"
        email=""
        onEmailChange={() => {}}
        list="news"
        sent={false}
        error={null}
        pending={false}
      />
    ),
  }

  it("draws every signed-out form in one card with the same padding and a full-width submit", () => {
    for (const [name, node] of Object.entries(forms)) {
      const html = renderToString(node)
      // The card's body: padded alike everywhere, and every submit button inside spans it.
      const body = html.match(/<div class="([^"]*)">/g)?.find((tag) => tag.includes("p-6 sm:p-8"))
      expect({ name, body }).toEqual({
        name,
        body: `<div class="flex flex-col gap-6 p-6 sm:p-8 [&amp;_button[type=submit]]:w-full">`,
      })
      expect({ name, submits: html.includes(`type="submit"`) }).toEqual({ name, submits: true })
    }
  })

  it("leaves the width to the frame, except the subscribe form the website sets in a wide band", () => {
    for (const [name, node] of Object.entries(forms)) {
      const widths = renderToString(node).match(/\bmax-w-[\w-]+|\bmx-auto\b/g) ?? []
      expect({ name, widths }).toEqual({ name, widths: name === "subscribe" ? ["max-w-md"] : [] })
    }
    const sent = renderToString(
      <SubscribeForm
        key="sent"
        email=""
        onEmailChange={() => {}}
        list="news"
        sent
        error={null}
        pending={false}
      />,
    )
    expect(sent.match(/\bmax-w-[\w-]+/g)).toEqual(["max-w-md"])
  })

  it("spans the card with the one way onward when there is nothing to fill in", () => {
    const pages = {
      "signed-in": <AuthScreen {...authDefaults} isSignedIn />,
      "password-changed": (
        <ResetPasswordScreen
          email="ada@example.com"
          newPassword=""
          onNewPasswordChange={() => {}}
          done
          error={null}
          pending={false}
          onStartOver={() => {}}
        />
      ),
      "unsubscribed": (
        <UnsubscribeScreen state="done" list="news" token="t" error={null} pending={false} />
      ),
    }
    for (const [name, node] of Object.entries(pages)) {
      const links = renderToString(node).match(/<a\b[^>]*>/g) ?? []
      expect({ name, links: links.length }).toEqual({ name, links: 1 })
      expect({ name, full: /\bw-full\b/.test(links[0] ?? "") }).toEqual({ name, full: true })
    }
  })
})

describe("the bot check's widget", () => {
  const botCheck = { siteKey: "1x00000000000000000000AA", label: "Bot check" }
  const WIDGET = `aria-label="Bot check"`
  /** Where `marker` first appears in `html`, failing loudly when it does not. */
  const at = (html: string, marker: string) => {
    const index = html.indexOf(marker)
    if (index < 0) throw new Error(`${marker} is not on the page`)
    return index
  }

  it("sits in the sign-up form, before its submit button", () => {
    const html = renderToString(
      <AuthScreen {...authDefaults} screen="sign-up" botCheck={botCheck} />,
    )
    const slot = at(html, `data-e2e="auth-form-before-submit"`)
    expect(at(html, WIDGET)).toBeGreaterThan(slot)
    expect(at(html, `type="submit"`)).toBeGreaterThan(at(html, WIDGET))
  })

  it(`stays off password sign-in when the email code button is offered`, () => {
    const html = renderToString(
      <AuthScreen {...authDefaults} botCheck={botCheck} onEmailLink={() => {}} />,
    )
    expect(html).not.toContain(`data-e2e="auth-form-before-submit"`)
    expect(html).toContain(`data-e2e="link-sign-in"`)
    expect(html).not.toContain(WIDGET)
  })

  it("stays off sign-in without a mailed code and off the one-time code step", () => {
    expect(renderToString(<AuthScreen {...authDefaults} botCheck={botCheck} />))
      .not.toContain(WIDGET)
    expect(
      renderToString(
        <AuthScreen {...authDefaults} screen="one-time-code" isMfaRequired botCheck={botCheck} />,
      ),
    ).not.toContain(WIDGET)
  })

  it("sits before the forgot-password form's submit button", () => {
    const html = renderToString(
      <ForgotPasswordScreen
        email=""
        onEmailChange={() => {}}
        error={null}
        pending={false}
        botCheck={botCheck}
      />,
    )
    expect(at(html, `type="submit"`)).toBeGreaterThan(at(html, WIDGET))
  })

  it("asks for the check again on a dead code, since a new request needs a new token", () => {
    const nothing = () => {}
    const html = renderToString(
      <SignInCodeScreen
        email="ada@example.com"
        onEmailChange={nothing}
        sentTo="ada@example.com"
        dead
        fieldError={null}
        error={null}
        pending={false}
        onSubmit={nothing}
        codeError={null}
        checking={false}
        onCode={nothing}
        resending={false}
        onResend={nothing}
        onDifferentAddress={nothing}
        botCheck={botCheck}
      />,
    )
    expect(at(html, `data-e2e="code-dead-new"`)).toBeGreaterThan(at(html, WIDGET))
  })
})
