import { useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import {
  DigestUnsubscribeScreen,
  type DigestUnsubscribeState,
} from "@ui/digest-unsubscribe-screen.tsx"
import { digestTokenUsable, weeklyDigestApi } from "../state/weekly-digest.ts"

/**
 * Wires `DigestUnsubscribeScreen` to the digest link's token. Nothing is posted until the person
 * submits, and once the digest is off the token leaves the address bar and history.
 */
export function DigestUnsubscribeView() {
  const [, navigate] = useLocation()
  const [token] = useState(() => new URLSearchParams(location.search).get(`token`) ?? ``)
  const [state, setState] = useState<DigestUnsubscribeState>(
    digestTokenUsable(token) ? `ask` : `not-recognised`,
  )
  const [pending, setPending] = useState(false)
  const submit = async () => {
    setPending(true)
    const result = await weeklyDigestApi.unsubscribe(token)
    setPending(false)
    setState(result)
    if (result === `done`) navigate(location.pathname, { replace: true })
  }
  return (
    <DigestUnsubscribeScreen
      state={state}
      pending={pending}
      onSubmit={submit}
      navigate={navigate}
    />
  )
}
