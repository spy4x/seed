import type { MiddlewareHandler } from "hono"
import { type GuestLimitedAction, guestRefusal } from "@domain/identity"
import type { APIContext } from "../_types.ts"
import { errorResponse } from "../services/error-response.ts"

/**
 * Refuses `action` to a guest with 403 and {@link guestRefusal}, for a route that does not go
 * through the command bus: there the guest gate (`cqrs/guest-gate.ts`) refuses instead. Anyone
 * else, and a request with no session, passes untouched; the route's own guard answers for those.
 * `onRefused` runs after the refusal is decided; its failure never changes the answer.
 */
export function refuseGuests(
  action: GuestLimitedAction,
  onRefused?: (userId: number) => Promise<void>,
): MiddlewareHandler<APIContext> {
  return async (c, next) => {
    const user = c.get("auth")?.user
    if (!user?.guestSince) return await next()
    await onRefused?.(user.id).catch(() => {})
    const { error } = guestRefusal(action)
    return errorResponse(c, error.code, error)
  }
}

/**
 * The paths of each limited action that no command reaches, as the API's app mounts them
 * (`index.ts`). Only `POST`: reading what exists stays open. Inviting, push, imports and checkout
 * are commands, refused by the command bus's guest gate (`cqrs/guest-gate.ts`). Checking an import
 * file is a query, which the bus never refuses, so it stays here.
 */
export const GUEST_LIMITED_PATHS = {
  "api-token": ["/tokens", "/app-credentials"],
  upload: ["/groups/import/check"],
  telegram: ["/telegram/code"],
  comment: ["/blog/posts/:slug/comments"],
} satisfies Partial<Record<GuestLimitedAction, readonly string[]>>
