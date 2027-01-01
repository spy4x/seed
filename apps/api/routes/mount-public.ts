import type { Hono } from "hono"
import type { FoundingPlaces } from "@domain/billing"
import type { Logger } from "@spy4x/platform/universal/logger"
import type { Sql } from "@spy4x/server/db"
import { createRedisRateLimitStore, type RedisKvStore } from "@spy4x/server/kv"
import type { CatalogSetup } from "@server/catalog/setup.ts"
import { createUmamiLinks, type TrackingSetup } from "@server/catalog/tracking.ts"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"
import { createWeeklyDigestTokens } from "@server/notifications/weekly-digest.ts"
import {
  createWelcomingSubscriberStore,
  enqueueSubscriberMail,
  rememberSubscriberLanguage,
  SUBSCRIBER_CONFIRM_MAIL_JOB,
} from "@server/jobs/subscriber-mail.ts"
import { createRecipientLimitKey, type SubscribersSetup } from "@server/subscribers/subscribers.ts"
import type { APIContext } from "../_types.ts"
import type { AppDbBase } from "../services/db-base.ts"
import type { MutationGuards } from "../middlewares/mutation-guards.ts"
import type { requestTrace } from "../services/request-trace.ts"
import type { SignIn } from "../services/sign-in.ts"
import { createPublicReadRateLimit } from "../middlewares/public-read-rate-limit.ts"
import { createBlogCommentRateLimit } from "../middlewares/blog-comment-rate-limit.ts"
import {
  createSubscriberRateLimits,
  type SubscriberRateLimitSettings,
} from "../middlewares/subscriber-rate-limits.ts"
import { createPublicBlogReads, createPublicBlogRoute } from "./blog.ts"
import { createBlogCommentsRoute } from "./blog-comments.ts"
import { createPublicContactLinksRead, createPublicContactLinksRoute } from "./contact-links.ts"
import { createPublicTestimonialsRoute } from "./testimonials.ts"
import { createPublicBillingOffersRead, createPublicBillingOffersRoute } from "./billing-offers.ts"
import { createPublicCatalogReads, mountPublicCatalogRoute } from "./catalog.ts"
import { createSubscribersRoute, type SubscribersRouteDependencies } from "./subscribers.ts"
import { createWeeklyDigestRoute, type WeeklyDigestRouteDependencies } from "./weekly-digest.ts"

/** What the public website, blog comment, subscriber and digest routes need from `index.ts`. */
export interface PublicRoutesMount {
  sql: Sql
  db: Pick<AppDbBase, "feedback" | "pictures" | "weeklyDigest">
  kv: RedisKvStore
  readFile: (key: string) => Promise<Uint8Array | null>
  founding: FoundingPlaces | null
  catalogSetup: Pick<CatalogSetup, "on" | "settings"> & { tracking: TrackingSetup | null }
  subscribersSetup: SubscribersSetup | null
  rateLimiter: Pick<SubscriberRateLimitSettings, "windowMs" | "strictLimit">
  webAppUrl: string
  auth: SignIn["auth"]
  mutationGuards: MutationGuards
  botCheck: SubscribersRouteDependencies["botCheck"]
  emit: WeeklyDigestRouteDependencies["emit"]
  getTrace: typeof requestTrace
  log: (message: string, detail?: unknown) => void
  logger: Logger
  consoleLog: SubscribersRouteDependencies["log"]
}

/**
 * Mounts public reads under a shared per-IP budget (`/blog`, `/contact-links`, `/testimonials`,
 * `/billing/offers`, `/catalog`), signed-in blog comments, newsletter subscriptions and weekly
 * digest unsubscribes. Keeps `/blog` before `/blog/posts/:slug/comments`.
 */
export async function mountPublicRoutes(
  app: Hono<APIContext>,
  options: PublicRoutesMount,
): Promise<void> {
  const { sql, db, kv, readFile, catalogSetup, subscribersSetup, log, logger } = options
  // Public reads share one budget per client IP.
  const publicReadLimit = createPublicReadRateLimit({
    store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
    onStoreError: (error) =>
      log("error: public read rate limit store failed and was let pass", error),
    onStoreRecovered: (outageMs, letThrough) =>
      log("public read rate limit store recovered", { outageMs, letThrough }),
  })
  // The public website reads the blog's live posts; drafts and scheduled posts are never answered.
  app.route(
    "/blog",
    createPublicBlogRoute(createPublicBlogReads(sql, readFile, logger), publicReadLimit),
  )
  // A signed-in person writes a comment; it waits for an operator before anyone reads it.
  app.route(
    "/blog/posts/:slug/comments",
    createBlogCommentsRoute({
      auth: options.auth,
      mutationGuards: options.mutationGuards,
      limit: createBlogCommentRateLimit({
        store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
      }),
      create: (slug, userId, body) => new PostgresBlogComments(sql).create(slug, userId, body),
    }),
  )
  // The public website names the contact links in its footer and its structured data.
  app.route(
    "/contact-links",
    createPublicContactLinksRoute(createPublicContactLinksRead(sql), publicReadLimit),
  )
  app.route(
    "/testimonials",
    createPublicTestimonialsRoute(() => db.feedback.publicTestimonials(), publicReadLimit, {
      picture: (pictureId) => db.pictures.any(pictureId),
      readFile,
    }),
  )
  // The public website shows how many places each founding rate has left.
  app.route(
    "/billing/offers",
    createPublicBillingOffersRoute(
      createPublicBillingOffersRead(options.founding),
      publicReadLimit,
    ),
  )
  // The public website shows the catalog's published items, while the catalog is on.
  mountPublicCatalogRoute(
    app,
    catalogSetup,
    () =>
      createPublicCatalogReads(
        sql,
        catalogSetup.settings,
        readFile,
        catalogSetup.tracking && {
          setup: catalogSetup.tracking,
          umami: catalogSetup.tracking.umami &&
            createUmamiLinks(catalogSetup.tracking.umami, { log: logger }),
        },
      ),
    publicReadLimit,
  )
  const subscriberRateLimits = createSubscriberRateLimits({
    ...options.rateLimiter,
    store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
    // Without a setup every subscriber route answers 503 before it spends a budget.
    recipientKey: subscribersSetup
      ? await createRecipientLimitKey(subscribersSetup)
      : () => Promise.reject(new Error("subscriptions are off")),
  })
  // Visitors subscribe to mail. The worker signs and sends every mail; this checks the links.
  app.route(
    "/subscribers",
    createSubscribersRoute({
      setup: subscribersSetup,
      store: (list, language) =>
        createWelcomingSubscriberStore(sql, list, language, options.getTrace()),
      webAppUrl: options.webAppUrl,
      rateLimits: subscriberRateLimits,
      requestConfirmMail: (list, email, language) =>
        enqueueSubscriberMail(
          sql,
          SUBSCRIBER_CONFIRM_MAIL_JOB,
          list,
          email,
          language,
          options.getTrace(),
        ),
      rememberLanguage: (list, email, language) =>
        rememberSubscriberLanguage(sql, list, email, language),
      log: options.consoleLog,
      botCheck: options.botCheck,
    }),
  )
  // The weekly digest's one-click unsubscribe: the worker signs the link, this checks it.
  app.route(
    "/weekly-digest",
    createWeeklyDigestRoute({
      tokens: subscribersSetup ? createWeeklyDigestTokens(subscribersSetup) : null,
      webAppUrl: options.webAppUrl,
      tokenByIp: subscriberRateLimits.tokenByIp,
      turnOff: async (userId) => void await db.weeklyDigest.save(userId, { on: false }),
      emit: options.emit,
    }),
  )
}
