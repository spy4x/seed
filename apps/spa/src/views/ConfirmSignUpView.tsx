import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import type { PendingSignUp } from "@domain/identity"
import { AUTH_PATHS } from "@ui/auth-screen.tsx"
import { CONFIRM_SIGN_UP_FAILURE, ConfirmSignUpScreen } from "@ui/confirm-sign-up-screen.tsx"
import { afterSignUp, invitationTokenOf, SCREEN_PATHS, withNext } from "@ui/progressive.tsx"
import { signUpMode } from "../state/demo.ts"
import { useAppText } from "@ui/i18n.ts"
import { confirmProviderSignUp } from "../state/auth.ts"
import { readInvitationNext } from "../state/invitation-next.ts"
import { cancelSignUp, readPendingSignUp } from "../state/sign-in-methods.ts"

/**
 * Wires `ConfirmSignUpScreen`: reads the provider sign-up that waits, and answers it. Going back
 * forgets it and opens sign-in; creating the account reloads onto the app's home, as sign-up does,
 * or onto the invitation the person came from.
 */
export function ConfirmSignUpView() {
  const [, navigate] = useLocation()
  const t = useAppText()
  const [pending, setPending] = useState<PendingSignUp | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The invitation the sign-in or sign-up page was opened for: the account joins its group and
  // opens its page. The API's redirect here carries no `next`.
  const [next] = useState(readInvitationNext)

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
    }))
    setBusy(false)
    if (!result.ok) {
      setError(result.error || t.t(CONFIRM_SIGN_UP_FAILURE))
      return
    }
    // On an invite-only server the invitation is used up once the account exists: the second
    // factor's page then opens the home, not the invitation's.
    const after = afterSignUp(next, signUpMode.value === `invite`)
    location.href = result.mfaRequired ? withNext(AUTH_PATHS["one-time-code"], after) : after
  }

  return (
    <ConfirmSignUpScreen
      pending={pending}
      busy={busy}
      error={error}
      onBack={() => void back()}
      onCreate={() => void create()}
      navigate={navigate}
    />
  )
}
