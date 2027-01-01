import { useEffect, useRef, useState } from "preact/hooks"
import { supportsPasskeyAutofill, supportsPasskeys } from "@spy4x/platform/browser/passkey"
import { useLocation } from "wouter-preact"
import { useQuery } from "../state/query.ts"
import type { AuthCredentials } from "@spy4x/preact-system/auth-form"
import {
  AUTH_PATHS,
  authFailureKey,
  AuthScreen,
  type AuthScreenKind,
} from "@ui/auth/auth-screen.tsx"
import {
  type ErrorAnswer,
  type KeyedMessage,
  type Message,
  messageText,
  OAUTH_NOTICE_KEYS,
} from "@ui/shell/message.ts"
import { useAppText } from "@ui/shell/i18n.ts"
import {
  afterSignIn,
  homePath,
  invitationTokenOf,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "@ui/shell/progressive.tsx"
import { useApprovalReturn } from "../state/approval-return.ts"
import { SIGN_UP_OFFLINE } from "@ui/auth/sign-up-code-screen.tsx"
import {
  BOT_CHECK_ACTIONS,
  type Language,
  OAUTH_NOTICE_PARAM,
  oauthNotice,
  type OAuthProviderId,
  securityPagePath,
  siteLanguage,
  sitePath,
} from "@domain/identity"
import { botCheckProps, refuseBotCheck } from "../state/bot-check.ts"
import {
  checkTotp,
  type PasskeySignInAnswer,
  requestSignInCode,
  signIn,
  signInWithPasskey,
  signUp,
} from "../state/auth.ts"
import { rememberSentCode } from "../state/sign-in-code.ts"
import { codeFailureMessage } from "./SignInCodeView.tsx"
import { listProviders } from "../state/sign-in-methods.ts"
import { lastSignIn, lastSignInHint } from "../state/last-sign-in.ts"
import { handOffAddress, takeHandedOffAddress } from "../state/address-handoff.ts"
import { sessionState } from "../state/session.ts"
import {
  billingMode,
  demoMode,
  guestMode,
  securityPage,
  signUpMode,
  siteOrigin,
} from "../state/demo.ts"
import { sellingOn } from "../native-app.ts"
import { notesOn } from "../modules.ts"
import { appSignInAvailable, startAppSignIn, takeAppSignInRefusal } from "../app-sign-in.ts"

/** How long an autofill passkey request waits before it starts again with a fresh challenge. */
const PASSKEY_AUTOFILL_RENEW_MS = 4.5 * 60_000

/**
 * Wires `AuthScreen` to this app's `signIn`, `signUp` and `checkTotp`. The route picks `screen`; a
 * success reloads onto the next page: the code page while the code is owed, then the page the
 * person asked for (`?next=`, checked again on each page), or the profile without one.
 */
export function AuthView({ screen }: { screen: AuthScreenKind }) {
  const [, navigate] = useLocation()
  const query = useQuery()
  const next = readNext(query, homePath(notesOn()))
  const t = useAppText()
  const failed = (): KeyedMessage => ({ key: authFailureKey(screen) })
  // A provider sign-in that failed comes back here with `?oauth=`, and the page says so.
  // So does a sign-in from the Android app that the API refused (`AppSignInView`), with its reason.
  const [error, setError] = useState<Message | null>(() => {
    const refused = takeAppSignInRefusal()
    if (refused) return refused
    const notice = oauthNotice(query.get(OAUTH_NOTICE_PARAM))
    return notice ? { key: OAUTH_NOTICE_KEYS[notice] } : null
  })
  const [busy, setBusy] = useState(false)
  const [recovery, setRecovery] = useState(false)
  const [last, setLast] = useState(() => lastSignInHint())
  const [providers, setProviders] = useState<OAuthProviderId[]>([])
  // An address another page handed over: "Sign in instead" after a sign-up found its
  // account, or back to sign-up to edit it. "Start again" hands over a blank field to focus.
  const [handed] = useState(() => (screen === "one-time-code" ? null : takeHandedOffAddress()))
  useEffect(() => {
    if (handed === null) return
    const field = document.querySelector<HTMLInputElement>(
      `input[name="${screen === "sign-in" ? "login" : "email"}"]`,
    )
    if (!field) return
    const password = field.form?.querySelector<HTMLInputElement>(`input[type="password"]`)
    // After the app's route announcer, whose effect runs after this one in the same flush and
    // moves focus to the page's heading on every route change.
    queueMicrotask(() => (screen === "sign-in" ? password : field)?.focus())
  }, [screen])
  useEffect(() => {
    if (screen === "one-time-code") return
    let shown = true
    void listProviders().then((found) => shown && setProviders(found))
    return () => {
      shown = false
    }
  }, [screen])
  const session = sessionState.value
  const hasSession = session.user !== null && !session.isMfaRequired
  const isSignedIn = useApprovalReturn(next, hasSession)

  // Passkeys: the button when the browser has them, and the autofill request that waits
  // for a pick in the login field while the sign-in page is open. The server's challenge lives
  // five minutes, so the waiting request is started again a little before that.
  const [passkeyBusy, setPasskeyBusy] = useState(false)
  const [autofill, setAutofill] = useState(false)
  const waiting = useRef<AbortController | null>(null)
  const passkeys = screen === "sign-in" && supportsPasskeys()
  const finishPasskey = (answer: PasskeySignInAnswer) => {
    if (answer.ok) {
      location.href = answer.mfaRequired
        ? withNext(AUTH_PATHS["one-time-code"], next)
        : afterSignIn(next)
      return true
    }
    if (!answer.cancelled) {
      setError(
        answer.offline
          ? { key: SIGN_UP_OFFLINE }
          : answer.refusal
          ? { error: answer.refusal }
          : answer.error
          ? { text: answer.error }
          : failed(),
      )
    }
    return false
  }
  // Bitwarden, and any extension that stands in for `navigator.credentials` like it, brings the
  // tab and its window to the front whenever a request ends, an abort included. So the
  // request starts and renews only while the page has focus: one that falls due in the
  // background waits for the person to come back.
  const renewal = useRef(() => {})
  const stopAutofill = () => {
    renewal.current()
    waiting.current?.abort()
  }
  const waitForAutofill = () => {
    renewal.current()
    if (!document.hasFocus()) {
      const resume = () => waitForAutofill()
      globalThis.addEventListener("focus", resume, { once: true })
      renewal.current = () => globalThis.removeEventListener("focus", resume)
      return
    }
    waiting.current?.abort()
    const controller = new AbortController()
    waiting.current = controller
    const renew = setTimeout(waitForAutofill, PASSKEY_AUTOFILL_RENEW_MS)
    renewal.current = () => clearTimeout(renew)
    void signInWithPasskey({ autofill: true, signal: controller.signal })
      .then((answer) => {
        if (controller.signal.aborted) return
        renewal.current()
        // The autofill waits quietly: it says nothing unless a picked passkey was refused, and
        // then the field offers its passkeys again. A browser or device that turned the request
        // down is left alone, so the request does not start over and over.
        if (answer.ok || (!answer.cancelled && answer.picked)) {
          if (!finishPasskey(answer)) waitForAutofill()
        }
      })
  }
  useEffect(() => {
    if (!passkeys) return
    let shown = true
    void supportsPasskeyAutofill().then((offered) => {
      if (!shown || !offered) return
      setAutofill(true)
      waitForAutofill()
    })
    return () => {
      shown = false
      stopAutofill()
    }
  }, [passkeys])
  /** "Sign in with a passkey": the autofill request steps aside for the device's own dialog. */
  const passkeySignIn = async () => {
    const resume = waiting.current !== null && !waiting.current.signal.aborted
    stopAutofill()
    setError(null)
    setPasskeyBusy(true)
    let answer
    try {
      answer = await signInWithPasskey()
    } finally {
      setPasskeyBusy(false)
    }
    if (!finishPasskey(answer) && resume) waitForAutofill()
  }

  /** Runs one attempt: a failure shows its message, a success reloads onto the next page. */
  const attempt = async (
    run: () => Promise<{
      ok: boolean
      error?: string
      refusal?: ErrorAnswer
      mfaRequired?: boolean
      offline?: boolean
    }>,
  ) => {
    setError(null)
    setBusy(true)
    let result
    try {
      result = await run()
    } finally {
      setBusy(false)
    }
    if (!result.ok) {
      setError(
        result.offline
          ? { key: SIGN_UP_OFFLINE }
          : recovery && result.refusal?.reason === `CODE_INCORRECT`
          ? `AuthScreen.recoveryRejected`
          : result.refusal
          ? { error: result.refusal }
          : result.error
          ? { text: result.error }
          : failed(),
      )
      return
    }
    location.href = result.mfaRequired
      ? withNext(AUTH_PATHS["one-time-code"], next)
      : afterSignIn(next)
  }

  /** Starts a sign-up; the code mailed to the address comes next, on a page of its own. */
  const requestSignUp = async (email: string, password: string, honeypot: string) => {
    setError(null)
    setBusy(true)
    let answer
    try {
      answer = await signUp(email, password, honeypot, invitationTokenOf(next))
    } finally {
      setBusy(false)
    }
    if (answer.ok) {
      rememberSentCode({ email, sentAt: Date.now() }, "sign-up")
      navigate(withNext(SCREEN_PATHS.signUpCode, next))
      return
    }
    if (!answer.expired && refuseBotCheck(BOT_CHECK_ACTIONS.signUp, answer.refusal)) return
    setError(
      !answer.expired && answer.offline
        ? { key: SIGN_UP_OFFLINE }
        : !answer.expired && answer.refusal
        ? { error: answer.refusal }
        : !answer.expired && answer.error
        ? { text: answer.error }
        : failed(),
    )
  }

  const [linkBusy, setLinkBusy] = useState(false)
  const botCheckAction = screen === `sign-up`
    ? BOT_CHECK_ACTIONS.signUp
    : BOT_CHECK_ACTIONS.signInCode
  const botCheck = screen === `one-time-code` ? null : botCheckProps(botCheckAction, t)
  /** Password sign-in has no widget. When a check is required, ask on the code form. */
  const emailLink = async (login: string, honeypot: string) => {
    const hasAddress = login.includes("@")
    if (!hasAddress || (screen === `sign-in` && botCheck)) {
      if (hasAddress) handOffAddress(login)
      navigate(withNext(SCREEN_PATHS.signInCode, next))
      return
    }
    setError(null)
    setLinkBusy(true)
    const answer = await requestSignInCode(login, next, honeypot)
    setLinkBusy(false)
    if (!answer.ok) {
      if (!refuseBotCheck(botCheckAction, answer.refusal)) {
        setError(codeFailureMessage(answer))
      }
      return
    }
    rememberSentCode({ email: login, sentAt: Date.now() })
    navigate(withNext(SCREEN_PATHS.signInCode, next))
  }

  /** A page of the website in the reader's language, or the main one where it has no such page. */
  const site = (path: string) =>
    `${siteOrigin.value}${sitePath(siteLanguage(t.language as Language), path)}`
  const dataProtectionPath = securityPagePath(securityPage.value ?? ``)
  const message = messageText(t, error)
  const fields = screen === `sign-up` && error && typeof error === `object` && `error` in error
    ? error.error.fields
    : undefined
  const emailOnly = fields?.email && Object.keys(fields).length === 1

  return (
    <AuthScreen
      screen={screen}
      isSignedIn={isSignedIn}
      signInAgain={hasSession && !isSignedIn}
      isMfaRequired={session.isMfaRequired}
      busy={busy}
      error={emailOnly && message ? { message, field: `login` } : message}
      navigate={navigate}
      next={next}
      providers={providers}
      onProviderStart={appSignInAvailable()
        ? (provider) => void startAppSignIn(provider, next)
        : undefined}
      lastSignIn={last}
      demo={demoMode.value}
      guest={guestMode.value}
      inviteOnly={signUpMode.value === `invite`}
      legal={siteOrigin.value ? { terms: site(`/terms`), privacy: site(`/privacy`) } : null}
      dataProtectionHref={siteOrigin.value && dataProtectionPath
        ? site(dataProtectionPath)
        : undefined}
      price={billingMode.value && sellingOn()
        ? { href: siteOrigin.value && site(`/pricing`) }
        : null}
      onForgetLastSignIn={() => {
        lastSignIn.forget()
        setLast(null)
      }}
      onPasskey={passkeys ? () => void passkeySignIn() : undefined}
      passkeyBusy={passkeyBusy}
      passkeyAutofill={autofill}
      onEmailLink={(login, honeypot) => void emailLink(login, honeypot)}
      linkBusy={linkBusy}
      botCheck={botCheck}
      defaultLogin={handed ?? undefined}
      onSignIn={({ login, password }: AuthCredentials) => attempt(() => signIn(login, password))}
      onSignUp={({ login, password }: AuthCredentials, honeypot) =>
        void requestSignUp(login, password, honeypot)}
      recovery={recovery}
      recoveryRejected={error === `AuthScreen.recoveryRejected`}
      onRecoveryChange={(useRecovery) => {
        setError(null)
        setRecovery(useRecovery)
      }}
      onOneTimeCode={(code) => attempt(() => checkTotp(recovery ? { code } : code))}
    />
  )
}
