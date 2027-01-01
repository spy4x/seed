/**
 * Sign-in methods reporting (`createOAuthOperations().methods`): `emailLink` and `canUnlink`
 * must come from the same key snapshot and proven-address facts so they cannot disagree
 * (spy4x/seed#1606).
 */
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { AuthKey, AuthStore } from "@spy4x/server/auth"
import { createGoogleOAuthProvider } from "@spy4x/server/auth/oauth-google"
import { EMAIL_CODE_METHOD } from "@spy4x/server/auth/email-code"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { SecondFactorStatus, SessionStatus } from "@spy4x/server/sign-in"
import {
  PROVIDER_PROOF_MINUTES,
  SIGN_IN_LINK_METHOD,
  UserMFAStatus,
  UserRole,
} from "@domain/identity"
import { PASSKEY_METHOD } from "@server/auth/passkeys.ts"
import { createOAuthOperations, type OAuthInternals } from "./oauth-sign-in.ts"
import type { AppAuthState } from "./sign-in.ts"

const NOW = new Date("2026-12-01T10:00:00.000Z")

function makeKey(partial: Partial<AuthKey> & Pick<AuthKey, "id" | "method">): AuthKey {
  return {
    userId: 1,
    subject: `sub-${partial.id}`,
    email: null,
    secret: null,
    provenAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...partial,
  }
}

function makeState(keyId: number): AppAuthState {
  return {
    user: {
      id: 1,
      firstName: "Ada",
      lastName: "Lovelace",
      lastLoginAt: NOW,
      mfa: UserMFAStatus.NOT_CONFIGURED,
      role: UserRole.VIEWER,
      createdAt: NOW,
      updatedAt: NOW,
      deletedAt: null,
    },
    session: {
      id: 10,
      userId: 1,
      keyId,
      tokenHash: "hash",
      status: SessionStatus.Active,
      secondFactor: SecondFactorStatus.NotRequired,
      expiresAt: new Date(NOW.getTime() + 3600_000),
    },
  }
}

function makeOperations(
  listKeys: (userId: number) => Promise<AuthKey[]>,
  sessions: { id: number; createdAt: Date }[] = [],
) {
  const authStore = {
    listKeys,
    findKeyById: async (keyId: number) =>
      (await listKeys(1)).find((key) => key.id === keyId) ?? null,
  } as unknown as AuthStore
  const own = {
    db: {
      authStore,
      sessionStore: {},
      passkeys: { list: () => Promise.resolve([]) },
    },
    sessionsOver: () => ({ listForUser: () => Promise.resolve(sessions) }),
    endReplaced: () => Promise.resolve(),
    cookie: {},
    cookieSecret: "a".repeat(32),
    secureCookie: false,
    auditRow: () => ({}),
    deviceOf: () => ({}),
    secondFactorFor: () => () => Promise.resolve(SecondFactorStatus.NotRequired),
    secondFactorAtSignUp: () => Promise.resolve(SecondFactorStatus.NotRequired),
    waitingForCode: () => Promise.resolve(null),
    isRefusal: () => false,
    startInGroup: () => Promise.resolve(false),
  } as unknown as OAuthInternals
  return createOAuthOperations(
    {
      providers: [createGoogleOAuthProvider({ clientId: "id", clientSecret: "secret" })],
      origin: "https://app.example.com",
      clock: { now: () => NOW.getTime() },
    },
    own,
  )
}

describe("fresh passkey proof for removing an authenticator", () => {
  const cutoff = NOW.getTime() - PROVIDER_PROOF_MINUTES * 60_000
  const session = { id: 10, createdAt: new Date(cutoff + 1) }
  const passkey = makeKey({ id: 1, method: PASSKEY_METHOD })
  for (
    const [name, keys, sessions, expected] of [
      ["accepts just before expiry", [passkey], [session], true],
      ["refuses at expiry", [passkey], [{ id: 10, createdAt: new Date(cutoff) }], false],
      ["refuses after expiry", [passkey], [{ id: 10, createdAt: new Date(cutoff - 1) }], false],
      ["refuses a missing session", [passkey], [], false],
      ["refuses another session", [passkey], [{ ...session, id: 11 }], false],
      ["refuses a missing key", [], [session], false],
      ["refuses another key", [{ ...passkey, id: 2 }], [session], false],
      ["refuses another user's key", [{ ...passkey, userId: 2 }], [session], false],
    ] as const
  ) {
    it(name, async () => {
      const ops = makeOperations(() => Promise.resolve([...keys]), [...sessions])
      expect(await ops.confirmedByPasskey(makeState(1))).toBe(expected)
    })
  }

  it("refuses another user's session", async () => {
    const ops = makeOperations(() => Promise.resolve([passkey]), [session])
    const state = makeState(1)
    state.session.userId = 2
    expect(await ops.confirmedByPasskey(state)).toBe(false)
  })

  for (const method of [SIGN_IN_LINK_METHOD, "oauth:google", PASSWORD_METHOD]) {
    it(`refuses a fresh ${method} sign-in as passkey proof`, async () => {
      const ops = makeOperations(() => Promise.resolve([{ ...passkey, method }]), [session])
      expect(await ops.confirmedByPasskey(makeState(1))).toBe(false)
    })
  }
})

describe("OAuthOperations.methods emailLink and canUnlink agreement (#1606)", () => {
  it("reports emailLink true when a proven key outlives the sole active method alongside an unproven password row", async () => {
    const keys: AuthKey[] = [
      makeKey({ id: 1, method: PASSWORD_METHOD, secret: null, email: null, provenAt: null }),
      makeKey({ id: 2, method: PASSKEY_METHOD }),
      makeKey({ id: 3, method: EMAIL_CODE_METHOD, email: "ada@example.com", provenAt: NOW }),
    ]
    const ops = makeOperations(() => Promise.resolve(keys))

    const result = await ops.methods(makeState(2))

    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([["passkey", true]])
    expect(result.emailLink).toBe(true)
  })

  it("reports emailLink true for an unconfirmed password account with a proven Google key", async () => {
    const keys: AuthKey[] = [
      makeKey({
        id: 1,
        method: PASSWORD_METHOD,
        secret: "hash",
        email: "unproven@example.com",
        provenAt: null,
      }),
      makeKey({ id: 2, method: "oauth:google", email: "ada@example.com", provenAt: NOW }),
    ]
    const ops = makeOperations(() => Promise.resolve(keys))

    const result = await ops.methods(makeState(2))

    expect(result.emailLink).toBe(true)
    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([
      ["password", false],
      ["google", true],
    ])
  })

  it("reads keys once so emailLink and canUnlink never come from different snapshots", async () => {
    let calls = 0
    const snapshots: AuthKey[][] = [
      [
        makeKey({ id: 1, method: "oauth:google" }),
        makeKey({ id: 2, method: EMAIL_CODE_METHOD, email: "ada@example.com", provenAt: NOW }),
      ],
      [
        makeKey({ id: 1, method: "oauth:google" }),
      ],
    ]
    const ops = makeOperations(() => {
      const next = snapshots[Math.min(calls, snapshots.length - 1)]
      calls++
      return Promise.resolve(next)
    })

    const result = await ops.methods(makeState(1))

    // `proofUntil` calls `findKeyById` which uses `listKeys` in our stub; `methods` itself must
    // compute both `emailLink` and `canUnlink` from the one key list read for `describe`.
    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([["google", true]])
    expect(result.emailLink).toBe(true)
  })

  it("reports emailLink true and canUnlink false when the sole Google key itself holds the only proven email", async () => {
    const keys: AuthKey[] = [
      makeKey({ id: 1, method: "oauth:google", email: "ada@example.com", provenAt: NOW }),
    ]
    const ops = makeOperations(() => Promise.resolve(keys))

    const result = await ops.methods(makeState(1))

    expect(result.emailLink).toBe(true)
    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([["google", false]])
  })

  it("reports emailLink true and canUnlink true when a separate sign-in-link key holds the proven email", async () => {
    const keys: AuthKey[] = [
      makeKey({ id: 1, method: PASSKEY_METHOD }),
      makeKey({ id: 2, method: SIGN_IN_LINK_METHOD, email: "ada@example.com", provenAt: NOW }),
    ]
    const ops = makeOperations(() => Promise.resolve(keys))

    const result = await ops.methods(makeState(1))

    expect(result.emailLink).toBe(true)
    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([["passkey", true]])
  })

  it("reports emailLink false and canUnlink false when the sole passkey has no proven email", async () => {
    const keys: AuthKey[] = [
      makeKey({ id: 1, method: PASSKEY_METHOD }),
    ]
    const ops = makeOperations(() => Promise.resolve(keys))

    const result = await ops.methods(makeState(1))

    expect(result.emailLink).toBe(false)
    expect(result.methods.map((m) => [m.kind, m.canUnlink])).toEqual([["passkey", false]])
  })
})
