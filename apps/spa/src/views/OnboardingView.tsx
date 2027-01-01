import { useEffect } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { pageHeading } from "@spy4x/preact-system/route-announcer"
import { ONBOARDING_FAILURE, OnboardingCard } from "@ui/overview/onboarding-card.tsx"
import { onboardingStore } from "../state/onboarding.ts"
import { selectionStore } from "../state/selection.ts"
import { isGuestSession } from "../state/guest.ts"
import { demoMode } from "../state/demo.ts"
import { notesOn } from "../modules.ts"
import { type PlanRefusalSources, usePlanRefusals } from "./plan-refusals.ts"

/**
 * The first-steps card under the page header of the page a new account lands on: the notes list,
 * or the overview with the notes off (`SPA_NOTES=false`), where it has no note step. It reads the
 * steps each time that page opens, so a step the person did on another page is ticked when they
 * come back, and follows hints only while it is on the page. After Dismiss the card leaves
 * and focus moves to the page's `<h1>`, the element a route change moves focus to.
 *
 * In the public demo (docs/demo.md) a guest's card starts collapsed and has no "Keep your
 * account" step, since the account is deleted that night; with no step left (no note step), only
 * the tour offer shows. There too the invitation step starts done: every account owns a sample
 * group whose members are already in it, so "Invite someone" would read as a task left undone.
 *
 * A step the selected group's plan refuses outright is left out (`usePlanRefusals`): the note step
 * at a note cap of 0, where the group gets no welcome note, and the invitation at a member cap of 1.
 */
export function OnboardingView(
  { store = onboardingStore, planSources }: {
    store?: typeof onboardingStore
    /** Where the selected group's plan is read, whose refusals leave steps out; tests replace it. */
    planSources?: PlanRefusalSources
  },
) {
  const [, navigate] = useLocation()
  const refused = usePlanRefusals(selectionStore.groupId.value, planSources)
  useEffect(() => {
    // Without an answer there is no card; the next visit to the page asks again.
    void store.open().catch(() => {})
    // A tour left open when the page closes is closed, and still offered on the next visit. Go to
    // is not that: it ends the tour.
    return store.close
  }, [])
  const status = store.status.value
  if (!status || !store.visible.value) return null
  const error = store.error.value
  return (
    <OnboardingCard
      steps={demoMode.value ? { ...status.steps, memberInvited: true } : status.steps}
      groupId={selectionStore.groupId.value}
      navigate={navigate}
      guest={isGuestSession()}
      demo={demoMode.value}
      notes={notesOn()}
      refused={refused}
      onDismiss={() => {
        // The card hides at once, before the server answers, so focus moves now.
        void store.dismiss()
        if (!store.visible.value) pageHeading()?.focus()
      }}
      error={error === null ? null : error || ONBOARDING_FAILURE}
      tourOffered={store.tourOffered.value}
      tourOpen={store.tourOpen.value}
      tourIndex={store.tourIndex.value}
      onTourStart={store.startTour}
      onTourIndexChange={(index) => store.tourIndex.value = index}
      onTourEnd={() => void store.endTour()}
    />
  )
}
