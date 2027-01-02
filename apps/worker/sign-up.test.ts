/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { MemoryAuthStore } from "@spy4x/server/auth/memory-store"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import type { PasswordHasher } from "@spy4x/server/sign-in"
import type { User, UserBase } from "@domain/identity"
import type { AppDbBase } from "@server/db/db-base.ts"
import { prove, signUp, SignUpRefusedError } from "./sign-up.ts"

/** A store with one proven and one unproven address, recording every key it is asked to prove. */
async function storeWithAddresses() {
  const store = new MemoryAuthStore()
  const proved: number[] = []
  const proveKey = store.proveKey.bind(store)
  store.proveKey = (keyId, now) => {
    proved.push(keyId)
    return proveKey(keyId, now)
  }
  const key = (email: string, provenAt: Date | null) => ({
    method: PASSWORD_METHOD,
    subject: email,
    email,
    secret: `hash`,
    provenAt,
  })
  const proven = await store.createUserWithKey(key(`bea@example.com`, new Date(`2026-10-01`)))
  const unproven = await store.createUserWithKey(key(`ann@example.com`, null))
  const db = { authStore: store }
  return {
    db,
    store,
    proved,
    provenUserId: proven.user.id,
    unprovenUserId: unproven.user.id,
    provenKey: proven.key.id,
    unprovenKey: unproven.key.id,
  }
}

Deno.test(`prove marks an unproven address proven and reports that it changed`, async () => {
  const { db, store, proved, unprovenKey } = await storeWithAddresses()

  expect(await prove(db, `ann@example.com`)).toBe(true)

  expect(proved).toEqual([unprovenKey])
  expect((await store.findKey(PASSWORD_METHOD, `ann@example.com`))?.provenAt).not.toBeNull()
})

Deno.test(`prove does not prove again an address that is proven already, nor one with no password key`, async () => {
  const { db, store, proved } = await storeWithAddresses()
  await store.createUserWithKey({
    method: `google`,
    subject: `cat@example.com`,
    email: `cat@example.com`,
    secret: null,
    provenAt: null,
  })

  expect(await prove(db, `bea@example.com`)).toBe(false)
  expect(await prove(db, `nobody@example.com`)).toBe(false)
  expect(await prove(db, `cat@example.com`)).toBe(false)

  expect(proved).toEqual([])
})

Deno.test(`prove skips an unproven key that belongs to another user when userId is given`, async () => {
  const { db, store, proved, provenUserId, unprovenUserId, unprovenKey } =
    await storeWithAddresses()

  expect(await prove(db, `ann@example.com`, provenUserId)).toBe(false)
  expect(proved).toEqual([])
  expect((await store.findKey(PASSWORD_METHOD, `ann@example.com`))?.provenAt).toBeNull()

  expect(await prove(db, `ann@example.com`, unprovenUserId)).toBe(true)
  expect(proved).toEqual([unprovenKey])
  expect((await store.findKey(PASSWORD_METHOD, `ann@example.com`))?.provenAt).not.toBeNull()
})

Deno.test(`signUp creates an account with no session and throws SignUpRefusedError on duplicate`, async () => {
  const authStore = new MemoryAuthStore()
  const sessionCalls: string[] = []
  const tx = {
    authStore,
    user: {
      createForAuthUser: (id: number, data: UserBase): Promise<User> => {
        const now = new Date()
        return Promise.resolve({
          id,
          ...data,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          blockedAt: null,
          guestSince: null,
          pictureState: null,
        })
      },
    },
    group: { createFirst: () => Promise.resolve() },
    starterData: { queue: () => Promise.resolve() },
    authAudit: { insert: () => Promise.resolve() },
    sessionStore: new Proxy({}, {
      get: (_target, prop) => () => {
        sessionCalls.push(String(prop))
        throw new Error(`unexpected sessionStore.${String(prop)} call`)
      },
    }),
  }
  const db = {
    ...tx,
    begin: <T>(fn: (dbTx: AppDbBase) => Promise<T>) => fn(tx as unknown as AppDbBase),
  } as unknown as AppDbBase
  const hasher: PasswordHasher = {
    hash: (password) => Promise.resolve(`hashed:${password}`),
    verify: () => Promise.resolve({ valid: false, needsRehash: false }),
  }

  const userId = await signUp(db, `p`.repeat(32), `new@example.com`, `secret`, hasher)

  expect(userId).toBeGreaterThan(0)
  expect(sessionCalls).toEqual([])
  expect((await authStore.findKey(PASSWORD_METHOD, `new@example.com`))?.userId).toBe(userId)
  await expect(signUp(db, `p`.repeat(32), `new@example.com`, `secret`, hasher))
    .rejects.toThrow(SignUpRefusedError)
})
