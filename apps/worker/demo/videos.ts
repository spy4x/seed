import type postgres from "postgres"
import type { FileSystemPort } from "@spy4x/platform/server"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { type PostVideoDraftText, PostVideoKind } from "@domain/blog"
import { join } from "@std/path"
import { postVideoRows } from "@server/blog/post-videos.ts"
import { SEED_POSTS_DIR } from "@server/blog/seed-posts.ts"
import type { ServerFiles } from "@server/files/files.ts"

/** The post of Seed's own blog that carries the demo's video and Short. */
export const DEMO_VIDEO_POST_SLUG = `welcome-to-the-seed-blog`

const CUTS: ReadonlyArray<{ kind: PostVideoKind; file: string; text: PostVideoDraftText }> = [
  {
    kind: PostVideoKind.VIDEO,
    file: `demo-video.mp4`,
    text: {
      title: `Seed in real time`,
      description:
        `A short look at Seed keeping two windows in sync. Change a note in one and it appears in the other at once.`,
      chapters: [
        { start: 0, title: `Two windows` },
        { start: 2, title: `A change appears` },
        { start: 4, title: `Both stay in sync` },
      ],
    },
  },
  {
    kind: PostVideoKind.SHORT,
    file: `demo-short.mp4`,
    text: {
      title: `Seed's keyboard shortcuts`,
      description: `Move around Seed without the mouse. Every common action has a key.`,
      chapters: [],
    },
  },
]

/**
 * Gives the demo's blog post a video and a Short, as drafts, from the files in
 * `libs/server/blog/seed-posts/videos/`. Each kind is added alone, and only when the post has no
 * cut of it, so an operator's newer cut or approval is never overwritten. Without a file store, or
 * without the post, nothing is read or written. A file stored before its row fails to insert stays
 * in the store, unused.
 */
export async function seedDemoVideos(
  sql: postgres.Sql,
  files: Pick<ServerFiles, `put`> | null,
  fs: Pick<FileSystemPort, `readBytes`>,
): Promise<void> {
  if (!files) return
  const postId = await postVideoRows(sql).findPostIdBySlug(DEMO_VIDEO_POST_SLUG)
  if (!postId) return
  const have = new Set((await postVideoRows(sql).listVideos(postId)).map((video) => video.kind))
  for (const { kind, file, text } of CUTS) {
    if (have.has(kind)) continue
    if (!fs.readBytes) {
      throw new Error(`The file system cannot read bytes, so the demo has no video`)
    }
    const path = join(SEED_POSTS_DIR, `videos`, file)
    const bytes = await fs.readBytes(path)
    if (!bytes) throw new Error(`The demo's video file is missing: ${path}`)
    const fileKey = `blog/videos/${postId}/${uuidV7()}.mp4`
    await files.put(fileKey, bytes)
    await sql.begin(async (tx) => {
      const rows = postVideoRows(tx)
      await rows.upsertCompleted({
        postId,
        kind,
        fileKey,
        contentType: `video/mp4`,
        size: bytes.length,
      })
      await rows.writeDraftText(postId, kind, text)
    })
  }
}
