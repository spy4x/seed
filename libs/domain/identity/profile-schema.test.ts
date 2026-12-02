/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { validate } from "@spy4x/validation"
import { userProfileBaseSchema } from "@domain/identity"

/** Asserts `name` is refused in either field, and only that field is named. */
function expectRefusedInEitherField(name: string) {
  const first = validate(userProfileBaseSchema, { firstName: name, lastName: "Lovelace" })
  expect(Object.keys(first.error?.errors ?? {})).toEqual([`firstName`])
  const last = validate(userProfileBaseSchema, { firstName: `Ada`, lastName: name })
  expect(Object.keys(last.error?.errors ?? {})).toEqual([`lastName`])
}

Deno.test(`userProfileBaseSchema: refuses a NUL or half a surrogate pair in either name`, () => {
  for (const name of [`A\u0000da`, `A\ud800da`]) expectRefusedInEitherField(name)
})

Deno.test(`userProfileBaseSchema: refuses a line break or a tab in either name`, () => {
  for (const name of [`Ada\nKing`, `Ada\tKing`, `Ada\rKing`, `Ada King`]) {
    expectRefusedInEitherField(name)
  }
})

Deno.test(`userProfileBaseSchema: refuses a bidi override in either name`, () => {
  expectRefusedInEitherField(`Ada‮King`)
})

Deno.test(`userProfileBaseSchema: says why a name with a line break is refused`, () => {
  const result = validate(userProfileBaseSchema, { firstName: `Ada\nKing`, lastName: `Lovelace` })
  expect(result.error?.errors.firstName?.[0]?.message).toContain(
    `must be one line with no hidden characters`,
  )
})

Deno.test(`userProfileBaseSchema: keeps an emoji, a ZWJ emoji and a Persian name with U+200C`, () => {
  for (const name of [`Ada 😀`, `👨‍👩‍👧`, `می‌خواهم`]) {
    const result = validate(userProfileBaseSchema, { firstName: name, lastName: name })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({ firstName: name, lastName: name })
  }
})
