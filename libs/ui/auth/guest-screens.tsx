import type { JSX } from "preact"
import { useId, useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { followLinkClick } from "@spy4x/preact-ui/link"
import { useFormat } from "@spy4x/preact-ui/format"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSpinner } from "@spy4x/preact-ui/loading-spinner"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { Rich } from "@spy4x/preact-ui/i18n"
import { AuthCard } from "./auth-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Navigate, SCREEN_PATHS, withNext } from "../shell/progressive.tsx"
import { useWaited } from "../notes/notes-screen.tsx"
import {
  GUEST_PATHS,
  type GuestTakenChoice,
  GuestTakenScreen,
  type GuestTakenScreenProps,
  type KeepMethod,
  KeepScreen,
  type KeepScreenProps,
  WordDivider,
} from "./guest-keep-screens.tsx"

export {
  GUEST_PATHS,
  type GuestTakenChoice,
  GuestTakenScreen,
  type GuestTakenScreenProps,
  type KeepMethod,
  KeepScreen,
  type KeepScreenProps,
  WordDivider,
}

/** Guest entry, including confirmation on the public demo. */
export type TryState =
  | { kind: `notice` }
  | { kind: "working" }
  /** Too many new accounts from this network: `message` says how long to wait. */
  | { kind: "rate-limited"; message: string }
  /** The runtime config or guest request failed. */
  | { kind: "failed" }
  /** A full account is open in this browser: no guest is made. */
  | { kind: "signed-in" }
  /** Guest accounts are turned off here. */
  | { kind: "off" }

export interface TryScreenProps {
  state: TryState
  onStart: () => void
  navigate?: Navigate
}

/** Show the demo notice immediately. Only the opening spinner waits 300 ms. */
export function TryScreen({ state, onStart, navigate }: TryScreenProps): JSX.Element | null {
  const noticeId = useId()
  const waited = useWaited(state.kind === "working")
  const t = useAppText()
  const signUp = (variant: "primary" | "ghost") => (
    <Button
      href={SCREEN_PATHS.signUp}
      navigate={navigate}
      variant={variant}
      class="w-full"
      data-e2e="try-sign-up"
    >
      {t.t(variant === "primary" ? `GuestScreens.createAccount` : `GuestScreens.createInstead`)}
    </Button>
  )
  switch (state.kind) {
    case `notice`:
      return (
        <AuthCard title={t.t(`GuestScreens.tryTitle`)} focusTitle>
          <div id={noticeId} class="space-y-2 text-sm">
            <p>{t.t(`GuestScreens.dailyWipe`)}</p>
            <p>{t.t(`AuthScreen.demoGuestDetails`)}</p>
          </div>
          <Button
            type="button"
            class="w-full"
            data-e2e="try-start"
            aria-describedby={noticeId}
            onClick={onStart}
          >
            {t.t(`GuestScreens.tryNow`)}
          </Button>
        </AuthCard>
      )
    case "working":
      if (!waited) return null
      return (
        <AuthCard title={t.t(`GuestScreens.tryTitle`)} e2e="try-working">
          <p role="status" class="flex items-center gap-3 text-sm">
            <LoadingSpinner size="sm" />
            {t.t(`GuestScreens.opening`)}
          </p>
        </AuthCard>
      )
    case "rate-limited":
      return (
        <AuthCard
          title={t.t(`GuestScreens.rateLimited`)}
          description={state.message}
          e2e="try-rate-limited"
        >
          {signUp("primary")}
        </AuthCard>
      )
    case "failed":
      return (
        <AuthCard
          title={t.t(`GuestScreens.failed`)}
          description={t.t(`GuestScreens.failedText`)}
          e2e="try-failed"
        >
          <Stack gap="sm">
            <Button type="button" class="w-full" onClick={onStart} data-e2e="try-again">
              {t.t(`GuestScreens.tryAgain`)}
            </Button>
            {signUp("ghost")}
          </Stack>
        </AuthCard>
      )
    case "signed-in":
      return (
        <AuthCard
          title={t.t(`GuestScreens.signedIn`)}
          description={t.t(`GuestScreens.signedInText`)}
          e2e="try-signed-in"
        >
          <Button href={SCREEN_PATHS.profile} navigate={navigate} class="w-full">
            {t.t(`GuestScreens.openApp`)}
          </Button>
        </AuthCard>
      )
    case "off":
      return (
        <AuthCard
          title={t.t(`GuestScreens.off`)}
          description={t.t(`GuestScreens.offText`)}
          e2e="try-off"
        >
          {signUp("primary")}
        </AuthCard>
      )
  }
}

/** Focuses the page's first heading, making it focusable first; nothing when there is none. */
export function focusPageHeading(page: Document): void {
  const heading = page.querySelector<HTMLElement>("main h1") ?? page.querySelector("h1")
  if (!heading) return
  if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1
  heading.focus()
}

/** The website's legal pages, as full addresses: the website is on a host of its own. */
export interface TryLegalLinks {
  /** `null` when the website has no terms page: the line then names the privacy notice alone. */
  terms: string | null
  privacy: string
}

/** A link to the website from sign-up: a new tab keeps what is typed, and its name says so. */
export function NewTabLink(
  { href, class: className, children }: { href: string; class: string; children: string },
): JSX.Element {
  const t = useAppText()
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" class={className}>
      {children}
      <span class="sr-only">{t.t(`ApiDocsLink.newTab`)}</span>
    </a>
  )
}

/**
 * What a person agrees to on sign-up, with the legal pages as links when the website is known.
 * `guest` words it for both choices, trying the app and creating an account, so it shows once.
 */
export function TermsLine(
  { legal, guest = false }: { legal: TryLegalLinks | null; guest?: boolean },
): JSX.Element {
  const t = useAppText()
  const link = (href: string | null | undefined) => (text: string) =>
    href
      ? <NewTabLink href={href} class="underline hover:text-foreground">{text}</NewTabLink>
      : text
  const key = legal?.terms === null
    ? `GuestScreens.privacyOnly`
    : guest
    ? `GuestScreens.termsForBoth`
    : `GuestScreens.terms`
  return (
    <p class="text-pretty text-xs leading-5 text-muted" data-e2e="terms-line">
      <Rich
        parts={t.parts(key)}
        tags={{ terms: link(legal?.terms), privacy: link(legal?.privacy) }}
      />
    </p>
  )
}

/** The "Try it now" block at the top of the sign-up card: the page's one accent button. */
export function TryItNow(
  { demo = false, navigate, next = null, legal = null }: {
    demo?: boolean
    navigate?: Navigate
    next?: string | null
    legal?: TryLegalLinks | null
  },
): JSX.Element {
  const t = useAppText()
  return (
    <div class="flex flex-col gap-2" data-e2e="try-it-now">
      <Button href={withNext(GUEST_PATHS.try, next)} navigate={navigate} class="w-full">
        {t.t(`GuestScreens.tryNow`)}
      </Button>
      <p class="text-sm text-muted">
        {t.t(demo ? `GuestScreens.dailyWipe` : `GuestScreens.tryLine`)}
      </p>
      <TermsLine legal={legal} guest />
    </div>
  )
}

/**
 * The block under the sign-in card for a person with no account: an outline button to the guest
 * entry and its line. Outside the card, so a returning person's Tab path finishes every way into
 * their own account first.
 */
export function NoAccountYet(
  { demo, navigate, next = null }: { demo: boolean; navigate?: Navigate; next?: string | null },
): JSX.Element {
  const t = useAppText()
  return (
    <section
      class="flex flex-col items-center gap-2 border-t border-subtle pt-6 text-center"
      aria-labelledby="no-account-yet"
      data-e2e="no-account-yet"
    >
      <p id="no-account-yet" class="text-sm font-medium">{t.t(`GuestScreens.noAccount`)}</p>
      <Button
        href={withNext(GUEST_PATHS.try, next)}
        navigate={navigate}
        variant="outline"
        class="w-full"
        data-e2e="try-from-sign-in"
      >
        {t.t(`GuestScreens.tryWithout`)}
      </Button>
      <p class="text-sm text-muted">
        {t.t(demo ? `GuestScreens.tryFromSignInDemo` : `GuestScreens.tryFromSignIn`)}
      </p>
    </section>
  )
}

/** The sentence a demo guest reads in the banner: when the wipe comes, in their own time. */
export function demoWipeLine(t: Translator<string>, wipeTime: string): string {
  // A no-break space keeps "2:00 PM" on one line.
  return t.t(`GuestScreens.demoWipe`, { time: wipeTime.replace(/\s/g, "\u00a0") })
}

/** The one thing the banner asks a demo guest to try. */
export interface GuestBannerTask {
  href: string
  /** An `app` string whose link words are in `<task>…</task>`. */
  message: string
}

/** The banner's links. On a phone each is 44 px tall to tap, while the focus ring hugs the text. */
const BANNER_LINK =
  "rounded-sm max-sm:relative max-sm:inline-block max-sm:after:absolute max-sm:after:inset-x-0 max-sm:after:content-[''] font-medium text-link underline underline-offset-2 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"

/**
 * The guest banner, in the frame's banner slot: what a guest account is, and the way to
 * keep it. `wipeAt` is the demo's next nightly wipe, on the demo only; the banner shows it in the
 * person's own time and clock. The demo's banner offers no way to keep an account that the night
 * deletes: it links to the real product's sign-up page (`signUpUrl`) instead, when there is one.
 * The demo's banner also offers `task`, when the app has one to show.
 */
export function GuestBanner(
  { wipeAt, signUpUrl, task = null, onDismiss, navigate }: {
    wipeAt: Date | null
    signUpUrl: string | null
    task?: GuestBannerTask | null
    onDismiss: () => void
    navigate?: Navigate
  },
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  const box = useRef<HTMLDivElement>(null)
  // For a control that leaves with the focus on it: the page's heading takes it, not the body.
  const focusHeadingNext = () => {
    const page = box.current?.ownerDocument
    if (page) setTimeout(() => focusPageHeading(page), 0)
  }
  return (
    <div ref={box} class="contents">
      <Notice
        live={false}
        data-e2e="guest-banner"
        onDismiss={() => {
          focusHeadingNext()
          onDismiss()
        }}
        dismissLabel={t.t(`GuestScreens.hide`)}
        action={wipeAt ? undefined : (
          <Button
            href={GUEST_PATHS.keep}
            navigate={navigate}
            variant="outline"
            size="sm"
            data-e2e="guest-banner-keep"
          >
            {t.t(`GuestScreens.keep`)}
          </Button>
        )}
      >
        {wipeAt ? demoWipeLine(t, format.time(wipeAt)) : t.t(`GuestScreens.banner`)}
        {wipeAt && signUpUrl && (
          <>
            {" "}
            {/* With a task under it, this link's tap area grows upward only. */}
            <a
              href={signUpUrl}
              class={`${BANNER_LINK} ${
                task ? "max-sm:after:-top-6 max-sm:after:bottom-0" : "max-sm:after:-inset-y-3"
              }`}
            >
              {t.t(`GuestScreens.createRealAccount`)}
            </a>
          </>
        )}
        {wipeAt && task && (
          <>
            {/* A wider space than a word space, and like it gone where the line breaks. */}
            <span class="[word-spacing:0.5em]">&#32;</span>
            <span class="max-sm:block sm:inline-block">
              <Rich
                parts={t.parts(task.message)}
                tags={{
                  task: (words) => (
                    <a
                      href={task.href}
                      class={`${BANNER_LINK} max-sm:after:top-0 max-sm:after:-bottom-6`}
                      onClick={(event) => {
                        // A click left to the browser leaves this page and its focus alone.
                        if (followLinkClick(event, { href: task.href, navigate })) {
                          focusHeadingNext()
                        }
                      }}
                    >
                      {words}
                    </a>
                  ),
                }}
              />
            </span>
          </>
        )}
      </Notice>
    </div>
  )
}

/**
 * Asked before a guest signs out: a guest account has no sign-in method, so signing out
 * loses it. On the demo, a real account starts fresh.
 */
export function GuestSignOutDialog(
  { demo = false, signUpUrl, onKeep, onSignOut, onCancel }: {
    demo?: boolean
    signUpUrl?: string | null
    onKeep: () => void
    onSignOut: () => void
    onCancel: () => void
  },
): JSX.Element {
  const t = useAppText()
  return (
    <Modal
      open
      title={t.t(`GuestScreens.signOutTitle`)}
      ariaDescribedBy="guest-sign-out-text"
      onClose={onCancel}
      cancelLabel={t.t(`EmailScreen.cancel`)}
      dataE2E="guest-sign-out"
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onCancel} data-e2e="guest-sign-out-cancel">
            {t.t(`EmailScreen.cancel`)}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={onSignOut}
            data-e2e="guest-sign-out-anyway"
          >
            {t.t(`GuestScreens.signOutAnyway`)}
          </Button>
          {demo
            ? signUpUrl && <Button href={signUpUrl}>{t.t(`GuestScreens.createRealAccount`)}</Button>
            : (
              <Button type="button" onClick={onKeep} data-e2e="guest-sign-out-keep">
                {t.t(`GuestScreens.keep`)}
              </Button>
            )}
        </>
      }
    >
      <p id="guest-sign-out-text">
        {t.t(`GuestScreens.signOutText`)}
        {demo && ` ${t.t(`GuestScreens.dailyWipe`)}`}
        {demo && signUpUrl && ` ${t.t(`GuestScreens.noTransfer`)}`}
      </p>
    </Modal>
  )
}
