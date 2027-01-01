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

Deno.test(`app and admin keep separate purchases and route only their own prefixes`, async () => {
  const purchases = `  "PurchaseList.title": "Sales",`
  const video = `  "AdminBlogVideo.title": "Video",`
  const files = { "en.ts": catalog(`${purchases}\n${auth}\n${video}`) }
  const app = await splitCatalogs(files, `app`)
  const admin = await splitCatalogs(files, `admin`)
  expect(app[`billing/en.ts`]).toBe(catalog(purchases))
  expect(admin[`billing/en.ts`]).toBe(catalog(purchases))
  expect(app[`product/en.ts`]).toBe(catalog(video))
  expect(admin[`product/en.ts`]).toBe(catalog(auth))
})

Deno.test(`admin joins blog-sharing with a valid binding and keeps its stamps`, async () => {
  const video = `  "AdminBlogVideo.title": "Video",`
  const stamp = `AdminBlogVideo.title\t0123456789abcdef\n`
  const files = await splitCatalogs({
    "en.ts": catalog(`${video}\n${product}`),
    "de.ts": catalog(video),
    "de.lock": stamp,
  }, `admin`)
  expect(files[`blog-sharing/de.ts`]).toBe(catalog(video))
  expect(files[`blog-sharing/de.lock`]).toBe(stamp)
  expect(files[`de.ts`]).toContain(`import blogSharingTexts from "./blog-sharing/de.ts"`)
  expect(files[`de.ts`]).toContain(`...blogSharingTexts,`)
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
