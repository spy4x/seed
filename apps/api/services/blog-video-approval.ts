import {
  BLOG_VIDEO_CHANNEL_KINDS,
  type BlogChannelKind,
  BlogVideoError,
  parsePostVideoApprove,
  parsePostVideoDraftEdit,
  type PostVideoDetail,
  type PostVideoKind,
} from "@domain/blog"
import type { BlogActor } from "@server/blog/postgres-blog-repository.ts"
import type { Refused, VideoRefusal } from "@server/blog/post-video-sends.ts"
import type { AppDbBase } from "./db-base.ts"

/** Options for {@link createBlogVideoApproval}. */
export interface BlogVideoApprovalOptions {
  db: Pick<AppDbBase, `postVideos` | `postVideoSends` | `begin`>
  /** Which channel kinds take each kind of video; {@link BLOG_VIDEO_CHANNEL_KINDS} when left out. */
  channelKinds?: Readonly<Record<PostVideoKind, ReadonlySet<BlogChannelKind>>>
}

/**
 * The operator's side of a post's video (docs/blog.md, "Approval"): read the cuts and their sends,
 * edit a draft, approve the cut the operator watched, and withdraw an approval before any channel
 * sent it. Each write runs in one transaction with its audit row.
 */
export interface BlogVideoApproval {
  /** The post's cuts with their text and sends. Throws `POST_NOT_FOUND`. */
  list(postId: string): Promise<{ videos: PostVideoDetail[] }>
  /**
   * Writes a draft's `{ title, description, chapters, publishAt? }`. Throws `INVALID_REQUEST`,
   * `VIDEO_NOT_FOUND` or `VIDEO_NOT_DRAFT`.
   */
  editDraft(
    postId: string,
    kind: PostVideoKind,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Approves the draft at `{ cutVersion, publishAt? }` and queues its sends. Throws
   * `INVALID_REQUEST`, `VIDEO_NOT_FOUND`, `VIDEO_NOT_DRAFT` or `VIDEO_CUT_CHANGED`.
   */
  approve(
    postId: string,
    kind: PostVideoKind,
    body: unknown,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
  /**
   * Makes the approved cut a draft again and stops its queued sends. Throws `VIDEO_NOT_FOUND`,
   * `VIDEO_NOT_APPROVED` or `VIDEO_ALREADY_SENT`.
   */
  withdraw(
    postId: string,
    kind: PostVideoKind,
    actor: BlogActor,
  ): Promise<{ video: PostVideoDetail }>
}

const MESSAGES: Record<VideoRefusal, string> = {
  VIDEO_NOT_FOUND: `This post has no video of that kind`,
  VIDEO_NOT_DRAFT: `The video is approved or published: withdraw it first`,
  VIDEO_CUT_CHANGED: `A new cut arrived since this one was watched`,
  VIDEO_NOT_APPROVED: `The video is a draft: there is no approval to withdraw`,
  VIDEO_ALREADY_SENT: `A channel already sent this video`,
}

/** Builds the approval operations over `options.db`. */
export function createBlogVideoApproval(
  { db, channelKinds = BLOG_VIDEO_CHANNEL_KINDS }: BlogVideoApprovalOptions,
): BlogVideoApproval {
  return {
    async list(postId) {
      if (!(await db.postVideos.postExists(postId))) {
        throw new BlogVideoError(`POST_NOT_FOUND`, `This post does not exist.`)
      }
      return { videos: await db.postVideoSends.list(postId) }
    },

    async editDraft(postId, kind, body, actor) {
      const edit = parsePostVideoDraftEdit(body)
      return answer(await db.begin((tx) => tx.postVideoSends.editDraft(postId, kind, edit, actor)))
    },

    async approve(postId, kind, body, actor) {
      const approval = parsePostVideoApprove(body)
      return answer(
        await db.begin((tx) =>
          tx.postVideoSends.approve(postId, kind, approval, channelKinds[kind], actor)
        ),
      )
    },

    async withdraw(postId, kind, actor) {
      return answer(await db.begin((tx) => tx.postVideoSends.withdraw(postId, kind, actor)))
    },
  }
}

function answer(result: PostVideoDetail | Refused): { video: PostVideoDetail } {
  if (`refused` in result) {
    throw new BlogVideoError(result.refused, MESSAGES[result.refused])
  }
  return { video: result }
}
