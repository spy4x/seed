import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { Stack } from "@spy4x/preact-ui/layout"
import { useFocusOnChange } from "@spy4x/preact-ui/use-focus-on-change"
import { AuthCard } from "../auth/auth-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FormError, Outcome } from "./subscribe-screen.tsx"

/**
 * Where an e-mail's unsubscribe page stands: it `ask`s first, since a mail scanner opens links and
 * must not turn anything off; `done` once the e-mail is off; `not-recognised` for a link the API
 * refuses; `unavailable` when the API or the network failed, which a retry may fix.
 */
export type EmailUnsubscribeState = "ask" | "done" | "not-recognised" | "unavailable"

/**
 * The i18n keys of one unsubscribe page's ten words, passed to `t.t`. Each page names its own, such
 * as `DigestUnsubscribe.title`, so every catalog holds its words.
 */
export interface UnsubscribeText {
  title: string
  question: string
  submit: string
  unsubscribing: string
  unavailable: string
  doneTitle: string
  doneText: string
  invalidTitle: string
  invalidText: string
  settings: string
}

export interface EmailUnsubscribeScreenProps {
  state: EmailUnsubscribeState
  pending: boolean
  onSubmit?: () => void
  navigate?: Navigate
  text: UnsubscribeText
  /** The `data-e2e` prefix: the page is `${e2e}`, its parts `${e2e}-done` and so on. */
  e2e: string
  /** Where the done state's link goes; with none, the done state has no link. */
  settingsHref?: string
}

/** The page an e-mail's unsubscribe link opens: one click turns that kind of e-mail off. */
export function EmailUnsubscribeScreen(
  { state, pending, onSubmit, navigate, text, e2e, settingsHref }: EmailUnsubscribeScreenProps,
): JSX.Element {
  const t = useAppText()
  const status = useFocusOnChange<HTMLParagraphElement>(state)
  if (state === "done") {
    return (
      <Outcome
        title={t.t(text.doneTitle)}
        text={t.t(text.doneText)}
        link={settingsHref ? { href: settingsHref, label: t.t(text.settings) } : undefined}
        navigate={navigate}
        statusRef={status}
        e2e={`${e2e}-done`}
      />
    )
  }
  if (state === "not-recognised") {
    return (
      <Outcome
        title={t.t(text.invalidTitle)}
        text={t.t(text.invalidText)}
        statusRef={status}
        e2e={`${e2e}-not-recognised`}
      />
    )
  }
  return (
    <AuthCard title={t.t(text.title)} description={t.t(text.question)} e2e={e2e}>
      <ScreenForm pending={pending} onSubmit={onSubmit}>
        <Stack>
          <FormError
            error={state === "unavailable" ? t.t(text.unavailable) : null}
            e2e={`${e2e}-unavailable`}
          />
          <Button
            type="submit"
            data-e2e={`${e2e}-submit`}
            busy={pending}
            busyLabel={t.t(text.unsubscribing)}
          >
            {t.t(text.submit)}
          </Button>
        </Stack>
      </ScreenForm>
    </AuthCard>
  )
}
