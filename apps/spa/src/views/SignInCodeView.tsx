import { useEffect, useRef, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { useQuery } from "../state/query.ts"
import {
  MAILED_CODE_COOLDOWN_SECONDS,
  SIGN_IN_CODE_MESSAGES,
  SignInCodeScreen,
} from "@ui/auth/sign-in-code-screen.tsx"
import { SIGN_UP_OFFLINE } from "@ui/auth/sign-up-code-screen.tsx"
import { GUEST_PATHS } from "@ui/auth/guest-screens.tsx"
import {
  afterSignIn,
  afterSignUp,
  homePath,
  invitationTokenOf,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "@ui/shell/progressive.tsx"
import {
  cancelSignInCode,
  type CodeRequestAnswer,
  type CodeStepAnswer,
  readWaitingSignInCode,
  requestSignInCode,
  resendSignInCode,
  verifySignInCode,
} from "../state/auth.ts"
import {
  clearHandedOffAddress,
  handOffAddress,
  takeHandedOffAddress,
} from "../state/address-handoff.ts"
import {
  forgetSentCode,
  readSentCode,
  rememberSentCode,
  type SentCode,
  sentCodeFor,
} from "../state/sign-in-code.ts"
import { lastSignIn } from "../state/last-sign-in.ts"
import { approvalIn, useApprovalReturn } from "../state/approval-return.ts"
import { sessionState } from "../state/session.ts"
import { isGuestSession } from "../state/guest.ts"
import { signUpMode } from "../state/demo.ts"
import { emailStore } from "../state/email.ts"
import { notesOn } from "../modules.ts"
import { botCheckProps, refuseBotCheck } from "../state/bot-check.ts"
import { BOT_CHECK_ACTIONS } from "@domain/identity"
import { useAppText } from "@ui/shell/i18n.ts"
import { type Message, messageText } from "@ui/shell/message.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/**
 * The message of a refused request of a code step, or the offline key when it never left;
 * `fallback` is the key said when the API named no reason.
 */
export function codeFailureMessage(
  answer: CodeRequestAnswer | CodeStepAnswer,
  fallback: string = SIGN_IN_CODE_MESSAGES.sendFailed,
): Message | null {
  if (answer.ok) return null
  if ("offline" in answer && answer.offline) return { key: SIGN_UP_OFFLINE }
  if ("refusal" in answer && answer.refusal) return { error: answer.refusal }
  return ("error" in answer && answer.error) ? { text: answer.error } : { key: fallback }
}

/**
 * The message of a refused request of a code step, or the offline one when it never left, in the
 * language of `t`; `fallback` is the key said when the API named no reason.
 */
export function codeFailure(
  t: Translator<string>,
  answer: CodeRequestAnswer | CodeStepAnswer,
  fallback: string = SIGN_IN_CODE_MESSAGES.sendFailed,
): string {
  return messageText(t, codeFailureMessage(answer, fallback)) ?? ""
}

/** When a new code may be asked for after `sent`, or `undefined` when nothing was sent here. */
export function readyAtOf(sent: SentCode | null): number | undefined {
  return sent ? sent.sentAt + MAILED_CODE_COOLDOWN_SECONDS * 1000 : undefined
}

/**
 * Whether `next` is a page of the profile, where the danger zone's proof button sends a signed-in
 * person for a code to their own address.
 */
export function isProofReturn(next: string): boolean {
  const path = new URL(next, `http://app.invalid`).pathname
  return path === SCREEN_PATHS.profile || path.startsWith(`${SCREEN_PATHS.profile}/`)
}

/**
 * Wires `SignInCodeScreen`. The server's cookie says whether a code waits for this
 * browser, so a reload stays on the code step; the tab keeps when the code went out
 * (`sessionStorage`) for the wait before a new one. An address handed over by the sign-in page
 * fills the field, and "Back to sign in" hands the typed one back. The right code reloads
 * onto the next page: the authenticator's code page while a second factor is owed, `/keep` for a
 * guest who kept the account, or the page asked for when the code was. Signed in, the page shows
 * "You're signed in", unless the profile asked for proof: then the code goes to the account's own
 * proven address, and the right code returns to the profile with a session that counts as fresh.
 */
export function SignInCodeView() {
  const [, navigate] = useLocation()
  const next = readNext(useQuery(), homePath(notesOn()))
  const t = useAppText()
  const [handed] = useState(takeHandedOffAddress)
  const [sent, setSent] = useState(() => handed ? null : readSentCode())
  const [email, setEmail] = useState(handed ?? sent?.email ?? "")
  const [dead, setDead] = useState(false)
  const [fieldError, setFieldError] = useState<Message | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [codeError, setCodeError] = useState<Message | null>(null)
  const [pending, setPending] = useState(false)
  const [checking, setChecking] = useState(false)
  const [resending, setResending] = useState(false)
  const session = sessionState.value
  const guest = isGuestSession(session.user)
  const signedIn = useApprovalReturn(
    next,
    session.user !== null && !session.isMfaRequired && !guest,
  )
  // The profile's proof button: a code to the account's own proven address, back to `next`.
  const proving = signedIn && next !== null && isProofReturn(next)
  const status = emailStore.status.value
  const fixedEmail = !proving
    ? undefined
    : status === null && !emailStore.loadFailed.value
    ? null
    : status?.proven && status.email
    ? status.email
    : undefined

  useEffect(() => {
    if (proving && emailStore.status.value === null) void emailStore.refresh()
  }, [proving])

  useEffect(() => {
    // A fresh address from password sign-in takes precedence over a previous request.
    if (handed) return
    // The tab's memory may be stale or missing: the server decides whether a code waits here.
    void readWaitingSignInCode().then((waiting) => {
      if (waiting === undefined) return
      if (waiting === null) return forget()
      setSent((kept) => sentCodeFor(kept, waiting))
    })
  }, [])

  const forget = () => {
    forgetSentCode()
    setSent(null)
  }

  /** Marks a code as sent to `address` now: the step opens, and an old complaint goes. */
  const markSent = (address: string) => {
    const kept = { email: address, sentAt: Date.now() }
    rememberSentCode(kept)
    setSent(kept)
    setDead(false)
    setCodeError(null)
  }

  // The address form's honeypot value: a request made again for a dead code sends it too.
  const honeypot = useRef("")
  // True only when "Back to sign in" just handed an address over for this tab's next page.
  const handingOff = useRef(false)
  useEffect(() => () => {
    if (!handingOff.current) clearHandedOffAddress()
  }, [])

  const submit = async (trap: string) => {
    honeypot.current = trap
    setFieldError(null)
    setError(null)
    setPending(true)
    const address = fixedEmail ?? email.trim()
    const answer = await requestSignInCode(address, next, honeypot.current)
    // The step names the address as the server keeps it, trimmed and in lower case.
    const kept = answer.ok ? await readWaitingSignInCode() : null
    setPending(false)
    if (answer.ok) return markSent(kept || address)
    if (refuseBotCheck(BOT_CHECK_ACTIONS.signInCode, answer.refusal)) return
    if (answer.field) {
      setFieldError(
        answer.refusal
          ? { error: answer.refusal }
          : answer.error
          ? { text: answer.error }
          : { key: SIGN_IN_CODE_MESSAGES.sendFailed },
      )
    } else setError(codeFailureMessage(answer))
  }

  const resend = async () => {
    if (!sent) return
    setCodeError(null)
    setResending(true)
    // A dead code's request may be gone: a new request for the same address starts again.
    const answer = dead
      ? await requestSignInCode(sent.email, next, honeypot.current)
      : await resendSignInCode()
    setResending(false)
    if (answer.ok) return markSent(sent.email)
    if ("dead" in answer && answer.dead) return setDead(true)
    if (refuseBotCheck(BOT_CHECK_ACTIONS.signInCode, answer.refusal)) return
    setCodeError(codeFailureMessage(answer))
  }

  const check = async (code: string) => {
    setCodeError(null)
    setChecking(true)
    const result = await verifySignInCode(code, invitationTokenOf(next))
    if (result.ok) {
      const { answer } = result
      forgetSentCode()
      // What the sign-in page says next time: the code is no linked method that the app's own
      // check after sign-in would find.
      lastSignIn.remember("link", answer.email)
      // An app's approval belongs to this page, not to the code: a page opened later without it
      // would finish the same waiting code and land on an approval nobody asked for there.
      const to = approvalIn(next) ? next : answer.next
      location.href = answer.secondFactorPending
        ? withNext(SCREEN_PATHS.oneTimeCode, to)
        : guest && answer.created
        ? to ?? GUEST_PATHS.keep
        : answer.created
        ? afterSignUp(to, signUpMode.value === `invite` || answer.invitationAccepted)
        : afterSignIn(to)
      return
    }
    setChecking(false)
    if ("guestTaken" in result) {
      navigate(withNext(GUEST_PATHS.keepTaken, approvalIn(next)), { replace: true })
    } else if (result.dead) setDead(true)
    else setCodeError(codeFailureMessage(result, SIGN_IN_CODE_MESSAGES.checkFailed))
  }

  return (
    <SignInCodeScreen
      email={email}
      onEmailChange={setEmail}
      sentTo={sent?.email ?? null}
      dead={dead}
      fieldError={messageText(t, fieldError)}
      error={messageText(t, error)}
      pending={pending}
      onSubmit={(trap) => void submit(trap)}
      guest={guest}
      codeError={messageText(t, codeError)}
      checking={checking}
      onCode={(code) => void check(code)}
      readyAt={readyAtOf(sent)}
      resending={resending}
      onResend={() => void resend()}
      onDifferentAddress={() => {
        if (sent) setEmail(sent.email)
        void cancelSignInCode()
        forget()
        setDead(false)
        setCodeError(null)
        setError(null)
      }}
      onBackToSignIn={() => {
        const typed = email.trim()
        if (typed) {
          handingOff.current = true
          handOffAddress(typed)
        } else {
          clearHandedOffAddress()
        }
      }}
      next={next}
      navigate={navigate}
      signedIn={signedIn && fixedEmail === undefined}
      fixedEmail={fixedEmail}
      botCheck={botCheckProps(BOT_CHECK_ACTIONS.signInCode, t)}
    />
  )
}
