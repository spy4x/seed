/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import {
  AuthAuditEventType,
  type SignInMethodsResponse,
  type SignInReview,
  type User,
} from "@domain/identity"
import type { OAuthFlowKv } from "@spy4x/server/auth/oauth"
import type { RowCache } from "@spy4x/server/db"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import {
  createTelegramAccounts,
  createTelegramLinkService,
} from "../../apps/api/services/telegram.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createPasskeyRoute } from "../../apps/api/routes/auth-passkeys.ts"
import { createTelegramRoute } from "../../apps/api/routes/telegram.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { issuePasswordReset } from "../../libs/server/auth/password-reset.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { notified, subscribeNewest } from "./push-rows.ts"
import { SoftPasskey } from "./soft-authenticator.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * A person reviews their other ways in after a password reset: what the reset marks, what
 * `GET /auth/methods/review` lists, and what each answer changes. Real routes and sign-in against a
 * real Postgres; the passkeys are made in software (`soft-authenticator.ts`).
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = `integration-test-only-pepper-0123456789`
const COOKIE_SECRET = `integration-test-only-cookie-secret-0123456789`
const PASSWORD = `Passw0rd!`
const NEW_PASSWORD = `N3w-Passw0rd`
const ORIGIN = `https://app.example.test`
const ADA = `ada@example.com`

async function withDatabase(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `sign_in_review_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** A KV whose `take` returns and deletes in one step. */
function memoryKv(): OAuthFlowKv {
  const values = new Map<string, string>()
  return {
    set: (key, value) => (values.set(key, value), Promise.resolve()),
    take: (key) => {
      const value = values.get(key) ?? null
      values.delete(key)
      return Promise.resolve(value)
    },
  }
}

const pass = (_c: unknown, next: () => Promise<void>) => next()

/** The real routes and sign-in over `sql`, with the providers named in `on`. */
function buildApp(sql: postgres.Sql, on: (`google` | `github`)[] = [`google`, `github`]) {
  const cachedUsers = new Map<string | number, User>()
  const userCache: RowCache<User> = {
    wrap: async (id, compute) => {
      const row = await compute()
      cachedUsers.set(id, row)
      return row
    },
    set: (id, row) => (cachedUsers.set(id, { ...row }), Promise.resolve()),
    delete: (id) => (cachedUsers.delete(id), Promise.resolve()),
  }
  const db = new AppDbBase({ sql, userCache })
  const signedOut: number[] = []
  const credentials = { clientId: `test-client-id`, clientSecret: `test-client-secret` }
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: `example.test`,
    oauth: {
      providers: enabledOAuthProviders(Object.fromEntries(on.map((id) => [id, credentials]))),
      origin: ORIGIN,
    },
    passkeys: {
      rp: { id: new URL(ORIGIN).hostname, name: `Example`, origins: [ORIGIN] },
      kv: memoryKv(),
      log: () => {},
    },
  })
  const rateLimits = { strictByIp: pass, strictByUser: pass, normal: pass }
  const mutationGuards = createMutationGuards(ORIGIN)
  const app = new Hono<APIContext>()
  app.use(signIn.auth.parseAuth)
  app.route(`/auth`, createPasskeyRoute({ signIn, mutationGuards, rateLimits }))
  app.route(
    `/auth`,
    createOAuthRoute({
      signIn,
      emit: (event) => void signedOut.push(event.data.userId),
      mutationGuards,
      rateLimits,
      origin: ORIGIN,
      logError: () => {},
      appHandOff: memoryAppHandOff(),
    }),
  )
  app.route(
    `/telegram`,
    createTelegramRoute({
      auth: signIn.auth,
      mutationGuards,
      limit: pass,
      codeLimit: pass,
      telegram: createTelegramAccounts({ db, botUsername: `seed_bot` }),
    }),
  )
  app.get(`/me`, signIn.auth.isAuthenticated2FA, (c) => c.json(c.get(`auth`)!.user))
  app.post(`/guest`, async (c) => {
    const started = await signIn.guests.start(c, c.get(`auth`) ?? null)
    return c.json({ id: `signedIn` in started ? started.signedIn.user.id : null })
  })
  app.post(`/password/sign-up`, async (c) => {
    const result = await signIn.signUp(c, (await c.req.json()).email, PASSWORD)
    return result ? c.json(result.user) : c.json({}, 401)
  })
  app.post(`/password/sign-in`, async (c) => {
    const { email, password } = await c.req.json()
    const result = await signIn.signIn(c, email, password)
    return result ? c.json(result.user) : c.json({}, 401)
  })
  const links = createTelegramLinkService({ db })
  return { app, db, sql, signIn, signedOut, cachedUsers, links }
}

type App = ReturnType<typeof buildApp>

/** A browser: it keeps the cookies the app sets and sends them back. */
function browser({ app }: App) {
  const cookies = new Map<string, string>()
  const send = async (method: string, path: string, body?: unknown): Promise<Response> => {
    const response = await app.request(`http://local${path}`, {
      method,
      headers: {
        "content-type": `application/json`,
        origin: ORIGIN,
        "sec-fetch-site": `same-origin`,
        "user-agent": `Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0`,
        "x-real-ip": `203.0.113.42`,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join(`; `),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const [pair, ...attributes] = line.split(`;`)
      const at = pair.indexOf(`=`)
      const gone = attributes.some((entry) => /^\s*max-age=0$/i.test(entry))
      if (gone) cookies.delete(pair.slice(0, at))
      else cookies.set(pair.slice(0, at), pair.slice(at + 1))
    }
    return response
  }
  return {
    get: (path: string) => send(`GET`, path),
    post: (path: string, body: unknown = {}) => send(`POST`, path, body),
    delete: (path: string, body: unknown = {}) => send(`DELETE`, path, body),
  }
}

type Browser = ReturnType<typeof browser>

/** An account whose address is proven, signed in with its password on a new browser. */
async function account(app: App, email = ADA): Promise<{ id: number; visitor: Browser }> {
  const visitor = browser(app)
  const response = await visitor.post(`/password/sign-up`, { email })
  expect(response.status).toBe(200)
  const { id } = await response.json()
  const [key] = await app.db.authStore.listKeys(id)
  await app.db.authStore.proveKey(key.id, new Date())
  return { id, visitor }
}

/** Adds a passkey on `visitor`, proven with `password`, and answers its key id. */
async function addPasskey(
  visitor: Browser,
  passkey: SoftPasskey,
  password = PASSWORD,
): Promise<number> {
  const options = await visitor.post(`/auth/passkeys/add/options`, { password })
  expect(options.status).toBe(200)
  const added = await visitor.post(`/auth/passkeys`, await passkey.create(await options.json()))
  expect(added.status).toBe(201)
  return (await added.json()).keyId
}

/** Signs in with `passkey` on a new browser. */
async function passkeySignIn(app: App, passkey: SoftPasskey): Promise<Browser> {
  const visitor = browser(app)
  const options = await visitor.post(`/auth/passkeys/sign-in/options`)
  const answer = await visitor.post(
    `/auth/passkeys/sign-in`,
    await passkey.get(await options.json()),
  )
  expect(answer.status).toBe(200)
  return visitor
}

async function passwordSignIn(app: App, password: string, email = ADA): Promise<Browser> {
  const visitor = browser(app)
  expect((await visitor.post(`/password/sign-in`, { email, password })).status).toBe(200)
  return visitor
}

/** Links a provider account to `userId` as a finished link leaves it, and answers its key id. */
async function linkProvider(
  { sql }: App,
  userId: number,
  provider: `google` | `github`,
  email: string,
): Promise<number> {
  const [key] = await sql`
    INSERT INTO auth_keys (user_id, method, subject, email)
    VALUES (${userId}, ${`oauth:${provider}`}, ${`${provider}-${userId}`}, ${email})
    RETURNING id`
  return key.id
}

/** A new Telegram link code, as the profile asks for one. */
async function telegramCode(visitor: Browser): Promise<string> {
  const response = await visitor.post(`/telegram/code`)
  expect(response.status).toBe(200)
  return (await response.json()).code
}

/** Links Telegram user `chat` to the person signed in on `visitor`. */
async function linkChat({ links }: App, visitor: Browser, chat: number): Promise<void> {
  const prepared = await links.prepare(await telegramCode(visitor), chat)
  expect(await links.link(prepared!.token, chat)).toBe(`linked`)
}

/** Resets the password of `email` to {@link NEW_PASSWORD}, as the right mailed code allows. */
async function reset(app: App, email = ADA): Promise<void> {
  const issued = await issuePasswordReset(app.db.authStore, email)
  if (!issued) throw new Error(`no reset for ${email}`)
  expect(await app.signIn.resetPassword(email, issued.code, NEW_PASSWORD)).toBe(true)
}

/** What the review lists for the person signed in on `visitor`, or `null` for nothing. */
async function reviewOf(visitor: Browser): Promise<SignInReview | null> {
  const response = await visitor.get(`/auth/methods/review`)
  expect(response.status).toBe(200)
  return (await response.json()).review
}

const answer = (visitor: Browser, choice: string, password: string | undefined = NEW_PASSWORD) =>
  visitor.post(`/auth/methods/review`, { answer: choice, password })

const keyMethods = async (sql: postgres.Sql, userId: number): Promise<string[]> =>
  (await sql`SELECT method FROM auth_keys WHERE user_id = ${userId} ORDER BY id`)
    .map((row) => row.method)

/** What the `SIGN_IN_METHOD_UNLINKED` rows of `userId` name, sorted. */
const unlinkedRows = async (sql: postgres.Sql, userId: number): Promise<string[]> =>
  (await sql`
    SELECT identifier FROM auth_audits
    WHERE user_id = ${userId} AND event_type = ${AuthAuditEventType.SIGN_IN_METHOD_UNLINKED}`)
    .map((row) => row.identifier).sort()

/**
 * Starts `first` and then `second` while another connection holds the row of `userId`, so both have
 * passed their password check and wait for the row before either changes anything, and lets the row
 * go: Postgres hands it to them in the order they came.
 */
async function inTurn<First, Second>(
  sql: postgres.Sql,
  userId: number,
  first: () => Promise<First>,
  second: () => Promise<Second>,
): Promise<[First, Second]> {
  const waiting = async (expected: number) => {
    const deadline = Date.now() + 30_000
    while (Date.now() < deadline) {
      const [{ count }] = await sql`
        SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE datname = current_database() AND cardinality(pg_blocking_pids(pid)) > 0`
      if (count === expected) return
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error(`${expected} requests never waited for the user's row`)
  }
  let both!: Promise<[First, Second]>
  await sql.begin(async (tx) => {
    await tx`SELECT 1 FROM users WHERE id = ${userId} FOR UPDATE`
    const started = first()
    await waiting(1)
    both = Promise.all([started, second()])
    await waiting(2)
  })
  return await both
}

const PASSKEY_ROW = `passkey name=Firefox on Linux`

Deno.test(`a password reset removes no way in and lists them for review, newest first`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    expect(await reviewOf(visitor)).toBeNull()
    const google = await linkProvider(app, id, `google`, `ada@gmail.example`)
    const passkey = new SoftPasskey(ORIGIN)
    const passkeyId = await addPasskey(visitor, passkey)
    const github = await linkProvider(app, id, `github`, `ada@github.example`)
    // Nothing asks for a review until the password is reset.
    expect(await reviewOf(visitor)).toBeNull()

    const before = Date.now()
    await reset(app)

    expect(await keyMethods(sql, id)).toEqual([
      `password`,
      `oauth:google`,
      `passkey`,
      `oauth:github`,
    ])
    const review = await reviewOf(await passkeySignIn(app, passkey))
    expect(Math.abs(Date.parse(review!.resetAt) - before)).toBeLessThan(60_000)
    expect(review!.methods).toEqual([
      {
        id: github,
        kind: `github`,
        email: `ada@github.example`,
        current: false,
        createdAt: expect.any(String),
      },
      {
        id: passkeyId,
        kind: `passkey`,
        email: null,
        current: true,
        createdAt: expect.any(String),
        passkey: {
          name: `Firefox on Linux`,
          createdAt: review!.methods[1].createdAt,
          lastUsedAt: expect.any(String),
        },
      },
      {
        id: google,
        kind: `google`,
        email: `ada@gmail.example`,
        current: false,
        createdAt: expect.any(String),
      },
    ])
  })
})

Deno.test(`every listed sign-in method carries the day it was added`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await sql`UPDATE auth_keys SET created_at = '2026-11-12T08:00:00Z' WHERE user_id = ${id}`
    const { methods }: SignInMethodsResponse = await (await visitor.get(`/auth/methods`)).json()
    expect(methods.map(({ kind, createdAt }) => [kind, createdAt])).toEqual([
      [`password`, `2026-11-12T08:00:00.000Z`],
      [`google`, `2026-11-12T08:00:00.000Z`],
    ])
  })
})

Deno.test(`the time of the reset stays out of the user the app answers and caches`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await reset(app)
    const signedIn = browser(app)
    const response = await signedIn.post(`/password/sign-in`, {
      email: ADA,
      password: NEW_PASSWORD,
    })
    const { db } = app
    const updated = await db.begin((tx) => tx.user.updateOne({ id, data: { firstName: `Ada` } }))
    const cachedInTransaction = app.cachedUsers.get(id)
    const answered: unknown[] = [
      await response.json(),
      await (await signedIn.get(`/me`)).json(),
      updated,
      cachedInTransaction,
      await db.user.updateOne({ id, data: { firstName: `Ada` } }),
      app.cachedUsers.get(id),
      await db.user.findOne({ id, includeDeleted: true }),
      await db.user.findOneCached({ id }),
      app.cachedUsers.get(id),
      (await db.pictures.set(id, null))!.user,
      await db.user.deleteOne({ id }),
      await db.user.undeleteOne({ id }),
    ]
    for (const user of answered) {
      expect(user).toMatchObject({ id })
      expect(Object.keys(user as User)).not.toContain(`signInReviewSince`)
    }
    // The mark itself is there: the review reads it.
    expect(await reviewOf(signedIn)).not.toBeNull()
  })
})

Deno.test(`a way in added after the reset is neither listed nor removed`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id } = await account(app)
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    await addPasskey(signedIn, new SoftPasskey(ORIGIN), NEW_PASSWORD)
    expect((await reviewOf(signedIn))!.methods.map((method) => method.kind)).toEqual([`google`])

    expect((await answer(signedIn, `remove`)).status).toBe(200)

    expect(await keyMethods(sql, id)).toEqual([`password`, `passkey`])
    expect(await reviewOf(signedIn)).toBeNull()

    // A second reset asks again, about what stands now.
    await reset(app)
    const again = await passwordSignIn(app, NEW_PASSWORD)
    expect((await reviewOf(again))!.methods.map((method) => method.kind)).toEqual([`passkey`])
  })
})

Deno.test(`a provider this server has turned off is listed and removed too`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql, [`google`])
    const { id } = await account(app)
    await linkProvider(app, id, `github`, `ada@github.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    expect((await reviewOf(signedIn))!.methods.map((method) => method.kind)).toEqual([`github`])

    expect((await answer(signedIn, `remove`)).status).toBe(200)

    expect(await keyMethods(sql, id)).toEqual([`password`])
    expect(await unlinkedRows(sql, id)).toEqual([`oauth:github`])
  })
})

Deno.test(`nothing is asked about an account with only a password and mailed codes`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id } = await account(app)
    await sql`
      INSERT INTO auth_keys (user_id, method, subject)
      VALUES (${id}, 'email-link', ${`user:${id}`}), (${id}, 'email-code', ${`code:${id}`})`
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    expect(await reviewOf(signedIn)).toBeNull()
    expect((await answer(signedIn, `remove`)).status).toBe(200)
    expect(await keyMethods(sql, id)).toEqual([`password`, `email-link`, `email-code`])
    // Nor does a chat linked later ask anything.
    await linkChat(app, signedIn, 7_001)
    expect(await reviewOf(signedIn)).toBeNull()
  })
})

Deno.test(`both answers are refused without the right password, and change nothing`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkey = new SoftPasskey(ORIGIN)
    await addPasskey(visitor, passkey)
    await reset(app)
    // Signed in with the passkey a moment ago, which other steps accept: here it stands in for
    // nothing.
    const signedIn = await passkeySignIn(app, passkey)
    for (const choice of [`keep`, `remove`]) {
      const missing = await signedIn.post(`/auth/methods/review`, { answer: choice })
      expect(missing.status).toBe(400)
      const wrong = await answer(signedIn, choice, PASSWORD)
      expect(wrong.status).toBe(400)
      expect(await wrong.json()).toMatchObject({ error: { message: `Invalid password` } })
    }
    expect((await answer(signedIn, `later`)).status).toBe(400)
    expect(await keyMethods(sql, id)).toEqual([`password`, `passkey`])
    expect((await reviewOf(signedIn))!.methods).toHaveLength(1)
    expect(app.signedOut).toEqual([])
  })
})

Deno.test(`the review is refused to a browser that is not signed in`, async () => {
  await withDatabase(async (sql) => {
    const visitor = browser(buildApp(sql))
    expect((await visitor.get(`/auth/methods/review`)).status).toBe(401)
    expect((await answer(visitor, `keep`)).status).toBe(401)
  })
})

Deno.test(`a guest has nothing to review and answers nothing`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const visitor = browser(app)
    await visitor.post(`/guest`)
    expect(await reviewOf(visitor)).toBeNull()
    expect((await answer(visitor, `remove`)).status).toBe(400)
  })
})

Deno.test(`keeping all ends the review and leaves every way in`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkey = new SoftPasskey(ORIGIN)
    await addPasskey(visitor, passkey)
    await reset(app)
    const signedIn = await passkeySignIn(app, passkey)

    const kept = await answer(signedIn, `keep`)
    expect(kept.status).toBe(200)
    expect(await kept.json()).toEqual({ signedOut: false })
    expect(await reviewOf(signedIn)).toBeNull()
    for (const choice of [`remove`, `keep`]) {
      const again = await answer(signedIn, choice)
      expect(again.status).toBe(200)
      expect(await again.json()).toEqual({ signedOut: false, alreadyEnded: true })
      expect(await reviewOf(signedIn)).toBeNull()
    }

    expect(await keyMethods(sql, id)).toEqual([`password`, `passkey`])
    expect(await unlinkedRows(sql, id)).toEqual([])
    expect(app.signedOut).toEqual([])
  })
})

Deno.test(`removing all ends their sessions and notifications, and keeps the password's`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkey = new SoftPasskey(ORIGIN)
    await addPasskey(visitor, passkey)
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    const other = await account(app, `eve@example.com`)
    await addPasskey(other.visitor, new SoftPasskey(ORIGIN))
    await linkProvider(app, other.id, `google`, `eve@gmail.example`)
    await reset(app)
    const phone = await passkeySignIn(app, passkey)
    await subscribeNewest(sql, id)
    const laptop = await passwordSignIn(app, NEW_PASSWORD)
    const { deviceId } = await subscribeNewest(sql, id)
    await sql`DELETE FROM sign_in_method_changes`

    const removed = await answer(laptop, `remove`)
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ signedOut: false })

    expect(await keyMethods(sql, id)).toEqual([`password`])
    expect((await phone.get(`/me`)).status).toBe(401)
    expect((await laptop.get(`/me`)).status).toBe(200)
    expect(await notified(sql, id)).toEqual([deviceId])
    expect(await unlinkedRows(sql, id)).toEqual([`oauth:google`, PASSKEY_ROW])
    // Each removal is mailed, as an unlink on the profile is.
    expect(
      (await sql`SELECT method FROM sign_in_method_changes WHERE user_id = ${id}`)
        .map((row) => row.method).sort(),
    ).toEqual([`oauth:google`, `passkey`])
    expect(app.signedOut).toEqual([id])
    expect(await reviewOf(laptop)).toBeNull()
    // Another person's ways in are theirs.
    expect(await keyMethods(sql, other.id)).toEqual([`password`, `passkey`, `oauth:google`])

    for (const choice of [`keep`, `remove`]) {
      const again = await answer(laptop, choice)
      expect(again.status).toBe(200)
      expect(await again.json()).toEqual({ signedOut: false, alreadyEnded: true })
    }
    expect(await unlinkedRows(sql, id)).toHaveLength(2)
    expect(app.signedOut).toEqual([id])
  })
})

Deno.test(`removing the way in this device signed in with signs this device out`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkey = new SoftPasskey(ORIGIN)
    await addPasskey(visitor, passkey)
    await reset(app)
    const phone = await passkeySignIn(app, passkey)

    const removed = await answer(phone, `remove`)
    expect(removed.status).toBe(200)
    expect(await removed.json()).toEqual({ signedOut: true })
    expect(removed.headers.getSetCookie().some((line) => /max-age=0/i.test(line))).toBe(true)

    expect((await phone.get(`/me`)).status).toBe(401)
    expect(await keyMethods(sql, id)).toEqual([`password`])
  })
})

Deno.test(`a removal that fails half-way removes nothing`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    await linkChat(app, signedIn, 7_001)
    // The second method's mail cannot be queued.
    const mail = Object.getOwnPropertyDescriptor(AppDbBase.prototype, `signInMethodMail`)!.get!
    let queued = 0
    Object.defineProperty(app.db, `signInMethodMail`, {
      configurable: true,
      get(this: AppDbBase) {
        const real: AppDbBase[`signInMethodMail`] = mail.call(this)
        return {
          queue: (...change: Parameters<typeof real.queue>) =>
            ++queued === 2 ? Promise.reject(new Error(`no mail queue`)) : real.queue(...change),
        }
      },
    })

    expect((await answer(signedIn, `remove`)).status).toBe(500)

    expect(queued).toBe(2)
    expect(await keyMethods(sql, id))
      .toEqual([`password`, `passkey`, `oauth:google`, `telegram`])
    expect(await unlinkedRows(sql, id)).toEqual([])
    expect((await reviewOf(signedIn))!.methods).toHaveLength(3)
    expect(app.signedOut).toEqual([])
  })
})

Deno.test(`removing all while the profile unlinks one of them removes each once`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkeyId = await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    const [unlinked, removed] = await inTurn(
      sql,
      id,
      () => signedIn.delete(`/auth/methods/${passkeyId}`, { password: NEW_PASSWORD }),
      () => answer(signedIn, `remove`),
    )
    expect(unlinked.status).toBe(200)
    expect(removed.status).toBe(200)
    expect(await keyMethods(sql, id)).toEqual([`password`])
    expect(await unlinkedRows(sql, id)).toEqual([`oauth:google`, PASSKEY_ROW])
  })
})

Deno.test(`an answer that a new reset overtakes changes nothing, so the person is asked again`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await reset(app)
    for (const choice of [`keep`, `remove`]) {
      const signedIn = await passwordSignIn(app, NEW_PASSWORD)
      const [, answered] = await inTurn(sql, id, () => reset(app), () => answer(signedIn, choice))
      expect(answered.status).toBe(409)
      const again = await passwordSignIn(app, NEW_PASSWORD)
      expect((await reviewOf(again))!.methods).toHaveLength(1)
    }
    expect(app.signedOut).toEqual([])
  })
})

Deno.test(`unlinking the last of them on the profile ends the review`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { visitor } = await account(app)
    const passkeyId = await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    expect((await reviewOf(signedIn))!.methods).toHaveLength(1)
    const unlinked = await signedIn.delete(`/auth/methods/${passkeyId}`, { password: NEW_PASSWORD })
    expect(unlinked.status).toBe(200)
    expect(await reviewOf(signedIn)).toBeNull()
  })
})

/** What the review lists for `visitor`, by kind; `undefined` when nothing waits. */
const kindsOf = async (visitor: Browser) =>
  (await reviewOf(visitor))?.methods.map((method) => method.kind)

Deno.test(`a review also lists the Telegram chat linked since the reset, and "remove" ends it with its waiting codes`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id, visitor } = await account(app)
    const passkey = new SoftPasskey(ORIGIN)
    await addPasskey(visitor, passkey)
    await reset(app)
    const phone = await passkeySignIn(app, passkey)
    await linkChat(app, phone, 7_001)
    const button = await app.links.prepare(await telegramCode(phone), 7_002)
    const code = await telegramCode(phone)
    const [chat] = await sql`SELECT id, created_at FROM auth_keys WHERE method = 'telegram'`

    const laptop = await passwordSignIn(app, NEW_PASSWORD)
    const { methods } = (await reviewOf(laptop))!
    expect(methods.map((method) => method.kind)).toEqual([`telegram`, `passkey`])
    expect(methods[0]).toEqual({
      id: chat.id,
      kind: `telegram`,
      current: false,
      createdAt: chat.createdAt.toISOString(),
    })
    expect((await answer(laptop, `remove`)).status).toBe(200)

    expect(await keyMethods(sql, id)).toEqual([`password`])
    expect(await app.links.link(button!.token, 7_002)).toBe(`stale`)
    expect(await app.links.prepare(code, 7_002)).toBeNull()
    const rows = await sql`
      SELECT identifier FROM auth_audits
      WHERE user_id = ${id} AND event_type = ${AuthAuditEventType.TELEGRAM_UNLINKED}`
    expect(rows.map((row) => row.identifier)).toEqual([`sign-in-review telegram:7001`])
  })
})

Deno.test(`"remove" ends a waiting Telegram code while no chat is linked`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id } = await account(app)
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    const code = await telegramCode(signedIn)
    expect((await answer(signedIn, `remove`)).status).toBe(200)
    expect(await app.links.prepare(code, 7_001)).toBeNull()
  })
})

Deno.test(`unlinking a way in on the profile ends a waiting Telegram code`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { visitor } = await account(app)
    const passkeyId = await addPasskey(visitor, new SoftPasskey(ORIGIN))
    const code = await telegramCode(visitor)
    const unlinked = await visitor.delete(`/auth/methods/${passkeyId}`, { password: PASSWORD })
    expect(unlinked.status).toBe(200)
    expect(await app.links.prepare(code, 7_001)).toBeNull()
  })
})

Deno.test(`"keep" leaves the Telegram chat linked and ends the review`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { id } = await account(app)
    await linkProvider(app, id, `google`, `ada@gmail.example`)
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    await linkChat(app, signedIn, 7_001)
    expect((await answer(signedIn, `keep`)).status).toBe(200)
    expect(await keyMethods(sql, id)).toEqual([`password`, `oauth:google`, `telegram`])
    expect(await reviewOf(signedIn)).toBeNull()
  })
})

Deno.test(`the review goes on for the chat alone until it is unlinked, and a later chat starts none`, async () => {
  await withDatabase(async (sql) => {
    const app = buildApp(sql)
    const { visitor } = await account(app)
    const passkeyId = await addPasskey(visitor, new SoftPasskey(ORIGIN))
    await reset(app)
    const signedIn = await passwordSignIn(app, NEW_PASSWORD)
    await linkChat(app, signedIn, 7_001)
    const unlinked = await signedIn.delete(`/auth/methods/${passkeyId}`, { password: NEW_PASSWORD })
    expect(unlinked.status).toBe(200)
    expect(await kindsOf(signedIn)).toEqual([`telegram`])
    // Another chat in its place is still one to review.
    await linkChat(app, signedIn, 7_002)
    expect(await kindsOf(signedIn)).toEqual([`telegram`])

    expect(await (await signedIn.delete(`/telegram`)).json()).toEqual({ unlinked: true })
    expect(await reviewOf(signedIn)).toBeNull()
    await linkChat(app, signedIn, 7_001)
    expect(await reviewOf(signedIn)).toBeNull()
  })
})
