import type postgres from "postgres"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import type { BlogPostStatus } from "@domain/blog"
import type { Language } from "@domain/identity"
import { queueDueBlogJobs } from "./blog-publish-job.ts"

/** One sample post for local work, with its publish time counted from the seed's moment. */
interface SamplePost {
  id: string
  slug: string
  title: string
  description: string
  tldr: string[]
  topic: string
  bodyMd: string
  language: Language
  status: BlogPostStatus
  /** Days from now when it goes live; `null` for a draft. */
  liveInDays: number | null
}

/**
 * Sample blog posts for local work: one scheduled post and one draft, so every status of the
 * admin blog list shows on a fresh development stack beside Seed's own published posts. The ids
 * are fixed, so seeding again adds nothing. The public demo seeds none: its blog holds only
 * Seed's own post files.
 */
export const SAMPLE_POSTS: readonly SamplePost[] = [
  {
    id: `01a1658a-5fe8-7f47-9c53-042020858511`,
    language: `en`,
    slug: `scheduled-jobs-explained`,
    title: `Scheduled jobs, explained`,
    description: `How the server runs work in the background: one-off, delayed and repeating jobs.`,
    tldr: [`Jobs run in the worker, never in a request.`, `Every job is retried until it works.`],
    topic: `Engineering`,
    status: `scheduled`,
    liveInDays: 7,
    bodyMd: `Some work should not make a person wait: sending an email, cleaning up old rows.

## Three kinds of job

- **One-off**: runs as soon as the worker is free.
- **Delayed**: runs at a time you choose.
- **Repeating**: runs on a schedule, such as every night at 03:00 UTC.

Read the code in \`libs/server/jobs\` to see how a job is added.
`,
  },
  {
    id: `01a1658a-5fe8-7cd2-bd98-1316372f4646`,
    language: `en`,
    slug: `draft-pricing-notes`,
    title: `Draft: how we think about pricing`,
    description: `Notes on pricing a product that is free to self-host. Not published yet.`,
    tldr: [],
    topic: `Product`,
    status: `draft`,
    liveInDays: null,
    bodyMd: `## Open questions

- What does the paid cloud include?
- Do teams pay per seat or per workspace?

More soon.
`,
  },
]

/**
 * Writes {@link SAMPLE_POSTS} by `authorId` with their times counted from `now`, and queues the
 * scheduled post's publish job. A post that exists already is left as it is, so running it again
 * adds nothing. Development only (`deno task db:seed`): the public demo seeds none. Answers how
 * many posts it wrote.
 */
export async function seedSamplePosts(
  sql: postgres.Sql,
  authorId: number,
  now = new Date(),
): Promise<number> {
  let written = 0
  for (const post of SAMPLE_POSTS) {
    const publishAt = post.liveInDays === null
      ? null
      : new Date(now.getTime() + post.liveInDays * ONE_DAY_IN_MILLISECONDS)
    const rows = await sql`
      INSERT INTO blog_posts (
        id, slug, title, description, tldr, topic, body_md, language, translation_of, status,
        publish_at, published_at, author_id, author_name, created_at, updated_at
      ) VALUES (
        ${post.id}, ${post.slug}, ${post.title}, ${post.description},
        ${post.tldr}::text[], ${post.topic}, ${post.bodyMd}, ${post.language}, NULL,
        ${post.status}, ${publishAt}, NULL, ${authorId},
        (SELECT NULLIF(btrim(concat_ws(' ', first_name, last_name)), '')
          FROM users WHERE id = ${authorId}),
        ${now}, ${now}
      )
      ON CONFLICT DO NOTHING
    `
    written += rows.count
  }
  await queueDueBlogJobs(sql)
  return written
}
