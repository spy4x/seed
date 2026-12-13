import type { Hono } from "hono"
import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { GuestReminderKind } from "@domain/identity"
import type { NotesSetup } from "@server/notes/setup.ts"
import type { APIContext } from "../_types.ts"
import { notesFeatureRoute } from "./notes/routes.ts"
import { tagsFeatureRoute } from "./tags/routes.ts"

/**
 * What every aggregate's REST routes may build from. `apps/api/index.ts` passes the singletons
 * once, so adding a new aggregate adds no wiring there.
 */
export interface FeatureRouteContext {
  commandBus: Pick<CommandBus, `execute`>
  queryBus: Pick<QueryBus, `execute`>
  /** The secret that signs list cursors (`config.authCookieSecret`). */
  cursorSecret: string
  /** The origin the browser sends; routes with writes check it when set. */
  expectedOrigin?: string
  /** Whether the notes example is on (`NOTES`, `readNotesSetup`). */
  notes: NotesSetup
  /** Records a one-time guest reminder, such as after a guest's first note. */
  remindGuest(userId: number, kind: GuestReminderKind): Promise<void>
}

/**
 * One aggregate's REST routes (`docs/aggregates.md`, step 5). Each aggregate defines this in its
 * own folder (`apps/api/features/<name>/routes.ts`) and lists it in {@link FEATURE_ROUTES}.
 * Mounted under `/api` before `/groups`, so `/groups`'s authentication middleware does not
 * intercept `/groups/:groupId/<aggregate>`.
 */
export interface FeatureRoute {
  /** Mount path under `/api`, before `/groups` (e.g. `/groups/:groupId/notes`). */
  path: string
  /**
   * Whether the routes are on. Off, nothing is mounted and every path answers 404. Omitted: on.
   */
  enabled?(context: FeatureRouteContext): boolean
  /** Builds the Hono router mounted at {@link path}. */
  routes(context: FeatureRouteContext): Hono<APIContext>
}

/**
 * Every aggregate's REST routes, mounted before `/groups` in `apps/api/index.ts`. A new aggregate
 * defines its {@link FeatureRoute} in `apps/api/features/<name>/routes.ts` and adds one line here
 * (`docs/aggregates.md`).
 */
export const FEATURE_ROUTES: readonly FeatureRoute[] = [
  tagsFeatureRoute,
  notesFeatureRoute,
]

/**
 * Mounts every enabled feature route on `app` at its declared `path`. Call it before `/groups` so
 * `/groups`'s authentication middleware does not intercept `/groups/:groupId/<aggregate>`.
 */
export function mountFeatureRoutes(
  app: Hono<APIContext>,
  context: FeatureRouteContext,
  features: readonly FeatureRoute[] = FEATURE_ROUTES,
): void {
  const seen = new Set<string>()
  for (const feature of features) {
    if (!feature.path.startsWith(`/`)) {
      throw new Error(`Feature route path must start with "/": ${feature.path}`)
    }
    if (seen.has(feature.path)) {
      throw new Error(`Feature route path is registered twice: ${feature.path}`)
    }
    seen.add(feature.path)
    if (!(feature.enabled?.(context) ?? true)) continue
    app.route(feature.path, feature.routes(context))
  }
}
