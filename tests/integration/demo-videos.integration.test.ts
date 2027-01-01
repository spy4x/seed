/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type postgres from "postgres"
import { postVideoDraftTextSchema, PostVideoKind, PostVideoStatus } from "@domain/blog"
import { readSeedPosts, SEED_POSTS_DIR, upsertSeedPosts } from "@server/blog/seed-posts.ts"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { DEMO_VIDEO_POST_SLUG, seedDemoVideos } from "../../apps/worker/demo/videos.ts"
import { fakeFiles, withSchema } from "./demo.ts"

/** The demo post's video and Short (docs/demo.md), against a real Postgres. */

interface Row {
  id: string
  kind: number
  fileKey: string
  status: number
  cutVersion: number
  size: string
  title: string
  description: string
  chapters: { start: number; title: string }[]
}

const UUID = `[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}`

async function loadPosts(sql: postgres.Sql): Promise<string> {
  await upsertSeedPosts(sql, await readSeedPosts(denoFileSystem))
  const [post] = await sql<{ id: string }[]>`
    SELECT id FROM blog_posts WHERE slug = ${DEMO_VIDEO_POST_SLUG}
  `
  return post.id
}

function rows(sql: postgres.Sql): Promise<Row[]> {
  return sql<Row[]>`SELECT * FROM post_videos ORDER BY kind`
}

const seed = (sql: postgres.Sql, files: ReturnType<typeof fakeFiles> | null) =>
  seedDemoVideos(sql, files, denoFileSystem)

Deno.test("without a file store the demo post gets no video and nothing is read", async () => {
  await withSchema(async (sql) => {
    await loadPosts(sql)
    await seedDemoVideos(sql, null, {
      readBytes: () => Promise.reject(new Error(`read`)),
    })
    expect(await rows(sql)).toHaveLength(0)
  })
})

Deno.test("without the demo post nothing is stored and no row is written", async () => {
  await withSchema(async (sql) => {
    const files = fakeFiles()
    await seed(sql, files)
    expect(files.stored.size).toBe(0)
    expect(await rows(sql)).toHaveLength(0)
  })
})

Deno.test("a demo post without cuts gets a draft video and Short, stored under the keys the rows name", async () => {
  await withSchema(async (sql) => {
    const postId = await loadPosts(sql)
    const files = fakeFiles()
    await seed(sql, files)

    const stored = [...files.stored.keys()]
    const found = await rows(sql)
    expect(found.map((row) => row.kind)).toEqual([PostVideoKind.VIDEO, PostVideoKind.SHORT])
    expect(stored.sort()).toEqual(found.map((row) => row.fileKey).sort())
    const names = {
      [PostVideoKind.VIDEO]: `demo-video.mp4`,
      [PostVideoKind.SHORT]: `demo-short.mp4`,
    }
    for (const row of found) {
      expect(row.fileKey).toMatch(new RegExp(`^blog/videos/${postId}/${UUID}\\.mp4$`))
      expect(row.status).toBe(PostVideoStatus.DRAFT)
      expect(row.cutVersion).toBe(1)
      const bytes = await Deno.readFile(
        `${SEED_POSTS_DIR}videos/${names[row.kind as PostVideoKind]}`,
      )
      expect(Number(row.size)).toBe(bytes.length)
      expect(files.stored.get(row.fileKey)).toBe(String(bytes.length))
      expect(postVideoDraftTextSchema({
        title: row.title,
        description: row.description,
        chapters: row.chapters,
      })).toEqual({ title: row.title, description: row.description, chapters: row.chapters })
      expect(row.title.length).toBeGreaterThan(0)
      expect(row.description.length).toBeGreaterThan(0)
    }
    expect(found[0].chapters.length).toBeGreaterThanOrEqual(2)
    expect(found[0].chapters[0].start).toBe(0)
    expect(found[1].chapters).toEqual([])
  })
})

Deno.test("cuts that exist are left as they are, approved or not, and put nothing", async () => {
  await withSchema(async (sql) => {
    await loadPosts(sql)
    await seed(sql, fakeFiles())
    await sql`
      UPDATE post_videos SET status = ${PostVideoStatus.APPROVED}, approved_at = now(),
        approved_by_name = 'Operator' WHERE kind = ${PostVideoKind.VIDEO}
    `
    const before = await rows(sql)

    const files = fakeFiles()
    await seed(sql, files)

    expect(files.stored.size).toBe(0)
    expect(await rows(sql)).toEqual(before)
  })
})

Deno.test("with only the video there, only the Short is stored and added", async () => {
  await withSchema(async (sql) => {
    await loadPosts(sql)
    await seed(sql, fakeFiles())
    await sql`DELETE FROM post_videos WHERE kind = ${PostVideoKind.SHORT}`
    const [video] = await rows(sql)

    const files = fakeFiles()
    await seed(sql, files)

    const found = await rows(sql)
    expect(found[0]).toEqual(video)
    expect(found.map((row) => row.kind)).toEqual([PostVideoKind.VIDEO, PostVideoKind.SHORT])
    expect([...files.stored.keys()]).toEqual([found[1].fileKey])
  })
})
