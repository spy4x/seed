/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono } from "hono"
import postgres from "postgres"
import { AuthAuditEventType, TELEGRAM_METHOD } from "@domain/identity"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn, type SignIn } from "../../apps/api/services/sign-in.ts"
import {
  createTelegramAccounts,
  createTelegramLinkService,
} from "../../apps/api/services/telegram.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { issuePasswordReset } from "../../libs/server/auth/password-reset.ts"
import { ACCOUNT_RESTORED_MAIL_JOB } from "../../libs/server/jobs/account-deletion.ts"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * A password reset that proves an unproven address another user owns
 * (https://github.com/spy4x/seed/issues/1701): it is refused before it changes anything but its
 * spent token. Needs
 * `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md); it fails when they
 * are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = `integration-test-only-pepper-0123456789`
const COOKIE_SECRET = `integration-test-only-cookie-secret-0123456789`
const PASSWORD = `Passw0rd!`
const NEW_PASSWORD = `N3w-Passw0rd`
const UMA = `uma@example.com`
const TG = 7_101

async function withDatabase(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const database = `reset_claim_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database,
    // Named after the database, so `waitUntilBlockedBy` sees this test's connections only.
    connection: { application_name: database },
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

/** The real sign-in, with the sign-up, sign-in and delete routes these tests need. */
function buildApp(sql: postgres.Sql) {
  const db = new AppDbBase({ sql })
  const signIn: SignIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: `example.test`,
  })
  const app = new Hono<APIContext>()
  app.use(signIn.auth.parseAuth)
  app.post(`/sign-up`, async (c) => {
    const result = await signIn.signUp(c, (await c.req.json()).email, PASSWORD)
    return result ? c.json(result.user) : c.json({ error: `refused` }, 401)
  })
  app.post(`/sign-in`, async (c) => {
    const { login, password } = await c.req.json()
    return (await signIn.signIn(c, login, password)) ? c.json({}) : c.json({}, 401)
  })
  app.post(`/delete`, async (c) => c.json(await signIn.deleteAccount(c, c.get(`auth`)!)))
  const request = (path: string, body: unknown, cookie?: string) =>
    app.request(`http://local${path}`, {
      method: `POST`,
      headers: { "content-type": `application/json`, ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(body),
    })
  /** Signs `email` up; answers the user's id and the session cookie. */
  const signUp = async (email: string) => {
    const response = await request(`/sign-up`, { email })
    expect(response.status).toBe(200)
    const cookie = response.headers.get(`set-cookie`)!.split(`;`)[0]
    return { id: ((await response.json()) as { id: number }).id, cookie }
  }
  const signsIn = async (login: string, password: string) =>
    (await request(`/sign-in`, { login, password })).status === 200
  return { db, signIn, request, signUp, signsIn }
}

Deno.test(
  `a reset refused because another user owns the address changes nothing but its token`,
  async () => {
    await withDatabase(async (sql) => {
      const { db, signIn, request, signUp, signsIn } = buildApp(sql)
      const uma = await signUp(UMA)
      const zed = await signUp(`zed@example.com`)
      const accounts = createTelegramAccounts({ db, botUsername: `seed_bot` })
      const links = createTelegramLinkService({ db })
      const prepared = await links.prepare((await accounts.issueCode(uma.id))!.code, TG)
      expect(await links.link(prepared!.token, TG)).toBe(`linked`)
      expect((await request(`/delete`, {}, uma.cookie)).status).toBe(200)
      // Zed proved Uma's address first: Uma's key is the unproven claim the reset would prove.
      await sql`INSERT INTO auth_email_owners (email, user_id) VALUES (${UMA}, ${zed.id})`
      const audits = await sql`SELECT id FROM auth_audits WHERE user_id = ${uma.id}`
      const issued = (await issuePasswordReset(db.authStore, UMA, new Date()))!

      expect(await signIn.resetPassword(UMA, issued.code, NEW_PASSWORD)).toBe(false)

      const [state] = await sql<Record<string, unknown>[]>`
        SELECT
          (SELECT count(*)::int FROM account_deletions WHERE user_id = ${uma.id}) AS deletions,
          (SELECT deleted_at IS NOT NULL FROM users WHERE id = ${uma.id}) AS deleted,
          (SELECT count(*)::int FROM account_restorations WHERE user_id = ${uma.id}) AS restores,
          (SELECT count(*)::int FROM outbox_events WHERE event_kind = ${ACCOUNT_RESTORED_MAIL_JOB})
            AS mails,
          (SELECT count(*)::int FROM auth_keys WHERE user_id = ${uma.id}
            AND method = ${TELEGRAM_METHOD}) AS telegram,
          (SELECT count(*)::int FROM auth_keys WHERE subject = ${UMA}
            AND proven_at IS NOT NULL) AS proven,
          (SELECT user_id FROM auth_email_owners WHERE email = ${UMA}) AS owner
      `
      expect(state).toEqual({
        deletions: 1,
        deleted: true,
        restores: 0,
        mails: 0,
        telegram: 1,
        proven: 0,
        owner: zed.id,
      })
      const restoredOrUnlinked = await sql`
        SELECT 1 FROM auth_audits WHERE user_id = ${uma.id}
          AND event_type IN (${AuthAuditEventType.ACCOUNT_RESTORED},
            ${AuthAuditEventType.TELEGRAM_UNLINKED})
      `
      expect(restoredOrUnlinked).toHaveLength(0)
      expect(await sql`SELECT id FROM auth_audits WHERE user_id = ${uma.id}`).toEqual(audits)
      // The password is unchanged, and the token stays spent.
      expect(await signsIn(UMA, NEW_PASSWORD)).toBe(false)
      expect(await signIn.resetPassword(UMA, issued.code, NEW_PASSWORD)).toBe(false)
    })
  },
)
