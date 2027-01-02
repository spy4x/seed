/// <reference lib="deno.ns" />
import { deadline } from "@std/async/deadline"
import { expect } from "@std/expect"
import postgres from "postgres"
import { GroupRole } from "@domain/groups"
import type { SignInMethodsResponse } from "@domain/identity"
import { AuthAuditEventType } from "@domain/identity"
import { createFakeBilling, FAKE_PRO_PRICE_ID } from "@server/billing/setup.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { SIGN_IN_METHOD_MAIL_JOB } from "@server/jobs/sign-in-method-mail.ts"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import type { EmailMessage } from "@spy4x/email/message"
import type { EmailSender } from "@spy4x/email/sender"
import { sha256Hex } from "@spy4x/platform/tokens"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { GOOGLE_TOKEN_ENDPOINT, GOOGLE_USERINFO_ENDPOINT } from "@spy4x/server/auth/oauth-google"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { createPasswordHasher, type PasswordHasher, SessionStatus } from "@spy4x/server/sign-in"
import { apiError } from "../../apps/api/_testing/api-error.ts"
import {
  EMPTY_HONEYPOT,
  fakeTotpFailures,
  generousLimits,
  testSignInDevice,
} from "../../apps/api/_testing/auth-routes.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { createInvitationPlanOf } from "../../apps/api/features/billing/config.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import { apiPoolOptions } from "../../apps/api/services/db-pool.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createPasswordFailures } from "../../apps/api/services/password-failures.ts"
import type { SignUpMode } from "../../apps/api/services/sign-up-gate.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { postgresEnv } from "../../libs/server/db/postgres-env.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The account actions on a pool of one connection, through the real API app, routes and sign-in
 * against a real Postgres: an action that asks the pool for a second connection while its
 * transaction is open cannot finish here. The pool's waiting limit is short, so such an action
 * answers 500 instead of hanging the test.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "Passw0rd!"
const ORIGIN = "https://app.example.test"
const ADA = { sub: "1001", email: "ada@example.com" }

/**
 * Runs `body` against a fresh migrated database, and drops it after. `sql` is the app's pool: one
 * connection, `queueTimeout` seconds of waiting for it. `setup` is another pool, for the rows a
 * test prepares and reads.
 */
async function withPools(
  queueTimeout: number,
  body: (sql: postgres.Sql, setup: postgres.Sql) => Promise<void>,
  queryTimeout?: number,
): Promise<void> {
  const settings = { ...buildPostgresOptions(requireDbConnection()), onnotice: () => {} }
  const admin = postgres({ ...settings, max: 1 })
  const database = `auth_single_test_${uuidV7().replaceAll("-", "")}`
  const app = { ...settings, transform: postgres.camel, database }
  const sql = postgres({ ...app, max: 1, queue_timeout: queueTimeout, query_timeout: queryTimeout })
  const setup = postgres({ ...app, max: 5 })
  try {
    await createTestDatabase(admin, database)
    await body(sql, setup)
  } finally {
    await sql.end({ timeout: 5 })
    await setup.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** Google's token and profile answers for {@link ADA}; any other request fails the test. */
function fakeGoogle(request: Request): Promise<Response> {
  const url = request.url.split("?")[0]
  if (url === GOOGLE_TOKEN_ENDPOINT) {
    return Promise.resolve(Response.json({ access_token: "ada", token_type: "bearer" }))
  }
  if (url === GOOGLE_USERINFO_ENDPOINT) {
    return Promise.resolve(Response.json({ ...ADA, email_verified: true, hd: "example.com" }))
  }
  throw new Error(`the test reached for the network: ${request.url}`)
}

/** The API app with the real auth routes over `sql`, and the errors it logged. */
async function buildApp(
  sql: postgres.Sql,
  signUp: SignUpMode = "open",
  hasher?: PasswordHasher,
  oauthFetch: typeof fakeGoogle = fakeGoogle,
) {
  const db = new AppDbBase({ sql })
  const signIn = createSignIn({
    db,
    hasher,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
    signUp,
    // As `services/auth.ts` wires it, with billing on, so the plan is read from the database.
    invitationPlan: (tx, groupId) =>
      createInvitationPlanOf(tx.billing, {
        graceDays: 7,
        provider: createFakeBilling(FAKE_PRO_PRICE_ID),
      })(groupId),
    oauth: {
      providers: enabledOAuthProviders({
        google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
      }),
      origin: ORIGIN,
      fetch: oauthFetch,
    },
  })
  const errors: string[] = []
  const app = await createApiApp({
    write: (...data) => {
      if (String(data[0]).startsWith("error:")) errors.push(data.map(String).join(" "))
    },
    parseAuth: signIn.auth.parseAuth,
    isProxyPeer: () => Promise.resolve(true),
  })
  const mutationGuards = createMutationGuards(ORIGIN)
  const rateLimits = createAuthRateLimits(generousLimits)
  // Before the other auth routes, as in `index.ts`: those ask for a session on the rest of `/auth`.
  app.route(
    "/auth",
    createOAuthRoute({
      signIn,
      emit: () => {},
      mutationGuards,
      rateLimits,
      origin: ORIGIN,
      logError: (message) => void errors.push(message),
      appHandOff: memoryAppHandOff(),
    }),
  )
  app.route(
    "/auth",
    createAuthRoute({
      signIn,
      emit: () => {},
      botCheck: BOT_CHECK_OFF,
      mail: { transport: MailTransport.Console },
      mutationGuards,
      rateLimits,
      totpFailures: fakeTotpFailures([]),
      passwordFailures: createPasswordFailures({ sql }),
      signInDevice: testSignInDevice,
      emailCodeFailures: fakeTotpFailures([]),
      requestEmailCode: () => Promise.resolve(),
    }),
  )
  // An account that exists before the action under test, signed in on the browser that asks.
  app.post("/test/account", async (c) => {
    const { email } = await c.req.json()
    const created = await signIn.signUp(c, email, PASSWORD)
    return created ? c.json({ id: created.user.id }) : c.json({}, 401)
  })
  return { app, db, errors }
}

type App = Awaited<ReturnType<typeof buildApp>>

/** A browser on the app's own page: it keeps the cookies the app sets and sends them back. */
function browser({ app }: App) {
  const cookies = new Map<string, string>()
  const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const response = await app.request(`${ORIGIN}/api${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: ORIGIN,
        "sec-fetch-site": "same-origin",
        "x-real-ip": "203.0.113.42",
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(";")[0]
      const name = pair.slice(0, pair.indexOf("="))
      const value = pair.slice(pair.indexOf("=") + 1)
      if (value === "") cookies.delete(name)
      else cookies.set(name, value)
    }
    return response
  }
  return {
    get: (path: string) => send("GET", path),
    post: (path: string, body: unknown = {}) => send("POST", path, body),
    delete: (path: string, body: unknown = {}) => send("DELETE", path, body),
    /** Goes to Google and comes back as Ada; answers where the app sends the browser then. */
    async throughGoogle(start?: string): Promise<string> {
      const at = start ?? (await send("GET", "/auth/google/start")).headers.get("location")
      if (!at) throw new Error("the Google flow did not start")
      const state = new URL(at).searchParams.get("state")
      const back = await send("GET", `/auth/google/callback?code=ada&state=${state}`)
      return (back.headers.get("location") ?? "").replace(ORIGIN, "")
    },
  }
}

type Browser = ReturnType<typeof browser>

/** Makes a password account, signed in on `visitor`, and returns its user id. */
async function account(visitor: Browser, email: string): Promise<number> {
  const response = await visitor.post("/test/account", { email })
  expect(response.status).toBe(200)
  return (await response.json()).id
}

async function methodsOf(visitor: Browser): Promise<SignInMethodsResponse["methods"]> {
  const response = await visitor.get("/auth/methods")
  expect(response.status).toBe(200)
  return (await response.json()).methods
}

/** Connects Ada's Google account to the account signed in on `visitor`. */
async function connectGoogle(visitor: Browser): Promise<string> {
  const link = await visitor.post("/auth/methods/google/link", { password: PASSWORD })
  expect(link.status).toBe(200)
  return await visitor.throughGoogle((await link.json()).url)
}

/** The linked keys, link audit rows, mail change rows and queued mail jobs for `userId`. */
async function linkedRows(setup: postgres.Sql, userId: number) {
  const keys = await setup<{ method: string }[]>`
    SELECT method FROM auth_keys WHERE user_id = ${userId} ORDER BY method`
  const audits = await setup<{ eventType: number; identifier: string | null }[]>`
    SELECT event_type, identifier FROM auth_audits
    WHERE user_id = ${userId} AND event_type = ${AuthAuditEventType.SIGN_IN_METHOD_LINKED}`
  const changes = await setup<{ eventType: number; method: string }[]>`
    SELECT event_type, method FROM sign_in_method_changes WHERE user_id = ${userId}`
  const mails = await setup<{ eventKind: string }[]>`
    SELECT o.event_kind FROM outbox_events o
    JOIN sign_in_method_changes c ON c.id = o.aggregate_id
    WHERE c.user_id = ${userId} AND o.event_kind = ${SIGN_IN_METHOD_MAIL_JOB}`
  return {
    keys: keys.map((row) => row.method),
    audits: audits.map((row) => [row.eventType, row.identifier]),
    changes: changes.map((row) => [row.eventType, row.method]),
    mails: mails.map((row) => row.eventKind),
  }
}

/** A working invitation to the first group of `owner`, for `email`. */
async function invitationFor(setup: postgres.Sql, owner: number, email: string) {
  // A sign-up made the owner's first group already; `ensureFirst` keeps it.
  await new PostgresGroupRepository(setup).ensureFirst({ id: uuidV7(), name: "Home" }, owner)
  const [{ groupId }] = await setup<{ groupId: string }[]>`
    SELECT group_id FROM group_members WHERE user_id = ${owner}`
  const token = newInvitationToken()
  const created = await new PostgresInvitationRepository(setup).create(
    {
      groupId,
      role: GroupRole.VIEWER,
      expiresInDays: 7,
      maxUses: 1,
      email,
      tokenHash: await sha256Hex(token),
    },
    owner,
    { maxMembers: null, memberRoles: true },
  )
  if (!created) throw new Error("the invitation was not created")
  return { token, groupId }
}

/** How many people the group has. */
async function membersOf(setup: postgres.Sql, groupId: string): Promise<number> {
  const [{ count }] = await setup<{ count: number }[]>`
    SELECT count(*)::int AS count FROM group_members WHERE group_id = ${groupId}`
  return count
}

/** The code of the newest code mail to `email`, after one run of the worker. */
async function mailedCode(setup: postgres.Sql, email: string): Promise<string> {
  const sent: EmailMessage[] = []
  const sender: EmailSender = {
    send(message) {
      sent.push(message)
      return Promise.resolve({ ok: true, accepted: [email], duplicates: [] })
    },
  }
  await createOutboxProcessor({
    sql: setup,
    mail: {
      store: createPostgresAuthStore(setup),
      sender,
      brand: { webAppUrl: ORIGIN },
      log: () => {},
    },
  }).drainOnce()
  const mail = sent.findLast((message) => message.to === email)
  if (!mail) throw new Error(`no code mail to ${email}`)
  return mail.text!.split("\n\n")[1].trim()
}

// https://github.com/spy4x/seed/issues/2651
Deno.test("a lock-blocked request times out and frees the only connection", async () => {
  const options: postgres.Options = apiPoolOptions(postgresEnv())
  await withPools(5, async (sql, setup) => {
    const app = await buildApp(sql)
    const visitor = browser(app)
    await account(visitor, "grace@example.com")
    const [before] = await sql`SELECT pg_backend_pid() AS pid`
    await setup.begin(async (tx) => {
      await tx`LOCK TABLE auth_sessions IN ACCESS EXCLUSIVE MODE`
      // A missed cancellation fails the assertion and releases the lock with the transaction.
      const answer = await deadline(visitor.get("/auth/methods"), 8000).then(
        (response) => response.status,
        (error) => error.name,
      )
      expect(answer).toBe(500)
      expect(app.errors[0]).toContain("query_timeout")
      const [after] = await deadline(sql`SELECT pg_backend_pid() AS pid`, 3000)
      expect(after.pid).toBe(before.pid)
    })
    expect((await visitor.get("/auth/methods")).status).toBe(200)
  }, options.query_timeout && 1)
})

Deno.test("a lock-blocked write in a transaction times out and writes nothing", async () => {
  const options: postgres.Options = apiPoolOptions(postgresEnv())
  await withPools(5, async (sql, setup) => {
    await setup`CREATE TABLE lock_probe (id int PRIMARY KEY, writes int NOT NULL)`
    await setup`INSERT INTO lock_probe VALUES (1, 0), (2, 0)`
    const write = () =>
      sql.begin(async (tx) => {
        await tx`UPDATE lock_probe SET writes = writes + 1 WHERE id = 1`
        await tx`UPDATE lock_probe SET writes = writes + 1 WHERE id = 2`
      })
    const writes = async () =>
      (await setup`SELECT writes FROM lock_probe ORDER BY id`).map((row) => row.writes)
    const [before] = await sql`SELECT pg_backend_pid() AS pid`
    await setup.begin(async (tx) => {
      await tx`SELECT FROM lock_probe WHERE id = 2 FOR UPDATE`
      await expect(deadline(write(), 8000)).rejects.toMatchObject({
        code: "QUERY_TIMEOUT",
        cause: { code: "57014" },
      })
      const [after] = await deadline(sql`SELECT pg_backend_pid() AS pid`, 3000)
      expect(after.pid).toBe(before.pid)
      expect(await writes()).toEqual([0, 0])
    })
    await write()
    expect(await writes()).toEqual([1, 1])
  }, options.query_timeout && 1)
})

Deno.test("a password change finishes on a pool of one connection", async () => {
  await withPools(5, async (sql) => {
    const visitor = browser(await buildApp(sql))
    await account(visitor, "grace@example.com")

    const changed = await visitor.post("/auth/password/change", {
      password: PASSWORD,
      newPassword: "An0ther-passw0rd!",
    })

    expect(changed.status).toBe(200)
    expect(await changed.json()).toMatchObject({ success: true })
    // The change gave this browser its new session.
    expect((await methodsOf(visitor)).map((method) => method.kind)).toEqual(["password"])
  })
})

Deno.test("a confirmed provider sign-up finishes on a pool of one connection", async () => {
  await withPools(5, async (sql) => {
    const visitor = browser(await buildApp(sql))
    expect(await visitor.throughGoogle()).toBe("/sign-up/confirm")

    const confirmed = await visitor.post("/auth/sign-up/confirm")

    // 201, not 202: a new account owes no second factor.
    expect(confirmed.status).toBe(201)
    expect((await methodsOf(visitor)).map((method) => method.kind)).toEqual(["google"])
  })
})

Deno.test("connecting a provider finishes on a pool of one connection", async () => {
  await withPools(5, async (sql) => {
    const visitor = browser(await buildApp(sql))
    await account(visitor, "grace@example.com")

    await connectGoogle(visitor)

    expect((await methodsOf(visitor)).map((method) => method.kind).toSorted())
      .toEqual(["google", "password"])
  })
})

// https://github.com/spy4x/seed/issues/2712
Deno.test("linking a provider holds no connection while the provider answers", async () => {
  await withPools(0.5, async (sql, setup) => {
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const oauthFetch = async (request: Request): Promise<Response> => {
      if (request.url.split("?")[0] === GOOGLE_TOKEN_ENDPOINT) {
        started.resolve()
        await release.promise
      }
      return await fakeGoogle(request)
    }
    const visitor = browser(await buildApp(sql, "open", undefined, oauthFetch))
    const userId = await account(visitor, "grace@example.com")
    const link = await visitor.post("/auth/methods/google/link", { password: PASSWORD })
    expect(link.status).toBe(200)
    const state = new URL((await link.json()).url).searchParams.get("state")

    const pending = visitor.get(`/auth/google/callback?code=ada&state=${state}`)
    let methods: Response
    let back: Response
    try {
      await deadline(started.promise, 5000)
      methods = await visitor.get("/auth/methods")
    } finally {
      release.resolve()
      back = await pending
    }

    expect(methods.status).toBe(200)
    expect((back.headers.get("location") ?? "").replace(ORIGIN, ""))
      .toBe("/profile/security?oauth=linked")
    expect(await linkedRows(setup, userId)).toEqual({
      keys: ["oauth:google", "password"],
      audits: [[AuthAuditEventType.SIGN_IN_METHOD_LINKED, "oauth:google"]],
      changes: [[AuthAuditEventType.SIGN_IN_METHOD_LINKED, "oauth:google"]],
      mails: [SIGN_IN_METHOD_MAIL_JOB],
    })
  })
})

// https://github.com/spy4x/seed/issues/2712
Deno.test("a session ended while the provider answers rolls back the link, audit row and mail", async () => {
  await withPools(0.5, async (sql, setup) => {
    const started = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    const oauthFetch = async (request: Request): Promise<Response> => {
      if (request.url.split("?")[0] === GOOGLE_TOKEN_ENDPOINT) {
        started.resolve()
        await release.promise
      }
      return await fakeGoogle(request)
    }
    const visitor = browser(await buildApp(sql, "open", undefined, oauthFetch))
    const userId = await account(visitor, "grace@example.com")
    const link = await visitor.post("/auth/methods/google/link", { password: PASSWORD })
    expect(link.status).toBe(200)
    const state = new URL((await link.json()).url).searchParams.get("state")

    const pending = visitor.get(`/auth/google/callback?code=ada&state=${state}`)
    let back: Response
    try {
      await deadline(started.promise, 5000)
      await setup`UPDATE auth_sessions SET status = ${SessionStatus.SignedOut}
        WHERE user_id = ${userId}`
    } finally {
      release.resolve()
      back = await pending
    }

    expect((back.headers.get("location") ?? "").replace(ORIGIN, ""))
      .toBe("/profile/security?oauth=failed")
    expect(await linkedRows(setup, userId)).toEqual({
      keys: ["password"],
      audits: [],
      changes: [],
      mails: [],
    })
  })
})

// https://github.com/spy4x/seed/issues/2712
Deno.test("a failed mail enqueue while linking rolls back the key and audit row", async () => {
  await withPools(0.5, async (sql, setup) => {
    const visitor = browser(await buildApp(sql))
    const userId = await account(visitor, "grace@example.com")
    await setup`ALTER TABLE outbox_events ADD CONSTRAINT refuse_job CHECK (false) NOT VALID`

    const location = await connectGoogle(visitor)

    expect(location).toBe("/sign-in?oauth=failed")
    expect(await linkedRows(setup, userId)).toEqual({
      keys: ["password"],
      audits: [],
      changes: [],
      mails: [],
    })
  })
})

Deno.test("disconnecting a provider finishes on a pool of one connection", async () => {
  await withPools(5, async (sql) => {
    const visitor = browser(await buildApp(sql))
    await account(visitor, "grace@example.com")
    await connectGoogle(visitor)
    const google = (await methodsOf(visitor)).find((method) => method.kind === "google")!

    const removed = await visitor.delete(`/auth/methods/${google.id}`, { password: PASSWORD })

    expect(removed.status).toBe(200)
    expect((await methodsOf(visitor)).map((method) => method.kind)).toEqual(["password"])
  })
})

Deno.test("a provider sign-up by invitation reads the group's plan on a pool of one connection", async () => {
  await withPools(5, async (sql, setup) => {
    const app = await buildApp(sql, "invite")
    const owner = await account(browser(app), "owner@example.com")
    const { token, groupId } = await invitationFor(setup, owner, ADA.email)
    const visitor = browser(app)
    expect(await visitor.throughGoogle()).toBe("/sign-up/confirm")

    const confirmed = await visitor.post("/auth/sign-up/confirm", { invitation: token })

    expect(confirmed.status).toBe(201)
    expect(await membersOf(setup, groupId)).toBe(2)
  })
})

Deno.test("a password sign-up by invitation reads the group's plan on a pool of one connection", async () => {
  await withPools(5, async (sql, setup) => {
    const app = await buildApp(sql, "invite")
    const owner = await account(browser(app), "owner@example.com")
    const { token, groupId } = await invitationFor(setup, owner, ADA.email)
    const visitor = browser(app)
    const asked = await visitor.post("/auth/password/sign-up", {
      email: ADA.email,
      password: PASSWORD,
      invitation: token,
      ...EMPTY_HONEYPOT,
    })
    expect(asked.status).toBe(200)

    const verified = await visitor.post("/auth/password/sign-up/verify", {
      code: await mailedCode(setup, ADA.email),
      invitation: token,
    })

    expect(verified.status).toBe(200)
    expect(await membersOf(setup, groupId)).toBe(2)
  })
})

Deno.test("twenty password changes at once by one account all get an answer", async () => {
  // Longer than the other tests: here a request also waits for the changes before it.
  await withPools(15, async (sql) => {
    // Each password check holds the only connection. Use the hasher's minimum work factor
    // so the queue tests connection use even on a busy worker.
    const hasher = createPasswordHasher({ pepper: PEPPER, iterations: 100_000 })
    const app = await buildApp(sql, "open", hasher)
    const visitor = browser(app)
    await account(visitor, "grace@example.com")

    const answers = await Promise.all(
      Array.from({ length: 20 }, (_, index) =>
        visitor.post("/auth/password/change", {
          password: PASSWORD,
          newPassword: `An0ther-passw0rd-${index}`,
        })),
    )

    const statuses = answers.map((answer) => answer.status)
    expect(statuses.filter((status) => status === 200)).toHaveLength(1)
    // A wrong current password, an ended session, or too many checks at once.
    expect(statuses.filter((status) => ![200, 400, 401, 429].includes(status))).toEqual([])
    expect(app.errors).toEqual([])
  })
})

Deno.test("a request that waits too long for a connection answers 500 and logs one error", async () => {
  await withPools(0.5, async (sql) => {
    const app = await buildApp(sql)
    const visitor = browser(app)
    await account(visitor, "grace@example.com")
    const held = await sql.reserve()
    try {
      await expect(app.db.begin(() => Promise.resolve())).rejects.toMatchObject({
        code: "QUEUE_TIMEOUT",
      })
      const requests = [
        () =>
          browser(app).post("/auth/password/check", {
            login: "grace@example.com",
            password: PASSWORD,
          }),
        () =>
          visitor.post("/auth/password/change", {
            password: PASSWORD,
            newPassword: "An0ther-passw0rd!",
          }),
      ]
      for (const request of requests) {
        app.errors.length = 0
        const response = await request()
        expect(response.status).toBe(500)
        expect((await apiError(response)).code).toBe("internal")
        expect(app.errors).toHaveLength(1)
        expect(app.errors[0]).toContain("for a connection")
      }
    } finally {
      held.release()
    }
    // The connection is free again, and so is the app.
    expect((await methodsOf(visitor)).map((method) => method.kind)).toEqual(["password"])
  })
})
