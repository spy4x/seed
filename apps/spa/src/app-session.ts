import { sessionState, signOutChosen } from "./state/session.ts"
import { isGuest } from "@domain/identity"
import { rememberSignIn } from "./state/last-sign-in.ts"
import { forgetReferral } from "./state/referral.ts"
import { groupsStore } from "./state/groups.ts"
import { notesStore } from "./state/notes.ts"
import { tagsStore } from "./state/tags.ts"
import { selectionStore } from "./state/selection.ts"
import { profileStore } from "./state/profile.ts"
import { membersStore } from "./state/members.ts"
import { importsStore } from "./state/imports.ts"
import { overviewStore } from "./state/overview.ts"
import { createChangeCheck, createPull } from "./state/pull.ts"
import { emailStore } from "./state/email.ts"
import { signInReviewStore } from "./state/sign-in-review.ts"
import { notificationsStore } from "./state/notifications.ts"
import { invitationsStore } from "./state/invitations.ts"
import { onboardingStore } from "./state/onboarding.ts"
import { preferencesState } from "./state/preferences.ts"
import { weeklyDigestStore } from "./state/weekly-digest.ts"
import { newNoteStore } from "./state/new-note.ts"
import { feedbackStore } from "./state/feedback.ts"
import { billingStore, refusalsBillingStore } from "./state/billing.ts"
import { clearSessionToasts } from "./state/toasts.ts"
import * as modules from "./modules.ts"

/** Reset synchronously, before a late read or a mounted page can act on the next session. */
export function watchAppSession(api = modules) {
  let previous: typeof sessionState.value | undefined
  let active: AbortController | undefined
  let cleanup: Promise<void> | undefined

  const unsubscribe = sessionState.subscribe((session) => {
    const { user, isMfaRequired, viewAs } = session
    if (!session.isReady) return
    const old = previous
    previous = session
    const changed = !old || old.user?.id !== user?.id ||
      old.viewAs?.operatorId !== viewAs?.operatorId || old.isMfaRequired !== isMfaRequired ||
      isGuest(old.user) !== isGuest(user)

    if (user && !isMfaRequired && !viewAs && (changed || user !== old?.user)) {
      signOutChosen.value = false
      api.rememberUser(user)
      forgetReferral()
    }
    if (!changed) return

    active?.abort()
    active = undefined
    const keepCache = Boolean(old?.viewAs || viewAs)
    if ((!user || isMfaRequired) && !keepCache) {
      api.forgetModules()
      if (!user) cleanup = signOutChosen.value ? api.wipeDevice() : api.wipeDeviceKeepingQueue()
    } else if (old?.user) api.stopChanges()

    signInReviewStore.reset()
    if (old?.user || !user || isMfaRequired || viewAs) {
      groupsStore.reset()
      membersStore.reset()
      notesStore.reset()
      tagsStore.reset()
      profileStore.reset()
      selectionStore.reset({ keepCache })
      emailStore.reset()
      billingStore.reset()
      refusalsBillingStore.reset()
      invitationsStore.reset()
      notificationsStore.reset()
      onboardingStore.reset()
      preferencesState.reset({ keepCache })
      weeklyDigestStore.reset()
      newNoteStore.reset()
      feedbackStore.reset()
      importsStore.reset()
      overviewStore.reset()
      clearSessionToasts()
    }
    if (!user || isMfaRequired) return
    active = new AbortController()
    const { signal } = active
    const userId = user.id
    if (!viewAs) selectionStore.start(userId)
    void rememberSignIn({ ...session, signal })
    // The REST read is the pull: it runs at start-up, after every reconnect and for every push
    // that is news, so a missed frame costs one read and never leaves the list wrong. A note
    // change moves its group's sequence, so the open group's notes are read again too, and the
    // device copy of every other group follows in the background.
    const reads = {
      userId,
      signal,
      advance(groupId: string, sequence: number) {
        if (!signal.aborted) api.advanceGroupCursor(groupId, sequence)
      },
      flushOutbox: viewAs ? () => Promise.resolve() : api.flushOutbox,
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
      weeklyDigest: weeklyDigestStore,
      copies: viewAs ? undefined : { pull: api.pullCopy },
    }
    // The banner asks for a code while the address waits for one.
    void emailStore.refresh()
    void signInReviewStore.refresh()
    // The calls port, the device copy, and what triggers the pull: the socket's hints, or without
    // the socket the page's own events and a timer (`modules.ts`).
    api.startModules(userId, { pull: createPull(reads), check: createChangeCheck(reads) })
    // After the calls port exists: the server keeps the first device's zone, as the sign-up one.
    if (!viewAs) preferencesState.start()
  })

  return {
    get cleanup() {
      return cleanup
    },
    stop() {
      unsubscribe()
      active?.abort()
      api.stopChanges()
    },
  }
}
