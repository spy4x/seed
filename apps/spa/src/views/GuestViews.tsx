import { useEffect, useRef, useState } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { useQuery } from "../state/query.ts"
import { supportsPasskeys } from "@spy4x/platform/browser/passkey"
import {
  type GuestSwitchState,
  OAUTH_NOTICE_PARAM,
  OAUTH_PROVIDER_NAMES,
  oauthNotice,
  type OAuthProviderId,
} from "@domain/identity"
import {
  GUEST_PATHS,
  GuestTakenScreen,
  type GuestTakenScreenProps,
  type KeepMethod,
  KeepScreen,
  TryScreen,
  type TryState,
} from "@ui/auth/guest-screens.tsx"
import {
  checkedNext,
  homePath,
  isApprovalPath,
  readNext,
  SCREEN_PATHS,
  withNext,
} from "@ui/shell/progressive.tsx"
import { type Message, messageText, OAUTH_NOTICE_KEYS } from "@ui/shell/message.ts"
import { useAppText } from "@ui/shell/i18n.ts"
import { SIGN_UP_OFFLINE } from "@ui/auth/sign-up-code-screen.tsx"
import { track } from "../analytics.ts"
import { bootstrapSession, signUp } from "../state/auth.ts"
import {
  cancelGuestSwitch,
  isGuestSession,
  readGuestSwitch,
  rememberKeep,
  startGuest,
  switchFromGuest,
  takeKeep,
} from "../state/guest.ts"
import { createSignInMethodsStore, listProviders } from "../state/sign-in-methods.ts"
import { configUnavailable, demoMode } from "../state/demo.ts"
import { sessionState } from "../state/session.ts"
import { rememberSentCode } from "../state/sign-in-code.ts"
import { checkGuestQueue, notesOn, recallUser } from "../modules.ts"
import { refusedInView } from "./view-only.ts"

/** Where a new guest lands: the notes, where the starter note waits, or the overview without them. */
const guestHome = () => homePath(notesOn())

/**
 * `/try` needs the config before starting a guest, so the public demo can ask first. It replaces itself
 * with the app, so Back never lands here again. A browser that already has a guest goes straight
 * in; one with a full account is told so and nothing is made.
 */
export function TryView() {
  const [, navigate] = useLocation()
  const next = readNext(useQuery(), homePath(notesOn()))
  const [state, setState] = useState<TryState>(() => {
    if (sessionState.value.user) return { kind: `working` }
    if (configUnavailable.value) return { kind: `failed` }
    return { kind: demoMode.value ? `notice` : `working` }
  })
  const started = useRef(false)
  const run = async () => {
    if (configUnavailable.value) return location.reload()
    if (started.current) return
    started.current = true
    setState({ kind: "working" })
    const answer = await startGuest(recallUser)
    // A reload, as every sign-in does, so the app starts its modules for the new account; replacing
    // this page keeps Back from landing on `/try` again.
    if (answer.kind === "started" || answer.kind === "already-guest") {
      location.replace(next ?? guestHome())
      return
    }
    started.current = false
    setState(answer.kind === "rate-limited" ? answer : { kind: answer.kind })
  }
  useEffect(() => {
    const user = sessionState.value.user
    if (user && !isGuestSession(user)) return setState({ kind: "signed-in" })
    if (user) return location.replace(next ?? guestHome())
    if (state.kind === `working`) void run()
  }, [])
  return <TryScreen state={state} onStart={() => void run()} navigate={navigate} />
}

/** "your e-mail address", "Google": what the kept method was, for the success line. */
function keptMethod(method: string | undefined): KeepMethod | null {
  if (method === "google" || method === "github" || method === "passkey" || method === "email") {
    return method
  }
  return null
}

/**
 * `/keep`: a guest adds the first sign-in method, and the account stays the same with
 * everything in it. A provider leaves the app and comes back with `?oauth=kept`; the e-mail path
 * goes through the sign-up code page and comes back with `?kept=email`. Done returns to the page
 * the person came from.
 */
export function KeepView() {
  const [, navigate] = useLocation()
  const t = useAppText()
  const query = useQuery()
  const next = readNext(query, homePath(notesOn()))
  const [store] = useState(() => createSignInMethodsStore())
  useEffect(() => store.dispose, [])
  const [providers, setProviders] = useState<OAuthProviderId[]>([])
  const [busy, setBusy] = useState<KeepMethod | null>(null)
  const [error, setError] = useState<Message | null>(null)
  const [kept, setKept] = useState<KeepMethod | null>(null)
  const [back, setBack] = useState<string | null>(next)

  useEffect(() => {
    let shown = true
    void listProviders().then((found) => shown && setProviders(found))
    // Back from a provider, or from the e-mail code: the account is kept, or the provider says why.
    const notice = oauthNotice(query.get(OAUTH_NOTICE_PARAM))
    const fromEmail = query.get("kept") === "email"
    if (notice || fromEmail) {
      const pending = takeKeep()
      // The e-mail path brings its own `next`: what an abandoned provider left behind is not it.
      if (notice && pending?.next) setBack(checkedNext(pending.next, homePath(notesOn())))
      // The e-mail path sent it with its code; a provider's way back is read here, once, because
      // the notice leaves the address below.
      if (notice === "kept") track("signed-up")
      if (fromEmail || notice === "kept") {
        setKept(keptMethod(fromEmail ? "email" : pending?.method) ?? "email")
      } else if (notice) {
        const name = pending && pending.method in OAUTH_PROVIDER_NAMES
          ? OAUTH_PROVIDER_NAMES[pending.method as OAuthProviderId]
          : null
        setError(
          notice === "failed" && name
            ? { key: `GuestScreens.providerFailed`, values: { provider: name } }
            : { key: OAUTH_NOTICE_KEYS[notice] },
        )
      }
      navigate(GUEST_PATHS.keep, { replace: true })
    }
    return () => {
      shown = false
    }
  }, [])

  // A passkey added here keeps the account: the session is read again, so the banner goes.
  useEffect(() => {
    const status = store.passkeyStatus.value
    if (status?.kind === "added") {
      // A failed refresh must not sign out the guest or undo a sign-out while it was in flight.
      void bootstrapSession(() => sessionState.value.user).then(() => setKept("passkey"))
      setBusy(null)
    } else if (status?.kind === "cancelled") {
      setBusy(null)
      setError({ key: `GuestScreens.noPasskey` })
    }
  }, [store.passkeyStatus.value])
  useEffect(() => {
    if (store.error.value !== null) {
      setBusy(null)
      setError(
        messageText(t, store.error.value) ? store.error.value : { key: `GuestScreens.didNotWork` },
      )
    }
  }, [store.error.value])

  const user = sessionState.value.user
  return (
    <KeepScreen
      isGuest={isGuestSession(user)}
      providers={providers}
      passkeys={supportsPasskeys()}
      busy={busy}
      error={messageText(t, error)}
      kept={kept}
      onProvider={(provider) => {
        setError(null)
        setBusy(provider)
        rememberKeep({ method: provider, next: back })
        void store.link(provider)
      }}
      onPasskey={() => {
        setError(null)
        setBusy("passkey")
        void store.addPasskey()
      }}
      onEmail={async (email, password, honeypot) => {
        setError(null)
        setBusy("email")
        const answer = await signUp(email, password, honeypot)
        setBusy(null)
        if (answer.ok) {
          rememberSentCode({ email, sentAt: Date.now() }, "sign-up")
          navigate(withNext(SCREEN_PATHS.signUpCode, withKept(back)))
          return
        }
        setError(
          !answer.expired && answer.offline
            ? { key: SIGN_UP_OFFLINE }
            : !answer.expired && answer.refusal
            ? { error: answer.refusal }
            : !answer.expired && answer.error
            ? { text: answer.error }
            : { key: `GuestScreens.didNotWork` },
        )
      }}
      onDone={() => {
        if (isApprovalPath(back)) location.href = back
        else navigate(back ?? SCREEN_PATHS.profile)
      }}
      navigate={navigate}
    />
  )
}

/** `/keep?kept=email`, carrying the page to return to, for the sign-up code page's `next`. */
export function withKept(next: string | null): string {
  const query = new URLSearchParams({ kept: "email" })
  if (next) query.set("next", next)
  return `${GUEST_PATHS.keep}?${query}`
}

/** A switch the guest asked for. It lives in memory only: it holds the other account's password. */
interface GuestSwitch {
  /** The guest who asked, and the only one it may be done for. */
  guestId: number
  choice: "move" | "delete"
  password?: string
  otp?: string
}

/**
 * `/keep/taken`: the method belonged to another account. Reads the waiting choice and
 * answers it: a switch reloads onto that account's first page with a status line, "Keep the guest
 * account" goes back to `/keep`. Both keep an app's approval the person came for: in `?next=`, or
 * kept by `/keep` for the provider's round trip, whose way back carries none.
 *
 * Edits this device has not sent yet are looked for first. A move sends them as the guest, once
 * the person agrees, and goes ahead only when none is left, so the groups arrive with the newest
 * text. A delete says they go too.
 */
export function GuestTakenView() {
  const [, navigate] = useLocation()
  const query = useQuery()
  const [next, setNext] = useState(() => readNext(query, homePath(notesOn())))
  const t = useAppText()
  const [state, setState] = useState<GuestSwitchState | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<Message | null>(null)
  const [asked, setAsked] = useState<
    GuestSwitch & Pick<NonNullable<GuestTakenScreenProps["confirming"]>, "queue"> | null
  >(null)
  const running = useRef(false)
  const shown = useRef(true)
  useEffect(() => {
    void readGuestSwitch().then((found) => {
      if (!shown.current) return
      setState(found ?? null)
      const pending = takeKeep()
      if (pending?.next && pending.method === found?.method) {
        setNext(checkedNext(pending.next, homePath(notesOn())))
      }
    })
    return () => {
      shown.current = false
    }
  }, [])
  /** One step: up to the question, or to the switch when nothing is left to ask or to send. */
  const run = async (to: GuestSwitch, confirmed: boolean) => {
    // Read at once: two presses in one tick come before the page is drawn busy.
    if (running.current) return
    running.current = true
    setAsked(null)
    setError(null)
    setBusy(true)
    try {
      const queue = confirmed && to.choice === "delete"
        ? "empty"
        : await checkGuestQueue(to.guestId, confirmed ? "send" : "inspect")
      const isStillGuest = isGuestSession() && sessionState.value.user?.id === to.guestId
      if (!shown.current || !isStillGuest) return
      if (!confirmed && (to.choice === "delete" || queue === "pending")) {
        return setAsked({ ...to, queue })
      }
      if (queue !== "empty") {
        return setError({
          key: queue === "conflict" ? `GuestScreens.moveConflict` : `GuestScreens.moveBlocked`,
        })
      }
      const answer = await switchFromGuest(to.choice, to.password, to.otp)
      if (!answer.ok) return setError(answer.error)
      if (isApprovalPath(next)) {
        location.replace(
          answer.result.secondFactorPending ? withNext(SCREEN_PATHS.oneTimeCode, next) : next,
        )
        return
      }
      // Another account now: a reload starts the app for it, as a sign-in does. The Profile says
      // how many groups came along (`?moved=`).
      location.replace(`${SCREEN_PATHS.profile}?moved=${answer.result.movedGroups}`)
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return (
    <GuestTakenScreen
      state={state}
      busy={busy}
      confirming={asked}
      error={messageText(t, error)}
      navigate={navigate}
      onKeep={async () => {
        if (refusedInView()) return
        setBusy(true)
        await cancelGuestSwitch()
        setBusy(false)
        navigate(withNext(GUEST_PATHS.keep, next), { replace: true })
      }}
      onSwitch={(choice, password, otp) => {
        if (refusedInView()) return
        const guestId = sessionState.value.user?.id
        if (guestId !== undefined) void run({ guestId, choice, password, otp }, false)
      }}
      onConfirm={() => asked && void run(asked, true)}
      onCancel={() => setAsked(null)}
    />
  )
}
