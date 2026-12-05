import { createSessionGate } from "../cqrs/session-gate.ts"
import type { MessageConstructor, TokenNeed } from "../cqrs/token-scope.ts"

/**
 * The messages a token may send through the buses. Empty, so a token may send nothing, until
 * `services/token-api.ts` fills it from the token API's one resource list. It is filled there, not
 * here, because that list reads the server's settings and the buses load without them.
 */
export const tokenMessages = new Map<MessageConstructor, TokenNeed>()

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
