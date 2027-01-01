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
  }, `app`)
  expect(files[`auth/en.ts`]).toBe(catalog(auth))
  expect(files[`product/en.ts`]).toBe(catalog(product))
  expect(files[`product/de.ts`]).toBe(catalog(product))
  expect(files[`product/de.lock`]).toBe(lock)
  expect(files[`auth/de.ts`]).toContain(`export default {}`)
  expect(files[`auth/de.lock`]).toBe(``)
})

Deno.test(`site joins feature pages with their stamps and leaves app keys in product`, async () => {
  const page = `  "FeaturePage.title":
    "Features",`
  const stamp = `FeaturePage.title\t0123456789abcdef\n`
  const files = await splitCatalogs({
    "en.ts": catalog(`${page}\n${auth}`),
    "de.ts": catalog(page),
    "de.lock": stamp,
  }, `site`)
  expect(files[`feature-pages/de.ts`]).toBe(catalog(page))
  expect(files[`feature-pages/de.lock`]).toBe(stamp)
  expect(files[`de.ts`]).toContain(`import featurePagesTexts from "./feature-pages/de.ts"`)
  expect(files[`de.ts`]).toContain(`...featurePagesTexts,`)
  expect(files[`product/en.ts`]).toBe(catalog(auth))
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
    await expect(splitCatalogs({ "en.ts": catalog(auth), ...input }, `app`)).rejects.toThrow()
  }
})
