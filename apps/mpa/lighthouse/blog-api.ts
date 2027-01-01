import { Hono } from "hono"
import type { PublicBlogPost } from "@domain/blog"
import { renderBlogBody } from "@server/blog/render.ts"
import { readSeedPosts } from "@server/blog/seed-posts.ts"
import { fromFileUrl } from "@std/path"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { createPublicBlogRoute } from "../../api/routes/blog.ts"

/**
 * The public blog API for the Lighthouse run (run.sh), on the port given as the first argument:
 * the run's own fixture posts, read from their files in `posts/` next to this script, through the
 * API's own public routes, so `/blog` and a post page are measured with real content, without a
 * database. They are never Seed's posts, so a product that deletes those keeps this check working.
 * A fresh dummy ticket lets the run measure signup forms, including `/subscribe`.
 * Three sample quotes and one small picture, written here, let it measure the home page with its
 * testimonials.
 * Every other API address answers 404, which the website reads as "no answer".
 */
const FIXTURE_POSTS_DIR = fromFileUrl(new URL(`./posts/`, import.meta.url))
const VIDEO_POST_SLUG = `how-the-website-speed-check-works`

const now = new Date()
const published = (await readSeedPosts(denoFileSystem, FIXTURE_POSTS_DIR))
  .filter((post) => post.publishAt <= now)
  .sort((a, b) => b.publishAt.getTime() - a.publishAt.getTime())
const posts: PublicBlogPost[] = published
  .map((seed) => {
    const { fields } = seed
    const body = renderBlogBody(fields.bodyMd)
    const original = seed.translationOf ?? fields.slug
    return {
      slug: fields.slug,
      language: fields.language,
      title: fields.title,
      description: fields.description,
      topic: fields.topic,
      publishedAt: seed.publishAt.toISOString(),
      updatedAt: null,
      readingMinutes: body.readingMinutes,
      seoTitle: fields.seoTitle,
      tldr: fields.tldr,
      coverUrl: null,
      coverFile: seed.coverFile,
      coverAlt: fields.coverAlt,
      relatedFeature: fields.relatedFeature,
      segments: body.segments,
      headings: body.headings,
      authorName: seed.author,
      authorUrl: fields.authorUrl,
      translations: published
        .filter((other) =>
          other !== seed &&
          (other.fields.slug === original || other.translationOf === original)
        )
        .map(({ fields: { language, slug } }) => ({ language, slug })),
      video: fields.slug === VIDEO_POST_SLUG
        ? {
          youtubeId: `dQw4w9WgXcQ`,
          title: fields.title,
          description: fields.description,
          uploadDate: seed.publishAt.toISOString(),
          durationSeconds: 185,
          hasThumbnail: true,
          transcript:
            `This walkthrough shows how the website speed check runs on every pull request.\n\n` +
            `First it builds the site and serves fixture posts without a database.`,
        }
        : null,
    }
  })
const summary = (
  {
    slug,
    language,
    title,
    description,
    topic,
    publishedAt,
    updatedAt,
    readingMinutes,
    coverUrl,
    coverFile,
  }: PublicBlogPost,
) => ({
  slug,
  language,
  title,
  description,
  topic,
  publishedAt,
  updatedAt,
  readingMinutes,
  coverUrl,
  coverFile,
})

const blog = createPublicBlogRoute({
  list: (topic) =>
    Promise.resolve(posts.filter((p) => topic === null || p.topic === topic).map(summary)),
  get: (slug) => {
    const post = posts.find((p) => p.slug === slug)
    return Promise.resolve(
      post
        ? {
          post,
          readNext: posts.filter((p) => p !== post && p.language === post.language).map(summary),
        }
        : null,
    )
  },
  moved: () => Promise.resolve(null),
  topics: () => Promise.resolve([]),
  feed: (language) => Promise.resolve(posts.filter((p) => p.language === language)),
  image: () => Promise.resolve(null),
  comments: (slug) => Promise.resolve(posts.some((p) => p.slug === slug) ? [] : null),
  videoThumbnail: (slug) =>
    Promise.resolve(
      slug === VIDEO_POST_SLUG ? { bytes: VIDEO_POSTER, contentType: `image/png` } : null,
    ),
})

/** A 1280×720 solid dark-violet PNG so Lighthouse checks a 16:9 poster without distortion. */
const VIDEO_POSTER = Uint8Array.from(
  atob(
    `iVBORw0KGgoAAAANSUhEUgAABQAAAALQAQMAAAD1s08VAAAAA1BMVEUeETNdy/GmAAAAh0lEQVR42u3BMQEAAADCoP` +
      `VPbQlPoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` +
      `AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB4GsTfAAGc95RKAAAAAElFTk` +
      `SuQmCC`,
  ),
  (char) => char.charCodeAt(0),
)

const PICTURE_ID = `01900000-0000-7000-8000-000000000001`
/** A 96×96 two-colour PNG of a head and shoulders. */
const PICTURE = Uint8Array.from(
  atob(
    `iVBORw0KGgoAAAANSUhEUgAAAGAAAABgCAMAAADVRocKAAAABlBMVEXd1v5tKNmJlsH6AAAAzElEQVR4nO3XWwqF` +
      `MBRDUZ3/pP0U1PNOCpVkAHtBuVfrcWiapmmapj123uPWKcarjxU+8lDC6MMEsw8SnD5GYANuHyAE/bmwPRD2p4IA` +
      `HZF+RX/4H+z/sOMD9DfaD176/HsR/2bHv5vyb9cLvg8eBqGuaRts9XMCiZh5DOHm50SYnxGp/IBI93tCId8iiv2y` +
      `UO4XhUa/JLT6BaHZTwvtflIY9HMCGxj1E8KwHwtsYNyPBDYA6PsCG4D0PYENgPq2ICA6ItgJWYKA8+uILnmAC2vZ` +
      `rp7oAAAAAElFTkSuQmCC`,
  ),
  (char) => char.charCodeAt(0),
)

let ticket = 0
export const app = new Hono()
  .route(`/api/blog`, blog)
  .get(`/api/testimonials`, (ctx) =>
    ctx.json(
      [
        {
          message: `Sample quote: a long one, written to show how several paragraphs sit on the ` +
            `page. It says what the person built, what took longest and what they would change.` +
            `\n\nThe second paragraph follows a blank line, as a person would type it.`,
          quoteName: `Sample Person`,
          quotePictureId: PICTURE_ID,
        },
        {
          message: `Sample quote with a name and no picture.`,
          quoteName: `Another Sample Person`,
          quotePictureId: null,
        },
        { message: `Sample quote with no name.`, quoteName: null, quotePictureId: null },
      ],
      200,
      { "cache-control": `no-store` },
    ))
  .get(
    `/api/testimonials/pictures/${PICTURE_ID}`,
    (ctx) => ctx.body(PICTURE, 200, { "content-type": `image/png`, "cache-control": `no-store` }),
  )
  .get(`/api/subscribers/ticket`, (ctx) => ctx.json({ ticket: `fixture-${++ticket}` }))

if (import.meta.main) {
  Deno.serve({ port: Number(Deno.args[0]), hostname: `127.0.0.1` }, app.fetch)
}
