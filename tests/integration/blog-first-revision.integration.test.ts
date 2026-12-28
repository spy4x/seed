/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { PostgresBlogRepository } from "@server/blog/postgres-blog-repository.ts"
import { withSchema } from "./demo.ts"
import { applyMigrations } from "./migrations.ts"

Deno.test(`blog: the first edit of an older post can be undone (#2260)`, async () => {
  await withSchema(async (sql) => {
    const blog = new PostgresBlogRepository(sql)
    const [{ id: userId }] = await sql<{ id: number }[]>`
      WITH account AS (INSERT INTO auth_users DEFAULT VALUES RETURNING id)
      INSERT INTO users (id, first_name, role) SELECT id, 'Maya', 3 FROM account RETURNING id
    `
    const actor = { userId, requestId: uuidV7() }
    const fields = {
      slug: `hello`,
      title: `Hello`,
      seoTitle: `Hello world`,
      description: `About hello`,
      tldr: [`One`, `Two`],
      topic: `Product`,
      coverUrl: `https://example.com/cover.webp`,
      coverAlt: `A cover`,
      authorUrl: `https://example.com/maya`,
      intro: `Welcome`,
      relatedFeature: `realtime`,
      bodyMd: `The original paragraph.`,
      language: `en` as const,
      translationOf: null,
    }
    const source = await blog.create(uuidV7(), fields, actor)
    const existing = await blog.revisions(source.id)
    await sql`UPDATE blog_posts SET title = 'Different now' WHERE id = ${source.id}`

    const original = { ...fields, slug: `hallo`, language: `de` as const, translationOf: source.id }
    const { id, updatedAt } = await blog.create(uuidV7(), original, actor)
    await sql`DELETE FROM blog_post_revisions WHERE post_id = ${id}`

    const migration = [`2027_02_09_0006_blog_first_revision.sql`]
    await applyMigrations(sql, migration)
    expect(await blog.revisions(source.id)).toEqual(existing)
    const history = await blog.revisions(id)
    expect(history).toHaveLength(1)
    const revisionId = history![0].id
    const [row] = await sql`
      SELECT saved_by_id, uuid_extract_version(id) AS version
      FROM blog_post_revisions WHERE id = ${revisionId}
    `
    expect(row).toEqual({ savedById: null, version: 7 })
    await applyMigrations(sql, migration)
    expect(await blog.revisions(id)).toEqual(history)
    expect(await blog.revisions(source.id)).toEqual(existing)

    await blog.update(id, 1, { ...original, bodyMd: `Saved over.` }, false, actor)
    expect((await blog.get(id))?.bodyMd).toBe(`Saved over.`)
    const revision = await blog.revision(id, revisionId)
    expect(revision).toEqual({ ...original, id: revisionId, savedAt: updatedAt, savedBy: null })
    await blog.update(id, 2, revision!, false, actor)
    expect((await blog.get(id))?.bodyMd).toBe(original.bodyMd)
  })
})
