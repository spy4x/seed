/**
 * The routes of sign-up by password and a mailed code. Not `@api/services/sign-up.ts`,
 * which holds the flow these routes call.
 *
 * @module
 */
import { type Context, Hono } from "hono"
import { validate } from "@spy4x/validation"
import { normalizeEmail } from "@spy4x/server/auth"
import { SignUpOutcome } from "@api/services/sign-up.ts"
import { APIContext } from "../_types.ts"
import { readApiJson } from "@api/services/json-body.ts"
import { signUpLabel } from "@server/auth/sign-up-requests.ts"
import { MailTransport } from "@server/mail/mail.ts"
import { errorResponse, validationResponse } from "../services/error-response.ts"
import { botCheckRefusal } from "../services/bot-check.ts"
import type { AuthRouteDependencies } from "./auth.ts"
import {
  authSignUpCodeSchema,
  authSignUpSchema,
  BOT_CHECK_ACTIONS,
  BOT_CHECK_FIELD,
  type SignUpAccountExistsResponse,
  type SignUpGuestTakenResponse,
  type WaitingPasswordSignUpResponse,
} from "@domain/identity"
import { referralCodeFrom } from "@domain/billing"
import {
  EMAIL_CODE_REFUSED,
  MAILED_CODE_DEAD,
  signedUpProfile,
  signInAnswer,
  signOutEmitter,
  tooMany,
} from "./auth-answers.ts"

/**
 * The answer to a sign-up that was accepted: a code is on its way to the address. The same for
 * every address, whether or not an account uses it.
 */
export const SIGN_UP_REQUESTED = { success: true }

/** The answer when no sign-up waits for a code: it took too long, or its code was guessed at. */
export const SIGN_UP_EXPIRED = "This sign-up expired. Start again."

/** The answer when the address's code budget is spent; the same for every address. */
export const SIGN_UP_CODES_TOO_MANY = "Too many codes for this address, try again later."

/** The answer while the server sends no mail; the same for every address. */
export const SIGN_UP_CODES_UNAVAILABLE = "We can't email sign-up codes right now. Try again later."

/** The sign-up routes, mounted by `createAuthRoute`. */
export function createSignUpRoutes(
  {
    signIn,
    emit,
    mutationGuards,
    rateLimits,
    botCheck,
    mail,
  }: AuthRouteDependencies,
): Hono<APIContext> {
  const emitSignOut = signOutEmitter(emit)
  const codesUnavailable = (c: Context<APIContext>) =>
    mail.transport === MailTransport.Off
      ? errorResponse(c, `internal`, {
        message: SIGN_UP_CODES_UNAVAILABLE,
        reason: `SIGN_UP_CODES_UNAVAILABLE`,
        status: 503,
      })
      : null
  return new Hono<APIContext>()
    // Proves the address before anything is created. The same work and the same answer
    // for every well-formed address: nothing here asks whether an account uses it, so neither the
    // answer nor its timing tells a stranger which addresses have accounts.
    .post(`/password/sign-up`, mutationGuards.anonymous, rateLimits.strictByIp, async (c) => {
      const body = await readApiJson(c)
      const validationResult = validate(authSignUpSchema, body)
      if (validationResult.error) {
        return validationResponse(c, validationResult.error.details)
      }
      const unavailable = codesUnavailable(c)
      if (unavailable) return unavailable
      const token = validationResult.data[BOT_CHECK_FIELD]
      const refusal = await botCheckRefusal(c, botCheck, BOT_CHECK_ACTIONS.signUp, token)
      if (refusal) return refusal
      const email = normalizeEmail(validationResult.data.email)
      if (email === null) {
        return errorResponse(c, `bad_request`, {
          message: `Enter a valid e-mail address`,
          fields: { email: { code: `email` } },
        })
      }
      // Spent for every address, known or not, so a refusal tells nothing about an account. The
      // sign-up budgets, not the account's own: a stranger's sign-ups must not lock its owner out.
      const decision = await rateLimits.signUpCode(c, email)
      if (!decision.allowed) return tooMany(c, decision.retryAfterMs, SIGN_UP_CODES_TOO_MANY)
      // A guest's sign-up keeps the guest account instead of making a new one.
      const state = c.get("auth")
      const guestUserId = state?.user.guestSince ? state.user.id : null
      const { password, language = null, invitation = null } = validationResult.data
      // Where sign-up is by invitation, a refusal throws `SignUpClosedError` (`createAuthRoute`
      // answers it), the same for every address: it depends on the invitation alone.
      if (!(await signIn.requestSignUp(c, email, password, guestUserId, language, invitation))) {
        return errorResponse(c, `bad_request`, {
          message: "This password cannot be used. Try another one.",
        })
      }
      return c.json(SIGN_UP_REQUESTED)
    })
    .get(`/password/sign-up`, rateLimits.normal, async (c) => {
      const waiting = await signIn.waitingSignUp(c)
      // Field by field: the id names the sign-up and never leaves the server; its label does.
      const answer: WaitingPasswordSignUpResponse = {
        pending: waiting && {
          email: waiting.email,
          expiresAt: waiting.expiresAt.toISOString(),
          label: await signUpLabel(waiting.id),
        },
      }
      return c.json(answer)
    })
    .post(
      `/password/sign-up/verify`,
      mutationGuards.anonymous,
      rateLimits.strictByIp,
      async (c) => {
        const body = await readApiJson(c)
        const validationResult = validate(authSignUpCodeSchema, body)
        if (validationResult.error) {
          return validationResponse(c, validationResult.error.details)
        }
        const { code, invitation = null, referral } = validationResult.data
        const result = await signIn.completeSignUp(c, code, invitation, referralCodeFrom(referral))
        switch (result.outcome) {
          case SignUpOutcome.GuestKept:
            // Every guest session ended with the keep: their sockets close.
            emitSignOut(c, result.signedIn.user.id)
            return signInAnswer(c, result.signedIn)
          case SignUpOutcome.Created: {
            const { signedIn: { user, session }, invitationAccepted } = result
            return signInAnswer(c, { user: signedUpProfile({ user, invitationAccepted }), session })
          }
          case SignUpOutcome.GuestTaken: {
            const answer: SignUpGuestTakenResponse = { guestTaken: true }
            return c.json(answer)
          }
          case SignUpOutcome.AccountExists: {
            const { password, providers } = result.account
            const answer: SignUpAccountExistsResponse = {
              accountExists: { email: result.email, password, providers },
            }
            return c.json(answer)
          }
          case SignUpOutcome.WrongCode:
            return errorResponse(c, `bad_request`, { message: EMAIL_CODE_REFUSED })
          case SignUpOutcome.DeadCode:
            // Not 410: the app then says the whole sign-up expired, and it still waits.
            return errorResponse(c, `bad_request`, { message: MAILED_CODE_DEAD })
          case SignUpOutcome.Expired:
            return errorResponse(c, `not_found`, { message: SIGN_UP_EXPIRED, status: 410 })
        }
      },
    )
    // The normal limit: the address's sign-up code budgets are what stop a flood of mails. Past
    // the address's total, the waiting request's own reserve still sends one (`signUpResend`).
    .post(
      `/password/sign-up/resend`,
      mutationGuards.anonymous,
      rateLimits.normal,
      async (c) => {
        const unavailable = codesUnavailable(c)
        if (unavailable) return unavailable
        const waiting = await signIn.waitingSignUp(c)
        if (waiting === null) {
          return errorResponse(c, `not_found`, { message: SIGN_UP_EXPIRED, status: 410 })
        }
        const decision = await rateLimits.signUpResend(c, waiting.email, waiting.id)
        if (!decision.allowed) return tooMany(c, decision.retryAfterMs, SIGN_UP_CODES_TOO_MANY)
        if (!(await signIn.resendSignUpCode(c))) {
          return errorResponse(c, `not_found`, { message: SIGN_UP_EXPIRED, status: 410 })
        }
        return c.json({ success: true })
      },
    )
    .post(`/password/sign-up/cancel`, mutationGuards.anonymous, rateLimits.normal, async (c) => {
      await signIn.cancelSignUp(c)
      return c.json({ success: true })
    })
}
