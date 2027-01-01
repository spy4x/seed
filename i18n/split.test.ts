/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { splitCatalogs } from "./split.ts"

const catalog = (body: string) =>
  `import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
${body}
} satisfies Catalog
`
const auth = `  // The button
  "AuthScreen.go":
    "Go",`
const product = `  /* Custom text */
  "Shop.items": {
    one: "one item",
    other: "many items",
  },`
const lock = `Shop.items\t0123456789abcdef\n`

Deno.test(`split keeps comments, multiline messages, product keys and their stamps`, async () => {
  const files = await splitCatalogs({
    "en.ts": catalog(`${auth}\n${product}`),
    "de.ts": catalog(product),
    "de.lock": lock,
  })
  expect(files[`auth/en.ts`]).toBe(catalog(auth))
  expect(files[`product/en.ts`]).toBe(catalog(product))
  expect(files[`product/de.ts`]).toBe(catalog(product))
  expect(files[`product/de.lock`]).toBe(lock)
  expect(files[`auth/de.ts`]).toContain(`export default {}`)
  expect(files[`auth/de.lock`]).toBe(``)
})

Deno.test(`split refuses broken modules, repeated keys, bad stamps and existing features`, async () => {
  const invalid: Record<string, string>[] = [
    { "de.ts": catalog(`  "Shop.items": ,`) },
    { "de.ts": catalog(`${product}\n${product}`) },
    { "de.lock": `bad\n` },
    { "de.lock": lock + lock },
    { "auth/en.ts": catalog(auth) },
  ]
  for (const input of invalid) {
    await expect(splitCatalogs({ "en.ts": catalog(auth), ...input })).rejects.toThrow()
  }
})
