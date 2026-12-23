import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { createTranslator } from "@spy4x/platform/universal/i18n"
import { authPasswordSchema } from "@domain/identity"
import errors from "@i18n/errors/en.ts"
import { refusedFields } from "./profile-validation.ts"

const t = createTranslator({ language: `en`, catalogs: [{ source: errors }] })

describe(`refusedFields`, () => {
  it(`says in the catalog's words how long a refused password must be`, () => {
    expect(refusedFields(t, authPasswordSchema, { password: `abcde` }))
      .toEqual({ password: `Use at least 8 characters.` })
  })

  it(`returns null for a password that passes`, () => {
    expect(refusedFields(t, authPasswordSchema, { password: `abcdefgh` })).toBeNull()
  })
})
