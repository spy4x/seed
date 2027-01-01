import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { MiddlewareHandler } from "hono"
import { AdminHealth, type AdminSystemSnapshot, type SignUpMode, UserRole } from "@domain/identity"
import type { APIContext } from "../../_types.ts"
import { buildAuthData } from "../../_testing/fake-auth.ts"
import {
  API_URL,
  mountRoute,
  sameOriginHeaders,
  sameOriginWithoutCookieHeaders,
  testMutationGuards,
  testSessionGuards,
} from "../../_testing/mutation-requests.ts"
import { createAdminRoute } from "./+routes.ts"
import { BillingMode } from "@server/billing/setup.ts"
import { readMailSetup } from "@server/mail/mail.ts"
import { readWebsiteStatsSetup } from "../../services/website-stats.ts"
import { integrationSettings } from "./integrations.ts"
import { type AdminSystemStore, createAdminSystemRoutes } from "./system.ts"

const NOW = new Date("2026-10-16T09:00:00.000Z")
const PROBE_TIMEOUT_MS = 30
const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()

interface Options {
  integrations?: AdminSystemSnapshot[`integrations`]
  role?: UserRole
  /** No session at all. */
  signedOut?: boolean
  /** A database read that never answers. */
  hang?: keyof AdminSystemStore
  queueThrows?: boolean
  databaseConnected?: boolean
  cache?: () => Promise<boolean>
  /** `null`: files are off (`FILES=false`). */
  files?: (() => Promise<boolean>) | null
  oldestDueAt?: Date | null
  failed?: number
  lastBackup?: Date | null
  /** `SIGN_UP`; `open` by default. */
  signUp?: SignUpMode
  /** Whether both Turnstile keys are set; off by default. */
  botCheck?: boolean
}

function buildApp(options: Options = {}) {
  const calls: unknown[][] = []
  const system: AdminSystemStore = {
    databaseConnected: () => Promise.resolve(options.databaseConnected ?? true),
    database: () => (calls.push(["database"]),
      Promise.resolve({
        sizeBytes: 9_000_000,
        version: "18.6",
        startedAt: new Date("2026-10-10T00:00:00.000Z"),
      })),
    queue: () => (calls.push(["queue"]),
      Promise.resolve({
        due: options.oldestDueAt ? 1 : 0,
        oldestDueAt: options.oldestDueAt ?? null,
        scheduled: 2,
        running: 0,
        retrying: 0,
        failed: options.failed ?? 0,
        now: NOW,
      })),
    lastBackup: () =>
      Promise.resolve(
        options.lastBackup === undefined
          ? new Date("2026-10-16T03:00:00.000Z")
          : options.lastBackup,
      ),
    migrations: () =>
      Promise.resolve({
        applied: 60,
        latest: "2026_11_14_0001_backup_status",
        latestAt: new Date("2026-10-15T00:00:00.000Z"),
      }),
  }
  const route = createAdminSystemRoutes({
    limit: passThrough,
    now: () => NOW,
    system,
    cacheConnected: options.cache ?? (() => Promise.resolve(true)),
    fileStoreReachable: options.files === undefined ? () => Promise.resolve(true) : options.files,
    build: { version: "v1.2.3", commit: "abc1234" },
    signUp: options.signUp ?? "open",
    botCheck: options.botCheck ?? false,
    integrations: options.integrations,
    runtime: "Deno/2.9.7",
    startedAt: new Date("2026-10-16T08:00:00.000Z"),
    probeTimeoutMs: PROBE_TIMEOUT_MS,
  })
  if (options.hang) {
    // Never settles, like a database that took the query and stopped answering.
    system[options.hang] = () => new Promise<never>(() => {})
  }
  if (options.queueThrows) system.queue = () => Promise.reject(new Error("statement timeout"))
  const app = mountRoute(
    "/admin",
    createAdminRoute({
      auth: testSessionGuards(),
      mutationGuards: testMutationGuards,
      modules: [route],
    }),
    options.signedOut ? null : buildAuthData({
      user: { id: 7, role: options.role ?? UserRole.OPERATOR },
    }),
  )
  return { app, calls }
}

function send(
  app: ReturnType<typeof buildApp>["app"],
  method: string,
  path: string,
  headers: Record<string, string> = sameOriginHeaders,
) {
  return app.request(`${API_URL}/admin${path}`, { method, headers: { ...headers } })
}

async function snapshot(options: Options = {}) {
  const { app } = buildApp(options)
  const response = await send(app, "GET", "/system")
  expect(response.status).toBe(200)
  return await response.json()
}

describe("system routes", () => {
  it(`returns only allowlisted reasons even when a setting contains private data`, async () => {
    const privateText = `https://private.example.org/sensitive-value`
    const env = { get: (key: string) => key === `SMTP_PORT` ? `25` : privateText }
    const setup = readWebsiteStatsSetup(env)
    const settings = integrationSettings({
      billing: BillingMode.Stripe,
      mail: readMailSetup(env),
      botCheck: true,
      catalog: { on: true, ai: null },
      websiteStats: { ...setup, app: setup },
      telegram: true,
      oauth: { google: { clientId: privateText, clientSecret: privateText }, github: {} },
    })
    Object.assign(settings, {
      extra: privateText,
      github: privateText,
      mailError: Error(privateText),
    })
    const body = await snapshot({ integrations: settings })
    expect(JSON.stringify(body)).not.toContain(privateText)
    expect(body.integrations).toEqual({
      billing: `stripe`,
      mail: `smtp`,
      turnstile: `turnstile`,
      webStats: `umami`,
      appStats: `umami`,
      catalogAi: `noAiKey`,
      telegram: `telegram`,
      google: `oauth`,
    })
  })

  it(`keeps absent and incomplete settings distinct without degrading health`, async () => {
    const env = { get: (key: string) => key === `SMTP_HOST` ? `mail.example.org` : undefined }
    const stats = readWebsiteStatsSetup(env)
    const config = {
      billing: BillingMode.Off,
      mail: readMailSetup(env),
      botCheck: false,
      catalog: { on: false, ai: null },
      websiteStats: { ...stats, app: { setup: null, missing: [`site`] } },
      telegram: false,
      oauth: { google: { clientId: ` ` }, github: { clientSecret: `private` } },
    }
    const body = await snapshot({ integrations: integrationSettings(config) })
    expect(body.health).toBe(AdminHealth.OK)
    expect(body.integrations).toEqual({
      billing: `noBilling`,
      mail: `partialMail`,
      turnstile: `noTurnstile`,
      webStats: `noStats`,
      appStats: `partialStats`,
      catalogAi: `catalogOff`,
      telegram: `noTelegram`,
      google: `noOauth`,
      github: `partialOauth`,
    })
    expect(integrationSettings({
      ...config,
      billing: BillingMode.Fake,
      mail: readMailSetup({ get: () => `dev` }),
    })).toMatchObject({ billing: `fakeBilling`, mail: `consoleMail` })
    expect(integrationSettings({
      ...config,
      mail: readMailSetup({ get: () => undefined }),
      catalog: {
        on: true,
        ai: {
          model: `private`,
          baseUrl: `https://example.org`,
          apiKey: `private`,
          monthlyTokens: 1,
        },
      },
    })).toMatchObject({ mail: `noMail`, catalogAi: `ai` })
  })

  for (const [method, path] of [["GET", "/system"]]) {
    it(`answers 404 to a viewer on ${method} ${path} and reads nothing`, async () => {
      const { app, calls } = buildApp({ role: UserRole.VIEWER })
      const response = await send(app, method, path)

      expect(response.status).toBe(404)
      expect(calls).toEqual([])
    })

    it(`answers 401 without a session on ${method} ${path} and reads nothing`, async () => {
      const { app, calls } = buildApp({ signedOut: true })
      const response = await send(app, method, path, sameOriginWithoutCookieHeaders)

      expect(response.status).toBe(401)
      expect(calls).toEqual([])
    })
  }

  // Each database read waits no longer than a probe: one that hangs shows its part as an error
  // and the page still answers.
  const hangs: [keyof AdminSystemStore, (body: AdminSystemSnapshot) => unknown, Options][] = [
    ["databaseConnected", (body) => body.database.reachable, {}],
    ["database", (body) => body.database.health, {}],
    ["queue", (body) => body.queue.health, {}],
    ["lastBackup", (body) => body.backup.health, {}],
    ["migrations", (body) => body.migrations.health, {}],
  ]
  for (const [read, part, options] of hangs) {
    it(`answers in time and shows the part as missing when ${read} never answers`, async () => {
      const healthy = part(await snapshot(options))
      const body = await snapshot({ ...options, hang: read })

      expect(part(body)).not.toEqual(healthy)
    })
  }

  it("shows every part as OK when the stack is healthy, with the build that answered", async () => {
    const body = await snapshot()

    expect(body.health).toBe(AdminHealth.OK)
    expect(body.database).toMatchObject({
      health: AdminHealth.OK,
      reachable: true,
      sizeBytes: 9_000_000,
      version: "18.6",
    })
    expect(body.cache).toMatchObject({ health: AdminHealth.OK, reachable: true })
    expect(body.fileStore).toMatchObject({ health: AdminHealth.OK, reachable: true })
    expect(body.queue.health).toBe(AdminHealth.OK)
    expect(body.backup).toEqual({
      health: AdminHealth.OK,
      succeededAt: "2026-10-16T03:00:00.000Z",
    })
    expect(body.migrations).toMatchObject({ applied: 60, latest: "2026_11_14_0001_backup_status" })
    expect(body.build).toEqual({
      version: "v1.2.3",
      commit: "abc1234",
      runtime: "Deno/2.9.7",
      startedAt: "2026-10-16T08:00:00.000Z",
    })
  })

  it("names only parts and states, never a service's address or a secret", async () => {
    const body = await snapshot({ failed: 1, oldestDueAt: new Date("2026-10-16T08:59:00.000Z") })

    expect(Object.keys(body).sort()).toEqual([
      "backup",
      "botCheck",
      "build",
      "cache",
      "checkedAt",
      "database",
      "fileStore",
      "health",
      "integrations",
      "migrations",
      "queue",
      "signUp",
    ])
    expect(Object.keys(body.database).sort()).toEqual([
      "health",
      "latencyMs",
      "reachable",
      "sizeBytes",
      "startedAt",
      "version",
    ])
    expect(Object.keys(body.cache).sort()).toEqual(["health", "latencyMs", "reachable"])
    expect(Object.keys(body.fileStore).sort()).toEqual(["health", "latencyMs", "reachable"])
    expect(Object.keys(body.queue).sort()).toEqual([
      "due",
      "failed",
      "health",
      "oldestDueAt",
      "retrying",
      "running",
      "scheduled",
    ])
    expect(Object.keys(body.backup).sort()).toEqual(["health", "succeededAt"])
    expect(Object.keys(body.migrations).sort()).toEqual([
      "applied",
      "health",
      "latest",
      "latestAt",
    ])
    expect(Object.keys(body.build).sort()).toEqual(["commit", "runtime", "startedAt", "version"])
  })

  it("shows the database as an error and reads nothing from it when it does not answer", async () => {
    const { app, calls } = buildApp({ databaseConnected: false })
    const body = await (await send(app, "GET", "/system")).json()

    expect(body.health).toBe(AdminHealth.ERROR)
    expect(body.database).toMatchObject({ health: AdminHealth.ERROR, reachable: false })
    expect(body.backup.health).toBe(AdminHealth.ERROR)
    expect(calls).toEqual([])
  })

  const unread: [string, Options, AdminHealth][] = [
    ["never answers", { hang: "queue" }, AdminHealth.WARNING],
    ["throws", { queueThrows: true }, AdminHealth.WARNING],
    ["is not asked, with the database down", { databaseConnected: false }, AdminHealth.ERROR],
  ]
  for (const [name, options, overall] of unread) {
    it(`shows every queue count as unknown when the queue read ${name}`, async () => {
      const body = await snapshot(options)

      expect(body.queue).toEqual({
        health: AdminHealth.WARNING,
        due: null,
        oldestDueAt: null,
        scheduled: null,
        running: null,
        retrying: null,
        failed: null,
      })
      expect(body.health).toBe(overall)
    })
  }

  it("shows a queue that was read with nothing in it as zero and OK", async () => {
    const body = await snapshot()

    expect(body.queue).toMatchObject({ health: AdminHealth.OK, due: 0, failed: 0 })
  })

  it("shows the cache as an error when it does not answer in time", async () => {
    const body = await snapshot({ cache: () => new Promise(() => {}) })

    expect(body.cache.health).toBe(AdminHealth.ERROR)
    expect(body.cache.reachable).toBe(false)
    expect(body.cache.latencyMs).toBeGreaterThanOrEqual(PROBE_TIMEOUT_MS - 5)
    expect(body.health).toBe(AdminHealth.ERROR)
  })

  it("shows the file store as an error, and the stack with it, when it does not answer", async () => {
    const body = await snapshot({ files: () => Promise.resolve(false) })

    expect(body.fileStore).toMatchObject({ health: AdminHealth.ERROR, reachable: false })
    expect(body.cache.health).toBe(AdminHealth.OK)
    expect(body.health).toBe(AdminHealth.ERROR)
  })

  it("shows the file store as off, never an error, while files are off", async () => {
    const body = await snapshot({ files: null })

    expect(body.fileStore).toBeNull()
    expect(body.health).toBe(AdminHealth.OK)
  })

  it("warns about a queue whose oldest due job waits more than five minutes", async () => {
    const body = await snapshot({ oldestDueAt: new Date("2026-10-16T08:54:00.000Z") })

    expect(body.queue.health).toBe(AdminHealth.WARNING)
    expect(body.health).toBe(AdminHealth.WARNING)
  })

  it("warns while any job failed", async () => {
    const body = await snapshot({ failed: 1 })

    expect(body.queue).toMatchObject({ failed: 1, health: AdminHealth.WARNING })
  })

  it("shows a missing backup as an error", async () => {
    const body = await snapshot({ lastBackup: null })

    expect(body.backup).toEqual({ health: AdminHealth.ERROR, succeededAt: null })
  })

  for (const signUp of ["open", "invite"] as const) {
    it(`answers the sign-up mode the server runs with: ${signUp}`, async () => {
      const body = await snapshot({ signUp })

      expect(body.signUp).toBe(signUp)
    })
  }

  for (const botCheck of [true, false]) {
    it(`answers whether the bot check on the mailing forms is on: ${botCheck}`, async () => {
      const body = await snapshot({ botCheck })

      expect(body.botCheck).toBe(botCheck)
    })
  }
})
