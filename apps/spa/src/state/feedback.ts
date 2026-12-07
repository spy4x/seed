import { signal } from "@preact/signals"
import { RealtimeRequestError } from "@spy4x/realtime"
import type { RetryOptions } from "@spy4x/realtime/calls"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { FeedbackSendRequest } from "@domain/feedback"
import type { FeedbackErrors } from "@ui/feedback-dialog.tsx"
import { callCommand } from "../modules.ts"

/** What the feedback store needs: the `feedback.send` call and a fresh idempotency key. */
export interface FeedbackDependencies {
  send(payload: FeedbackSendRequest, options: RetryOptions): Promise<unknown>
  newKey(): string
}

const NO_ERRORS: FeedbackErrors = {}

/** The refusal of a send the server never answered, a key of the `app` catalog. */
export const FEEDBACK_FAILED = `Feedback.failed`

/**
 * The Send feedback dialog's state. The text is kept while the dialog is closed, so nothing typed
 * is lost. One idempotency key per message: kept across a failed try, so a retry the server already
 * took stores one row, and renewed once a message is sent.
 */
export function createFeedbackStore(dependencies: FeedbackDependencies) {
  const open = signal(false)
  const message = signal(``)
  const rating = signal<number | null>(null)
  const mayQuote = signal(false)
  const pending = signal(false)
  const errors = signal<FeedbackErrors>(NO_ERRORS)
  let key = dependencies.newKey()

  /** Opens the dialog with what was left in it. */
  function show(): void {
    errors.value = NO_ERRORS
    open.value = true
  }

  /** Closes the dialog and keeps the text. */
  function close(): void {
    open.value = false
  }

  /**
   * Sends the message from `page`, the router's pathname. Resolves `true` once stored: the dialog
   * closes and the form is emptied. A refusal keeps the text and says why under its field, or under
   * the form. An empty message is refused here, with no call. A second call while one runs does
   * nothing.
   */
  async function send(page: string): Promise<boolean> {
    if (pending.value) return false
    if (message.value.trim() === ``) {
      errors.value = { fields: { message: { code: `required` } } }
      return false
    }
    pending.value = true
    errors.value = NO_ERRORS
    try {
      await dependencies.send(
        {
          message: message.value,
          rating: rating.value,
          mayQuote: mayQuote.value,
          page,
        },
        { newKey: () => key },
      )
    } catch (cause) {
      errors.value = refusal(cause)
      return false
    } finally {
      pending.value = false
    }
    clear()
    open.value = false
    return true
  }

  function clear(): void {
    message.value = ``
    rating.value = null
    mayQuote.value = false
    errors.value = NO_ERRORS
    key = dependencies.newKey()
  }

  /** Forgets everything, for the next person signed in on this device. */
  function reset(): void {
    clear()
    open.value = false
    pending.value = false
  }

  return { open, message, rating, mayQuote, pending, errors, show, close, send, reset }
}

/** Why a send failed, by where the dialog shows it. */
function refusal(cause: unknown): FeedbackErrors {
  if (!(cause instanceof RealtimeRequestError)) return { form: FEEDBACK_FAILED }
  if (cause.fields && Object.keys(cause.fields).length > 0) return { fields: cause.fields }
  return { form: cause.message || FEEDBACK_FAILED }
}

export const feedbackStore = createFeedbackStore({
  send: (payload, options) => callCommand(`feedback.send`, payload, options),
  newKey: () => uuidV7(),
})
