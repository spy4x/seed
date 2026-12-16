import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BLOG_VIDEO_CHANNEL_KINDS,
  BlogVideoError,
  parseBlogUploadTokenCreate,
  parsePostVideoApprove,
  parsePostVideoDraftEdit,
  parsePostVideoUploadStart,
  POST_VIDEO_MAX_BYTES,
  POST_VIDEO_MAX_CHAPTERS,
  POST_VIDEO_MIN_PART_BYTES,
  PostVideoKind,
  postVideoPartBytes,
  postVideoPartCount,
  postVideoPartSize,
} from "./videos.ts"

const MIB = 1024 * 1024
const GIB = 1024 * MIB

/** The code `parse` throws, or `ok`. */
function outcome(parse: () => unknown): string {
  try {
    parse()
    return `ok`
  } catch (error) {
    if (error instanceof BlogVideoError) return error.code
    throw error
  }
}

describe(`parsePostVideoUploadStart`, () => {
  it(`caps the video at 2 GiB and the Short at 512 MiB`, () => {
    expect(POST_VIDEO_MAX_BYTES[PostVideoKind.VIDEO]).toBe(2 * GIB)
    expect(POST_VIDEO_MAX_BYTES[PostVideoKind.SHORT]).toBe(512 * MIB)
  })

  // One row per start: the kind, the body, and what the parse answers.
  const ROWS: { name: string; kind: PostVideoKind; body: unknown; expected: string }[] = [
    {
      name: `an mp4 video of exactly 2 GiB`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: 2 * GIB },
      expected: `ok`,
    },
    {
      name: `a video one byte over 2 GiB`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: 2 * GIB + 1 },
      expected: `FILE_TOO_LARGE`,
    },
    {
      name: `a webm Short of exactly 512 MiB`,
      kind: PostVideoKind.SHORT,
      body: { contentType: `video/webm`, size: 512 * MIB },
      expected: `ok`,
    },
    {
      name: `a Short one byte over 512 MiB`,
      kind: PostVideoKind.SHORT,
      body: { contentType: `video/mp4`, size: 512 * MIB + 1 },
      expected: `FILE_TOO_LARGE`,
    },
    {
      name: `a picture`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `image/png`, size: 10 },
      expected: `FILE_TYPE`,
    },
    {
      name: `a type with parameters`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4; codecs=avc1`, size: 10 },
      expected: `FILE_TYPE`,
    },
    {
      name: `an empty file`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: 0 },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a size that is no whole number`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: 1.5 },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a size sent as text`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: `10` },
      expected: `INVALID_REQUEST`,
    },
    {
      name: `a key the start does not take, such as an object key`,
      kind: PostVideoKind.VIDEO,
      body: { contentType: `video/mp4`, size: 10, key: `notes/x` },
      expected: `INVALID_REQUEST`,
    },
  ]
  for (const row of ROWS) {
    it(`answers ${row.expected} for ${row.name}`, () => {
      expect(outcome(() => parsePostVideoUploadStart(row.body, row.kind))).toBe(row.expected)
    })
  }
})

describe(`the part size the server picks`, () => {
  it(`is 8 MiB for every file up to the cap, the last part what is left`, () => {
    const size = 2 * GIB
    const partSize = postVideoPartSize(size)

    expect(partSize).toBe(POST_VIDEO_MIN_PART_BYTES)
    expect(POST_VIDEO_MIN_PART_BYTES).toBe(8 * MIB)
    expect(postVideoPartCount(size, partSize)).toBe(256)
    expect(postVideoPartBytes(20 * MIB, partSize, 3)).toBe(4 * MIB)
    expect(postVideoPartCount(1, postVideoPartSize(1))).toBe(1)
  })

  it(`grows in whole MiB so a file never needs more than 10,000 parts`, () => {
    const size = 100 * GIB
    const partSize = postVideoPartSize(size)

    expect(partSize % MIB).toBe(0)
    expect(postVideoPartCount(size, partSize)).toBeLessThanOrEqual(10_000)
  })
})

describe(`parseBlogUploadTokenCreate`, () => {
  const VALID = { name: ` Video script `, expiresInDays: 90, password: `p` }

  it(`trims the name`, () => {
    expect(parseBlogUploadTokenCreate(VALID).name).toBe(`Video script`)
  })

  // One row per refused create.
  const ROWS: { name: string; body: unknown }[] = [
    { name: `a name of spaces`, body: { ...VALID, name: `   ` } },
    { name: `a name of 61 characters`, body: { ...VALID, name: `é`.repeat(61) } },
    { name: `a name with a line break`, body: { ...VALID, name: `a\nb` } },
    { name: `a token that never expires`, body: { ...VALID, expiresInDays: null } },
    { name: `a lifetime not offered`, body: { ...VALID, expiresInDays: 1 } },
    { name: `no password`, body: { name: `x`, expiresInDays: 30 } },
  ]
  for (const row of ROWS) {
    it(`refuses ${row.name} as INVALID_REQUEST`, () => {
      expect(outcome(() => parseBlogUploadTokenCreate(row.body))).toBe(`INVALID_REQUEST`)
    })
  }

  it(`accepts a name of 60 characters, counted as characters`, () => {
    expect(outcome(() => parseBlogUploadTokenCreate({ ...VALID, name: `😀`.repeat(60) })))
      .toBe(`ok`)
  })
})

describe(`parsePostVideoApprove`, () => {
  it(`reads the cut number and the publish time as a date`, () => {
    expect(parsePostVideoApprove({ cutVersion: 3, publishAt: `2027-01-05T09:00:00.000Z` }))
      .toEqual({ cutVersion: 3, publishAt: new Date(`2027-01-05T09:00:00.000Z`) })
  })

  it(`leaves the publish time null when the body has none`, () => {
    expect(parsePostVideoApprove({ cutVersion: 1 })).toEqual({ cutVersion: 1, publishAt: null })
  })

  const ROWS = [
    { name: `no cut number`, body: {} },
    { name: `a cut number of 0`, body: { cutVersion: 0 } },
    { name: `a cut number that is not whole`, body: { cutVersion: 1.5 } },
    { name: `a cut number as text`, body: { cutVersion: `1` } },
    { name: `a publish time that is no date`, body: { cutVersion: 1, publishAt: `soon` } },
    { name: `a key it does not know`, body: { cutVersion: 1, channels: [] } },
    { name: `a body that is no object`, body: [1] },
  ]
  for (const row of ROWS) {
    it(`refuses ${row.name} as INVALID_REQUEST`, () => {
      expect(outcome(() => parsePostVideoApprove(row.body))).toBe(`INVALID_REQUEST`)
    })
  }
})

describe(`parsePostVideoDraftEdit`, () => {
  const TEXT = { title: `Seed in 5 minutes`, description: `What it does.`, chapters: [] }

  it(`reads the text, and a publish time as a date`, () => {
    expect(parsePostVideoDraftEdit({ ...TEXT, publishAt: `2027-01-05T09:00:00.000Z` }))
      .toEqual({ ...TEXT, publishAt: new Date(`2027-01-05T09:00:00.000Z`) })
  })

  it(`reads a null publish time as a clear, and none as a keep`, () => {
    expect(parsePostVideoDraftEdit({ ...TEXT, publishAt: null })).toEqual({
      ...TEXT,
      publishAt: null,
    })
    expect(parsePostVideoDraftEdit(TEXT)).toEqual(TEXT)
  })

  const ROWS = [
    { name: `an empty title`, body: { ...TEXT, title: `` } },
    { name: `a title with a control character`, body: { ...TEXT, title: `a\u0007b` } },
    {
      name: `${POST_VIDEO_MAX_CHAPTERS + 1} chapters`,
      body: {
        ...TEXT,
        chapters: Array.from({ length: POST_VIDEO_MAX_CHAPTERS + 1 }, (_, i) => ({
          start: i,
          title: `Part ${i}`,
        })),
      },
    },
    { name: `a publish time that is no date`, body: { ...TEXT, publishAt: `tomorrow` } },
    { name: `a key it does not know`, body: { ...TEXT, status: 2 } },
  ]
  for (const row of ROWS) {
    it(`refuses ${row.name} as INVALID_REQUEST`, () => {
      expect(outcome(() => parsePostVideoDraftEdit(row.body))).toBe(`INVALID_REQUEST`)
    })
  }
})

describe(`which channels take a video`, () => {
  it(`is Telegram for a Short and no channel kind for the video until the YouTube upload lands`, () => {
    expect(BLOG_VIDEO_CHANNEL_KINDS[PostVideoKind.VIDEO].size).toBe(0)
    expect([...BLOG_VIDEO_CHANNEL_KINDS[PostVideoKind.SHORT]]).toEqual([`telegram`])
  })
})
