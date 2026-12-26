import { useState } from "preact/hooks"
import { accountDeleteSchema, type AccountDeletionBlocker, UserMFAStatus } from "@domain/identity"
import type {
  AccountDeleteErrors,
  AccountDeleteProps,
  AccountDeleteValues,
} from "@ui/profile/account-delete.tsx"
import type { GuestAccountDeleteProps } from "@ui/profile/guest-profile.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { type Message, messageText } from "@ui/shell/message.ts"
import { SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { filesOn } from "../modules.ts"
import { deleteAccount, readAccountDeletionBlockers } from "../state/auth.ts"
import { deleteGuestAccount, isGuestSession } from "../state/guest.ts"
import { preferencesState } from "../state/preferences.ts"
import type { SessionUser } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"
import { PROFILE_CODE_MISSING, refusedFields } from "./profile-validation.ts"

const NO_DELETE_VALUES: AccountDeleteValues = { password: ``, otp: `` }
const NO_DELETE_ERRORS: AccountDeleteErrors = { form: null }

/** The deletion props wired to `ProfileScreen` for regular and guest accounts. */
export interface ProfileDeletionProps {
  accountDeletion: Omit<AccountDeleteProps, "twoFactor" | "navigate" | "providerProof">
  guest: GuestAccountDeleteProps | undefined
}

/**
 * State and handlers for the Danger Zone's account deletion and guest deletion dialogs on the
 * profile page.
 */
export function useProfileDeletion({
  user,
  hasProviderProof,
  onProviderProofStale,
  navigate,
}: {
  user: SessionUser | null
  hasProviderProof: boolean
  onProviderProofStale: () => void
  navigate: (to: string, options?: { replace?: boolean }) => void
}): ProfileDeletionProps {
  const t = useAppText()
  const [values, setValues] = useState(NO_DELETE_VALUES)
  const [errors, setErrors] = useState(NO_DELETE_ERRORS)
  const [busy, setBusy] = useState(false)
  const [blockers, setBlockers] = useState<AccountDeletionBlocker[] | null>(null)
  const [guestError, setGuestError] = useState<Message | null>(null)

  /** Reads the groups that stop the deletion; a failed read shows the form, which checks again. */
  const loadBlockers = async () => {
    setBlockers(null)
    const result = await readAccountDeletionBlockers()
    setBlockers(result.ok ? result.blockers : [])
    if (!result.ok) setErrors({ form: result.error })
  }

  const submitDelete = async () => {
    const twoFactor = user?.mfa === UserMFAStatus.CONFIGURED
    const { otp } = values
    // An account with no password sends none: its provider sign-in a moment ago confirms it.
    const password = hasProviderProof ? undefined : values.password
    // Left out, not `undefined`: the schema takes a missing password and refuses an empty one.
    const problems = refusedFields(t, accountDeleteSchema, {
      ...(password === undefined ? {} : { password }),
      ...(twoFactor && otp !== `` ? { otp } : {}),
    })
    const otpMissing = twoFactor && otp === ``
    if (problems || otpMissing) {
      setErrors({
        form: null,
        password: problems?.password,
        otp: otpMissing ? t.t(PROFILE_CODE_MISSING) : problems?.otp,
      })
      return
    }
    setErrors(NO_DELETE_ERRORS)
    setBusy(true)
    // Signed out on this page for signed-in people, the app would send the person to sign-in with
    // this page as next: the page moves to sign-in first.
    const leave = () => navigate(SCREEN_PATHS.signIn, { replace: true })
    let result
    try {
      result = await deleteAccount(password, twoFactor ? otp : undefined, leave)
    } finally {
      setBusy(false)
    }
    if (!result.ok) {
      if (result.blocked) await loadBlockers()
      else {
        setErrors({ form: result.error })
        // A refusal may mean the provider sign-in is no longer recent: the dialog then says so.
        if (hasProviderProof) onProviderProofStale()
      }
      return
    }
    toasts.success({
      title: t.t(`ProfileView.accountDeleted`),
      body: t.t(`ProfileView.accountDeletedBody`, {
        day: preferencesState.format.value.date(result.deleteAfter, `long`),
      }),
      dataE2E: `account-deleted`,
    })
  }

  const submitGuestDelete = async (confirm: string) => {
    setGuestError(null)
    setBusy(true)
    const result = await deleteGuestAccount(confirm)
    setBusy(false)
    if (!result.ok) return setGuestError(result.error)
    navigate(SCREEN_PATHS.signUp, { replace: true })
    toasts.success({
      title: t.t(`ProfileView.guestDeleted`),
      body: t.t(`ProfileView.guestDeletedBody`),
      dataE2E: `guest-deleted`,
    })
  }

  return {
    guest: isGuestSession(user)
      ? {
        pending: busy,
        error: messageText(t, guestError),
        onDelete: (confirm) => void submitGuestDelete(confirm),
      }
      : undefined,
    accountDeletion: {
      blockers,
      values,
      onValueChange: (field, value) => setValues((current) => ({ ...current, [field]: value })),
      errors,
      pending: busy,
      onOpen: () => void loadBlockers(),
      onCancel: () => {
        setValues(NO_DELETE_VALUES)
        setErrors(NO_DELETE_ERRORS)
      },
      onDelete: () => void submitDelete(),
      exportLink: filesOn(),
    },
  }
}
