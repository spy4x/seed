import type { JSX } from "preact"
import { useSignal } from "@preact/signals"
import { useLocation, useSearch } from "wouter-preact"
import { SupportViewNotice } from "@ui/auth/support-view.tsx"
import { leaveSupportView } from "../state/auth.ts"
import { emailStore } from "../state/email.ts"
import { sessionState, type SessionUser } from "../state/session.ts"
import { signOutRedirect } from "./sign-in-gate.ts"

/**
 * The open support view: its banner and the one way out, which the banner and both "Sign out"
 * entries run. `null` in an ordinary session. Leaving drops nothing of the person's, so it asks
 * about no unsaved text, guest account or unsent change.
 */
export function useSupportView(
  user: SessionUser,
): { leave: () => void; banner: JSX.Element } | null {
  const [location, navigate] = useLocation()
  const search = useSearch()
  const pending = useSignal(false)
  const failed = useSignal(false)
  const view = sessionState.value.viewAs
  if (!view) return null

  function goToSignIn() {
    const target = signOutRedirect(location, search)
    if (target) navigate(target, { replace: true })
  }

  async function leave() {
    if (pending.value) return
    pending.value = true
    failed.value = false
    const left = await leaveSupportView(goToSignIn)
    pending.value = false
    if (left) return
    const now = sessionState.value
    if (!now.user) return goToSignIn()
    // Another tab may have opened another view meanwhile: nothing failed for that one.
    failed.value = now.user.id === user.id && now.viewAs?.operatorId === view!.operatorId
  }

  return {
    leave: () => void leave(),
    banner: (
      <SupportViewNotice
        person={{
          id: user.id,
          name: [user.firstName, user.lastName].filter(Boolean).join(` `),
          email: emailStore.status.value?.email ?? null,
        }}
        operator={{ id: view.operatorId, name: view.operatorName }}
        pending={pending.value}
        failed={failed.value}
        onLeave={() => void leave()}
      />
    ),
  }
}
