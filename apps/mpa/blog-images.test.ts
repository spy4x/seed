import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { App } from "@spy4x/preact-server"
import { blogImageAddress, type PublicBlogFeedItem } from "@domain/blog"
import { renderBlogBody } from "@server/blog/render.ts"
import Layout from "./routes/_layout.tsx"
import AppWrapper from "./routes/_app.tsx"
import { handler as imageFile } from "./routes/blog/images/[id]/[file].ts"
import { handler as rss } from "./routes/[[lang]]/rss.xml.ts"
import { pageMiddleware } from "./middleware.ts"
import type { State } from "./utils.ts"

const config = {
  apiUrl: `http://api:8000`,
  webAppOrigin: `https://www.example.com`,
  apiOrigin: `https://app.example.com`,
}
const site = config.webAppOrigin
const info = {
  remoteAddr: { transport: `tcp`, hostname: `192.0.2.7`, port: 4000 },
  completed: Promise.resolve(),
} as Deno.ServeHandlerInfo<Deno.NetAddr>
const view = (component: unknown) => component as Parameters<App<State>["appWrapper"]>[0]

const IMAGE = `019a2f6c-0c00-7000-8000-00000000b001`

/** What the fake API answers, by path; anything else is a 404. */
type Answers = Record<string, () => Response>

/** The image route and the RSS feed behind the website's middleware, over a fake API. */
function imageSite(answers: Answers) {
  const asked: string[] = []
  const fetch = ((input: string | URL | Request) => {
    const path = new URL(new Request(input).url).pathname
    asked.push(path)
    const answer = answers[path]
    return Promise.resolve(
      answer ? answer() : Response.json({ error: { code: `not_found` } }, { status: 404 }),
    )
  }) as typeof globalThis.fetch
  const handler = new App<State>()
    .use(pageMiddleware(config, fetch, () => false))
    .appWrapper(view(AppWrapper))
    .layout(`*`, view(Layout))
    .get(`/blog/images/:id/:file`, imageFile.GET!)
    .get(`/rss.xml`, rss.GET!)
    .handler()
  const get = async (path: string) => {
    const response = await handler(new Request(`${site}${path}`), info)
    return {
      status: response.status,
      type: response.headers.get(`content-type`),
      cache: response.headers.get(`cache-control`),
      body: await response.text(),
    }
  }
  return { get, asked }
}

/** Runs `run` with `console.error` silenced: an API failure is logged by design. */
async function quietly<T>(run: () => Promise<T>): Promise<T> {
  const original = console.error
  console.error = () => {}
  try {
    return await run()
  } finally {
    console.error = original
  }
}

describe(`an image in a blog post`, () => {
  it(`is served from the website's own host with the API's type and cache rule`, async () => {
    const { get, asked } = imageSite({
      [`/api/blog/images/${IMAGE}/widest.webp`]: () =>
        new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": `image/webp`, "cache-control": `public, max-age=60` },
        }),
    })
    const image = await get(blogImageAddress(IMAGE))

    expect(image.status).toBe(200)
    expect(image.type).toBe(`image/webp`)
    expect(image.cache).toBe(`public, max-age=60`)
    expect(asked).toEqual([`/api/blog/images/${IMAGE}/widest.webp`])
  })

  it(`is the 404 page for an image the API does not answer`, async () => {
    const { get } = imageSite({})

    expect((await get(blogImageAddress(IMAGE))).status).toBe(404)
  })

  it(`answers 502 when the API answers something that is no image`, async () => {
    const { get } = imageSite({
      [`/api/blog/images/${IMAGE}/960.webp`]: () =>
        new Response(`<script>`, { headers: { "content-type": `text/html` } }),
    })

    expect((await quietly(() => get(`/blog/images/${IMAGE}/960.webp`))).status).toBe(502)
  })

  it(`passes through 429 when the API rate-limits the image request`, async () => {
    const { get } = imageSite({
      [`/api/blog/images/${IMAGE}/960.webp`]: () =>
        new Response(`rate limited`, { status: 429, headers: { "content-type": `text/plain` } }),
    })

    expect((await quietly(() => get(`/blog/images/${IMAGE}/960.webp`))).status).toBe(429)
  })

  it(`asks the API nothing for an id that is no UUID or a name that is no width`, async () => {
    const { get, asked } = imageSite({})

    expect((await get(`/blog/images/not-a-uuid/widest.webp`)).status).toBe(404)
    expect((await get(`/blog/images/${IMAGE}/original`)).status).toBe(404)
    expect((await get(`/blog/images/${IMAGE}/..%2F..%2Fsecret`)).status).toBe(404)
    expect(asked).toEqual([])
  })

  it(`reaches an RSS reader at its absolute address on the website`, async () => {
    const body = renderBlogBody(`![A chart](${blogImageAddress(IMAGE)})`)
    const post: PublicBlogFeedItem = {
      slug: `charts`,
      language: `en`,
      title: `Charts`,
      description: `A post with a chart.`,
      topic: null,
      publishedAt: `2026-10-20T09:00:00.000Z`,
      updatedAt: null,
      readingMinutes: 1,
      coverUrl: null,
      coverFile: null,
      segments: body.segments,
      headings: body.headings,
      authorName: `Ada Lovelace`,
    }
    const { get } = imageSite({
      "/api/blog/posts": () => Response.json({ posts: [] }),
      // The fake answers by path alone, so the language query is not part of the key.
      "/api/blog/feed": () => Response.json({ posts: [post] }),
    })
    const feed = await get(`/rss.xml`)

    expect(feed.status).toBe(200)
    expect(feed.body).toContain(`src="${site}/blog/images/${IMAGE}/widest.webp"`)
  })
})
