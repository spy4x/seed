/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { generateTotpSecret } from "@spy4x/server/sign-in"
import { createTotpSecrets } from "./totp-secret.ts"

const secrets = createTotpSecrets(`test-only-pepper-0123456789abcdef`)
const ADA = 1
const GRACE = 2

Deno.test("a sealed authenticator secret hides the secret, fits its column and opens again", async () => {
  const secret = generateTotpSecret()

  const stored = await secrets.seal(ADA, secret)

  expect(stored).toMatch(/^sealed:/)
  expect(stored).not.toContain(secret)
  // The column's CHECK constraint (`user_totp_secret_check`).
  expect(stored.length).toBeLessThanOrEqual(256)
  expect(await secrets.open(ADA, stored)).toBe(secret)
})

Deno.test("an authenticator secret stored before sealing opens as it is", async () => {
  const secret = generateTotpSecret()
  expect(await secrets.open(ADA, secret)).toBe(secret)
})

Deno.test("a sealed authenticator secret opens only for its user, whole, and with its pepper", async () => {
  const stored = await secrets.seal(ADA, generateTotpSecret())
  const otherPepper = createTotpSecrets(`another-test-only-pepper-0123456789`)

  expect(await secrets.open(GRACE, stored)).toBeNull()
  expect(await secrets.open(ADA, stored.slice(0, -8))).toBeNull()
  expect(await secrets.open(ADA, `sealed:`)).toBeNull()
  expect(await otherPepper.open(ADA, stored)).toBeNull()
})
