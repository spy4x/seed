import type { Hono } from "hono"
import { WEEKLY_DIGEST_TOKEN_MAX_LENGTH } from "@domain/notifications"
import { WEEKLY_DIGEST_UNSUBSCRIBE_PAGE } from "@server/notifications/weekly-digest.ts"
import { WeeklyDigestUpdatedEvent } from "../cqrs/events.ts"
import type { APIContext } from "../_types.ts"
import {
  createUnsubscribeRoute,
  UNSUBSCRIBE_LINK_NOT_RECOGNISED,
  type UnsubscribeRouteDependencies,
} from "./unsubscribe.ts"

export const WEEKLY_DIGEST_LINKS_OFF = `Weekly digest links are off`
export const WEEKLY_DIGEST_LINK_NOT_RECOGNISED = UNSUBSCRIBE_LINK_NOT_RECOGNISED

/** The unsubscribe route's dependencies; the digest fixes its page, cap and links-off message. */
export type WeeklyDigestRouteDependencies =
  & Omit<
    UnsubscribeRouteDependencies,
    `page` | `maxLength` | `linksOff`
  >
  & {
    /** Emitted after `turnOff` succeeds, so the person's open tabs read the setting again. */
    emit?: (event: WeeklyDigestUpdatedEvent) => void
  }

/**
 * The weekly digest's signed unsubscribe link, at `/api/weekly-digest`: {@link
 * createUnsubscribeRoute} with the app's page {@link WEEKLY_DIGEST_UNSUBSCRIBE_PAGE}.
 */
export function createWeeklyDigestRoute(deps: WeeklyDigestRouteDependencies): Hono<APIContext> {
  return createUnsubscribeRoute({
    ...deps,
    turnOff: async (userId) => {
      await deps.turnOff(userId)
      deps.emit?.(new WeeklyDigestUpdatedEvent({ userId }))
    },
    page: WEEKLY_DIGEST_UNSUBSCRIBE_PAGE,
    maxLength: WEEKLY_DIGEST_TOKEN_MAX_LENGTH,
    linksOff: WEEKLY_DIGEST_LINKS_OFF,
  })
}
