import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { ByteRange } from "@spy4x/server/http/range"
import { BlogVideoError, PostVideoKind } from "@domain/blog"
import { createBlogVideoApproval } from "./blog-video-approval.ts"

const POST_ID = `01a1658a-5fe7-7ab6-8e4a-0ad1c6ed7100`

/** The approval service over a post that has one cut, whose store holds `stored` bytes or none. */
function build(options: { post?: boolean; file?: boolean; stored?: Uint8Array | null } = {}) {
  const { post = true, file = true, stored = new Uint8Array([1, 2, 3, 4]) } = options
  const keys: string[] = []
  const approval = createBlogVideoApproval({
    db: {
      postVideos: {
        postExists: () => Promise.resolve(post),
        findFile: () =>
          Promise.resolve(file ? { fileKey: `blog/v/k`, contentType: `video/mp4` } : null),
      },
    } as never,
    sql: {} as never,
    files: {
      readRange(key: string, pick: (size: number) => ByteRange | null) {
        keys.push(key)
        if (stored === null) return Promise.resolve(null)
        const range = pick(stored.length)
        const bytes = range === null ? new Uint8Array() : stored.slice(range.start, range.end + 1)
        return Promise.resolve({ size: stored.length, range, bytes })
      },
    } as never,
  })
  return { approval, keys }
}

const reasonOf = (promise: Promise<unknown>) =>
  promise.then(() => null, (error: unknown) => (error as BlogVideoError).code)

it(`readFile answers the cut's type and the slice read from the key the row holds`, async () => {
  const { approval, keys } = build()

  const slice = await approval.readFile(POST_ID, PostVideoKind.VIDEO, () => ({ start: 1, end: 2 }))

  expect(slice).toEqual({
    contentType: `video/mp4`,
    size: 4,
    range: { start: 1, end: 2 },
    bytes: new Uint8Array([2, 3]),
  })
  expect(keys).toEqual([`blog/v/k`])
})

it(`readFile refuses a missing post, a missing cut and a file the store lost with the 404 reasons`, async () => {
  const pick = () => null
  expect(
    await reasonOf(build({ post: false }).approval.readFile(POST_ID, PostVideoKind.VIDEO, pick)),
  )
    .toBe(`POST_NOT_FOUND`)
  expect(
    await reasonOf(build({ file: false }).approval.readFile(POST_ID, PostVideoKind.SHORT, pick)),
  )
    .toBe(`VIDEO_NOT_FOUND`)
  expect(
    await reasonOf(build({ stored: null }).approval.readFile(POST_ID, PostVideoKind.VIDEO, pick)),
  )
    .toBe(`VIDEO_NOT_FOUND`)
})

/** A long cut holding one candidate at `key`, in a store that has its bytes unless `lost`. */
function candidates(key = `blog/v/thumb.jpg`, lost = false) {
  const approval = createBlogVideoApproval({
    db: {
      postVideos: {
        postExists: () => Promise.resolve(true),
        findThumbnailCandidate: (_: string, __: PostVideoKind, name: string) =>
          Promise.resolve(name === `thumb-1` ? key : null),
      },
    } as never,
    sql: {} as never,
    files: {
      readRange(_: string, pick: (size: number) => ByteRange | null) {
        if (lost) return Promise.resolve(null)
        const range = pick(3)
        const bytes = range === null
          ? new Uint8Array()
          : new Uint8Array([9, 8, 7]).slice(range.start, range.end + 1)
        return Promise.resolve({ size: 3, range, bytes })
      },
    } as never,
  })
  return approval
}

it(`readThumbnailCandidate answers the whole image with the type of its key's ending`, async () => {
  const read = (key: string) =>
    candidates(key).readThumbnailCandidate(POST_ID, PostVideoKind.VIDEO, `thumb-1`)

  expect(await read(`blog/v/a.jpg`)).toEqual({
    contentType: `image/jpeg`,
    bytes: new Uint8Array([9, 8, 7]),
  })
  expect((await read(`blog/v/a.png`)).contentType).toBe(`image/png`)
})

it(`a candidate is refused for an unknown name, the Short, one not stored and a file the store lost`, async () => {
  const actor = { userId: 7, requestId: null }
  const body = { cutVersion: 1 }
  const { VIDEO, SHORT } = PostVideoKind
  for (
    const [approval, kind, name, reason] of [
      [candidates(), VIDEO, `thumb-4`, `INVALID_REQUEST`],
      [candidates(), SHORT, `thumb-1`, `INVALID_REQUEST`],
      [candidates(), VIDEO, `thumb-2`, `VIDEO_NOT_FOUND`],
      [candidates(`blog/v/a.jpg`, true), VIDEO, `thumb-1`, `VIDEO_NOT_FOUND`],
    ] as const
  ) {
    expect(await reasonOf(approval.readThumbnailCandidate(POST_ID, kind, name))).toBe(reason)
    if (reason === `INVALID_REQUEST`) {
      expect(await reasonOf(approval.chooseThumbnail(POST_ID, kind, name, body, actor)))
        .toBe(reason)
    }
  }
  for (const bad of [{}, { cutVersion: 0 }, { cutVersion: 2147483648 }, { cutVersion: 1, x: 1 }]) {
    expect(await reasonOf(candidates().chooseThumbnail(POST_ID, VIDEO, `thumb-1`, bad, actor)))
      .toBe(`INVALID_REQUEST`)
  }
})

describe(`replaceAsset`, () => {
  const ACTOR = { userId: 7, requestId: null }
  const VTT = { bytes: new TextEncoder().encode(`WEBVTT\n`), contentType: `text/vtt` }

  function setup(options: {
    refused?: string
    beginError?: Error
    failDelete?: boolean
  } = {}) {
    const stored = new Map<string, Uint8Array>()
    const deleted: string[] = []
    const queued: string[] = []
    const approval = createBlogVideoApproval({
      db: {
        postVideos: { postExists: () => Promise.resolve(true) },
        begin: <T>(run: (tx: unknown) => Promise<T>) =>
          options.beginError ? Promise.reject(options.beginError) : run({
            postVideoSends: {
              replaceAsset: () =>
                Promise.resolve(options.refused ? { refused: options.refused } : { id: `v` }),
            },
          }),
      } as never,
      sql: ((_strings: unknown, key: string) => (queued.push(key), Promise.resolve([]))) as never,
      files: {
        put: (key: string, bytes: Uint8Array) => (stored.set(key, bytes), Promise.resolve()),
        delete: (key: string) => {
          if (options.failDelete) return Promise.reject(new Error(`delete down`))
          stored.delete(key)
          deleted.push(key)
          return Promise.resolve()
        },
        readRange: () => Promise.resolve(null),
      },
    })
    return { approval, stored, deleted, queued }
  }

  for (const refusal of [`VIDEO_NOT_FOUND`, `VIDEO_ALREADY_SENT`] as const) {
    it(`deletes the stored asset when replaceAsset refuses with ${refusal}`, async () => {
      const { approval, stored, deleted, queued } = setup({ refused: refusal })

      expect(
        await reasonOf(
          approval.replaceAsset(POST_ID, PostVideoKind.VIDEO, `captions`, VTT, ACTOR),
        ),
      ).toBe(refusal)
      expect(deleted).toHaveLength(1)
      expect(stored.size).toBe(0)
      expect(queued).toEqual([])
    })
  }

  it(`keeps the stored asset when db.begin throws an ambiguous database error`, async () => {
    const { approval, stored, deleted, queued } = setup({
      beginError: new Error(`connection lost`),
    })

    await expect(
      approval.replaceAsset(POST_ID, PostVideoKind.VIDEO, `captions`, VTT, ACTOR),
    ).rejects.toThrow(`connection lost`)
    expect(deleted).toEqual([])
    expect(queued).toEqual([])
    expect(stored.size).toBe(1)
  })
})
