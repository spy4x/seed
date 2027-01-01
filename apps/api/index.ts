import { Hono } from "hono"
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
import { createAssetLinksRoute } from "./routes/assetlinks.ts"
import { GUEST_LIMITED_PATHS, refuseGuests } from "./middlewares/guest-limits.ts"
import { refuseViewWrites } from "./middlewares/view-only.ts"
import { APP_STATS_SETTINGS, type GuestLimitedAction } from "@domain/identity"
import { createPushNotificationRoute } from "./routes/pushNotification.ts"
import { createUsersRoute } from "./routes/users.ts"
import { wsRoute } from "./routes/ws.ts"
import { mountAuthRoutes } from "./routes/mount-auth.ts"
import { mountApiTokens } from "./routes/mount-api-tokens.ts"
import { mountWorkspaceRoutes } from "./routes/mount-workspace.ts"
import { mountTelegramRoutes } from "./routes/mount-telegram.ts"
import { createGroupRoutes } from "./routes/mount-groups.ts"
import { mountPublicRoutes } from "./routes/mount-public.ts"
import { mountDevRoute } from "./routes/mount-dev.ts"
import { mountFeatureRoutes } from "./features/feature-routes.ts"
import { mountTokenApi } from "./routes/mount-token-api.ts"
import { createMcpOptions } from "./services/token-api.ts"
import { createDataExportRoute } from "./routes/data-export.ts"
import { createPictureRoute } from "./routes/pictures.ts"
import {
  latestDataExport,
  readyDataExportFile,
  requestDataExport,
} from "@server/auth/data-export.ts"
import { OpenUploads } from "./middlewares/open-uploads.ts"
import { mountAdminArea } from "./routes/admin/mount.ts"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { PUBLIC_DEMO_ADMIN } from "@server/auth/demo-accounts.ts"
import type { ApiTokensOptions } from "./services/api-tokens.ts"
import { createBlogUploadTokens } from "./services/blog-upload-tokens.ts"
import { createOperatorTokens } from "./services/operator-tokens.ts"
import { createBlogVideos } from "./services/blog-videos.ts"
import { createTokenRateLimits } from "./middlewares/token-rate-limits.ts"
import { deriveSecret } from "@spy4x/platform/tokens"
import { billingSetup } from "./services/billing.ts"
import { createMutationGuards } from "./middlewares/mutation-guards.ts"
import { prunePasswordFailures } from "./services/password-failures.ts"
import { createAuthRateLimits } from "./middlewares/auth-rate-limits.ts"
import { commandBus } from "./services/commandBus.ts"
import { queryBus } from "./services/queryBus.ts"
import { listenForInboxNews } from "./services/inbox-news.ts"
import { listenForPictureStates } from "@server/auth/picture-state.ts"
import { sealStoredTotpSecrets } from "./services/totp-secret.ts"
import { listenForGroupNews } from "./services/group-news.ts"
import { openReads, operationRateLimits, operations, realtime } from "./services/realtimeHub.ts"
import { sessionReader } from "./middlewares/open-reads.ts"
import { toRequestError } from "./services/realtime.ts"
import { createCallRoute } from "./routes/call.ts"
import { createHealthRoute } from "./routes/health.ts"
import { createUploadAuthRoute } from "./routes/upload-auth.ts"
import { claimUploadAttempt } from "@server/files/upload-ledger.ts"
import { hasActiveVideoUpload } from "@server/blog/post-videos.ts"
import { isCacheConnected, kv } from "./services/cache.ts"
import { files } from "./services/files.ts"
import { FILES_OFF_STORE, s3ServerFiles } from "@server/files/files.ts"
import { readLinkedinExpiry } from "@server/blog/blog-post-linkedin-job.ts"
import { missingAutoPostKeys } from "@domain/blog"
import { readCatalogAiSetup, readCatalogSetup } from "@server/catalog/setup.ts"
import { DEFAULT_ITEM_PATH, readTrackingSetup } from "@server/catalog/tracking.ts"
import { readWebsiteStatsSetup } from "./services/website-stats.ts"
import { createRedisRateLimitStore } from "@spy4x/server/kv"
import { traceJobsFrom } from "@server/jobs/jobs.ts"
import { mailOffWarning, readMailSetup } from "@server/mail/mail.ts"
import { integrationSettings } from "./routes/admin/integrations.ts"
import { DEFAULT_PROXY_HOSTS } from "./middlewares/proxy-peer.ts"
import { createProxyPeers } from "@spy4x/server/http/trusted-proxy"
import {
  readSiteUrl,
  readSubscribersSetup,
  subscribersOffWarning,
} from "@server/subscribers/subscribers.ts"
import { createTurnstileCheck } from "@spy4x/server/http/turnstile"
import { readBotCheckSetup } from "./services/bot-check.ts"
import { createErrorReporter } from "@spy4x/platform"
import { processEnv } from "@spy4x/platform/server/process"
import { readTelegramSetup } from "@server/telegram/setup.ts"
import { createTelegramProduct } from "./telegram/commands.ts"
import "./cqrs/+init.ts"

const REALTIME_REVALIDATE_INTERVAL_MS = 15_000

// The worker sends the mail; the API refuses a sign-up code without it, and says once, at start-up,
// when production has no SMTP.
const mailSetup = readMailSetup(processEnv)
const mailWarning = mailOffWarning(mailSetup)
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
// Only the demo looks up its admin by email per request. Nightly resets change its id (docs/demo.md).
const isPublicDemoAdmin = config.demo
  ? async (userId: number) =>
    (await db.authStore.findKey(PASSWORD_METHOD, PUBLIC_DEMO_ADMIN.email))?.userId === userId
  : undefined
// All routes use the security headers, base middleware and page-user check in `./app.ts`.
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
// Before every route: a guest needs a sign-in method before API tokens, Telegram, comments or an
// import check. Inviting, push, imports and checkout are refused by the command bus's guest gate.
for (const [action, paths] of Object.entries(GUEST_LIMITED_PATHS)) {
  app.on("POST", [...paths], refuseGuests(action as GuestLimitedAction))
}
// Before every route too: a REST request spends the same budget as an operation.
app.use("*", operationRateLimits.rest)
// Before every route too: a large answer counts as open until the client has it.
openReads.guard(app, sessionReader)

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
// The website's address: its forms carry the bot check, and the catalog's links point at it.
const siteUrl = readSiteUrl(processEnv, config.isDev ? "dev" : "prod")
// The bot check on the forms that mail an address (docs/bot-check.md): off until both Turnstile
// keys are set. A token counts only when solved on the web app or the website.
const botCheck = createTurnstileCheck({
  setup: readBotCheckSetup(processEnv, config.isProd, log),
  hostnames: [config.webAppUrl, siteUrl].flatMap((url) => url ? [new URL(url).hostname] : []),
})
const { viewAsAdmin, totpFailures } = mountAuthRoutes(app, {
  signIn,
  sql,
  kv,
  mutationGuards,
  rateLimits,
  emit,
  logError: (message, error) => log(message, error),
  webAppUrl: config.webAppUrl,
  adminAppUrl: config.adminAppUrl,
  spa: config.spa,
  isDev: config.isDev,
  authCookieSecret: config.authCookieSecret,
  demo: config.demo ? { adminHost: config.adminDomain } : null,
  botCheck,
  mail: mailSetup,
  getTrace: requestTrace,
})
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
// Personal, blog upload and operator tokens share one hash key derived from the pepper. Rotating it
// voids tokens and passwords (docs/operator-access.md).
const tokenOptions: ApiTokensOptions = {
  db,
  key: await deriveSecret(config.authPepper, "api-tokens"),
  checkPassword: async (tx, userId, password) =>
    (await signIn.hasPassword(userId, tx))
      ? await signIn.verifyPassword(userId, password, tx)
      : null,
  countPasswordCheck: signIn.countPasswordCheck,
  mayAuditRefusal: tokenRateLimits.refusalAudit,
  logError: (message, error) => log(message, error),
}
const apiTokens = mountApiTokens(app, {
  tokenOptions,
  auth: signIn.auth,
  mutationGuards,
  rateLimits,
})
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
// Stats: the website's numbers from Umami and the app's steps, each off until its three
// settings are set.
const websiteStats = {
  ...readWebsiteStatsSetup(processEnv),
  app: readWebsiteStatsSetup(processEnv, APP_STATS_SETTINGS),
  itemPath: trackingSetup?.itemPath ??
    (processEnv.get("CATALOG_ITEM_PATH")?.trim() || DEFAULT_ITEM_PATH),
}
const serverFiles = config.files ? s3ServerFiles(config.files) : FILES_OFF_STORE
const mcpOptions = createMcpOptions(tokenRateLimits, errorReporter)
// One for every route that reads a file, so its limits hold across them.
const uploads = new OpenUploads()
const isGuest = (userId: number) => db.guests.isGuest(userId)
const telegramSetup = readTelegramSetup(processEnv, config.isDev ? "dev" : "prod")
// Mounts every `/admin` route. A new one goes there, where a test finds routes that hide others.
mountAdminArea(app, {
  context: {
    db,
    demo: config.demo,
    sql,
    billing: billingSetup,
    resetByAddress: rateLimits.resetByAddress,
    limit: rateLimits.normal,
    uploads,
    now: () => new Date(),
    cacheConnected: isCacheConnected,
    fileStoreReachable: config.files ? files.isReachable : null,
    build: config.build,
    signUp: config.signUp,
    botCheck: botCheck.enabled,
    integrations: integrationSettings({
      billing: billingSetup.mode,
      mail: mailSetup,
      botCheck: botCheck.enabled,
      catalog: catalogSetup,
      websiteStats,
      telegram: telegramSetup !== null,
      oauth: config.oauth,
    }),
    subscribers: subscribersSetup,
    siteUrl,
    linkedinExpiresAt: readLinkedinExpiry(processEnv),
    autoPostMissingKeys: missingAutoPostKeys(processEnv),
    thumbnailLimit: rateLimits.thumbnail,
    emit,
    cursorSecret: config.authCookieSecret,
    readFile: files.read,
    catalog: catalogSetup,
    notes: config.notes,
    files: serverFiles,
    websiteStats,
    searchInsights: config.searchInsights,
  },
  auth: signIn.auth,
  mutationGuards,
  isPublicDemoAdmin,
  tokenOptions: mcpOptions,
  passwordLimit: rateLimits.strictByUser,
  blogUploadTokens: createBlogUploadTokens(tokenOptions),
  blogVideos: createBlogVideos({
    db,
    files,
    assets: serverFiles,
    sql,
    logError: (message, error) => log(message, error),
  }),
  operatorTokens: createOperatorTokens(tokenOptions),
  viewAs: viewAsAdmin,
})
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
  notes: config.notes,
})
mountTokenApi(app, {
  sql,
  webAppUrl: config.webAppUrl,
  commandBus,
  queryBus,
  signIn,
  tokens: apiTokens,
  totpFailures,
  rateLimits,
  openReads,
  notes: config.notes,
  ...mcpOptions,
})
mountWorkspaceRoutes(app, {
  commandBus,
  queryBus,
  sql,
  db,
  kv,
  uploads,
  isGuest,
  billingProvider: billingSetup.provider,
  searchInsights: config.searchInsights,
  expectedOrigin,
  log,
})
await mountTelegramRoutes(app, {
  setup: telegramSetup,
  db,
  webAppUrl: config.webAppUrl,
  product: createTelegramProduct({ queryBus, notes: config.notes }),
  auth: signIn.auth,
  mutationGuards,
  rateLimits,
  log,
})
const groupRoutes = createGroupRoutes({
  commandBus,
  queryBus,
  uploads,
  isGuest,
  passwordLimit: rateLimits.strictByUser,
  confirmedByProvider: (state) => signIn.confirmedByProvider(state),
  expectedOrigin,
})
// Before the groups route: it shares `/groups`, and its own routes match none of these paths.
app.route("/groups", groupRoutes.files)
app.route("/groups", groupRoutes.groups)
await mountPublicRoutes(app, {
  sql,
  db,
  kv,
  readFile: serverFiles.read,
  founding: billingSetup.provider && db.founding,
  catalogSetup,
  subscribersSetup,
  rateLimiter: config.rateLimiter,
  webAppUrl: config.webAppUrl,
  auth: signIn.auth,
  mutationGuards,
  botCheck,
  emit,
  getTrace: requestTrace,
  log,
  logger,
  consoleLog,
})
await mountDevRoute(app, {
  isDev: config.isDev,
  expectedOrigin,
  db,
  sql,
  kv,
  billingOn: billingSetup.provider !== null,
  closeSockets: (userId) => realtime.closeUser(userId, "closed by a development script", 1012),
})

// Authenticator secrets stored before they were sealed: sealed before the first request.
await sealStoredTotpSecrets(sql, config.authPepper)

// Group changes and access losses announced by Postgres become hints on the open sockets.
await listenForGroupNews(listenSql, realtime, log)
// A change to a person's inbox becomes a hint on their sockets; the page reads the count.
await listenForInboxNews(listenSql, realtime)
// A picture the worker made ready or refused becomes a hint; the page reads the profile.
const notifyUser = (userId: number) => realtime.notifyUserChange(userId)
await listenForPictureStates(listenSql, notifyUser, () => realtime.refreshInboxes())
// Sockets whose session was signed out, expired or lost its second factor while open are closed
// within this interval; the per-request check already refuses their frames.
realtime.startRevalidation(REALTIME_REVALIDATE_INTERVAL_MS)

// Each API process sweeps expired sessions hourly. A worker job would sweep once for all instances.
const SESSION_EXPIRE_INTERVAL = ONE_HOUR_IN_MILLISECONDS
startIntervalRunner({
  task: () => signIn.expireSessions(),
  intervalMs: SESSION_EXPIRE_INTERVAL,
  onError: (error) => log(`error: session expiry failed, retrying next tick`, error),
})
// Any sign-in name can add a wrong-password counter. Prune stale counters hourly.
startIntervalRunner({
  task: async () => void await prunePasswordFailures(sql),
  intervalMs: ONE_HOUR_IN_MILLISECONDS,
  onError: (error) => log(`error: pruning the wrong-password counter failed`, error),
})

// Internal Traefik forwardAuth endpoint, outside `/api` and `/ws` so no public router sends
// traffic to it. Only non-`-mpa` proxy hosts may call it.
const traefikHosts = (config.proxyHosts.length > 0 ? config.proxyHosts : DEFAULT_PROXY_HOSTS)
  .filter((host) => !host.endsWith(`-mpa`))
const root = new Hono()
root.route(
  `/_internal/upload-auth`,
  createUploadAuthRoute({
    bucket: config.files?.bucket ?? null,
    isTraefikPeer: createProxyPeers({
      hosts: traefikHosts,
      onError: (host, error) => log(`error: could not look up the proxy ${host}`, error),
    }),
    claimAttempt: (stagingKey) => claimUploadAttempt(sql, stagingKey),
    hasActiveVideoUpload: (objectKey, uploadId) => hasActiveVideoUpload(sql, objectKey, uploadId),
    logError: (message, error) => log(message, error),
  }),
)
root.all(`*`, (c) => app.fetch(c.req.raw, c.env))

export default root
