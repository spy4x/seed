/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono, type MiddlewareHandler } from "hono"
import postgres from "postgres"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher } from "@spy4x/server/sign-in"
import { GOOGLE_TOKEN_ENDPOINT, GOOGLE_USERINFO_ENDPOINT } from "@spy4x/server/auth/oauth-google"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailMessage } from "@spy4x/email/message"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { sha256Hex } from "@spy4x/platform/tokens"
import { ReferralStatus } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { recordReferral, referralCodeOf } from "@server/billing/referrals.ts"
import { readAdminGroup } from "@server/groups/admin-groups.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import {
  createPasswordFingerprint,
  createSignInDevice,
} from "../../apps/api/services/sign-in-device.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import type { AuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import type { SignUpMode } from "../../apps/api/services/sign-up-gate.ts"
import { createOutboxProcessor } from "../../libs/server/jobs/wiring.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * Sign-ups through a referral link, through the real auth routes and sign-in against a real
 * Postgres with referrals on: each way to make an account records one pending referral on the
 * account's first group, and a code that names no live group, or an account that already exists,
 * records none and changes no answer. Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe
 * in docs/handoff.md); it fails when they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "the-owner's-own-password"
const WEB_APP_URL = "https://app.example.com"
const API = "http://app.example.com/api"
const CODE_LINE = /^([A-Za-z0-9_-]{8})$/m

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `referral_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
const allowed = () => Promise.resolve({ allowed: true, remaining: 1, retryAfterMs: 0 } as never)
const openLimits: AuthRateLimits = {
  strictByIp: passThrough,
  strictByUser: passThrough,
  otpByUser: passThrough,
  guestStart: allowed,
  normal: passThrough,
  thumbnail: passThrough,
  resetByAddress: allowed,
  resetCode: allowed,
  signUpResend: allowed,
  emailCodeByAddress: allowed,
  signUpCode: allowed,
  signInCode: allowed,
  emailChangeByUser: allowed,
  emailChangeByAddress: allowed,
  deviceSignIn: allowed,
}
const openLockout = {
  begin: () => Promise.resolve(0),
  refund: () => Promise.resolve(),
  fail: () => Promise.resolve(),
}

/** Google as a fake `fetch`: the code `ada` trades for Ada's verified profile. */
function fakeGoogle(request: Request): Promise<Response> {
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })
  const url = request.url.split("?")[0]
  if (url === GOOGLE_TOKEN_ENDPOINT) {
    return Promise.resolve(json({ access_token: "ada", token_type: "bearer" }))
  }
  if (url === GOOGLE_USERINFO_ENDPOINT) {
    return Promise.resolve(json({
      sub: "google-ada",
      email: "ada@example.com",
      email_verified: true,
      name: "Ada Lovelace",
    }))
  }
  throw new Error(`the test reached for the network: ${request.url}`)
}

interface Answer {
  status: number
  location: string | null
  body: Record<string, unknown>
}

interface Browser {
  call(method: string, path: string, body?: unknown): Promise<Answer>
}

interface Fixture {
  sql: postgres.Sql
  browser(): Browser
  /** Runs the worker once and answers the code of the newest mail to `email`. */
  mailedCode(email: string): Promise<string>
  /** An account that signs in with `email` and the password, its address proven. */
  account(email: string): Promise<number>
  /** A group of a new owner, with its referral code. */
  referrer(): Promise<{ groupId: string; code: string }>
}

/**
 * The auth and provider routes as `index.ts` mounts them, with referrals on unless `referrals` is
 * false. `signUp` is `SIGN_UP`; only `invite` joins an invitation's group at sign-up.
 */
async function withFixture(
  body: (fixture: Fixture) => Promise<void>,
  signUp: SignUpMode = "open",
  referrals = true,
): Promise<void> {
  await withSchema(async (sql) => {
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
      signUp,
      invitationPlan: () => Promise.resolve({ maxMembers: null, memberRoles: true }),
      referrals,
      oauth: {
        providers: enabledOAuthProviders({
          google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
        }),
        origin: WEB_APP_URL,
        fetch: fakeGoogle,
        clock: { now: () => Date.now() },
      },
    })
    const mutationGuards = createMutationGuards(WEB_APP_URL)
    const app = new Hono<APIContext>().basePath("/api")
    app.use("*", async (c, next) => {
      c.set("requestId", uuidV7())
      await next()
    })
    app.use("*", signIn.auth.parseAuth)
    app.route(
      "/auth",
      createOAuthRoute({
        appHandOff: memoryAppHandOff(),
        signIn,
        emit: () => {},
        mutationGuards,
        rateLimits: openLimits,
        origin: WEB_APP_URL,
        logError: () => {},
      }),
    )
    app.route(
      "/auth",
      createAuthRoute({
        botCheck: BOT_CHECK_OFF,
        signIn,
        emit: () => {},
        mutationGuards,
        rateLimits: openLimits,
        totpFailures: openLockout,
        passwordFailures: openLockout,
        signInDevice: createSignInDevice({
          cookieSecret: COOKIE_SECRET,
          secureCookie: false,
          passwordFingerprint: createPasswordFingerprint(sql),
        }),
        emailCodeFailures: openLockout,
        requestEmailCode: () => Promise.resolve(),
      }),
    )
    const sent: EmailMessage[] = []
    const sender = {
      send: (message: EmailMessage) => (
        sent.push(message), Promise.resolve({ ok: true as const, id: String(sent.length) })
      ),
    } as unknown as EmailSender
    const store = createPostgresAuthStore(sql)
    const processor = createOutboxProcessor(sql, {
      store,
      sender,
      brand: { webAppUrl: WEB_APP_URL },
      log: () => {},
    })
    let ip = 0
    const account = async (email: string) => {
      const { user } = await store.createUserWithKey({
        method: PASSWORD_METHOD,
        subject: email,
        email,
        secret: await createPasswordHasher({ pepper: PEPPER }).hash(PASSWORD),
        provenAt: new Date(),
      })
      await sql`INSERT INTO users (id, first_name, last_name, mfa, role) VALUES (${user.id}, '', '', 1, 1)`
      return user.id
    }
    await body({
      sql,
      account,
      browser() {
        const cookies = new Map<string, string>()
        const own = `198.51.100.${++ip}`
        return {
          async call(method, path, payload) {
            const headers = new Headers({
              "content-type": "application/json",
              origin: WEB_APP_URL,
              "sec-fetch-site": "same-origin",
              "x-real-ip": own,
            })
            if (cookies.size) {
              headers.set(
                "cookie",
                [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
              )
            }
            const response = await app.request(`${API}${path}`, {
              method,
              headers,
              body: payload === undefined ? undefined : JSON.stringify(payload),
            })
            for (const line of response.headers.getSetCookie()) {
              const [pair] = line.split(";")
              const name = pair.slice(0, pair.indexOf("="))
              const value = pair.slice(pair.indexOf("=") + 1)
              if (value === "" || /max-age=0/i.test(line)) cookies.delete(name)
              else cookies.set(name, value)
            }
            const text = await response.text()
            let parsed: Record<string, unknown> = {}
            try {
              parsed = text ? JSON.parse(text) : {}
            } catch (_notJson) {
              parsed = {}
            }
            return {
              status: response.status,
              location: response.headers.get("location"),
              body: parsed,
            }
          },
        }
      },
      async mailedCode(email) {
        await processor.drainOnce()
        const code = sent.findLast((mail) => mail.to === email)?.text?.match(CODE_LINE)?.[1]
        if (!code) throw new Error(`no code mail to ${email}`)
        return code
      },
      async referrer() {
        const owner = await account(`owner-${uuidV7()}@example.com`)
        const groupId = uuidV7()
        await new PostgresGroupRepository(sql).ensureFirst({ id: groupId, name: "Acme" }, owner)
        return { groupId, code: await referralCodeOf(sql, groupId) }
      },
    })
  })
}

/** Every referral, as the referring group, the referred group's owner and the status. */
async function referralsOf(sql: postgres.Sql) {
  return [
    ...await sql<{ referrer: string; owner: number; status: number }[]>`
      SELECT r.referrer_group_id AS referrer, g.owner_user_id AS owner, r.status
      FROM referrals r JOIN groups g ON g.id = r.referred_group_id
      ORDER BY r.created_at`,
  ]
}

/** The id of the account that signs in with `email`. */
async function userOf(sql: postgres.Sql, email: string): Promise<number> {
  const [row] = await sql<{ userId: number }[]>`
    SELECT user_id FROM auth_email_owners WHERE email = ${email}`
  return row.userId
}

/** Signs `email` up with a password and the mailed code, sending `extra` with the code. */
async function passwordSignUp(
  fixture: Fixture,
  email: string,
  extra: Record<string, unknown>,
): Promise<Answer> {
  const person = fixture.browser()
  const asked = await person.call("POST", "/auth/password/sign-up", {
    email,
    password: PASSWORD,
    ...extra,
    [HONEYPOT_FIELD_NAME]: "",
  })
  expect(asked.status).toBe(200)
  const code = await fixture.mailedCode(email)
  return await person.call("POST", "/auth/password/sign-up/verify", { code, ...extra })
}

Deno.test("a sign-up through each way records one pending referral on the account's first group", async () => {
  await withFixture(async (fixture) => {
    const { groupId, code } = await fixture.referrer()

    // A password and the mailed sign-up code.
    expect((await passwordSignUp(fixture, "eve@example.com", { referral: code })).status).toBe(200)
    // A sign-in code for an address no account uses, which makes the account.
    const coder = fixture.browser()
    await coder.call("POST", "/auth/code", { email: "bob@example.com", [HONEYPOT_FIELD_NAME]: "" })
    const verified = await coder.call("POST", "/auth/code/verify", {
      code: await fixture.mailedCode("bob@example.com"),
      referral: code,
    })
    expect(verified.status).toBe(200)
    // A provider's sign-up, confirmed.
    const visitor = fixture.browser()
    const state = new URL((await visitor.call("GET", "/auth/google/start")).location!)
      .searchParams.get("state")
    await visitor.call("GET", `/auth/google/callback?code=ada&state=${state}`)
    expect((await visitor.call("POST", "/auth/sign-up/confirm", { referral: code })).status)
      .toBe(201)

    const owners = await Promise.all(
      ["eve@example.com", "bob@example.com", "ada@example.com"].map((email) =>
        userOf(fixture.sql, email)
      ),
    )
    expect(await referralsOf(fixture.sql)).toEqual(
      owners.map((owner) => ({ referrer: groupId, owner, status: ReferralStatus.Pending })),
    )
  })
})

Deno.test("with referrals off a sign-up through a link records nothing", async () => {
  await withFixture(
    async (fixture) => {
      const { code } = await fixture.referrer()

      const answer = await passwordSignUp(fixture, "eve@example.com", { referral: code })

      expect(answer.status).toBe(200)
      expect(await referralsOf(fixture.sql)).toEqual([])
    },
    "open",
    false,
  )
})

Deno.test("a code that names no live group records nothing and the sign-up answers the same", async () => {
  await withFixture(async (fixture) => {
    const gone = await fixture.referrer()
    await fixture.sql`UPDATE groups SET deleted_at = now() WHERE id = ${gone.groupId}`
    const codes = [uuidV7(), "not-a-code", "", "x".repeat(65), gone.code]

    for (const [index, referral] of codes.entries()) {
      const answer = await passwordSignUp(fixture, `p${index}@example.com`, { referral })
      expect({ referral, status: answer.status }).toEqual({ referral, status: 200 })
    }

    expect(await referralsOf(fixture.sql)).toEqual([])
    const [{ users }] = await fixture.sql`SELECT count(*)::int AS users FROM users`
    // The deleted group's owner, and the five who signed up.
    expect(users).toBe(1 + codes.length)
  })
})

Deno.test("an account that already exists signs in with a code and a referral, and nothing is recorded", async () => {
  await withFixture(async (fixture) => {
    const { code } = await fixture.referrer()
    const userId = await fixture.account("ann@example.com")
    await new PostgresGroupRepository(fixture.sql).ensureFirst(
      { id: uuidV7(), name: "Home" },
      userId,
    )
    const person = fixture.browser()
    await person.call("POST", "/auth/code", { email: "ann@example.com", [HONEYPOT_FIELD_NAME]: "" })

    const verified = await person.call("POST", "/auth/code/verify", {
      code: await fixture.mailedCode("ann@example.com"),
      referral: code,
    })

    expect(verified.status).toBe(200)
    expect(await referralsOf(fixture.sql)).toEqual([])
  })
})

Deno.test("an invitation and a referral together: the account joins the group, the referral is on its own first group", async () => {
  await withFixture(async (fixture) => {
    const referrer = await fixture.referrer()
    const host = await fixture.referrer()
    const token = newInvitationToken()
    const owner = (await fixture.sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${host.groupId}`)[0].ownerUserId
    await new PostgresInvitationRepository(fixture.sql).create(
      {
        groupId: host.groupId,
        role: GroupRole.VIEWER,
        expiresInDays: 7,
        maxUses: 1,
        email: null,
        tokenHash: await sha256Hex(token),
      },
      owner,
      { maxMembers: null, memberRoles: true },
    )

    const answer = await passwordSignUp(fixture, "eve@example.com", {
      invitation: token,
      referral: referrer.code,
    })

    expect(answer.status).toBe(200)
    const eve = await userOf(fixture.sql, "eve@example.com")
    const groups = await fixture.sql<{ groupId: string }[]>`
      SELECT group_id FROM group_members WHERE user_id = ${eve}`
    expect(groups.map((row) => row.groupId)).toContain(host.groupId)
    const referrals = await fixture.sql<{ referrer: string; referred: string }[]>`
      SELECT referrer_group_id AS referrer, referred_group_id AS referred FROM referrals`
    expect(referrals.length).toBe(1)
    expect(referrals[0].referrer).toBe(referrer.groupId)
    const [own] = await fixture.sql<{ ownerUserId: number }[]>`
      SELECT owner_user_id FROM groups WHERE id = ${referrals[0].referred}`
    expect(own.ownerUserId).toBe(eve)
  }, "invite")
})

Deno.test("operators see both ends of a referral before either group subscribes", async () => {
  await withFixture(async (fixture) => {
    const from = await fixture.referrer()
    const signup = await passwordSignUp(fixture, "eve@example.com", { referral: from.code })
    expect(signup.status).toBe(200)
    const [row] = await fixture.sql<{ referredGroupId: string; createdAt: Date }[]>`
      SELECT referred_group_id, created_at FROM referrals`

    const source = await readAdminGroup(fixture.sql, from.groupId, 0)
    const target = await readAdminGroup(fixture.sql, row.referredGroupId, 0)
    expect(source?.billing).toBeNull()
    expect(target?.billing).toBeNull()
    const pending = { status: ReferralStatus.Pending, createdAt: row.createdAt.toISOString() }
    expect(source?.referrals).toEqual({
      referredBy: null,
      referrals: [{ ...pending, groupId: row.referredGroupId, name: target!.group.name }],
    })
    expect(target?.referrals).toEqual({
      referredBy: { ...pending, groupId: from.groupId, name: source!.group.name },
      referrals: [],
    })
  })
})

Deno.test("a group referred twice keeps its first referral", async () => {
  await withFixture(async (fixture) => {
    const first = await fixture.referrer()
    const second = await fixture.referrer()
    const referred = await fixture.referrer()

    await recordReferral(fixture.sql, first.code, referred.groupId)
    await recordReferral(fixture.sql, second.code, referred.groupId)
    // A group's own link refers nothing.
    await recordReferral(fixture.sql, first.code, first.groupId)

    const rows = await fixture.sql<{ referrer: string }[]>`
      SELECT referrer_group_id AS referrer FROM referrals`
    expect(rows.map((row) => row.referrer)).toEqual([first.groupId])
  })
})

Deno.test("many first reads of a group's referral code at once make one code", async () => {
  await withFixture(async (fixture) => {
    const owner = await fixture.account("own@example.com")
    const groupId = uuidV7()
    await new PostgresGroupRepository(fixture.sql).ensureFirst({ id: groupId, name: "Acme" }, owner)

    const codes = await Promise.all(
      Array.from({ length: 8 }, () => referralCodeOf(fixture.sql, groupId)),
    )

    expect(new Set(codes).size).toBe(1)
    const [{ links }] = await fixture.sql`SELECT count(*)::int AS links FROM referral_links`
    expect(links).toBe(1)
  })
})
