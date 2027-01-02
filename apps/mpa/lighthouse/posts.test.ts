import { readFile, stat } from "node:fs/promises"
import { describe, expect, it } from "vitest"
import { fromFileUrl } from "@std/path"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { readSeedPosts } from "@server/blog/seed-posts.ts"
import type { PublicBlogPost, PublicBlogPostSummary } from "@domain/blog"
import { app } from "./blog-api.ts"

const calculator = `how-the-speed-check-measures-a-live-figure`
const guide = `how-the-website-speed-check-works`
const translation = `wie-der-speedtest-eine-interaktive-grafik-misst`

const read = (file: string) => readFile(fromFileUrl(new URL(file, import.meta.url)), `utf8`)
const fixtures = () =>
  readSeedPosts(denoFileSystem, fromFileUrl(new URL(`./posts/`, import.meta.url)))

describe(`the Lighthouse run's blog`, () => {
  it(`measures a published fixture post with a heading, a code block, a table and a link`, async () => {
    const posts = await fixtures()
    const measured = (JSON.parse(await read(`./lighthouserc.json`)).ci.collect.url as string[])
      .map((url) => new URL(url).pathname)
      .filter((path) => path.startsWith(`/blog/`))
    expect(measured.sort()).toEqual([`/blog/${calculator}`, `/blog/${guide}`])
    for (const post of posts) {
      expect(post.publishAt.getTime()).toBeLessThanOrEqual(Date.now())
      expect(post.fields.bodyMd).toMatch(/^## /m)
      expect(post.fields.bodyMd).toMatch(/^```/m)
      expect(post.fields.bodyMd).toMatch(/^\| .+ \|$/m)
      expect(post.fields.bodyMd).toMatch(/\]\(https:\/\//)
    }
  })

  it(`serves exactly the fixture posts, newest first`, async () => {
    const response = await app.request(`/api/blog/posts`)
    expect(response.status).toBe(200)
    const { posts }: { posts: PublicBlogPostSummary[] } = await response.json()
    expect(posts.map((post) => post.slug)).toEqual([translation, calculator, guide])
    expect(posts.map((post) => [post.slug, post.publishedAt]).sort()).toEqual(
      (await fixtures()).map((post) => [post.fields.slug, post.publishAt.toISOString()]).sort(),
    )
  })

  it(`serves the measured calculator with an English next read and a working German link`, async () => {
    const response = await app.request(`/api/blog/posts/${calculator}`)
    expect(response.status).toBe(200)
    const { post, readNext }: { post: PublicBlogPost; readNext: PublicBlogPostSummary[] } =
      await response.json()
    expect(post).toMatchObject({ language: `en`, slug: calculator })
    expect(post.segments).toContainEqual(
      expect.objectContaining({ kind: `component`, tag: `CostCalculator` }),
    )
    await stat(new URL(`../../../libs/ui/blog/islands/CostCalculator.tsx`, import.meta.url))
    expect(readNext.map((next) => [next.language, next.slug])).toEqual([[`en`, guide]])
    expect(post.translations).toEqual([{ language: `de`, slug: translation }])
    const linked = await app.request(`/api/blog/posts/${post.translations[0].slug}`)
    expect(linked.status).toBe(200)
    expect((await linked.json()).post).toMatchObject({ language: `de`, slug: translation })
  })

  it(`lets the blog API read only its fixture folder, never Seed's posts`, async () => {
    const script = await read(`./run.sh`)
    expect(script).toContain(`--allow-read="$HERE/posts" "$HERE/blog-api.ts"`)
    expect(script).not.toContain(`seed-posts`)
  })
})
