import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { Stack } from "@spy4x/preact-ui/layout"
import { useFocusOnChange } from "@spy4x/preact-ui/use-focus-on-change"
import { AuthCard } from "./auth-screen.tsx"
import { useAppText } from "./i18n.ts"
import { type Navigate, profilePath, ScreenForm } from "./progressive.tsx"
import { FormError, Outcome } from "./subscribe-screen.tsx"

/**
 * Where the weekly digest's unsubscribe page stands: it `ask`s first, since a mail scanner opens
 * links and must not turn anything off; `done` once the digest is off; `not-recognised` for a link
 * the API refuses; `unavailable` when the API or the network failed, which a retry may fix.
 */
export type DigestUnsubscribeState = "ask" | "done" | "not-recognised" | "unavailable"

export interface DigestUnsubscribeScreenProps {
  state: DigestUnsubscribeState
  pending: boolean
  onSubmit?: () => void
  navigate?: Navigate
}

/** The page the digest's unsubscribe link opens: one click turns the weekly digest e-mail off. */
export function DigestUnsubscribeScreen(
  { state, pending, onSubmit, navigate }: DigestUnsubscribeScreenProps,
): JSX.Element {
  const t = useAppText()
  const status = useFocusOnChange<HTMLParagraphElement>(state)
  if (state === "done") {
    return (
      <Outcome
        title={t.t(`DigestUnsubscribe.doneTitle`)}
        text={t.t(`DigestUnsubscribe.doneText`)}
        link={{ href: profilePath(`notifications`), label: t.t(`DigestUnsubscribe.settings`) }}
        navigate={navigate}
        statusRef={status}
        e2e="digest-unsubscribe-done"
      />
    )
  }
  if (state === "not-recognised") {
    return (
      <Outcome
        title={t.t(`DigestUnsubscribe.invalidTitle`)}
        text={t.t(`DigestUnsubscribe.invalidText`)}
        statusRef={status}
        e2e="digest-unsubscribe-not-recognised"
      />
    )
  }
  return (
    <AuthCard
      title={t.t(`DigestUnsubscribe.title`)}
      description={t.t(`DigestUnsubscribe.question`)}
      e2e="digest-unsubscribe"
    >
      <ScreenForm pending={pending} onSubmit={onSubmit}>
        <Stack>
          <FormError
            error={state === "unavailable" ? t.t(`DigestUnsubscribe.unavailable`) : null}
            e2e="digest-unsubscribe-unavailable"
          />
          <Button
            type="submit"
            data-e2e="digest-unsubscribe-submit"
            busy={pending}
            busyLabel={t.t(`DigestUnsubscribe.unsubscribing`)}
          >
            {t.t(`DigestUnsubscribe.submit`)}
          </Button>
        </Stack>
      </ScreenForm>
    </AuthCard>
  )
}
