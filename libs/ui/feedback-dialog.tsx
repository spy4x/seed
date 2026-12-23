import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import type { FieldErrors } from "@spy4x/validation"
import { FEEDBACK_MESSAGE_MAX_LENGTH } from "@domain/feedback"
import { Button } from "@spy4x/preact-ui/button"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import { ScreenForm } from "./progressive.tsx"
import { useAppText } from "./i18n.ts"
import { fieldText, type Message, messageText } from "./message.ts"

/** Why the last send failed, by where it is shown. */
export interface FeedbackErrors {
  /** Each refused field by name, as the API's field errors say (`docs/api-errors.md`). */
  fields?: FieldErrors
  /** Shown under the form: a refusal tied to no field, or a send that got no answer. */
  form?: Message | null
}

/** Props of {@link FeedbackDialog}. */
export interface FeedbackDialogProps {
  open: boolean
  /** Escape, Cancel, the close button and a click outside; the app keeps the unsent text. */
  onClose: () => void
  message: string
  onMessageChange: (message: string) => void
  /** 1 to 5, or `null` for no rating. */
  rating: number | null
  onRatingChange: (rating: number | null) => void
  mayQuote: boolean
  onMayQuoteChange: (mayQuote: boolean) => void
  /** A send is on its way: the form is disabled and a second Enter is ignored. */
  pending: boolean
  errors: FeedbackErrors
  onSend: () => void
}

const RATINGS = [1, 2, 3, 4, 5]

/**
 * The Send feedback dialog, opened with `f` or the palette from any signed-in page: a message, an
 * optional rating from 1 to 5, and the consent to be quoted on the website. A refused field says
 * why under itself and takes focus; a refusal of the page the message came from, or of nothing in
 * particular, shows under the form.
 */
export function FeedbackDialog(props: FeedbackDialogProps): JSX.Element {
  const { open, pending, errors } = props
  const t = useAppText()
  const message = useRef<HTMLTextAreaElement>(null)
  const ratings = useRef<HTMLDivElement>(null)
  const fields = errors.fields ?? {}
  const messageError = fields.message ? fieldText(t, fields.message) : null
  const ratingError = fields.rating ? fieldText(t, fields.rating) : null
  // The page and the consent are no field a person can fix here, so their refusal is the form's.
  const other = fields.page ?? fields.mayQuote
  const formError = other ? fieldText(t, other) : messageText(t, errors.form)

  // Focus goes to the field to fix, else the message. A pending form is disabled, which drops
  // focus, so the effect runs again when `pending` turns off. It waits a microtask: this effect runs
  // before `Modal`'s own, and a field in a dialog that is not shown yet cannot take focus.
  useEffect(() => {
    if (!open || pending) return
    let live = true
    queueMicrotask(() => {
      if (!live) return
      const radio = ratings.current?.querySelector<HTMLInputElement>(`input:checked`)
      ;(ratingError && !messageError ? radio : message.current)?.focus()
    })
    return () => {
      live = false
    }
  }, [open, pending, errors, messageError, ratingError])

  return (
    <Modal
      open={open}
      onClose={props.onClose}
      title={t.t(`Feedback.title`)}
      cancelLabel={t.t(`Feedback.close`)}
      dataE2E="feedback-dialog"
      class="mt-16 sm:mt-auto sm:max-w-120"
    >
      <ScreenForm pending={pending} onSubmit={props.onSend}>
        <Stack>
          <Field id="feedback-message" label={t.t(`Feedback.message`)} error={messageError}>
            <Textarea
              ref={message}
              name="message"
              data-e2e="feedback-message"
              rows={5}
              // Not `required`: the browser's bubble would stop an empty send before the store,
              // and its error belongs under the field like every other one.
              aria-required="true"
              maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
              value={props.message}
              onInput={(event) => props.onMessageChange(event.currentTarget.value)}
            />
          </Field>
          <div ref={ratings}>
            <RadioChips
              legend={t.t(`Feedback.rating`)}
              name="rating"
              optionsClass="max-sm:[&>label]:min-w-11 max-sm:[&>label]:justify-center"
              hint={ratingError && (
                <span class="text-danger" data-e2e="feedback-rating-error">{ratingError}</span>
              )}
              value={props.rating === null ? `` : String(props.rating)}
              onChange={(value) => props.onRatingChange(value === `` ? null : Number(value))}
              options={[
                { value: ``, label: t.t(`Feedback.noRating`) },
                ...RATINGS.map((rating) => ({ value: String(rating), label: String(rating) })),
              ]}
            />
          </div>
          <Checkbox
            name="mayQuote"
            data-e2e="feedback-may-quote"
            checked={props.mayQuote}
            onChange={(event) => props.onMayQuoteChange(event.currentTarget.checked)}
          >
            {t.t(`Feedback.mayQuote`)}
          </Checkbox>
        </Stack>
        <Stack class="pt-4">
          <ErrorState message={formError} />
          <DialogActions>
            <Button
              type="button"
              variant="secondary"
              data-e2e="feedback-cancel"
              onClick={props.onClose}
            >
              {t.t(`Feedback.cancel`)}
            </Button>
            <Button
              type="submit"
              data-e2e="feedback-send"
              busy={pending}
              busyLabel={t.t(`Feedback.sending`)}
            >
              {t.t(`Feedback.send`)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
