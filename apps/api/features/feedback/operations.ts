import type { Actor } from "@domain/identity"
import { type FeedbackSendResult, feedbackSendSchema, parseFeedback } from "@domain/feedback"
import type { Operations } from "@spy4x/realtime/operations"
import { parsePayload } from "@spy4x/realtime"
import { FeedbackSendCommand } from "../../cqrs/commands.ts"
import type { OperationBuses } from "../operation-buses.ts"

/** What the feedback operation needs from the app. */
export interface FeedbackOperationDependencies {
  send(command: FeedbackSendCommand): Promise<FeedbackSendResult>
}

/** {@link createFeedbackOperations} with each request dispatched on its bus. */
export function feedbackOperationsOnBuses({ commandBus }: OperationBuses): Operations<Actor> {
  return createFeedbackOperations({ send: (command) => commandBus.execute(command) })
}

/**
 * `feedback.send`, over the socket and `POST /api/call/<name>`. The payload is
 * `{ message, rating?, mayQuote?, quoteName?, quotePictureId?, page }` (`feedbackSendSchema`); a
 * refused field is a field error (`docs/api-errors.md`), and no command is made. The sender is the session's person: a user id in
 * the payload is dropped.
 */
export function createFeedbackOperations(
  dependencies: FeedbackOperationDependencies,
): Operations<Actor> {
  return {
    "feedback.send": {
      kind: "command",
      handle: async ({ actor, payload, idempotencyKey }) => {
        const fields = parseFeedback(parsePayload(feedbackSendSchema, payload))
        return await dependencies.send(new FeedbackSendCommand({ actor, fields, idempotencyKey }))
      },
    },
  }
}
