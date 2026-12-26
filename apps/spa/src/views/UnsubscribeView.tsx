import { useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import {
  EmailUnsubscribeScreen,
  type EmailUnsubscribeScreenProps,
  type EmailUnsubscribeState,
} from "@ui/newsletter/unsubscribe-screen.tsx"
import type { createUnsubscribeApi } from "../state/unsubscribe.ts"
import { useNoReferrer } from "./SubscribeViews.tsx"

/**
 * Wires `EmailUnsubscribeScreen` to an e-mail link's token, for the `api` of that kind of e-mail.
 * Nothing is posted until the person submits, its requests send no Referer, and once the e-mail is
 * off the token leaves the address bar and history.
 */
export function EmailUnsubscribeView(
  { api, text, e2e, settingsHref }: {
    api: ReturnType<typeof createUnsubscribeApi>
  } & Pick<EmailUnsubscribeScreenProps, `text` | `e2e` | `settingsHref`>,
) {
  const [, navigate] = useLocation()
  useNoReferrer()
  const [token] = useState(() => new URLSearchParams(location.search).get(`token`) ?? ``)
  const [state, setState] = useState<EmailUnsubscribeState>(
    api.usable(token) ? `ask` : `not-recognised`,
  )
  const [pending, setPending] = useState(false)
  const submit = async () => {
    setPending(true)
    const result = await api.unsubscribe(token)
    setPending(false)
    setState(result)
    if (result === `done`) navigate(location.pathname, { replace: true })
  }
  return (
    <EmailUnsubscribeScreen
      state={state}
      pending={pending}
      onSubmit={submit}
      navigate={navigate}
      text={text}
      e2e={e2e}
      settingsHref={settingsHref}
    />
  )
}
