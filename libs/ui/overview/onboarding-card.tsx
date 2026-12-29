import type { JSX } from "preact"
import { useLayoutEffect, useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { IconChevronDown } from "@spy4x/preact-icons"
import { Stack } from "@spy4x/preact-ui/layout"
import { OnboardingChecklist, type OnboardingStep } from "@spy4x/preact-ui/onboarding-checklist"
import { Tour, type TourStep } from "@spy4x/preact-ui/tour"
import type { PlanRefusals } from "@domain/billing"
import type { OnboardingSteps } from "@domain/identity"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAppText } from "../shell/i18n.ts"
import { focusPageHeading, GUEST_PATHS } from "../auth/guest-screens.tsx"
import {
  GROUP_PATHS,
  type Navigate,
  NOTE_PATHS,
  profilePath,
  SCREEN_PATHS,
} from "../shell/progressive.tsx"
import { TOUR_TARGETS } from "./tour-targets.ts"

/**
 * Shown when closing the card or the tour could not be saved and the server gave no message, by its
 * key in the `app` catalog.
 */
export const ONBOARDING_FAILURE = `OnboardingCard.failed`

/**
 * The first steps in the order a new person takes them, each with the link to the page that does
 * it. `groupId` is the person's selected group, where an invitation is made; without one the
 * step opens the groups page. For a guest the e-mail step is "Keep your account", and
 * the invitation and notification steps wait until the account is kept, since both are refused.
 * With `notes` off (`SPA_NOTES=false`) there is no note step and no step names notes, so a guest
 * gets only "Keep your account". A step the group's plan refuses outright (`refused`: no note at a
 * note cap of 0, no invitation at a member cap of 1) is left out. The words are `t`'s.
 */
export function onboardingSteps(
  t: Translator<string>,
  steps: OnboardingSteps,
  groupId: string | null,
  navigate?: Navigate,
  guest = false,
  notes = true,
  refused: Partial<PlanRefusals> = {},
  demo = false,
): OnboardingStep[] {
  const every: OnboardingStep[] = [
    {
      id: "email",
      title: t.t(`OnboardingCard.emailTitle`),
      description: t.t(`OnboardingCard.emailText`),
      done: steps.emailVerified,
      action: { label: t.t(`OnboardingCard.emailAction`), href: SCREEN_PATHS.email, navigate },
    },
    {
      id: "note",
      title: t.t(`OnboardingCard.noteTitle`),
      description: t.t(`OnboardingCard.noteText`),
      done: steps.noteCreated,
      action: { label: t.t(`OnboardingCard.noteAction`), href: NOTE_PATHS.new, navigate },
    },
    {
      id: "invite",
      title: demo && steps.memberInvited
        ? t.t(`OnboardingCard.inviteDemoTitle`)
        : t.t(`OnboardingCard.inviteTitle`),
      description: t.t(notes ? `OnboardingCard.inviteText` : `OnboardingCard.inviteTextPlain`),
      done: steps.memberInvited,
      action: {
        label: t.t(`OnboardingCard.inviteAction`),
        href: groupId ? GROUP_PATHS.members(groupId) : SCREEN_PATHS.groups,
        navigate,
      },
    },
    {
      id: "notifications",
      title: t.t(`OnboardingCard.notificationsTitle`),
      description: t.t(`OnboardingCard.notificationsText`),
      done: steps.notificationsOn,
      action: {
        label: t.t(`OnboardingCard.notificationsAction`),
        href: profilePath("notifications"),
        navigate,
      },
    },
    {
      id: "two-factor",
      title: t.t(`OnboardingCard.twoFactorTitle`),
      description: t.t(`OnboardingCard.twoFactorText`),
      done: steps.twoFactorOn,
      action: {
        label: t.t(`OnboardingCard.twoFactorAction`),
        href: profilePath("security"),
        navigate,
      },
    },
  ]
  const all = every.filter((step) =>
    step.id === "note" ? notes && !refused.notes : step.id === "invite" ? !refused.members : true
  )
  if (!guest) return all
  const keep: OnboardingStep = {
    id: "keep",
    title: t.t(`OnboardingCard.keep`),
    description: t.t(`OnboardingCard.keepText`),
    done: false,
    action: { label: t.t(`OnboardingCard.keep`), href: GUEST_PATHS.keep, navigate },
  }
  return [keep, ...all.filter((step) => step.id === "note")]
}

/**
 * The tour: the main screens, each shown by the control that opens it, in `t`'s words. With
 * `notes` off the rail has no Notes link, so the tour starts at Groups and names no notes.
 */
export function tourSteps(t: Translator<string>, notes = true): TourStep[] {
  const all: TourStep[] = [
    {
      id: "notes",
      target: TOUR_TARGETS.notes,
      title: t.t(`OnboardingCard.tourNotesTitle`),
      body: t.t(`OnboardingCard.tourNotesText`),
      placement: "right",
    },
    {
      id: "groups",
      target: TOUR_TARGETS.groups,
      title: t.t(`OnboardingCard.tourGroupsTitle`),
      body: t.t(notes ? `OnboardingCard.tourGroupsText` : `OnboardingCard.tourGroupsTextPlain`),
      placement: "right",
    },
    {
      id: "notifications",
      target: TOUR_TARGETS.notifications,
      title: t.t(`OnboardingCard.tourNotificationsTitle`),
      body: t.t(`OnboardingCard.tourNotificationsText`),
      placement: "right",
    },
    {
      id: "profile",
      target: TOUR_TARGETS.profile,
      title: t.t(`OnboardingCard.tourProfileTitle`),
      body: t.t(`OnboardingCard.tourProfileText`),
      placement: "right",
    },
  ]
  return notes ? all : all.filter((step) => step.id !== "notes")
}

/**
 * The tour's Go to button, named by the place only: the account button's name goes on with the
 * person's address ("Account: ada@example.com"), which would wrap the button to two lines.
 */
export function tourGoToLabel(t: Translator<string>, targetName: string): string {
  const place = targetName.split(`:`)[0].trim()
  return place ? t.t(`OnboardingCard.goTo`, { place }) : t.t(`OnboardingCard.goToHighlighted`)
}

/** What {@link OnboardingCard} takes. */
export interface OnboardingCardProps {
  /** Which first steps the person's own data says are done. */
  steps: OnboardingSteps
  /** The person's selected group, for the invitation step's link. */
  groupId: string | null
  /** The app's router, for the steps that open another page. */
  navigate?: Navigate
  /** The person is a guest: the steps lead to keeping the account first. */
  guest?: boolean
  /** The demo explains the completed invite. A guest's card starts collapsed without a keep step. */
  demo?: boolean
  /** Whether the notes example is on; left out, it is. Off, no step or tour stop names notes. */
  notes?: boolean
  /** What the group's plan refuses outright: those steps are left out. Left out, nothing is. */
  refused?: Partial<PlanRefusals>
  /** Called by Dismiss and, once every step is done, by Finish. The app stops rendering the card. */
  onDismiss: () => void
  /**
   * Why the last Dismiss or tour answer was not saved, shown under the card: {@link ONBOARDING_FAILURE}
   * or the server's own message.
   */
  error?: string | null
  /** Whether the tour is still offered: the person has neither finished nor skipped it. */
  tourOffered: boolean
  tourOpen: boolean
  /** The tour step shown. */
  tourIndex: number
  /** Called by "Take the tour". */
  onTourStart: () => void
  /** Called by the tour's Next and Back. */
  onTourIndexChange: (index: number) => void
  /**
   * Called when the tour is over: Done, Skip, ×, Escape or Go to in the tour, or "Skip the tour" on
   * the card. The app closes the tour and stops offering it.
   */
  onTourEnd: () => void
}

/**
 * The first-steps card of the home page: preact-components' `OnboardingChecklist` over this
 * template's five steps (four with the notes off), and its `Tour` over the main screens. It holds no state: the steps tick
 * themselves from `steps`, and the app owns what is dismissed and where the tour stands.
 *
 * The tour is offered on the card, never opened unasked. "Skip the tour" on the card, and Done,
 * Skip tour, Close and Escape in the tour, move focus to the card's heading. The library would hand
 * focus back to "Take the tour", which leaves with the offer, or to the step's target, which a
 * narrow window hides, so focus would be lost there. Go to also ends the tour, but leaves focus
 * where its click on the target put it: taking it away would close the account menu it opened.
 *
 * With no step to list the checklist draws nothing, so the tour offer stands in a box of its own,
 * and where focus would move to the card's heading it moves to the page's.
 */
export function OnboardingCard(
  {
    steps,
    groupId,
    navigate,
    guest = false,
    demo = false,
    notes = true,
    refused,
    onDismiss,
    error = null,
    tourOffered,
    tourOpen,
    tourIndex,
    onTourStart,
    onTourIndexChange,
    onTourEnd,
  }: OnboardingCardProps,
): JSX.Element {
  const card = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDetailsElement>(null)
  const t = useAppText()
  /** Set when the person ends the tour: the control that had focus is about to leave the page. */
  const ended = useRef(false)
  const end = () => {
    ended.current = true
    onTourEnd()
  }

  // After the library's own hand-back, which runs first (a child's layout effect).
  useLayoutEffect(() => {
    if (!ended.current || tourOpen) return
    ended.current = false
    const heading = card.current?.querySelector<HTMLElement>(`[role="region"] h2`)
    if (heading) heading.focus()
    else if (card.current) focusPageHeading(card.current.ownerDocument)
  }, [tourOffered, tourOpen])

  // A Dismiss that was not saved brings the card back: the row opens, so the card is seen. A
  // cleared error never closes it, which would hide the button the person just pressed.
  useLayoutEffect(() => {
    if (error !== null && row.current) row.current.open = true
  }, [error])

  const list = onboardingSteps(t, steps, groupId, navigate, guest, notes, refused, demo)
    .filter((step) => !(demo && step.id === "keep"))
  const offer = tourOffered
    ? (
      <span class="inline-flex flex-wrap items-center gap-2" data-e2e="onboarding-tour-offer">
        {t.t(`OnboardingCard.tourOffer`)}
        <Button
          variant="secondary"
          size="sm"
          class="min-h-11 sm:min-h-8"
          onClick={onTourStart}
          data-e2e="onboarding-tour-start"
        >
          {t.t(`OnboardingCard.tourStart`)}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          class="min-h-11 sm:min-h-8"
          onClick={end}
          data-e2e="onboarding-tour-skip"
        >
          {t.t(`OnboardingCard.tourSkip`)}
        </Button>
      </span>
    )
    : undefined
  const checklist = list.length > 0
    ? (
      <OnboardingChecklist
        title={t.t(`OnboardingCard.title`)}
        steps={list}
        onDismiss={onDismiss}
        // The card never takes the screen's one primary action: on the notes list that is the
        // page header's "New note".
        actionVariant="secondary"
        description={offer}
      />
    )
    : offer && (
      <div class="rounded-xl border border-subtle bg-surface px-4 py-3 text-sm">{offer}</div>
    )

  return (
    <div ref={card} data-e2e="onboarding">
      <Stack gap="sm">
        {demo && guest && list.length > 0
          ? (
            <details ref={row} class="group/steps">
              <summary class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-subtle bg-surface px-4 py-3 text-sm font-medium group-open/steps:mb-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus [&::-webkit-details-marker]:hidden">
                {t.t(`OnboardingCard.firstSteps`)}
                <IconChevronDown
                  aria-hidden="true"
                  class="size-4 shrink-0 transition-transform group-open/steps:rotate-180"
                />
              </summary>
              {checklist}
            </details>
          )
          : checklist}
        <ErrorState
          message={error === ONBOARDING_FAILURE ? t.t(ONBOARDING_FAILURE) : error}
          dataE2E="onboarding-error"
        />
      </Stack>
      <Tour
        steps={tourSteps(t, notes)}
        open={tourOpen}
        index={tourIndex}
        onIndexChange={onTourIndexChange}
        onClose={(reason) => reason === "goto" ? onTourEnd() : end()}
        goToLabel={(name) => tourGoToLabel(t, name)}
      />
    </div>
  )
}
