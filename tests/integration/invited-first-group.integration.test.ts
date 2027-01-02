/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { GOOGLE_TOKEN_ENDPOINT, GOOGLE_USERINFO_ENDPOINT } from "@spy4x/server/auth/oauth-google"
import type { EmailSender } from "@spy4x/email/sender"
import type { EmailMessage } from "@spy4x/email/message"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { sha256Hex } from "@spy4x/platform/tokens"
import { GroupRole } from "@domain/groups"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { referralCodeOf } from "@server/billing/referrals.ts"
import { AppDbBase } from "@server/db/db-base.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { enabledOAuthProviders } from "../../apps/api/services/oauth-providers.ts"
import { createOAuthRoute } from "../../apps/api/routes/auth-oauth.ts"
import { createAuthRoute } from "../../apps/api/routes/auth.ts"
import {
  createPasswordFingerprint,
  createSignInDevice,
} from "../../apps/api/services/sign-in-device.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { BOT_CHECK_OFF } from "../../apps/api/_testing/bot-check.ts"
import { MailTransport } from "@server/mail/mail.ts"
import { openLimits, openLockout } from "../../apps/api/_testing/open-limits.ts"
import { memoryAppHandOff } from "./app-hand-off.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import type { SignUpMode } from "../../apps/api/services/sign-up-gate.ts"
import { createOutboxProcessor } from "../../libs/server/jobs/wiring.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The first group of a person who signs up from an invitation link, through the real auth routes
 * against a real Postgres: under a free plan that allows nothing they join the inviting group and
 * get no group of their own, which they could not use; everyone else still gets one. Needs
 * `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md); it fails when they are
 * missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = "integration-test-only-pepper-0123456789"
const COOKIE_SECRET = "integration-test-only-cookie-secret-0123456789"
const PASSWORD = "the-owner's-own-password"
const WEB_APP_URL = "https://app.example.com"
const API = "http://app.example.com/api"
const CODE_LINE = /^([A-Za-z0-9_-]{8})$/m
/** The one address the fake Google knows. */
const ADA = "ada@example.com"

/** Google as a fake `fetch`: any code trades for Ada's verified profile. */
function fakeGoogle(request: Request): Promise<Response> {
  const url = request.url.split("?")[0]
  if (url === GOOGLE_TOKEN_ENDPOINT) {
    return Promise.resolve(Response.json({ access_token: "ada", token_type: "bearer" }))
  }
  if (url === GOOGLE_USERINFO_ENDPOINT) {
    return Promise.resolve(
      Response.json({
        sub: "google-ada",
        email: ADA,
        email_verified: true,
        hd: "example.com",
        name: "Ada",
      }),
    )
  }
  throw new Error(`the test reached for the network: ${request.url}`)
}

interface Answer {
  status: number
  location: string | null
  body: Record<string, unknown>
}

type Call = (method: string, path: string, body?: unknown) => Promise<Answer>

interface Fixture {
  sql: postgres.Sql
  /** A browser of its own, with its own cookies. */
  browser(): Call
  /** Runs the worker once and answers the code of the newest mail to `email`. */
  mailedCode(email: string): Promise<string>
  /** Runs the worker's waiting jobs. */
  work(): Promise<void>
}

interface Setup {
  signUp?: SignUpMode
  /** Billing is on and the free plan allows nothing. */
  allowsNothing?: boolean
  /** The member cap of the inviting group's plan. */
  maxMembers?: number | null
}

/** The auth and provider routes as `index.ts` mounts them, on a fresh database. */
async function withFixture(
  { signUp = "open", allowsNothing = true, maxMembers = null }: Setup,
  body: (fixture: Fixture) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `invited_first_test_${uuidV7().replaceAll("-", "")}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, database)
    const signIn = createSignIn({
      db: new AppDbBase({ sql }),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: "example.test",
      signUp,
      invitationPlan: () => Promise.resolve({ maxMembers, memberRoles: true }),
      freePlanAllowsNothing: allowsNothing,
      referrals: true,
      oauth: {
        providers: enabledOAuthProviders({
          google: { clientId: "test-client-id", clientSecret: "test-client-secret" },
        }),
        origin: WEB_APP_URL,
        fetch: fakeGoogle,
        clock: { now: () => Date.now() },
      },
    })
    const shared = {
      signIn,
      emit: () => {},
      mutationGuards: createMutationGuards(WEB_APP_URL),
      rateLimits: openLimits,
    }
    const app = new Hono<APIContext>().basePath("/api")
    app.use("*", async (c, next) => {
      c.set("requestId", uuidV7())
      await next()
    })
    app.use("*", signIn.auth.parseAuth)
    app.route(
      "/auth",
      createOAuthRoute({
        ...shared,
        appHandOff: memoryAppHandOff(),
        origin: WEB_APP_URL,
        logError: () => {},
      }),
    )
    app.route(
      "/auth",
      createAuthRoute({
        ...shared,
        botCheck: BOT_CHECK_OFF,
        mail: { transport: MailTransport.Console },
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
    const sender: EmailSender = {
      send(message) {
        sent.push(message)
        return Promise.resolve({ ok: true, accepted: [], duplicates: [] })
      },
    }
    const processor = createOutboxProcessor({
      sql,
      mail: {
        store: createPostgresAuthStore(sql),
        sender,
        brand: { webAppUrl: WEB_APP_URL },
        log: () => {},
      },
    })
    let ip = 0
    await body({
      sql,
      async work() {
        expect((await processor.drainOnce()).failed).toBe(0)
      },
      async mailedCode(email) {
        await processor.drainOnce()
        const code = sent.findLast((mail) => mail.to === email)?.text?.match(CODE_LINE)?.[1]
        if (!code) throw new Error(`no code mail to ${email}`)
        return code
      },
      browser() {
        const cookies = new Map<string, string>()
        const own = `198.51.100.${++ip}`
        return async (method, path, payload) => {
          const response = await app.request(`${API}${path}`, {
            method,
            headers: {
              "content-type": "application/json",
              origin: WEB_APP_URL,
              "sec-fetch-site": "same-origin",
              "x-real-ip": own,
              cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
            },
            body: payload === undefined ? undefined : JSON.stringify(payload),
          })
          for (const line of response.headers.getSetCookie()) {
            const [name, ...value] = line.split(";")[0].split("=")
            if (value.join("=") === "" || /max-age=0/i.test(line)) cookies.delete(name)
            else cookies.set(name, value.join("="))
          }
          const json = response.headers.get("content-type")?.includes("json")
          return {
            status: response.status,
            location: response.headers.get("location"),
            body: json ? await response.json() : {},
          }
        }
      },
    })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, database)
    await admin.end({ timeout: 5 })
  }
}

/** A group of a new person, with a one-use invitation to it, tied to `email` when given. */
async function invitingGroup(sql: postgres.Sql, email: string | null = null) {
  const [{ userId }] = await sql<{ userId: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id) SELECT id FROM auth_user RETURNING id AS user_id`
  const groupId = uuidV7()
  await new PostgresGroupRepository(sql).ensureFirst({ id: groupId, name: "Family" }, userId)
  const token = newInvitationToken()
  await new PostgresInvitationRepository(sql).create(
    {
      groupId,
      role: GroupRole.EDITOR,
      expiresInDays: 7,
      maxUses: 1,
      email,
      tokenHash: await sha256Hex(token),
    },
    userId,
    { maxMembers: null, memberRoles: true },
  )
  return { groupId, token }
}

/** One way to make an account: signs `email` up from `call`, sending `extra` with the last step. */
type SignUpWay = (
  fixture: Fixture,
  call: Call,
  email: string,
  extra?: Record<string, unknown>,
) => Promise<Answer>

const withPassword: SignUpWay = async (fixture, call, email, extra = {}) => {
  const honeypot = { [HONEYPOT_FIELD_NAME]: "" }
  const asked = await call("POST", "/auth/password/sign-up", {
    email,
    password: PASSWORD,
    ...extra,
    ...honeypot,
  })
  expect(asked.status).toBe(200)
  const code = await fixture.mailedCode(email)
  return await call("POST", "/auth/password/sign-up/verify", { code, ...extra })
}

const withCode: SignUpWay = async (fixture, call, email, extra = {}) => {
  await call("POST", "/auth/code", { email, [HONEYPOT_FIELD_NAME]: "" })
  const code = await fixture.mailedCode(email)
  return await call("POST", "/auth/code/verify", { code, ...extra })
}

/** Always Ada: the fake Google knows nobody else. */
const withGoogle: SignUpWay = async (_fixture, call, _email, extra = {}) => {
  const start = await call("GET", "/auth/google/start")
  const state = new URL(start.location!).searchParams.get("state")
  await call("GET", `/auth/google/callback?code=ada&state=${state}`)
  return await call("POST", "/auth/sign-up/confirm", extra)
}

const WAYS = { "a password": withPassword, "a sign-in code": withCode, "Google": withGoogle }

/** The groups of the account of `email`, and whether each is their own; and the selected one. */
async function groupsOf(sql: postgres.Sql, email: string) {
  const rows = await sql<{ id: string; own: boolean; selected: boolean }[]>`
    SELECT g.id, g.owner_user_id = m.user_id AS own,
      s.selected_group_id IS NOT DISTINCT FROM g.id AS selected
    FROM auth_email_owners e
    JOIN group_members m ON m.user_id = e.user_id
    JOIN groups g ON g.id = m.group_id
    LEFT JOIN user_settings s ON s.user_id = e.user_id
    WHERE e.email = ${email}`
  return {
    joined: rows.filter((row) => !row.own).map((row) => row.id),
    own: rows.filter((row) => row.own).length,
    selected: rows.find((row) => row.selected)?.id ?? null,
  }
}

for (const [name, signUpBy] of Object.entries(WAYS)) {
  Deno.test(`under a free plan that allows nothing, an invited sign-up with ${name} lands in the inviting group alone`, async () => {
    await withFixture({}, async (fixture) => {
      const { groupId, token } = await invitingGroup(fixture.sql)
      const call = fixture.browser()

      const answer = await signUpBy(fixture, call, ADA, { invitation: token })

      expect(answer.status).toBeLessThan(202)
      const expected = { joined: [groupId], own: 0, selected: groupId }
      expect(await groupsOf(fixture.sql, ADA)).toEqual(expected)
      expect(answer.body.invitationAccepted).toBe(true)
      // The next signed-in request makes a group only for a person in none.
      expect((await call("GET", "/auth/me")).status).toBe(200)
      expect(await groupsOf(fixture.sql, ADA)).toEqual(expected)
    })
  })

  Deno.test(`under a free plan that allows nothing, a plain sign-up with ${name} still gets its own group`, async () => {
    await withFixture({}, async (fixture) => {
      const answer = await signUpBy(fixture, fixture.browser(), ADA)

      expect(answer.status).toBeLessThan(202)
      expect(await groupsOf(fixture.sql, ADA)).toMatchObject({ joined: [], own: 1 })
      expect(answer.body.invitationAccepted ?? false).toBe(false)
    })
  })

  Deno.test(`where the free plan allows something or billing is off, an open server leaves the invitation of a sign-up with ${name} unused`, async () => {
    await withFixture({ allowsNothing: false }, async (fixture) => {
      const { token } = await invitingGroup(fixture.sql)

      const answer = await signUpBy(fixture, fixture.browser(), ADA, { invitation: token })

      expect(answer.status).toBeLessThan(202)
      expect(await groupsOf(fixture.sql, ADA)).toMatchObject({ joined: [], own: 1 })
      expect(answer.body.invitationAccepted ?? false).toBe(false)
      const [{ uses }] = await fixture.sql`SELECT uses FROM group_invitations`
      expect(uses).toBe(0)
    })
  })

  Deno.test(`on an invite-only server, an invited sign-up with ${name} joins, with a group of its own only when the free plan allows something`, async () => {
    for (const allowsNothing of [true, false]) {
      await withFixture({ signUp: "invite", allowsNothing }, async (fixture) => {
        const { groupId, token } = await invitingGroup(fixture.sql)

        const answer = await signUpBy(fixture, fixture.browser(), ADA, { invitation: token })

        expect(answer.status).toBeLessThan(202)
        // The invitation's group is the selected one either way.
        expect(await groupsOf(fixture.sql, ADA))
          .toEqual({ joined: [groupId], own: allowsNothing ? 0 : 1, selected: groupId })
        expect(answer.body.invitationAccepted).toBe(true)
      })
    }
  })

  Deno.test(`on an open server, a refused invitation leaves a sign-up with ${name} with a group of its own`, async () => {
    await withFixture({}, async (fixture) => {
      const { token } = await invitingGroup(fixture.sql, "someone-else@example.com")

      const answer = await signUpBy(fixture, fixture.browser(), ADA, { invitation: token })

      expect(answer.status).toBeLessThan(202)
      expect(await groupsOf(fixture.sql, ADA)).toMatchObject({ joined: [], own: 1 })
      expect(answer.body.invitationAccepted ?? false).toBe(false)
    })
  })

  Deno.test(`on an invite-only server, a refused invitation still refuses a sign-up with ${name}, whatever the free plan`, async () => {
    for (const allowsNothing of [true, false]) {
      await withFixture({ signUp: "invite", allowsNothing }, async (fixture) => {
        const { token } = await invitingGroup(fixture.sql)
        const call = fixture.browser()
        // Used up between the first step and the last, which the last step alone finds.
        const last: Call = async (method, path, body) => {
          if (/verify|confirm/.test(path)) {
            await fixture.sql`UPDATE group_invitations SET uses = max_uses`
          }
          return await call(method, path, body)
        }

        const answer = await signUpBy(fixture, last, ADA, { invitation: token })

        expect(answer.status).toBe(403)
        expect(answer.body).toMatchObject({ error: { reason: "SIGN_UP_CLOSED" } })
        const [{ users }] = await fixture.sql`SELECT count(*)::int AS users FROM users`
        // Only the inviting group's owner.
        expect(users).toBe(1)
      })
    }
  })
}

Deno.test("on an open server, an unknown, used-up, revoked or expired invitation never fails the sign-up", async () => {
  await withFixture({}, async (fixture) => {
    const { sql } = fixture
    const broken = {
      unknown: () => Promise.resolve(),
      used: () => sql`UPDATE group_invitations SET uses = max_uses`,
      revoked: () => sql`UPDATE group_invitations SET revoked_at = now()`,
      expired: () =>
        sql`UPDATE group_invitations
          SET created_at = now() - interval '9 days', expires_at = now() - interval '1 day'`,
    }
    for (const [name, breakIt] of Object.entries(broken)) {
      const { token } = await invitingGroup(sql)
      await breakIt()
      const email = `${name}@example.com`

      const answer = await withCode(fixture, fixture.browser(), email, {
        invitation: name === "unknown" ? newInvitationToken() : token,
      })

      expect({ name, status: answer.status, joined: answer.body.invitationAccepted })
        .toEqual({ name, status: 200, joined: false })
      expect(await groupsOf(sql, email)).toMatchObject({ joined: [], own: 1 })
    }
  })
})

Deno.test("on an open server, an invitation to a full group leaves the new account with a group of its own", async () => {
  await withFixture({ maxMembers: 1 }, async (fixture) => {
    const { token } = await invitingGroup(fixture.sql)

    const answer = await withPassword(fixture, fixture.browser(), ADA, { invitation: token })

    expect(answer.status).toBe(200)
    expect(await groupsOf(fixture.sql, ADA)).toMatchObject({ joined: [], own: 1 })
  })
})

Deno.test("two people racing for a one-use link both get an account: one joins, the other gets a group of their own", async () => {
  await withFixture({}, async (fixture) => {
    const { groupId, token } = await invitingGroup(fixture.sql)
    const people = ["eve@example.com", "bob@example.com"]
    const ready = []
    for (const email of people) {
      const call = fixture.browser()
      await call("POST", "/auth/code", { email, [HONEYPOT_FIELD_NAME]: "" })
      ready.push({ call, code: await fixture.mailedCode(email) })
    }

    const answers = await Promise.all(
      ready.map(({ call, code }) => call("POST", "/auth/code/verify", { code, invitation: token })),
    )

    expect(answers.map((answer) => answer.status)).toEqual([200, 200])
    const groups = await Promise.all(people.map((email) => groupsOf(fixture.sql, email)))
    expect(groups.map(({ joined, own }) => ({ joined, own })).toSorted((a, b) => a.own - b.own))
      .toEqual([{ joined: [groupId], own: 0 }, { joined: [], own: 1 }])
  })
})

Deno.test("a joined sign-up with a referral code records no referral, and its starter data writes no note in the inviting group", async () => {
  await withFixture({}, async (fixture) => {
    const { sql } = fixture
    const referrer = await invitingGroup(sql)
    const { groupId, token } = await invitingGroup(sql)

    const answer = await withCode(fixture, fixture.browser(), ADA, {
      invitation: token,
      referral: await referralCodeOf(sql, referrer.groupId),
    })
    await fixture.work()

    expect(answer.status).toBe(200)
    expect(await groupsOf(sql, ADA)).toMatchObject({ joined: [groupId], own: 0 })
    expect([...await sql`SELECT 1 FROM referrals`]).toEqual([])
    expect([...await sql`SELECT done_at IS NOT NULL AS done FROM starter_data_requests`])
      .toEqual([{ done: true }])
    expect([...await sql`SELECT 1 FROM notes`]).toEqual([])
  })
})
