import type postgres from "postgres"
import { live } from "@server/blog/public-blog.ts"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"

/** The sample comments: who writes (an index into the fake people), when, and the text. */
const SAMPLE_COMMENTS: readonly { author: number; ago: number; approved: boolean; body: string }[] =
  [
    {
      author: 0,
      ago: 3 * 24 * 60,
      approved: true,
      body: `Clear and short. The part on setup saved me an hour.`,
    },
    {
      author: 1,
      ago: 2 * 24 * 60,
      approved: true,
      body: `Thanks for writing this down. Will you cover backups next?`,
    },
    { author: 2, ago: 90, approved: false, body: `Is this safe to run on a small server?` },
    { author: 3, ago: 20, approved: false, body: `Great read, I shared it with my team.` },
  ]

/**
 * Writes a few comments on the website's first live posts, some approved and some waiting, so the
 * demo's queue and the posts' comments are not empty. The posts survive the nightly wipe and the
 * comments do not (docs/demo.md). With no live post it writes nothing. The approved ones are
 * moved by a plain update, as the seed writes no audit row for a person it made up.
 */
export async function seedBlogComments(
  sql: postgres.Sql,
  userIds: readonly number[],
  now: Date,
): Promise<void> {
  const posts = await sql<{ slug: string }[]>`
    SELECT slug FROM blog_posts
    WHERE ${live(sql)}
    ORDER BY published_at DESC, id LIMIT 2`
  const comments = new PostgresBlogComments(sql)
  for (const [index, sample] of SAMPLE_COMMENTS.entries()) {
    const author = userIds[sample.author]
    const post = posts[index % posts.length]
    if (author === undefined || !post) continue
    const comment = await comments.create(post.slug, author, sample.body)
    if (!comment) continue
    const created = new Date(now.getTime() - sample.ago * 60_000)
    await sql`
      UPDATE blog_comments
      SET created_at = ${created},
        status = ${sample.approved ? `approved` : `pending`},
        moderated_at = ${sample.approved ? created : null}
      WHERE id = ${comment.id}`
  }
}
