import type { CommandHandler } from "@spy4x/platform/cqrs"
import { FeedbackError, type FeedbackFields } from "@domain/feedback"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { FeedbackSendCommand } from "../../cqrs/commands.ts"

/**
 * What the send handler needs from the app: `db.feedback` and the daily limit. The files under
 * `cqrs/` pass the real ones; the tests pass fakes.
 */
export interface FeedbackHandlerDependencies {
  feedback: { add(id: string, userId: number, fields: FeedbackFields): Promise<void> }
  /** Spends one of the person's daily sends; `false` once they are spent. */
  allow(userId: number): Promise<boolean>
}

/**
 * Stores the actor's feedback under a new id. The sender is always the session's person. It runs
 * behind the idempotency middleware, so a retry with the same key answers the first result and
 * neither stores a second row nor spends a second send of the day.
 */
export function createFeedbackSendHandler(
  { feedback, allow }: FeedbackHandlerDependencies,
): CommandHandler<FeedbackSendCommand> {
  return async ({ data: { actor, fields } }) => {
    // A limit store outage must not lose a person's feedback.
    if (!await allow(actor.userId).catch(() => true)) {
      throw new FeedbackError(
        `FEEDBACK_RATE_LIMITED`,
        `You sent a lot of feedback today. Try again tomorrow.`,
      )
    }
    const id = uuidV7()
    await feedback.add(id, actor.userId, fields)
    return { id }
  }
}
