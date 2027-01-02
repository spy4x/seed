import { authPasswordSchema } from "@domain/identity"
import { isDemoMode } from "@server/auth/demo-accounts.ts"

/** What the seed reads from the environment. */
export interface SeedOptions {
  pepper: string
  password: string
}

/** Raised when an environment variable the seed needs is missing or invalid. Never has a value. */
export class SeedConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = `SeedConfigError`
  }
}

/**
 * Reads and checks `AUTH_PEPPER` and `SEED_PASSWORD` (the development administrator's password),
 * with the API's rules for each. Both `db:seed` and `db:reset` require `ENV=dev`.
 * `db:reset` calls this before it drops anything.
 *
 * @throws {SeedConfigError} When a variable is missing or breaks its rule.
 */
export function readSeedOptions(env: Record<string, string | undefined>): SeedOptions {
  if (env.ENV !== `dev`) {
    throw new SeedConfigError(`ENV must be dev for db:seed. The worker seeds the public demo.`)
  }
  const pepper = env.AUTH_PEPPER ?? ``
  if (pepper.length < 32) {
    throw new SeedConfigError(`AUTH_PEPPER must be set to the API's value (32 characters or more)`)
  }
  const password = env.SEED_PASSWORD ?? ``
  if (!authPasswordSchema.allows({ password })) {
    throw new SeedConfigError(`SEED_PASSWORD must be set, 8 to 50 characters`)
  }
  return { pepper, password }
}

/**
 * The public demo's administrators (docs/demo.md): the API's pepper, which hashes their passwords
 * so the API accepts them, and the owner's private password, or `null` when only the public
 * administrator is seeded.
 */
export interface DemoAdmins {
  pepper: string
  privatePassword: string | null
}

/** The variables {@link readDemoAdmins} reads; the worker passes exactly these. */
export const DEMO_ADMIN_ENV_NAMES = [`DEMO_MODE`, `DEMO_ADMIN_PASSWORD`, `AUTH_PEPPER`] as const

/**
 * Reads the public demo's administrators (docs/demo.md): the API's `AUTH_PEPPER`, and
 * `DEMO_ADMIN_PASSWORD`, the owner's private one. `null` when the demo is off, so nobody is
 * seeded. The worker reads it at start, so a bad value stops it there instead of seeding nobody in
 * silence.
 *
 * @throws {SeedConfigError} When the pepper is missing or short, or the private password is set
 * but breaks sign-up's rule.
 */
export function readDemoAdmins(env: Record<string, string | undefined>): DemoAdmins | null {
  if (!isDemoMode(env)) return null
  const pepper = env.AUTH_PEPPER ?? ``
  if (pepper.length < 32) {
    throw new SeedConfigError(
      `AUTH_PEPPER must be set to the API's value (32 characters or more) on the public demo`,
    )
  }
  const password = env.DEMO_ADMIN_PASSWORD ?? ``
  if (password !== `` && !authPasswordSchema.allows({ password })) {
    throw new SeedConfigError(`DEMO_ADMIN_PASSWORD must be 8 to 50 characters`)
  }
  return { pepper, privatePassword: password === `` ? null : password }
}
