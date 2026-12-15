import { createSessionGate } from "../cqrs/session-gate.ts"
import { type MessageConstructor, tokenMessagesOf, TokenNeed } from "../cqrs/token-scope.ts"

/**
 * The messages a token may send through the buses. Private, so only `fillTokenMessages` writes
 * it, and empty until then: a token may send nothing.
 */
const tokenMessages = new Map<MessageConstructor, TokenNeed>()
let filled = false

/**
 * Lets a token send the messages `resources` name, at their needs (`tokenMessagesOf`).
 * `services/token-api.ts` calls it once with the token API's one resource list; it is called there,
 * not here, because that list reads the server's settings and the buses load without them. A
 * second call throws, so a startup that fills the gate twice fails loudly.
 */
export function fillTokenMessages(
  resources: Parameters<typeof tokenMessagesOf>[0],
): void {
  if (filled) throw new Error(`The session gate's token messages are already filled`)
  filled = true
  for (const [message, need] of tokenMessagesOf(resources)) tokenMessages.set(message, need)
}

/**
 * The buses' gate, attached to both bus singletons where they are built, so no dispatch reaches a
 * handler without passing it.
 *
 * Deny by default: a message only skips the gate by being listed here, and the list is empty
 * because every message currently carries an actor. Anonymous flows - sign-in, sign-up, password
 * reset - are REST services rather than CQRS messages today; if they become messages, add them
 * here.
 */
export const sessionGate = createSessionGate([], tokenMessages)
