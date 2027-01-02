import type { Actor } from "@domain/identity"
import type { RequestInfo } from "@spy4x/platform/request-info"
import type { AppAuthState } from "@api/services/sign-in.ts"

/** Where an operation call came from, as the adapter that received it knows. */
export type Connection = Pick<RequestInfo, "ip" | "userAgent">

// Beside the actor: the library's operation call has no slot for it, and a client must not set it.
const connections = new WeakMap<Actor, Connection>()
const clients = new WeakMap<Actor, string>()

/** Keeps where `actor`'s calls come from. Unknown and empty values are left out. */
export function rememberConnection(actor: Actor, { ip, userAgent }: Connection): void {
  connections.set(actor, { ...(ip && { ip }), ...(userAgent && { userAgent }) })
}

/** Keeps the client address (`signUpClient`) that `actor`'s operation call came from. */
export function rememberClient(actor: Actor, client: string): void {
  clients.set(actor, client)
}

/** The client address (`signUpClient`) that `actor`'s operation call came from, when known. */
export function operationClient(actor: Actor): string | undefined {
  return clients.get(actor)
}

/**
 * The `request` of an operation's command: the call's id and, when known, the sender's address and
 * browser. It holds nothing else, so a retry from another address still replays.
 */
export function operationRequest(
  { actor, requestId }: { actor: Actor; requestId: string },
): RequestInfo {
  return { requestId, ...connections.get(actor) }
}

/**
 * The {@link Actor} for a signed-in request: who the user is, how strong the session is, and the
 * operator when it is a read-only "view as" session.
 * Routes put it on every command and query they dispatch; the session gate reads it.
 */
export function actorFromAuth(auth: AppAuthState): Actor {
  return {
    userId: auth.user.id,
    userMfa: auth.user.mfa,
    sessionSecondFactor: auth.session.secondFactor,
    sessionId: auth.session.id,
    viewAs: auth.viewAs,
  }
}
