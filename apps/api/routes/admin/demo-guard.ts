import type { MiddlewareHandler } from "hono"
import { AuthAuditEventType } from "@domain/identity"
import type { APIContext } from "../../_types.ts"
import { ADMIN_API_PREFIX } from "../../middlewares/admin-host.ts"
import { errorResponse } from "../../services/error-response.ts"

/** The answer to an action the public demo's admin account may not take. */
export const DEMO_REFUSED = `Not available in the public demo`

/**
 * The operator area's actions that reach past the demo's own data, which the nightly reset puts
 * back (docs/demo.md), as paths under the area:
 *
 * - the blog (posts, channels and shares) and the contact links are the real website, kept by the
 *   wipe, and a share posts to a real social network;
 * - the catalog's published items, photos and tracking links show on the public website, and a
 *   tracking link redirects from it to any address;
 * - billing's refund, free time and cancel act through the provider, which on a production server
 *   is Stripe or off, never the fake one (`BILLING_PROVIDER=fake` stops a production API), and a
 *   gift of a plan, which calls no provider, is refused with the rest of the billing area;
 * - the newsletter's remove and resend drop or mail real subscribers;
 * - a job retried, run now or cancelled can send mail;
 * - a password or authenticator reset mails a real visitor, and a new operator makes the worker wipe
 *   the demo. A view would let a visitor read another person's account, and removing a profile
 *   picture answers 409 when there is none (which would reveal whether a visitor uploaded one);
 * - an operator token would let an agent into the operator area from anywhere;
 * - feedback marked done or new is every visitor's shared list: one visitor would empty it for the
 *   next. A reply mails the visitor's text to someone.
 *
 * Reading these stays allowed; {@link GROUP_FILES} and {@link USER_PICTURES} are refused for reads
 * too.
 */
const REFUSED_PATHS: readonly RegExp[] = [
  /^\/blog(\/|$)/,
  /^\/contact-links(\/|$)/,
  /^\/feedback(\/|$)/,
  /^\/catalog(\/|$)/,
  /^\/billing(\/|$)/,
  /^\/newsletter\/subscribers\/(remove|resend)$/,
  /^\/jobs(\/|$)/,
  /^\/users\/[^/]+\/(role|password-reset|totp\/reset|view-as|picture\/remove)$/,
  /^\/operator-tokens(\/|$)/,
]

/**
 * Every group's files, refused whatever the method: a visitor may have attached a real document,
 * and nothing tells a visitor's group from a sample one. Removing a file answers the names of the
 * group's other files.
 */
const GROUP_FILES = /^\/groups\/[^/]+\/files(\/|$)/

/**
 * Every person's profile picture, refused whatever the method: a visitor may have uploaded a photo
 * of themselves, and the sample data has none.
 */
const USER_PICTURES = /^\/users\/pictures(\/|$)/

/**
 * Whether the public demo's admin account is refused `method` on `path` (the full API path): any
 * method on {@link GROUP_FILES} or {@link USER_PICTURES}, and every method but GET and HEAD on
 * {@link REFUSED_PATHS}.
 */
export function isRefusedInDemo(method: string, path: string): boolean {
  if (!path.startsWith(`${ADMIN_API_PREFIX}/`)) return false
  // Compared as the router could read it: decoded, lower case, without repeated or trailing slashes.
  let inArea = path.slice(ADMIN_API_PREFIX.length)
  try {
    inArea = decodeURIComponent(inArea)
  } catch {
    // A malformed escape stays as written; the router finds no route for it either.
  }
  inArea = inArea.toLowerCase().replace(/\/{2,}/g, `/`).replace(/(.)\/$/, `$1`)
  if (GROUP_FILES.test(inArea) || USER_PICTURES.test(inArea)) return true
  return method !== `GET` && method !== `HEAD` &&
    REFUSED_PATHS.some((pattern) => pattern.test(inArea))
}

/** The audit events whose `identifier` names a newsletter subscriber: `news:j***@e***.com`. */
const SUBSCRIBER_EVENTS: ReadonlySet<number> = new Set([
  AuthAuditEventType.NEWSLETTER_SUBSCRIBER_REMOVED,
  AuthAuditEventType.NEWSLETTER_CONFIRMATION_RESENT,
])

/**
 * An audit row's `identifier` as the public demo's admin account may read it, in the audit log
 * and on a person's page: a subscriber's masked address becomes `***` after the list's name. Only
 * the private admin removes or resends ({@link REFUSED_PATHS}), so each such address is real.
 */
export function identifierForPublicDemo(
  eventType: number | null,
  identifier: string | null,
): string | null {
  return eventType !== null && SUBSCRIBER_EVENTS.has(eventType) && identifier
    ? identifier.replace(/:.*$/s, `:***`)
    : identifier
}

/**
 * Marks a request of the public demo's admin account (`publicDemoAdmin`), which the newsletter
 * reads to show only the fake subscribers, the audit log and a person's page to hide
 * subscribers' addresses ({@link identifierForPublicDemo}), and the people and group routes to hide
 * profile pictures, and refuses it every request {@link isRefusedInDemo} names with 403. Mount it
 * behind the area's role check, which sets `auth`.
 */
export function createDemoGuard(
  isPublicDemoAdmin: (userId: number) => Promise<boolean>,
): MiddlewareHandler<APIContext> {
  return async (c, next) => {
    if (!await isPublicDemoAdmin(c.get(`auth`)!.user.id)) return await next()
    if (isRefusedInDemo(c.req.method, c.req.path)) {
      return errorResponse(c, `forbidden`, { message: DEMO_REFUSED, reason: `DEMO_REFUSED` })
    }
    c.set(`publicDemoAdmin`, true)
    await next()
  }
}
