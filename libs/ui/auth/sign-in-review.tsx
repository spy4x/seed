import type { JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { OnDay } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Modal } from "@spy4x/preact-ui/modal"
import { Notice } from "@spy4x/preact-ui/notice"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import type { SignInReview, SignInReviewAnswer } from "@domain/identity"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { type Navigate, profilePath, ScreenForm } from "../shell/progressive.tsx"
import { focusPageHeading } from "./guest-screens.tsx"
import {
  isWrongPassword,
  MethodDetails,
  SIGN_IN_METHODS_LOAD_FAILURE,
  signInMethodName,
} from "./sign-in-methods.tsx"

/**
 * The notice every signed-in page shows after a password reset, while the account has other ways in
 * from before it, or a Telegram chat linked while it asked. It has no close button: an answer in the dialog ends it.
 */
export function SignInReviewNotice({ onReview }: { onReview: () => void }): JSX.Element {
  const t = useAppText()
  return (
    <Notice
      tone="warning"
      data-e2e="sign-in-review-notice"
      action={
        <Button
          type="button"
          variant="outline"
          size="sm"
          class={TOUCH_TARGET}
          onClick={onReview}
          data-e2e="sign-in-review-open"
        >
          {t.t(`SignInReview.review`)}
        </Button>
      }
    >
      {t.t(`SignInReview.notice`)}
    </Notice>
  )
}

export interface SignInReviewDialogProps {
  open: boolean
  /** The ways in to keep or remove; `null` once there is nothing to review. */
  review: SignInReview | null
  /** The list is being read. */
  loading: boolean
  /** The list could not be read: "Try again" stands in for it. */
  loadFailed: boolean
  /** The answer being saved, if any. */
  pending: SignInReviewAnswer["answer"] | null
  /** Why the last answer was not saved. */
  error: Message | null
  onRetry: () => void
  onAnswer: (answer: SignInReviewAnswer["answer"], password: string) => void
  onClose: () => void
  navigate?: Navigate
}

/**
 * Lists a person's other ways in after a password reset, and asks for one answer about all of them
 * with the password. Closing it means later. Focus returns to "Review" then, and goes to the page's
 * heading after following the Security link or once nothing is left to review.
 */
export function SignInReviewDialog(
  { open, review, loading, loadFailed, onRetry, onClose, navigate, ...answer }:
    SignInReviewDialogProps,
): JSX.Element {
  const t = useAppText()
  // The document the dialog was open in, for after its content is gone.
  const page = useRef<Document | null>(null)
  const goingToSecurity = useRef(false)
  useEffect(() => {
    if (open) return
    // `Modal` gives focus back in its own effect, which runs before this one.
    if (page.current && (!review || goingToSecurity.current)) focusPageHeading(page.current)
    goingToSecurity.current = false
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.t(`SignInReview.title`)}
      cancelLabel={t.t(`EmailScreen.close`)}
      dataE2E="sign-in-review-dialog"
    >
      {/* `Modal` drops this when it closes, and the typed password with it. */}
      <div ref={(box) => void (page.current = box?.ownerDocument ?? page.current)}>
        {loadFailed ? <LoadFailed loading={loading} onRetry={onRetry} /> : loading || !review
          ? (
            <p
              tabIndex={-1}
              autofocus
              class="text-sm text-muted focus:outline-hidden"
              data-e2e="sign-in-review-loading"
            >
              {t.t(`SignInMethods.loading`)}
            </p>
          )
          : (
            <ReviewForm
              review={review}
              onClose={onClose}
              navigate={navigate && ((href) => {
                goingToSecurity.current = true
                navigate(href)
              })}
              {...answer}
            />
          )}
      </div>
    </Modal>
  )
}

/** Stands in for the list when it could not be read. The button keeps focus while it reads again. */
function LoadFailed(
  { loading, onRetry }: { loading: boolean; onRetry: () => void },
): JSX.Element {
  const t = useAppText()
  const retry = useRef<HTMLButtonElement>(null)
  useEffect(() => retry.current?.focus(), [])
  return (
    <Stack>
      <ErrorState message={t.t(SIGN_IN_METHODS_LOAD_FAILURE)} />
      <DialogActions>
        <Button
          ref={retry}
          type="button"
          variant="secondary"
          busy={loading}
          busyLabel={t.t(`SignInMethods.reloading`)}
          onClick={onRetry}
          data-e2e="sign-in-review-retry"
        >
          {t.t(`EmailScreen.tryAgain`)}
        </Button>
      </DialogActions>
    </Stack>
  )
}

/** The list and the answers. Focus starts on its first words, so the choice is read before made. */
function ReviewForm(
  { review, pending, error, onAnswer, onClose, navigate }:
    & Pick<SignInReviewDialogProps, "pending" | "error" | "onAnswer" | "onClose" | "navigate">
    & { review: SignInReview },
): JSX.Element {
  const t = useAppText()
  const [password, setPassword] = useState(``)
  const intro = useRef<HTMLParagraphElement>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  function choose(answer: SignInReviewAnswer["answer"]) {
    if (!passwordInput.current?.form?.reportValidity()) return
    intro.current?.focus()
    onAnswer(answer, password)
  }
  // `autofocus` places focus as the dialog opens; this does once the list has been read.
  useEffect(() => intro.current?.focus(), [])
  useEffect(() => {
    if (!error) return
    passwordInput.current?.focus()
    passwordInput.current?.form?.scrollIntoView({ block: `end` })
  }, [error])
  const wrongPassword = isWrongPassword(error)
  const refusal = messageText(t, error)
  const { methods } = review
  const hasChat = methods.some((method) => method.kind === `telegram`)
  return (
    <ScreenForm pending={pending !== null} onSubmit={() => passwordInput.current?.focus()}>
      <Stack>
        <p
          ref={intro}
          tabIndex={-1}
          autofocus
          class="text-sm text-muted focus:outline-hidden"
          data-e2e="sign-in-review-intro"
        >
          <Rich
            parts={t.parts(`SignInReview.intro`)}
            tags={{ date: () => <OnDay at={review.resetAt} /> }}
          />
        </p>
        <ul
          class="divide-y divide-subtle border-y border-subtle"
          data-e2e="sign-in-review-list"
        >
          {methods.map((method) => (
            <li key={method.id} class="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:gap-4">
              <span class="shrink-0 font-medium sm:w-24">
                {method.kind === `telegram`
                  ? t.t(`ProfileTelegram.title`)
                  : signInMethodName(t, method.kind)}
              </span>
              <span class="min-w-0 text-muted">
                {method.kind === `telegram`
                  ? (
                    <Rich
                      parts={t.parts(`ProfileTelegram.linked`)}
                      tags={{ day: () => <OnDay at={method.createdAt} /> }}
                    />
                  )
                  : <MethodDetails method={method} />}
              </span>
            </li>
          ))}
        </ul>
        {methods.length > 1 && (
          <p>
            <Link
              href={profilePath("security")}
              navigate={navigate}
              onClick={onClose}
              class="inline-flex min-h-11 items-center text-sm text-link underline sm:min-h-9"
              data-e2e="sign-in-review-security"
            >
              {t.t(`SignInReview.someInSecurity`)}
            </Link>
          </p>
        )}
        <div class="space-y-2 text-sm">
          {(!hasChat || methods.length > 1) && (
            <p>
              {t.t(
                methods.some((method) => method.current)
                  ? `SignInReview.removingCurrent`
                  : `SignInReview.removing`,
              )}
            </p>
          )}
          {methods.some((method) => method.kind === `passkey`) && (
            <p>{t.t(`SignInReview.passkeysToo`)}</p>
          )}
          {hasChat && (
            <p>
              {t.t(methods.length === 1 ? `SignInReview.telegramOnly` : `SignInReview.telegramToo`)}
            </p>
          )}
        </div>
        <Field
          id="sign-in-review-password"
          error={wrongPassword ? refusal : null}
          label={t.t(`SignInReview.password`)}
          hint={t.t(`SignInReview.passwordHint`)}
          required
        >
          <Input
            ref={passwordInput}
            data-e2e="sign-in-review-password"
            name="password"
            type="password"
            autocomplete="current-password"
            value={password}
            onInput={(event) => setPassword(event.currentTarget.value)}
            required
          />
        </Field>
        <ErrorState message={wrongPassword ? null : refusal} />
        <DialogActions>
          <Button
            type="button"
            variant="outline"
            busy={pending === `keep`}
            busyLabel={t.t(`SignInReview.keepBusy`)}
            onClick={() => choose(`keep`)}
            data-e2e="sign-in-review-keep"
          >
            {t.t(`SignInReview.keepAll`)}
          </Button>
          <Button
            type="button"
            variant="danger"
            onClick={() => choose(`remove`)}
            busy={pending === `remove`}
            busyLabel={t.t(`SignInReview.removeBusy`)}
            data-e2e="sign-in-review-remove"
          >
            {t.t(`SignInReview.removeAll`)}
          </Button>
        </DialogActions>
      </Stack>
    </ScreenForm>
  )
}
