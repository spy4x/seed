import { tryGetContext } from "hono/context-storage"
import type { EmailMessage, EmailTrace } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import type { RequestIdVariables } from "hono/request-id"
import { requestClientIp } from "./client-ip.ts"

/**
 * The request being handled, as a mail's trace: its id (always the server's, `app.ts`) and the
 * client's address, read as the request log reads it. A mail queued or sent with it names the
 * same id and address as the request's log line, so a mail server's entry leads back to one
 * request. `undefined` outside a request, such as in the worker.
 */
export function requestTrace(): EmailTrace | undefined {
  const c = tryGetContext<{ Variables: RequestIdVariables }>()
  return c && { requestId: c.get(`requestId`), ip: requestClientIp(c) }
}

/** `sender`, with every mail it sends during a request stamped with {@link requestTrace}. */
export function requestTraced(sender: EmailSender): EmailSender {
  return {
    send: (message: EmailMessage) => sender.send({ ...message, trace: requestTrace() }),
  }
}
