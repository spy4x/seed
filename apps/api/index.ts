import { createApiApp } from "./app.ts"
import { db, listenSql, sql } from "@api/services/db.ts"
import { config } from "@api/services/config.ts"
import { consoleLog, log, logger } from "@api/services/log.ts"
import { parseAuth, signIn } from "@api/services/auth.ts"
import { eventBus } from "@api/services/eventBus.ts"
import { requestTrace } from "@api/services/request-trace.ts"
import { getWebPush } from "@api/services/webPush.ts"
import { ONE_HOUR_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import { startIntervalRunner } from "@spy4x/platform/server/interval-runner"
import { createAuthRoute } from "./routes/auth.ts"
import { createOAuthRoute } from "./routes/auth-oauth.ts"
import { createAssetLinksRoute } from "./routes/assetlinks.ts"
import { createGuestRoute } from "./routes/auth-guest.ts"
import { GUEST_LIMITED_PATHS, refuseGuests } from "./middlewares/guest-limits.ts"
import { refuseViewWrites } from "./middlewares/view-only.ts"
import { type GuestLimitedAction, GuestReminderKind } from "@domain/identity"
import { createPasskeyRoute } from "./routes/auth-passkeys.ts"
import { createPushNotificationRoute } from "./routes/pushNotification.ts"
import { createUsersRoute } from "./routes/users.ts"
import { wsRoute } from "./routes/ws.ts"
import { createNotificationsRoute } from "./routes/notifications.ts"
import { notificationCursor } from "./services/notification-cursor.ts"
import { createSearchEventsRoute } from "./routes/search-events.ts"
import { createSearchEventLimit } from "./features/search-insights/rate-limit.ts"
import { recordSearch } from "@server/search-insights/search-counts.ts"
import { createGroupActivityRoute } from "./routes/group-activity.ts"
import { createGroupsRoute } from "./routes/groups.ts"
import { createGroupFilesRoute } from "./routes/group-files.ts"
import { groupFileRateLimits } from "./services/group-file-rate-limits.ts"
import { createImportsRoute } from "./routes/imports.ts"
import { createApiTokensRoute } from "./routes/api-tokens.ts"
import { mountFeatureRoutes } from "./features/feature-routes.ts"
import { createTokenApiRoute } from "./routes/token-api.ts"
import { createMcpOptions, tokenApiResources } from "./services/token-api.ts"
import { createDataExportRoute } from "./routes/data-export.ts"
import { createPictureRoute } from "./routes/pictures.ts"
import {
  latestDataExport,
  readyDataExportFile,
  requestDataExport,
} from "@server/auth/data-export.ts"
import { createAdminRoute } from "./routes/admin/+routes.ts"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import { adminModuleRoutes } from "./routes/admin/registry.ts"
import { createAdminOwnPreferencesRoute } from "./routes/admin/own-preferences.ts"
import {
  createAdminBlogComments,
  createAdminBlogCommentsRoutes,
} from "./routes/admin/blog-comments.ts"
import { createAdminBlogUploadTokensRoute } from "./routes/admin/blog-upload-tokens.ts"
import { createBlogVideosRoute } from "./routes/admin/blog-videos.ts"
import { createOperatorMcpRoute } from "./routes/admin/operator-mcp.ts"
import { readSystemSnapshot } from "./routes/admin/system.ts"
import { createAdmin } from "./services/admin.ts"
import {
  type BlogUploadTokensOptions,
  createBlogUploadTokens,
} from "./services/blog-upload-tokens.ts"
import { createOperatorTokens } from "./services/operator-tokens.ts"
import { createAdminOperatorTokensRoute } from "./routes/admin/operator-tokens.ts"
import { createBlogVideos } from "./services/blog-videos.ts"
import { ADMIN_USERS_PAGE_SIZE, preferencesDefinition } from "@domain/identity"
import { createApiTokens } from "./services/api-tokens.ts"
import { createTokenRateLimits } from "./middlewares/token-rate-limits.ts"
import { deriveSecret } from "@spy4x/platform/tokens"
import {
  createGroupInvitationsRoute,
  createInvitationsRoute,
  type InvitationsRouteDependencies,
} from "./routes/invitations.ts"
import { invitationRateLimits } from "./cqrs/invitation-dependencies.ts"
import { createBillingRoute, createBillingTrialRoute } from "./routes/billing.ts"
import { createBillingWebhookRoute } from "./routes/billing-webhook.ts"
import { billingSetup } from "./services/billing.ts"
import { freePlanAllowsNothing } from "@domain/billing"
import { createMutationGuards } from "./middlewares/mutation-guards.ts"
import { createTotpFailures } from "./services/totp-failures.ts"
import { createEmailCodeFailures } from "./services/email-code-failures.ts"
import { createPasswordFailures, prunePasswordFailures } from "./services/password-failures.ts"
import { createPasswordFingerprint, createSignInDevice } from "./services/sign-in-device.ts"
import {
  createAuthRateLimits,
  EMAIL_CODE_STORE,
  emailCodeBudgetKey,
  SIGN_IN_CODE_STORE,
  SIGN_UP_CODE_STORE,
  signInCodeBudgetKeys,
  signUpCodeBudgetKeys,
} from "./middlewares/auth-rate-limits.ts"
import { commandBus } from "./services/commandBus.ts"
import { queryBus } from "./services/queryBus.ts"
import { listenForInboxNews } from "./services/inbox-news.ts"
import { listenForPictureStates } from "@server/auth/picture-state.ts"
import { listenForGroupNews } from "./services/group-news.ts"
import { groupListCursor } from "./services/group-list-cursor.ts"
import { activityCursor } from "./services/activity-cursor.ts"
import { operationRateLimits, operations, realtime } from "./services/realtimeHub.ts"
import { toRequestError } from "./services/realtime.ts"
import { createCallRoute } from "./routes/call.ts"
import { createHealthRoute } from "./routes/health.ts"
import { isCacheConnected, kv } from "./services/cache.ts"
import { createAppHandOffStore } from "./services/oauth-app-hand-off.ts"
import { createViewAsRoutes } from "./routes/view-as.ts"
import { files } from "./services/files.ts"
import { FILES_OFF_STORE, s3ServerFiles } from "@server/files/files.ts"
import { readLinkedinExpiry } from "@server/blog/blog-post-linkedin-job.ts"
import { missingAutoPostKeys } from "@domain/blog"
import { readCatalogAiSetup, readCatalogSetup } from "@server/catalog/setup.ts"
import { createUmamiLinks, DEFAULT_ITEM_PATH, readTrackingSetup } from "@server/catalog/tracking.ts"
import { readWebsiteStatsSetup } from "./services/website-stats.ts"
import { createPublicCatalogReads, mountPublicCatalogRoute } from "./routes/catalog.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import { enqueueEmailCodeMail } from "@server/jobs/email-code-mail.ts"
import { traceJobsFrom } from "@server/jobs/jobs.ts"
import { mailOffWarning, readMailSetup } from "@server/mail/mail.ts"
import { createSubscribersRoute } from "./routes/subscribers.ts"
import { createWeeklyDigestRoute } from "./routes/weekly-digest.ts"
import { createWeeklyDigestTokens } from "@server/notifications/weekly-digest.ts"
import { createPublicBlogReads, createPublicBlogRoute } from "./routes/blog.ts"
import { createBlogCommentsRoute } from "./routes/blog-comments.ts"
import { createBlogCommentRateLimit } from "./middlewares/blog-comment-rate-limit.ts"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"
import {
  createPublicContactLinksRead,
  createPublicContactLinksRoute,
} from "./routes/contact-links.ts"
import { createSubscriberRateLimits } from "./middlewares/subscriber-rate-limits.ts"
import { createPublicReadRateLimit } from "./middlewares/public-read-rate-limit.ts"
import { DEFAULT_PROXY_HOSTS } from "./middlewares/proxy-peer.ts"
import { createProxyPeers } from "@spy4x/server/http/trusted-proxy"
import {
  enqueueSubscriberMail,
  rememberSubscriberLanguage,
  SUBSCRIBER_CONFIRM_MAIL_JOB,
  SUBSCRIBER_WELCOME_MAIL_JOB,
} from "@server/jobs/subscriber-mail.ts"
import {
  createRecipientLimitKey,
  readSiteUrl,
  readSubscribersSetup,
  subscribersOffWarning,
} from "@server/subscribers/subscribers.ts"
import { createPostgresSubscriberStore } from "@spy4x/server/subscribers/postgres"
import { createTurnstileCheck, readTurnstileSetup } from "@spy4x/server/http/turnstile"
import { createErrorReporter } from "@spy4x/platform"
import { processEnv } from "@spy4x/platform/server/process"
import { readTelegramSetup, telegramOffNote } from "@server/telegram/setup.ts"
import { createTelegramRoute, createTelegramWebhookRoute } from "./routes/telegram.ts"
import { createTelegramAccounts, createTelegramRuntime } from "./services/telegram.ts"
import { createTelegramProduct } from "./telegram/commands.ts"
import "./cqrs/+init.ts"

const REALTIME_REVALIDATE_INTERVAL_MS = 15_000

// The worker sends the mail; the API only says once, at start-up, when production has no SMTP.
const mailWarning = mailOffWarning(readMailSetup(processEnv))
if (mailWarning) log(mailWarning)

// Every job a request queues records that request's id, so the worker's lines for it lead back.
traceJobsFrom(() => requestTrace()?.requestId)

// Without ERROR_REPORT_DSN the reporter is off and sends nothing.
const errorReporter = createErrorReporter({
  dsn: config.errorReportDsn,
  environment: config.env,
  // 100 an hour, not 100 for the life of the process, so a flood is capped and a later error still shows.
  maxPerSession: 100,
  windowMs: 60 * 60 * 1000,
})
// The public demo's admin account (docs/demo.md) is found by its address on each request: the
// nightly reset gives it a new id. Off the demo nothing is looked up.
const isPublicDemoAdmin = config.demo
  ? async (userId: number) =>
    (await db.authStore.findKey(PASSWORD_METHOD, PUBLIC_DEMO_ADMIN.email))?.userId === userId
  : undefined
// Every route stands behind the security headers, the base middleware and the page-user check
// (`./app.ts`).
const app = await createApiApp({
  write: log,
  skipLogPaths: ["/api/health"],
  parseAuth,
  reportError: (error, context) => void errorReporter.report(error, context),
  adminHost: config.adminDomain,
  spa: config.spa,
  isPublicDemoAdmin,
  isProxyPeer: createProxyPeers({
    hosts: config.proxyHosts.length > 0 ? config.proxyHosts : DEFAULT_PROXY_HOSTS,
    onError: (host, error) => log(`error: could not look up the proxy ${host}`, error),
  }),
})

// Before every route: a "view as" session reads and never writes.
app.use("*", refuseViewWrites)
// Before every route: a guest needs a sign-in method before inviting, push, API tokens,
// uploads or checkout. The socket's `push.register` checks the same in `realtimeHub.ts`.
for (const [action, paths] of Object.entries(GUEST_LIMITED_PATHS)) {
  const remind = action === "invite"
    ? (userId: number) => signIn.guests.remind(userId, GuestReminderKind.Invite)
    : undefined
  app.on("POST", [...paths], refuseGuests(action as GuestLimitedAction, remind))
}
// Before every route too: a REST write spends the same budget as an operation.
app.use("*", operationRateLimits.restWrites)

app.route(
  "/health",
  createHealthRoute({
    isDbConnected: () => db.isConnected(),
    isCacheConnected,
    isFileStoreReachable: config.files ? files.isReachable : null,
  }),
)
// Public, before any route with a session gate: phones fetch it to let the Android app use passkeys.
app.route("/.well-known", createAssetLinksRoute(config.androidApp))
// The browser sends the web app's origin; behind the TLS-terminating proxy the API sees `http://`.
const expectedOrigin = new URL(config.webAppUrl).origin
const mutationGuards = createMutationGuards(config.webAppUrl, config.adminAppUrl)
const emit = (event: Parameters<typeof eventBus.emit>[0]) => eventBus.emit(event)
// has some public routes and some more protected
const rateLimits = createAuthRateLimits({
  ...config.rateLimiter,
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
  onStoreError: (error) => log("error: auth rate limit store failed and was let pass", error),
})
// Before the auth routes: their session middleware would answer for the public paths here too.
const viewAs = createViewAsRoutes({
  signIn,
  kv,
  limit: rateLimits.normal,
  webAppUrl: config.webAppUrl,
  adminAppUrl: config.adminAppUrl,
  spa: config.spa,
})
app.route("/auth", viewAs.auth)
app.route(
  "/auth",
  createOAuthRoute({
    signIn,
    emit,
    mutationGuards,
    rateLimits,
    origin: config.webAppUrl,
    logError: (message, error) => log(message, error),
    appHandOff: createAppHandOffStore(kv),
  }),
)
app.route("/auth", createPasskeyRoute({ signIn, mutationGuards, rateLimits }))
app.route("/auth", createGuestRoute({ signIn, mutationGuards, rateLimits }))
// The website's address: its forms carry the bot check, and the catalog's links point at it.
const siteUrl = readSiteUrl(processEnv, config.isDev ? "dev" : "prod")
// The bot check on the forms that mail an address (docs/bot-check.md): off until both Turnstile
// keys are set. A token counts only when solved on the web app or the website.
const botCheck = createTurnstileCheck({
  setup: readTurnstileSetup(processEnv),
  hostnames: [config.webAppUrl, siteUrl].flatMap((url) => url ? [new URL(url).hostname] : []),
})
app.route(
  "/auth",
  createAuthRoute({
    signIn,
    emit,
    mutationGuards,
    rateLimits,
    totpFailures: createTotpFailures({ sql }),
    passwordFailures: createPasswordFailures({ sql }),
    // The same secret and `Secure` rule as the session cookie (`services/auth.ts`).
    signInDevice: createSignInDevice({
      cookieSecret: config.authCookieSecret,
      secureCookie: !config.isDev,
      passwordFingerprint: createPasswordFingerprint(sql),
    }),
    emailCodeFailures: createEmailCodeFailures({ sql }),
    requestEmailCode: (userId, email) => enqueueEmailCodeMail(sql, userId, email, requestTrace()),
    demo: config.demo ? { adminHost: config.adminDomain } : null,
    botCheck,
  }),
)
app.route(
  "/users",
  createUsersRoute({
    auth: signIn.auth,
    mutationGuards,
    getProfile: (query) => queryBus.execute(query),
    updateProfile: (command) => commandBus.execute(command),
  }),
)
const tokenRateLimits = createTokenRateLimits({
  ...config.rateLimiter,
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
  onStoreError: (error) => log("error: API token rate limit store failed and was let pass", error),
})
// Personal API tokens. The hash key comes from the pepper, so it needs no secret of its own;
// changing the pepper makes every token stop working, as it ends every password.
const apiTokens = createApiTokens({
  db,
  key: await deriveSecret(config.authPepper, "api-tokens"),
  checkPassword: async (tx, userId, password) =>
    (await signIn.hasPassword(userId, tx))
      ? await signIn.verifyPassword(userId, password, tx)
      : null,
  countPasswordCheck: signIn.countPasswordCheck,
  mayAuditRefusal: tokenRateLimits.refusalAudit,
  logError: (message, error) => log(message, error),
})
app.route(
  "/tokens",
  createApiTokensRoute({
    auth: signIn.auth,
    mutationGuards,
    limit: rateLimits.normal,
    passwordLimit: rateLimits.strictByUser,
    tokens: apiTokens,
  }),
)
// A person's copy of their data: asked for here, built by the worker, kept in the file store.
app.route(
  "/account/data-export",
  createDataExportRoute({
    auth: signIn.auth,
    mutationGuards,
    limit: rateLimits.normal,
    latest: (userId) => latestDataExport(sql, userId),
    request: (userId) => requestDataExport(sql, userId),
    readyFile: (userId) => readyDataExportFile(sql, userId),
    signDownload: files.signDownload,
    filesOn: config.files !== null,
  }),
)
app.route(
  "/pictures",
  createPictureRoute({
    auth: signIn.auth,
    limit: rateLimits.normal,
    readable: (pictureId, viewerId) => db.pictures.readable(pictureId, viewerId),
    signDownload: files.signDownload,
  }),
)
// The mail subscriptions' keys, read once for the public routes and the operator area.
const subscribersSetup = readSubscribersSetup(processEnv, config.isDev ? "dev" : "prod")
const subscribersWarning = subscribersOffWarning(subscribersSetup)
if (subscribersWarning) log(subscribersWarning)
// The catalog: off unless CATALOG=true. Its photos pass through the API to the file store.
// Its tracking links need the website's address, and count visits in Umami when it is set.
const catalogSwitch = readCatalogSetup(processEnv)
const trackingSetup = catalogSwitch.on ? readTrackingSetup(processEnv, siteUrl) : null
// Its post texts need a language model's key; off without one.
const catalogSetup = {
  ...catalogSwitch,
  tracking: trackingSetup,
  ai: catalogSwitch.on ? readCatalogAiSetup(processEnv) : null,
}
// Stats: the website's numbers from Umami, off until its three settings are set.
const websiteStats = {
  ...readWebsiteStatsSetup(processEnv),
  itemPath: trackingSetup?.itemPath ??
    (processEnv.get("CATALOG_ITEM_PATH")?.trim() || DEFAULT_ITEM_PATH),
}
const serverFiles = config.files ? s3ServerFiles(config.files) : FILES_OFF_STORE
// Blog upload tokens let a script upload a post's video and Short, and nothing else. Their own
// prefix and table; the hash key is the personal tokens' own. Operator tokens
// (docs/operator-access.md) take the same options.
const scopedTokenOptions = {
  db,
  key: await deriveSecret(config.authPepper, "api-tokens"),
  checkPassword: async (tx, userId, password) =>
    (await signIn.hasPassword(userId, tx))
      ? await signIn.verifyPassword(userId, password, tx)
      : null,
  countPasswordCheck: signIn.countPasswordCheck,
  mayAuditRefusal: tokenRateLimits.refusalAudit,
  logError: (message: string, error: unknown) => log(message, error),
} satisfies BlogUploadTokensOptions
const mcpOptions = createMcpOptions(tokenRateLimits, errorReporter)
const blogUploadTokens = createBlogUploadTokens(scopedTokenOptions)
const operatorTokens = createOperatorTokens(scopedTokenOptions)
// Mounted before the operator area, so these routes answer first and its session gate never runs
// for them: they take an upload token only. Every other `/admin/blog` path falls through to it.
app.route(
  "/admin/blog",
  createBlogVideosRoute({
    authenticate: (c, presented) => blogUploadTokens.authenticate(c, presented),
    videos: createBlogVideos({
      db,
      files,
      assets: serverFiles,
      sql,
      logError: (message, error) => log(message, error),
    }),
    limitByIp: tokenRateLimits.failuresByIp,
    limitByToken: tokenRateLimits.byToken,
  }),
)
const systemOptions = {
  limit: rateLimits.normal,
  now: () => new Date(),
  cacheConnected: isCacheConnected,
  fileStoreReachable: config.files ? files.isReachable : null,
  build: config.build,
  signUp: config.signUp,
  botCheck: botCheck.enabled,
}
// The operator MCP server, also before the operator area: it takes an operator token only.
app.route(
  "/admin/mcp",
  createOperatorMcpRoute({
    lookup: (c, presented) => operatorTokens.lookup(c, presented),
    audit: (...row) => db.operatorTokens.audit(...row),
    jobs: { list: (filter, match) => db.adminJobs.list(filter, match) },
    system: () =>
      readSystemSnapshot({
        ...systemOptions,
        system: { ...db.adminSystem, databaseConnected: () => db.isConnected() },
      }),
    groups: (filter, size) => db.adminGroups.list(filter, size, billingSetup.graceDays),
    recentAudit: (filter, size) => db.adminAudit.list(filter, size, null),
    stats: () => db.admin.stats(systemOptions.now()),
    users: createAdmin({
      db,
      pageSize: ADMIN_USERS_PAGE_SIZE,
      resetByAddress: rateLimits.resetByAddress,
    }),
    ...mcpOptions,
  }),
)
// The operator area and its modules. The gate answers 404 to anyone below operator.
app.route(
  "/admin",
  createAdminRoute({
    auth: signIn.auth,
    mutationGuards,
    modules: adminModuleRoutes({
      db,
      sql,
      subscribers: subscribersSetup,
      siteUrl,
      linkedinExpiresAt: readLinkedinExpiry(processEnv),
      autoPostMissingKeys: missingAutoPostKeys(processEnv),
      ...systemOptions,
      thumbnailLimit: rateLimits.thumbnail,
      resetByAddress: rateLimits.resetByAddress,
      emit,
      cursorSecret: config.authCookieSecret,
      readFile: files.read,
      billing: billingSetup,
      catalog: catalogSetup,
      notes: config.notes,
      files: serverFiles,
      websiteStats,
    }).concat(
      viewAs.admin,
      createAdminBlogCommentsRoutes({
        limit: rateLimits.normal,
        comments: createAdminBlogComments(sql),
      }),
      createAdminBlogUploadTokensRoute({
        limit: rateLimits.normal,
        passwordLimit: rateLimits.strictByUser,
        tokens: blogUploadTokens,
      }),
      createAdminOperatorTokensRoute({
        limit: rateLimits.normal,
        passwordLimit: rateLimits.strictByUser,
        tokens: operatorTokens,
      }),
      createAdminOwnPreferencesRoute({
        limit: rateLimits.normal,
        read: async (userId) =>
          preferencesDefinition.resolve(await db.preferences.store.read(String(userId))),
      }),
    ),
    isPublicDemoAdmin,
  }),
)
// Awaited here so a missing VAPID keys file stops the API at start-up, not at the first push call.
const webPush = await getWebPush()
app.route(
  "/push",
  createPushNotificationRoute({
    auth: signIn.auth,
    mutationGuards,
    getPublicKey: () => webPush.getPublicKey(),
    register: (command) => commandBus.execute(command),
    remove: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
  }),
)
app.route("/ws", wsRoute)
// The operations the socket serves, over plain HTTP: a page with no socket does the same work.
app.route(
  "/call",
  createCallRoute({
    operations,
    identify: operationRateLimits.identify,
    mapError: toRequestError,
    log,
    expectedOrigin,
  }),
)
// Before "/groups": its authentication middleware would otherwise answer for these paths too.
// Every aggregate registers its routes from its own folder (`features/feature-routes.ts`), so
// adding a new aggregate edits nothing here (`docs/aggregates.md`).
mountFeatureRoutes(app, {
  commandBus,
  queryBus,
  cursorSecret: config.authCookieSecret,
  expectedOrigin,
  notes: config.notes,
  remindGuest: (userId, kind) => signIn.guests.remind(userId, kind),
})
// The only routes that accept a token, and they accept nothing else. On whatever NOTES says: the
// resource list (`features/token-api-resources.ts`) leaves the notes' routes out while they are off.
app.route(
  "/v1",
  createTokenApiRoute({
    commandBus,
    queryBus,
    authenticate: (c, presented) => apiTokens.authenticate(c, presented),
    auditRefusal: (c, tokenId, reason) => apiTokens.auditRefusal(c, tokenId, reason),
    ...mcpOptions,
  }, tokenApiResources),
)
app.route(
  "/groups/:groupId/imports",
  createImportsRoute({
    create: (command) => commandBus.execute(command),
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
    on: config.searchInsights,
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
    expectedOrigin,
  }),
)
app.route("/billing/trial", createBillingTrialRoute({ trial: (query) => queryBus.execute(query) }))
// No session and no origin check: the provider calls it, and its signature is the only proof.
app.route(
  "/webhooks/billing",
  createBillingWebhookRoute({
    provider: billingSetup.provider,
    applyEvent: (event) => db.billing.applyEvent(event),
    log,
  }),
)
// The Telegram bot (docs/telegram.md): off without TELEGRAM_BOT_TOKEN, and then nothing here
// calls Telegram. A setting that cannot work stops the API now, not at the first message.
const telegramSetup = readTelegramSetup(processEnv, config.isDev ? "dev" : "prod")
const telegramNote = telegramOffNote(telegramSetup)
if (telegramNote) log(telegramNote)
const telegram = telegramSetup
  ? createTelegramRuntime({
    setup: telegramSetup,
    db,
    store: kv,
    webAppUrl: config.webAppUrl,
    product: createTelegramProduct({ queryBus, notes: config.notes }),
    log,
  })
  : null
app.route(
  "/telegram",
  createTelegramRoute({
    auth: signIn.auth,
    mutationGuards,
    limit: rateLimits.normal,
    codeLimit: rateLimits.strictByUser,
    telegram: createTelegramAccounts({ db, botUsername: telegramSetup?.username ?? null }),
  }),
)
// No session and no origin check: Telegram calls it, and its secret header is the only proof.
app.route("/webhooks/telegram", createTelegramWebhookRoute(telegram?.webhook ?? null))
// Fail-open: a Telegram that is down never holds the API back. Polling runs until the process ends.
if (telegram) {
  telegram.start(new AbortController().signal).catch((error) =>
    log("error: the Telegram bot did not start", error)
  )
}
// Before the groups route: it shares `/groups`, and its own routes match none of these paths.
app.route(
  "/groups",
  createGroupFilesRoute({
    exportGroup: (command) => commandBus.execute(command),
    check: (query) => queryBus.execute(query),
    importGroup: (command) => commandBus.execute(command),
    rateLimits: groupFileRateLimits,
    expectedOrigin,
  }),
)
app.route(
  "/groups",
  createGroupsRoute({
    create: (command) => commandBus.execute(command),
    list: (query) => queryBus.execute(query),
    get: (query) => queryBus.execute(query),
    select: (command) => commandBus.execute(command),
    selected: (query) => queryBus.execute(query),
    rename: (command) => commandBus.execute(command),
    updateDetails: (command) => commandBus.execute(command),
    delete: (command) => commandBus.execute(command),
    restore: (command) => commandBus.execute(command),
    deleted: (query) => queryBus.execute(query),
    members: (query) => queryBus.execute(query),
    changes: (query) => queryBus.execute(query),
    setRole: (command) => commandBus.execute(command),
    removeMember: (command) => commandBus.execute(command),
    leave: (command) => commandBus.execute(command),
    transfer: (command) => commandBus.execute(command),
    moveAll: (command) => commandBus.execute(command),
    passwordLimit: rateLimits.strictByUser,
    confirmedByProvider: (state) => signIn.confirmedByProvider(state),
    cursor: groupListCursor,
    expectedOrigin,
  }),
)
// One budget per client IP for the blog, the contact links and the catalog.
const publicReadLimit = createPublicReadRateLimit({
  store: (keyPrefix) => createRedisRateLimitStore(kv, { keyPrefix }),
  onStoreError: (error) =>
    log("error: public read rate limit store failed and was let pass", error),
  onStoreRecovered: (outageMs, letThrough) =>
    log("public read rate limit store recovered", { outageMs, letThrough }),
})
// The public website reads the blog's live posts; drafts and scheduled posts are never answered.
app.route("/blog", createPublicBlogRoute(createPublicBlogReads(sql, logger), publicReadLimit))
// A signed-in person writes a comment; it waits for an operator before anyone reads it.
app.route(
  "/blog/posts/:slug/comments",
  createBlogCommentsRoute({
    auth: signIn.auth,
    mutationGuards,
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
// The public website shows the catalog's published items, while the catalog is on.
mountPublicCatalogRoute(
  app,
  catalogSetup,
  () =>
    createPublicCatalogReads(
      sql,
      catalogSetup.settings,
      serverFiles.read,
      trackingSetup && {
        setup: trackingSetup,
        umami: trackingSetup.umami && createUmamiLinks(trackingSetup.umami, { log: logger }),
      },
    ),
  publicReadLimit,
)
const subscriberRateLimits = createSubscriberRateLimits({
  ...config.rateLimiter,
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
    store: (list) => createPostgresSubscriberStore(sql, { listId: list }),
    webAppUrl: config.webAppUrl,
    rateLimits: subscriberRateLimits,
    requestConfirmMail: (list, email, language) =>
      enqueueSubscriberMail(
        sql,
        SUBSCRIBER_CONFIRM_MAIL_JOB,
        list,
        email,
        language,
        requestTrace(),
      ),
    requestWelcomeMail: (list, email, language) =>
      enqueueSubscriberMail(
        sql,
        SUBSCRIBER_WELCOME_MAIL_JOB,
        list,
        email,
        language,
        requestTrace(),
      ),
    rememberLanguage: (list, email, language) =>
      rememberSubscriberLanguage(sql, list, email, language),
    log: consoleLog,
    botCheck,
  }),
)
// The weekly digest's one-click unsubscribe: the worker signs the link, this checks it.
app.route(
  "/weekly-digest",
  createWeeklyDigestRoute({
    tokens: subscribersSetup ? createWeeklyDigestTokens(subscribersSetup) : null,
    webAppUrl: config.webAppUrl,
    tokenByIp: subscriberRateLimits.tokenByIp,
    turnOff: async (userId) => void await db.weeklyDigest.save(userId, { on: false }),
  }),
)
if (config.isDev) {
  const { createDevRoute } = await import("./routes/dev.ts")
  app.route(
    "/test",
    createDevRoute({
      isDev: config.isDev,
      db,
      sql,
      billingOn: billingSetup.provider !== null,
      freePlanAllowsNothing: freePlanAllowsNothing(),
      closeSockets: (userId) => realtime.closeUser(userId, "closed by a development script", 1012),
      forgetCodeBudget: async (email, client) => {
        await createRedisRateLimitStore(kv, { keyPrefix: EMAIL_CODE_STORE })
          .delete(await emailCodeBudgetKey(email))
        const signUp = createRedisRateLimitStore(kv, { keyPrefix: SIGN_UP_CODE_STORE })
        const keys = await signUpCodeBudgetKeys(email, client)
        await signUp.delete(keys.address)
        await signUp.delete(keys.client)
        const signInCodes = createRedisRateLimitStore(kv, { keyPrefix: SIGN_IN_CODE_STORE })
        const codeKeys = await signInCodeBudgetKeys(email, client)
        await signInCodes.delete(codeKeys.address)
        await signInCodes.delete(codeKeys.client)
      },
    }),
  )
}

// Group changes and access losses announced by Postgres become hints on the open sockets.
await listenForGroupNews(listenSql, realtime, log)
// A change to a person's inbox becomes a hint on their sockets; the page reads the count.
await listenForInboxNews(listenSql, realtime)
// A picture the worker made ready or refused becomes a hint; the page reads the profile.
await listenForPictureStates(listenSql, (userId) => realtime.notifyUserChange(userId))
// Sockets whose session was signed out, expired or lost its second factor while open are closed
// within this interval; the per-request check already refuses their frames.
realtime.startRevalidation(REALTIME_REVALIDATE_INTERVAL_MS)

// Expired sessions are swept every hour by each API process. A repeating worker job would run it
// once for every instance instead.
const SESSION_EXPIRE_INTERVAL = ONE_HOUR_IN_MILLISECONDS
startIntervalRunner({
  task: () => signIn.expireSessions(),
  intervalMs: SESSION_EXPIRE_INTERVAL,
  onError: (error) => log(`error: session expiry failed, retrying next tick`, error),
})
// Every sign-in name a stranger types adds a row to the wrong-password counter; the ones that
// decide nothing any more go each hour.
startIntervalRunner({
  task: async () => void await prunePasswordFailures(sql),
  intervalMs: ONE_HOUR_IN_MILLISECONDS,
  onError: (error) => log(`error: pruning the wrong-password counter failed`, error),
})

export default app
