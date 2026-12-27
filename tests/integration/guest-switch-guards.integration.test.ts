/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { Hono, type MiddlewareHandler } from "hono"
import postgres from "postgres"
import * as OTPAuth from "@hectorm/otpauth"
import { createPostgresAuthStore } from "@spy4x/server/auth/postgres"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher } from "@spy4x/server/sign-in"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { createKvStore } from "@spy4x/platform/rate-limit"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { sha256Hex } from "@spy4x/platform/tokens"
import { UserMFAStatus } from "@domain/identity"
import { GROUP_RESTORE_DAYS, GroupRole } from "@domain/groups"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import {
  invitationLookup,
  newInvitationToken,
  PostgresInvitationRepository,
} from "@server/groups/postgres-invitation-repository.ts"
import { guestHoldings, moveGuestGroups } from "@server/auth/guests.ts"
import { restoreGroup } from "@server/groups/group-lifecycle.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createSignIn, type SignIn } from "../../apps/api/services/sign-in.ts"
import { createGuestRoute, type GuestRouteDependencies } from "../../apps/api/routes/auth-guest.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import type { APIContext } from "../../apps/api/_types.ts"
import { checkedError } from "../../apps/api/_testing/api-error.ts"
import { errorResponse } from "../../apps/api/services/error-response.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The guards of `POST /auth/guest/switch` that hang on the other account, the target, rather than
 * on the guest (spy4x/seed#1696): wrong authenticator codes count on the target's own lockout and
 * its own rate-limit budget, so fresh guests buy no fresh guesses, and a block, deletion or new
 * authenticator of the target that lands after the checks still stops the switch.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

// Test-only secrets, long enough for the package's 32-character minimum.
const PEPPER = `integration-test-only-pepper-0123456789`
const COOKIE_SECRET = `integration-test-only-cookie-secret-0123456789`
const TOTP_SECRET = `JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP`
const WEB_APP_URL = `https://app.example.com`
const API = `http://app.example.com/api`
// The lockout policy written out, so a changed default fails these tests: 5 free failures.
const FREE_FAILURES = 5

type Limits = GuestRouteDependencies[`rateLimits`]
const passThrough: MiddlewareHandler<APIContext> = async (_c, next) => await next()
const allowed = () => Promise.resolve({ allowed: true, remaining: 1, retryAfterMs: 0 } as never)
const openLimits: Limits = {
  guestStart: allowed,
  guestSwitchTarget: allowed,
  strictByUser: passThrough,
  otpByUser: passThrough,
  normal: passThrough,
}

/** Runs `next` once, right after the switch's first block check: after its pre-checks. */
interface Hook {
  next?: () => Promise<void>
}

/** The app's database, with {@link Hook} wrapped around `admin.isBlocked`. */
class HookedDb extends AppDbBase {
  readonly hook: Hook
  constructor(sql: postgres.Sql, hook: Hook) {
    super({ sql })
    this.hook = hook
  }
  override get admin() {
    const admin = super.admin
    const hook = this.hook
    return {
      ...admin,
      isBlocked: async (userId: number) => {
        const blocked = await admin.isBlocked(userId)
        const next = hook.next
        hook.next = undefined
        if (next) await next()
        return blocked
      },
    }
  }
}

interface Answer {
  status: number
  body: Record<string, unknown>
  retryAfter: string | null
}

interface Fixture {
  sql: postgres.Sql
  signIn: SignIn
  hook: Hook
  /** The other account: a password key, and an authenticator app unless `totp` is false. */
  target(totp?: boolean): Promise<{ id: number; keyId: number }>
  /** A new guest in a new browser, offered the switch to `target`. */
  guest(target: { id: number; keyId: number }): Promise<Guest>
}

interface Guest {
  id: number
  switchTo(body: Record<string, unknown>): Promise<Answer>
}

async function withFixture(
  body: (fixture: Fixture) => Promise<void>,
  rateLimits: Partial<Limits> = {},
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `guest_switch_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 10,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    const hook: Hook = {}
    const signIn = createSignIn({
      db: new HookedDb(sql, hook),
      pepper: PEPPER,
      cookieSecret: COOKIE_SECRET,
      secureCookie: false,
      sessionMinutes: 60,
      totpIssuer: `example.test`,
      guests: true,
    })
    const app = new Hono<APIContext>().basePath(`/api`)
    app.use(`*`, async (c, next) => {
      c.set(`requestId`, uuidV7())
      await next()
    })
    app.use(`*`, signIn.auth.parseAuth)
    app.route(
      `/auth`,
      createGuestRoute({
        signIn,
        mutationGuards: createMutationGuards(WEB_APP_URL),
        rateLimits: { ...openLimits, ...rateLimits },
      }),
    )
    // As the real API does, so an unhandled error fails a status assertion, not the JSON parse.
    app.onError((_error, c) => errorResponse(c, `internal`, { message: `Request failed` }))
    let browsers = 0
    const call = async (cookie: string, method: string, path: string, payload?: unknown) => {
      const response = await app.request(`${API}${path}`, {
        method,
        headers: {
          "content-type": `application/json`,
          origin: WEB_APP_URL,
          "sec-fetch-site": `same-origin`,
          "x-real-ip": `198.51.100.${++browsers}`,
          cookie,
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
      })
      const text = await response.text()
      return {
        response,
        answer: {
          status: response.status,
          body: text ? JSON.parse(text) : {},
          retryAfter: response.headers.get(`retry-after`),
        },
      }
    }
    const store = createPostgresAuthStore(sql)
    let accounts = 0
    await body({
      sql,
      signIn,
      hook,
      async target(totp = true) {
        const email = `target-${++accounts}@example.com`
        const { user, key } = await store.createUserWithKey({
          method: PASSWORD_METHOD,
          subject: email,
          email,
          secret: await createPasswordHasher({ pepper: PEPPER }).hash(`the-target's-password`),
          provenAt: new Date(),
        })
        const mfa = totp ? UserMFAStatus.CONFIGURED : UserMFAStatus.NOT_CONFIGURED
        await sql`
          INSERT INTO users (id, first_name, last_name, mfa, role)
          VALUES (${user.id}, '', '', ${mfa}, 1)
        `
        if (totp) await enrol(sql, user.id)
        return { id: user.id, keyId: key.id }
      },
      async guest(target) {
        const { response, answer } = await call(``, `POST`, `/auth/guest`)
        expect(answer.status).toBe(201)
        const cookie = response.headers.getSetCookie().map((line) => line.split(`;`)[0]).join(`; `)
        const [{ id }] = await sql<{ id: number }[]>`
          SELECT id FROM users WHERE guest_since IS NOT NULL ORDER BY id DESC LIMIT 1
        `
        await signIn.guests.taken(
          id,
          { id: target.keyId, userId: target.id, method: PASSWORD_METHOD },
          false,
        )
        return {
          id,
          switchTo: async (payload) =>
            (await call(cookie, `POST`, `/auth/guest/switch`, payload)).answer,
        }
      },
    })
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** Gives `userId` a confirmed authenticator app with {@link TOTP_SECRET}. */
async function enrol(sql: postgres.Sql, userId: number): Promise<void> {
  await sql`
    INSERT INTO user_totp (user_id, secret, confirmed_at) VALUES (${userId}, ${TOTP_SECRET}, now())
  `
}

function codeAt(timestamp: number): string {
  return new OTPAuth.TOTP({
    secret: OTPAuth.Secret.fromBase32(TOTP_SECRET),
    algorithm: `SHA1`,
    digits: 6,
    period: 30,
  }).generate({ timestamp })
}

/** The code the app shows now. */
function rightCode(): string {
  return codeAt(Date.now())
}

/** A code that is none of the ones valid around now, so it is wrong whatever the clock says. */
function wrongCode(): string {
  const now = Date.now()
  const valid = new Set([-60_000, -30_000, 0, 30_000, 60_000].map((shift) => codeAt(now + shift)))
  for (let n = 0;; n++) {
    const code = String(n).padStart(6, `0`)
    if (!valid.has(code)) return code
  }
}

/** What a refused switch must leave as it was, and what the counter holds. */
async function state(sql: postgres.Sql, guestId: number, targetId: number) {
  const [row] = await sql<
    { guest: number; groups: number; sessions: number; failures: number | null }[]
  >`
    SELECT
      (SELECT count(*)::int FROM auth_users WHERE id = ${guestId}) AS guest,
      (SELECT count(*)::int FROM groups WHERE owner_user_id = ${guestId}) AS groups,
      (SELECT count(*)::int FROM auth_sessions WHERE user_id = ${targetId}) AS sessions,
      (SELECT failed_attempts FROM user_totp WHERE user_id = ${targetId}) AS failures
  `
  return row
}

/** Gives the guest a second group, soft-deleted when `deleted`, and answers its id. */
async function addGroup(sql: postgres.Sql, guestId: number, deleted = false): Promise<string> {
  const id = uuidV7()
  await sql`
    INSERT INTO groups (id, name, owner_user_id, deleted_at)
    VALUES (${id}, 'Second', ${guestId}, ${deleted ? new Date() : null})
  `
  await join(sql, id, guestId, 4)
  return id
}

async function join(sql: postgres.Sql, groupId: string, userId: number, role = 1): Promise<void> {
  await sql`
    INSERT INTO group_members (group_id, user_id, role) VALUES (${groupId}, ${userId}, ${role})
  `
}

/** The ids of the groups `userId` owns, in the order the move locks them. */
async function ownedGroups(sql: postgres.Sql, userId: number): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`
    SELECT id FROM groups WHERE owner_user_id = ${userId} ORDER BY id
  `
  return rows.map((row) => row.id)
}

function memberships(sql: postgres.Sql) {
  return sql`SELECT * FROM group_members ORDER BY group_id, user_id`
}

// https://github.com/spy4x/seed/issues/2856
Deno.test(`a move keeps access to a group joined by link without taking ownership`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const owner = await target(false)
    const other = await target(false)
    const waiting = await guest(other)
    const groupId = await addGroup(sql, owner.id)
    const invitations = new PostgresInvitationRepository(sql)
    const plan = { maxMembers: null, memberRoles: true }
    const token = newInvitationToken()
    await invitations.create(
      {
        groupId,
        role: GroupRole.EDITOR,
        expiresInDays: 7,
        maxUses: 1,
        email: null,
        tokenHash: await sha256Hex(token),
      },
      owner.id,
      plan,
    )
    await invitations.accept(await invitationLookup({ token }), waiting.id, plan)

    expect((await waiting.switchTo({ choice: `move` })).status).toBe(200)

    const groups = new PostgresGroupRepository(sql)
    expect((await groups.getForMember(groupId, other.id))?.role).toBe(GroupRole.EDITOR)
    expect(await ownedGroups(sql, owner.id)).toEqual([groupId])
  })
})

for (const role of [GroupRole.VIEWER, GroupRole.OWNER]) {
  Deno.test(`a move keeps the account's existing ${GroupRole[role]} role exactly once`, async () => {
    await withFixture(async ({ sql, target, guest }) => {
      const other = await target(false)
      const waiting = await guest(other)
      const owner = role === GroupRole.OWNER ? other : await target(false)
      const id = await addGroup(sql, owner.id)
      if (owner !== other) await join(sql, id, other.id, role)
      await join(sql, id, waiting.id, GroupRole.ADMIN)
      const [{ authorizationRevision }] = await sql`
        SELECT authorization_revision FROM groups WHERE id = ${id}
      `

      expect((await waiting.switchTo({ choice: `move` })).status).toBe(200)

      expect(
        await sql`
        SELECT role FROM group_members WHERE group_id = ${id} AND user_id = ${other.id}
      `,
      ).toEqual([{ role }])
      const [after] = await sql`SELECT authorization_revision FROM groups WHERE id = ${id}`
      expect(Number(after.authorizationRevision)).toBe(Number(authorizationRevision) + 1)
    })
  })
}

Deno.test(`a move rolls back joined and owned memberships if the new session fails`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    await join(sql, await addGroup(sql, other.id), waiting.id)
    const before = await memberships(sql)
    await sql`ALTER TABLE auth_sessions ADD CONSTRAINT refuse_new CHECK (false) NOT VALID`

    expect((await waiting.switchTo({ choice: `move` })).status).toBe(500)

    expect(await memberships(sql)).toEqual(before)
    expect(await state(sql, waiting.id, other.id)).toMatchObject({
      guest: 1,
      groups: 1,
      sessions: 0,
    })
  })
})

Deno.test(`a move into an account already in a later group is refused and changes nothing`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    await addGroup(sql, waiting.id)
    const owned = await ownedGroups(sql, waiting.id)
    expect(owned.length).toBe(2)
    // Only the later one: the earlier group would move before a check made group by group.
    await join(sql, owned[1], other.id)
    const before = await memberships(sql)

    const refused = await waiting.switchTo({ choice: `move` })

    expect(refused.status).toBe(409)
    expect(checkedError(refused.body).code).toBe(`conflict`)
    expect(checkedError(refused.body).message).toBe(
      `That account is already a member of one of your groups, so your groups cannot be moved. ` +
        `Your guest account was not changed. Leave that group with the other account, then try again.`,
    )
    const [{ isGuest }] = await sql<{ isGuest: boolean }[]>`
      SELECT guest_since IS NOT NULL AS "isGuest" FROM users WHERE id = ${waiting.id}
    `
    expect(isGuest).toBe(true)
    expect(await ownedGroups(sql, waiting.id)).toEqual(owned)
    expect(await memberships(sql)).toEqual(before)
    const { guest: kept, sessions } = await state(sql, waiting.id, other.id)
    expect({ kept, sessions }).toEqual({ kept: 1, sessions: 0 })
  })
})

Deno.test(`deleting the guest's data still names the group the other account is a member of`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    const [groupId] = await ownedGroups(sql, waiting.id)
    await join(sql, groupId, other.id)

    const refused = await waiting.switchTo({ choice: `delete` })

    expect(refused.status).toBe(409)
    expect(checkedError(refused.body).message).toBe(
      `The groups could not be moved. Your guest account was not changed. Try again.`,
    )
    expect(checkedError(refused.body).details).toMatchObject({ blockers: [{ groupId }] })
  })
})

Deno.test(`a move preserves the deletion date and lets the new owner restore the group`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    const id = await addGroup(sql, waiting.id, true)
    const [before] = await sql`SELECT deleted_at FROM groups WHERE id = ${id}`

    const switched = await waiting.switchTo({ choice: `move` })

    expect(switched.status).toBe(200)
    expect(switched.body.movedGroups).toBe(2)
    const [after] = await sql`
      SELECT deleted_at FROM groups WHERE id = ${id} AND owner_user_id = ${other.id}
    `
    expect(after).toEqual(before)
    expect((await restoreGroup(sql, id, other.id))?.id).toBe(id)
  })
})

Deno.test(`a move preview includes restorable groups and their notes`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    const id = await addGroup(sql, waiting.id, true)
    const expired = await addGroup(sql, waiting.id)
    const unrelated = await addGroup(sql, other.id, true)
    await sql`
      UPDATE groups SET deleted_at = now() - make_interval(days => ${GROUP_RESTORE_DAYS})
      WHERE id = ${expired}
    `
    for (const groupId of [id, expired, unrelated]) {
      await sql`
        INSERT INTO notes (id, group_id, title, change_sequence, created_by_user_id)
        VALUES (${uuidV7()}, ${groupId}, 'Draft', 1, ${waiting.id})
      `
    }
    const holdings = await guestHoldings(sql, waiting.id)
    const ids = holdings.groups.map((group) => group.id)
    expect(ids).toContain(id)
    expect(ids).not.toContain(expired)
    expect(ids).not.toContain(unrelated)
    expect(holdings.notes).toBe(1)
  })
})

Deno.test(`a move refuses a membership clash in a restorable group before moving any group`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    await join(sql, await addGroup(sql, waiting.id, true), other.id)
    const owned = await ownedGroups(sql, waiting.id)
    const before = await memberships(sql)
    const refused = await waiting.switchTo({ choice: `move` })
    expect(refused.status).toBe(409)
    expect(await ownedGroups(sql, waiting.id)).toEqual(owned)
    expect(await memberships(sql)).toEqual(before)
    expect(await state(sql, waiting.id, other.id)).toMatchObject({ guest: 1, sessions: 0 })
  })
})

Deno.test(`a move with no eligible groups succeeds and leaves expired groups behind`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    await sql.begin(async (tx) => {
      await tx`
        UPDATE groups SET deleted_at = now() - make_interval(days => ${GROUP_RESTORE_DAYS})
        WHERE owner_user_id = ${waiting.id}
      `
      expect(await moveGuestGroups(tx, waiting.id, other.id)).toBe(0)
    })
    expect(await guestHoldings(sql, waiting.id)).toEqual({ groups: [], notes: 0 })
    expect(await ownedGroups(sql, other.id)).toEqual([])
  })
})

Deno.test(`an expired group the other account is a member of does not stop the move`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target(false)
    const waiting = await guest(other)
    const [live] = await ownedGroups(sql, waiting.id)
    const expired = await addGroup(sql, waiting.id)
    await sql`
      UPDATE groups SET deleted_at = now() - make_interval(days => ${GROUP_RESTORE_DAYS})
      WHERE id = ${expired}
    `
    await join(sql, expired, other.id)

    const switched = await waiting.switchTo({ choice: `move` })

    expect(switched.status).toBe(200)
    expect(switched.body.movedGroups).toBe(1)
    expect(await ownedGroups(sql, other.id)).toEqual([live])
  })
})

Deno.test(`a blocked target with an authenticator app is refused before any code is checked`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target()
    const waiting = await guest(other)
    await sql`UPDATE users SET blocked_at = now() WHERE id = ${other.id}`

    const refused = await waiting.switchTo({ choice: `move`, otp: wrongCode() })

    expect(refused.status).toBe(410)
    expect(checkedError(refused.body).message).toBe(
      `That account cannot be signed in to right now.`,
    )
    const { failures } = await state(sql, waiting.id, other.id)
    expect(failures).toBe(0)
  })
})

Deno.test(`wrong codes from fresh guests lock the target, and then even the right code is refused`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target()
    for (let attempt = 0; attempt <= FREE_FAILURES; attempt++) {
      const wrong = await (await guest(other)).switchTo({ choice: `move`, otp: wrongCode() })
      expect(wrong.status).toBe(401)
    }
    const last = await guest(other)
    const refused = await last.switchTo({ choice: `move`, otp: rightCode() })

    expect(refused.status).toBe(429)
    expect(Number(refused.retryAfter)).toBeGreaterThan(0)
    expect(checkedError(refused.body).message).toBe(`Too many wrong codes, try again later.`)
    expect(await state(sql, last.id, other.id)).toEqual({
      guest: 1,
      groups: 1,
      sessions: 0,
      failures: FREE_FAILURES + 1,
    })
  })
})

Deno.test(`a right code under the lockout switches and gives its slot back`, async () => {
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target()
    for (let attempt = 0; attempt < 2; attempt++) {
      await (await guest(other)).switchTo({ choice: `move`, otp: wrongCode() })
    }
    const last = await guest(other)
    const switched = await last.switchTo({ choice: `move`, otp: rightCode() })

    expect(switched.status).toBe(200)
    expect(await state(sql, last.id, other.id)).toEqual({
      guest: 0,
      groups: 0,
      sessions: 1,
      failures: 2,
    })
  })
})

Deno.test(`the target's budget refuses fresh guests before any code is checked`, async () => {
  const entries = new Map<string, unknown>()
  const limits = createAuthRateLimits({
    windowMs: 60_000,
    strictLimit: 2,
    limit: 100,
    otpWindowMs: 60_000,
    otpLimit: 100,
    store: () =>
      createKvStore({
        backend: {
          get: (key) => Promise.resolve(entries.get(key)),
          set: (key, value) => Promise.resolve(void entries.set(key, value)),
          delete: (key) => Promise.resolve(void entries.delete(key)),
        },
      }),
    onStoreError: () => {},
  })
  await withFixture(async ({ sql, target, guest }) => {
    const other = await target()
    const answers = []
    for (let attempt = 0; attempt < 3; attempt++) {
      answers.push(await (await guest(other)).switchTo({ choice: `move`, otp: wrongCode() }))
    }

    expect(answers.map((answer) => answer.status)).toEqual([401, 401, 429])
    expect(Number(answers[2].retryAfter)).toBeGreaterThan(0)
    // The third guess never reached the code check: the counter holds only the first two.
    const [{ failures }] = await sql<{ failures: number }[]>`
      SELECT failed_attempts AS failures FROM user_totp WHERE user_id = ${other.id}
    `
    expect(failures).toBe(2)
  }, { guestSwitchTarget: limits.guestSwitchTarget })
})

for (
  const { change, status, outcome } of [
    {
      change: `blocked`,
      status: 410,
      outcome: (sql: postgres.Sql, id: number) =>
        sql`UPDATE users SET blocked_at = now() WHERE id = ${id}`,
    },
    {
      change: `deleted`,
      status: 410,
      outcome: (sql: postgres.Sql, id: number) =>
        sql`UPDATE users SET deleted_at = now() WHERE id = ${id}`,
    },
    {
      change: `given an authenticator app`,
      status: 401,
      outcome: async (sql: postgres.Sql, id: number) => {
        await enrol(sql, id)
        await sql`UPDATE users SET mfa = ${UserMFAStatus.CONFIGURED} WHERE id = ${id}`
      },
    },
  ]
) {
  Deno.test(`a target ${change} after the checks refuses the switch and changes nothing`, async () => {
    await withFixture(async ({ sql, hook, target, guest }) => {
      const other = await target(false)
      const waiting = await guest(other)
      hook.next = async () => void await outcome(sql, other.id)

      const refused = await waiting.switchTo({ choice: `move` })

      expect(hook.next).toBeUndefined()
      expect(refused.status).toBe(status)
      const { guest: kept, groups, sessions } = await state(sql, waiting.id, other.id)
      expect({ kept, groups, sessions }).toEqual({ kept: 1, groups: 1, sessions: 0 })
    })
  })
}
