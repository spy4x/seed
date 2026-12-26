import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  chaptersOf,
  firstTitle,
  requestedEditList,
  type SendPorts,
  type SendSettings,
  sendSettings,
  srtToVtt,
  videoSend,
} from "./video-send.ts"

const ADMIN = `https://admin.example.com`
const POST_ID = `0190f5a1-0000-7000-8000-000000000001`
const GOOD = `tpu_good-token-value`
const SETTINGS: SendSettings = { adminUrl: ADMIN, token: GOOD }
/** The fake server's part size, so a 10-byte file has three parts. */
const PART = 4
const DESCRIPTION = `What this video shows.\n\n0:00 Intro\n1:05 The fix\n1:02:03 Wrap-up\n`

interface Upload {
  uploadId: string
  size: number
  stored: Map<number, number>
}

/**
 * The upload routes and the file store in memory, as `apps/api/routes/admin/blog-videos.ts` and
 * its service answer them, with every request the command makes recorded.
 */
function fakeServer(options: { storeRefuses?: boolean; requested?: unknown } = {}) {
  const videos = new Map<number, { size: number; status: number; cutVersion: number }>()
  const uploads = new Map<number, Upload>()
  const drafts: unknown[] = []
  const reviews: unknown[] = []
  const assets: {
    path: string
    cutVersion: number
    contentType: string | null
    bytes: Uint8Array
  }[] = []
  const puts: string[] = []
  const starts: string[] = []
  let ids = 0
  /** Throws instead of answering the PUT with this index (1-based), as a dropped connection. */
  let dropPut = 0
  let putCount = 0
  const kindOf = (name: string) => name === `video` ? 1 : 2
  const json = (body: unknown, status = 200) => Response.json(body, { status })
  const refuse = (status: number, reason: string) =>
    json({ error: { code: `x`, message: reason, reason, requestId: `r` } }, status)
  const partsOf = (kind: number, upload: Upload) => {
    const partCount = Math.ceil(upload.size / PART)
    const missing = []
    for (let n = 1; n <= partCount; n++) {
      const want = Math.min(PART, upload.size - (n - 1) * PART)
      if (upload.stored.get(n) !== want) {
        missing.push({
          partNumber: n,
          url: `https://store.example.com/${kind}/${upload.uploadId}/${n}`,
        })
      }
    }
    return { uploadId: upload.uploadId, partSize: PART, partCount, missing, expiresIn: 300 }
  }

  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input))
    const method = init?.method ?? `GET`
    if (url.host === `store.example.com`) {
      putCount++
      if (putCount === dropPut) throw new TypeError(`connection reset`)
      const [, kind, uploadId, n] = url.pathname.split(`/`)
      const upload = uploads.get(Number(kind))
      if (!upload || upload.uploadId !== uploadId || options.storeRefuses) {
        return new Response(`no`, { status: 403 })
      }
      puts.push(`${Number(kind) === 1 ? `video` : `short`} ${n}`)
      upload.stored.set(Number(n), (init?.body as Uint8Array).byteLength)
      return new Response(null, { status: 200 })
    }
    if (new Headers(init?.headers).get(`authorization`) !== `Bearer ${GOOD}`) {
      return refuse(401, `TOKEN_INVALID`)
    }
    const path = url.pathname.replace(`/api/admin/blog`, ``)
    let m = path.match(/^\/posts\/by-slug\/([^/]+)\/videos$/)
    if (m && method === `GET`) {
      if (m[1] !== `weekly-1`) return refuse(404, `POST_NOT_FOUND`)
      return json({
        postId: POST_ID,
        videos: [...videos].map(([kind, v]) => ({ kind, contentType: `video/mp4`, ...v })),
        uploads: [...uploads].map(([kind, u]) => ({
          kind,
          uploadId: u.uploadId,
          contentType: `video/mp4`,
          size: u.size,
        })),
      })
    }
    if (path === `/posts/${POST_ID}/videos/video/edit-list` && method === `GET`) {
      return options.requested ? json(options.requested) : refuse(404, `VIDEO_NOT_FOUND`)
    }
    m = path.match(/^\/posts\/[^/]+\/videos\/(video|short)\/draft$/)
    if (m && method === `PUT`) {
      const video = videos.get(kindOf(m[1]))
      if (!video) return refuse(404, `VIDEO_NOT_FOUND`)
      if (video.status !== 1) return refuse(409, `VIDEO_NOT_DRAFT`)
      drafts.push(JSON.parse(String(init?.body)))
      return json({ video })
    }
    m = path.match(/^\/posts\/[^/]+\/videos\/(video|short)\/review$/)
    if (m && method === `PUT`) {
      const video = videos.get(kindOf(m[1]))
      if (!video) return refuse(404, `VIDEO_NOT_FOUND`)
      const body = JSON.parse(String(init?.body))
      if (body.cutVersion !== video.cutVersion) return refuse(409, `VIDEO_CUT_CHANGED`)
      reviews.push(body)
      return json({ video })
    }
    m = path.match(/^\/posts\/[^/]+\/videos\/video\/(cut-captions|thumbnail-candidates\/[^/]+)$/)
    if (m && method === `PUT`) {
      const video = videos.get(1)
      if (!video) return refuse(404, `VIDEO_NOT_FOUND`)
      const cutVersion = Number(url.searchParams.get(`cutVersion`))
      if (cutVersion !== video.cutVersion) return refuse(409, `VIDEO_CUT_CHANGED`)
      if (m[1] === `cut-captions` && video.status !== 1) return refuse(409, `VIDEO_NOT_DRAFT`)
      const headers = new Headers(init?.headers)
      assets.push({
        path: m[1],
        cutVersion,
        contentType: headers.get(`content-type`),
        bytes: init?.body as Uint8Array,
      })
      return json({ video })
    }
    m = path.match(
      /^\/posts\/[^/]+\/videos\/(video|short)\/uploads(?:\/([^/]+)\/(parts|complete))?$/,
    )
    if (!m) return refuse(404, `NOT_FOUND`)
    const kind = kindOf(m[1])
    if (method === `POST` && !m[2]) {
      starts.push(m[1])
      const { size } = JSON.parse(String(init?.body))
      const upload = { uploadId: `up-${++ids}`, size, stored: new Map() }
      uploads.set(kind, upload)
      return json(
        { uploadId: upload.uploadId, partSize: PART, partCount: Math.ceil(size / PART) },
        201,
      )
    }
    const upload = uploads.get(kind)
    if (!upload || upload.uploadId !== m[2]) return refuse(404, `UPLOAD_NOT_FOUND`)
    if (m[3] === `parts`) return json({ ...partsOf(kind, upload), stored: [] })
    if (partsOf(kind, upload).missing.length) return refuse(409, `PARTS_MISSING`)
    uploads.delete(kind)
    const cutVersion = (videos.get(kind)?.cutVersion ?? 0) + 1
    videos.set(kind, { size: upload.size, status: 1, cutVersion })
    return json({ video: { kind, contentType: `video/mp4`, ...videos.get(kind) } })
  }
  return {
    fetch: fetch as typeof globalThis.fetch,
    videos,
    uploads,
    drafts,
    reviews,
    assets,
    puts,
    starts,
    dropPutNumber: (n: number) => (dropPut = putCount + n),
  }
}

/** A cut folder in memory: a 10-byte long video (3 parts) and a 5-byte Short (2 parts). */
function cutFolder(files: Record<string, string | Uint8Array> = {}) {
  const all: Record<string, string | Uint8Array> = {
    "long.mp4": new Uint8Array(10).fill(1),
    "short.mp4": new Uint8Array(5).fill(2),
    "titles.md": `# Title options\n\n1. First title\n2. Second title\n`,
    "description.md": DESCRIPTION,
    ...files,
  }
  const reads: string[] = []
  const name = (path: string) => path.split(`/`).at(-1)!
  const port: SendPorts[`files`] = {
    size: (path) => {
      const file = all[name(path)]
      // A text file counts only when it is review.json or long.srt: the other strings stand for
      // missing files.
      if (typeof file === `string` && [`review.json`, `long.srt`].includes(name(path))) {
        return Promise.resolve(file.length)
      }
      return Promise.resolve(file instanceof Uint8Array ? file.byteLength : null)
    },
    read: (path, offset, length) => {
      reads.push(`${name(path)} ${offset}+${length}`)
      return Promise.resolve((all[name(path)] as Uint8Array).slice(offset, offset + length))
    },
    readText: (path) => {
      const file = all[name(path)]
      return Promise.resolve(typeof file === `string` ? file : null)
    },
  }
  return { port, reads }
}

function run(
  server: ReturnType<typeof fakeServer>,
  files = cutFolder().port,
  settings = SETTINGS,
  slug = `weekly-1`,
) {
  const lines: string[] = []
  const done = videoSend({ slug, folder: `/cut`, settings }, {
    fetch: server.fetch,
    files,
    log: (line) => lines.push(line),
    now: () => 0,
  })
  return { done, lines }
}

describe(`video:send`, () => {
  it(`leaves a draft video and Short on the post and answers the admin link to it`, async () => {
    const server = fakeServer()
    const { port, reads } = cutFolder()
    const link = await run(server, port).done

    expect(link).toBe(`${ADMIN}/blog/${POST_ID}`)
    expect(server.videos.get(1)).toEqual({ size: 10, status: 1, cutVersion: 1 })
    expect(server.videos.get(2)).toEqual({ size: 5, status: 1, cutVersion: 1 })
    expect(server.puts).toEqual([`video 1`, `video 2`, `video 3`, `short 1`, `short 2`])
    // Each part is read on its own, at its offset: never the whole file.
    expect(reads).toEqual([
      `long.mp4 0+4`,
      `long.mp4 4+4`,
      `long.mp4 8+2`,
      `short.mp4 0+4`,
      `short.mp4 4+1`,
    ])
  })

  it(`a run killed after some parts, then run again, sends only the parts still missing`, async () => {
    const server = fakeServer()
    server.dropPutNumber(2)
    await expect(run(server).done).rejects.toThrow(`connection reset`)
    expect(server.puts).toEqual([`video 1`])

    server.puts.length = 0
    const again = run(server)
    await again.done

    expect(server.puts).toEqual([`video 2`, `video 3`, `short 1`, `short 2`])
    // The rerun resumed the open upload instead of starting the file over.
    expect(server.starts).toEqual([`video`, `short`])
    expect(again.lines).toContain(`video: resuming, 1 part(s) already sent.`)
    expect(server.videos.get(1)?.cutVersion).toBe(1)
  })

  it(`skips a file the server already holds as the current cut`, async () => {
    const server = fakeServer()
    await run(server).done
    server.puts.length = 0
    server.starts.length = 0

    const again = run(server)
    await again.done

    expect(server.puts).toEqual([])
    expect(server.starts).toEqual([])
    expect(again.lines).toContain(`video: the server already has long.mp4 as cut 1; skipped.`)
  })

  it(`sends a changed file again as a new cut`, async () => {
    const server = fakeServer()
    await run(server).done
    await run(server, cutFolder({ "long.mp4": new Uint8Array(6) }).port).done

    expect(server.videos.get(1)).toEqual({ size: 6, status: 1, cutVersion: 2 })
    expect(server.videos.get(2)?.cutVersion).toBe(1)
  })

  it(`writes the first title, the description and its chapters to the long video's draft`, async () => {
    const server = fakeServer()
    await run(server).done

    expect(server.drafts).toEqual([{
      title: `First title`,
      description: DESCRIPTION.trim(),
      chapters: [
        { start: 0, title: `Intro` },
        { start: 65, title: `The fix` },
        { start: 3723, title: `Wrap-up` },
      ],
    }])
  })

  it(`leaves an approved cut's text alone and never approves or publishes`, async () => {
    const server = fakeServer()
    server.videos.set(1, { size: 10, status: 2, cutVersion: 4 })
    const { done, lines } = run(server)
    await done

    expect(server.drafts).toEqual([])
    expect(server.videos.get(1)).toEqual({ size: 10, status: 2, cutVersion: 4 })
    expect(lines).toContain(`video: the cut is approved or published; its text is left as it is.`)
  })

  const REVIEW = JSON.stringify({ recordingSeconds: 60 })

  it(`sends review.json with the cut version of the long cut it just sent`, async () => {
    const server = fakeServer()
    await run(server, cutFolder({ "review.json": REVIEW }).port).done

    expect(server.reviews).toEqual([{ cutVersion: 1, review: { recordingSeconds: 60 } }])
  })

  it(`sends it again on a rerun, for the cut the server already holds`, async () => {
    const server = fakeServer()
    const files = cutFolder({ "review.json": REVIEW }).port
    await run(server, files).done
    await run(server, cutFolder({ "long.mp4": new Uint8Array(6), "review.json": REVIEW }).port).done
    const again = run(
      server,
      cutFolder({ "long.mp4": new Uint8Array(6), "review.json": REVIEW }).port,
    )
    await again.done

    expect(server.reviews.map((r) => (r as { cutVersion: number }).cutVersion)).toEqual([1, 2, 2])
    expect(again.lines).toContain(`video: wrote the review of cut 2.`)
  })

  it(`sends it for an approved cut too, which its text is not`, async () => {
    const server = fakeServer()
    server.videos.set(1, { size: 10, status: 2, cutVersion: 4 })
    await run(server, cutFolder({ "review.json": REVIEW }).port).done

    expect(server.drafts).toEqual([])
    expect(server.reviews).toEqual([{ cutVersion: 4, review: { recordingSeconds: 60 } }])
  })

  it(`logs one line and succeeds when the folder has no review.json`, async () => {
    const server = fakeServer()
    const { done, lines } = run(server)
    await done

    expect(server.reviews).toEqual([])
    expect(lines).toContain(`video: no review.json in /cut; the review material is not sent.`)
  })

  it(`refuses a review.json over 4 MiB by name before reading it, and one that is not JSON`, async () => {
    const big = run(
      fakeServer(),
      cutFolder({ "review.json": `x`.repeat(4 * 1024 * 1024 + 1) }).port,
    )
    await expect(big.done).rejects.toThrow(`/cut/review.json is 4194305 bytes, over the 4194304`)
    const bad = run(fakeServer(), cutFolder({ "review.json": `{` }).port)
    await expect(bad.done).rejects.toThrow(`/cut/review.json is not valid JSON`)
  })

  const SRT = `1\n00:00:01,000 --> 00:00:02,500\nHello\n`

  it(`sends long.srt as WebVTT for the draft long cut it just sent`, async () => {
    const server = fakeServer()
    await run(server, cutFolder({ "long.srt": SRT }).port).done

    expect(server.assets.map((a) => ({ ...a, bytes: new TextDecoder().decode(a.bytes) }))).toEqual([
      {
        path: `cut-captions`,
        cutVersion: 1,
        contentType: `text/vtt`,
        bytes: `WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHello\n`,
      },
    ])
  })

  it(`leaves an approved cut's captions as they are`, async () => {
    const server = fakeServer()
    server.videos.set(1, { size: 10, status: 2, cutVersion: 4 })
    const { done, lines } = run(server, cutFolder({ "long.srt": SRT }).port)
    await done

    expect(server.assets).toEqual([])
    expect(lines).toContain(
      `video: the cut is approved or published; its captions are left as they are.`,
    )
  })

  it(`logs one line and succeeds when the folder has no long.srt`, async () => {
    const { done, lines } = run(fakeServer())
    await done

    expect(lines).toContain(`video: no long.srt in /cut; the captions are not sent.`)
  })

  it(`refuses a long.srt over 1 MiB by name before reading it`, async () => {
    const server = fakeServer()
    const big = run(server, cutFolder({ "long.srt": `x`.repeat(1024 * 1024 + 1) }).port)

    await expect(big.done).rejects.toThrow(`/cut/long.srt is 1048577 bytes, over the 1048576`)
    expect(server.assets).toEqual([])
  })

  const CANDIDATES = [
    `thumb-1`,
    `thumb-2`,
    `thumb-3`,
    `thumb-1-text`,
    `thumb-2-text`,
    `thumb-3-text`,
  ]

  it(`sends the six candidates as image/jpeg for the long cut, in any status`, async () => {
    const files = Object.fromEntries(
      CANDIDATES.map((n, i) => [`${n}.jpg`, new Uint8Array([i + 1])]),
    )
    const draft = fakeServer()
    await run(draft, cutFolder(files).port).done
    const approved = fakeServer()
    approved.videos.set(1, { size: 10, status: 2, cutVersion: 4 })
    await run(approved, cutFolder(files).port).done

    expect(draft.assets.map((a) => [a.path, a.cutVersion, a.contentType, [...a.bytes]])).toEqual(
      CANDIDATES.map((n, i) => [`thumbnail-candidates/${n}`, 1, `image/jpeg`, [i + 1]]),
    )
    expect(approved.assets.map((a) => [a.path, a.cutVersion])).toEqual(
      CANDIDATES.map((n) => [`thumbnail-candidates/${n}`, 4]),
    )
  })

  it(`logs a line for a missing candidate and sends the others`, async () => {
    const server = fakeServer()
    const { done, lines } = run(server, cutFolder({ "thumb-2.jpg": new Uint8Array([1]) }).port)
    await done

    expect(server.assets.map((a) => a.path)).toEqual(
      [`thumb-2`].map((n) => `thumbnail-candidates/${n}`),
    )
    expect(lines).toContain(`video: no thumb-1.jpg in /cut; that candidate is not sent.`)
  })

  it(`refuses a candidate over 2,000,000 bytes by name`, async () => {
    const big = run(fakeServer(), cutFolder({ "thumb-3-text.jpg": new Uint8Array(2_000_001) }).port)

    await expect(big.done).rejects.toThrow(
      `/cut/thumb-3-text.jpg is 2000001 bytes, over the 2000000`,
    )
  })

  it(`stops with a message naming SEED_UPLOAD_TOKEN when the server refuses the token, never showing it`, async () => {
    const server = fakeServer()
    const error = await run(server, undefined, { adminUrl: ADMIN, token: `tpu_revoked-secret` })
      .done.catch((e: Error) => e)

    expect((error as Error).message).toContain(`SEED_UPLOAD_TOKEN was refused`)
    expect((error as Error).message).not.toContain(`tpu_revoked-secret`)
    expect(server.puts).toEqual([])
  })

  it(`names the slug when no post has it`, async () => {
    const error = await run(fakeServer(), undefined, SETTINGS, `no-such-post`).done.catch((e) => e)
    expect((error as Error).message).toBe(
      `No blog post has the slug no-such-post. Create the post first.`,
    )
  })

  it(`stops after three rounds in which the store keeps refusing parts`, async () => {
    const error = await run(fakeServer({ storeRefuses: true })).done.catch((e) => e)
    expect((error as Error).message).toBe(
      `video: 3 part(s) would not store. The file store last refused part 1 with 403. Run the command again to resume.`,
    )
  })

  it(`stops before any request when long.mp4 is missing`, async () => {
    const server = fakeServer()
    const files = cutFolder({ "long.mp4": `not a file` }).port
    await expect(run(server, files).done).rejects.toThrow(`/cut/long.mp4 is missing`)
    expect(server.starts).toEqual([])
  })
})

describe(`video:send settings`, () => {
  const env = (values: Record<string, string>) => (name: string) => values[name]

  it(`names SEED_UPLOAD_TOKEN when the token is missing`, () => {
    expect(() => sendSettings(env({ SEED_ADMIN_URL: ADMIN }))).toThrow(
      `SEED_UPLOAD_TOKEN is not set`,
    )
  })

  it(`names SEED_UPLOAD_TOKEN when the token is not an upload token, never showing it`, () => {
    let message = ``
    try {
      sendSettings(env({ SEED_ADMIN_URL: ADMIN, SEED_UPLOAD_TOKEN: `tpl_personal-secret` }))
    } catch (error) {
      message = (error as Error).message
    }
    expect(message).toContain(`SEED_UPLOAD_TOKEN is not an upload token`)
    expect(message).not.toContain(`personal-secret`)
  })

  // fetch's own refusal of such a header value quotes the token.
  it(`refuses a token that cannot be sent in a header, never showing it`, () => {
    for (const token of [`tpu_first\nsecond`, `tpu_with space`, `tpu_with€sign`]) {
      let message = ``
      try {
        sendSettings(env({ SEED_ADMIN_URL: ADMIN, SEED_UPLOAD_TOKEN: token }))
      } catch (error) {
        message = (error as Error).message
      }
      expect(message).toContain(`SEED_UPLOAD_TOKEN is not an upload token`)
      expect(message).not.toContain(token.slice(4))
    }
  })

  it(`names SEED_ADMIN_URL when the address is missing or not http`, () => {
    expect(() => sendSettings(env({ SEED_UPLOAD_TOKEN: GOOD }))).toThrow(
      `SEED_ADMIN_URL is not set`,
    )
    expect(() => sendSettings(env({ SEED_ADMIN_URL: `ftp://x`, SEED_UPLOAD_TOKEN: GOOD })))
      .toThrow(`SEED_ADMIN_URL is not an http or https address`)
  })

  it(`drops a trailing slash from the address`, () => {
    expect(sendSettings(env({ SEED_ADMIN_URL: `${ADMIN}/`, SEED_UPLOAD_TOKEN: GOOD })))
      .toEqual({ adminUrl: ADMIN, token: GOOD })
  })
})

describe(`video:send drafts`, () => {
  it(`takes the first numbered title, or the first line that is no heading`, () => {
    expect(firstTitle(`# Title options\n\n1. One\n2. Two\n`)).toBe(`One`)
    expect(firstTitle(`# Heading\n\nPlain title\n`)).toBe(`Plain title`)
    expect(firstTitle(``)).toBe(null)
  })

  it(`reads chapters only from timestamp lines`, () => {
    expect(chaptersOf(`Text at 1:00 is not one.\n2:30 Two\n`)).toEqual([{
      start: 150,
      title: `Two`,
    }])
  })
})

describe(`reading the requested edit list`, () => {
  const REQUESTED = { cutVersion: 1, recordingSeconds: 104, editList: { cuts: [] } }
  const read = (fetch: typeof globalThis.fetch, slug = `weekly-1`, settings = SETTINGS) =>
    requestedEditList(slug, settings, fetch)

  it(`finds the post by its slug and answers the list the server holds`, async () => {
    expect(await read(fakeServer({ requested: REQUESTED }).fetch)).toEqual(REQUESTED)
  })

  it(`answers null for a slug no post has, and for a cut with nothing requested`, async () => {
    expect(await read(fakeServer({ requested: REQUESTED }).fetch, `no-such-post`)).toBeNull()
    expect(await read(fakeServer().fetch)).toBeNull()
  })

  it(`names SEED_UPLOAD_TOKEN when the server refuses the token, never showing it`, async () => {
    const token = `tpu_revoked-secret`
    const error = await read(fakeServer().fetch, `weekly-1`, { ...SETTINGS, token }).catch((e) => e)
    expect((error as Error).message).toContain(`SEED_UPLOAD_TOKEN was refused`)
    expect((error as Error).message).not.toContain(token)
  })

  it(`stops on a 404 without a reason, as from a wrong host`, async () => {
    const wrongHost = () => Promise.resolve(new Response(`not here`, { status: 404 }))
    await expect(read(wrongHost as typeof fetch)).rejects.toThrow(`check that SEED_ADMIN_URL`)
  })
})

describe(`video:send captions`, () => {
  const cue = `1\n00:00:01,000 --> 00:00:02,500\nHello\n`
  const vtt = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nHello\n`
  const table: [string, string, string][] = [
    [`LF`, cue, vtt],
    [`CRLF`, cue.replaceAll(`\n`, `\r\n`), vtt],
    [`a byte order mark`, `\uFEFF${cue}`, vtt],
    [
      `a cue of two lines with a comma in its text`,
      `1\n00:00:01,000 --> 00:00:02,500\nOne, two\nthree\n\n2\n00:01:00,001 --> 00:01:01,000\nBye\n`,
      `WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.500\nOne, two\nthree\n\n2\n00:01:00.001 --> 00:01:01.000\nBye\n`,
    ],
    [`an empty file`, ``, `WEBVTT\n\n`],
  ]
  for (const [name, srt, expected] of table) {
    it(`converts SubRip text with ${name}`, () => {
      expect(srtToVtt(srt)).toBe(expected)
    })
  }
})
