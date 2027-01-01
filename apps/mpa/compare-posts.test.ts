// Seed's own site: see docs/start-a-product.md
import { expect } from "@std/expect"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { readSeedPosts } from "@server/blog/seed-posts.ts"
import { LANGUAGES } from "@domain/identity"
import { ALTERNATIVES_POSTS, GUIDE_POSTS } from "./compare-data.tsx"
import { localePath } from "./languages.ts"

/** The English original an alternatives post is or translates, such as `shipfast-alternatives`. */
const original = (post: { fields: { slug: string }; translationOf: string | null }) =>
  post.translationOf ?? post.fields.slug

const posts = await readSeedPosts(denoFileSystem)
const alternativesPosts = posts.filter((post) => original(post).endsWith(`-alternatives`))

Deno.test("/compare links each alternatives post by a slug that exists in the page's language", () => {
  const wrong = ALTERNATIVES_POSTS.flatMap(({ id, slugs }) =>
    LANGUAGES.filter((language) =>
      !posts.some((post) =>
        post.fields.slug === slugs[language] && post.fields.language === language &&
        original(post) === `${id}-alternatives`
      )
    ).map((language) => `${id} ${language}: ${slugs[language]}`)
  )
  expect(wrong).toEqual([])
})

Deno.test("/compare links each guide post by a slug that exists in the page's language", () => {
  const wrong = GUIDE_POSTS.flatMap(({ id, slugs }) =>
    LANGUAGES.filter((language) =>
      !posts.some((post) =>
        post.fields.slug === slugs[language] && post.fields.language === language &&
        original(post) === id
      )
    ).map((language) => `${id} ${language}: ${slugs[language]}`)
  )
  expect(wrong).toEqual([])
})

Deno.test("/compare links every alternatives post, so a new one cannot be left out", () => {
  // A filter that finds no post proves nothing.
  expect(alternativesPosts.length).toBeGreaterThan(0)
  const missing = alternativesPosts
    .filter((post) =>
      !ALTERNATIVES_POSTS.some(({ slugs }) => slugs[post.fields.language] === post.fields.slug)
    )
    .map((post) => post.file)
  expect(missing).toEqual([])
})

Deno.test("every alternatives post links back to /compare in its own language", () => {
  expect(alternativesPosts.length).toBeGreaterThan(0)
  const missing = alternativesPosts
    .filter((post) =>
      !post.fields.bodyMd.includes(`](${localePath(post.fields.language, `/compare`)})`)
    )
    .map((post) => post.file)
  expect(missing).toEqual([])
})
