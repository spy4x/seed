import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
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
