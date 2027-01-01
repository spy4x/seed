import { expect } from "@std/expect"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { readSeedPosts } from "@server/blog/seed-posts.ts"
import { LANGUAGES } from "@domain/identity"
import { BLOG_PATH, postPath } from "./blog.ts"
import { localePath } from "./languages.ts"
import { SITE_PAGES } from "./pages.ts"

interface LinkedPost {
  file: string
  fields: { bodyMd: string }
}

/** An inline link `](/path)` or a reference definition `[name]: /path`, on this site's origin or none. */
const INTERNAL_LINK =
  /(?:\]\(|^\[[^\]\n]+\]:[ \t]*)(https:\/\/seedsaas\.com(?=[/#?)\s]|$))?(\/[^)\s]*)?/gm

/**
 * The internal links in `posts` that resolve to nothing, as `<file>: <link>`, and how many links
 * were checked. A link is read without its fragment, query and trailing slash, and resolves when
 * `known` holds it or `fileExists` finds it in the site's static files. Links to other hosts are
 * not checked.
 */
async function deadLinks(
  posts: readonly LinkedPost[],
  known: ReadonlySet<string>,
  fileExists: (path: string) => Promise<boolean>,
): Promise<{ dead: string[]; checked: number }> {
  const dead: string[] = []
  let checked = 0
  for (const { file, fields } of posts) {
    for (const [, origin, link] of fields.bodyMd.matchAll(INTERNAL_LINK)) {
      if (!origin && !link) continue
      checked++
      const path = (link ?? `/`).replace(/[#?].*/, ``).replace(/(.)\/$/, `$1`) || `/`
      if (!known.has(path) && !(await fileExists(path))) dead.push(`${file}: ${path}`)
    }
  }
  return { dead, checked }
}

const known = new Set([`/`, `/pricing`, `/blog`, `/blog/hello`, `/de/blog/hello`])
const noFiles = () => Promise.resolve(false)
const post = (bodyMd: string): LinkedPost => ({ file: `a.md`, fields: { bodyMd } })
const dead = async (bodyMd: string) => (await deadLinks([post(bodyMd)], known, noFiles)).dead

Deno.test("a link to a missing post slug fails, naming the file and the link", async () => {
  expect(await dead(`See [this](/blog/missing).`)).toEqual([`a.md: /blog/missing`])
})

Deno.test("a link to an existing slug under another language's prefix passes", async () => {
  expect(await dead(`[Hallo](/de/blog/hello)`)).toEqual([])
})

Deno.test("a link with a fragment or a query resolves without it", async () => {
  expect(await dead(`[a](/pricing#plans) [b](/pricing?q=1) [c](/#top)`)).toEqual([])
})

Deno.test("a link with a trailing slash resolves without it", async () => {
  expect(await dead(`[a](/pricing/)`)).toEqual([])
})

Deno.test("a reference definition to a missing page fails", async () => {
  expect(await dead(`[a][p]\n\n[p]: /missing`)).toEqual([`a.md: /missing`])
})

Deno.test("a link to a missing page on https://seedsaas.com fails", async () => {
  expect(await dead(`[a](https://seedsaas.com/missing) [b](https://seedsaas.com)`)).toEqual([
    `a.md: /missing`,
  ])
})

Deno.test("a link to another host is not checked", async () => {
  expect(
    await deadLinks(
      [post(`[Deno](https://deno.com/missing)\n\n[d]: https://deno.com/x`)],
      known,
      noFiles,
    ),
  ).toEqual({
    dead: [],
    checked: 0,
  })
})

Deno.test("a link to an existing static file passes", async () => {
  const fileExists = (path: string) => Promise.resolve(path === `/shots/notes.webp`)
  expect(await deadLinks([post(`![Notes](/shots/notes.webp)`)], known, fileExists)).toEqual({
    dead: [],
    checked: 1,
  })
})

Deno.test("every internal link in a Seed post resolves to a page, a post or a static file", async () => {
  const posts = await readSeedPosts(denoFileSystem)
  const addresses = new Set<string>()
  const paths = [
    ...SITE_PAGES.map((page) => page.path),
    BLOG_PATH,
    ...posts.map(({ fields }) => postPath(fields.slug)),
  ]
  // Another language's address of a post redirects to the post's own, so it is not dead.
  for (const language of LANGUAGES) {
    for (const path of paths) addresses.add(localePath(language, path))
  }
  const staticFileExists = async (path: string) => {
    try {
      return (await Deno.stat(new URL(`./static${path}`, import.meta.url))).isFile
    } catch {
      return false
    }
  }
  const { dead, checked } = await deadLinks(posts, addresses, staticFileExists)
  expect(dead).toEqual([])
  // A test that finds no link proves nothing.
  expect(checked).toBeGreaterThan(0)
})
