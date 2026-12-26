import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { useQuery } from "../state/query.ts"
import type { PendingSignUp } from "@domain/identity"
import { AUTH_PATHS } from "@ui/auth/auth-screen.tsx"
import { CONFIRM_SIGN_UP_FAILURE, ConfirmSignUpScreen } from "@ui/auth/confirm-sign-up-screen.tsx"
import {
  afterSignUp,
  homePath,
  invitationTokenOf,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "@ui/shell/progressive.tsx"
import { signUpMode } from "../state/demo.ts"
import { useAppText } from "@ui/shell/i18n.ts"
import { confirmProviderSignUp } from "../state/auth.ts"
import { cancelSignUp, readPendingSignUp } from "../state/sign-in-methods.ts"
import { notesOn } from "../modules.ts"

/**
 * Wires `ConfirmSignUpScreen`: reads the provider sign-up that waits, and answers it. Going back
 * forgets it and opens sign-in; creating the account reloads onto the app's home, as sign-up does,
 * or onto the page the sign-in was started for (`?next=`), such as an invitation.
 */
export function ConfirmSignUpView() {
  const [, navigate] = useLocation()
  const next = readNext(useQuery(), homePath(notesOn()))
  const t = useAppText()
  const [pending, setPending] = useState<PendingSignUp | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let shown = true
    void readPendingSignUp().then((found) => shown && setPending(found))
    return () => {
      shown = false
    }
  }, [])

  const back = async () => {
    setBusy(true)
    await cancelSignUp()
    setBusy(false)
    navigate(withNext(SCREEN_PATHS.signIn, next))
  }

  const create = async () => {
    setError(null)
    setBusy(true)
    const result = await confirmProviderSignUp(invitationTokenOf(next)).catch(() => ({
      ok: false,
      mfaRequired: false,
      error: undefined,
      invitationAccepted: undefined,
    }))
    setBusy(false)
    if (!result.ok) {
      setError(result.error || t.t(CONFIRM_SIGN_UP_FAILURE))
      return
    }
    // Once the account joined, the invitation is used up: the second factor's page then opens the
    // home, not the invitation's.
    const after = afterSignUp(
      next,
      signUpMode.value === `invite` || result.invitationAccepted === true,
    )
    location.href = result.mfaRequired ? withNext(AUTH_PATHS["one-time-code"], after) : after
  }

  return (
    <ConfirmSignUpScreen
      pending={pending}
      busy={busy}
      error={error}
      onBack={() => void back()}
      onCreate={() => void create()}
      next={next}
      navigate={navigate}
    />
  )
}
