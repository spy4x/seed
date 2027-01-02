/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { PublicBlogComment, PublicBlogPost } from "@domain/blog"
import { DEFAULT_LANGUAGE, LANGUAGES, SITE_LANGUAGES } from "@domain/identity"
import { BLOG_POST_NOT_FOUND, createPublicBlogRoute, type PublicBlogReads } from "./blog.ts"
import { apiError } from "../_testing/api-error.ts"
import { createStagedApi } from "../staged.ts"
import { createKvStore, type RateLimitStore } from "@spy4x/platform/rate-limit"
import {
  createPublicReadRateLimit,
  PUBLIC_READS_PER_IP,
  STORE_FAILURE_REPORT_INTERVAL_MS,
} from "../middlewares/public-read-rate-limit.ts"

const post: PublicBlogPost = {
  slug: `hello-world`,
  language: `en`,
  title: `Hello`,
  description: `A post.`,
  topic: null,
  publishedAt: `2026-10-20T10:00:00.000Z`,
  updatedAt: null,
  readingMinutes: 1,
  seoTitle: null,
  tldr: [],
  coverUrl: null,
  coverFile: null,
  coverAlt: null,
  relatedFeature: null,
  segments: [{ kind: `html`, html: `<p>Hi</p>` }],
  headings: [],
  authorName: `Maya Chen`,
  authorUrl: null,
  translations: [],
  video: null,
}

/** An image whose widths are all made, one with only its first, and one the reads do not know. */
const FINISHED = `019a2f6c-0c00-7000-8000-00000000b001`
const STARTED = `019a2f6c-0c00-7000-8000-00000000b002`
const UNKNOWN = `019a2f6c-0c00-7000-8000-00000000b003`
const WEBP = new TextEncoder().encode(`RIFF\u0000\u0000\u0000\u0000WEBPVP8 `)
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])
const comment: PublicBlogComment = {
  id: `019a2f6c-0c00-7000-8000-00000000d001`,
  authorName: `Maya Chen`,
  body: `Nice post.`,
  createdAt: `2026-12-16T10:00:00.000Z`,
}

/** A rate-limit store in memory, fresh for each test. */
function memoryStore(): RateLimitStore {
  const entries = new Map<string, unknown>()
  return createKvStore({
    backend: {
      get: (key) => Promise.resolve(entries.get(key)),
      set: (key, value) => Promise.resolve(void entries.set(key, value)),
      delete: (key) => Promise.resolve(void entries.delete(key)),
    },
  })
}

/** A rate-limit store whose every call fails, as Valkey does during an outage. */
function brokenStore(): RateLimitStore {
  return createKvStore({
    backend: {
      get: () => Promise.reject(new Error(`valkey down`)),
      set: () => Promise.reject(new Error(`valkey down`)),
      delete: () => Promise.reject(new Error(`valkey down`)),
    },
  })
}

/** A request from the client at `ip`, as the website forwards it. */
const from = (ip: string, path = `/posts`) =>
  new Request(`http://local${path}`, {
    headers: { "x-real-ip": ip },
  })

/** The public route over fake reads that record every call. */
function buildApp(limit?: Parameters<typeof createPublicBlogRoute>[1]) {
  const calls: unknown[][] = []
  const reads: PublicBlogReads = {
    list: (topic) => (calls.push([`list`, topic]), Promise.resolve([])),
    get: (
      slug,
    ) => (calls.push([`get`, slug]),
      Promise.resolve(slug === post.slug ? { post, readNext: [] } : null)),
    moved: (
      slug,
    ) => (calls.push([`moved`, slug]),
      Promise.resolve(slug === `old-hello` ? { language: `de`, slug: `hallo-welt` } : null)),
    topics: () => (calls.push([`topics`]), Promise.resolve([])),
    feed: (language) => (calls.push([`feed`, language]), Promise.resolve([])),
    image: (id, file) => {
      calls.push([`image`, id, file])
      const final = file !== `widest.webp` || id === FINISHED
      return Promise.resolve(
        id === UNKNOWN ? null : { bytes: WEBP, contentType: `image/webp`, final },
      )
    },
    comments: (
      slug,
    ) => (calls.push([`comments`, slug]), Promise.resolve(slug === post.slug ? [comment] : null)),
    videoThumbnail: (slug) => {
      calls.push([`videoThumbnail`, slug])
      if (slug === post.slug) return Promise.resolve({ bytes: PNG, contentType: `image/png` })
      if (slug === `jpeg-post`) return Promise.resolve({ bytes: JPEG, contentType: `image/jpeg` })
      return Promise.resolve(null)
    },
  }
  return { app: createPublicBlogRoute(reads, limit), calls, reads }
}

for (const language of SITE_LANGUAGES) {
  it(`reads the feed for the requested site language ${language}`, async () => {
    const { app, calls } = buildApp()
    await app.request(`/feed?language=${language}`)
    expect(calls).toEqual([[`feed`, language]])
  })
}

it(`reads the feed in the default language when the query is omitted`, async () => {
  const { app, calls } = buildApp()
  await app.request(`/feed`)
  expect(calls).toEqual([[`feed`, DEFAULT_LANGUAGE]])
})

const unserved = LANGUAGES.filter((language) => !SITE_LANGUAGES.includes(language))
for (const language of [...unserved, `xx`, ``]) {
  it(`answers an empty feed without a read for ?language=${language}`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`/feed?language=${language}`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ posts: [] })
    expect(calls).toEqual([])
  })
}

it(`staged blog serves a published post and hides missing posts and drafts`, async () => {
  const { reads, calls } = buildApp()
  const app = createStagedApi(reads, () => Promise.resolve(true))
  const response = await app.request(`/api/blog/posts/hello-world`)
  expect(response.status).toBe(200)
  expect(await response.json()).toEqual({ post, readNext: [] })
  for (const slug of [`missing`, `draft`]) {
    expect((await app.request(`/api/blog/posts/${slug}`)).status).toBe(404)
  }
  expect(calls).toEqual([
    [`get`, `hello-world`],
    [`get`, `missing`],
    [`moved`, `missing`],
    [`get`, `draft`],
    [`moved`, `draft`],
  ])
})

describe(`public blog routes`, () => {
  it(`answers the approved comments of a live post`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`/posts/hello-world/comments`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ comments: [comment] })
    expect(calls).toEqual([[`comments`, `hello-world`]])
  })

  it(`answers 404 for the comments of a post that is not live or has no valid slug`, async () => {
    const { app, calls } = buildApp()

    for (const slug of [`a-draft`, `Not_A_Slug`]) {
      const response = await app.request(`/posts/${slug}/comments`)
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(BLOG_POST_NOT_FOUND)
    }
    expect(calls).toEqual([[`comments`, `a-draft`]])
  })

  it(`serves PNG and JPEG video thumbnails with safe headers`, async () => {
    const { app, calls } = buildApp()
    const png = await app.request(`/posts/hello-world/video-thumbnail`)
    expect(png.status).toBe(200)
    expect(new Uint8Array(await png.arrayBuffer())).toEqual(PNG)
    expect(png.headers.get(`content-type`)).toBe(`image/png`)
    expect(png.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(png.headers.get(`content-security-policy`)).toBe(`sandbox; default-src 'none'`)
    expect(png.headers.get(`cache-control`)).toBe(`public, max-age=3600`)

    const jpeg = await app.request(`/posts/jpeg-post/video-thumbnail`)
    expect(jpeg.status).toBe(200)
    expect(new Uint8Array(await jpeg.arrayBuffer())).toEqual(JPEG)
    expect(jpeg.headers.get(`content-type`)).toBe(`image/jpeg`)
    expect(calls).toEqual([[`videoThumbnail`, `hello-world`], [`videoThumbnail`, `jpeg-post`]])
  })

  it(`answers 404 for a missing or draft video thumbnail and skips invalid slugs`, async () => {
    const { app, calls } = buildApp()
    for (const slug of [`a-draft`, `Not_A_Slug`]) {
      const response = await app.request(`/posts/${slug}/video-thumbnail`)
      expect(response.status).toBe(404)
      expect((await apiError(response)).message).toBe(BLOG_POST_NOT_FOUND)
    }
    expect(calls).toEqual([[`videoThumbnail`, `a-draft`]])
  })

  it(`answers a live post by its slug`, async () => {
    const { app } = buildApp()
    const response = await app.request(`/posts/hello-world`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ post, readNext: [] })
  })

  it(`answers 404 for a slug no live post has`, async () => {
    const { app } = buildApp()
    const response = await app.request(`/posts/a-draft`)

    expect(response.status).toBe(404)
    expect((await apiError(response)).message).toBe(BLOG_POST_NOT_FOUND)
  })

  it(`answers a slug a live post moved away from with the post's current address`, async () => {
    const { app } = buildApp()
    const response = await app.request(`/posts/old-hello`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ moved: { language: `de`, slug: `hallo-welt` } })
  })

  it(`looks for a moved post only when no live post has the slug`, async () => {
    const { app, calls } = buildApp()
    await app.request(`/posts/hello-world`)
    await app.request(`/posts/a-draft`)

    expect(calls).toEqual([[`get`, `hello-world`], [`get`, `a-draft`], [`moved`, `a-draft`]])
  })

  it(`answers 404 for an address that is no slug, without reading the database`, async () => {
    const { app, calls } = buildApp()

    expect((await app.request(`/posts/Hello%20World`)).status).toBe(404)
    expect((await app.request(`/posts/${`a`.repeat(101)}`)).status).toBe(404)
    expect(calls).toEqual([])
  })

  it(`answers an empty list for a topic containing NUL without reading posts`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`/posts?topic=x%00y`)

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ posts: [] })
    expect(calls).toEqual([])
  })

  it(`lists by topic, every post without one, and nothing for a topic too long to exist`, async () => {
    const { app, calls } = buildApp()
    await app.request(`/posts?topic=Product`)
    await app.request(`/posts?topic=`)
    const long = await app.request(`/posts?topic=${`a`.repeat(51)}`)

    expect(await long.json()).toEqual({ posts: [] })
    expect(calls).toEqual([[`list`, `Product`], [`list`, null]])
  })

  it(`serves an image's widest WebP for a minute while only its first width exists`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`/images/${STARTED}/widest.webp`)

    expect(response.status).toBe(200)
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(WEBP)
    expect(response.headers.get(`content-type`)).toBe(`image/webp`)
    expect(response.headers.get(`cache-control`)).toBe(`public, max-age=60`)
    expect(response.headers.get(`content-security-policy`)).toBe(`sandbox; default-src 'none'`)
    expect(response.headers.get(`x-content-type-options`)).toBe(`nosniff`)
    expect(calls).toEqual([[`image`, STARTED, `widest.webp`]])
  })

  it(`caches an image for a day once every width is made, and an exact width always`, async () => {
    const { app } = buildApp()
    const widest = await app.request(`/images/${FINISHED}/widest.webp`)
    const exact = await app.request(`/images/${STARTED}/480.avif`)

    expect(widest.headers.get(`cache-control`)).toBe(`public, max-age=86400`)
    expect(exact.headers.get(`cache-control`)).toBe(`public, max-age=86400`)
  })

  it(`answers 404 to an image the reads do not answer: unknown, refused or not processed`, async () => {
    const { app } = buildApp()
    const response = await app.request(`/images/${UNKNOWN}/widest.webp`)

    expect(response.status).toBe(404)
    expect((await apiError(response)).code).toBe(`not_found`)
  })

  it(`answers 404 to an image id that is no UUID, without reading the database`, async () => {
    const { app, calls } = buildApp()
    const response = await app.request(`/images/not-a-uuid/widest.webp`)

    expect(response.status).toBe(404)
    expect(calls).toEqual([])
  })

  it(`refuses a client past its read limit with 429 and Retry-After, and counts each IP apart`, async () => {
    const errors: unknown[] = []
    const { app, calls } = buildApp(createPublicReadRateLimit({
      store: memoryStore,
      onStoreError: (error) => errors.push(error),
      clock: () => 1_000_000,
    }))
    for (let i = 0; i < PUBLIC_READS_PER_IP; i++) {
      const path = [`/posts`, `/posts/hello-world`, `/topics`, `/feed`][i % 4]
      expect((await app.request(from(`192.0.2.1`, path))).status).toBe(200)
    }

    const refused = await app.request(from(`192.0.2.1`, `/feed`))
    expect(refused.status).toBe(429)
    expect(Number(refused.headers.get(`retry-after`))).toBeGreaterThan(0)
    expect(calls).toHaveLength(PUBLIC_READS_PER_IP)
    expect((await app.request(from(`192.0.2.2`))).status).toBe(200)
    expect(errors).toEqual([])
  })

  it(`lets reads through when the limit's store fails, and reports it`, async () => {
    const errors: unknown[] = []
    const { app } = buildApp(
      createPublicReadRateLimit({
        store: brokenStore,
        onStoreError: (error) => errors.push(error),
      }),
    )

    expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
    expect(errors).toHaveLength(1)
  })

  it(`logs many reads during one store outage as one error, not one per read`, async () => {
    let at = 1_000_000
    const errors: unknown[] = []
    const { app } = buildApp(
      createPublicReadRateLimit({
        store: brokenStore,
        onStoreError: (error) => errors.push(error),
        clock: () => at,
      }),
    )

    for (let i = 0; i < 20; i++) {
      expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
      at += 1_000
    }
    expect(errors).toHaveLength(1)
  })

  it(`logs a store outage again after a minute, with the reads it let through`, async () => {
    let at = 1_000_000
    const errors: unknown[] = []
    const { app } = buildApp(
      createPublicReadRateLimit({
        store: brokenStore,
        onStoreError: (error) => errors.push(error),
        clock: () => at,
      }),
    )

    await app.request(from(`192.0.2.1`))
    for (let i = 0; i < 4; i++) {
      at += 1_000
      await app.request(from(`192.0.2.1`))
    }
    expect(errors).toHaveLength(1)

    at += STORE_FAILURE_REPORT_INTERVAL_MS - 4_000
    expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
    expect(errors).toHaveLength(2)
    expect((errors[1] as Error).message).toBe(
      `5 public reads let through while the rate limit store kept failing`,
    )
  })

  it(`logs once when the limit's store recovers`, async () => {
    let at = 1_000_000
    let down = true
    const store = (): RateLimitStore =>
      createKvStore({
        backend: {
          get: () => down ? Promise.reject(new Error(`valkey down`)) : Promise.resolve(undefined),
          set: () => down ? Promise.reject(new Error(`valkey down`)) : Promise.resolve(),
          delete: () => down ? Promise.reject(new Error(`valkey down`)) : Promise.resolve(),
        },
      })
    const errors: unknown[] = []
    const recoveries: [number, number][] = []
    const { app } = buildApp(
      createPublicReadRateLimit({
        store,
        onStoreError: (error) => errors.push(error),
        onStoreRecovered: (outageMs, letThrough) => recoveries.push([outageMs, letThrough]),
        clock: () => at,
      }),
    )

    expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
    expect(errors).toHaveLength(1)

    at += 30_000
    down = false
    expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
    expect(recoveries).toEqual([[30_000, 0]])
    expect((await app.request(from(`192.0.2.1`))).status).toBe(200)
    expect(recoveries).toHaveLength(1)
  })
})
