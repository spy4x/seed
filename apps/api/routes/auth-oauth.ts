import { Hono } from "hono"
import type { Context, MiddlewareHandler } from "hono"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import {
  APP_SIGN_IN_PAGE,
  appSignInChallengeSchema,
  type AppSignInResponse,
  appSignInSchema,
  OAUTH_NOTICE_PARAM,
  OAUTH_PAGES,
  type OAuthNotice,
  oauthProviderId,
  type OAuthProvidersResponse,
  type PendingSignUpResponse,
  signInMethodProofSchema,
  signInReviewAnswerSchema,
  type SignInReviewResponse,
  signUpInvitationSchema,
} from "@domain/identity"
import { referralCodeFrom } from "@domain/billing"
import { validate } from "@spy4x/validation"
import { readApiJson } from "@api/services/json-body.ts"
import type { AppAuthState, SignIn } from "@api/services/sign-in.ts"
import { pageOrNull, ReviewOutcome, UnlinkOutcome } from "@api/services/oauth-sign-in.ts"
import type { AppHandOffStore } from "@api/services/oauth-app-hand-off.ts"
import { UserSignedOutEvent } from "@api/cqrs/events.ts"
import { PasswordLockedError, passwordLockedMessage } from "@server/auth/password-locked.ts"
import { PROVIDER_PROOF_REQUIRED, signedUpProfile, signUpClosed } from "./auth-answers.ts"
import { SignUpClosedError } from "@api/services/sign-up-gate.ts"
import type { APIContext } from "../_types.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import { visitorRequestInfo } from "@server/http/client-ip.ts"
import { errorResponse, validationResponse } from "../services/error-response.ts"

/** What the provider sign-in routes call. `index.ts` passes the app's singletons; tests pass fakes. */
export interface OAuthRouteDependencies {
  signIn: Pick<
    SignIn,
    "auth" | "oauth" | "hasPassword" | "checkPassword" | "confirmedByProvider"
  >
  /** Announces a sign-out, so the person's open sockets close. */
  emit(event: UserSignedOutEvent): void
  mutationGuards: MutationGuards
  rateLimits: Pick<AuthRateLimits, "strictByIp" | "strictByUser" | "normal">
  /** The web app's origin: every redirect after a callback goes to a page under it. */
  origin: string
  /** Records a failure the person only sees as "that did not work". */
  logError(message: string, error: unknown): void
  /** Holds the cookies of a sign-in the Android app started until the app redeems them. */
  appHandOff: AppHandOffStore
}

/** The answer when the question page confirms a sign-up that no longer waits. */
export const SIGN_UP_EXPIRED = "This took too long. Start again from the sign-in page."

/** The answer when the app redeems a code that is spent, expired, unknown or not its own. */
export const APP_SIGN_IN_EXPIRED = "This sign-in took too long or was already used. Start again."

/** The page parameter `/:provider/start` reads the Android app's PKCE challenge from. */
const APP_PARAM = "app"

/** Whether a `Set-Cookie` value deletes its cookie, as `deleteCookie` writes it. */
const DELETES = /;\s*max-age=0\s*(;|$)/i

/** The answer for a provider that is off, or a name that is no provider. */
export const PROVIDER_OFF = "This sign-in method is not available."

/** The answer when the method to unlink is not one of the account's provider methods. */
export const METHOD_NOT_FOUND = "This sign-in method is already unlinked."

/** The answer when the method to unlink is the only way into the account. */
export const METHOD_IS_LAST = "This is your only way to sign in. Add another one first."

/** The answer when the session or the password went away while the review was answered. */
export const REVIEW_REFUSED = "Nothing was changed. Sign in with your password and answer again."

/** A key id as the methods card sends it: decimal digits and nothing else. */
const KEY_ID = /^[1-9][0-9]{0,9}$/

/** The page parameter `/:provider/start` reads the return page from, as the sign-in pages do. */
const NEXT_PARAM = "next"

/** `path` with `next` as its query, or `path` alone without one. */
function withNext(path: string, next: string | null): string {
  return next ? `${path}?${new URLSearchParams({ [NEXT_PARAM]: next })}` : path
}

/**
 * What a link and an unlink ask for, and adding a passkey: the account's
 * password, or for an account without one a sign-in with a provider or a passkey a moment ago.
 * `null` when the body gives it; otherwise the refusal to answer.
 */
export async function refusalWithoutProof(
  signIn: Pick<SignIn, "hasPassword" | "checkPassword" | "confirmedByProvider">,
  c: Context<APIContext>,
  state: AppAuthState,
): Promise<Response | null> {
  const body = validate(signInMethodProofSchema, await readApiJson(c))
  if (body.error) return validationResponse(c, body.error.details)
  const { password } = body.data
  // A guest has no sign-in method to prove: the session is the account's only way in, and adding
  // the first method is what keeping the account means. A kept account is proven as before.
  if (state.user.guestSince) return null
  if (await signIn.hasPassword(state.user.id)) {
    return await refusalWithoutPassword(signIn, c, state, password)
  }
  if (!(await signIn.confirmedByProvider(state))) {
    return errorResponse(c, `bad_request`, { message: PROVIDER_PROOF_REQUIRED })
  }
  return null
}

/** `null` when `password` is the account's; otherwise, on an account without one too, the refusal. */
async function refusalWithoutPassword(
  signIn: Pick<SignIn, "checkPassword">,
  c: Context<APIContext>,
  state: AppAuthState,
  password: string | undefined,
): Promise<Response | null> {
  if (password === undefined) {
    return errorResponse(c, `bad_request`, {
      message: "Invalid password",
      reason: `PASSWORD_INVALID`,
    })
  }
  try {
    if (!(await signIn.checkPassword(state.user.id, password))) {
      return errorResponse(c, `bad_request`, {
        message: "Invalid password",
        reason: `PASSWORD_INVALID`,
      })
    }
  } catch (error) {
    // Too many wrong passwords at the signed-in steps: the lock they all share runs.
    if (!(error instanceof PasswordLockedError)) throw error
    c.header("Retry-After", String(Math.ceil(error.retryAfterMs / 1000)))
    return errorResponse(c, `rate_limited`, {
      message: passwordLockedMessage(error.retryAfterMs),
    })
  }
  return null
}

/**
 * Sign-in with Google and GitHub: starting a flow, the provider's callback, the question before a
 * provider creates an account, and the account's sign-in methods. Mounted at `/auth` BEFORE
 * `createAuthRoute`, whose session middleware would otherwise answer 401 for the public routes
 * here. For the same reason every route below names its own middleware and none is added with
 * `use`: such a middleware would also run for the routes mounted after this one.
 */
export function createOAuthRoute(
  { signIn, emit, mutationGuards, rateLimits, origin, logError, appHandOff }:
    OAuthRouteDependencies,
): Hono<APIContext> {
  const { oauth } = signIn
  const { isAuthenticated2FA } = signIn.auth
  const page = (path: string) => new URL(path, origin).href
  const withNotice = (path: string, notice: OAuthNotice, next: string | null) =>
    `${path}?${new URLSearchParams({
      [OAUTH_NOTICE_PARAM]: notice,
      ...(next && { [NEXT_PARAM]: next }),
    })}`
  const refuseWithoutProof = (c: Context<APIContext>, state: AppAuthState) =>
    refusalWithoutProof(signIn, c, state)
  const announceSignOut = (c: Context<APIContext>, { user }: AppAuthState) =>
    emit(
      new UserSignedOutEvent({
        userId: user.id,
        request: visitorRequestInfo(c),
      }),
    )

  /** The provider a route's `:provider` names, when it is on. */
  const providerOf = (c: Context<APIContext>) => {
    const id = oauthProviderId(c.req.param("provider"))
    return id !== null && oauth.providers().includes(id) ? id : null
  }

  /** The sign-in page saying `notice`, still on the way to the page the sign-in was started for. */
  const toSignIn = (c: Context<APIContext>, notice: OAuthNotice) => {
    const id = oauthProviderId(c.req.param("provider"))
    const next = c.req.path.endsWith("/start")
      ? pageOrNull(c.req.query(NEXT_PARAM))
      : id && oauth.wantedPage(c, id)
    return c.redirect(page(withNotice(OAUTH_PAGES.signIn, notice, next)), 302)
  }
  /**
   * For the two routes a browser opens as a page (`start` and `callback`): whatever goes wrong,
   * the person lands on the sign-in page with a sentence, never on a page of JSON. A spent rate
   * limit becomes "wait a minute"; a limit that cannot be counted is logged and becomes "that did
   * not work".
   */
  const asPage =
    (limiter: MiddlewareHandler<APIContext>): MiddlewareHandler<APIContext> => async (c, next) => {
      let answer
      try {
        answer = await limiter(c, next)
      } catch (error) {
        logError("error: provider sign-in could not count its rate limit", error)
        return toSignIn(c, "failed")
      }
      if (answer?.status !== 429) return answer
      const retryAfter = answer.headers.get("retry-after")
      if (retryAfter !== null) c.header("retry-after", retryAfter)
      return toSignIn(c, "busy")
    }
  /** The other half of {@link asPage}: an error inside the route is logged and becomes a sentence. */
  const orSignIn = (
    route: (c: Context<APIContext>) => Promise<Response>,
  ) =>
  async (c: Context<APIContext>): Promise<Response> => {
    try {
      return await route(c)
    } catch (error) {
      logError("error: provider sign-in failed", error)
      return toSignIn(c, "failed")
    }
  }

  return new Hono<APIContext>()
    // Which buttons the sign-in pages show. Public: the buttons are on a public page.
    .get(`/providers`, rateLimits.normal, (c) => {
      return c.json({ providers: oauth.providers() } satisfies OAuthProvidersResponse)
    })
    // A plain link opens this: the browser leaves for the provider and comes back to the callback.
    // It changes nothing and proves nothing, so it spends the everyday budget: the strict one is
    // spent at the callback, where an account is entered.
    .get(
      `/:provider{google|github}/start`,
      asPage(rateLimits.normal),
      orSignIn(async (c) => {
        const id = providerOf(c)
        // From the Android app: its PKCE challenge, so the callback hands the sign-in to the app.
        const app = c.req.query(APP_PARAM)
        if (app !== undefined && validate(appSignInChallengeSchema, app).error) {
          return toSignIn(c, "failed")
        }
        const url = id && await oauth.start(c, id, { next: c.req.query(NEXT_PARAM), app })
        if (!url) return toSignIn(c, "failed")
        return c.redirect(url, 302)
      }),
    )
    .get(
      `/:provider{google|github}/callback`,
      asPage(rateLimits.strictByIp),
      orSignIn(async (c) => {
        const id = providerOf(c)
        if (!id) return toSignIn(c, "failed")
        // The cookies set so far are the session middleware's, for this browser's own session.
        const before = c.res.headers.getSetCookie().length
        const result = await oauth.callback(c, id, c.get("auth"))
        let target: string
        if (result.kind === "confirm") target = withNext(OAUTH_PAGES.confirmSignUp, result.next)
        else if (result.kind === "notice") {
          if (result.notice === "kept") {
            // Every guest session ended with the keep: their sockets close.
            announceSignOut(c, c.get("auth")!)
          }
          const reportTo = result.notice === "kept"
            ? OAUTH_PAGES.keep
            : result.linking
            ? OAUTH_PAGES.signInMethods
            : OAUTH_PAGES.signIn
          target = result.notice === "guest-taken"
            ? OAUTH_PAGES.keepTaken
            : withNotice(reportTo, result.notice, result.next)
        } else {
          const owesCode = result.signedIn.session.secondFactor === SecondFactorStatus.Pending
          target = owesCode
            ? withNext(OAUTH_PAGES.oneTimeCode, result.next)
            : result.next ?? OAUTH_PAGES.home
        }
        if (!result.app) return c.redirect(page(target), 302)
        // Started in the app: the session or sign-up cookie the callback set goes to the app, not
        // to the phone's browser that ran the flow. Deletions (the state cookie's) and the session
        // middleware's cookies for the browser's own session stay in this response.
        const cookies = c.res.headers.getSetCookie()
        const moves = (cookie: string, at: number) => at >= before && !DELETES.test(cookie)
        c.header("Set-Cookie", undefined)
        cookies.forEach((cookie, at) => {
          if (!moves(cookie, at)) c.header("Set-Cookie", cookie, { append: true })
        })
        const code = await appHandOff.hold({
          challenge: result.app,
          cookies: cookies.filter(moves),
          next: target,
        })
        return c.redirect(page(`${APP_SIGN_IN_PAGE}?${new URLSearchParams({ code })}`), 302)
      }),
    )
    // The app posts the code of its app link with its PKCE verifier and gets the cookies the
    // callback held for it, once. The strict budget: a code is a key to a session.
    .post(`/app-sign-in`, mutationGuards.anonymous, rateLimits.strictByIp, async (c) => {
      const body = validate(appSignInSchema, await readApiJson(c))
      if (body.error) return validationResponse(c, body.error.details)
      const handOff = await appHandOff.redeem(body.data.code, body.data.verifier)
      if (!handOff) return errorResponse(c, `bad_request`, { message: APP_SIGN_IN_EXPIRED })
      for (const cookie of handOff.cookies) c.header("Set-Cookie", cookie, { append: true })
      return c.json({ next: handOff.next } satisfies AppSignInResponse)
    })
    // What the question page shows; `null` when nothing waits, and the page says so.
    .get(`/sign-up/pending`, rateLimits.normal, async (c) => {
      return c.json({ pending: await oauth.pendingSignUp(c) } satisfies PendingSignUpResponse)
    })
    .post(
      `/sign-up/confirm`,
      mutationGuards.anonymous,
      rateLimits.strictByIp,
      async (c) => {
        // The body is optional: `{ invitation, referral }` (`signUpInvitationSchema`).
        // A browser's POST without a body still sends `Content-Length: 0`.
        const empty = c.req.raw.body === null || c.req.header(`content-length`) === `0`
        const body = empty ? {} : await readApiJson(c)
        const validationResult = validate(signUpInvitationSchema, body)
        if (validationResult.error) {
          return validationResponse(c, validationResult.error.details)
        }
        let signedIn
        try {
          signedIn = await oauth.confirmSignUp(
            c,
            c.get("auth"),
            validationResult.data.invitation ?? null,
            referralCodeFrom(validationResult.data.referral),
          )
        } catch (error) {
          if (error instanceof SignUpClosedError) return signUpClosed(c)
          throw error
        }
        if (!signedIn) return errorResponse(c, `bad_request`, { message: SIGN_UP_EXPIRED })
        // As a password sign-in answers: 202 while the authenticator code is owed.
        if (signedIn.session.secondFactor === SecondFactorStatus.Pending) {
          return c.json({ secondFactor: "Pending" }, 202)
        }
        return c.json(signedUpProfile(signedIn), 201)
      },
    )
    // "I already have an account": nothing was created, and the token stops working.
    .post(`/sign-up/cancel`, mutationGuards.anonymous, rateLimits.normal, async (c) => {
      await oauth.cancelSignUp(c)
      return c.json({ success: true })
    })
    .get(`/methods`, isAuthenticated2FA, rateLimits.normal, async (c) => {
      return c.json(await oauth.methods(c.get("auth")!))
    })
    .get(`/methods/review`, isAuthenticated2FA, rateLimits.normal, async (c) => {
      const review = await oauth.review(c.get("auth")!)
      return c.json({ review } satisfies SignInReviewResponse)
    })
    // Both answers ask for the password itself: a sign-in of a moment ago may have used one of the
    // ways in the person is deciding about.
    .post(
      `/methods/review`,
      isAuthenticated2FA,
      mutationGuards.signedIn,
      rateLimits.strictByUser,
      async (c) => {
        const body = validate(signInReviewAnswerSchema, await readApiJson(c))
        if (body.error) return validationResponse(c, body.error.details)
        const state = c.get("auth")!
        const refusal = await refusalWithoutPassword(signIn, c, state, body.data.password)
        if (refusal) return refusal
        const outcome = await oauth.answerReview(c, state, body.data.answer)
        if (outcome === ReviewOutcome.Refused) {
          return errorResponse(c, `conflict`, { message: REVIEW_REFUSED })
        }
        if (outcome === ReviewOutcome.AlreadyEnded) {
          return c.json({ signedOut: false, alreadyEnded: true })
        }
        // As after an unlink: the sockets of the sessions that ended close.
        if (outcome !== ReviewOutcome.Kept) announceSignOut(c, state)
        return c.json({ signedOut: outcome === ReviewOutcome.RemovedAndSignedOut })
      },
    )
    // A POST, not a link: another site must not be able to start a link for a signed-in person.
    // It asks for what the deletion asks: the password, or for an account without one a
    // sign-in with a provider a moment ago. A new provider account is a new way in, and a
    // sign-in with it would count as that proof; so a session left open cannot add one.
    .post(
      `/methods/:provider{google|github}/link`,
      isAuthenticated2FA,
      mutationGuards.signedIn,
      rateLimits.strictByUser,
      async (c) => {
        const id = providerOf(c)
        if (!id) return errorResponse(c, `not_found`, { message: PROVIDER_OFF })
        const state = c.get("auth")!
        const refusal = await refuseWithoutProof(c, state)
        if (refusal) return refusal
        const url = await oauth.start(c, id, { linking: state })
        if (!url) return errorResponse(c, `not_found`, { message: PROVIDER_OFF })
        return c.json({ url })
      },
    )
    // Asks for what a link asks: a session left open must not take away the way in the
    // owner uses. The strict per-user limit, since a password is checked.
    .delete(
      `/methods/:id`,
      isAuthenticated2FA,
      mutationGuards.signedIn,
      rateLimits.strictByUser,
      async (c) => {
        const raw = c.req.param("id")
        if (!KEY_ID.test(raw)) return errorResponse(c, `not_found`, { message: METHOD_NOT_FOUND })
        const state = c.get("auth")!
        const refusal = await refuseWithoutProof(c, state)
        if (refusal) return refusal
        const outcome = await oauth.unlink(c, state, Number(raw))
        if (outcome === UnlinkOutcome.NotFound) {
          return errorResponse(c, `not_found`, { message: METHOD_NOT_FOUND })
        }
        if (outcome === UnlinkOutcome.LastMethod) {
          return errorResponse(c, `conflict`, { message: METHOD_IS_LAST, reason: `METHOD_IS_LAST` })
        }
        // The method's sessions ended with it: their sockets close. The sockets of the person's
        // other sessions reconnect by themselves.
        announceSignOut(c, state)
        return c.json({ signedOut: outcome === UnlinkOutcome.UnlinkedAndSignedOut })
      },
    )
}
