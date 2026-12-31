import { useEffect, useLayoutEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { API_TOKEN_OFFLINE, ApiTokenNewScreen } from "@ui/tokens/api-token-new-screen.tsx"
import { profilePath } from "@ui/shell/progressive.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { demoMode, demoSignUpUrl, siteOrigin } from "../state/demo.ts"
import { apiDocsHref } from "./api-docs-href.ts"
import { apiTokensHttp, type ApiTokensStore, createApiTokensStore } from "../state/api-tokens.ts"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { isSpaPath } from "./spa-paths.ts"
import { notesOn } from "../modules.ts"
import { GuestRefusalDialog } from "@ui/profile/guest-profile.tsx"
import { isGuestSession } from "../state/guest.ts"

const network = createOnlineStatus()

/**
 * Wires `/tokens/new` to a token store of its own, made when the page opens and dropped when it
 * closes: the new token's secret lives only there, never in the address, the history, a log or a
 * store that outlives the page. Done forgets the secret before it goes back to the profile. Leaving
 * earlier asks first: with the form filled in, "Discard your changes?"; with the secret on screen,
 * "Leave without copying?". Switching the selected group in the shell does not leave: the page,
 * its form (which has a group field of its own) and the secret stay.
 */
export function ApiTokenNewView(
  { store: given }: { store?: ApiTokensStore } = {},
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const [store] = useState(() => given ?? createApiTokensStore(apiTokensHttp))
  useEffect(() => network.watch(), [])
  // The form opens empty; once the groups are known, for the first of them.
  const groups = groupsStore.groups.value
  const known = !(groupsStore.loading.value && groups.length === 0)
  const firstGroup = groups[0]?.id ?? ""
  // Before the browser delivers input, or the reset wipes what was typed as the page opened.
  useLayoutEffect(() => store.startCreate(firstGroup), [])
  useEffect(() => {
    if (firstGroup && store.values.value.groupId === "") store.setValue("groupId", firstGroup)
  }, [firstGroup])

  const offline = !network.online.value
  // A submit while offline sends nothing and says why under the form, in the notice's words.
  const [refusedOffline, setRefusedOffline] = useState(false)
  const created = store.created.value
  const values = store.values.value
  const filledIn = values.name.trim() !== "" || values.password !== ""
  const errors = store.errors.value

  const done = () => {
    store.dismissSecret()
    navigate(profilePath("api-tokens"))
  }

  // A guest has no password to confirm a token with: the refusal shows at once.
  if (isGuestSession()) {
    return (
      <GuestRefusalDialog
        demo={demoMode.value}
        signUpUrl={demoSignUpUrl.value}
        action="api-token"
        navigate={navigate}
        onClose={() => navigate(profilePath("api-tokens"), { replace: true })}
      />
    )
  }

  return (
    <>
      <ApiTokenNewScreen
        groups={known ? groups.map((group) => ({ id: group.id, name: group.name })) : null}
        values={values}
        onValueChange={store.setValue}
        errors={{
          name: errors.name,
          password: errors.password,
          form: refusedOffline && offline ? API_TOKEN_OFFLINE : errors.form,
        }}
        pending={store.pending.value.create}
        created={created}
        offline={offline}
        onCreate={() => {
          setRefusedOffline(offline)
          if (offline) return
          // The page itself says the token exists: its heading becomes "Copy your token".
          void store.create()
        }}
        onDone={done}
        navigate={navigate}
        docsHref={apiDocsHref(siteOrigin.value, notesOn())}
      />
      <UnsavedGuard
        when={created !== null || filledIn}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={created
          ? {
            title: t.t(`ApiTokenNewView.leaveTitle`),
            message: t.t(`ApiTokenNewView.leaveMessage`),
            leave: t.t(`ApiTokenNewView.leave`),
            stay: t.t(`ApiTokenNewView.stay`),
          }
          : {
            title: t.t(`ApiTokenNewView.discardTitle`),
            message: t.t(`ApiTokenNewView.discardMessage`),
            leave: t.t(`ApiTokenNewView.discard`),
            stay: t.t(`ApiTokenNewView.keepEditing`),
          }}
        onDiscard={() => store.dismissSecret()}
      />
    </>
  )
}
