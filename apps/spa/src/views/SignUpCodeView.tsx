import { useEffect, useRef, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { useQuery } from "../state/query.ts"
import {
  type ExistingAccountAnswer,
  SIGN_UP_CODE_MINUTES,
  type WaitingPasswordSignUp,
} from "@domain/identity"
import {
  SIGN_UP_CODE_FAILURE,
  SIGN_UP_OFFLINE,
  SignUpCodeScreen,
} from "@ui/auth/sign-up-code-screen.tsx"
import {
  afterSignUp,
  homePath,
  invitationTokenOf,
  isApprovalPath,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "@ui/shell/progressive.tsx"
import {
  cancelPasswordSignUp,
  readWaitingSignUp,
  resendSignUpCode,
  type SignUpStepAnswer,
  verifySignUp,
} from "../state/auth.ts"
import { handOffAddress } from "../state/address-handoff.ts"
import {
  forgetSentCode,
  readSentCode,
  rememberSentCode,
  type SentCode,
  sentCodeFor,
} from "../state/sign-in-code.ts"
import { readyAtOf } from "./SignInCodeView.tsx"
import { approvalIn, useApprovalReturn } from "../state/approval-return.ts"
import { sessionState } from "../state/session.ts"
import { isGuestSession } from "../state/guest.ts"
import { signUpMode } from "../state/demo.ts"
import { notesOn } from "../modules.ts"
import { appSignInAvailable, startAppSignIn } from "../app-sign-in.ts"
import { GUEST_PATHS } from "@ui/auth/guest-screens.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"

/**
 * The message of a refused request, or the offline one when it never left the browser. `fallback`
 * is the key in `app` of the message for a refusal without words of its own.
 */
function failure(t: Translator<string>, answer: SignUpStepAnswer, fallback: string): string {
  if (answer.ok || answer.expired) return t.t(fallback)
  return answer.offline ? t.t(SIGN_UP_OFFLINE) : answer.error || t.t(fallback)
}

/**
 * Wires `SignUpCodeScreen`: reads back the sign-up that waits for its code, so a reload
 * stays on the step, and answers it. The right code for a new address reloads onto the page the
 * person asked for, as sign-in does; for an address an account uses, the page says so and hands
 * the address to sign-in or the reset page in memory.
 */
export function SignUpCodeView() {
  const [, navigate] = useLocation()
  const next = readNext(useQuery(), homePath(notesOn()))
  const t = useAppText()
  const [pending, setPending] = useState<WaitingPasswordSignUp | null | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [exists, setExists] = useState<ExistingAccountAnswer | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  // The last code sent, by the sign-up form or here: a new one waits a minute after it, also
  // across a reload.
  const [sent, setSent] = useState<SentCode | null>(() => readSentCode(`sign-up`))
  const session = sessionState.value
  // A guest has a session but no sign-in method yet: the code step keeps that account.
  const guest = isGuestSession(session.user)
  const isSignedIn = useApprovalReturn(
    next,
    session.user !== null && !session.isMfaRequired && !guest,
  )

  const shown = useRef(true)
  // A failed read leaves the kept code alone: the sign-up may still wait for it.
  const load = async () => {
    setLoading(true)
    const answer = await readWaitingSignUp()
    if (!shown.current) return
    setLoading(false)
    if (!answer.ok) {
      setLoadError(failure(t, answer, SIGN_UP_OFFLINE))
      return
    }
    const found = answer.pending
    setPending(found)
    if (found) setSent((kept) => sentCodeFor(kept, found.email))
    else forgetSentCode(`sign-up`)
  }

  useEffect(() => {
    void load()
    return () => {
      shown.current = false
    }
  }, [])

  const submit = async (code: string) => {
    setError(null)
    setBusy(true)
    const answer = await verifySignUp(code, invitationTokenOf(next))
    setBusy(false)
    if (answer.ok) {
      forgetSentCode(`sign-up`)
      // A guest keeping the account goes back to `/keep`, which says so; anyone else reloads in, as
      // everyone does onto an app's approval, which is no page of this app's.
      if (guest && !isApprovalPath(next)) navigate(next ?? GUEST_PATHS.keep, { replace: true })
      else {
        const joined = signUpMode.value === `invite` || answer.invitationAccepted === true
        location.href = afterSignUp(next, joined)
      }
      return
    }
    if ("guestTaken" in answer) {
      navigate(withNext(GUEST_PATHS.keepTaken, approvalIn(next)), { replace: true })
      return
    }
    if ("accountExists" in answer) {
      setExists(answer.accountExists)
      return
    }
    if (answer.expired) {
      setPending(null)
      return
    }
    setError(failure(t, answer, SIGN_UP_CODE_FAILURE))
  }

  const resend = async () => {
    setResendError(null)
    setResending(true)
    const answer = await resendSignUpCode()
    // `readyAt` moves in the same render that ends `resending`, so the step says the code went.
    if (answer.ok && pending) {
      const kept = { email: pending.email, sentAt: Date.now() }
      rememberSentCode(kept, `sign-up`)
      setSent(kept)
    }
    setResending(false)
    if (answer.ok) {
      // The step leaves a complaint about the old code to its caller: a new code clears it.
      setError(null)
      return
    }
    if (answer.expired) setPending(null)
    else setResendError(failure(t, answer, `SignUpCodeScreen.resendFailed`))
  }

  // A retry must not tell /keep that verification succeeded.
  const back = guest && next?.startsWith(`${GUEST_PATHS.keep}?`)
    ? readNext(new URLSearchParams(next.slice(GUEST_PATHS.keep.length)), homePath(notesOn()))
    : next
  const startAgain = withNext(guest ? GUEST_PATHS.keep : SCREEN_PATHS.signUp, back)

  const differentAddress = async () => {
    if (pending && !guest) handOffAddress(pending.email)
    forgetSentCode(`sign-up`)
    await cancelPasswordSignUp()
    navigate(startAgain)
  }

  const handTo = (path: string) => () => {
    if (exists) handOffAddress(exists.email)
    navigate(withNext(path, next))
  }

  return (
    <SignUpCodeScreen
      isSignedIn={isSignedIn}
      pending={pending}
      loadError={loadError}
      loading={loading}
      onRetry={() => void load()}
      exists={exists}
      minutes={SIGN_UP_CODE_MINUTES}
      busy={busy}
      error={error}
      resending={resending}
      resendError={resendError}
      readyAt={readyAtOf(sent)}
      onSubmit={(code) => void submit(code)}
      onResend={() => void resend()}
      onDifferentAddress={() => void differentAddress()}
      startAgain={startAgain}
      onSignInInstead={handTo(SCREEN_PATHS.signIn)}
      onForgotPassword={handTo(SCREEN_PATHS.forgotPassword)}
      next={next}
      navigate={(href) => {
        if (!guest && href === startAgain) handOffAddress(``)
        navigate(href)
      }}
      onProviderStart={appSignInAvailable()
        ? (provider) => void startAppSignIn(provider, next)
        : undefined}
    />
  )
}
