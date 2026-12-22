import type postgres from "postgres"
import { live } from "@server/blog/public-blog.ts"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"

/** The sample comments: who writes (an index into the fake people), how many minutes ago, the text. */
const SAMPLE_COMMENTS: readonly { author: number; ago: number; body: string }[] = [
  { author: 0, ago: 50, body: `Clear and short. The part on setup saved me an hour.` },
  { author: 1, ago: 40, body: `Thanks for writing this down. Will you cover backups next?` },
  { author: 2, ago: 30, body: `Is this safe to run on a small server?` },
  { author: 3, ago: 20, body: `Great read, I shared it with my team.` },
]

/**
 * Writes a few waiting comments on the website's first live posts, so the demo's moderation queue
 * is not empty. None is approved: the posts are the real website's, and an approved comment would
 * show under them. The posts survive the nightly wipe and the comments do not (docs/demo.md). With
 * no live post it writes nothing.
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
    await sql`UPDATE blog_comments SET created_at = ${created} WHERE id = ${comment.id}`
  }
}
