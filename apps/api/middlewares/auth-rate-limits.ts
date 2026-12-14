import type { Context, MiddlewareHandler } from "hono"
import {
  clientIp,
  clientIpBucket,
  type Clock,
  createStoreLimiter,
  failOpenLimiter,
  type RateLimitDecision,
  type RateLimitStore,
} from "@spy4x/platform/rate-limit"
import { sha256Hex } from "@spy4x/platform/tokens"
import {
  createRateLimitMiddleware,
  type RateLimitContext,
  serveRemoteAddr,
  userThenIp,
} from "@spy4x/platform/rate-limit/hono"
import { GUEST_STARTS_PER_HOUR } from "@domain/identity"
import type { APIContext } from "../_types.ts"
import type { AppAuthState } from "../services/sign-in.ts"

/**
 * Password reset mails one client, as {@link signUpClient} counts it, may have sent to one address
 * per {@link RESET_WINDOW_MS}: "Forgot password" or a new code for one. Keyed by the address and
 * the client together, so a stranger who keeps asking for an address's reset spends only their own
 * share, and the address's owner, from their own network, still gets a code.
 */
export const RESET_MAILS_PER_CLIENT = 3

/**
 * Password reset mails all clients together may have sent to one address per
 * {@link RESET_WINDOW_MS}, so many networks together still cannot flood an inbox. The admin's "Send
 * password reset" spends only this one.
 */
export const RESET_MAILS_PER_ADDRESS = 10

/** The window of both reset budgets: one hour. */
export const RESET_WINDOW_MS = 60 * 60_000

/** The store prefix of both reset budgets. */
export const RESET_STORE = `ratelimit-reset`

/**
 * The keys of one address's reset budgets: hashes, never the address. The address key is the one
 * the address-only budget always used, so budgets already in the store carry over.
 */
export async function resetBudgetKeys(
  email: string,
  client: string,
): Promise<{ address: string; client: string }> {
  const hash = await sha256Hex(email)
  return { address: `auth-reset:${hash}`, client: `auth-reset:${hash}:${client}` }
}

/**
 * Code mails a signed-in account may have sent to its own address per
 * {@link EMAIL_CODE_ADDRESS_WINDOW_MS}. A sign-up spends {@link SIGN_UP_CODE_MAILS_PER_CLIENT} and
 * {@link SIGN_UP_CODE_MAILS_PER_ADDRESS} instead, so a stranger's sign-ups cannot run it out.
 */
export const EMAIL_CODE_MAILS_PER_ADDRESS = 3

/** The window of {@link EMAIL_CODE_MAILS_PER_ADDRESS}: one hour. */
export const EMAIL_CODE_ADDRESS_WINDOW_MS = 60 * 60_000

/** The store prefix of {@link EMAIL_CODE_MAILS_PER_ADDRESS}. */
export const EMAIL_CODE_STORE = `ratelimit-email-code`

/** The key of one address's {@link EMAIL_CODE_MAILS_PER_ADDRESS}: a hash, never the address. */
export async function emailCodeBudgetKey(email: string): Promise<string> {
  return `auth-email-code:${await sha256Hex(email)}`
}

/**
 * Sign-up code mails one client, an IPv4 address or an IPv6 /48, may have sent to one address per
 * {@link SIGN_UP_CODE_WINDOW_MS}: a sign-up or a new code for one. Keyed by the address and the
 * client together, so a stranger who starts sign-ups for an address spends only their own share,
 * and the address's owner, from their own network, still gets a code.
 */
export const SIGN_UP_CODE_MAILS_PER_CLIENT = 3

/**
 * Sign-up code mails all clients together may have sent to one address per
 * {@link SIGN_UP_CODE_WINDOW_MS}, so many networks together still cannot flood an inbox. Higher
 * than {@link SIGN_UP_CODE_MAILS_PER_CLIENT}, so a stranger needs several networks to reach it. A
 * new code for a waiting sign-up may still go past it, from
 * {@link SIGN_UP_RESEND_RESERVE_PER_REQUEST}.
 */
export const SIGN_UP_CODE_MAILS_PER_ADDRESS = 10

/** The window of both sign-up code budgets: one hour. */
export const SIGN_UP_CODE_WINDOW_MS = 60 * 60_000

/** The store prefix of both sign-up code budgets and of each request's resend reserve. */
export const SIGN_UP_CODE_STORE = `ratelimit-sign-up-code`

/**
 * The keys of one address's sign-up code budgets, the whole address's and one client's: hashes,
 * never the address. `client` is what {@link signUpClient} answers.
 */
export async function signUpCodeBudgetKeys(
  email: string,
  client: string,
): Promise<{ address: string; client: string }> {
  const hash = await sha256Hex(email)
  return { address: `auth-sign-up-code:${hash}`, client: `auth-sign-up-code:${hash}:${client}` }
}

/**
 * New codes one waiting sign-up request may still be sent per {@link SIGN_UP_CODE_WINDOW_MS} once
 * its address's {@link SIGN_UP_CODE_MAILS_PER_ADDRESS} is spent, so strangers on many networks
 * cannot leave the owner who signed up first without a new code. Only the browser holding the
 * request's signed cookie asks for one, so no stranger can spend another request's reserve. A new
 * sign-up never spends it.
 */
export const SIGN_UP_RESEND_RESERVE_PER_REQUEST = 1

/**
 * The key of one sign-up request's {@link SIGN_UP_RESEND_RESERVE_PER_REQUEST}, in
 * {@link SIGN_UP_CODE_STORE}: a hash of the request's id.
 */
export async function signUpResendReserveKey(requestId: string): Promise<string> {
  return `auth-sign-up-resend:${await sha256Hex(requestId)}`
}

/**
 * The IPv6 network one client counts as for {@link SIGN_UP_CODE_MAILS_PER_CLIENT}: a /48, wider than
 * the /64 of the per-IP limits. A free tunnel broker hands anyone a /48, which holds 65,536 /64s, so
 * per /64 one stranger could spend the address's whole {@link SIGN_UP_CODE_MAILS_PER_ADDRESS}; per
 * /48 that stranger gets one share. Neighbours behind one /48 share it too, which costs them at most
 * a wait for a sign-up code to one address.
 */
export const SIGN_UP_CLIENT_IPV6_PREFIX = 48

/**
 * The client a request counts as for {@link SIGN_UP_CODE_MAILS_PER_CLIENT}: its IPv4 address, or its
 * IPv6 /48 ({@link SIGN_UP_CLIENT_IPV6_PREFIX}), read the same way as for the per-IP limits
 * (`X-Real-IP`, else the connection).
 */
export function signUpClient(c: Context<APIContext>): string {
  // `c.env` is what `serve` (`@spy4x/platform/server/serve`) hands Hono, the same object the
  // per-IP limits read.
  const remoteAddr = serveRemoteAddr({ req: c.req.raw, env: c.env } as RateLimitContext)
  return clientIpBucket(clientIp(c.req.raw, remoteAddr, "x-real-ip"), {
    ipv6Prefix: SIGN_UP_CLIENT_IPV6_PREFIX,
  })
}

/**
 * Sign-in codes one client, as {@link signUpClient} counts it, may have sent to one address per
 * {@link SIGN_IN_CODE_WINDOW_MS}. Keyed by the address and the client together, like
 * the sign-up codes: a stranger who keeps asking for an address's codes spends only their own share.
 */
export const SIGN_IN_CODE_MAILS_PER_CLIENT = 3

/** Sign-in codes all clients together may have sent to one address per window. */
export const SIGN_IN_CODE_MAILS_PER_ADDRESS = 10

/** The window of both sign-in code budgets: one hour. */
export const SIGN_IN_CODE_WINDOW_MS = 60 * 60_000

/** The store prefix of both sign-in code budgets. */
export const SIGN_IN_CODE_STORE = `ratelimit-sign-in-code`

/** The keys of one address's sign-in code budgets: hashes, never the address. */
export async function signInCodeBudgetKeys(
  email: string,
  client: string,
): Promise<{ address: string; client: string }> {
  const hash = await sha256Hex(email)
  return { address: `auth-sign-in-code:${hash}`, client: `auth-sign-in-code:${hash}:${client}` }
}

/**
 * Code mails one account may send to an address it wants to move to, per
 * {@link EMAIL_CHANGE_ACCOUNT_WINDOW_MS}, whatever the address. The account pays, not the address:
 * the address may belong to someone else, whose own budget must stay theirs.
 */
export const EMAIL_CHANGE_MAILS_PER_ACCOUNT = 3

/** The window of {@link EMAIL_CHANGE_MAILS_PER_ACCOUNT}: one hour. */
export const EMAIL_CHANGE_ACCOUNT_WINDOW_MS = 60 * 60_000

/**
 * Code mails all accounts together may send to one address they want to move to, per
 * {@link EMAIL_CHANGE_ADDRESS_WINDOW_MS}. Separate from {@link EMAIL_CODE_MAILS_PER_ADDRESS}, so
 * many accounts cannot flood an inbox, yet cannot run its owner's own budget out either.
 */
export const EMAIL_CHANGE_MAILS_PER_ADDRESS = 3

/** The window of {@link EMAIL_CHANGE_MAILS_PER_ADDRESS}: one hour. */
export const EMAIL_CHANGE_ADDRESS_WINDOW_MS = 60 * 60_000

/**
 * How many times `settings.limit` one operator's thumbnail budget holds. A page of a group's files
 * asks for up to 25 tiles at once, so paging through images would run the normal budget out and
 * refuse every other admin action for the rest of the window.
 */
export const THUMBNAIL_LIMIT_FACTOR = 10

/**
 * Password sign-ins one login's devices may try together per {@link DEVICE_SIGN_IN_WINDOW_MS}: a
 * browser whose device cookie (`services/sign-in-device.ts`) names the login it signs in to and that
 * login's current password. It spends this budget instead of the strict one per address, so
 * strangers cannot run it out; its wrong passwords count on a lock of the device's own. The budget
 * is the login's, not the device's: each right password mints a new cookie, so a budget per device
 * would let an account mint cookies for itself and check passwords without bound.
 */
export const DEVICE_SIGN_IN_ATTEMPTS = 10

/** The window of {@link DEVICE_SIGN_IN_ATTEMPTS}: 15 minutes. */
export const DEVICE_SIGN_IN_WINDOW_MS = 15 * 60_000

/** The store prefix of {@link DEVICE_SIGN_IN_ATTEMPTS}. */
export const DEVICE_SIGN_IN_STORE = `ratelimit-device`

/** The rate limits the auth routes mount. Each one answers 429 with `Retry-After` when spent. */
export interface AuthRateLimits {
  /**
   * Strict limit per client IP, for sign-in, sign-up, asking for a reset code and using one, where
   * no user is known yet. A password sign-in runs it from its handler, and only when the request
   * has no device cookie for its login (`deviceSignIn`). A sign-in with Google or GitHub spends one
   * attempt when the provider sends the browser back, and a second one when the person then confirms a new account;
   * leaving for the provider spends the normal limit.
   */
  strictByIp: MiddlewareHandler<APIContext>
  /**
   * Strict limit per signed-in user, for every step that checks the current password: changing it
   * or the address, and handing a group to another member (`/groups/:groupId/transfer`).
   */
  strictByUser: MiddlewareHandler<APIContext>
  /**
   * Slow limit per signed-in user, for checking a six-digit one-time code: `/totp/check` and
   * `/totp/connect/finish` share one budget. Only failed checks (status 400 and above) spend it.
   */
  otpByUser: MiddlewareHandler<APIContext>
  /**
   * Spends one of the client's {@link GUEST_STARTS_PER_HOUR} new guest accounts an hour,
   * counted per address as the sign-up mails are (an IPv6 client by its prefix), and says whether
   * it was allowed. Refuses the same way as `emailCodeByAddress` when the store fails: this budget
   * stands between a script and a database full of empty accounts.
   */
  guestStart(c: Context<APIContext>): Promise<RateLimitDecision>
  /**
   * Spends one of the strict budget's attempts for the account `targetUserId` that guests ask to
   * switch to, and says whether it was allowed. Keyed by that account, under a prefix of its own,
   * so fresh guests buy no fresh guesses and the account's own `strictByUser` budget is untouched.
   * A store failure throws, like the strict limit: this budget stands between a guesser and the
   * account's password and one-time code.
   */
  guestSwitchTarget(targetUserId: number): Promise<RateLimitDecision>
  /**
   * Spends one of the login's {@link DEVICE_SIGN_IN_ATTEMPTS} password sign-ins from its devices
   * and says whether it was allowed; `loginKey` is the login's `passwordFailureSubject`, which every
   * device of the login shares. `password/check` calls it instead of `strictByIp` once the request's
   * device cookie names its login. Refuses the same way as `emailCodeByAddress` when the store
   * fails: this budget stands between a stolen cookie and the password.
   */
  deviceSignIn(loginKey: string): Promise<RateLimitDecision>
  /** Normal limit per signed-in user, else per client IP, for every other auth route. */
  normal: MiddlewareHandler<APIContext>
  /**
   * The admin Files tab's image tiles: a budget per user of its own, {@link THUMBNAIL_LIMIT_FACTOR}
   * times the normal one, so tiles never spend the normal budget. Lets a request through when its
   * store fails, as `normal` does.
   */
  thumbnail: MiddlewareHandler<APIContext>
  /**
   * Spends one of the client's {@link RESET_MAILS_PER_CLIENT} reset mails to the address, then one
   * of the address's {@link RESET_MAILS_PER_ADDRESS}, as `signUpCode` does, and says whether both
   * allowed it. "Forgot password" and a new code for it call it once they know the address. A
   * store failure throws, like the strict limit: this budget stands between an attacker and a flood
   * of mail to someone else's inbox.
   */
  resetCode(c: Context<APIContext>, email: string): Promise<RateLimitDecision>
  /**
   * Spends one of the address's {@link RESET_MAILS_PER_ADDRESS} reset mails, the total that
   * `resetCode` spends too, with no client share: the admin's "Send password reset" calls it. A
   * store failure throws, as for `resetCode`.
   */
  resetByAddress(email: string): Promise<RateLimitDecision>
  /**
   * Spends one of the address's {@link EMAIL_CODE_MAILS_PER_ADDRESS} code mails, the same way
   * `resetByAddress` spends a reset code, and refuses the same way when the store fails.
   */
  emailCodeByAddress(email: string): Promise<RateLimitDecision>
  /**
   * Spends one of the client's {@link SIGN_UP_CODE_MAILS_PER_CLIENT} sign-up code mails to the
   * address, then one of the address's {@link SIGN_UP_CODE_MAILS_PER_ADDRESS}, and says whether
   * both allowed it. A client past its own share spends nothing of the address's, so one network
   * that keeps asking cannot run the address's budget out. Refuses the same way as
   * `emailCodeByAddress` when the store fails.
   */
  signUpCode(c: Context<APIContext>, email: string): Promise<RateLimitDecision>
  /**
   * Spends what a new code for the waiting sign-up `requestId` costs, and says whether it is
   * allowed. First the client's share, as `signUpCode` does: refused there, nothing else is
   * spent. Then the address's total; refused there, one of the request's own
   * {@link SIGN_UP_RESEND_RESERVE_PER_REQUEST}. Refused by both, it waits for whichever frees
   * first. Refuses the same way as `emailCodeByAddress` when the store fails.
   */
  signUpResend(c: Context<APIContext>, email: string, requestId: string): Promise<RateLimitDecision>
  /**
   * Spends one of the client's {@link SIGN_IN_CODE_MAILS_PER_CLIENT} sign-in codes to the address,
   * then one of the address's {@link SIGN_IN_CODE_MAILS_PER_ADDRESS}, as `signUpCode` does, and
   * refuses the same way when the store fails.
   */
  signInCode(c: Context<APIContext>, email: string): Promise<RateLimitDecision>
  /**
   * Spends one of the account's {@link EMAIL_CHANGE_MAILS_PER_ACCOUNT} code mails to a new address,
   * and refuses the same way as `emailCodeByAddress` when the store fails.
   */
  emailChangeByUser(userId: number): Promise<RateLimitDecision>
  /**
   * Spends one of the address's {@link EMAIL_CHANGE_MAILS_PER_ADDRESS} code mails from accounts
   * that want to move to it, and refuses the same way as `emailCodeByAddress` when the store fails.
   */
  emailChangeByAddress(email: string): Promise<RateLimitDecision>
}

/** Limits per window, from `config.rateLimiter`. */
export interface AuthRateLimitSettings {
  windowMs: number
  strictLimit: number
  limit: number
  /** Window of the one-time-code limit, much longer than `windowMs`. */
  otpWindowMs: number
  /** One-time-code checks per `otpWindowMs`. */
  otpLimit: number
  /**
   * Builds the store one limiter keeps its budgets in. `name` is that limiter's own key prefix:
   * `ratelimit-strict`, `ratelimit-otp`, `ratelimit-reset`, `ratelimit-email-code`,
   * `ratelimit-sign-up-code`, `ratelimit-email-change`, `ratelimit-email-change-address`,
   * `ratelimit-guest`, `ratelimit-device`, `ratelimit-normal` or `ratelimit-thumbnail`. Production passes `createRedisRateLimitStore` over Valkey; tests pass an
   * in-process store.
   */
  store: (name: string) => RateLimitStore
  /**
   * Told each time a store failure is let pass: the normal limit allowing a request, or a correct
   * one-time code whose slot could not be given back.
   */
  onStoreError: (error: unknown) => void
  /** Injected by tests. */
  clock?: Clock
}

/**
 * Build the auth rate limits over the stores `settings.store` builds. In production that is Valkey
 * through the atomic `createRedisRateLimitStore`, so every budget survives an API restart or
 * deploy, and any number of API instances share one exact budget per client. Compose runs Valkey
 * without persistence (`--save ""`), so restarting Valkey itself still empties every budget. Compose
 * also runs Valkey with `--maxmemory-policy allkeys-lru`, so under memory pressure a budget may be
 * evicted like any cached key; a budget under attack is touched on every attempt and is the last to
 * go, and the Postgres failure counter still bounds one-time-code guesses.
 *
 * When Valkey fails, the strict, one-time-code, reset and code-mail limits refuse the request (the
 * error reaches Hono's error handler, which answers 500): they stand between an attacker and a
 * password, a six-digit code or someone else's inbox, and letting attempts through unseen is the
 * attack they exist to stop. The normal
 * limit lets the request through and reports the error through `settings.onStoreError`, so sign-out
 * and `/me` keep working while Valkey is down, as the rest of the signed-in API does. The normal
 * and thumbnail limits use `failOpenLimiter` for that; the others must never be wrapped in it. A correct
 * one-time code whose slot cannot be given back keeps its response (the session cookie included),
 * and the slot stays spent; that error is reported through `settings.onStoreError` too.
 *
 * Shared budgets, on purpose: sign-in, sign-up and both halves of a password reset from one IP
 * spend one strict budget, since each guesses or probes an account. The one exception is a
 * password sign-in from a browser whose device cookie names the login: it spends that login's
 * device budget (`deviceSignIn`) instead, and that device's lock in place of the lock per name, so a
 * stranger who shares the owner's address, or knows the owner's name, cannot keep the owner out.
 * Asking for a reset code also
 * spends the client's share of the address's reset mails and the address's reset total
 * (`resetCode`), so a stranger who keeps asking runs out of their own share, not of its owner's,
 * and many networks together still cannot flood one inbox; the admin's reset mail spends only that
 * total (`resetByAddress`). `/totp/check` and `/totp/connect/finish` spend one user's one-time-code
 * budget, so switching routes buys no extra guesses. The e-mail address routes (asking for a code,
 * checking one, changing the address) spend the user's strict budget. A code mail to the account's
 * own address also spends that address's budget (`emailCodeByAddress`). A code mail to an address
 * the account wants to move to spends the account's budget (`emailChangeByUser`) and a separate
 * budget of that address for change mails (`emailChangeByAddress`) instead: the address may be
 * someone else's, and a stranger must not run its owner's budget out, while many strangers
 * together still cannot flood it. A sign-up and a new code for one prove nothing yet, so they spend
 * neither of those: they spend the client's share of the address's sign-up mails and the
 * address's sign-up total (`signUpCode`), so a stranger who signs an address up runs out of their
 * own share, not of its owner's. A new code for a waiting sign-up spends the same two, and once
 * the total is spent, the request's own reserve (`signUpResend`), so strangers on four networks
 * cannot keep the owner who signed up first from a new code. A stranger's own sign-ups each have a
 * reserve too, so the hourly cap on sign-up mails to one address is no longer the total, 10: it
 * is the total plus one new code per sign-up request alive in that hour. A request alive in it was
 * made in it, spending the total, or made in the hour before and kept alive into it, so in the
 * worst case 30 mails reach one address in 60 minutes: the total, 10 reserves of requests from the
 * hour before and 10 of requests made in it. Each network sends at most three, so 30 takes ten
 * networks. Every other auth route spends one normal budget per user, else
 * per IP. Each route mounts its limiter after its cross-site check, so a
 * refused cross-site request spends nobody's budget.
 *
 * The one-time-code limit is separate because a six-digit code is a small secret: one random guess
 * succeeds about once in 333,000 tries, so it needs far fewer attempts per day than a password.
 * Only wrong codes spend it (`skipSuccessful`), so a user who signs in six times in one window is
 * never refused. The failure counter in `services/totp-failures.ts` lives in Postgres and is what
 * limits guesses over days and years.
 *
 * Client address: the client IP comes from `X-Real-IP`, which Traefik overwrites on every request.
 * The connection's own address, which `serve` hands Hono as `env.remoteAddr`, is the
 * fallback. `CF-Connecting-IP` and `X-Forwarded-For` are not read here. Only a trusted proxy may
 * send `X-Real-IP`: `requireProxyForForwardedHeaders` (`@spy4x/server/http/trusted-proxy`), in
 * front of every route, refuses a request that carries it, or either other header, from any other
 * peer, so a container on the shared `proxy` network that calls the API directly is counted under
 * its own address. The trusted proxies are `PROXY_HOSTS`: Traefik and this project's website in
 * the compose stack. Two setups still break this. Behind Cloudflare's proxy, Traefik sets
 * `X-Real-IP` to a Cloudflare address, so users share budgets per Cloudflare edge instead of per
 * client. Behind a tunnel or proxy that passes no client address on, every visitor shares one
 * budget; the device cookie keeps the owner's own browser out of it (spy4x/seed#1071).
 */
export function createAuthRateLimits(settings: AuthRateLimitSettings): AuthRateLimits {
  const { windowMs, clock, store } = settings
  const strict = createStoreLimiter(store("ratelimit-strict"), {
    windowMs,
    limit: settings.strictLimit,
    clock,
  })
  const otp = createStoreLimiter(store("ratelimit-otp"), {
    windowMs: settings.otpWindowMs,
    limit: settings.otpLimit,
    clock,
  })
  // Both reset budgets share one store: sliding windows an hour long, keyed by a hash of the
  // address, so Valkey never holds an address.
  const resetStore = store(RESET_STORE)
  const resetByClient = createStoreLimiter(resetStore, {
    windowMs: RESET_WINDOW_MS,
    limit: RESET_MAILS_PER_CLIENT,
    clock,
  })
  const reset = createStoreLimiter(resetStore, {
    windowMs: RESET_WINDOW_MS,
    limit: RESET_MAILS_PER_ADDRESS,
    clock,
  })
  const emailCode = createStoreLimiter(store(EMAIL_CODE_STORE), {
    windowMs: EMAIL_CODE_ADDRESS_WINDOW_MS,
    limit: EMAIL_CODE_MAILS_PER_ADDRESS,
    clock,
  })
  // Both sign-up budgets share one store: a client's share and the whole address's, so a stranger
  // cannot run the owner's share out, and many strangers together cannot flood the inbox. Each
  // waiting request's reserve lives there too, under a key of its own.
  const signUpStore = store(SIGN_UP_CODE_STORE)
  const signUpByClient = createStoreLimiter(signUpStore, {
    windowMs: SIGN_UP_CODE_WINDOW_MS,
    limit: SIGN_UP_CODE_MAILS_PER_CLIENT,
    clock,
  })
  const signUpByAddress = createStoreLimiter(signUpStore, {
    windowMs: SIGN_UP_CODE_WINDOW_MS,
    limit: SIGN_UP_CODE_MAILS_PER_ADDRESS,
    clock,
  })
  const signUpReserve = createStoreLimiter(signUpStore, {
    windowMs: SIGN_UP_CODE_WINDOW_MS,
    limit: SIGN_UP_RESEND_RESERVE_PER_REQUEST,
    clock,
  })
  // The same two budgets for sign-in codes, in a store of their own.
  const codeStore = store(SIGN_IN_CODE_STORE)
  const codeByClient = createStoreLimiter(codeStore, {
    windowMs: SIGN_IN_CODE_WINDOW_MS,
    limit: SIGN_IN_CODE_MAILS_PER_CLIENT,
    clock,
  })
  const codeByAddress = createStoreLimiter(codeStore, {
    windowMs: SIGN_IN_CODE_WINDOW_MS,
    limit: SIGN_IN_CODE_MAILS_PER_ADDRESS,
    clock,
  })
  // Keyed by the account, so asking to move to someone else's address spends only the asker's.
  const emailChange = createStoreLimiter(store("ratelimit-email-change"), {
    windowMs: EMAIL_CHANGE_ACCOUNT_WINDOW_MS,
    limit: EMAIL_CHANGE_MAILS_PER_ACCOUNT,
    clock,
  })
  // Keyed by a hash of the target address: all accounts that ask to move to it share this one.
  const emailChangeAddress = createStoreLimiter(store("ratelimit-email-change-address"), {
    windowMs: EMAIL_CHANGE_ADDRESS_WINDOW_MS,
    limit: EMAIL_CHANGE_MAILS_PER_ADDRESS,
    clock,
  })
  // An hour long, so a script cannot fill the database with empty accounts.
  // Keyed by the login of a verified cookie, shared by all its devices: only a browser that proved
  // the login's current password has one, and minting more cookies buys no more checks.
  const device = createStoreLimiter(store(DEVICE_SIGN_IN_STORE), {
    windowMs: DEVICE_SIGN_IN_WINDOW_MS,
    limit: DEVICE_SIGN_IN_ATTEMPTS,
    clock,
  })
  const guest = createStoreLimiter(store("ratelimit-guest"), {
    windowMs: 60 * 60_000,
    limit: GUEST_STARTS_PER_HOUR,
    clock,
  })
  const normal = failOpenLimiter(
    createStoreLimiter(store("ratelimit-normal"), { windowMs, limit: settings.limit, clock }),
    { limit: settings.limit, onError: settings.onStoreError },
  )
  const thumbnailLimit = settings.limit * THUMBNAIL_LIMIT_FACTOR
  const thumbnail = failOpenLimiter(
    createStoreLimiter(store("ratelimit-thumbnail"), { windowMs, limit: thumbnailLimit, clock }),
    { limit: thumbnailLimit, onError: settings.onStoreError },
  )
  const userId = (_: Request, context: RateLimitContext<APIContext>) =>
    (context.get?.("auth") as AppAuthState | null | undefined)?.user.id?.toString()
  const noUser = () => undefined
  const byIp = userThenIp<APIContext>(noUser, { trustedProxy: "x-real-ip" })
  const byUser = userThenIp<APIContext>(userId, { trustedProxy: "x-real-ip" })
  return {
    strictByIp: createRateLimitMiddleware(strict, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byIp,
      keyPrefix: "auth-strict:",
    }),
    strictByUser: createRateLimitMiddleware(strict, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byUser,
      keyPrefix: "auth-strict:",
    }),
    otpByUser: createRateLimitMiddleware(otp, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byUser,
      keyPrefix: "auth-otp:",
      // A correct code gives its slot back: only wrong codes run the budget out.
      skipSuccessful: true,
      onRefundError: (error) => settings.onStoreError(error),
    }),
    normal: createRateLimitMiddleware(normal, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byUser,
      keyPrefix: "auth:",
    }),
    thumbnail: createRateLimitMiddleware(thumbnail, {
      remoteAddr: serveRemoteAddr,
      keyResolver: byUser,
      keyPrefix: "auth-thumbnail:",
    }),
    resetCode: async (c, email) => {
      const keys = await resetBudgetKeys(email, signUpClient(c))
      const own = await resetByClient.check(keys.client)
      if (!own.allowed) return own
      return await reset.check(keys.address)
    },
    resetByAddress: async (email) => await reset.check(`auth-reset:${await sha256Hex(email)}`),
    emailCodeByAddress: async (email) => await emailCode.check(await emailCodeBudgetKey(email)),
    signUpCode: async (c, email) => {
      const keys = await signUpCodeBudgetKeys(email, signUpClient(c))
      const own = await signUpByClient.check(keys.client)
      if (!own.allowed) return own
      return await signUpByAddress.check(keys.address)
    },
    signUpResend: async (c, email, requestId) => {
      const keys = await signUpCodeBudgetKeys(email, signUpClient(c))
      const own = await signUpByClient.check(keys.client)
      if (!own.allowed) return own
      const total = await signUpByAddress.check(keys.address)
      if (total.allowed) return total
      const reserve = await signUpReserve.check(await signUpResendReserveKey(requestId))
      return reserve.allowed || reserve.retryAfterMs < total.retryAfterMs ? reserve : total
    },
    signInCode: async (c, email) => {
      const keys = await signInCodeBudgetKeys(email, signUpClient(c))
      const own = await codeByClient.check(keys.client)
      if (!own.allowed) return own
      return await codeByAddress.check(keys.address)
    },
    deviceSignIn: async (loginKey) => await device.check(`auth-device:${loginKey}`),
    guestStart: async (c) => await guest.check(`auth-guest:${signUpClient(c)}`),
    guestSwitchTarget: async (targetUserId) =>
      await strict.check(`auth-guest-switch-target:${targetUserId}`),
    emailChangeByUser: async (userId) => await emailChange.check(`auth-email-change:${userId}`),
    emailChangeByAddress: async (email) =>
      await emailChangeAddress.check(`auth-email-change-address:${await sha256Hex(email)}`),
  }
}
