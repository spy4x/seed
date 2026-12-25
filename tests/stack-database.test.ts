/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { checkIdentifier, stackDatabaseName } from "./stack-database.ts"

Deno.test(`stackDatabaseName adds 32 hex digits to the prefix and stays within 63 characters`, () => {
  for (
    const prefix of [`template_e2e`, `template_e2e_spa`, `template_e2e_app`, `template_runtimes`]
  ) {
    const name = stackDatabaseName(prefix)
    expect(name).toMatch(new RegExp(`^${prefix}_[0-9a-f]{32}$`))
    expect(name.length).toBeLessThanOrEqual(63)
  }
})

Deno.test(`stackDatabaseName returns another name on every call`, () => {
  expect(stackDatabaseName(`template_e2e`)).not.toBe(stackDatabaseName(`template_e2e`))
})

Deno.test(`stackDatabaseName rejects a prefix that is not a lowercase identifier`, () => {
  for (const prefix of [`a-b`, `Upper`, `a;b`, `a b`, ``, `1abc`, `a"b`, `a`.repeat(31)]) {
    expect(() => stackDatabaseName(prefix), `prefix "${prefix}"`).toThrow()
  }
})

Deno.test(`checkIdentifier rejects a database name with a quote, a semicolon or over 63 characters`, () => {
  for (const name of [`a"b`, `a;drop database x`, `a`.repeat(64), `a-b`, ``]) {
    expect(() => checkIdentifier(name, `name`), `name "${name}"`).toThrow()
  }
  expect(checkIdentifier(`a`.repeat(63), `name`)).toBe(`a`.repeat(63))
})
