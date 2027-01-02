import type { ComponentChildren } from "preact"
import { useEffect, useMemo, useRef } from "preact/hooks"
import { useSignal } from "@preact/signals"
import { matchRoute, useLocation, useRouter, useSearch } from "wouter-preact"
import { useFormat } from "@spy4x/preact-ui/format"
import { canManageBilling, canViewActivity, canWrite } from "@domain/groups"
import { UserMFAStatus } from "@domain/identity"
import { ImportStatus } from "@domain/imports"
import {
  API_TOKEN_PATHS,
  GROUP_PATHS,
  NOTE_PATHS,
  profilePath,
  SCREEN_PATHS,
  TAG_PATHS,
} from "@ui/shell/progressive.tsx"
import {
  AppFrame,
  type ConnectionStatus,
  PublicFrame as PublicFrameScreen,
} from "@ui/shell/frame.tsx"
import { EmailBanner, showsEmailBanner } from "@ui/profile/email-screen.tsx"
import {
  paletteContext,
  type SearchChoice,
  SearchPalette,
  type SearchPaletteProps,
} from "@ui/shell/search-palette.tsx"
import { paletteCommands } from "@ui/shell/palette-commands.ts"
import { NewNoteDialog } from "@ui/notes/new-note-dialog.tsx"
import { emailStore } from "../state/email.ts"
import { signOut } from "../state/auth.ts"
import { groupsStore } from "../state/groups.ts"
import { sellingOn } from "../native-app.ts"
import { importsStore } from "../state/imports.ts"
import { leaveGuard } from "../state/leave.ts"
import { guardNavigate } from "@platform/leave.ts"
import { notesOnDeviceVersion, notesStore, readNotesOnDevice } from "../state/notes.ts"
import { notificationsStore } from "../state/notifications.ts"
import { createNoteSearch, sendSearchEvent } from "../state/search.ts"
import { selectionStore } from "../state/selection.ts"
import { newNoteStore } from "../state/new-note.ts"
import { feedbackStore } from "../state/feedback.ts"
import { FeedbackLayer } from "./FeedbackLayer.tsx"
import { SignInReviewNotice } from "@ui/auth/sign-in-review.tsx"
import { signInReviewStore } from "../state/sign-in-review.ts"
import { SignInReviewLayer } from "./SignInReviewLayer.tsx"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import { type ActionPages, pageCommands, runActionCommand, spaShortcutRows } from "./shortcuts.ts"
import { spaRoutePaths } from "./spa-paths.ts"
import { type PlanRefusalSources, useNoteCapRefusal, usePlanRefusals } from "./plan-refusals.ts"
import { runChoice } from "./palette-choice.ts"
import { hasFinePointer, singleKeys, useShortcuts } from "@platform/shortcuts.ts"
import { paletteRecent } from "@platform/palette-recent.ts"
import type { SessionUser } from "../state/session.ts"
import {
  callQuery,
  canCall,
  filesOn,
  notesOn,
  searchInsightsOn,
  type UnsentWait,
  watchUnsentChanges,
} from "../modules.ts"
import { signOutRedirect } from "./sign-in-gate.ts"
import { useSupportView } from "./support-view.tsx"
import { refusedInView } from "./view-only.ts"
import { languageChoice } from "./language-choice.ts"
import { shellUser } from "./shell-user.ts"
import { UnsentSignOut } from "./UnsentSignOut.tsx"
import { reviewChanges } from "./review-changes.ts"
import { createSignOutCheck } from "./sign-out-check.ts"
import { GUEST_PATHS, GuestBanner, GuestSignOutDialog } from "@ui/auth/guest-screens.tsx"
import { guestTask } from "../guest-task.ts"
import {
  guestBannerTask,
  hideGuestBanner,
  isGuestBannerHidden,
  isGuestSession,
  nextPacificMidnight,
} from "../state/guest.ts"
import { benchmarkOpen, benchmarkPageActions, demoMode, demoSignUpUrl } from "../state/demo.ts"
import { guestRefusal } from "../state/guest-refusal.ts"
import { GuestRefusalDialog } from "@ui/profile/guest-profile.tsx"
import { overviewPageActions } from "./OverviewView.tsx"
import { themeStore } from "../state/theme.ts"
import { install } from "../install.ts"
import { noteEditorPageActions } from "./NoteEditorView.tsx"
import { tagEditorPageActions } from "./TagEditorView.tsx"
import { groupEditorPageActions } from "./GroupEditorView.tsx"
import { useAppText } from "@ui/shell/i18n.ts"

/**
 * The open note, tag or group page's palette actions. With the notes off (`notes`), no note page
 * offers any.
 */
function actionPages(notes: boolean): ActionPages {
  return {
    noteEditor: notes ? noteEditorPageActions.value : null,
    tagEditor: tagEditorPageActions.value,
    groupEditor: groupEditorPageActions.value,
  }
}

/** Runs the page command `id` of `pageCommands` on the open page. */
function runPageCommand(id: string): void {
  const actions = overviewPageActions.value
  if (id === "overview-range") actions?.openRange()
  if (id === "overview-customise") actions?.openCustomise()
  runActionCommand(id, actionPages(notesOn()))
  if (id === "benchmark-run") benchmarkPageActions.value?.run()
  if (id === "benchmark-copy") benchmarkPageActions.value?.copy()
}

/**
 * Signs out, leaving a page for signed-in people for plain sign-in first, while the session still
 * holds: once it is cleared, the sign-in gate would keep the page as `next` for whoever signs in
 * next.
 */
function useSignOutNow(): () => void {
  const [location, navigate] = useLocation()
  const search = useSearch()
  return () => {
    const target = signOutRedirect(location, search)
    if (target) navigate(target, { replace: true })
    void signOut()
  }
}

/**
 * The palette's notes: the server's search, or this device's copy when the server cannot be
 * reached, over the groups the person belongs to now.
 */
const searchNotes = createNoteSearch({
  canCall,
  // One try: when the server cannot be reached the device answers at once, without retries.
  server: (q, signal) => callQuery("note.search", { q }, { attempts: 1, signal }),
  groupIds: () => groupsStore.groups.value.map((group) => group.id),
  selectedGroupId: () => selectionStore.groupId.value,
  loadedNotes: (groupId) => notesStore.groupId.value === groupId ? notesStore.notes.value : null,
  deviceNotes: readNotesOnDevice,
  deviceVersion: notesOnDeviceVersion,
})

/**
 * The person's own sign-out: at once when there is nothing to ask. The page's `UnsavedGuard` asks
 * first, about text or files not saved yet; then `dialog` asks a guest about losing the account,
 * and anyone about the writes in the offline queue. The guard comes first because both dialogs
 * offer a way to another page, which would drop the text without asking.
 */
function useSignOut(guest: boolean): { onSignOut: () => void; dialog: ComponentChildren } {
  const signOutNow = useSignOutNow()
  const [, navigate] = useLocation()
  const wait = useSignal<UnsentWait | null>(null)
  // A guest is asked first: signing out of an account with no sign-in method loses it.
  const askingGuest = useSignal(false)
  const mounted = useRef(true)
  // The latest render's: the read can end after the page moved on.
  const signOutLatest = useRef(signOutNow)
  signOutLatest.current = signOutNow
  const close = () => {
    wait.value?.dispose()
    wait.value = null
  }
  useEffect(() => () => {
    mounted.current = false
    close()
  }, [])
  const signOutChecked = useMemo(() =>
    createSignOutCheck({
      watch: watchUnsentChanges,
      ask: (watched) => wait.value = watched,
      signOutNow: () => signOutLatest.current(),
      mounted: () => mounted.current,
    }), [])
  return {
    onSignOut: () =>
      leaveGuard.navigate(() => {
        if (guest) askingGuest.value = true
        else void signOutChecked()
      }),
    dialog: askingGuest.value
      ? (
        <GuestSignOutDialog
          demo={demoMode.value}
          signUpUrl={demoSignUpUrl.value}
          onCancel={() => askingGuest.value = false}
          onKeep={() => {
            askingGuest.value = false
            navigate(GUEST_PATHS.keep)
          }}
          onSignOut={() => {
            askingGuest.value = false
            void signOutChecked()
          }}
        />
      )
      : wait.value
      ? (
        <UnsentSignOut
          wait={wait.value}
          onSignOut={() => {
            close()
            signOutNow()
          }}
          onCancel={close}
          onReview={(groupId) => {
            close()
            reviewChanges(groupId, navigate)
          }}
        />
      )
      : null,
  }
}

/**
 * The New note dialog over every signed-in page, wired to the notes store: the note goes to the
 * group chosen in it, else the selected one when the person may write there, else their only group
 * they may write to. Adding leaves the person on the page; Ctrl Enter, or "Open note", opens the
 * note, switching to its group first when it is another one, and over a page with unsaved text
 * asks before any of that. `planSources` is where the group's plan is read, which tests replace.
 */
export function NewNoteLayer(
  { navigate, planSources }: {
    navigate: (href: string) => void
    planSources?: PlanRefusalSources
  },
) {
  const store = newNoteStore
  const writable = groupsStore.groups.value.filter((group) => canWrite(group.role))
  const selected = selectionStore.groupId.value
  const targetId = store.groupId.value ??
    (writable.some((group) => group.id === selected)
      ? selected
      : writable.length === 1
      ? writable[0].id
      : null)
  const target = writable.find((group) => group.id === targetId) ?? null
  // Read again after each add, which may have taken the last place.
  const full = useNoteCapRefusal(
    store.open.value ? target?.id ?? null : null,
    store.added.value?.noteId,
    planSources,
  )
  // Asks before the dialog closes, so "Stay" leaves it and the page as they were.
  const openNote = (noteId: string, groupId: string) =>
    leaveGuard.navigate(async () => {
      store.close()
      if (groupId !== selectionStore.groupId.value) await selectionStore.select(groupId)
      navigate(NOTE_PATHS.note(noteId))
    })
  return (
    <NewNoteDialog
      open={store.open.value}
      onClose={store.close}
      groups={writable.map(({ id, name }) => ({ id, name }))}
      groupId={target?.id ?? null}
      onGroupChange={(groupId) => {
        if (store.errors.value.plan) store.errors.value = { ...store.errors.value, plan: null }
        store.groupId.value = groupId
      }}
      title={store.title.value}
      onTitleChange={(title) => store.title.value = title}
      pending={store.pending.value}
      errors={store.errors.value}
      full={full}
      added={store.added.value}
      onAdd={async (openAfter) => {
        const note = await store.add(target && { id: target.id, name: target.name })
        if (note && openAfter) openNote(note.id, note.groupId)
      }}
      onOpenNote={(noteId) => {
        const added = store.added.value
        if (added) openNote(noteId, added.groupId)
      }}
      navigate={navigate}
    />
  )
}

/**
 * Wires the signed-in `AppFrame` to this app's router, stores and `signOut`: the groups and the
 * selected one for the switcher and the Activity entry, the name and address for the account menu,
 * and the keyboard shortcuts with the New note dialog. With the notes off (`notesOn`), nothing
 * here offers notes, and the New note dialog is not mounted; tags stay.
 */
export function AppShell(
  { user, wsStatus, children }: {
    user: SessionUser
    wsStatus: ConnectionStatus
    children: ComponentChildren
  },
) {
  const [location, navigate] = useLocation()
  // An address no route answers shows the not-found page, which belongs to no section, so the rail
  // marks no entry there (`/notes/x/y` is not inside the notes).
  const { parser } = useRouter()
  const notes = notesOn()
  const routed = spaRoutePaths(notes).some((path) => matchRoute(parser, path, location)[0])
  // An import's "Check the rows" is a data table, so its page takes the wide column
  // (docs/design/ui-layout.md, rule 6). The store holds the open import, its check and its review.
  const review = location !== `/imports/new` &&
    matchRoute(parser, `/imports/:importId`, location)[0] &&
    importsStore.current.value?.status === ImportStatus.READY &&
    importsStore.check.value?.reviews != null
  const t = useAppText()
  // The palette's registry reads it for sizes in a detail; the shortcuts dialog lists its commands.
  const { locale } = useFormat()
  const guest = isGuestSession(user)
  const own = useSignOut(guest)
  // In a view every "Sign out" leaves it: nothing on this device is the person's to lose.
  const supportView = useSupportView(user)
  const onSignOut = supportView?.leave ?? own.onSignOut
  const { dialog } = own
  // Hidden on this browser once dismissed; the profile keeps its own entry to the same page.
  const bannerHidden = useSignal(guest && isGuestBannerHidden(user.id))
  const groups = groupsStore.groups.value
  const current = groups.find((group) => group.id === selectionStore.groupId.value)
  const shortcutsOpen = useSignal(false)
  const activityGroupId = current && canViewActivity(current.role) ? current.id : null
  const billingGroupId = current && canManageBilling(current.role) && sellingOn()
    ? current.id
    : null
  // `n` and the palette offer a note only where the selected group's plan lets one be made.
  const newNote = !usePlanRefusals(current?.id ?? null).notes
  const rows = spaShortcutRows({
    navigate: guardNavigate(leaveGuard, navigate),
    openShortcuts: () => shortcutsOpen.value = true,
    openNewNote: newNoteStore.show,
    openFeedback: feedbackStore.show,
    activityGroupId,
    overviewPage: overviewPageActions.value,
    benchmarkPage: benchmarkPageActions.value !== null,
    notes,
    newNote,
  })
  useShortcuts(rows, singleKeys.on.value)
  const switchGroup = (groupId: string) => {
    // These three creation pages stay as they are when the selection changes: a new tag, group or
    // API token keeps its draft, and a new token its secret, so nothing is asked.
    if (
      matchRoute(parser, API_TOKEN_PATHS.new, location)[0] ||
      matchRoute(parser, TAG_PATHS.new, location)[0] ||
      matchRoute(parser, GROUP_PATHS.new, location)[0]
    ) return void selectionStore.select(groupId)
    leaveGuard.navigate(() => {
      void selectionStore.select(groupId)
      // An open note belongs to the group just left.
      if (location.startsWith(`${NOTE_PATHS.list}/`)) navigate(NOTE_PATHS.list)
    })
  }
  const open = (choice: SearchChoice) =>
    runChoice(choice, {
      navigate,
      leave: leaveGuard.navigate,
      currentGroupId: selectionStore.groupId.value,
      selectGroup: (groupId) => selectionStore.select(groupId),
      switchGroup,
      newNote: newNoteStore.show,
      addNote: async (title) => {
        const target = current ? { id: current.id, name: current.name } : null
        const note = await newNoteStore.addNow(title, target)
        return note?.id ?? null
      },
      fillForm: (entity, name) => {
        if (entity === "group") return groupsStore.startCreate(name)
        // The tag is made in the current group, which the tags page may not have opened yet.
        if (current) void tagsStore.open(current.id)
        tagsStore.startCreate(name)
      },
      createFromForm: async (entity) => {
        if (entity === "tag") {
          const tag = await tagsStore.save()
          if (tag) {
            toasts.success({
              title: t.t(`TagEditorView.createdTitle`),
              body: t.t(`TagEditorView.created`, { name: isolate(tag.name) }),
              dataE2E: "tag-created",
            })
          }
          return tag?.id ?? null
        }
        const group = await groupsStore.create()
        if (group) {
          toasts.success({
            title: t.t(`GroupEditor.created`),
            body: t.t(`GroupEditor.createdBody`, { name: isolate(group.name) }),
            dataE2E: "group-created",
          })
        }
        return group?.id ?? null
      },
      runPageCommand,
      // The profile's Appearance section sets it the same way.
      setTheme: (theme) => {
        if (!refusedInView()) themeStore.set(theme as Parameters<typeof themeStore.set>[0])
      },
      openShortcuts: () => shortcutsOpen.value = true,
      openFeedback: feedbackStore.show,
      signOut: onSignOut,
      install: () => void install.install(),
    })
  const palette: SearchPaletteProps = {
    searchNotes,
    groups,
    currentGroup: current
      ? { id: current.id, name: current.name, canWrite: canWrite(current.role) }
      : null,
    online: wsStatus === "open",
    pageCommands: pageCommands(t, {
      overview: Boolean(overviewPageActions.value),
      benchmark: Boolean(benchmarkPageActions.value),
      ...actionPages(notes),
    }, rows),
    onSelect: (choice) => void open(choice),
    // Support view is read-only (403 on POST) and operator searches must not pollute user counts.
    onSearched: searchInsightsOn() && !supportView
      ? (event) => void sendSearchEvent(event)
      : undefined,
    theme: themeStore.preference.value,
    shortcuts: rows,
    activityGroupId,
    billingGroupId,
    canInstall: install.mode.value === "prompt" && !supportView,
    slashKey: singleKeys.on.value,
    guest,
    demo: demoMode.value,
    twoFactor: user.mfa === UserMFAStatus.CONFIGURED,
    benchmark: benchmarkOpen(),
    notes,
    newNote,
    files: filesOn(),
    recent: paletteRecent,
  }
  return (
    <AppFrame
      search={<SearchPalette {...palette} />}
      shortcuts={{
        rows,
        // The palette's own registry, built only while the dialog shows it.
        commands: shortcutsOpen.value
          ? paletteCommands(paletteContext(t, locale, palette), palette.onSelect)
          : undefined,
        open: shortcutsOpen.value,
        onOpen: () => shortcutsOpen.value = true,
        onClose: () => shortcutsOpen.value = false,
        singleKeys: singleKeys.on.value,
        onSingleKeys: singleKeys.set,
        inMenu: hasFinePointer(),
      }}
      groupPicker={{
        groups: groupsStore.groups.value,
        selectedId: selectionStore.groupId.value,
        onSelect: switchGroup,
      }}
      user={shellUser(user, guest, emailStore.status.value?.email)}
      // The profile's Account section offers the code itself; the banner would only repeat it
      // there, and `/profile` shows that section from `md` up. With nothing to show it is left
      // out, because the frame keeps a margin under any banner it gets.
      // The support view comes first and replaces the rest: the operator can answer none of them.
      banner={supportView
        ? supportView.banner
        : guest
        ? location.startsWith(GUEST_PATHS.keep) || bannerHidden.value ? undefined : (
          <GuestBanner
            wipeAt={demoMode.value ? nextPacificMidnight(new Date()) : null}
            signUpUrl={demoSignUpUrl.value}
            task={demoMode.value ? guestBannerTask(guestTask, user.id, location) : null}
            navigate={navigate}
            onDismiss={() => {
              hideGuestBanner(user.id)
              bannerHidden.value = true
            }}
          />
        )
        : signInReviewStore.review.value
        ? <SignInReviewNotice onReview={() => void signInReviewStore.show()} />
        : location === profilePath("account") || location === SCREEN_PATHS.profile ||
            !showsEmailBanner(emailStore.status.value)
        ? undefined
        : <EmailBanner status={emailStore.status.value} navigate={navigate} />}
      connection={wsStatus}
      unreadCount={notificationsStore.unreadCount.value}
      currentPath={routed ? location : undefined}
      wide={review}
      navigate={navigate}
      onSignOut={onSignOut}
      language={languageChoice()}
      notes={notes}
    >
      {children}
      {dialog}
      {guestRefusal.value && (
        <GuestRefusalDialog
          demo={demoMode.value}
          signUpUrl={demoSignUpUrl.value}
          action={guestRefusal.value}
          navigate={navigate}
          onClose={() => guestRefusal.value = null}
        />
      )}
      {notes && <NewNoteLayer navigate={navigate} />}
      <FeedbackLayer />
      <SignInReviewLayer />
    </AppFrame>
  )
}

/** Wires the signed-out `PublicFrame` to this app's router and `signOut`. */
export function PublicFrame(
  { canSignOut, children }: { canSignOut: boolean; children: ComponentChildren },
) {
  const [, navigate] = useLocation()
  // No queue is open before sign-in finishes, so this sign-out never has one to ask about.
  const onSignOut = useSignOutNow()
  return (
    <PublicFrameScreen
      canSignOut={canSignOut}
      navigate={navigate}
      onSignOut={onSignOut}
      language={languageChoice()}
    >
      {children}
    </PublicFrameScreen>
  )
}
