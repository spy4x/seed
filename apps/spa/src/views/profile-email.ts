import { useState } from "preact/hooks"
import { emailToVerify } from "@domain/identity"
import {
  EMAIL_FAILURES,
  type EmailChangeProps,
  type EmailMessages,
  type EmailValues,
} from "@ui/profile/email-screen.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { type Navigate, profilePath } from "@ui/shell/progressive.tsx"
import { emailStore } from "../state/email.ts"
import { toasts } from "../state/toasts.ts"

const NO_EMAIL_VALUES: EmailValues = { code: ``, email: ``, password: `` }
const NO_EMAIL_MESSAGES: EmailMessages = { verify: null, send: null, change: null }

/**
 * State and handlers for the profile page's e-mail verification and change dialog, wired to
 * `emailStore` and toast notifications.
 */
export function useProfileEmail(
  { hasProviderProof, navigate }: { hasProviderProof: boolean; navigate: Navigate },
): EmailChangeProps {
  const t = useAppText()
  const [values, setValues] = useState(NO_EMAIL_VALUES)
  const [errors, setErrors] = useState(NO_EMAIL_MESSAGES)
  const [sendNotice, setSendNotice] = useState<string | null>(null)
  const [pending, setPending] = useState({ verify: false, send: false, change: false })

  /** Runs one e-mail form's call: clears its message, marks it busy, then shows what came back. */
  const runEmail = async (
    form: keyof EmailMessages,
    call: () => ReturnType<typeof emailStore.send>,
    onDone: (message: string) => void,
  ) => {
    setErrors((current) => ({ ...current, [form]: null }))
    setPending((current) => ({ ...current, [form]: true }))
    const outcome = await call()
    setPending((current) => ({ ...current, [form]: false }))
    if (!outcome.ok) {
      setErrors((current) => ({
        ...current,
        [form]: outcome.error || t.t(EMAIL_FAILURES[form]),
      }))
      return
    }
    onDone(outcome.message)
  }

  return {
    values,
    onValueChange: (field, value) => setValues((current) => ({ ...current, [field]: value })),
    errors,
    notices: { send: sendNotice },
    pending,
    onVerify: () =>
      void runEmail(`verify`, () => emailStore.verify(values.code), () => {
        setValues(NO_EMAIL_VALUES)
        setSendNotice(null)
        toasts.success({
          title: t.t(`ProfileView.emailVerified`),
          body: t.t(`ProfileView.emailVerifiedBody`),
          dataE2E: `email-verified`,
          // An account with no password came here from Set a password, which says to come back.
          action: hasProviderProof
            ? {
              label: t.t(`ProfileSecurity.setButton`),
              onAction: () => navigate(profilePath(`security`)),
              dataE2E: `email-verified-set-password`,
            }
            : undefined,
        })
      }),
    onSend: () =>
      void runEmail(
        `send`,
        () => emailStore.send(),
        // Message in the screen's words with the address the code went to: the API's message is
        // English only.
        () => {
          const status = emailStore.status.value
          setSendNotice((status && emailToVerify(status)) ?? ``)
        },
      ),
    onChange: () =>
      void runEmail(
        `change`,
        () => emailStore.change(values.email, hasProviderProof ? undefined : values.password),
        () => {
          setValues(NO_EMAIL_VALUES)
          setSendNotice(null)
        },
      ),
    onClose: () => {
      setValues(NO_EMAIL_VALUES)
      setErrors(NO_EMAIL_MESSAGES)
      setSendNotice(null)
    },
  }
}
