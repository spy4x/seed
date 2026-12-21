/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import {
  BLOG_COMMENT_AUDIT_KINDS,
  BLOG_COMMENT_MAX_LENGTH,
  BLOG_COMMENTS_PUBLIC_MAX,
} from "@domain/blog"
import { seedBlogComments } from "../../apps/worker/demo/blog-comments.ts"
import { PostgresBlogComments } from "@server/blog/postgres-comments.ts"
import { createTestDatabase, dropTestDatabase } from "./test-database.ts"

/**
 * The comments' repository (#625) against a real Postgres with every migration applied: a new
 * comment waits, only approved ones are listed, a post that is not live takes none, moderation is
 * idempotent and audited, and a comment goes with its author and its post.
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (`test:integration:throwaway`). It fails when
 * they are missing rather than skipping.
 */

async function withSchema(
  body: (sql: postgres.Sql, comments: PostgresBlogComments) => Promise<void>,
): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `blog_comments_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    database: schema,
    onnotice: () => {},
  })
  try {
    await createTestDatabase(admin, schema)
    await body(sql, new PostgresBlogComments(sql))
  } finally {
    await sql.end({ timeout: 5 })
    await dropTestDatabase(admin, schema)
    await admin.end({ timeout: 5 })
  }
}

/** A new account named `first last`, with the role `role` (3 is an operator). */
async function user(sql: postgres.Sql, first: string | null, last: string | null, role = 1) {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, ${first}, ${last}, ${role} FROM auth_user RETURNING id
  `
  return id
}

/** A post at `slug` in `state`: live (published, due), a draft, or scheduled for the future. */
async function post(sql: postgres.Sql, slug: string, state: `live` | `draft` | `scheduled`) {
  const id = uuidV7()
  const hour = 3_600_000
  const publishAt = state === `draft`
    ? null
    : new Date(Date.now() + (state === `live` ? -hour : 24 * hour))
  await sql`
    INSERT INTO blog_posts (id, slug, title, description, status, publish_at, published_at, language)
    VALUES (
      ${id}, ${slug}, ${`Post ${slug}`}, 'About.', ${state === `live` ? `published` : state},
      ${publishAt}, ${state === `live` ? publishAt : null}, 'en'
    )
  `
  return id
}

const ACTOR = (userId: number) => ({ userId, requestId: `req-${userId}` })

Deno.test(`a new comment waits and names its author by first and last name, trimmed`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `hello`, `live`)
    const author = await user(sql, ` Maya `, `Chen `)

    const created = await comments.create(`hello`, author, `Nice post.`)

    expect(created?.status).toBe(`pending`)
    expect(created?.authorName).toBe(`Maya Chen`)
    expect(created?.body).toBe(`Nice post.`)
    expect(Object.keys(created!).sort()).toEqual([
      `authorName`,
      `body`,
      `createdAt`,
      `id`,
      `status`,
    ])
    expect(await comments.listApproved(`hello`)).toEqual([])
  })
})

Deno.test(`an author with no name has a null name, with one name only that name`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `hello`, `live`)
    const nameless = await user(sql, null, ` `)
    const first = await user(sql, `Maya`, null)
    const last = await user(sql, ``, `Chen`)

    expect((await comments.create(`hello`, nameless, `a`))?.authorName).toBeNull()
    expect((await comments.create(`hello`, first, `b`))?.authorName).toBe(`Maya`)
    expect((await comments.create(`hello`, last, `c`))?.authorName).toBe(`Chen`)
  })
})

Deno.test(`the public list holds approved comments only, oldest first, with no author id`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `hello`, `live`)
    await post(sql, `other`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    const operator = await user(sql, `Op`, `Erator`, 3)
    const waiting = await comments.create(`hello`, author, `waiting`)
    const first = await comments.create(`hello`, author, `first`)
    const second = await comments.create(`hello`, author, `second`)
    const removed = await comments.create(`hello`, author, `removed`)
    const elsewhere = await comments.create(`other`, author, `elsewhere`)
    await comments.moderate(second!.id, `approved`, ACTOR(operator))
    await comments.moderate(first!.id, `approved`, ACTOR(operator))
    await comments.moderate(removed!.id, `approved`, ACTOR(operator))
    await comments.moderate(removed!.id, `removed`, ACTOR(operator))
    await comments.moderate(elsewhere!.id, `approved`, ACTOR(operator))

    const listed = await comments.listApproved(`hello`)

    expect(listed?.map((comment) => comment.body)).toEqual([`first`, `second`])
    expect(Object.keys(listed![0]).sort()).toEqual([`authorName`, `body`, `createdAt`, `id`])
    expect(listed?.some((comment) => comment.id === waiting!.id)).toBe(false)
  })
})

Deno.test(`the public list holds at most the cap, and a body of the cap costs one insert`, async () => {
  await withSchema(async (sql, comments) => {
    const postId = await post(sql, `hello`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    const operator = await user(sql, `Op`, `Erator`, 3)
    const body = `😀`.repeat(BLOG_COMMENT_MAX_LENGTH)
    const longest = await comments.create(`hello`, author, body)
    const rows = Array.from({ length: BLOG_COMMENTS_PUBLIC_MAX + 5 }, () => ({
      id: uuidV7(),
      postId,
      userId: author,
      body: `x`,
      status: `approved`,
    }))
    await sql`INSERT INTO blog_comments ${sql(rows)}`
    await comments.moderate(longest!.id, `approved`, ACTOR(operator))

    expect((await comments.listApproved(`hello`))?.length).toBe(BLOG_COMMENTS_PUBLIC_MAX)
    const [{ count }] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM blog_comments WHERE body = ${body}
    `
    expect(count).toBe(1)
  })
})

Deno.test(`a post that is not live takes no comment and lists none`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `draft-post`, `draft`)
    await post(sql, `soon`, `scheduled`)
    await post(sql, `live-post`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    const comment = await comments.create(`live-post`, author, `Hi`)
    const operator = await user(sql, `Op`, `Erator`, 3)
    await comments.moderate(comment!.id, `approved`, ACTOR(operator))
    await sql`UPDATE blog_posts SET status = 'draft', published_at = NULL WHERE slug = 'live-post'`

    expect(await comments.create(`draft-post`, author, `Hi`)).toBeNull()
    expect(await comments.create(`soon`, author, `Hi`)).toBeNull()
    expect(await comments.create(`missing`, author, `Hi`)).toBeNull()
    expect(await comments.listApproved(`live-post`)).toBeNull()
    expect(await comments.listApproved(`missing`)).toBeNull()
    const [{ count }] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM blog_comments
    `
    expect(count).toBe(1)
  })
})

Deno.test(`the queue lists one status with the post and the author's address, waiting ones oldest first`, async () => {
  await withSchema(async (sql, comments) => {
    const postId = await post(sql, `hello`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    await sql`
      INSERT INTO auth_keys (user_id, method, subject, email)
      VALUES (${author}, 'google', 'g-1', 'maya@example.com')
    `
    const one = await comments.create(`hello`, author, `one`)
    await comments.create(`hello`, author, `two`)

    const waiting = await comments.list(`pending`, 10)

    expect(waiting.map((comment) => comment.body)).toEqual([`one`, `two`])
    expect(waiting[0]).toEqual({
      id: one!.id,
      status: `pending`,
      body: `one`,
      authorName: `Maya Chen`,
      createdAt: one!.createdAt,
      moderatedAt: null,
      postId,
      postTitle: `Post hello`,
      postSlug: `hello`,
      authorId: author,
      authorEmail: `maya@example.com`,
    })
    expect(await comments.list(`pending`, 1)).toHaveLength(1)
    expect(await comments.list(`approved`, 10)).toEqual([])
  })
})

Deno.test(`approving or removing twice is a no-op success with one audit row`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `hello`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    const operator = await user(sql, `Op`, `Erator`, 3)
    const created = await comments.create(`hello`, author, `Hi`)

    const first = await comments.moderate(created!.id, `approved`, ACTOR(operator))
    const again = await comments.moderate(created!.id, `approved`, ACTOR(operator))

    expect(first?.status).toBe(`approved`)
    expect(again).toEqual(first)
    expect(first?.moderatedAt).not.toBeNull()
    const [row] = await sql<{ moderatedBy: number }[]>`
      SELECT moderated_by FROM blog_comments WHERE id = ${created!.id}
    `
    expect(row.moderatedBy).toBe(operator)

    expect((await comments.moderate(created!.id, `removed`, ACTOR(operator)))?.status).toBe(
      `removed`,
    )
    expect((await comments.moderate(created!.id, `removed`, ACTOR(operator)))?.status).toBe(
      `removed`,
    )
    expect(await comments.listApproved(`hello`)).toEqual([])

    const audit = await sql<{ eventKind: string; actorUserId: number; requestId: string }[]>`
      SELECT event_kind, actor_user_id, request_id FROM audit_events
      WHERE entity_id = ${created!.id} ORDER BY id
    `
    expect(audit).toEqual([
      {
        eventKind: BLOG_COMMENT_AUDIT_KINDS.approved,
        actorUserId: operator,
        requestId: `req-${operator}`,
      },
      {
        eventKind: BLOG_COMMENT_AUDIT_KINDS.removed,
        actorUserId: operator,
        requestId: `req-${operator}`,
      },
    ])
  })
})

Deno.test(`moderating a comment that does not exist answers null and writes nothing`, async () => {
  await withSchema(async (sql, comments) => {
    const operator = await user(sql, `Op`, `Erator`, 3)

    expect(await comments.moderate(uuidV7(), `approved`, ACTOR(operator))).toBeNull()

    const [{ count }] = await sql<{ count: number }[]>`
      SELECT count(*)::int AS count FROM audit_events
    `
    expect(count).toBe(0)
  })
})

Deno.test(`a comment goes when its author's account or its post is deleted`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `hello`, `live`)
    await post(sql, `other`, `live`)
    const leaving = await user(sql, `Maya`, `Chen`)
    const staying = await user(sql, `Sam`, `Lee`)
    await comments.create(`hello`, leaving, `from leaving`)
    await comments.create(`other`, leaving, `also leaving`)
    await comments.create(`hello`, staying, `from staying`)

    await sql`DELETE FROM users WHERE id = ${leaving}`
    expect((await comments.list(`pending`, 10)).map((comment) => comment.body)).toEqual([
      `from staying`,
    ])

    await sql`DELETE FROM blog_posts WHERE slug = 'hello'`
    expect(await comments.list(`pending`, 10)).toEqual([])
  })
})

Deno.test(`the database refuses an empty body, a body over the cap and an unknown status`, async () => {
  await withSchema(async (sql) => {
    const postId = await post(sql, `hello`, `live`)
    const author = await user(sql, `Maya`, `Chen`)
    const insert = (body: string, status = `pending`) =>
      sql`
        INSERT INTO blog_comments (id, post_id, user_id, body, status)
        VALUES (${uuidV7()}, ${postId}, ${author}, ${body}, ${status})
      `

    await expect(insert(`  `)).rejects.toThrow()
    await expect(insert(`a`.repeat(BLOG_COMMENT_MAX_LENGTH + 1))).rejects.toThrow()
    await expect(insert(`Hi`, `spam`)).rejects.toThrow()
    await insert(`a`.repeat(BLOG_COMMENT_MAX_LENGTH))
  })
})

Deno.test(`the demo seed writes only waiting comments, on live posts only`, async () => {
  await withSchema(async (sql, comments) => {
    await post(sql, `a-draft`, `draft`)
    await post(sql, `hello`, `live`)
    const people = [await user(sql, `A`, `One`), await user(sql, `B`, `Two`)]
    people.push(await user(sql, `C`, `Three`), await user(sql, `D`, `Four`))

    await seedBlogComments(sql, people, new Date())

    const rows = await sql<{ status: string; slug: string }[]>`
      SELECT c.status, p.slug FROM blog_comments c JOIN blog_posts p ON p.id = c.post_id`
    expect(rows.map((row) => row.slug)).toEqual([`hello`, `hello`, `hello`, `hello`])
    expect(rows.map((row) => row.status)).toEqual([`pending`, `pending`, `pending`, `pending`])
    expect(await comments.list(`approved`, 10)).toEqual([])
  })
})
