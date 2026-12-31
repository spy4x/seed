import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { type AuthCredentials, AuthForm, type AuthMode } from "@spy4x/preact-system/auth-form"
import { IconChevronDown } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Notice } from "@spy4x/preact-ui/notice"
import { Turnstile, type TurnstileProps } from "@spy4x/preact-ui/turnstile"
import { OAUTH_PROVIDER_NAMES, type OAuthProviderId, type SignInMethod } from "@domain/identity"
import {
  isApprovalPath,
  isInvitationPath,
  type Navigate,
  SCREEN_PATHS,
  ScreenForm,
  withNext,
} from "../shell/progressive.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import { useAppText } from "../shell/i18n.ts"
import { useHoneypot } from "../shell/honeypot.tsx"
import {
  NewTabLink,
  NoAccountYet,
  TermsLine,
  TryItNow,
  type TryLegalLinks,
  WordDivider,
} from "./guest-screens.tsx"

/**
 * The public demo's note on sign-in and sign-up (docs/demo.md): one short sentence, so the form
 * stays on a phone's first screen, and the rest folded under it. While guest accounts are on the
 * rest names both ways in. Read before the form, so no live region announces it.
 */
function DemoNotice({ guest }: { guest: boolean }): JSX.Element {
  const t = useAppText()
  return (
    <Notice live={false} data-e2e="demo-notice">
      <p>{t.t(`AuthScreen.demoNote`)}</p>
      <details class="group/demo">
        <summary class="-ms-2 flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-md px-2 font-medium focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
          {t.t(`AuthScreen.demoMore`)}
          <IconChevronDown
            aria-hidden="true"
            class="size-4 shrink-0 transition-transform group-open/demo:rotate-180"
          />
        </summary>
        <p>{t.t(guest ? `AuthScreen.demoGuestDetails` : `AuthScreen.demoDetails`)}</p>
      </details>
    </Notice>
  )
}

/** The three screens `AuthScreen` draws: the two credential modes, and the second factor. */
export type AuthScreenKind = AuthMode | "one-time-code"

/** The page of each auth screen. */
export const AUTH_PATHS: Record<AuthScreenKind, string> = {
  "sign-in": SCREEN_PATHS.signIn,
  "sign-up": SCREEN_PATHS.signUp,
  "one-time-code": SCREEN_PATHS.oneTimeCode,
}

/**
 * Each screen names its fields as its API schema does: sign-in takes `login` (an address, or an
 * older account's username), sign-up takes `email`, and the second factor takes `otp`.
 */
const FIELD_NAMES: Record<AuthScreenKind, { login: string; code: string }> = {
  "sign-in": { login: "login", code: "otp" },
  "sign-up": { login: "email", code: "otp" },
  "one-time-code": { login: "login", code: "otp" },
}

/** What the login field is called on each credential screen, by its key in `app`. */
const LOGIN_LABELS: Record<AuthScreenKind, string> = {
  "sign-in": `AuthScreen.loginOrUsername`,
  "sign-up": `AuthScreen.email`,
  "one-time-code": `AuthScreen.loginOrUsername`,
}

/** Each screen's title, sentence and failure, by their keys in `app`. */
const COPY: Record<AuthScreenKind, { title: string; description: string; failure: string }> = {
  "sign-in": {
    title: `AuthScreen.signInTitle`,
    description: `AuthScreen.signInDescription`,
    failure: `AuthScreen.signInFailed`,
  },
  "sign-up": {
    title: `AuthScreen.signUpTitle`,
    description: `AuthScreen.signUpDescription`,
    failure: `AuthScreen.signUpFailed`,
  },
  "one-time-code": {
    title: `AuthScreen.codeTitle`,
    description: `AuthScreen.codeDescription`,
    failure: `AuthScreen.codeFailed`,
  },
}

/**
 * What sign-up and sign-in say while `next` is an invitation: the person followed an invitation
 * link signed out, most often without an account yet.
 */
const INVITED_COPY: Record<AuthMode, { title: string; description: string }> = {
  "sign-in": { title: `AuthScreen.invitedTitle`, description: `AuthScreen.invitedSignIn` },
  "sign-up": { title: `AuthScreen.invitedTitle`, description: `AuthScreen.invitedSignUp` },
}

/**
 * The key in `app` of the message to show when an attempt on `screen` failed without a message of
 * its own; the view translates it.
 */
export function authFailureKey(screen: AuthScreenKind): string {
  return COPY[screen].failure
}

/**
 * Where the browser goes to sign in with `provider`: the API's start route, which sends it on to
 * the provider. `next` is the page to return to, which the API checks again.
 */
export function providerStartPath(provider: OAuthProviderId, next: string | null = null): string {
  return withNext(`/api/auth/${provider}/start`, next)
}

export interface AuthScreenProps {
  screen: AuthScreenKind
  /** Signed in with every factor done: the credential screens say so instead of asking again. */
  isSignedIn: boolean
  /** The session owes its one-time code: the one-time-code screen asks for it. */
  isMfaRequired: boolean
  busy: boolean
  error: string | null
  onSignIn?: (credentials: AuthCredentials) => void
  /** Called with the honeypot field's value too, which the sign-up carries (`../shell/honeypot.tsx`). */
  onSignUp?: (credentials: AuthCredentials, honeypot: string) => void
  recovery?: boolean
  recoveryRejected?: boolean
  onRecoveryChange?: (recovery: boolean) => void
  onOneTimeCode?: (code: string) => void
  navigate?: Navigate
  /**
   * The page to return to after sign-in, already checked by the app (`checkedNext`). The links to
   * the other auth pages and to each provider keep it; the form renders no field for it.
   */
  next?: string | null
  /**
   * The providers a person can sign in with (Google, GitHub), as the API lists them. Each gets a
   * "Continue with" link under the form on sign-in and sign-up. Left out or empty: none is shown.
   */
  providers?: readonly OAuthProviderId[]
  /**
   * Starts a provider's sign-in instead of following its link, as the Android app does. Left out,
   * each provider's link leaves the app for the API's start route.
   */
  onProviderStart?: (provider: OAuthProviderId) => void
  /**
   * How a person last signed in on this browser, shown on the sign-in screen so they pick the same
   * way again. `null` or left out: nothing is shown.
   */
  lastSignIn?: LastSignInHint | null
  /** "Not you? Forget": the app drops what this browser remembered. */
  onForgetLastSignIn?: () => void
  /**
   * `true` while the public demo is on (docs/demo.md): one line above the card on sign-in and
   * sign-up says so.
   */
  demo?: boolean
  /**
   * The website's terms and privacy notice, which sign-up links to: under "Try it now" while
   * guests are on, else above "Create account". Without a website only the non-demo guest
   * offer names them without links.
   */
  legal?: TryLegalLinks | null
  /**
   * The website's page on how data is protected (`SECURITY_PAGE`): sign-up links to it under the
   * form. Left out: no line.
   */
  dataProtectionHref?: string
  /**
   * Billing is on: sign-up says what an account costs, with a link to the website's pricing page,
   * or without one when `href` is `null`. Left out: no price. The demo and an invited person,
   * whose group pays, never see it.
   */
  price?: { href: string | null } | null
  /**
   * Signs in with a passkey: "Sign in with a passkey" is the first of the other ways in on
   * the sign-in screen. Left out, as in a browser without passkeys, there is no such button.
   */
  onPasskey?: () => void
  /** The passkey sign-in waits for the device: its button says so. */
  passkeyBusy?: boolean
  /**
   * Guest accounts are on: sign-up opens with "Try it now", the page's one accent button,
   * and sign-in ends with "No account yet?" under the card. Left out: neither is shown.
   */
  guest?: boolean
  /**
   * An app's approval (`next`) sent a signed-in person back, so the form asks them to sign in
   * again. Default: false.
   */
  signInAgain?: boolean
  /**
   * Only invited people may sign up on this server (`SIGN_UP=invite`). Without an invitation in
   * `next`, sign-in drops "Create an account" for a line saying so, and sign-up draws that line
   * with the way back to sign-in instead of a form that could only fail. With one, both screens
   * stay as they are. "Try it now" never shows. Left out: sign-up is open.
   */
  inviteOnly?: boolean
  /**
   * The browser offers passkeys in the login field's autofill: the field gets the `webauthn`
   * token, and the app runs the request that waits for a pick.
   */
  passkeyAutofill?: boolean
  /**
   * Sends a sign-in code: "Email me a sign-in code" on sign-in, "Email me a sign-up
   * code" on sign-up, in the other ways in. Called with what the login field holds, as typed, and
   * the honeypot field's value. The app opens the code page first if it needs an address or
   * a bot check there. Left out: no such button.
   */
  onEmailLink?: (login: string, honeypot: string) => void
  /** The bot check before the sign-up button (docs/bot-check.md). */
  botCheck?: TurnstileProps | null
  /** The code is being sent: its button says so. */
  linkBusy?: boolean
  /** The login field's starting value, such as an address another page handed back. */
  defaultLogin?: string
}

/** What the sign-in screen says about the last sign-in on this browser. */
export interface LastSignInHint {
  /** A linked method, or `link` for a sign-in link, which is never a linked method. */
  method: SignInMethod["kind"] | "link"
  /** The address, already masked (`j***@example.com`), or `null` when none was kept. */
  email: string | null
}

/** "Last time you signed in with …" for each way in that is not a provider, by its key in `app`. */
const LAST_KEYS: Record<Exclude<LastSignInHint["method"], OAuthProviderId>, string> = {
  password: `AuthScreen.lastPassword`,
  passkey: `AuthScreen.lastPasskey`,
  link: `AuthScreen.lastLink`,
}

/**
 * "Last time you signed in with Google (j***@example.com)", with the button that forgets it. Once
 * forgotten it says so and takes focus, since the button that had it is gone.
 */
function LastSignIn(
  { last, onForget }: { last: LastSignInHint | null; onForget?: () => void },
): JSX.Element | null {
  const [forgotten, setForgotten] = useState(false)
  const done = useRef<HTMLParagraphElement>(null)
  const t = useAppText()
  useEffect(() => {
    if (forgotten) done.current?.focus()
  }, [forgotten])

  if (forgotten) {
    return (
      <p ref={done} tabIndex={-1} role="status" class="text-sm" data-e2e="last-sign-in-forgotten">
        {t.t(`AuthScreen.forgotten`)}
      </p>
    )
  }
  if (!last) return null
  const values = {
    email: last.email ?? ``,
    provider: OAUTH_PROVIDER_NAMES[last.method as OAuthProviderId],
  }
  const key = last.method in LAST_KEYS
    ? LAST_KEYS[last.method as keyof typeof LAST_KEYS]
    : `AuthScreen.lastProvider`
  return (
    <p class="flex flex-wrap items-center gap-2 text-sm" data-e2e="last-sign-in">
      <span>
        <Rich
          parts={t.parts(key, values)}
          tags={{ email: (text) => last.email && <bdi translate={false}>{text}</bdi> }}
        />
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-e2e="last-sign-in-forget"
        onClick={() => {
          setForgotten(true)
          onForget?.()
        }}
      >
        {t.t(`AuthScreen.forget`)}
      </Button>
    </p>
  )
}

/**
 * The one card of a signed-out page: the page's `h1` and a sentence under it, then the form. A
 * submit button inside fills the card's width, and `after` sits centred under the card, such as
 * the link to the other auth page. The card fills its column (`PublicFrame`'s 28 rem); `class`
 * is only for a page that places the card in a wider column of its own.
 */
export function AuthCard(
  { title, description, below, after, children, e2e, class: className, focusTitle = false }: {
    title: string
    description?: ComponentChildren
    /** A block of its own under the card, before `after`, such as the guest entry on sign-in. */
    below?: ComponentChildren
    after?: ComponentChildren
    children: ComponentChildren
    e2e?: string
    class?: string
    /**
     * The heading takes focus when the card appears, so a screen reader reads a state that has no
     * field to focus, such as "Check your inbox".
     */
    focusTitle?: boolean
  },
): JSX.Element {
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    // After the app's route announcer, which focuses the heading of a new page in the same flush.
    if (focusTitle) queueMicrotask(() => heading.current?.focus())
  }, [focusTitle])
  return (
    <div class={`flex w-full flex-col gap-6 ${className ?? ""}`}>
      <Card class="w-full" data-e2e={e2e}>
        <div class="flex flex-col gap-6 p-6 sm:p-8 [&_button[type=submit]]:w-full">
          <header class="flex flex-col gap-1">
            <h1
              ref={heading}
              tabIndex={focusTitle ? -1 : undefined}
              // Focus lands here from code (`focusTitle` or the route announcer), never from Tab,
              // so the heading draws no ring: the browser's outline would look like a control.
              class="text-xl font-semibold wrap-anywhere focus:outline-hidden"
            >
              {title}
            </h1>
            {description && <p class="text-sm text-muted">{description}</p>}
          </header>
          {children}
        </div>
      </Card>
      {below}
      {after && <p class="text-center text-sm text-muted">{after}</p>}
    </div>
  )
}

/**
 * What a sign-in page shows a signed-in person: the way on to the app's approval that `next` asks
 * for, as a page load, or else that there is nothing to do here and the way to the profile.
 */
export function SignedInCard(
  { next = null, navigate, e2e }: { next?: string | null; navigate?: Navigate; e2e?: string },
): JSX.Element {
  const t = useAppText()
  const approval = isApprovalPath(next)
  return (
    <AuthCard
      title={t.t(`AuthScreen.signedInTitle`)}
      description={approval ? undefined : t.t(`AuthScreen.signedInText`)}
      e2e={e2e}
    >
      {approval
        ? <Button href={next} class="w-full">{t.t(`AuthScreen.continue`)}</Button>
        : (
          <Button href={SCREEN_PATHS.profile} navigate={navigate} class="w-full">
            {t.t(`AuthScreen.openProfile`)}
          </Button>
        )}
    </AuthCard>
  )
}

/**
 * Sign-in, sign-up and the second factor share an {@link AuthCard}. Recovery uses a text field
 * because the authenticator step of `AuthForm` asks for digits. Switching keeps the same route.
 */
export function AuthScreen(
  {
    screen,
    isSignedIn,
    isMfaRequired,
    busy,
    error,
    onSignIn,
    onSignUp,
    recovery = false,
    recoveryRejected,
    onRecoveryChange,
    onOneTimeCode,
    navigate,
    next = null,
    providers = [],
    onProviderStart,
    lastSignIn = null,
    onForgetLastSignIn,
    demo = false,
    legal = null,
    dataProtectionHref,
    price = null,
    onPasskey,
    passkeyBusy = false,
    passkeyAutofill = false,
    guest: guestOn = false,
    signInAgain = false,
    inviteOnly = false,
    onEmailLink,
    botCheck,
    linkBusy = false,
    defaultLogin,
  }: AuthScreenProps,
): JSX.Element {
  const t = useAppText()
  const invited = screen !== "one-time-code" && isInvitationPath(next)
  const connecting = isApprovalPath(next)
  // The API refuses a guest whenever sign-up needs an invitation, and an app's approval asks for a
  // password, which a guest has not got.
  const guest = guestOn && !inviteOnly && !connecting
  // Sign-up that would only be refused: the screens hide it and say why.
  const closed = inviteOnly && !invited
  const copy = invited ? { ...COPY[screen], ...INVITED_COPY[screen as AuthMode] } : COPY[screen]
  const connectLine = signInAgain ? `AuthScreen.connectAgain` : `AuthScreen.connectSignIn`
  // What the login field holds, as typed: the link button sends it.
  const login = useRef(defaultLogin ?? "")
  const honeypot = useHoneypot()
  const credentials = useRef<HTMLDivElement>(null)
  const recoveryField = useRef<HTMLInputElement>(null)
  const [missing, setMissing] = useState(false)
  const previousMethod = useRef(recovery)
  useEffect(() => {
    if (recovery && !busy) recoveryField.current?.focus()
    if (!recovery && previousMethod.current) {
      credentials.current?.querySelector<HTMLInputElement>("input[name=otp]")?.focus()
    }
    previousMethod.current = recovery
  }, [recovery, busy, error])
  useEffect(() => {
    const field = recoveryField.current
    if (!field) return
    const page = field.ownerDocument.defaultView
    const forget = () => {
      field.value = ""
    }
    page?.addEventListener("pagehide", forget)
    return () => page?.removeEventListener("pagehide", forget)
  }, [recovery, isMfaRequired])
  // An invitation is answered with an account, so no guest entry competes with the form.
  const tryFirst = guest && screen === "sign-up" && !invited

  if (screen === "one-time-code" && !isMfaRequired) {
    return (
      <AuthCard
        title={t.t(`AuthScreen.noCodeTitle`)}
        description={t.t(`AuthScreen.noCodeText`)}
      >
        <Button
          href={connecting ? withNext(SCREEN_PATHS.signIn, next) : SCREEN_PATHS.profile}
          navigate={navigate}
          class="w-full"
        >
          {t.t(connecting ? `AuthScreen.continue` : `AuthScreen.openProfile`)}
        </Button>
      </AuthCard>
    )
  }

  if (screen !== "one-time-code" && isSignedIn) {
    return <SignedInCard next={next} navigate={navigate} />
  }

  const changeMethod = screen === "one-time-code" && (
    <button
      type="button"
      class="pc-link min-h-11 font-medium wrap-anywhere"
      data-e2e={recovery ? "use-authenticator" : "use-recovery"}
      disabled={busy}
      onClick={() => {
        setMissing(false)
        onRecoveryChange?.(!recovery)
      }}
    >
      {t.t(recovery ? `AuthScreen.useAuthenticator` : `AuthScreen.lostDevice`)}
    </button>
  )
  if (screen === "one-time-code" && recovery) {
    return (
      <AuthCard
        title={t.t(`AuthScreen.recoveryTitle`)}
        description={t.t(`AuthScreen.recoveryHint`)}
        after={changeMethod}
      >
        <ScreenForm
          pending={busy}
          onSubmit={(data) => {
            const code = String(data.get("code")).trim()
            if (!code) {
              setMissing(true)
              recoveryField.current?.focus()
              return
            }
            setMissing(false)
            onOneTimeCode?.(code)
          }}
        >
          <Stack>
            <Field
              id="recovery-code"
              label={t.t(`AuthScreen.recoveryCode`)}
              error={missing ? t.t(`AuthScreen.recoveryMissing`) : recoveryRejected ? error : null}
            >
              <Input
                ref={recoveryField}
                aria-required="true"
                name="code"
                dir="ltr"
                autocomplete="off"
                spellcheck={false}
                maxLength={64}
                data-e2e="recovery-code"
                onInput={() => setMissing(false)}
              />
            </Field>
            <Button type="submit" busy={busy}>{t.t(`AuthScreen.signIn`)}</Button>
            {!missing && !recoveryRejected && error && (
              <Notice tone="danger" urgent>{error}</Notice>
            )}
          </Stack>
        </ScreenForm>
      </AuthCard>
    )
  }

  const linkTo = (path: string, key: string) => (
    <Rich
      parts={t.parts(key)}
      tags={{
        link: (text) => (
          <Link href={withNext(path, next)} navigate={navigate} class="pc-link font-medium">
            {text}
          </Link>
        ),
      }}
    />
  )
  const after = screen === "sign-in"
    ? (closed
      ? <span data-e2e="invite-only">{t.t(`AuthScreen.inviteOnly`)}</span>
      : linkTo(SCREEN_PATHS.signUp, `AuthScreen.newHere`))
    : screen === "sign-up"
    ? linkTo(SCREEN_PATHS.signIn, `AuthScreen.haveAccount`)
    : changeMethod

  if (screen === "sign-up" && closed) {
    // No form and no provider: an account made here, or at a provider, would only be refused.
    return (
      <div class="flex w-full flex-col gap-6">
        {demo && <DemoNotice guest={false} />}
        <AuthCard
          title={t.t(`AuthScreen.inviteOnlyTitle`)}
          description={<span data-e2e="invite-only">{t.t(`AuthScreen.inviteOnly`)}</span>}
          e2e="invite-only-sign-up"
        >
          <Button href={withNext(SCREEN_PATHS.signIn, next)} navigate={navigate} class="w-full">
            {t.t(`AuthScreen.signIn`)}
          </Button>
        </AuthCard>
      </div>
    )
  }

  // A passkey signs in to an account that exists: sign-up offers none.
  const passkeyButton = screen === "sign-in" && onPasskey !== undefined
  const widget = screen === "sign-up" && botCheck ? <Turnstile {...botCheck} /> : null
  // With "Try it now" on the page, the one line under it covers both choices.
  const terms = legal && !tryFirst ? <TermsLine legal={legal} /> : null
  const linkButton = screen !== "one-time-code" && onEmailLink !== undefined && (
    <li>
      <Button
        type="button"
        variant="secondary"
        class="w-full"
        busy={linkBusy}
        busyLabel={t.t(`AuthScreen.sending`)}
        disabled={busy}
        onClick={() => onEmailLink(login.current.trim(), honeypot.value())}
        data-e2e={screen === "sign-in" ? "link-sign-in" : "link-sign-up"}
      >
        {t.t(screen === "sign-in" ? `AuthScreen.emailSignInCode` : `AuthScreen.emailSignUpCode`)}
      </Button>
    </li>
  )
  const guestEntry = guest && screen === "sign-in" && !invited && (
    <NoAccountYet demo={demo} navigate={navigate} next={next} />
  )
  const card = (
    <AuthCard
      title={t.t(copy.title)}
      description={t.t(
        connecting && screen !== "one-time-code"
          ? screen === "sign-up" ? `AuthScreen.connectSignUp` : connectLine
          : tryFirst
          ? `AuthScreen.tryFirst`
          : copy.description,
      )}
      below={!demo && guestEntry}
      after={after}
    >
      {demo && guestEntry}
      {screen === "sign-in" && <LastSignIn last={lastSignIn} onForget={onForgetLastSignIn} />}
      {tryFirst && (
        <>
          <TryItNow demo={demo} navigate={navigate} next={next} legal={legal} />
          <WordDivider>{t.t(`AuthScreen.orCreate`)}</WordDivider>
        </>
      )}
      {/* One box, so the price sits close to the email it stands above. */}
      <div ref={credentials} class={`flex flex-col ${error ? `gap-2` : `gap-1`}`}>
        {screen === "sign-up" && price && !demo && !invited && (
          <p class="text-sm text-muted" data-e2e="price-line">
            {t.t(`AuthScreen.price`)}
            {price.href && (
              <>
                {t.language === `ja` ? `` : ` `}
                <NewTabLink href={price.href} class="pc-link inline-block">
                  {t.t(`AuthScreen.seePricing`)}
                </NewTabLink>
              </>
            )}
          </p>
        )}
        <AuthForm
          submitVariant={tryFirst ? "secondary" : "primary"}
          mode={screen === "one-time-code" ? "sign-in" : screen}
          step={screen === "one-time-code" ? "one-time-code" : "credentials"}
          busy={busy}
          error={error}
          labels={{
            login: t.t(LOGIN_LABELS[screen]),
            signUp: t.t(`AuthScreen.createAccount`),
            submitCode: t.t(`AuthScreen.continue`),
            codeHint: t.t(`AuthScreen.codeHint`),
          }}
          names={FIELD_NAMES[screen]}
          passkeyAutofill={passkeyAutofill}
          defaultLogin={defaultLogin}
          onLoginInput={(value) => (login.current = value)}
          onSignIn={onSignIn}
          onSignUp={onSignUp && ((credentials) => onSignUp(credentials, honeypot.value()))}
          onOneTimeCode={onOneTimeCode}
          beforeSubmit={screen === "sign-up" && (widget || terms)
            ? <div class="flex flex-col gap-4">{widget}{terms}</div>
            : null}
          footer={screen === "sign-in"
            ? (
              <p class="text-center text-sm">
                <Link
                  href={withNext(SCREEN_PATHS.forgotPassword, next)}
                  navigate={navigate}
                  class="pc-link"
                >
                  {t.t(`AuthScreen.forgotPassword`)}
                </Link>
              </p>
            )
            : screen === "sign-up" && dataProtectionHref
            ? (
              <p class="text-center text-sm" data-e2e="data-protection-line">
                <NewTabLink
                  href={dataProtectionHref}
                  class="inline-flex min-h-11 items-center text-muted underline hover:text-foreground sm:min-h-9"
                >
                  {t.t(`AuthScreen.dataProtection`)}
                </NewTabLink>
              </p>
            )
            : undefined}
        />
      </div>
      {
        // Beside the form, not in its footer: the footer's box would add a gap under the submit.
        // Sign-up and "Email me a code" send its value; a sign-in by password ignores it.
        screen !== "one-time-code" && honeypot.field
      }
      {screen !== "one-time-code" && (providers.length > 0 || passkeyButton || linkButton) && (
        <ul
          class="flex flex-col gap-3 border-t border-subtle pt-6"
          aria-label={t.t(`AuthScreen.otherWays`)}
        >
          {screen === "sign-up" && linkButton}
          {passkeyButton && (
            <li>
              <Button
                type="button"
                variant="secondary"
                class="w-full"
                busy={passkeyBusy}
                busyLabel={t.t(`AuthScreen.waitingDevice`)}
                disabled={busy}
                onClick={onPasskey}
                data-e2e="passkey-sign-in"
              >
                {t.t(`AuthScreen.passkey`)}
              </Button>
            </li>
          )}
          {screen === "sign-in" && linkButton}
          {providers.map((provider) => (
            <li key={provider}>
              {/* A plain link, with no `navigate`: the browser must leave the app for the provider. */}
              <Button
                href={providerStartPath(provider, next)}
                onClick={onProviderStart && ((event) => {
                  event.preventDefault()
                  onProviderStart(provider)
                })}
                variant="secondary"
                class="w-full"
                data-e2e={`provider-${provider}`}
              >
                {t.t(`AuthScreen.continueWith`, { provider: OAUTH_PROVIDER_NAMES[provider] })}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </AuthCard>
  )
  return (
    <div class="flex w-full flex-col gap-6">
      {demo && screen !== "one-time-code" && <DemoNotice guest={guest} />}
      {card}
    </div>
  )
}
