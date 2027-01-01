import { PASSWORD_METHOD } from "@spy4x/server/auth/password"
import { createPasswordHasher, type PasswordHasher } from "@spy4x/server/sign-in"
import { createPasswordAccount } from "@server/auth/password-sign-up.ts"
import type { AppDbBase } from "@server/db/db-base.ts"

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
 * Creates a password account for `email` through {@link createPasswordAccount}, without opening a
 * session or setting a cookie.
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
  const created = await createPasswordAccount({
    db,
    email,
    password,
    hasher: hasher ?? createPasswordHasher({ pepper }),
  })
  if (!created) throw new SignUpRefusedError(`sign-up refused to create the user "${email}"`)
  return created.user.id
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
