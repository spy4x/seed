/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { MemoryAuthStore } from "@spy4x/server/auth/memory-store"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import type { PasswordHasher } from "@spy4x/server/sign-in"
import {
  type AuthAuditBase,
  AuthAuditEventType,
  type Language,
  type User,
  type UserBase,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import type { AppDbBase } from "@server/db/db-base.ts"
import { firstGroupName } from "@server/groups/group-store.ts"
import { createPasswordAccount } from "./password-sign-up.ts"

interface RecordedState {
  users: User[]
  groups: { group: { id: string; name: string }; userId: number }[]
  starterData: { userId: number; language: Language }[]
  audits: AuthAuditBase[]
}

/**
 * In-memory stand-in for `AppDbBase` covering the calls `createPasswordAccount` makes. Records
 * call order across hashing and transactions and rolls back its tables when `begin` throws.
 */
function fakeAccountDb(initialAuth = new MemoryAuthStore()) {
  const events: string[] = []
  const authStore = initialAuth
  let committed: RecordedState = { users: [], groups: [], starterData: [], audits: [] }
  let active: RecordedState | null = null
  const current = () => active ?? committed

  const txLike = () => ({
    authStore,
    user: {
      createForAuthUser: async (id: number, data: UserBase): Promise<User> => {
        events.push(`user:create`)
        const now = new Date()
        const user: User = {
          id,
          ...data,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          blockedAt: null,
          guestSince: null,
          pictureState: null,
        }
        current().users.push(user)
        return user
      },
    },
    group: {
      createFirst: async (group: { id: string; name: string }, userId: number) => {
        events.push(`group:createFirst`)
        current().groups.push({ group, userId })
      },
    },
    starterData: {
      queue: async (userId: number, language: Language) => {
        events.push(`starterData:queue`)
        current().starterData.push({ userId, language })
      },
    },
    authAudit: {
      insert: async (row: AuthAuditBase) => {
        events.push(`authAudit:insert`)
        current().audits.push(row)
      },
    },
  })

  const db = {
    ...txLike(),
    begin: async <T>(fn: (tx: AppDbBase) => Promise<T>): Promise<T> => {
      events.push(`begin:start`)
      const snapshot: RecordedState = {
        users: [...committed.users],
        groups: [...committed.groups],
        starterData: [...committed.starterData],
        audits: [...committed.audits],
      }
      active = snapshot
      try {
        const result = await fn(txLike() as unknown as AppDbBase)
        committed = snapshot
        events.push(`begin:commit`)
        return result
      } catch (error) {
        events.push(`begin:rollback`)
        throw error
      } finally {
        active = null
      }
    },
  } as unknown as AppDbBase

  const makeHasher = (impl: (password: string) => Promise<string>): PasswordHasher => ({
    hash: async (password) => {
      events.push(`hash:start`)
      try {
        return await impl(password)
      } finally {
        events.push(`hash:end`)
      }
    },
    verify: () => Promise.resolve({ valid: false, needsRehash: false }),
  })

  return {
    db,
    authStore,
    events,
    state: () => committed,
    makeHasher,
  }
}

Deno.test(`createPasswordAccount normalizes email, hashes before db.begin, and writes all rows in one transaction`, async () => {
  const { db, authStore, events, state, makeHasher } = fakeAccountDb()
  const hasher = makeHasher(async (password) => {
    await Promise.resolve()
    return `hashed:${password}`
  })

  const created = await createPasswordAccount({
    db,
    email: `  Alice.Smith@Example.COM `,
    password: `secret-password`,
    hasher,
  })

  expect(created).not.toBeNull()
  expect(created!.extra).toBeUndefined()
  expect(events.indexOf(`hash:end`)).toBeGreaterThan(-1)
  expect(events.indexOf(`begin:start`)).toBeGreaterThan(events.indexOf(`hash:end`))
  expect(events.at(-1)).toBe(`begin:commit`)

  const key = await authStore.findKey(PASSWORD_METHOD, `alice.smith@example.com`)
  expect(key).not.toBeNull()
  expect(key?.email).toBe(`alice.smith@example.com`)
  expect(key?.secret).toBe(`hashed:secret-password`)
  expect(key?.provenAt).toBeNull()

  expect(state().users).toHaveLength(1)
  expect(state().users[0].id).toBe(key!.userId)
  expect(state().users[0].mfa).toBe(UserMFAStatus.NOT_CONFIGURED)
  expect(state().users[0].role).toBe(UserRole.VIEWER)
  expect(state().groups).toHaveLength(1)
  expect(state().groups[0].group.name).toBe(firstGroupName(`en`))
  expect(state().groups[0].userId).toBe(key!.userId)
  expect(state().starterData).toEqual([{ userId: key!.userId, language: `en` }])
  expect(state().audits).toEqual([{
    userId: key!.userId,
    eventType: AuthAuditEventType.SIGNED_UP,
    identifier: `alice.smith@example.com`,
    ip: null,
    userAgent: null,
  }])
})

Deno.test(`createPasswordAccount refuses an invalid email without hashing or opening a transaction`, async () => {
  const { db, events, state, makeHasher } = fakeAccountDb()
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))

  const created = await createPasswordAccount({
    db,
    email: `not-an-email`,
    password: `secret-password`,
    hasher,
  })

  expect(created).toBeNull()
  expect(events).toEqual([])
  expect(state().users).toEqual([])
})

Deno.test(`createPasswordAccount refuses an empty or non-string password without hashing or opening a transaction`, async () => {
  const { db, events, state, makeHasher } = fakeAccountDb()
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))

  expect(await createPasswordAccount({ db, email: `a@example.com`, password: ``, hasher }))
    .toBeNull()
  expect(
    await createPasswordAccount({
      db,
      email: `a@example.com`,
      password: 123 as unknown as string,
      hasher,
    }),
  ).toBeNull()

  expect(events).toEqual([])
  expect(state().users).toEqual([])
})

Deno.test(`createPasswordAccount returns null without opening a transaction when the hasher throws RangeError or TypeError`, async () => {
  for (const error of [new RangeError(`too long`), new TypeError(`bad input`)]) {
    const { db, events, makeHasher } = fakeAccountDb()
    const hasher = makeHasher(() => Promise.reject(error))

    expect(
      await createPasswordAccount({
        db,
        email: `a@example.com`,
        password: `secret-password`,
        hasher,
      }),
    ).toBeNull()
    expect(events).toEqual([`hash:start`, `hash:end`])
  }
})

Deno.test(`createPasswordAccount rethrows unexpected hasher errors without opening a transaction`, async () => {
  const { db, events, makeHasher } = fakeAccountDb()
  const hasher = makeHasher(() => Promise.reject(new Error(`crypto unavailable`)))

  await expect(
    createPasswordAccount({
      db,
      email: `a@example.com`,
      password: `secret-password`,
      hasher,
    }),
  ).rejects.toThrow(`crypto unavailable`)
  expect(events).toEqual([`hash:start`, `hash:end`])
})

Deno.test(`createPasswordAccount returns null and writes no profile rows on a duplicate password key`, async () => {
  const authStore = new MemoryAuthStore()
  await authStore.createUserWithKey({
    method: PASSWORD_METHOD,
    subject: `dup@example.com`,
    email: `dup@example.com`,
    secret: `existing`,
    provenAt: null,
  })
  const { db, events, state, makeHasher } = fakeAccountDb(authStore)
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))

  const created = await createPasswordAccount({
    db,
    email: `DUP@example.com`,
    password: `secret-password`,
    hasher,
  })

  expect(created).toBeNull()
  expect(events).toContain(`begin:rollback`)
  expect(state().users).toEqual([])
  expect(state().groups).toEqual([])
  expect(state().starterData).toEqual([])
  expect(state().audits).toEqual([])
})

Deno.test(`createPasswordAccount returns null and writes no key or profile rows when another method already proved the email`, async () => {
  const authStore = new MemoryAuthStore()
  await authStore.createUserWithKey({
    method: `google`,
    subject: `google-sub-1`,
    email: `oauth@example.com`,
    secret: null,
    provenAt: new Date(`2026-10-01T00:00:00Z`),
  })
  const { db, state, makeHasher } = fakeAccountDb(authStore)
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))

  const created = await createPasswordAccount({
    db,
    email: `oauth@example.com`,
    password: `secret-password`,
    hasher,
  })

  expect(created).toBeNull()
  expect(await authStore.findKey(PASSWORD_METHOD, `oauth@example.com`)).toBeNull()
  expect(state().users).toEqual([])
  expect(state().groups).toEqual([])
  expect(state().starterData).toEqual([])
  expect(state().audits).toEqual([])
})

Deno.test(`createPasswordAccount runs onCreated inside the transaction and rolls back when it throws`, async () => {
  const { db, events, makeHasher } = fakeAccountDb()
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))
  let seenTx: AppDbBase | null = null

  const ok = await createPasswordAccount({
    db,
    email: `alice@example.com`,
    password: `secret-password`,
    hasher,
    onCreated: async (tx, created) => {
      seenTx = tx
      events.push(`onCreated`)
      return { sessionTag: `${created.user.id}:${created.keyId}` }
    },
  })

  expect(ok).not.toBeNull()
  expect(seenTx).not.toBeNull()
  expect(ok!.extra.sessionTag).toMatch(/^\d+:\d+$/)
  expect(events.indexOf(`onCreated`)).toBeGreaterThan(events.indexOf(`authAudit:insert`))
  expect(events.indexOf(`onCreated`)).toBeLessThan(events.indexOf(`begin:commit`))

  const rollback = fakeAccountDb()
  await expect(
    createPasswordAccount({
      db: rollback.db,
      email: `bob@example.com`,
      password: `secret-password`,
      hasher: rollback.makeHasher((password) => Promise.resolve(`hashed:${password}`)),
      onCreated: () => Promise.reject(new Error(`session insert failed`)),
    }),
  ).rejects.toThrow(`session insert failed`)
  expect(rollback.events).toContain(`begin:rollback`)
  expect(rollback.state().users).toEqual([])
  expect(rollback.state().groups).toEqual([])
  expect(rollback.state().starterData).toEqual([])
  expect(rollback.state().audits).toEqual([])
})

Deno.test(`createPasswordAccount applies custom firstGroupId, language, and audit builder`, async () => {
  const { db, state, makeHasher } = fakeAccountDb()
  const hasher = makeHasher((password) => Promise.resolve(`hashed:${password}`))
  const customGroupId = `019a0000-0000-7000-8000-000000000099`

  const created = await createPasswordAccount({
    db,
    email: `  Hans@Example.de `,
    password: `secret-password`,
    hasher,
    firstGroupId: customGroupId,
    language: `de`,
    audit: (userId, normalizedEmail) => ({
      userId,
      eventType: AuthAuditEventType.SIGNED_UP,
      identifier: normalizedEmail,
      ip: `203.0.113.10`,
      userAgent: `SeedTest/1.0`,
    }),
  })

  expect(created).not.toBeNull()
  expect(state().groups).toEqual([{
    group: { id: customGroupId, name: firstGroupName(`de`) },
    userId: created!.user.id,
  }])
  expect(state().starterData).toEqual([{ userId: created!.user.id, language: `de` }])
  expect(state().audits).toEqual([{
    userId: created!.user.id,
    eventType: AuthAuditEventType.SIGNED_UP,
    identifier: `hans@example.de`,
    ip: `203.0.113.10`,
    userAgent: `SeedTest/1.0`,
  }])
})
