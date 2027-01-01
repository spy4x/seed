import type postgres from "postgres"
import {
  BLOG_FEED_COUNT,
  BLOG_READ_NEXT_COUNT,
  type BlogProblem,
  type BlogTopic,
  type BlogTranslation,
  cutDurationSeconds,
  parseWebVttTranscript,
  PostVideoKind,
  PostVideoSendStatus,
  PostVideoStatus,
  type PublicBlogFeedItem,
  type PublicBlogPost,
  type PublicBlogPostSummary,
  type PublicBlogPostVideo,
} from "@domain/blog"
import { type Language, SITE_LANGUAGES } from "@domain/identity"
import { createLogger, type Logger } from "@spy4x/platform/universal/logger"
import { renderBlogBody } from "./render.ts"

/**
 * The public website's reads of the blog. Each reads only posts that are live: published,
 * and due (`publish_at` passed). A draft, a scheduled post and a post taken back are never read, and
 * no answer carries a post's id, its author's account or address, or its newsletter.
 */

interface SummaryRow {
  slug: string
  language: Language
  title: string
  description: string
  topic: string | null
  publishedAt: Date
  contentUpdatedAt: Date | null
  /** Stored by Postgres from the body (2026_12_12_0001_blog_reading_minutes.sql). */
  readingMinutes: number
  coverUrl: string | null
  coverFile: string | null
}

interface PostRow extends SummaryRow {
  id: string
  bodyMd: string
  translationOf: string | null
  seoTitle: string | null
  tldr: string[]
  coverAlt: string | null
  relatedFeature: string | null
  authorName: string | null
  authorUrl: string | null
}

/** The columns of a summary: never the body, which a list does not need. */
function summaryColumns(sql: postgres.Sql) {
  return sql`slug, language, title, description, topic, published_at, content_updated_at,
    reading_minutes, cover_url, cover_file`
}

/**
 * The condition every public read starts from. A post in a language the website does not serve is
 * left out: it has no address there, and it takes no place under a read's limit.
 */
export function live(sql: postgres.Sql) {
  return sql`status = 'published' AND publish_at <= now() AND published_at IS NOT NULL
    AND language IN ${sql([...SITE_LANGUAGES])}`
}

function toSummary(row: SummaryRow): PublicBlogPostSummary {
  return {
    slug: row.slug,
    language: row.language,
    title: row.title,
    description: row.description,
    topic: row.topic,
    publishedAt: row.publishedAt.toISOString(),
    updatedAt: row.contentUpdatedAt?.toISOString() ?? null,
    readingMinutes: row.readingMinutes,
    coverUrl: row.coverUrl,
    coverFile: row.coverFile,
  }
}

/** Newest first. Filter by topic after collecting each post's live translations across topics. */
export async function listPublicPosts(
  sql: postgres.Sql,
  topic: string | null,
): Promise<(PublicBlogPostSummary & { translations: BlogTranslation[] })[]> {
  const onTopic = topic === null ? sql`TRUE` : sql`topic = ${topic}`
  const rows = await sql<(SummaryRow & { translations: BlogTranslation[] })[]>`
    SELECT * FROM (
      SELECT ${summaryColumns(sql)}, id,
        COALESCE(json_agg(json_build_object('language', language, 'slug', slug)) OVER (
          PARTITION BY COALESCE(translation_of, id) ORDER BY language
          ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE CURRENT ROW
        ), '[]') AS translations
      FROM blog_posts
      WHERE ${live(sql)}
    ) posts
    WHERE ${onTopic}
    ORDER BY published_at DESC, id DESC
  `
  return rows.map((row) => ({ ...toSummary(row), translations: row.translations }))
}

interface VideoRow {
  youtubeId: string
  title: string | null
  description: string | null
  captionsKey: string | null
  thumbnailKey: string | null
  publishAt: Date | null
  sentAt: Date
  review: unknown
}

/**
 * The join and predicate selecting a live long video uploaded to YouTube for the current cut.
 * Reused by {@link readPublicPost} and {@link readPublicPostVideoThumbnail}.
 */
function publishedVideoJoin(sql: postgres.Sql) {
  return sql`
    FROM post_videos v
    JOIN post_video_sends s ON s.video_id = v.id
      AND s.cut_version = v.cut_version
      AND s.status = ${PostVideoSendStatus.SENT}
      AND s.external_video_id ~ '^[A-Za-z0-9_-]{11}$'
    JOIN blog_channels c ON c.id = s.channel_id
      AND c.kind = 'youtube'
    WHERE v.kind = ${PostVideoKind.VIDEO}
      AND v.status IN (${PostVideoStatus.APPROVED}, ${PostVideoStatus.PUBLISHED})
      AND COALESCE(v.publish_at, s.updated_at) <= now()
  `
}

function sniffVideoThumbnailType(bytes: Uint8Array): `image/png` | `image/jpeg` | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return `image/png`
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return `image/jpeg`
  }
  return null
}

/**
 * The live post at `slug`, rendered, with its live language versions, and up to
 * {@link BLOG_READ_NEXT_COUNT} others in its language to read next: the newest on its topic first,
 * then the newest of the rest. `null` when no live post has it.
 */
export async function readPublicPost(
  sql: postgres.Sql,
  slug: string,
  log: Logger = createLogger({ fields: { service: `blog` } }),
  readFile?: (key: string) => Promise<Uint8Array | null>,
): Promise<{ post: PublicBlogPost; readNext: PublicBlogPostSummary[] } | null> {
  const [row] = await sql<PostRow[]>`
    SELECT id, translation_of, slug, language, title, seo_title, description, tldr, topic,
      cover_url, cover_file, cover_alt, related_feature, body_md, published_at, content_updated_at,
      author_name, author_url, reading_minutes
    FROM blog_posts
    WHERE slug = ${slug} AND ${live(sql)}
  `
  if (!row) return null
  // The post and its translations share one original: the post itself, or the one it translates.
  const original = row.translationOf ?? row.id
  const [translations, next, videoRows] = await Promise.all([
    sql<BlogTranslation[]>`
      SELECT language, slug FROM blog_posts
      WHERE ${live(sql)} AND id <> ${row.id} AND (id = ${original} OR translation_of = ${original})
      ORDER BY language
    `,
    sql<SummaryRow[]>`
      SELECT ${summaryColumns(sql)}
      FROM blog_posts
      WHERE ${live(sql)} AND slug <> ${slug} AND language = ${row.language}
      ORDER BY (topic = ${row.topic}) IS TRUE DESC, published_at DESC, id DESC
      LIMIT ${BLOG_READ_NEXT_COUNT}
    `,
    sql<VideoRow[]>`
      SELECT s.external_video_id AS youtube_id, v.title, v.description,
        v.captions_key, v.thumbnail_key, v.publish_at, s.updated_at AS sent_at, v.review
      ${publishedVideoJoin(sql)}
        AND v.post_id = ${row.id}
      ORDER BY s.updated_at DESC, s.id DESC
      LIMIT 1
    `,
  ])
  const v = videoRows[0]
  let video: PublicBlogPostVideo | null = null
  if (v) {
    let parsedVtt: { transcript: string | null; durationSeconds: number | null } = {
      transcript: null,
      durationSeconds: null,
    }
    if (v.captionsKey && readFile) {
      const bytes = await readFile(v.captionsKey)
      if (bytes) parsedVtt = parseWebVttTranscript(new TextDecoder().decode(bytes))
    }
    video = {
      youtubeId: v.youtubeId,
      title: v.title ?? row.title,
      description: v.description ?? row.description,
      uploadDate: (v.publishAt ?? v.sentAt).toISOString(),
      durationSeconds: cutDurationSeconds(v.review) ?? parsedVtt.durationSeconds,
      hasThumbnail: v.thumbnailKey !== null,
      transcript: parsedVtt.transcript,
    }
  }
  const body = renderBlogBody(row.bodyMd)
  warnUnusableTags(slug, body.problems, log)
  return {
    post: {
      ...toSummary(row),
      seoTitle: row.seoTitle,
      tldr: [...row.tldr],
      coverAlt: row.coverAlt,
      relatedFeature: row.relatedFeature,
      segments: body.segments,
      headings: body.headings,
      authorName: row.authorName,
      authorUrl: row.authorUrl,
      translations: translations.map(({ language, slug }) => ({ language, slug })),
      video,
    },
    readNext: next.map(toSummary),
  }
}

/**
 * The thumbnail bytes and detected image type (`image/png` or `image/jpeg`) for the published
 * long video of the live post at `slug`, or `null` when unavailable.
 */
export async function readPublicPostVideoThumbnail(
  sql: postgres.Sql,
  readFile: (key: string) => Promise<Uint8Array | null>,
  slug: string,
): Promise<{ bytes: Uint8Array; contentType: `image/png` | `image/jpeg` } | null> {
  const [row] = await sql<{ thumbnailKey: string | null }[]>`
    SELECT v.thumbnail_key
    ${publishedVideoJoin(sql)}
      AND v.post_id = (SELECT id FROM blog_posts WHERE slug = ${slug} AND ${live(sql)})
    ORDER BY s.updated_at DESC, s.id DESC
    LIMIT 1
  `
  if (!row?.thumbnailKey) return null
  const bytes = await readFile(row.thumbnailKey)
  if (!bytes) return null
  const contentType = sniffVideoThumbnailType(bytes)
  return contentType ? { bytes, contentType } : null
}

/**
 * Where the post that once lived at `slug` lives now: its language and current slug, read
 * from `blog_slug_redirects` (2026_12_13_0002_blog_slug_redirects.sql). `null` when no post moved
 * from `slug`, and when the post that did is not live, so an old address never tells that a draft,
 * a scheduled or an unpublished post exists. The website asks only after {@link readPublicPost}
 * found no live post at `slug`, so a post's own address costs no extra read.
 */
export async function readMovedPost(
  sql: postgres.Sql,
  slug: string,
): Promise<BlogTranslation | null> {
  const [row] = await sql<BlogTranslation[]>`
    SELECT language, slug FROM blog_posts
    WHERE id = (SELECT post_id FROM blog_slug_redirects WHERE slug = ${slug}) AND ${live(sql)}
  `
  return row ? { language: row.language, slug: row.slug } : null
}

/** Every topic of a live post, with how many live posts it has, A to Z. */
export async function listPublicTopics(sql: postgres.Sql): Promise<BlogTopic[]> {
  return await sql<BlogTopic[]>`
    SELECT topic, COUNT(*)::int AS count FROM blog_posts
    WHERE ${live(sql)} AND topic IS NOT NULL
    GROUP BY topic
    ORDER BY lower(topic), topic
  `
}

/**
 * Logs one warning naming a live post's tag lines that show nothing: a tag in a list or a
 * quote, or one that does not read. The public website logs the tags no component accepts.
 */
function warnUnusableTags(slug: string, problems: BlogProblem[], log: Logger): void {
  if (problems.length === 0) return
  const lines = problems.map(({ line, tag, detail }) => `line ${line} <${tag}>: ${detail}`)
  log.warn(`Blog post tags show nothing`, { slug, problems: lines })
}

/** One live post of the feed, as {@link createPublicFeed} reads it. */
interface FeedRow extends SummaryRow {
  bodyMd: string
  authorName: string | null
}

/**
 * The {@link BLOG_FEED_COUNT} newest live posts of one language with their full body, for its RSS
 * feed, as one function per API process that keeps the last feed it rendered in each language.
 * Each call first reads the id and version of the feed's posts, a few bytes per post; while they
 * are the same as last time, the kept feed is answered without reading or rendering a body. A write
 * to a post bumps its version, and a post that goes live, is taken back or is deleted changes the
 * list, so a language's feed is read and rendered again exactly when it changed.
 */
export function createPublicFeed(
  sql: postgres.Sql,
): (language: Language) => Promise<PublicBlogFeedItem[]> {
  const kept = new Map<Language, { key: string; feed: PublicBlogFeedItem[] }>()
  return async (language) => {
    const versions = await sql<{ id: string; version: number }[]>`
      SELECT id, version FROM blog_posts
      WHERE ${live(sql)} AND language = ${language}
      ORDER BY published_at DESC, id DESC
      LIMIT ${BLOG_FEED_COUNT}
    `
    const key = versions.map(({ id, version }) => `${id}:${version}`).join(`,`)
    const last = kept.get(language)
    if (last?.key === key) return last.feed
    const feed = await listPublicFeed(sql, language)
    kept.set(language, { key, feed })
    return feed
  }
}

/** The {@link BLOG_FEED_COUNT} newest live posts of `language` with their full body, rendered. */
export async function listPublicFeed(
  sql: postgres.Sql,
  language: Language,
): Promise<PublicBlogFeedItem[]> {
  const rows = await sql<FeedRow[]>`
    SELECT ${summaryColumns(sql)}, body_md, author_name
    FROM blog_posts
    WHERE ${live(sql)} AND language = ${language}
    ORDER BY published_at DESC, id DESC
    LIMIT ${BLOG_FEED_COUNT}
  `
  return rows.map((row) => {
    const body = renderBlogBody(row.bodyMd)
    return {
      ...toSummary(row),
      segments: body.segments,
      headings: body.headings,
      authorName: row.authorName,
    }
  })
}
