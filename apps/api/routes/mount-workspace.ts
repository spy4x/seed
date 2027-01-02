import type { Hono } from "hono"
import type { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import type { Sql } from "@spy4x/server/db"
import { createRedisRateLimitStore, type RedisKvStore } from "@spy4x/server/kv"
import { recordSearch } from "@server/search-insights/search-counts.ts"
import type { APIContext } from "../_types.ts"
import type { AppDbBase } from "@server/db/db-base.ts"
import type { OpenUploads } from "../middlewares/open-uploads.ts"
import { createSearchEventLimit } from "../features/search-insights/rate-limit.ts"
import { activityCursor, invitationCursor, notificationCursor } from "../services/list-cursors.ts"
import { invitationRateLimits } from "../cqrs/invitation-dependencies.ts"
import { createImportsRoute } from "./imports.ts"
import { createGroupActivityRoute } from "./group-activity.ts"
import { createNotificationsRoute } from "./notifications.ts"
import { createSearchEventsRoute } from "./search-events.ts"
import {
  createGroupInvitationsRoute,
  createInvitationsRoute,
  type InvitationsRouteDependencies,
} from "./invitations.ts"
import {
  createBillingRoute,
  createBillingTrialRoute,
  createPersonalBillingRoute,
} from "./billing.ts"
import { type BillingWebhookDependencies, createBillingWebhookRoute } from "./billing-webhook.ts"

/** What the workspace, invitation and billing routes need from `index.ts`. */
export interface WorkspaceRoutesMount {
  commandBus: CommandBus
  queryBus: QueryBus
  sql: Sql
  db: Pick<AppDbBase, "billing">
  kv: RedisKvStore
  uploads: OpenUploads
  isGuest: (userId: number) => Promise<boolean>
  billingProvider: BillingWebhookDependencies["provider"]
  searchInsights: boolean
  expectedOrigin: string
  log: BillingWebhookDependencies["log"]
}

/**
 * Mounts group imports, activity, notifications, search events, invitations and billing routes.
 * Call before `/groups`, whose authentication middleware would otherwise answer for the
 * `/groups/:groupId/*` paths mounted here.
 */
export function mountWorkspaceRoutes(app: Hono<APIContext>, options: WorkspaceRoutesMount): void {
  const { commandBus, queryBus, sql, db, kv, uploads, isGuest, expectedOrigin, log } = options
  app.route(
    "/groups/:groupId/imports",
    createImportsRoute({
      uploads,
      isGuest,
      mayCreate: (query) => queryBus.execute(query),
      create: (command) => commandBus.execute(command),
      startUpload: (command) => commandBus.execute(command),
      putPart: (command) => commandBus.execute(command),
      completeUpload: (command) => commandBus.execute(command),
      deleteUpload: (command) => commandBus.execute(command),
      list: (query) => queryBus.execute(query),
      get: (query) => queryBus.execute(query),
      check: (query) => queryBus.execute(query),
      commit: (command) => commandBus.execute(command),
      options: (command) => commandBus.execute(command),
      undo: (command) => commandBus.execute(command),
      cancel: (command) => commandBus.execute(command),
      expectedOrigin,
    }),
  )
  // Before "/groups" too, for the same reason.
  app.route(
    "/groups/:groupId/activity",
    createGroupActivityRoute({
      list: (query) => queryBus.execute(query),
      cursor: activityCursor,
    }),
  )
  app.route(
    "/notifications",
    createNotificationsRoute({
      list: (query) => queryBus.execute(query),
      unreadCount: (query) => queryBus.execute(query),
      markRead: (command) => commandBus.execute(command),
      markAllRead: (command) => commandBus.execute(command),
      cursor: notificationCursor,
      expectedOrigin,
    }),
  )
  app.route(
    "/search-events",
    createSearchEventsRoute({
      on: options.searchInsights,
      record: (query, event) => recordSearch(sql, query, event),
      allow: createSearchEventLimit({
        store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
      }),
      expectedOrigin,
    }),
  )
  const invitationRoutes: InvitationsRouteDependencies = {
    create: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    cursor: invitationCursor,
    revoke: (command) => commandBus.execute(command),
    preview: (query) => queryBus.execute(query),
    mine: (query) => queryBus.execute(query),
    accept: (command) => commandBus.execute(command),
    decline: (command) => commandBus.execute(command),
    rateLimits: invitationRateLimits,
    expectedOrigin,
  }
  app.route("/groups/:groupId/invitations", createGroupInvitationsRoute(invitationRoutes))
  app.route("/invitations", createInvitationsRoute(invitationRoutes))
  app.route(
    "/groups/:groupId/billing",
    createBillingRoute({
      get: (query) => queryBus.execute(query),
      checkout: (command) => commandBus.execute(command),
      portal: (command) => commandBus.execute(command),
      purchase: (command) => commandBus.execute(command),
      withdraw: (command) => commandBus.execute(command),
      expectedOrigin,
    }),
  )
  app.route(
    "/billing/trial",
    createBillingTrialRoute({ trial: (query) => queryBus.execute(query) }),
  )
  app.route(
    "/billing/personal",
    createPersonalBillingRoute({
      checkout: (command) => commandBus.execute(command),
      portal: (command) => commandBus.execute(command),
      expectedOrigin,
    }),
  )
  // No session and no origin check: the provider calls it, and its signature is the only proof.
  app.route(
    "/webhooks/billing",
    createBillingWebhookRoute({
      provider: options.billingProvider,
      applyEvent: (event) => db.billing.applyEvent(event),
      applyDispute: (event) => db.billing.applyDispute(event),
      applyDisputeCharge: (disputeId, charge) => db.billing.applyDisputeCharge(disputeId, charge),
      log,
    }),
  )
}
