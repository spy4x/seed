import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  BLOG_VIDEO_CHANNEL_KINDS,
  BlogVideoError,
  parseBlogUploadTokenCreate,
  parsePostVideoApprove,
  parsePostVideoDraftEdit,
  parsePostVideoDraftText,
  parsePostVideoReview,
  parsePostVideoUploadStart,
  POST_VIDEO_MAX_BYTES,
  POST_VIDEO_MAX_CHAPTERS,
  POST_VIDEO_MIN_PART_BYTES,
  POST_VIDEO_REVIEW_MAX_RECORDING_SECONDS,
  POST_VIDEO_REVIEW_MAX_WORDS,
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

describe(`parsePostVideoDraftText`, () => {
  const TEXT = { title: `Seed in 5 minutes`, description: `What it does.`, chapters: [] }
  const NUL = `a\u0000b`
  const chapter = (title: string) => [{ start: 0, title }]

  // One row per body: what the parse answers and, for a refusal, the field that failed.
  const ROWS: { name: string; body: unknown; field?: string }[] = [
    { name: `a title of exactly 100 characters`, body: { ...TEXT, title: `t`.repeat(100) } },
    {
      name: `a title of 101 characters`,
      body: { ...TEXT, title: `t`.repeat(101) },
      field: `title`,
    },
    { name: `a description of exactly 5000`, body: { ...TEXT, description: `d`.repeat(5000) } },
    {
      name: `a description of 5001`,
      body: { ...TEXT, description: `d`.repeat(5001) },
      field: `description`,
    },
    {
      name: `a description of lines, as video:cut writes it`,
      body: { ...TEXT, description: `One. Two.\n\n0:00 Start here\r\n1:15 The fix\tend` },
    },
    {
      name: `a line break in the title`,
      body: { ...TEXT, title: `a\nb` },
      field: `title`,
    },
    { name: `a null character in the title`, body: { ...TEXT, title: NUL }, field: `title` },
    {
      name: `a null character in the description`,
      body: { ...TEXT, description: NUL },
      field: `description`,
    },
    {
      name: `a null character in a chapter title`,
      body: { ...TEXT, chapters: chapter(NUL) },
      field: `chapters[0].title`,
    },
  ]
  for (const row of ROWS) {
    it(`${row.field ? `refuses` : `reads`} ${row.name}`, () => {
      let error: unknown
      try {
        parsePostVideoDraftText(row.body)
      } catch (e) {
        error = e
      }
      if (!row.field) return expect(error).toBeUndefined()
      expect(error).toBeInstanceOf(BlogVideoError)
      expect((error as BlogVideoError).code).toBe(`INVALID_REQUEST`)
      expect(Object.keys((error as BlogVideoError).fields ?? {})).toEqual([row.field])
    })
  }

  it(`refuses a null character in the operator's edit of the description and a chapter`, () => {
    expect(outcome(() => parsePostVideoDraftEdit({ ...TEXT, description: NUL })))
      .toBe(`INVALID_REQUEST`)
    expect(outcome(() => parsePostVideoDraftEdit({ ...TEXT, chapters: chapter(NUL) })))
      .toBe(`INVALID_REQUEST`)
  })
})

describe(`parsePostVideoReview`, () => {
  const REVIEW = {
    recordingSeconds: 600,
    words: [{ start: 0.5, end: 0.9, text: `Hello` }],
    keeps: [{ start: 0, end: 300 }],
    cuts: [
      { start: 300, end: 310, reason: `silence` },
      { start: 400, end: 410, reason: `retake`, note: `said again` },
    ],
    chapters: [{ start: 0, title: `Intro` }],
    shorts: [{ start: 10, end: 50, title: `A Short` }],
    titles: [`One`, `Two`, `Three`],
  }
  const NUL = `a\u0000b`
  const body = (review: unknown) => ({ cutVersion: 1, review })
  const with_ = (change: Record<string, unknown>) => body({ ...REVIEW, ...change })
  const many = <T>(n: number, item: T): T[] => Array.from({ length: n }, () => item)

  // One row per body: the field its refusal names, or `` for one the parse reads.
  const ROWS: { name: string; body: unknown; field: string }[] = [
    { name: `a full review`, body: body(REVIEW), field: `` },
    { name: `cut version 0`, body: { cutVersion: 0, review: REVIEW }, field: `cutVersion` },
    {
      name: `the largest cut version`,
      body: { cutVersion: 2 ** 31 - 1, review: REVIEW },
      field: ``,
    },
    {
      name: `a cut version past the column`,
      body: { cutVersion: 2 ** 31, review: REVIEW },
      field: `cutVersion`,
    },
    { name: `a key it does not know`, body: { ...body(REVIEW), x: 1 }, field: `x` },
    { name: `a key the review does not know`, body: with_({ x: 1 }), field: `review.x` },
    {
      name: `a recording of exactly 6 hours`,
      body: with_({
        recordingSeconds: POST_VIDEO_REVIEW_MAX_RECORDING_SECONDS,
        words: [],
        cuts: [],
        chapters: [],
        shorts: [],
        titles: [],
      }),
      field: ``,
    },
    {
      name: `a recording over 6 hours`,
      body: with_({ recordingSeconds: POST_VIDEO_REVIEW_MAX_RECORDING_SECONDS + 1 }),
      field: `review.recordingSeconds`,
    },
    {
      name: `a recording of 0 seconds`,
      body: with_({ recordingSeconds: 0 }),
      field: `review.recordingSeconds`,
    },
    {
      name: `${POST_VIDEO_REVIEW_MAX_WORDS + 1} words`,
      body: with_({ words: many(POST_VIDEO_REVIEW_MAX_WORDS + 1, REVIEW.words[0]) }),
      field: `review.words`,
    },
    {
      name: `${POST_VIDEO_REVIEW_MAX_WORDS} words`,
      body: with_({ words: many(POST_VIDEO_REVIEW_MAX_WORDS, REVIEW.words[0]) }),
      field: ``,
    },
    {
      name: `a word of 101 characters`,
      body: with_({ words: [{ start: 0, end: 1, text: `w`.repeat(101) }] }),
      field: `review.words[0].text`,
    },
    {
      name: `an empty word`,
      body: with_({ words: [{ start: 0, end: 1, text: `` }] }),
      field: `review.words[0].text`,
    },
    {
      name: `a zero-length word`,
      body: with_({ words: [{ start: 1, end: 1, text: `a` }] }),
      field: ``,
    },
    {
      name: `a word that ends before it starts`,
      body: with_({ words: [{ start: 2, end: 1, text: `a` }] }),
      field: `review.words[0]`,
    },
    {
      name: `a word past the recording`,
      body: with_({ words: [{ start: 599, end: 601, text: `a` }] }),
      field: `review.words[0]`,
    },
    { name: `no keeps`, body: with_({ keeps: [] }), field: `review.keeps` },
    { name: `2001 keeps`, body: with_({ keeps: many(2001, { start: 0, end: 1 }) }), field: `` },
    {
      name: `2002 keeps`,
      body: with_({ keeps: many(2002, { start: 0, end: 1 }) }),
      field: `review.keeps`,
    },
    {
      name: `a keep of no length`,
      body: with_({ keeps: [{ start: 5, end: 5 }] }),
      field: `review.keeps[0]`,
    },
    {
      name: `a keep with a negative start`,
      body: with_({ keeps: [{ start: -1, end: 5 }] }),
      field: `review.keeps[0].start`,
    },
    {
      name: `a keep past the recording`,
      body: with_({ keeps: [{ start: 0, end: 601 }] }),
      field: `review.keeps[0]`,
    },
    { name: `4001 cuts`, body: with_({ cuts: many(4001, REVIEW.cuts[0]) }), field: `review.cuts` },
    {
      name: `a cut with an unknown reason`,
      body: with_({ cuts: [{ start: 1, end: 2, reason: `boring` }] }),
      field: `review.cuts[0].reason`,
    },
    {
      name: `a note of 500 characters`,
      body: with_({ cuts: [{ start: 1, end: 2, reason: `filler`, note: `n`.repeat(500) }] }),
      field: ``,
    },
    {
      name: `a note of 501 characters`,
      body: with_({ cuts: [{ start: 1, end: 2, reason: `filler`, note: `n`.repeat(501) }] }),
      field: `review.cuts[0].note`,
    },
    {
      name: `a cut past the recording`,
      body: with_({ cuts: [{ start: 599, end: 601, reason: `filler` }] }),
      field: `review.cuts[0]`,
    },
    {
      name: `101 chapters`,
      body: with_({ chapters: many(101, { start: 0, title: `c` }) }),
      field: `review.chapters`,
    },
    {
      name: `a chapter at the end of the recording`,
      body: with_({ chapters: [{ start: 600, title: `c` }] }),
      field: ``,
    },
    {
      name: `a chapter past the recording`,
      body: with_({ chapters: [{ start: 601, title: `c` }] }),
      field: `review.chapters[0].start`,
    },
    {
      name: `a chapter title of 101 characters`,
      body: with_({ chapters: [{ start: 1, title: `c`.repeat(101) }] }),
      field: `review.chapters[0].title`,
    },
    {
      name: `4 Shorts`,
      body: with_({ shorts: many(4, REVIEW.shorts[0]) }),
      field: `review.shorts`,
    },
    {
      name: `a Short past the recording`,
      body: with_({ shorts: [{ start: 10, end: 700, title: `s` }] }),
      field: `review.shorts[0]`,
    },
    {
      name: `an empty Short title`,
      body: with_({ shorts: [{ start: 10, end: 50, title: `` }] }),
      field: `review.shorts[0].title`,
    },
    { name: `4 titles`, body: with_({ titles: [`a`, `b`, `c`, `d`] }), field: `review.titles` },
    {
      name: `a title of 101 characters`,
      body: with_({ titles: [`t`.repeat(101)] }),
      field: `review.titles[0]`,
    },
    {
      name: `a null character in a word`,
      body: with_({ words: [{ start: 0, end: 1, text: NUL }] }),
      field: `review.words[0].text`,
    },
    {
      name: `a null character in a note`,
      body: with_({ cuts: [{ start: 1, end: 2, reason: `filler`, note: NUL }] }),
      field: `review.cuts[0].note`,
    },
    {
      name: `a null character in a chapter title`,
      body: with_({ chapters: [{ start: 1, title: NUL }] }),
      field: `review.chapters[0].title`,
    },
    {
      name: `a null character in a Short title`,
      body: with_({ shorts: [{ start: 10, end: 50, title: NUL }] }),
      field: `review.shorts[0].title`,
    },
    {
      name: `a null character in a title option`,
      body: with_({ titles: [NUL] }),
      field: `review.titles[0]`,
    },
  ]
  for (const row of ROWS) {
    it(`${row.field ? `refuses ${row.name}, naming ${row.field}` : `reads ${row.name}`}`, () => {
      let error: unknown
      try {
        parsePostVideoReview(row.body)
      } catch (e) {
        error = e
      }
      if (!row.field) return expect(error).toBeUndefined()
      expect(error).toBeInstanceOf(BlogVideoError)
      expect((error as BlogVideoError).code).toBe(`INVALID_REQUEST`)
      expect(Object.keys((error as BlogVideoError).fields ?? {})[0]).toBe(row.field)
    })
  }

  it(`reads the cut version and the review back as sent`, () => {
    expect(parsePostVideoReview(body(REVIEW))).toEqual({ cutVersion: 1, review: REVIEW })
  })
})

describe(`which channels take a video`, () => {
  it(`is Telegram and Bluesky for a Short and no channel kind for the video until the YouTube upload lands`, () => {
    expect(BLOG_VIDEO_CHANNEL_KINDS[PostVideoKind.VIDEO].size).toBe(0)
    expect([...BLOG_VIDEO_CHANNEL_KINDS[PostVideoKind.SHORT]]).toEqual([`telegram`, `bluesky`])
  })
})
