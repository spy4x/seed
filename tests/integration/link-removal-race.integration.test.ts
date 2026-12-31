/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import type { SignInMethodsResponse } from "@domain/identity"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  GITHUB_EMAILS_ENDPOINT,
  GITHUB_TOKEN_ENDPOINT,
  GITHUB_USER_ENDPOINT,
} from "@spy4x/server/auth/oauth-github"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import {
  createTelegramAccounts,
  createTelegramLinkService,
} from "../../apps/api/services/telegram.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createPasskeyRoute } from "../../apps/api/routes/auth-passkeys.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { issuePasswordReset } from "../../libs/server/auth/password-reset.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import { inTurn } from "./in-turn.ts"
import { memoryFlowKv } from "./memory-flow-kv.ts"
import { SoftPasskey } from "./soft-authenticator.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"
import { waitUntilBlockedBy } from "./wait-until-blocked.ts"

/**
 * A person links a way in while "Remove all" (the review after a password reset) or an unlink on
 * the profile holds their account's row, and the other way round. Whichever comes first,
 * both finish or the link asks to be tried again, and the profile lists exactly what stands. Real
 * routes and sign-in against a real Postgres; GitHub is a fake `fetch`.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = `integration-test-only-pepper-0123456789`
const COOKIE_SECRET = `integration-test-only-cookie-secret-0123456789`
const PASSWORD = `Passw0rd!`
const ORIGIN = `https://app.example.test`
const ADA = `ada@example.com`
/** The address of the linked Google account, and of the GitHub account being linked. */
const SHARED = `ada@work.example`
const CHAT = 7_001

const pass = (_c: unknown, next: () => Promise<void>) => next()

/** GitHub as it answers for one person, whose verified address is {@link SHARED}. */
function fakeGitHub(request: Request): Promise<Response> {
  const answers: Record<string, unknown> = {
    [GITHUB_TOKEN_ENDPOINT]: { access_token: `ada`, token_type: `bearer` },
    [GITHUB_USER_ENDPOINT]: { id: 1001, name: `Ada` },
    [GITHUB_EMAILS_ENDPOINT]: [{ email: SHARED, primary: true, verified: true }],
  }
  const body = answers[request.url.split(`?`)[0]]
  if (!body) throw new Error(`the test reached for the network: ${request.url}`)
  return Promise.resolve(Response.json(body))
}

/**
 * Ada, back after a password reset: signed in with the password, with a Google account linked
 * before the reset that proves {@link SHARED}, which the review lists.
 */
async function withAda(
  body: (ada: Awaited<ReturnType<typeof signedInAda>>) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `link_removal_race_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    connection: { application_name: database },
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    await body(await signedInAda(sql))
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

async function signedInAda(sql: postgres.Sql) {
  const db = new AppDbBase({ sql })
  const credentials = { clientId: `test-client-id`, clientSecret: `test-client-secret` }
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: `example.test`,
    oauth: {
      providers: enabledOAuthProviders({ google: credentials, github: credentials }),
      origin: ORIGIN,
      fetch: fakeGitHub,
    },
    passkeys: {
      rp: { id: new URL(ORIGIN).hostname, name: `Example`, origins: [ORIGIN] },
      kv: memoryFlowKv(),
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
      emit: () => {},
      mutationGuards,
      rateLimits,
      origin: ORIGIN,
      logError: () => {},
      appHandOff: memoryAppHandOff(),
    }),
  )
  app.post(`/password/sign-up`, async (c) => c.json((await signIn.signUp(c, ADA, PASSWORD))!.user))
  app.post(
    `/password/sign-in`,
    async (c) => c.json((await signIn.signIn(c, ADA, PASSWORD))!.user),
  )

  const cookies = new Map<string, string>()
  async function send(method: string, path: string, body?: unknown): Promise<Response> {
    const response = await app.request(`http://local${path}`, {
      method,
      headers: {
        "content-type": `application/json`,
        origin: ORIGIN,
        "sec-fetch-site": `same-origin`,
        "x-real-ip": `203.0.113.42`,
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join(`; `),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(`;`)[0]
      cookies.set(pair.slice(0, pair.indexOf(`=`)), pair.slice(pair.indexOf(`=`) + 1))
    }
    return response
  }

  const { id } = await (await send(`POST`, `/password/sign-up`)).json()
  const [password] = await db.authStore.listKeys(id)
  await db.authStore.proveKey(password.id, new Date())
  const google = await db.authStore.addKey(id, {
    method: `oauth:google`,
    subject: `google-ada`,
    email: SHARED,
    secret: null,
    provenAt: new Date(),
  })
  const issued = await issuePasswordReset(db.authStore, ADA)
  expect(await signIn.resetPassword(ADA, issued!.code, PASSWORD)).toBe(true)
  expect((await send(`POST`, `/password/sign-in`)).status).toBe(200)
  // Seen just now, so no request below waits for the person's row only to note the visit.
  await sql`UPDATE users SET last_seen_at = now() WHERE id = ${id}`

  const accounts = createTelegramAccounts({ db, botUsername: `seed_bot` })
  return {
    sql,
    id,
    db,
    signIn,
    chats: createTelegramLinkService({ db }),
    telegramCode: async () => (await accounts.issueCode(id))!.code,
    get: (path: string) => send(`GET`, path),
    post: (path: string, body: unknown) => send(`POST`, path, body),
    removeAll: () => send(`POST`, `/auth/methods/review`, { answer: `remove`, password: PASSWORD }),
    unlinkGoogle: () => send(`DELETE`, `/auth/methods/${google.id}`, { password: PASSWORD }),
    /** What the profile lists, and the Telegram chat it shows, by kind. */
    async profile(): Promise<string[]> {
      const { methods }: SignInMethodsResponse = await (await send(`GET`, `/auth/methods`)).json()
      const chat = await accounts.status(id)
      return [...methods.map(({ kind }) => kind), ...(chat.linkedAt ? [`telegram`] : [])]
    },
  }
}

type Ada = Awaited<ReturnType<typeof signedInAda>>

/** Each way to link: `ready` does all but the last step, and the step says how it ended. */
const LINKS: Record<string, (ada: Ada) => Promise<() => Promise<string>>> = {
  github: async (ada) => {
    const started = await ada.post(`/auth/methods/github/link`, { password: PASSWORD })
    const state = new URL((await started.json()).url).searchParams.get(`state`)
    return async () => {
      const response = await ada.get(`/auth/github/callback?code=ada&state=${state}`)
      return response.headers.get(`location`) ?? String(response.status)
    }
  },
  passkey: async (ada) => {
    const options = await ada.post(`/auth/passkeys/add/options`, { password: PASSWORD })
    const passkey = await new SoftPasskey(ORIGIN).create(await options.json())
    return async () => String((await ada.post(`/auth/passkeys`, passkey)).status)
  },
  telegram: async (ada) => {
    const { token } = (await ada.chats.prepare(await ada.telegramCode(), CHAT))!
    return () => ada.chats.link(token, CHAT).catch((error) => String(error))
  },
}

const LINKED = `${ORIGIN}/profile/security?oauth=linked`

/** How the link ends and what the profile lists then. A removal ends every waiting chat link. */
const CASES = [
  { link: `github`, removal: `removeAll`, first: `removal`, ends: LINKED, left: [`github`] },
  { link: `github`, removal: `removeAll`, first: `link`, ends: LINKED, left: [`github`] },
  { link: `github`, removal: `unlinkGoogle`, first: `removal`, ends: LINKED, left: [`github`] },
  { link: `github`, removal: `unlinkGoogle`, first: `link`, ends: LINKED, left: [`github`] },
  { link: `passkey`, removal: `removeAll`, first: `removal`, ends: `201`, left: [`passkey`] },
  { link: `passkey`, removal: `removeAll`, first: `link`, ends: `201`, left: [`passkey`] },
  { link: `passkey`, removal: `unlinkGoogle`, first: `removal`, ends: `201`, left: [`passkey`] },
  { link: `passkey`, removal: `unlinkGoogle`, first: `link`, ends: `201`, left: [`passkey`] },
  { link: `telegram`, removal: `removeAll`, first: `removal`, ends: `stale`, left: [] },
  { link: `telegram`, removal: `removeAll`, first: `link`, ends: `linked`, left: [] },
  { link: `telegram`, removal: `unlinkGoogle`, first: `removal`, ends: `stale`, left: [] },
  { link: `telegram`, removal: `unlinkGoogle`, first: `link`, ends: `linked`, left: [`telegram`] },
] as const

for (const { link, removal, first, ends, left } of CASES) {
  Deno.test(`linking ${link} against ${removal}, ${first} first: both finish and the profile shows what stands`, async () => {
    await withAda(async (ada) => {
      const linking = await LINKS[link](ada)
      const removing = async () => String((await ada[removal]()).status)
      const answers = first === `removal`
        ? await inTurn(ada.sql, ada.id, removing, linking)
        : (await inTurn(ada.sql, ada.id, linking, removing)).reverse()
      const profile = await ada.profile()
      expect({ answers, profile }).toEqual({
        answers: [`200`, ends],
        profile: [`password`, ...left],
      })
    })
  })
}

Deno.test(`linking github against a reset that claims the same address, link first: both finish and the reset removes the link`, async () => {
  await withAda(async (ada) => {
    const linking = await LINKS.github(ada)
    // The password now claims the GitHub account's address, which nobody has proven.
    expect((await ada.unlinkGoogle()).status).toBe(200)
    await ada.sql`
      UPDATE auth_keys SET subject = ${SHARED}, email = ${SHARED}, proven_at = NULL
      WHERE user_id = ${ada.id}
    `
    const { code } = (await issuePasswordReset(ada.db.authStore, SHARED))!
    const resetting = () => ada.signIn.resetPassword(SHARED, code, PASSWORD)

    expect(await inTurn(ada.sql, ada.id, linking, resetting)).toEqual([LINKED, true])
    expect((await ada.db.authStore.listKeys(ada.id)).map(({ method }) => method))
      .toEqual([PASSWORD_METHOD])
  })
})

for (const removal of [`removeAll`, `unlinkGoogle`] as const) {
  Deno.test(`a Telegram code turned into a Link button during ${removal} links nothing after it`, async () => {
    await withAda(async (ada) => {
      const code = await ada.telegramCode()
      let removed!: Promise<Response>
      const access = Object.getOwnPropertyDescriptor(AppDbBase.prototype, `telegram`)!.get!
      Object.defineProperty(ada.db, `telegram`, {
        configurable: true,
        get(this: AppDbBase) {
          const { sql } = this
          const real: AppDbBase[`telegram`] = access.call(this)
          return {
            ...real,
            // The code is spent and the button not made yet: the removal starts here.
            describe: async (userId: number) => {
              const [{ pid }] = await sql<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`
              removed = ada[removal]()
              await waitUntilBlockedBy(ada.sql, pid, removed)
              return await real.describe(userId)
            },
          }
        },
      })
      const { token } = (await ada.chats.prepare(code, CHAT))!
      expect((await removed).status).toBe(200)

      expect(await ada.chats.link(token, CHAT)).toBe(`stale`)
      expect(await ada.profile()).toEqual([`password`])
    })
  })
}
