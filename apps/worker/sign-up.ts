import { Hono } from "hono"
import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import type { PasswordHasher } from "@spy4x/server/sign-in"
import { randomBase64Url } from "@spy4x/platform/tokens"
import type { AppDbBase } from "../api/services/db-base.ts"
import { createSignIn } from "../api/services/sign-in.ts"

/**
 * Raised when sign-up refuses to create an account that was expected not to exist, or when an
 * administrator's promotion reaches an account other than the one just created.
 */
export class SignUpRefusedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = `SignUpRefusedError`
  }
}

/**
 * Signs `email` up through the API's own sign-up and signs the new session out at once. Sign-up
 * sets a cookie, so it runs inside a request; Hono would answer a throw with a 500, so the error is
 * kept and rethrown here.
 *
 * @throws {SignUpRefusedError} When sign-up refuses to create the account.
 */
export async function signUp(
  db: AppDbBase,
  pepper: string,
  email: string,
  password: string,
  hasher?: PasswordHasher,
): Promise<number> {
  const signIn = createSignIn({
    db,
    pepper,
    hasher,
    // The session cookie never leaves this process and its session is signed out below.
    cookieSecret: randomBase64Url(32),
    secureCookie: false,
    sessionMinutes: 1,
    totpIssuer: `seed`,
  })
  let userId: number | null = null
  let failure: unknown = null
  const app = new Hono().post(`/`, async (c) => {
    try {
      userId = (await signIn.signUp(c, email, password))?.user.id ?? null
    } catch (error) {
      failure = error
    }
    return c.body(null, 204)
  })
  await app.request(`/`, { method: `POST` })
  if (failure) throw failure
  if (userId === null) throw new SignUpRefusedError(`sign-up refused to create the user "${email}"`)
  await db.sessionStore.signOutUser(userId, null)
  return userId
}

/**
 * Marks `email` proven, as a finished sign-up leaves it. When `userId` is given, proves the key
 * only if it belongs to that user. Answers `true` when an unproven key was proved, and `false` when
 * it was proven already or none matched.
 */
export async function prove(
  db: Pick<AppDbBase, "authStore">,
  email: string,
  userId?: number,
): Promise<boolean> {
  const key = await db.authStore.findKey(PASSWORD_METHOD, email)
  if (!key || key.provenAt !== null) return false
  if (userId !== undefined && key.userId !== userId) return false
  await db.authStore.proveKey(key.id, new Date())
  return true
}
