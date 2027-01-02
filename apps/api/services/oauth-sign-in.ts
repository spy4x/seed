/**
 * Sign-in with Google and GitHub, and the question before a provider creates an account,
 * on `@spy4x/server/auth/oauth`. The package does the protocol (PKCE, a single-use
 * `state`, the token and profile requests) and decides who a provider account is: the user whose
 * key carries the provider's id, else the user who owns the provider's verified address proven,
 * else nobody. This file decides what the template adds:
 *
 * - **A provider is on only when it was given.** `createSignIn` gets the providers whose client id
 *   and secret are set; every operation answers "off" for any other.
 * - **Nothing is created in the callback.** The package runs with `signUp: "confirm"`: a callback
 *   for an unknown person holds the profile for 10 minutes under a single-use token, which goes to
 *   the browser in an HttpOnly cookie. `confirmSignUp` spends it and creates the auth user, key,
 *   session, profile, first group and audit row in one transaction, as the password sign-up does.
 *   "Go back" takes the held profile out of the flow store, so the token is dead at once, and
 *   leaving the page creates nothing: the token expires by itself.
 * - **The sign-up cookie is signed.** Beside the token it carries what the question shows and
 *   where the profile is held, and the API acts on both. The package's flow store can only take
 *   a held profile out, never read it, so those facts cannot be read back from the server; the
 *   cookie is signed with the cookie secret instead (`@spy4x/platform/signed-payload`), and one
 *   that was edited or written by hand reads as no cookie.
 * - **The question says what creating costs.** The package deletes every other user's unproven
 *   claim to an address the moment someone proves it, so nobody can sit on an address they do
 *   not own. A password account that never confirmed its address therefore loses its password
 *   when the provider's verified owner of that address creates an account. Joining the two
 *   instead would hand the newcomer an account whose password someone else chose, so the rule
 *   stays; the question page warns first, and the account that lost its password gets an audit
 *   row (`UNCONFIRMED_ADDRESS_TAKEN`). Whether a claim was taken is read from the database around
 *   the write that takes it, never from what the browser sent.
 * - **An address that is not verified links nothing.** The package ignores it when it resolves the
 *   person, so such a callback always ends at the question, never inside someone's account.
 * - **Linking from the profile.** Starting it asks for the account's password, or for a provider
 *   sign-in of a moment ago when it has none (the route checks; see the last point). Then the
 *   package's connect flow runs: it is bound to the signed-in user,
 *   adds the provider to that user whatever the provider's address, and never touches another
 *   account's methods. A provider account another user already signs in with is refused, and the
 *   page says so. Its `state` has a cookie of its own; the callback, which both kinds of flow
 *   share, runs the connect when that cookie holds the callback's `state`. The cookie also names
 *   the session that started the link, signed like the sign-up's, and only that session finishes
 *   it: signing out, a password reset or another device ends the link. A provider key carries
 *   its address only when the provider vouches for it and nobody else has proven it; adding such
 *   a key deletes another user's unproven claim to that address, as a sign-up does, and that
 *   user gets the same audit row.
 * - **Unlinking.** Only a provider method, and never the last way in. An address another key holds
 *   proven counts as a way in, since a sign-in code reaches it. The key's sessions end with
 *   it through the foreign key, so unlinking the method this device signed in with signs it out.
 * - **A sign-in a moment ago stands in for the password.** An account made with a provider
 *   has no password to confirm a deletion, a first password or a new address with. Its proof is
 *   the session itself: one a provider sign-in started less than `PROVIDER_PROOF_MINUTES` ago
 *   (`proofUntil`). It proves the browser is signed in to the provider, not who sits at it: on a
 *   browser where the provider is still signed in, signing in again is one click. That is enough
 *   for this product, which aims below bank-level proofs. An old session cannot make
 *   itself recent: the one way to get a provider sign-in without the owner's provider account
 *   would be to link another one, and starting a link asks for the same proof (the password, or
 *   this sign-in of a moment ago). Unlinking asks for the same proof: a session left open
 *   must not take away the way in its owner uses.
 * - **Every link and unlink is mailed** to the account's proven address, naming the
 *   provider and the time, from the same transaction as its audit row (`recordMethodChange`).
 *
 * Held sign-up confirmation lives in `oauth-pending-sign-up.ts`, sign-in methods/unlinking in
 * `oauth-methods.ts`, and audit/claim proxies in `oauth-audit.ts`. Reads no environment and
 * imports no singleton, like `sign-in.ts`.
 *
 * @module
 */

import type { Context } from "hono"
import { deleteCookie, getCookie, setCookie } from "hono/cookie"
import type { CookieOptions } from "hono/utils/cookie"
import { type Type, type } from "arktype"
import { validate } from "@spy4x/validation"
import { createSignedPayloadCodec } from "@spy4x/platform/signed-payload"
import type { AuthKey, AuthSessionRecord, AuthStore, AuthUser } from "@spy4x/server/auth"
import {
  type ConfirmableOAuthSignIn,
  createMemoryOAuthFlowStore,
  createOAuthSignIn,
  type OAuthFlowStore,
  OAuthOutcome,
  type OAuthProviderConfig,
  OAuthSignInError,
  type OAuthSignInResult,
} from "@spy4x/server/auth/oauth"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import {
  SecondFactorStatus,
  type SessionCookie,
  type SessionDevice,
  type SessionManager,
  SessionStatus,
  type SessionStore,
} from "@spy4x/server/sign-in"
import {
  appSignInChallengeSchema,
  type AuthAuditBase,
  AuthAuditEventType,
  type OAuthNotice,
  type OAuthProviderId,
  oauthProviderId,
  type PendingSignUp,
  type SignInMethodsResponse,
  type SignInReview,
  type SignInReviewAnswer,
  type User,
} from "@domain/identity"
import { safeRedirectPath } from "@spy4x/net/redirect-path"
import type { AppDbBase } from "@server/db/db-base.ts"
import type { AppAuthState, SignedIn } from "./sign-in.ts"
import type { SignInParts } from "./sign-in-parts.ts"
import type { StartInGroup } from "./sign-up-gate.ts"
import type { GuestKeeper, KeptGuest } from "./guest-sign-in.ts"
import {
  lockingBeforeUser,
  notingFoundKeys,
  recordMethodChange,
  reportingTakenClaims,
  writeSignInAudit,
  writeTakenClaims,
} from "./oauth-audit.ts"
import { createOAuthMethods, ReviewOutcome, UnlinkOutcome } from "./oauth-methods.ts"
import { createPendingSignUp } from "./oauth-pending-sign-up.ts"

export { ReviewOutcome, UnlinkOutcome }

/** How long a started flow and its cookie live: the package's default, in seconds. */
const FLOW_SECONDS = 600

/**
 * The longest state cookie, in its percent-encoded characters: a browser takes 4,096 for the name
 * and the value, and silently drops a longer cookie. A `next` that does not fit is left out.
 */
const STATE_COOKIE_CHARS = 3_800

/**
 * The most characters all started sign-ins' cookies take together, names included: two of the
 * longest. They go with every auth call until they expire, and a proxy may refuse a request whose
 * `Cookie` header is over 8 KB, so a start drops the oldest ones past this.
 */
const STATE_COOKIES_CHARS = 2 * (STATE_COOKIE_CHARS + 64)

/** The cookies below go only to the auth routes. */
const COOKIE_PATH = "/api/auth"

/**
 * Holds the `state` of a started sign-in, and the page to return to. Named after the `state` too,
 * so sign-ins started in two tabs keep a cookie each.
 */
const stateCookie = (id: OAuthProviderId, state: string) => `oauth_state_${id}_${state}`

/** The name of any started sign-in's cookie, as {@link stateCookie} writes it. */
const STATE_COOKIE_NAME = /^oauth_state_(google|github)_[\w-]+$/

/**
 * Holds the `state` of a link started on the profile and the session that started it, signed: a
 * flow of its own kind, so a cookie of its own.
 */
const connectCookie = (id: OAuthProviderId) => `oauth_connect_${id}`

const stateCookieSchema = type({
  state: "string > 0",
  /** The page sign-in returns to, checked when it was stored and again when it is read. */
  "next?": "string",
  /** The app's PKCE challenge when the flow started in the Android app, checked again when read. */
  "app?": appSignInChallengeSchema,
})

/** The signing purpose of {@link connectCookie}, so no other signed cookie passes for one. */
const CONNECT_COOKIE_PURPOSE = "oauth.connect"

const connectCookieSchema = type({ state: "string > 0", session: "number.integer" })

/**
 * `next` when it is a page of the web app, else `null`: `safeRedirectPath`'s rules, and no `/api`
 * path. The same check the SPA's sign-in pages make (`checkedNext`).
 */
export function pageOrNull(next: string | null | undefined): string | null {
  if (!next) return null
  return safeRedirectPath(next, { fallback: "", refuse: ["/api"] }) || null
}

/** The JSON value of cookie `name` when it fits `schema`, else `null`. */
function readJsonCookie<T>(c: Context, name: string, schema: Type<T>): T | null {
  const raw = getCookie(c, name)
  if (!raw) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  return (validate(schema, parsed).data as T | undefined) ?? null
}

/**
 * What this browser's cookie holds of the sign-in the callback `c` comes back from, or `null` when
 * this browser did not start it with `id`.
 */
function startedSignIn(
  c: Context,
  id: OAuthProviderId,
): typeof stateCookieSchema.infer | null {
  const state = new URL(c.req.url).searchParams.get("state")
  const kept = readJsonCookie(c, stateCookie(id, state ?? ""), stateCookieSchema)
  return kept?.state === state ? kept : null
}

/** Deletes the oldest started sign-ins' cookies that do not fit beside a new one of `size`. */
function makeRoomFor(c: Context, size: number, options: CookieOptions): void {
  let room = STATE_COOKIES_CHARS - size
  // A browser sends the cookies of one path oldest first (RFC 6265, 5.4).
  for (const [name, value] of Object.entries(getCookie(c)).reverse()) {
    if (!STATE_COOKIE_NAME.test(name)) continue
    room -= name.length + encodeURIComponent(value).length
    if (room < 0) deleteCookie(c, name, options)
  }
}

/** What `createSignIn` is given to turn provider sign-in on. */
export interface OAuthOptions {
  /**
   * The providers that are on, each made by the package (`createGoogleOAuthProvider`,
   * `createGitHubOAuthProvider`): its `id` is one of `OAUTH_PROVIDERS`.
   */
  providers: readonly OAuthProviderConfig[]
  /** The web app's origin. A provider's callback is `<origin>/api/auth/<id>/callback`. */
  origin: string
  /**
   * Keeps started flows and waiting sign-ups. Defaults to the package's memory store, which only
   * suits one process; the API passes `createKvOAuthFlowStore` over Valkey.
   */
  flows?: OAuthFlowStore
  /** Sends the token and profile requests. Defaults to `fetch`; tests pass a fake provider. */
  fetch?: (request: Request) => Promise<Response>
  /** The time, for expiry. Defaults to the system's. */
  clock?: { now(): number }
}

/** What the sign-in hands this module of its own parts. */
export interface OAuthInternals {
  db: AppDbBase
  sessionsOver(store: SessionStore<AuthSessionRecord>): SessionManager<AuthSessionRecord>
  /**
   * Ends `previous`, the session this browser held before signing in as `next`, in transaction
   * `tx`, and moves or removes its push subscriptions with it.
   */
  endReplaced(tx: AppDbBase, previous: AppAuthState, next: AuthSessionRecord): Promise<void>
  cookie: SessionCookie
  /**
   * The secret that signs the session cookie, at least 32 characters. The sign-up cookie and the
   * cookie of a link are signed with it too, each under a purpose of its own.
   */
  cookieSecret: string
  secureCookie: boolean
  auditRow(
    c: Context,
    userId: number,
    eventType: AuthAuditEventType,
    identifier?: string | null,
  ): AuthAuditBase
  unlinkTelegramOf: SignInParts["unlinkTelegramOf"]
  deviceOf(c: Context): SessionDevice
  /**
   * The second factor a provider sign-in of an existing user owes, restoring an account that waits
   * to be deleted as a password sign-in does. Throws what {@link isRefusal} recognises when the
   * user may not sign in.
   */
  secondFactorFor(c: Context): (user: AuthUser) => Promise<SecondFactorStatus>
  /** The second factor at a confirmed sign-up: none for a new user, the user's own otherwise. */
  secondFactorAtSignUp(tx: AppDbBase, user: AuthUser): Promise<SecondFactorStatus>
  /** The profile of a user who waits to be deleted with two-factor on, else `null`. */
  waitingForCode(userId: number): Promise<User | null>
  /** Whether `error` means "this user may not sign in" rather than a fault. */
  isRefusal(error: unknown): boolean
  /** Puts a new account in its first group, or throws `SignUpClosedError` (`sign-up-gate.ts`). */
  startInGroup: StartInGroup
  /** A guest's provider link keeps the account, or, when that provider account is taken, offers to switch. */
  guests?: GuestKeeper
}

/**
 * How a provider's callback ended. `app` is the app's PKCE challenge when the flow started in the
 * Android app (the route hands the cookies to the app), else `null`. `next` is the page the flow was
 * started for, checked again.
 */
export type OAuthCallbackResult =
  & (
    /** Signed in: the session cookie is set. */
    | { kind: "signed-in"; signedIn: SignedIn; next: string | null }
    /** Nobody has this provider account: the sign-up cookie is set and the page asks. */
    | { kind: "confirm"; next: string | null }
    /** Nothing to continue with: `notice` says why, `linking` whether it started on the profile. */
    | { kind: "notice"; notice: OAuthNotice; linking: boolean; next: string | null }
  )
  & { app: string | null }

/** The provider sign-in operations the routes call. */
export interface OAuthOperations {
  /** The providers that are on. */
  providers(): OAuthProviderId[]
  /**
   * Starts a flow and sets its state cookie. Returns the provider's page to send the browser to,
   * or `null` when the provider is off. With `linking`, the callback only links to that user.
   * `next` is the page a finished sign-in returns to; anything but a page of the web app is dropped.
   * `app` is the Android app's PKCE challenge, for a sign-in the app started; a link ignores it.
   */
  start(
    c: Context,
    id: OAuthProviderId,
    options?: { linking?: AppAuthState | null; next?: string | null; app?: string | null },
  ): Promise<string | null>
  /**
   * Finishes a flow from the provider's redirect. `current` is the request's session, if any; a
   * flow the app started ignores it, since that session is the phone browser's, not the app's.
   */
  callback(
    c: Context,
    id: OAuthProviderId,
    current: AppAuthState | null,
  ): Promise<OAuthCallbackResult>
  /**
   * The page the sign-in that comes back in this callback was started for, checked again, or
   * `null`. Uses nothing up: for a callback that ends before {@link callback} answers.
   */
  wantedPage(c: Context, id: OAuthProviderId): string | null
  /** The sign-up this browser may confirm, or `null` when none waits or it has expired. */
  pendingSignUp(c: Context): Promise<PendingSignUp | null>
  /**
   * Creates the account the waiting sign-up asks for and signs it in, in one transaction, and
   * clears the sign-up cookie. `null` when nothing waits, or the token is used or expired. The
   * session the browser had before (`current`) ends: the device is the new account's now. Where
   * sign-up is by invitation, `invitation` must admit the provider's verified address, else it
   * throws `SignUpClosedError` and nothing is created; the held profile is spent either way. On an
   * open server whose free plan allows nothing, the new account accepts it in place of a first
   * group of its own; one refused there still gets the account and that first group. A `referral`
   * code records the new first group as referred. `invitationAccepted` answers whether the new
   * account joined the invitation's group.
   *
   * @param firstGroupId The id of the person's first group. Defaults to a new UUID.
   */
  confirmSignUp(
    c: Context,
    current: AppAuthState | null,
    invitation?: string | null,
    referral?: string | null,
    firstGroupId?: string,
  ): Promise<SignedIn & { invitationAccepted: boolean } | null>
  /**
   * Answers "I already have an account": nothing was created, the cookie goes and the held
   * profile leaves the flow store, so a kept copy of the cookie confirms nothing either.
   */
  cancelSignUp(c: Context): Promise<void>
  /** The user's ways in, the providers they could still link, and {@link proofUntil} as text. */
  methods(state: AppAuthState): Promise<SignInMethodsResponse>
  /**
   * Until when the request's session confirms a step that asks an account with no password for
   * proof: `PROVIDER_PROOF_MINUTES` after a provider sign-in started it. `null` for a session a
   * password started, and for one that is older.
   */
  proofUntil(state: AppAuthState): Promise<Date | null>
  /** Only a recent passkey sign-in verifies the person without the authenticator or password. */
  confirmedByPasskey(state: AppAuthState): Promise<boolean>
  /** Removes provider method `keyId` of the user, with its sessions, unless it is the last way in. */
  unlink(c: Context, state: AppAuthState, keyId: number): Promise<UnlinkOutcome>
  /**
   * The passkeys and linked providers added up to the last password reset, a provider that is off
   * too, or `null` when none waits for the user's review.
   */
  review(state: AppAuthState): Promise<SignInReview | null>
  /**
   * Ends the review in one transaction: `keep` leaves every way in as it is, `remove` removes
   * everything {@link review} lists at this moment, with its sessions and their push
   * subscriptions. The password stays; without one nothing is removed.
   */
  answerReview(
    c: Context,
    state: AppAuthState,
    answer: SignInReviewAnswer["answer"],
  ): Promise<ReviewOutcome>
}

/** Builds the provider sign-in over the sign-in's own parts. Without `options` every provider is off. */
export function createOAuthOperations(
  options: OAuthOptions | undefined,
  own: OAuthInternals,
): OAuthOperations {
  const { db, cookie } = own
  const clock = options?.clock ?? { now: () => Date.now() }
  const flows = options?.flows ?? createMemoryOAuthFlowStore({ clock })
  const enabled = new Map<OAuthProviderId, OAuthProviderConfig>()
  for (const provider of options?.providers ?? []) {
    const id = oauthProviderId(provider.id)
    if (id === null) throw new TypeError(`unknown sign-in provider "${provider.id}"`)
    enabled.set(id, provider)
  }
  const sessions = own.sessionsOver(db.sessionStore)
  const cookieOptions = {
    httpOnly: true,
    secure: own.secureCookie,
    sameSite: "Lax",
    path: COOKIE_PATH,
  } as const

  /** The package's sign-in with `id` over these stores. Cheap: it only checks its options. */
  function signInWith(
    id: OAuthProviderId,
    over: {
      store: AuthStore
      sessions: SessionManager<AuthSessionRecord>
      secondFactorFor: (user: AuthUser) => Promise<SecondFactorStatus>
    },
    /** Told where the flow store keeps a profile that waits for the person's answer. */
    onHeld?: (key: string) => void,
  ): ConfirmableOAuthSignIn {
    return createOAuthSignIn({
      ...over,
      provider: enabled.get(id)!,
      redirectUri: `${options!.origin}/api/auth/${id}/callback`,
      flows: onHeld
        ? {
          take: (key) => flows.take(key),
          async put(key, flow, expiresAt) {
            await flows.put(key, flow, expiresAt)
            if (flow.signUp) onHeld(key)
          },
        }
        : flows,
      fetch: options!.fetch,
      clock,
      signUp: "confirm",
    })
  }

  /**
   * After the package signed an existing user in: the last sign-in time and the audit rows, in one
   * transaction, then the cookie. When they cannot be written the session is deleted again.
   */
  async function finishSignIn(c: Context, result: OAuthSignInResult): Promise<SignedIn> {
    const { session, cookieValue } = result.session
    let user: User
    try {
      const waiting = await own.waitingForCode(result.user.id)
      user = await db.begin(async (tx) => {
        // A deleted row takes no update; the code that restores it comes later.
        const row = waiting ?? await tx.user.updateOne({
          id: result.user.id,
          data: { lastLoginAt: new Date() },
        })
        if (!row) throw new Error("User not found")
        await writeSignInAudit(c, tx, result, own.auditRow)
        return row
      })
    } catch (error) {
      await sessions.deleteForUser(result.user.id, session.id)
      throw error
    }
    await cookie.set(c, session, cookieValue)
    return { user, session }
  }

  const pending = createPendingSignUp({
    db,
    enabled,
    flows,
    clock,
    cookie,
    cookieSecret: own.cookieSecret,
    cookieOptions,
    sessionsOver: own.sessionsOver,
    secondFactorAtSignUp: own.secondFactorAtSignUp,
    deviceOf: own.deviceOf,
    auditRow: own.auditRow,
    startInGroup: own.startInGroup,
    endReplaced: own.endReplaced,
    signInWith,
  })

  const linkCookie = createSignedPayloadCodec({
    secret: own.cookieSecret,
    purpose: CONNECT_COOKIE_PURPOSE,
    version: 1,
    schema: connectCookieSchema,
  })

  const accountMethods = createOAuthMethods({
    db,
    enabled,
    sessions,
    sessionsOver: own.sessionsOver,
    secondFactorAtSignUp: own.secondFactorAtSignUp,
    cookie,
    clock,
    auditRow: own.auditRow,
    unlinkTelegramOf: own.unlinkTelegramOf,
    signInWith,
  })

  return {
    providers: () => [...enabled.keys()],

    async start(c, id, { linking = null, next = null, app = null } = {}) {
      if (!enabled.has(id)) return null
      const provider = signInWith(id, {
        store: db.authStore,
        sessions,
        secondFactorFor: own.secondFactorFor(c),
      })
      if (linking) {
        const { url, state } = await provider.connectUrl(linking.user.id)
        const started = await linkCookie.sign({ state, session: linking.session.id })
        setCookie(c, connectCookie(id), started, {
          ...cookieOptions,
          maxAge: FLOW_SECONDS,
        })
        return url.href
      }
      const { url, state } = await provider.authorizationUrl()
      const kept: typeof stateCookieSchema.infer = { state }
      if (pageOrNull(next)) kept.next = pageOrNull(next)!
      if (app) kept.app = app
      if (encodeURIComponent(JSON.stringify(kept)).length > STATE_COOKIE_CHARS) delete kept.next
      const name = stateCookie(id, state)
      const size = name.length + encodeURIComponent(JSON.stringify(kept)).length
      makeRoomFor(c, size, cookieOptions)
      setCookie(c, name, JSON.stringify(kept), {
        ...cookieOptions,
        maxAge: FLOW_SECONDS,
      })
      return url.href
    },

    wantedPage: (c, id) => pageOrNull(startedSignIn(c, id)?.next),

    async callback(c, id, current) {
      const query = new URL(c.req.url).searchParams
      // Both kinds of flow come back here. The one whose cookie holds this `state` is the one
      // that started it, and only that cookie is used up.
      const raw = getCookie(c, connectCookie(id))
      const read = raw ? await linkCookie.verify(raw) : null
      const connect = read?.ok ? read.value : null
      const linking = connect !== null && connect.state === query.get("state")
      const kept = linking ? null : startedSignIn(c, id)
      if (linking) deleteCookie(c, connectCookie(id), cookieOptions)
      if (kept) deleteCookie(c, stateCookie(id, kept.state), cookieOptions)
      const app = kept?.app ?? null
      const next = pageOrNull(kept?.next)
      const failed = (notice: OAuthNotice = "failed"): OAuthCallbackResult => ({
        kind: "notice",
        notice,
        linking,
        next,
        app,
      })
      if (!enabled.has(id)) return failed()

      if (linking) {
        // A link needs the session that started it, fully signed in; the package checks that it is
        // the same user.
        if (
          current?.session.id !== connect.session ||
          current.session.secondFactor === SecondFactorStatus.Pending
        ) return failed()
        const link: { added: boolean | KeptGuest } = { added: false }
        // The keys the link looked up, to find the other account when the identity is taken.
        const found: AuthKey[] = []
        try {
          await signInWith(id, {
            store: db.authStore,
            sessions,
            secondFactorFor: own.secondFactorFor(c),
          }).handleConnectCallback({
            query,
            browserState: connect.state,
            userId: current.user.id,
            withTransaction: (connect) =>
              db.begin(async (tx) => {
                const taken: AuthKey[] = []
                // The order an unlink and a reset take the account's rows in, before any key or address.
                const store = lockingBeforeUser(tx.authStore, async (userId) => {
                  await tx.lockAuthUser(userId)
                  await tx.lockUser(userId)
                })
                const result = await connect(
                  reportingTakenClaims(notingFoundKeys(store, found), taken),
                )
                if (result.outcome !== OAuthOutcome.Connected) {
                  link.added = false
                  return result
                }
                // The provider took its time: a reset that finished before the link locked the account
                // ended this session, and one that comes later waits and lists the new key for review.
                const session = await tx.sessionStore.findById(current.session.id)
                if (session?.status !== SessionStatus.Active) {
                  throw new OAuthSignInError("invalid-state")
                }
                await recordMethodChange(
                  c,
                  tx,
                  result.key.userId,
                  AuthAuditEventType.SIGN_IN_METHOD_LINKED,
                  result.key.method,
                  own.auditRow,
                )
                await writeTakenClaims(c, tx, taken, result.key.method, own.auditRow)
                link.added = await own.guests?.keep(
                  c,
                  tx,
                  result.key.userId,
                  result.key.id,
                  result.key.method,
                ) ?? true
                return result
              }),
          })
        } catch (error) {
          if (error instanceof OAuthSignInError) {
            if (error.reason !== "identity-taken") return failed()
            // A guest whose provider account already signs in to another account here gets the
            // choice to switch to it: the provider just proved the person holds that account.
            const other = found.find((key) =>
              key.userId !== current.user.id && key.method !== PASSWORD_METHOD
            )
            if (current.user.guestSince && other && own.guests) {
              await own.guests.taken(current.user.id, other, false)
              return failed("guest-taken")
            }
            return failed("link-taken")
          }
          throw error
        }
        if (typeof link.added === "object") {
          // The guest's sessions ended with the keep: this browser goes on with the new one.
          await own.cookie.set(c, link.added.session, link.added.cookieValue)
          return { kind: "notice", notice: "kept", linking, next, app }
        }
        return {
          kind: "notice",
          notice: link.added ? "linked" : "link-exists",
          linking,
          next,
          app,
        }
      }

      let held = ""
      let result
      try {
        result = await signInWith(id, {
          store: db.authStore,
          sessions,
          secondFactorFor: own.secondFactorFor(c),
        }, (key) => held = key).handleCallback({
          query,
          browserState: kept?.state,
          device: own.deviceOf(c),
        })
      } catch (error) {
        if (error instanceof OAuthSignInError || own.isRefusal(error)) return failed()
        throw error
      }

      if (result.outcome === OAuthOutcome.PendingSignUp) {
        await pending.hold(c, id, held, result)
        return { kind: "confirm", next, app }
      }

      const signedIn = await finishSignIn(c, result)
      // The cookie now names the new session; the one this browser had would only linger. A flow
      // the app started leaves the phone browser's own session alone: the cookie goes to the app.
      if (current && !app) await db.begin((tx) => own.endReplaced(tx, current, signedIn.session))
      return { kind: "signed-in", signedIn, next, app }
    },

    pendingSignUp: pending.pendingSignUp,
    confirmSignUp: pending.confirmSignUp,
    cancelSignUp: pending.cancelSignUp,
    ...accountMethods,
  }
}
