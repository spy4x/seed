import type { MiddlewareHandler } from "hono"
import type { APIContext } from "../_types.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
const allowed = () => Promise.resolve({ allowed: true, remaining: 1, retryAfterMs: 0 } as never)
/** Every limit of the auth routes, open: for a test that is about something else. */
export const openLimits: AuthRateLimits = {
  strictByIp: passThrough,
  strictByUser: passThrough,
  otpByUser: passThrough,
  guestStart: allowed,
  guestSwitchTarget: allowed,
  normal: passThrough,
  thumbnail: passThrough,
  resetCode: allowed,
  resetByAddress: allowed,
  emailCodeByAddress: allowed,
  signUpCode: allowed,
  signUpResend: allowed,
  signInCode: allowed,
  emailChangeByUser: allowed,
  emailChangeByAddress: allowed,
  deviceSignIn: allowed,
}

/** A lockout that never locks. */
export const openLockout = {
  begin: () => Promise.resolve(0),
  refund: () => Promise.resolve(),
  fail: () => Promise.resolve(),
}
