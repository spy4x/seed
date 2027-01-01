import { useEffect, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { copyToClipboard } from "@spy4x/platform/browser/clipboard"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import type { AppCredentialsCreateResponse } from "@domain/api-tokens"
import { APP_CREDENTIALS_MESSAGES } from "@ui/tokens/app-credentials.tsx"
import { AppNewScreen, type AppNewScreenProps } from "@ui/tokens/app-new-screen.tsx"
import { pageTitle } from "@ui/shell/brand.ts"
import { GuestRefusalDialog } from "@ui/profile/guest-profile.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { profilePath } from "@ui/shell/progressive.tsx"
import { providerProofOf } from "@ui/auth/provider-proof.tsx"
import { localReads, notesOn } from "../modules.ts"
import {
  appCredentialsHttp,
  type AppCredentialsStore,
  createAppCredentialsStore,
} from "../state/app-credentials.ts"
import { demoMode, demoSignUpUrl, siteOrigin } from "../state/demo.ts"
import { groupsStore } from "../state/groups.ts"
import { isGuestSession } from "../state/guest.ts"
import { leaveGuard } from "../state/leave.ts"
import { createSignInMethodsStore, type SignInMethodsHttp } from "../state/sign-in-methods.ts"
import { apiDocsHref } from "./api-docs-href.ts"
import { isSpaPath } from "./spa-paths.ts"

const network = createOnlineStatus()

/**
 * Wires `/apps/new` to a credentials store of its own. The new Client secret lives only in this
 * component's state, so it is gone when the page closes. Leaving asks first while the form is
 * filled in, and while the secret is on screen and was never copied.
 */
export function AppNewView(
  { store: given, methods: http, copy = copyToClipboard }: {
    store?: AppCredentialsStore
    methods?: SignInMethodsHttp
    copy?: AppNewScreenProps[`copy`]
  } = {},
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const [store] = useState(() => given ?? createAppCredentialsStore(appCredentialsHttp, localReads))
  const [methods] = useState(() => createSignInMethodsStore(http))
  const [created, setCreated] = useState<AppCredentialsCreateResponse | null>(null)
  const [secretCopied, setSecretCopied] = useState(false)
  // From the submit until `created` is set: the store empties the form a moment earlier.
  const [submitting, setSubmitting] = useState(false)
  // A submit while offline sends nothing and says why under the form, in the notice's words.
  const [refusedOffline, setRefusedOffline] = useState(false)
  const guest = isGuestSession()
  useEffect(() => network.watch(), [])
  useEffect(() => methods.dispose, [])
  useEffect(() => {
    if (!guest) void methods.load()
  }, [guest])
  // The page's new heading names the tab too; the next page's own title replaces it.
  useEffect(() => {
    if (created) document.title = pageTitle(t.t(`AppNewScreen.copyTitle`))
  }, [created, t])

  // A guest has no password to confirm credentials with: the refusal shows at once.
  if (guest) {
    return (
      <GuestRefusalDialog
        demo={demoMode.value}
        signUpUrl={demoSignUpUrl.value}
        action="api-token"
        navigate={navigate}
        onClose={() => navigate(profilePath(`api-tokens`), { replace: true })}
      />
    )
  }

  const offline = !network.online.value
  const groups = groupsStore.groups.value
  const known = methods.methods.value
  const access = groups.length === 0
    ? groupsStore.loading.value ? `loading` : `noGroup`
    : known === null
    // Methods that cannot be read hide nothing: the API refuses an account without a password.
    ? methods.loadError.value === null ? `loading` : `ready`
    : providerProofOf(known, false, methods.emailLink.value)
    ? `noPassword`
    : `ready`
  const values = store.values.value
  const errors = store.errors.value
  const filledIn = Object.values(values).some((value) => value.trim() !== ``)
  const docs = apiDocsHref(siteOrigin.value, notesOn())

  return (
    <>
      <AppNewScreen
        // The proxy serves the app and its API from one address.
        address={`${location.origin}/api/v1/mcp`}
        access={access}
        values={values}
        onValueChange={store.setValue}
        errors={refusedOffline && offline
          ? { ...errors, form: APP_CREDENTIALS_MESSAGES.offline }
          : errors}
        pending={store.creating.value}
        created={created}
        offline={offline}
        onCreate={() => {
          setRefusedOffline(offline)
          if (offline) return
          // The page itself says they exist: its heading becomes "Copy your credentials".
          setSubmitting(true)
          void store.create().then((answer) => {
            setCreated(answer)
          }).finally(() => setSubmitting(false))
        }}
        onSecretCopied={() => setSecretCopied(true)}
        onDone={() => leaveGuard.navigate(() => navigate(profilePath(`api-tokens`)))}
        copy={copy}
        navigate={navigate}
        docsHref={docs && `${docs}#credentials-for-an-app`}
      />
      <UnsavedGuard
        when={created ? !secretCopied : filledIn || submitting}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={created
          ? {
            title: t.t(`ApiTokenNewView.leaveTitle`),
            message: t.t(`AppNewView.leaveMessage`),
            leave: t.t(`ApiTokenNewView.leave`),
            stay: t.t(`ApiTokenNewView.stay`),
          }
          : submitting
          ? {
            title: t.t(`AppNewView.creatingTitle`),
            message: t.t(`AppNewView.creatingMessage`),
            leave: t.t(`ApiTokenNewView.leave`),
            stay: t.t(`ApiTokenNewView.stay`),
          }
          : {
            title: t.t(`ApiTokenNewView.discardTitle`),
            message: t.t(`AppNewView.discardMessage`),
            leave: t.t(`ApiTokenNewView.discard`),
            stay: t.t(`ApiTokenNewView.keepEditing`),
          }}
      />
    </>
  )
}
