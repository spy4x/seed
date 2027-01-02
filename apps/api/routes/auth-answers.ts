/**
 * What more than one auth route file shares: the answers several flows give, the 429 answer,
 * the guarded one-time-code check and the sign-out announcement.
 *
 * @module
 */
import type { Context } from "hono"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserSignedOutEvent } from "@api/cqrs/events.ts"
import { APIContext } from "../_types.ts"
import type { Lockout } from "@spy4x/server/lockout"
import { visitorRequestInfo } from "@server/http/client-ip.ts"
import { errorResponse } from "../services/error-response.ts"
import { checkCounted } from "../services/totp-failures.ts"
import type { AuthRouteDependencies } from "./auth.ts"
import {
  type InvitationMark,
  SIGN_UP_CLOSED,
  SIGN_UP_CLOSED_MESSAGE,
  type User,
} from "@domain/identity"

/** The answer to a wrong code, while the request still takes guesses. */
export const MAILED_CODE_WRONG = "That code isn't right. Check the latest email and try again."

/**
 * The answer when no request waits in this browser, it expired, its guesses ran out, or the
 * account is blocked or gone: one answer for all. A sign-up that still waits, but whose code is used
 * up, answers it too.
 */
export const MAILED_CODE_DEAD = "This code no longer works. Send a new one."

/** The answer to an e-mail code that cannot be used: wrong, expired or used up alike. */
export const EMAIL_CODE_REFUSED = "This code is wrong or has expired. Ask for a new one."

/**
 * The answer when an account with no password asks for a step that the others confirm with their
 * password, and its session is no sign-in with Google or GitHub of a moment ago.
 */
export const PROVIDER_PROOF_REQUIRED =
  "Sign in with Google or GitHub again, then repeat this within a few minutes."

/**
 * The answer to a step that would make an account where sign-up is by invitation and the request
 * carries no invitation that admits its address: 403 with reason `SIGN_UP_CLOSED`.
 */
export function signUpClosed(c: Context): Response {
  return errorResponse(c, `forbidden`, { message: SIGN_UP_CLOSED_MESSAGE, reason: SIGN_UP_CLOSED })
}

/** Sets `Retry-After` and answers 429 with `error`. */
export function tooMany(c: Context<APIContext>, retryAfterMs: number, error: string): Response {
  c.header("Retry-After", String(Math.ceil(retryAfterMs / 1000)))
  return errorResponse(c, `rate_limited`, { message: error })
}

/**
 * Runs one one-time-code check under the failure counter. While the user is locked the check does
 * not run at all, so not even a correct code gets through, and the answer is 429 with
 * `Retry-After`. A wrong code (`false`) is recorded; a correct one gives its slot back and returns
 * what the check returned.
 */
export async function checkUnderFailureCount<T>(
  c: Context<APIContext>,
  totpFailures: Lockout,
  userId: number,
  check: () => Promise<T | false>,
  wrongAnswer: () => Response,
): Promise<Response | T> {
  const { waitMs, valid } = await checkCounted(totpFailures, userId, check)
  if (waitMs > 0) return tooMany(c, waitMs, TOO_MANY_WRONG_CODES)
  return valid === false ? wrongAnswer() : valid
}

/** The answer while the user's one-time-code checks are locked. */
export const TOO_MANY_WRONG_CODES = "Too many wrong codes, try again later."

/**
 * The body of a sign-in answer. A session that still owes its one-time code gets 202 and only
 * `{ secondFactor: "Pending" }`: the profile stays behind the second factor, like `/users/me`.
 */
export function signInAnswer(
  c: Context<APIContext>,
  { user, session }: { user: User; session: { secondFactor: SecondFactorStatus } },
) {
  if (session.secondFactor === SecondFactorStatus.Pending) {
    return c.json({ secondFactor: "Pending" }, 202)
  }
  return c.json(user, 200)
}

/** The profile a sign-up answers, marked when the new account joined its invitation's group. */
export function signedUpProfile(
  { user, invitationAccepted }: { user: User; invitationAccepted: boolean },
): User & InvitationMark {
  return invitationAccepted ? { ...user, invitationAccepted } : user
}

/** Announces that sessions of `userId` ended, so the realtime hub closes their sockets. */
export function signOutEmitter(emit: AuthRouteDependencies["emit"]) {
  return (c: Context<APIContext>, userId: number) =>
    emit(
      new UserSignedOutEvent({
        userId,
        request: visitorRequestInfo(c),
      }),
    )
}
