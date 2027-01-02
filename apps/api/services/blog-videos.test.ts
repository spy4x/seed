import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { AuthAuditEventType } from "@domain/identity"
import {
  BlogVideoError,
  type PostVideo,
  PostVideoKind,
  type PostVideoRequestedEditList,
  PostVideoStatus,
} from "@domain/blog"
import type { PostVideoCompleted, PostVideoUpload } from "@server/blog/post-videos.ts"
import {
  FILE_URL_SECONDS,
  type FileFacts,
  FileRefusal,
  type FileResult,
  FILES_OFF_STORE,
  type FileStore,
  type StoredPart,
} from "@server/files/files.ts"
import { type BlogVideoTarget, createBlogVideos } from "./blog-videos.ts"
import type { AppDbBase } from "@server/db/db-base.ts"

const MIB = 1024 * 1024
const POST_ID = `0190f5a1-0000-7000-8000-000000000001`
const TOKEN_ID = `0190f5a1-0000-7000-8000-0000000000aa`
const OTHER_TOKEN = `0190f5a1-0000-7000-8000-0000000000bb`
const VIDEO: BlogVideoTarget = { postId: POST_ID, kind: PostVideoKind.VIDEO, tokenId: TOKEN_ID }
const REQUEST = { ip: `192.0.2.1`, userAgent: `curl/8` }
/** 20 MiB: parts of 8, 8 and 4 MiB. */
const SIZE = 20 * MIB

interface Options {
  posts?: string[]
  parts?: StoredPart[]
  checked?: FileResult<FileFacts>
  failComplete?: boolean
  failCheck?: Error
  failUpsert?: Error
  failReplace?: Error
  failWriteAsset?: Error
  failFileDelete?: boolean
  failAssetDelete?: boolean
  videos?: PostVideo[]
  requested?: PostVideoRequestedEditList
}

/** The service over an in-memory table and a store that records every call. */
function setup(options: Options = {}) {
  const posts = new Set(options.posts ?? [POST_ID])
  const uploads = new Map<string, PostVideoUpload>()
  const upserts: PostVideoCompleted[] = []
  const texts: unknown[] = []
  const reviews: unknown[] = []
  const captions: string[] = []
  const candidates: [string, string][] = []
  const audits: unknown[][] = []
  const store: string[] = []
  const errors: string[] = []
  const keyOf = (postId: string, kind: PostVideoKind) => `${postId}:${kind}`
  let started = 0
  const postVideos = {
    postExists: (postId: string) => Promise.resolve(posts.has(postId)),
    findUpload: (postId: string, kind: PostVideoKind) =>
      Promise.resolve(uploads.get(keyOf(postId, kind)) ?? null),
    replaceUpload: (upload: Omit<PostVideoUpload, `startedAt`>) => {
      if (options.failReplace) return Promise.reject(options.failReplace)
      const previous = uploads.get(keyOf(upload.postId, upload.kind)) ?? null
      uploads.set(keyOf(upload.postId, upload.kind), { ...upload, startedAt: new Date(0) })
      return Promise.resolve(previous)
    },
    takeUpload: (postId: string, kind: PostVideoKind, uploadId: string, tokenId: string) => {
      const upload = uploads.get(keyOf(postId, kind))
      if (!upload || upload.uploadId !== uploadId || upload.tokenId !== tokenId) {
        return Promise.resolve(null)
      }
      uploads.delete(keyOf(postId, kind))
      return Promise.resolve(upload)
    },
    upsertCompleted: (video: PostVideoCompleted) => {
      if (options.failUpsert) return Promise.reject(options.failUpsert)
      upserts.push(video)
      return Promise.resolve({ id: `v`, status: PostVideoStatus.DRAFT } as PostVideo)
    },
    findRequestedEditList: (postId: string, kind: PostVideoKind) =>
      Promise.resolve(
        postId === POST_ID && kind === PostVideoKind.VIDEO ? options.requested ?? null : null,
      ),
    findPostIdBySlug: (slug: string) =>
      Promise.resolve(slug === `weekly-1` && posts.has(POST_ID) ? POST_ID : null),
    listVideos: () => Promise.resolve(options.videos ?? []),
    listUploads: (postId: string, tokenId: string) =>
      Promise.resolve(
        [...uploads.values()].filter((u) => u.postId === postId && u.tokenId === tokenId),
      ),
    writeDraftText: (_postId: string, kind: PostVideoKind, text: unknown) => {
      const video = options.videos?.find((v) => v.kind === kind)
      if (!video) return Promise.resolve(null)
      if (video.status !== PostVideoStatus.DRAFT) return Promise.resolve({ notDraft: true })
      texts.push(text)
      return Promise.resolve(video)
    },
    writeReview: (_postId: string, kind: PostVideoKind, cutVersion: number, review: unknown) => {
      const video = options.videos?.find((v) => v.kind === kind)
      if (!video) return Promise.resolve(null)
      if (video.cutVersion !== cutVersion) return Promise.resolve({ cutChanged: true })
      reviews.push(review)
      return Promise.resolve(video)
    },
    writeCaptions: (_postId: string, kind: PostVideoKind, cutVersion: number, key: string) => {
      if (options.failWriteAsset) return Promise.reject(options.failWriteAsset)
      const video = options.videos?.find((v) => v.kind === kind)
      if (!video) return Promise.resolve(null)
      if (video.cutVersion !== cutVersion) return Promise.resolve({ cutChanged: true })
      if (video.status !== PostVideoStatus.DRAFT) return Promise.resolve({ notDraft: true })
      captions.push(key)
      return Promise.resolve(video)
    },
    writeThumbnailCandidate: (
      _postId: string,
      kind: PostVideoKind,
      cutVersion: number,
      name: string,
      key: string,
    ) => {
      const video = options.videos?.find((v) => v.kind === kind)
      if (!video) return Promise.resolve(null)
      if (video.cutVersion !== cutVersion) return Promise.resolve({ cutChanged: true })
      candidates.push([name, key])
      return Promise.resolve(video)
    },
  }
  const blogUploadTokens = {
    audit: (...args: unknown[]) => (audits.push(args), Promise.resolve()),
  }
  const db = {
    postVideos,
    blogUploadTokens,
    begin: <T>(run: (tx: unknown) => Promise<T>) => run({ postVideos, blogUploadTokens }),
  } as unknown as AppDbBase
  const files: FileStore = {
    ...FILES_OFF_STORE,
    startMultipart: (key, contentType) => {
      store.push(`start ${key} ${contentType}`)
      return Promise.resolve(`upload-${++started}`)
    },
    signPart: (key, uploadId, partNumber) => {
      store.push(`sign ${uploadId} ${partNumber}`)
      return Promise.resolve(`https://files.example.com/${key}?part=${partNumber}`)
    },
    listParts: (_key, uploadId) => {
      store.push(`list ${uploadId}`)
      return Promise.resolve(options.parts ?? [])
    },
    completeMultipart: (_key, uploadId, parts) => {
      store.push(`complete ${uploadId} ${parts.map((part) => part.partNumber).join(`,`)}`)
      return options.failComplete ? Promise.reject(new Error(`store down`)) : Promise.resolve()
    },
    abortMultipart: (_key, uploadId) => {
      store.push(`abort ${uploadId}`)
      return Promise.resolve()
    },
    checkStored: (key, expected) => {
      store.push(`check ${key.split(`/`).at(-1)?.split(`.`).at(-1)} ${expected.size}`)
      if (options.failCheck) return Promise.reject(options.failCheck)
      return Promise.resolve(options.checked ?? { success: true, output: expected })
    },
    delete: (key) => {
      store.push(`delete ${key.split(`.`).at(-1)}`)
      if (options.failFileDelete) return Promise.reject(new Error(`delete down`))
      return Promise.resolve()
    },
  }
  const objects = new Map<string, Uint8Array>()
  const deleted: string[] = []
  const queued: string[] = []
  const videos = createBlogVideos({
    db,
    files,
    assets: {
      put: (key, bytes) => (objects.set(key, bytes), Promise.resolve()),
      delete: (key) => {
        if (options.failAssetDelete) return Promise.reject(new Error(`store down`))
        objects.delete(key)
        deleted.push(key)
        return Promise.resolve()
      },
    },
    // The deletion queue's `INSERT`: the second argument is the object key.
    sql: ((_strings: unknown, key: string) => (queued.push(key), Promise.resolve([]))) as never,
    logError: (message) => errors.push(message),
  })
  return {
    videos,
    uploads,
    upserts,
    audits,
    store,
    errors,
    texts,
    reviews,
    objects,
    deleted,
    queued,
    captions,
    candidates,
  }
}

/** The code `run` rejects with, or `ok`. */
async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    await run()
    return `ok`
  } catch (error) {
    if (error instanceof BlogVideoError) return error.code
    throw error
  }
}

const START = { contentType: `video/mp4`, size: SIZE }
const FULL: StoredPart[] = [
  { partNumber: 1, etag: `"a"`, size: 8 * MIB },
  { partNumber: 2, etag: `"b"`, size: 8 * MIB },
  { partNumber: 3, etag: `"c"`, size: 4 * MIB },
]

describe(`starting an upload`, () => {
  it(`makes the object key on the server, picks 8 MiB parts and keeps one open upload`, async () => {
    const { videos, uploads, store } = setup()
    const started = await videos.start(VIDEO, START)

    expect(started).toEqual({ uploadId: `upload-1`, partSize: 8 * MIB, partCount: 3 })
    const [upload] = [...uploads.values()]
    expect(upload.objectKey).toMatch(
      new RegExp(`^blog/videos/${POST_ID}/[0-9a-f-]{36}\\.mp4$`),
    )
    expect(upload).toMatchObject({ tokenId: TOKEN_ID, size: SIZE, contentType: `video/mp4` })
    expect(store).toEqual([`start ${upload.objectKey} video/mp4`])
  })

  it(`names a webm upload's object .webm`, async () => {
    const { videos, uploads } = setup()
    await videos.start(VIDEO, { contentType: `video/webm`, size: 10 })

    expect([...uploads.values()][0].objectKey).toMatch(/\.webm$/)
  })

  it(`replaces the open upload of the post and kind, and drops the old one's parts in the store`, async () => {
    const { videos, uploads, store } = setup()
    await videos.start(VIDEO, START)
    await videos.start(VIDEO, START)

    expect(uploads.size).toBe(1)
    expect([...uploads.values()][0].uploadId).toBe(`upload-2`)
    expect(store.filter((call) => call.startsWith(`abort`))).toEqual([`abort upload-1`])
  })

  it(`keeps the video's and the Short's uploads apart`, async () => {
    const { videos, uploads, store } = setup()
    await videos.start(VIDEO, START)
    await videos.start({ ...VIDEO, kind: PostVideoKind.SHORT }, START)

    expect(uploads.size).toBe(2)
    expect(store.filter((call) => call.startsWith(`abort`))).toEqual([])
  })

  it(`refuses a post that does not exist before the store is asked`, async () => {
    const { videos, store } = setup({ posts: [] })

    expect(await outcome(() => videos.start(VIDEO, START))).toBe(`POST_NOT_FOUND`)
    expect(store).toEqual([])
  })

  it(`refuses a post deleted between the check and the write, and drops the upload it began`, async () => {
    const gone = Object.assign(new Error(`foreign key`), { code: `23503` })
    const { videos, store } = setup({ failReplace: gone })

    expect(await outcome(() => videos.start(VIDEO, START))).toBe(`POST_NOT_FOUND`)
    expect(store.at(-1)).toBe(`abort upload-1`)
  })

  it(`refuses a type or size before the store is asked`, async () => {
    const { videos, store } = setup()

    expect(await outcome(() => videos.start(VIDEO, { contentType: `image/png`, size: 1 })))
      .toBe(`FILE_TYPE`)
    expect(await outcome(() => videos.start(VIDEO, { contentType: `video/mp4`, size: 3e9 })))
      .toBe(`FILE_TOO_LARGE`)
    expect(store).toEqual([])
  })
})

describe(`resuming an upload`, () => {
  it(`lists the parts stored with their size and signs only the others, from 1 to the part count`, async () => {
    const { videos } = setup({
      parts: [
        FULL[0],
        { partNumber: 2, etag: `"short"`, size: 1 },
        { partNumber: 4, etag: `"extra"`, size: 8 * MIB },
      ],
    })
    await videos.start(VIDEO, START)
    const parts = await videos.parts(VIDEO, `upload-1`)

    expect(parts.stored).toEqual([{ partNumber: 1, size: 8 * MIB }])
    expect(parts.missing.map((part) => part.partNumber)).toEqual([2, 3])
    expect(parts.missing[0].url).toContain(`part=2`)
    expect(parts.expiresIn).toBe(FILE_URL_SECONDS)
    expect(parts.partCount).toBe(3)
  })

  // One row per upload a caller may not see: who asks, and for which upload id.
  const NOT_FOUND: { name: string; target: BlogVideoTarget; uploadId: string }[] = [
    { name: `another token`, target: { ...VIDEO, tokenId: OTHER_TOKEN }, uploadId: `upload-1` },
    { name: `another upload id`, target: VIDEO, uploadId: `upload-0` },
    {
      name: `the other kind`,
      target: { ...VIDEO, kind: PostVideoKind.SHORT },
      uploadId: `upload-1`,
    },
  ]
  for (const row of NOT_FOUND) {
    it(`answers UPLOAD_NOT_FOUND to ${row.name}, for parts, complete and abort, and touches nothing`, async () => {
      const { videos, uploads, store } = setup({ parts: FULL })
      await videos.start(VIDEO, START)
      store.length = 0

      expect(await outcome(() => videos.parts(row.target, row.uploadId))).toBe(`UPLOAD_NOT_FOUND`)
      expect(await outcome(() => videos.complete(row.target, row.uploadId, REQUEST)))
        .toBe(`UPLOAD_NOT_FOUND`)
      expect(await outcome(() => videos.abort(row.target, row.uploadId))).toBe(`UPLOAD_NOT_FOUND`)
      expect(store).toEqual([])
      expect(uploads.size).toBe(1)
    })
  }
})

describe(`finishing an upload`, () => {
  it(`joins parts 1 to the count, checks the object, writes the draft and audits the use`, async () => {
    const { videos, uploads, upserts, audits, store } = setup({
      parts: [...FULL, { partNumber: 4, etag: `"extra"`, size: 8 * MIB }],
    })
    await videos.start(VIDEO, START)
    const objectKey = [...uploads.values()][0].objectKey
    await videos.complete(VIDEO, `upload-1`, REQUEST)

    expect(store.slice(1)).toEqual([
      `list upload-1`,
      `complete upload-1 1,2,3`,
      `check mp4 ${SIZE}`,
    ])
    expect(upserts).toEqual([{
      postId: POST_ID,
      kind: PostVideoKind.VIDEO,
      fileKey: objectKey,
      contentType: `video/mp4`,
      size: SIZE,
    }])
    expect(audits).toEqual([[
      TOKEN_ID,
      AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED,
      `post=${POST_ID} kind=video`,
      REQUEST,
    ]])
    expect(uploads.size).toBe(0)
  })

  it(`finishes a video and a Short on one post, each written as its own draft`, async () => {
    const { videos, upserts, uploads } = setup({ parts: FULL })
    const SHORT: BlogVideoTarget = { ...VIDEO, kind: PostVideoKind.SHORT }
    await videos.start(VIDEO, START)
    await videos.start(SHORT, START)
    const video = await videos.complete(VIDEO, `upload-1`, REQUEST)
    const short = await videos.complete(SHORT, `upload-2`, REQUEST)

    expect(upserts.map((row) => [row.postId, row.kind])).toEqual([
      [POST_ID, PostVideoKind.VIDEO],
      [POST_ID, PostVideoKind.SHORT],
    ])
    expect([video, short].map((row) => row.video.status)).toEqual([
      PostVideoStatus.DRAFT,
      PostVideoStatus.DRAFT,
    ])
    expect(uploads.size).toBe(0)
  })

  it(`refuses while a part is missing or the wrong size, lists them and keeps the upload`, async () => {
    const { videos, uploads, store } = setup({
      parts: [FULL[0], { partNumber: 2, etag: `"x"`, size: 5 }],
    })
    await videos.start(VIDEO, START)
    const error = await videos.complete(VIDEO, `upload-1`, REQUEST).catch((e) => e)

    expect(error).toBeInstanceOf(BlogVideoError)
    expect(error.code).toBe(`PARTS_MISSING`)
    expect(error.details).toEqual({ missing: [2, 3] })
    expect(uploads.size).toBe(1)
    expect(store.some((call) => call.startsWith(`complete`))).toBe(false)
  })

  // One row per check the joined object fails: what the store reports, and the refusal.
  const REFUSED: { refusal: FileRefusal; code: string }[] = [
    { refusal: FileRefusal.Content, code: `FILE_CONTENT` },
    { refusal: FileRefusal.Size, code: `FILE_TOO_LARGE` },
    { refusal: FileRefusal.Type, code: `FILE_TYPE` },
  ]
  for (const row of REFUSED) {
    it(`refuses an object whose check fails with ${row.code}, and writes no row and no audit`, async () => {
      const { videos, upserts, audits, store, queued } = setup({
        parts: FULL,
        checked: { success: false, error: row.refusal },
      })
      await videos.start(VIDEO, START)

      expect(await outcome(() => videos.complete(VIDEO, `upload-1`, REQUEST))).toBe(row.code)
      expect(upserts).toEqual([])
      expect(audits).toEqual([])
      expect(store.at(-1)).toBe(`delete mp4`)
      expect(queued).toEqual([])
    })
  }

  it(`drops the parts when the store cannot join them`, async () => {
    const { videos, store } = setup({ parts: FULL, failComplete: true })
    await videos.start(VIDEO, START)

    await expect(videos.complete(VIDEO, `upload-1`, REQUEST)).rejects.toThrow(`store down`)
    expect(store.at(-1)).toBe(`abort upload-1`)
  })

  it(`deletes the joined object when checking it fails, so no object outlives its row`, async () => {
    const { videos, store, queued } = setup({ parts: FULL, failCheck: new Error(`check down`) })
    await videos.start(VIDEO, START)

    await expect(videos.complete(VIDEO, `upload-1`, REQUEST)).rejects.toThrow(`check down`)
    expect(store.at(-1)).toBe(`delete mp4`)
    expect(queued).toEqual([])
  })

  it(`queues the joined object for deletion when checking it and deleting it both fail`, async () => {
    const { videos, uploads, queued } = setup({
      parts: FULL,
      failCheck: new Error(`check down`),
      failFileDelete: true,
    })
    await videos.start(VIDEO, START)
    const objectKey = [...uploads.values()][0].objectKey

    await expect(videos.complete(VIDEO, `upload-1`, REQUEST)).rejects.toThrow(`check down`)
    expect(queued).toEqual([objectKey])
  })

  it(`keeps the joined object when writing its row fails with an ambiguous database error`, async () => {
    const { videos, store, queued } = setup({ parts: FULL, failUpsert: new Error(`database down`) })
    await videos.start(VIDEO, START)

    await expect(videos.complete(VIDEO, `upload-1`, REQUEST)).rejects.toThrow(`database down`)
    expect(store).not.toContain(`delete mp4`)
    expect(queued).toEqual([])
  })

  it(`does not queue the joined object when writing its row fails with an ambiguous database error and delete would fail`, async () => {
    const { videos, store, queued } = setup({
      parts: FULL,
      failUpsert: new Error(`database down`),
      failFileDelete: true,
    })
    await videos.start(VIDEO, START)

    await expect(videos.complete(VIDEO, `upload-1`, REQUEST)).rejects.toThrow(`database down`)
    expect(store).not.toContain(`delete mp4`)
    expect(queued).toEqual([])
  })

  it(`answers POST_NOT_FOUND and deletes the joined object when the post vanished`, async () => {
    const gone = Object.assign(new Error(`foreign key`), { code: `23503` })
    const { videos, store, queued } = setup({
      parts: FULL,
      failUpsert: gone,
    })
    await videos.start(VIDEO, START)

    expect(await outcome(() => videos.complete(VIDEO, `upload-1`, REQUEST))).toBe(`POST_NOT_FOUND`)
    expect(store.at(-1)).toBe(`delete mp4`)
    expect(queued).toEqual([])
  })

  it(`answers POST_NOT_FOUND and queues the joined object when the post vanished and delete fails`, async () => {
    const gone = Object.assign(new Error(`foreign key`), { code: `23503` })
    const { videos, uploads, queued } = setup({
      parts: FULL,
      failUpsert: gone,
      failFileDelete: true,
    })
    await videos.start(VIDEO, START)
    const objectKey = [...uploads.values()][0].objectKey

    expect(await outcome(() => videos.complete(VIDEO, `upload-1`, REQUEST))).toBe(`POST_NOT_FOUND`)
    expect(queued).toEqual([objectKey])
  })
})

describe(`aborting an upload`, () => {
  it(`drops the parts in the store, then the open upload`, async () => {
    const { videos, uploads, store } = setup()
    await videos.start(VIDEO, START)
    await videos.abort(VIDEO, `upload-1`)

    expect(store.at(-1)).toBe(`abort upload-1`)
    expect(uploads.size).toBe(0)
  })
})

describe(`what video:send reads and writes`, () => {
  const draft = { kind: PostVideoKind.VIDEO, status: PostVideoStatus.DRAFT } as PostVideo
  const TEXT = { title: `A title`, description: `Text`, chapters: [{ start: 0, title: `Intro` }] }

  it(`finds the post by slug with its cuts and only the uploads the asking token started`, async () => {
    const { videos } = setup({ videos: [draft] })
    const started = await videos.start(VIDEO, START)
    await videos.start({ ...VIDEO, kind: PostVideoKind.SHORT, tokenId: OTHER_TOKEN }, START)

    expect(await videos.sendState(`weekly-1`, TOKEN_ID)).toEqual({
      postId: POST_ID,
      videos: [draft],
      uploads: [{
        kind: PostVideoKind.VIDEO,
        uploadId: started.uploadId,
        contentType: `video/mp4`,
        size: SIZE,
      }],
    })
  })

  it(`answers POST_NOT_FOUND for a slug no post has`, async () => {
    const { videos } = setup()
    expect(await outcome(() => videos.sendState(`no-such-post`, TOKEN_ID))).toBe(`POST_NOT_FOUND`)
  })

  it(`passes on the requested edit list, and answers VIDEO_NOT_FOUND when there is none`, async () => {
    const requested = {
      cutVersion: 2,
      recordingSeconds: 104,
      editList: { cuts: [], chapters: [], shorts: [] },
    }
    expect(await setup({ requested }).videos.requestedEditList(VIDEO)).toEqual(requested)
    expect(await outcome(() => setup().videos.requestedEditList(VIDEO))).toBe(`VIDEO_NOT_FOUND`)
  })

  it(`writes the title, description and chapters to a draft cut`, async () => {
    const { videos, texts } = setup({ videos: [draft] })
    expect(await videos.writeDraftText(VIDEO, TEXT)).toEqual({ video: draft })
    expect(texts).toEqual([TEXT])
  })

  it(`refuses the text of an approved cut, of a kind the post has no cut of, and of a wrong shape`, async () => {
    const approved = { ...draft, status: PostVideoStatus.APPROVED }
    const { videos, texts } = setup({ videos: [approved] })

    expect(await outcome(() => videos.writeDraftText(VIDEO, TEXT))).toBe(`VIDEO_NOT_DRAFT`)
    expect(
      await outcome(() => videos.writeDraftText({ ...VIDEO, kind: PostVideoKind.SHORT }, TEXT)),
    )
      .toBe(`VIDEO_NOT_FOUND`)
    expect(await outcome(() => videos.writeDraftText(VIDEO, { ...TEXT, title: `` })))
      .toBe(`INVALID_REQUEST`)
    expect(await outcome(() => videos.writeDraftText(VIDEO, { ...TEXT, status: 2 })))
      .toBe(`INVALID_REQUEST`)
    expect(texts).toEqual([])
  })
})

describe(`what video:send writes about a cut's review`, () => {
  const cut = (status: PostVideoStatus) =>
    ({ kind: PostVideoKind.VIDEO, status, cutVersion: 3 }) as PostVideo
  const REVIEW = {
    recordingSeconds: 60,
    words: [],
    keeps: [{ start: 0, end: 60 }],
    cuts: [],
    chapters: [],
    shorts: [],
    titles: [],
  }
  const BODY = { cutVersion: 3, review: REVIEW }

  for (
    const status of [PostVideoStatus.DRAFT, PostVideoStatus.APPROVED, PostVideoStatus.PUBLISHED]
  ) {
    it(`writes the review of the current cut in status ${PostVideoStatus[status]}`, async () => {
      const { videos, reviews } = setup({ videos: [cut(status)] })
      expect(await videos.writeReview(VIDEO, BODY)).toEqual({ video: cut(status) })
      expect(reviews).toEqual([REVIEW])
    })
  }

  it(`refuses a review of another cut with VIDEO_CUT_CHANGED and writes nothing`, async () => {
    const { videos, reviews } = setup({ videos: [cut(PostVideoStatus.DRAFT)] })
    expect(await outcome(() => videos.writeReview(VIDEO, { ...BODY, cutVersion: 2 })))
      .toBe(`VIDEO_CUT_CHANGED`)
    expect(reviews).toEqual([])
  })

  it(`refuses a post with no cut as VIDEO_NOT_FOUND, the Short and a wrong shape as INVALID_REQUEST`, async () => {
    const { videos, reviews } = setup({ videos: [cut(PostVideoStatus.DRAFT)] })
    expect(await outcome(() => setup().videos.writeReview(VIDEO, BODY))).toBe(`VIDEO_NOT_FOUND`)
    const short = { ...VIDEO, kind: PostVideoKind.SHORT }
    expect(await outcome(() => videos.writeReview(short, BODY))).toBe(`INVALID_REQUEST`)
    expect(await outcome(() => videos.writeReview(VIDEO, { ...BODY, cutVersion: 0 })))
      .toBe(`INVALID_REQUEST`)
    expect(reviews).toEqual([])
  })
})

describe(`what video:send writes as a cut's captions and thumbnail candidates`, () => {
  const cut = (status: PostVideoStatus) =>
    ({ kind: PostVideoKind.VIDEO, status, cutVersion: 3 }) as PostVideo
  const VTT = { bytes: new TextEncoder().encode(`WEBVTT\n`), contentType: `text/vtt` }
  const JPEG = { bytes: new Uint8Array([0xff, 0xd8, 0xff]), contentType: `image/jpeg` }
  const KEY = new RegExp(`^blog/videos/${POST_ID}/[0-9a-f-]{36}\\.`)

  it(`stores a draft's captions under a new .vtt key and points the cut at it`, async () => {
    const { videos, objects, captions, deleted } = setup({ videos: [cut(PostVideoStatus.DRAFT)] })

    expect(await videos.writeCaptions(VIDEO, 3, VTT)).toEqual({
      video: cut(PostVideoStatus.DRAFT),
    })
    expect([...objects.keys()]).toEqual(captions)
    expect(captions[0]).toMatch(KEY)
    expect(captions[0]).toMatch(/\.vtt$/)
    expect(deleted).toEqual([])
  })

  for (
    const [name, videos, code] of [
      [`an approved cut`, [cut(PostVideoStatus.APPROVED)], `VIDEO_NOT_DRAFT`],
      [`a published cut`, [cut(PostVideoStatus.PUBLISHED)], `VIDEO_NOT_DRAFT`],
      [
        `another current cut`,
        [{ ...cut(PostVideoStatus.DRAFT), cutVersion: 4 }],
        `VIDEO_CUT_CHANGED`,
      ],
      [`a post with no cut`, [], `VIDEO_NOT_FOUND`],
    ] as const
  ) {
    it(`refuses captions for ${name} with ${code}, keeps nothing and deletes the new object`, async () => {
      const setUp = setup({ videos: [...videos] })

      expect(await outcome(() => setUp.videos.writeCaptions(VIDEO, 3, VTT))).toBe(code)
      expect(setUp.captions).toEqual([])
      expect(setUp.objects.size).toBe(0)
      expect(setUp.deleted).toHaveLength(1)
    })
  }

  it(`queues the new object for the worker when the store cannot delete it`, async () => {
    const { videos, queued } = setup({
      videos: [cut(PostVideoStatus.APPROVED)],
      failAssetDelete: true,
    })

    expect(await outcome(() => videos.writeCaptions(VIDEO, 3, VTT))).toBe(`VIDEO_NOT_DRAFT`)
    expect(queued).toHaveLength(1)
    expect(queued[0]).toMatch(KEY)
  })

  it(`refuses captions for a post that does not exist before storing anything`, async () => {
    const { videos, objects, deleted } = setup({ posts: [] })

    expect(await outcome(() => videos.writeCaptions(VIDEO, 3, VTT))).toBe(`POST_NOT_FOUND`)
    expect([objects.size, deleted.length]).toEqual([0, 0])
  })

  for (
    const status of [PostVideoStatus.DRAFT, PostVideoStatus.APPROVED, PostVideoStatus.PUBLISHED]
  ) {
    it(`stores a candidate for a cut in status ${PostVideoStatus[status]}`, async () => {
      const { videos, objects, candidates } = setup({ videos: [cut(status)] })

      await videos.writeThumbnailCandidate(VIDEO, `thumb-1-text`, 3, JPEG)

      expect(candidates).toEqual([[`thumb-1-text`, [...objects.keys()][0]]])
      expect(candidates[0][1]).toMatch(/\.jpg$/)
    })
  }

  it(`refuses a candidate with another name or for the Short before storing anything`, async () => {
    const { videos, objects } = setup({ videos: [cut(PostVideoStatus.DRAFT)] })
    const short = { ...VIDEO, kind: PostVideoKind.SHORT }

    expect(await outcome(() => videos.writeThumbnailCandidate(VIDEO, `thumb-4`, 3, JPEG)))
      .toBe(`INVALID_REQUEST`)
    expect(await outcome(() => videos.writeThumbnailCandidate(short, `thumb-1`, 3, JPEG)))
      .toBe(`INVALID_REQUEST`)
    expect(objects.size).toBe(0)
  })

  it(`refuses a candidate of another cut with VIDEO_CUT_CHANGED and deletes the new object`, async () => {
    const { videos, candidates, objects, deleted } = setup({ videos: [cut(PostVideoStatus.DRAFT)] })

    expect(await outcome(() => videos.writeThumbnailCandidate(VIDEO, `thumb-1`, 2, JPEG)))
      .toBe(`VIDEO_CUT_CHANGED`)
    expect(await outcome(() => setup().videos.writeThumbnailCandidate(VIDEO, `thumb-1`, 3, JPEG)))
      .toBe(`VIDEO_NOT_FOUND`)
    expect([candidates, objects.size, deleted.length]).toEqual([[], 0, 1])
  })

  it(`deletes the new object and rethrows when writing its row hits a foreign key violation`, async () => {
    const gone = Object.assign(new Error(`foreign key`), { code: `23503` })
    const { videos, objects, deleted, queued } = setup({
      videos: [cut(PostVideoStatus.DRAFT)],
      failWriteAsset: gone,
    })

    await expect(videos.writeCaptions(VIDEO, 3, VTT)).rejects.toThrow(`foreign key`)
    expect(deleted).toHaveLength(1)
    expect(objects.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`deletes the new object and rethrows when writing its row throws BlogVideoError`, async () => {
    const refused = new BlogVideoError(`VIDEO_NOT_DRAFT`, `Not a draft`)
    const { videos, objects, deleted, queued } = setup({
      videos: [cut(PostVideoStatus.DRAFT)],
      failWriteAsset: refused,
    })

    expect(await outcome(() => videos.writeCaptions(VIDEO, 3, VTT))).toBe(`VIDEO_NOT_DRAFT`)
    expect(deleted).toHaveLength(1)
    expect(objects.size).toBe(0)
    expect(queued).toEqual([])
  })

  it(`keeps the new object when writing its row throws an ambiguous database error`, async () => {
    const { videos, objects, deleted, queued } = setup({
      videos: [cut(PostVideoStatus.DRAFT)],
      failWriteAsset: new Error(`connection lost`),
    })

    await expect(videos.writeCaptions(VIDEO, 3, VTT)).rejects.toThrow(`connection lost`)
    expect(deleted).toEqual([])
    expect(queued).toEqual([])
    expect(objects.size).toBe(1)
  })
})
