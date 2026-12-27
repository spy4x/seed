import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { type AdminFeedbackItem, FEEDBACK_MESSAGE_MAX_LENGTH } from "@domain/feedback"
import { Isolated } from "@spy4x/preact-ui/bdi"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Modal } from "@spy4x/preact-ui/modal"
import { ScreenForm } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/** Why the last send failed, in the operator's language, by where it is shown. */
export interface FeedbackReplyErrors {
  /** Under the text. */
  message?: string
  /** Under the form: a refusal tied to no field, or a send that got no answer. */
  form?: string
}

/** Props of {@link AdminFeedbackReplyDialog}. */
export interface AdminFeedbackReplyDialogProps {
  /** The item being answered, or `null` while the dialog is closed. */
  item: AdminFeedbackItem | null
  /** Escape, Cancel, the close button and a click outside; the app keeps the unsent text. */
  onClose: () => void
  message: string
  onMessageChange: (message: string) => void
  /** A send is on its way: the form is disabled and a second Enter is ignored. */
  pending: boolean
  errors: FeedbackReplyErrors
  onSend: () => void
}

/**
 * The dialog that answers one item of feedback by e-mail: the address the reply goes to, the
 * person's message and the text to write. A long message scrolls in its own box, so the text and
 * the buttons stay in reach on a phone. A refused text says why under itself; any other refusal
 * shows under the form. Focus starts in the text and returns to it after a refusal.
 */
export function AdminFeedbackReplyDialog(props: AdminFeedbackReplyDialogProps): JSX.Element {
  const { item, pending, errors } = props
  const t = useAdminText()
  const message = useRef<HTMLTextAreaElement>(null)

  // A pending form is disabled, which drops focus, so the effect runs again when `pending` turns
  // off. It waits a microtask: this effect runs before `Modal`'s own, and a field in a dialog that
  // is not shown yet cannot take focus.
  useEffect(() => {
    if (!item || pending) return
    let live = true
    queueMicrotask(() => live && message.current?.focus())
    return () => {
      live = false
    }
  }, [item, pending, errors])

  return (
    <Modal
      open={item !== null}
      onClose={props.onClose}
      title={t.t(`AdminFeedback.replyTitle`)}
      cancelLabel={t.t(`AdminFeedback.replyCancel`)}
      dataE2E="admin-feedback-reply-dialog"
      class="mt-16 sm:mt-auto sm:max-w-120"
    >
      <ScreenForm pending={pending} onSubmit={props.onSend}>
        <Stack>
          {item && (
            <>
              <p class="text-sm text-muted wrap-anywhere" data-e2e="admin-feedback-reply-address">
                <Isolated
                  message={(email) => t.t(`AdminFeedback.replyAddress`, { email })}
                  value={item.replyTo ?? ``}
                />
              </p>
              <blockquote
                aria-label={t.t(`AdminFeedback.original`)}
                // Focusable, so the keyboard can scroll a long message.
                tabIndex={0}
                class="max-h-32 overflow-y-auto whitespace-pre-wrap border-s-2 border-subtle ps-3 text-sm wrap-anywhere"
                translate={false}
                dir="auto"
                data-e2e="admin-feedback-reply-original"
              >
                {item.message}
              </blockquote>
            </>
          )}
          <Field
            id="admin-feedback-reply-message"
            label={t.t(`AdminFeedback.replyText`)}
            error={errors.message}
          >
            <Textarea
              ref={message}
              name="message"
              data-e2e="admin-feedback-reply-message"
              rows={5}
              // Not `required`: the browser's bubble would stop an empty send before the state,
              // and its error belongs under the field like every other one.
              aria-required="true"
              dir="auto"
              maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
              value={props.message}
              onInput={(event) => props.onMessageChange(event.currentTarget.value)}
            />
          </Field>
        </Stack>
        <Stack class="pt-4">
          <ErrorState message={errors.form} />
          <DialogActions>
            <Button
              type="button"
              variant="secondary"
              data-e2e="admin-feedback-reply-cancel"
              onClick={props.onClose}
            >
              {t.t(`AdminFeedback.replyCancel`)}
            </Button>
            <Button
              type="submit"
              data-e2e="admin-feedback-reply-send"
              busy={pending}
              busyLabel={t.t(`AdminFeedback.replySending`)}
            >
              {t.t(`AdminFeedback.replySend`)}
            </Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
