import "./app.css"
import type { ComponentChildren, ComponentType } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { SWUpdater } from "@spy4x/preact-system/sw-updater"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { LoadingSpinner } from "@spy4x/preact-ui/loading-spinner"
import { Toastr } from "@spy4x/preact-ui/toastr"
import {
  Redirect,
  Route,
  type StringRouteParams,
  Switch,
  useLocation,
  useRouter,
  useSearch,
} from "wouter-preact"
import { pageHeading, useRouteAnnouncer } from "@spy4x/preact-system/route-announcer"
import { canSignOut, sessionState, signOutChosen } from "./state/session.ts"
import { isGuest } from "@domain/identity"
import { bootstrapSession, settleOwedSignOut } from "./state/auth.ts"
import { rememberSignIn } from "./state/last-sign-in.ts"
import { forgetReferral, keepReferral } from "./state/referral.ts"
import { groupsStore } from "./state/groups.ts"
import { notesStore } from "./state/notes.ts"
import { tagsStore } from "./state/tags.ts"
import { selectionStore } from "./state/selection.ts"
import { benchmarkOpen } from "./state/demo.ts"
import { UnbrokenClientIds } from "@ui/shell/client-id.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { useSiteText } from "@ui/newsletter/site-text.ts"
import { profileStore } from "./state/profile.ts"
import { membersStore } from "./state/members.ts"
import { importsStore } from "./state/imports.ts"
import { overviewStore } from "./state/overview.ts"
import { createChangeCheck, createPull } from "./state/pull.ts"
import { emailStore } from "./state/email.ts"
import { signInReviewStore } from "./state/sign-in-review.ts"
import {
  advanceGroupCursor,
  connectionDisplay,
  flushOutbox,
  forgetModules,
  notesOn,
  pullCopy,
  recallUser,
  referralsOn,
  rememberUser,
  startModules,
  stopChanges,
  wipeDevice,
  wipeDeviceKeepingQueue,
} from "./modules.ts"
import { toasts } from "./state/toasts.ts"
import { AuthView } from "./views/AuthView.tsx"
import { ConfirmSignUpView } from "./views/ConfirmSignUpView.tsx"
import { SignUpCodeView } from "./views/SignUpCodeView.tsx"
import { SignInCodeView } from "./views/SignInCodeView.tsx"
import { GuestTakenView, KeepView, TryView } from "./views/GuestViews.tsx"
import { AppSignInView } from "./views/AppSignInView.tsx"
import { appSignInAvailable, listenForAppLinks } from "./app-sign-in.ts"
import { ForgotPasswordView } from "./views/PasswordResetView.tsx"
import { GroupsView } from "./views/GroupsView.tsx"
import { EmailUnsubscribeView } from "./views/UnsubscribeView.tsx"
import { WEEKLY_DIGEST_UNSUBSCRIBE_TEXT, weeklyDigestUnsubscribe } from "./state/weekly-digest.ts"
import { SubscribeView, SubscriptionConfirmView, UnsubscribeView } from "./views/SubscribeViews.tsx"
import { GroupEditorView, GroupPage } from "./views/GroupEditorView.tsx"
import { GroupImportView } from "./views/GroupImportView.tsx"
import { NotificationsView } from "./views/NotificationsView.tsx"
import { OverviewRedirect, OverviewView } from "./views/OverviewView.tsx"
import { HomeView } from "./views/HomeView.tsx"
import { InstallOffer } from "./views/InstallOffer.tsx"
import { InvitationView } from "./views/InvitationView.tsx"
import { notificationsStore } from "./state/notifications.ts"
import { invitationsStore } from "./state/invitations.ts"
import { onboardingStore } from "./state/onboarding.ts"
import { preferencesState } from "./state/preferences.ts"
import { newNoteStore } from "./state/new-note.ts"
import { feedbackStore } from "./state/feedback.ts"
import { billingStore, refusalsBillingStore } from "./state/billing.ts"
import { NoteEditorView } from "./views/NoteEditorView.tsx"
import { NotesView } from "./views/NotesView.tsx"
import { TagsView } from "./views/TagsView.tsx"
import { TagEditorView } from "./views/TagEditorView.tsx"
import { ImportNewView, ImportView } from "./views/ImportViews.tsx"
import { ProfileView } from "./views/ProfileView.tsx"
import { ApiTokenNewView } from "./views/ApiTokenNewView.tsx"
import { BlogCommentView } from "./views/BlogCommentView.tsx"
import { AppNewView } from "./views/AppNewView.tsx"
import { InvitationNewView } from "./views/InvitationNewView.tsx"
import { AppShell, PublicFrame } from "./views/AppShell.tsx"
import { signInRedirect } from "./views/sign-in-gate.ts"
import {
  announcedPage,
  isProfilePath,
  spaPageTitle,
  type SpaRoutePath,
  spaRoutePaths,
} from "./views/spa-paths.ts"
import { homePath, NOTE_PATHS, profilePath, SCREEN_PATHS } from "@ui/shell/progressive.tsx"
import { NotFoundScreen } from "@ui/shell/not-found-screen.tsx"
import { FormatContext } from "@spy4x/preact-ui/format"
import { I18nContext } from "@spy4x/preact-ui/i18n"
import { SellingContext } from "@ui/billing/selling.ts"
import { sellingOn } from "./native-app.ts"
import { languages } from "./i18n.ts"
import "./state/page-language.ts"

/**
 * An old `/groups/:groupId/notes…` link. It selects nothing: a link must not change the selection,
 * or another site could switch a person's group by linking here. When that group is already the
 * selected one it opens the notes at their new address; otherwise it opens the groups page, where
 * each group's page offers "Switch to this group". It waits for the selection to be known.
 */
function OpenIfSelected({ groupId, noteId }: { groupId: string; noteId?: string }) {
  const [, navigate] = useLocation()
  const selected = selectionStore.groupId.value
  useEffect(() => {
    if (selected === null) return
    navigate(
      selected !== groupId
        ? SCREEN_PATHS.groups
        : noteId
        ? NOTE_PATHS.note(noteId)
        : NOTE_PATHS.list,
      { replace: true },
    )
  }, [selected, groupId, noteId])
  return <LoadingSpinner size="lg" label="Opening the notes…" class="min-h-[50vh]" />
}

/**
 * `/benchmark`: the page's own module, loaded only where the page exists (`benchmarkOpen`); in any
 * other build the address opens the app's first page (`homePath`) and the module is never fetched.
 */
function BenchmarkPage() {
  const t = useAppText()
  const open = benchmarkOpen()
  const [View, setView] = useState<ComponentType | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (open) {
      void import("./views/BenchmarkView.tsx").then(
        (module) => setView(() => module.BenchmarkView),
        () => setFailed(true),
      )
    }
  }, [open])
  if (!open) return <Redirect to={homePath(notesOn())} replace />
  if (failed) {
    return (
      <div class="flex flex-col items-center gap-3">
        <ErrorState message={t.t(`Benchmark.loadFailed`)} />
        <Button
          type="button"
          variant="secondary"
          class="min-h-11 sm:min-h-9"
          onClick={() => location.reload()}
        >
          {t.t(`Groups.retry`)}
        </Button>
      </div>
    )
  }
  return View
    ? <View />
    : <LoadingSpinner size="lg" label={t.t(`Benchmark.opening`)} class="min-h-[50vh]" />
}

/**
 * A referral link (`/r/<code>`). A signed-out visitor's code is kept for the sign-up it opens; a
 * signed-in person goes home with nothing kept, since a referral counts only for a new account.
 */
function ReferralPage({ code }: { code: string }) {
  if (sessionState.value.user) return <Redirect to={homePath(notesOn())} replace />
  keepReferral(code)
  return <Redirect to={SCREEN_PATHS.signUp} replace />
}

/**
 * What each route of the table draws. The type asks for every route of `SPA_ROUTES` and no other,
 * so a page cannot be routed without saying who may open it.
 */
const PAGES: {
  [Path in SpaRoutePath]: (params: StringRouteParams<Path>) => ComponentChildren
} = {
  "/sign-up": () => <AuthView key="sign-up" screen="sign-up" />,
  "/sign-up/confirm": () => <ConfirmSignUpView />,
  "/sign-up/code": () => <SignUpCodeView />,
  "/sign-in": () => <AuthView key="sign-in" screen="sign-in" />,
  "/sign-in/code": () => <SignInCodeView />,
  // Sign-in once mailed a link: an old bookmark or mail opens the code page, keeping `next`.
  "/sign-in/link": () => <Redirect to={SCREEN_PATHS.signInCode + location.search} replace />,
  "/sign-in/link/open": () => <Redirect to={SCREEN_PATHS.signInCode} replace />,
  "/app-sign-in": () => <AppSignInView />,
  "/try": () => <TryView />,
  "/keep": () => <KeepView />,
  "/keep/taken": () => <GuestTakenView />,
  "/totp": () => <AuthView key="one-time-code" screen="one-time-code" />,
  "/forgot-password": () => <ForgotPasswordView />,
  // The reset once mailed a link to this page; the code step lives on `/forgot-password`.
  "/reset-password": () => <Redirect to={SCREEN_PATHS.forgotPassword} replace />,
  "/subscribe": () => <SubscribeView />,
  "/subscribe/confirm": () => <SubscriptionConfirmView />,
  "/unsubscribe": () => <UnsubscribeView />,
  "/digest/unsubscribe": () => (
    <EmailUnsubscribeView
      api={weeklyDigestUnsubscribe}
      text={WEEKLY_DIGEST_UNSUBSCRIBE_TEXT}
      e2e="digest-unsubscribe"
      settingsHref={profilePath(`notifications`)}
    />
  ),
  "/groups": () => <GroupsView />,
  "/groups/new": () => <GroupEditorView key="new" />,
  "/groups/import": () => <GroupImportView />,
  "/groups/:groupId/invitations/new": (params) => (
    <InvitationNewView key={params.groupId} groupId={params.groupId} />
  ),
  "/groups/:groupId/notes": (params) => <OpenIfSelected groupId={params.groupId} />,
  "/groups/:groupId/notes/:noteId": (params) => (
    <OpenIfSelected groupId={params.groupId} noteId={params.noteId} />
  ),
  "/groups/:groupId/:tab?": (params) => <GroupPage groupId={params.groupId} tab={params.tab} />,
  "/invite/:token": (params) => <InvitationView key={params.token} token={params.token} />,
  "/r/:code": (params) => <ReferralPage code={params.code} />,
  "/notifications": () => <NotificationsView />,
  "/overview": () => <OverviewRedirect />,
  "/overview/:groupId": (params) => <OverviewView key={params.groupId} groupId={params.groupId} />,
  "/tags": () => <TagsView />,
  "/tags/new": () => <TagEditorView key="new" />,
  "/tags/:tagId": (params) => <TagEditorView key={params.tagId} tagId={params.tagId} />,
  "/notes": () => <NotesView />,
  "/notes/new": () => <NoteEditorView key="new" />,
  "/notes/:noteId": (params) => <NoteEditorView key={params.noteId} noteId={params.noteId} />,
  "/blog/:slug/comment": (params) => <BlogCommentView key={params.slug} slug={params.slug} />,
  "/tokens/new": () => <ApiTokenNewView />,
  "/apps/new": () => <AppNewView />,
  "/imports/new": () => <ImportNewView />,
  "/imports/:importId": (params) => <ImportView key={params.importId} importId={params.importId} />,
  "/benchmark": () => <BenchmarkPage />,
  "/profile/:section?": (params) => <ProfileView section={params.section} />,
  "/": () => <HomeView />,
}

/**
 * One `<Route>` per row of the route table, in its order, then the page for an address none of
 * them answers: `visitor` when nobody is signed in. Wouter's `Switch` draws the first child
 * whose `path` matches, and a child with no `path` matches every address, so the not-found screen
 * is a plain last child: no route, since it is no page of the table. With the notes off, their
 * routes are left out (`spaRoutePaths`), so their addresses show the not-found page.
 */
function Routes({ visitor = false }: { visitor?: boolean }) {
  const [, navigate] = useLocation()
  return (
    <Switch>
      {spaRoutePaths(notesOn(), referralsOn).map((path) => (
        <Route key={path} path={path}>
          {PAGES[path] as (params: Record<string, string>) => ComponentChildren}
        </Route>
      ))}
      <NotFoundScreen
        audience={visitor ? "visitor" : "member"}
        navigate={navigate}
        notes={notesOn()}
      />
    </Switch>
  )
}

/**
 * Sends a visit to a page for signed-in people to sign-in while the session is not signed in, and
 * sign-in returns there afterwards. It runs again when the person signs out in another tab.
 */
function SignInGate() {
  const [location, navigate] = useLocation()
  const search = useSearch()
  const { user, isMfaRequired } = sessionState.value
  useEffect(() => {
    const target = signInRedirect(location, search, { user, isMfaRequired }, notesOn())
    if (target) navigate(target, { replace: true })
  }, [location, search, user, isMfaRequired])
  return null
}

/** A fully signed-in user gets `AppShell`; everyone else the plain public frame. */
function Frame() {
  const session = sessionState.value
  // A route change swaps the page without a load: the hook moves focus to the `<h1>` the new page
  // shows first, as a load would put the reader at its top. The note page moves focus on to the
  // note's heading when it replaces the loading one (`NoteEditorView`). The hook also names the
  // page in the tab (`Notes · <product>`, from `spaPageTitle`).
  const [path] = useLocation()
  // Signing out (by the person, or by a session the server ended) swaps the frame on a path the
  // announcer already handled, removing the focused element with the shell. Focus that fell to the
  // body goes to the new frame's heading, as a load would; focus a page placed itself stays.
  const signedIn = Boolean(session.user && !session.isMfaRequired)
  const wasSignedIn = useRef(signedIn)
  useEffect(() => {
    if (wasSignedIn.current === signedIn) return
    wasSignedIn.current = signedIn
    if (!document.activeElement || document.activeElement === document.body) pageHeading()?.focus()
  }, [signedIn])
  // A load of the home page (every sign-in without a `next`) is replaced by the page it opens
  // (`HomeView`). That page is still the load, so the announcer starts afresh there, once, and
  // moves no focus: the first Tab reaches the skip link, as on any other load.
  const homeLoad = useRef(path === SCREEN_PATHS.home)
  const leftHome = useRef(false)
  if (homeLoad.current && path !== SCREEN_PATHS.home) leftHome.current = true
  // Keep the announcer after the frame so a section can focus its heading before the
  // announcer checks where focus landed. It stays mounted when the frame changes.
  return (
    <>
      {session.user && !session.isMfaRequired
        ? (
          <AppShell user={session.user} wsStatus={connectionDisplay(session)}>
            <InstallOffer />
            <Routes />
          </AppShell>
        )
        : (
          <PublicFrame canSignOut={canSignOut(session)}>
            <SignInGate />
            <Routes visitor />
          </PublicFrame>
        )}
      <RouteAnnouncer key={leftHome.current ? `after-home` : `load`} path={path} />
    </>
  )
}

/**
 * Announces each route change ({@link useRouteAnnouncer}) and names the page in the tab, in the
 * page's language. Moving between the profile's sections, the settings layout moves focus to the
 * new section's heading itself; the announcer leaves it there.
 */
function RouteAnnouncer({ path }: { path: string }) {
  // The newsletter's pages are named from the website's catalog, which the app does not load.
  const t = useSiteText()
  const { parser } = useRouter()
  useRouteAnnouncer({
    path: announcedPage(path),
    title: spaPageTitle(t, path, notesOn(), parser, referralsOn),
    keepPageFocus: isProfilePath(path),
  })
  return null
}

/**
 * Clears the device once nobody is signed in. After the person's own sign-out or account deletion
 * nothing of theirs stays; when the server ended the session (it expired, or was ended
 * elsewhere), their queue of unsent writes stays for their next sign-in.
 */
function wipeSignedOut(): Promise<void> {
  return signOutChosen.value ? wipeDevice() : wipeDeviceKeepingQueue()
}

export function App() {
  const [ready, setReady] = useState(false)
  const [, navigate] = useLocation()
  // The Android app hands its sign-in link back to the page (`app-sign-in.ts`).
  useEffect(() => {
    if (appSignInAvailable()) listenForAppLinks(navigate)
  }, [])
  useEffect(() => {
    bootstrapSession(recallUser)
      // A start that found no session deletes what the app kept on the device before the sign-in
      // page shows: the next person on this device must not find it.
      .then(() => sessionState.value.user ? undefined : wipeSignedOut())
      .finally(() => setReady(true))
  }, [])

  useEffect(() => {
    // A sign-out made offline reaches the server as soon as the browser is online again.
    const settle = () => void settleOwedSignOut()
    addEventListener("online", settle)
    return () => removeEventListener("online", settle)
  }, [])

  useEffect(() => {
    // The user is remembered for the next start with no network. Signed out, the device keeps
    // nothing of anyone but the unsent queue of a session the server ended.
    const { user, isReady, isMfaRequired } = sessionState.value
    if (user && !isMfaRequired) {
      signOutChosen.value = false
      rememberUser(user)
      // Signed up or signed in: a kept referral code was sent, or no longer counts.
      forgetReferral()
    } else if (isReady && !user) void wipeSignedOut()
  }, [sessionState.value.user, sessionState.value.isReady, sessionState.value.isMfaRequired])

  // The sign-in page of this browser later says which method the person used.
  useEffect(() => void rememberSignIn(sessionState.value), [
    sessionState.value.user?.id,
    sessionState.value.isMfaRequired,
  ])

  // A change made in another tab while this socket was down is read when it opens again.
  useEffect(() => profileStore.onSocketStatus(sessionState.value.wsStatus), [
    sessionState.value.wsStatus,
  ])

  useEffect(() => {
    const userId = sessionState.value.user?.id
    signInReviewStore.reset()
    if (userId === undefined || sessionState.value.isMfaRequired) {
      // Signed out, or the second factor is still owed: drop the socket, the cursors and the data.
      forgetModules()
      groupsStore.reset()
      membersStore.reset()
      notesStore.reset()
      tagsStore.reset()
      profileStore.reset()
      selectionStore.reset()
      emailStore.reset()
      billingStore.reset()
      refusalsBillingStore.reset()
      invitationsStore.reset()
      notificationsStore.reset()
      onboardingStore.reset()
      preferencesState.reset()
      newNoteStore.reset()
      feedbackStore.reset()
      importsStore.reset()
      overviewStore.reset()
      return
    }
    // The REST read is the pull: it runs at start-up, after every reconnect and for every push
    // that is news, so a missed frame costs one read and never leaves the list wrong. A note
    // change moves its group's sequence, so the open group's notes are read again too, and the
    // device copy of every other group follows in the background.
    const reads = {
      userId,
      advance(groupId: string, sequence: number) {
        if (sessionState.value.user?.id === userId) advanceGroupCursor(groupId, sequence)
      },
      flushOutbox,
      profile: profileStore,
      selection: selectionStore,
      groups: groupsStore,
      notes: notesStore,
      tags: tagsStore,
      members: membersStore,
      imports: importsStore,
      notifications: notificationsStore,
      onboarding: onboardingStore,
      preferences: preferencesState,
      copies: { pull: pullCopy },
    }
    selectionStore.start(userId)
    // The banner asks for a code while the address waits for one.
    void emailStore.refresh()
    void signInReviewStore.refresh()
    // The calls port, the device copy, and what triggers the pull: the socket's hints, or without
    // the socket the page's own events and a timer (`modules.ts`).
    startModules(userId, { pull: createPull(reads), check: createChangeCheck(reads) })
    // After the calls port exists: the server keeps the first device's zone, as the sign-up one.
    preferencesState.start()
    return () => stopChanges()
  }, [
    sessionState.value.user?.id,
    sessionState.value.isMfaRequired,
    // Keeping a guest account ends the guest's session and starts a new one: the socket,
    // still open on the old one, is opened again on the new cookie.
    isGuest(sessionState.value.user),
  ])

  // Every date and time on every screen is written in the person's own settings, and every word in
  // their language. Inside the iOS and Android apps no screen sells (docs/ios.md).
  return (
    <I18nContext.Provider value={languages.translator.value}>
      <FormatContext.Provider value={preferencesState.format.value}>
        <SellingContext.Provider value={sellingOn()}>
          {!ready || !sessionState.value.isReady
            ? (
              <main>
                <LoadingSpinner size="lg" label="Loading…" class="min-h-dvh bg-canvas" />
              </main>
            )
            : <Frame />}
          <Toastr
            toasts={toasts.list.value.map((toast) => ({
              ...toast,
              body: <UnbrokenClientIds text={toast.body} />,
            }))}
            onDismiss={toasts.remove}
            // The stack sits at the bottom, clear of the page header's title and "More actions" menu.
            // On a phone it sits 1rem above the tab bar: the bar's 64 px row, its 1 px top
            // rule and the device's bottom inset. From `md` up, where the rail replaces the bar, it
            // sits in the bottom right corner. A name in a message may be one long word.
            corner="bottom-right"
            class="wrap-anywhere max-md:bottom-[calc(5rem+1px+env(safe-area-inset-bottom,0px))]!"
            dataE2E="toasts"
          />
          <SWUpdater />
        </SellingContext.Provider>
      </FormatContext.Provider>
    </I18nContext.Provider>
  )
}
