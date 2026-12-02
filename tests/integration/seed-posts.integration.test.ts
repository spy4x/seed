/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import postgres from "postgres"
import { buildPostgresOptions } from "@spy4x/server/db/postgres"
import { requireDbConnection } from "@spy4x/server/db/testing"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import type { BlogPostFields } from "@domain/blog"
import { type BlogActor, PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { readMovedPost } from "@server/blog/public-blog.ts"
import { type SeedPost, upsertSeedPosts } from "@server/blog/seed-posts.ts"
import { applyMigrations } from "./migrations.ts"

/**
 * Seed's own post files against a real Postgres with every migration applied, after an operator
 * changed a post's address in the admin panel (#758).
 *
 * Needs `DB_HOST`, `DB_USER`, `DB_PASS` and `DB_NAME` (recipe in docs/handoff.md). It fails when
 * they are missing rather than skipping.
 */

async function withSchema(body: (sql: postgres.Sql) => Promise<void>): Promise<void> {
  const settings = buildPostgresOptions(requireDbConnection())
  const admin = postgres({ ...settings, max: 1, onnotice: () => {} })
  const schema = `seed_posts_test_${uuidV7().replaceAll(`-`, ``)}`
  const sql = postgres({
    ...settings,
    max: 5,
    transform: postgres.camel,
    connection: { options: `-c search_path=${schema}` },
    onnotice: () => {},
  })
  try {
    await admin`CREATE SCHEMA ${admin(schema)}`
    await applyMigrations(sql)
    await body(sql)
  } finally {
    await sql.end({ timeout: 5 })
    await admin`DROP SCHEMA IF EXISTS ${admin(schema)} CASCADE`
    await admin.end({ timeout: 5 })
  }
}

/** A new operator, as the actor of the admin writes. */
async function operator(sql: postgres.Sql): Promise<BlogActor> {
  const [{ id }] = await sql<{ id: number }[]>`
    WITH auth_user AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
    INSERT INTO users (id, first_name, last_name, role)
    SELECT id, 'Maya', 'Chen', 3 FROM auth_user RETURNING id
  `
  return { userId: id, requestId: `req-${id}` }
}

/** One time for every file, so a load of the same files sees no change. */
const YESTERDAY = new Date(Date.now() - 86_400_000)

/** A post file as `readSeedPosts` answers it: published a day ago, not mailed. */
function seedPost(
  slug: string,
  extra: Partial<BlogPostFields> = {},
  translationOf: string | null = null,
): SeedPost {
  return {
    file: `${slug}.md`,
    fields: {
      title: `Post ${slug}`,
      slug,
      description: `About ${slug}.`,
      seoTitle: null,
      tldr: [`First point`],
      topic: `Product`,
      coverUrl: null,
      coverAlt: null,
      authorUrl: null,
      intro: null,
      relatedFeature: null,
      bodyMd: `Hello.`,
      language: `en`,
      translationOf: null,
      ...extra,
    },
    translationOf,
    author: `Anton Shubin`,
    publishAt: YESTERDAY,
    newsletter: false,
    devto: false,
    coverFile: null,
  }
}

interface Row {
  id: string
  slug: string
  title: string
  language: string
  translationOf: string | null
  version: number
}

async function posts(sql: postgres.Sql): Promise<Row[]> {
  return await sql<Row[]>`
    SELECT id, slug, title, language, translation_of, version FROM blog_posts ORDER BY slug
  `
}

Deno.test(`seed posts: a post file whose post moved with Change URL updates that post, and its old address still redirects (#758)`, async (t) => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    const maya = await operator(sql)
    const files = (title = `Post hello`) => [
      seedPost(`hello`, { title }),
      seedPost(`hallo`, { language: `de` }, `hello`),
    ]
    await upsertSeedPosts(sql, files())
    for (const { id, version, slug } of await posts(sql)) {
      await blog.changeUrl(id, version, `${slug}-moved`, maya)
    }
    const [translation, original] = await posts(sql)

    await t.step(
      `a load with a changed file updates the moved post instead of adding a copy`,
      async () => {
        expect(await upsertSeedPosts(sql, files(`A new title`))).toBe(1)
        const rows = await posts(sql)
        expect(rows.map(({ id, slug }) => [id, slug])).toEqual([
          [translation.id, `hallo-moved`],
          [original.id, `hello-moved`],
        ])
        expect(rows[1].title).toBe(`A new title`)
      },
    )

    await t.step(`the translation keeps its own row, language and original`, async () => {
      const [hallo] = await posts(sql)
      expect(hallo.language).toBe(`de`)
      expect(hallo.translationOf).toBe(original.id)
    })

    await t.step(`each old address redirects to the post's new one`, async () => {
      expect(await readMovedPost(sql, `hello`)).toEqual({ language: `en`, slug: `hello-moved` })
      expect(await readMovedPost(sql, `hallo`)).toEqual({ language: `de`, slug: `hallo-moved` })
    })

    await t.step(`a second load of the same files writes nothing`, async () => {
      expect(await upsertSeedPosts(sql, files(`A new title`))).toBe(0)
    })
  })
})

Deno.test(`seed posts: a new file at the old slug of an operator's own moved post leaves that post as it is (#758)`, async () => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    const maya = await operator(sql)
    const own = uuidV7()
    await blog.create(
      own,
      { ...seedPost(`launch`).fields, title: `Our launch`, bodyMd: `Ours.` },
      maya,
    )
    await blog.publish(own, 1, null, null, maya)
    await blog.changeUrl(own, 2, `our-launch`, maya)

    expect(await upsertSeedPosts(sql, [seedPost(`launch`)])).toBe(1)

    const [ours] = await sql<{ title: string; bodyMd: string; version: number }[]>`
      SELECT title, body_md, version FROM blog_posts WHERE id = ${own}
    `
    expect(ours).toEqual({ title: `Our launch`, bodyMd: `Ours.`, version: 3 })
    expect((await posts(sql)).map(({ slug }) => slug)).toEqual([`launch`, `our-launch`])
  })
})
