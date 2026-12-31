/// <reference lib="deno.ns" />
/**
 * `deno task video:send <slug> [folder]`: sends the cut `deno task video:cut` wrote to the blog post
 * at `<slug>` as a draft (docs/video.md, "Sending the cut"). The long video and the Short go up in
 * parts through the upload routes (`apps/api/routes/admin/blog-videos.ts`), straight to the file
 * store; then the long video's title, description and chapters, its `review.json`, its `long.srt`
 * as WebVTT captions (a draft only) and its six thumbnail candidates `thumb-<n>[-text].jpg`, which
 * any status takes. A missing one of these is logged and skipped. It never approves or publishes.
 *
 * A rerun resumes: it asks the server for the upload this token left open and sends only the
 * missing parts, and skips a file the server already holds as the current cut (same size and
 * type). `video:cut` reads the change requested in the admin panel through
 * {@link requestedEditList} here. The network and the files run through injected ports, so
 * `video-send.test.ts` drives the whole command against a fake server; `Deno` is touched only at
 * the bottom.
 */
import { join, resolve } from "@std/path"
import type { PostVideoRequestedEditList } from "@domain/blog"

/** The variable holding the admin host's address, such as `https://admin.example.com`. */
export const ADMIN_URL_VARIABLE = `SEED_ADMIN_URL`
/** The variable holding the upload token (`tpu_…`). */
export const TOKEN_VARIABLE = `SEED_UPLOAD_TOKEN`

const TOKEN_PREFIX = `tpu_`
const MP4 = `video/mp4`
/** This many rounds in a row with no part stored stop the command; a rerun resumes. */
const MAX_STALLS = 3
/** Seconds kept back from a signed URL's lifetime, so no part starts on a URL about to expire. */
const URL_MARGIN_SECONDS = 30

/** What `video:cut` knows about the cut, sent after the video and its text. */
const REVIEW_FILE = `review.json`
/** The server's cap on a review's body (`BLOG_VIDEO_REVIEW_BODY_MAX_BYTES`): 4 MiB. */
const REVIEW_MAX_BYTES = 4 * 1024 * 1024

/** The long cut's captions as `video:cut` writes them, and the server's cap on the WebVTT (1 MiB). */
const CAPTIONS_FILE = `long.srt`
const CAPTIONS_MAX_BYTES = 1024 * 1024
/** The candidates `video:cut` writes as `<name>.jpg` (`POST_VIDEO_THUMBNAIL_CANDIDATES`), and the cap. */
const THUMBNAIL_CANDIDATES = [
  `thumb-1`,
  `thumb-2`,
  `thumb-3`,
  `thumb-1-text`,
  `thumb-2-text`,
  `thumb-3-text`,
] as const
const THUMBNAIL_MAX_BYTES = 2_000_000

/**
 * SubRip text as WebVTT: the `WEBVTT` header and a blank line first, a comma before the
 * milliseconds of each timing line made a point, line ends made `\n` and a leading byte order mark
 * dropped. Cue numbers stay: WebVTT takes them as cue identifiers.
 */
export function srtToVtt(text: string): string {
  const body = text.replace(/^\uFEFF/, ``).replace(/\r\n?/g, `\n`).trim().split(`\n`)
    .map((line) => line.includes(` --> `) ? line.replace(/(\d),(\d{3})/g, `$1.$2`) : line)
    .join(`\n`).trim()
  return body ? `WEBVTT\n\n${body}\n` : `WEBVTT\n\n`
}

/** The two files of a cut and the kind each is sent as. */
const FILES = [
  { kind: `video`, number: 1, file: `long.mp4` },
  { kind: `short`, number: 2, file: `short.mp4` },
] as const

/** Where to send, read from the environment. */
export interface SendSettings {
  adminUrl: string
  token: string
}

/** What the command touches outside itself. */
export interface SendPorts {
  fetch: typeof fetch
  files: {
    /** The file's size in bytes, or `null` when it does not exist. */
    size(path: string): Promise<number | null>
    /** `length` bytes of the file from `offset`: one part, never the whole file. */
    read(path: string, offset: number, length: number): Promise<Uint8Array<ArrayBuffer>>
    /** The file's text, or `null` when it does not exist. */
    readText(path: string): Promise<string | null>
  }
  log(line: string): void
  /** Milliseconds, as `Date.now`. */
  now(): number
}

/** One chapter of the long video: `start` seconds into the cut. */
export interface Chapter {
  start: number
  title: string
}

interface Video {
  kind: number
  size: number
  contentType: string
  status: number
  cutVersion: number
}

interface SendState {
  postId: string
  videos: Video[]
  uploads: { kind: number; uploadId: string; contentType: string; size: number }[]
}

interface Parts {
  partSize: number
  partCount: number
  missing: { partNumber: number; url: string }[]
  expiresIn: number
}

/** A refusal of the API, with its `reason` code. */
export class SendError extends Error {
  constructor(message: string, public readonly reason?: string) {
    super(message)
    this.name = `SendError`
  }
}

/**
 * The settings from `env`, or throws a message naming the variable that is missing or not what it
 * must be. The token itself is never in a message.
 */
export function sendSettings(env: (name: string) => string | undefined): SendSettings {
  const adminUrl = env(ADMIN_URL_VARIABLE)?.trim() ?? ``
  if (!adminUrl) {
    throw new SendError(
      `${ADMIN_URL_VARIABLE} is not set: export it as the admin host's address, such as https://admin.example.com.`,
    )
  }
  if (!URL.canParse(adminUrl) || !/^https?:$/.test(new URL(adminUrl).protocol)) {
    throw new SendError(`${ADMIN_URL_VARIABLE} is not an http or https address.`)
  }
  const token = env(TOKEN_VARIABLE)?.trim() ?? ``
  if (!token) {
    throw new SendError(
      `${TOKEN_VARIABLE} is not set: export an upload token (tpu_…) made in the admin panel (docs/blog.md, "The upload token").`,
    )
  }
  // Anything else would make fetch refuse the header, in a message that quotes the token.
  if (!token.startsWith(TOKEN_PREFIX) || !/^[\x21-\x7e]+$/.test(token)) {
    throw new SendError(
      `${TOKEN_VARIABLE} is not an upload token: it must be one word starting with ${TOKEN_PREFIX}. A personal API token does not work here.`,
    )
  }
  return { adminUrl: adminUrl.replace(/\/+$/, ``), token }
}

/** The first option of `titles.md` (`1. …`), or its first line that is no heading. */
export function firstTitle(text: string): string | null {
  const numbered = text.match(/^\s*1\.\s+(.+?)\s*$/m)
  if (numbered) return numbered[1]
  const line = text.split(`\n`).map((l) => l.trim()).find((l) => l && !l.startsWith(`#`))
  return line ?? null
}

/** The chapters at the end of `description.md`: one `m:ss Title` or `h:mm:ss Title` per line. */
export function chaptersOf(description: string): Chapter[] {
  const chapters: Chapter[] = []
  for (const line of description.split(`\n`)) {
    const match = line.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{2})\s+(.+)$/)
    if (!match) continue
    const [, h, m, s, title] = match
    chapters.push({
      start: Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s),
      title: title.trim(),
    })
  }
  return chapters
}

/**
 * Sends the cut in `folder` to the post at `slug` and answers the admin link to the post. Throws a
 * {@link SendError} on a refusal, or the network's error; either way a rerun resumes.
 */
export async function videoSend(
  { slug, folder, settings }: { slug: string; folder: string; settings: SendSettings },
  ports: SendPorts,
): Promise<string> {
  const api = apiOf(settings, ports)
  const sizes = new Map<string, number>()
  for (const { file } of FILES) {
    const size = await ports.files.size(join(folder, file))
    if (size === null) {
      throw new SendError(`${join(folder, file)} is missing: run deno task video:cut first.`)
    }
    sizes.set(file, size)
  }
  const state = await api<SendState>(`GET`, `/posts/by-slug/${encodeURIComponent(slug)}/videos`)
    .catch((error) => {
      if (error instanceof SendError && error.reason === `POST_NOT_FOUND`) {
        throw new SendError(`No blog post has the slug ${slug}. Create the post first.`)
      }
      throw error
    })
  const videos = `/posts/${state.postId}/videos`

  let longIsDraft = false
  let longCutVersion = 0
  for (const { kind, number, file } of FILES) {
    const path = join(folder, file)
    const size = sizes.get(file)!
    const current = state.videos.find((v) => v.kind === number)
    if (current && current.size === size && current.contentType === MP4) {
      ports.log(`${kind}: the server already has ${file} as cut ${current.cutVersion}; skipped.`)
      if (number === 1) {
        longIsDraft = current.status === 1
        longCutVersion = current.cutVersion
      }
      continue
    }
    const open = state.uploads.find((u) =>
      u.kind === number && u.size === size && u.contentType === MP4
    )
    const video = await sendFile(
      { api, ports, path, kind, size, base: `${videos}/${kind}/uploads`, resume: open?.uploadId },
    )
    ports.log(`${kind}: sent ${file} as draft cut ${video.cutVersion}.`)
    if (number === 1) {
      longIsDraft = true
      longCutVersion = video.cutVersion
    }
  }

  const title = firstTitle((await ports.files.readText(join(folder, `titles.md`))) ?? ``)
  const description = (await ports.files.readText(join(folder, `description.md`)))?.trim()
  if (!longIsDraft) {
    ports.log(`video: the cut is approved or published; its text is left as it is.`)
  } else if (title && description !== undefined) {
    await api(`PUT`, `${videos}/video/draft`, {
      title,
      description,
      chapters: chaptersOf(description),
    })
    ports.log(`video: wrote the title, description and chapters.`)
  } else {
    ports.log(`video: no titles.md or description.md in ${folder}; the text is left as it is.`)
  }

  // What the review screen shows. Any status takes it, and a rerun writes it again.
  const reviewPath = join(folder, REVIEW_FILE)
  const reviewSize = await ports.files.size(reviewPath)
  if (reviewSize === null) {
    ports.log(`video: no ${REVIEW_FILE} in ${folder}; the review material is not sent.`)
  } else {
    if (reviewSize > REVIEW_MAX_BYTES) {
      throw new SendError(
        `${reviewPath} is ${reviewSize} bytes, over the ${REVIEW_MAX_BYTES} the server takes: run deno task video:cut again.`,
      )
    }
    let review: unknown
    try {
      review = JSON.parse((await ports.files.readText(reviewPath)) ?? ``)
    } catch {
      throw new SendError(`${reviewPath} is not valid JSON: run deno task video:cut again.`)
    }
    await api(`PUT`, `${videos}/video/review`, { cutVersion: longCutVersion, review })
    ports.log(`video: wrote the review of cut ${longCutVersion}.`)
  }

  // The captions change what goes out, so only a draft takes them.
  const cut = `?cutVersion=${longCutVersion}`
  const captionsPath = join(folder, CAPTIONS_FILE)
  if (!longIsDraft) {
    ports.log(`video: the cut is approved or published; its captions are left as they are.`)
  } else {
    const captionsSize = await ports.files.size(captionsPath)
    if (captionsSize === null) {
      ports.log(`video: no ${CAPTIONS_FILE} in ${folder}; the captions are not sent.`)
    } else {
      if (captionsSize > CAPTIONS_MAX_BYTES) {
        throw new SendError(
          `${captionsPath} is ${captionsSize} bytes, over the ${CAPTIONS_MAX_BYTES} the server takes: run deno task video:cut again.`,
        )
      }
      const vtt = srtToVtt((await ports.files.readText(captionsPath)) ?? ``)
      await api(
        `PUT`,
        `${videos}/video/cut-captions${cut}`,
        new RawBody(new TextEncoder().encode(vtt), `text/vtt`),
      )
      ports.log(`video: wrote the captions of cut ${longCutVersion}.`)
    }
  }

  // Candidates describe the cut and change nothing that goes out: any status takes them.
  for (const name of THUMBNAIL_CANDIDATES) {
    const path = join(folder, `${name}.jpg`)
    const size = await ports.files.size(path)
    if (size === null) {
      ports.log(`video: no ${name}.jpg in ${folder}; that candidate is not sent.`)
      continue
    }
    if (size > THUMBNAIL_MAX_BYTES) {
      throw new SendError(
        `${path} is ${size} bytes, over the ${THUMBNAIL_MAX_BYTES} the server takes: run deno task video:cut again.`,
      )
    }
    await api(
      `PUT`,
      `${videos}/video/thumbnail-candidates/${name}${cut}`,
      new RawBody(await ports.files.read(path, 0, size), `image/jpeg`),
    )
    ports.log(`video: wrote the thumbnail candidate ${name}.`)
  }
  return `${settings.adminUrl}/blog/${state.postId}`
}

/**
 * Uploads one file in parts and completes it. `resume` is the id of an upload this token left
 * open for a file of the same size; without it, or when the server dropped it, a new one starts.
 */
async function sendFile(
  { api, ports, path, kind, size, base, resume }: {
    api: Api
    ports: SendPorts
    path: string
    kind: string
    size: number
    base: string
    resume?: string
  },
): Promise<Video> {
  const start = async () =>
    (await api<{ uploadId: string }>(`POST`, base, { contentType: MP4, size })).uploadId
  let uploadId = resume ?? await start()
  let parts: Parts
  try {
    parts = await api<Parts>(`GET`, `${base}/${encodeURIComponent(uploadId)}/parts`)
  } catch (error) {
    if (!(resume && error instanceof SendError && error.reason === `UPLOAD_NOT_FOUND`)) throw error
    uploadId = await start()
    parts = await api<Parts>(`GET`, `${base}/${encodeURIComponent(uploadId)}/parts`)
  }
  if (resume) {
    ports.log(`${kind}: resuming, ${parts.partCount - parts.missing.length} part(s) already sent.`)
  }
  // A round that leaves as many parts missing as before is a stall; a few in a row stop the run.
  let stalls = 0
  let refused = ``
  while (parts.missing.length > 0) {
    // Signed URLs expire: past the deadline, ask again for fresh ones.
    const deadline = ports.now() + (parts.expiresIn - URL_MARGIN_SECONDS) * 1000
    for (const { partNumber, url } of parts.missing) {
      if (ports.now() > deadline) break
      const offset = (partNumber - 1) * parts.partSize
      const bytes = await ports.files.read(path, offset, Math.min(parts.partSize, size - offset))
      const response = await ports.fetch(url, { method: `PUT`, body: bytes })
      await response.body?.cancel()
      if (!response.ok) {
        refused = ` The file store last refused part ${partNumber} with ${response.status}.`
        break
      }
      ports.log(`${kind}: part ${partNumber} of ${parts.partCount} sent.`)
    }
    const before = parts.missing.length
    parts = await api<Parts>(`GET`, `${base}/${encodeURIComponent(uploadId)}/parts`)
    stalls = parts.missing.length < before ? 0 : stalls + 1
    if (stalls >= MAX_STALLS) {
      throw new SendError(
        `${kind}: ${parts.missing.length} part(s) would not store.${refused} Run the command again to resume.`,
      )
    }
  }
  return (await api<{ video: Video }>(`POST`, `${base}/${encodeURIComponent(uploadId)}/complete`))
    .video
}

/**
 * The change the admin panel asks for to the long video of the post at `slug`, for `video:cut`, or
 * `null` when there is no such post or nothing is requested. Throws a {@link SendError} on any
 * other refusal, or the network's error.
 */
export async function requestedEditList(
  slug: string,
  settings: SendSettings,
  fetch: typeof globalThis.fetch,
): Promise<PostVideoRequestedEditList | null> {
  const api = apiOf(settings, { fetch })
  try {
    const { postId } = await api<SendState>(
      `GET`,
      `/posts/by-slug/${encodeURIComponent(slug)}/videos`,
    )
    return await api<PostVideoRequestedEditList>(`GET`, `/posts/${postId}/videos/video/edit-list`)
  } catch (error) {
    const reason = error instanceof SendError ? error.reason : undefined
    if (reason === `POST_NOT_FOUND` || reason === `VIDEO_NOT_FOUND`) return null
    throw error
  }
}

/** A file sent as the raw body of a call, with its type. */
class RawBody {
  constructor(readonly bytes: Uint8Array<ArrayBuffer>, readonly contentType: string) {}
}

type Api = <T>(method: string, path: string, body?: unknown) => Promise<T>

/**
 * A call to the upload routes with the token, its body JSON or a {@link RawBody}; a refusal throws
 * a {@link SendError}.
 */
function apiOf({ adminUrl, token }: SendSettings, ports: Pick<SendPorts, `fetch`>): Api {
  return async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const raw = body instanceof RawBody
    const response = await ports.fetch(`${adminUrl}/api/admin/blog${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body === undefined
          ? {}
          : { "content-type": raw ? body.contentType : `application/json` }),
      },
      body: raw ? body.bytes : body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    if (response.ok) return (text ? JSON.parse(text) : null) as T
    let error: { message?: string; reason?: string } = {}
    try {
      error = JSON.parse(text).error ?? {}
    } catch (_notJson) {
      // A proxy's page: the status says enough.
    }
    if (response.status === 401) {
      throw new SendError(
        `${TOKEN_VARIABLE} was refused: the upload token is unknown, revoked or expired. Make a new one in the admin panel.`,
        error.reason,
      )
    }
    if (response.status === 404 && !error.reason) {
      throw new SendError(
        `${adminUrl} answered 404: check that ${ADMIN_URL_VARIABLE} is the admin host's address.`,
      )
    }
    throw new SendError(
      `${method} ${path} answered ${response.status}: ${
        error.message ?? (text.slice(0, 200) || response.statusText)
      }`,
      error.reason,
    )
  }
}

/** The files port over Deno's file system: each part read with its own handle at its offset. */
const denoFiles: SendPorts[`files`] = {
  async size(path) {
    try {
      return (await Deno.stat(path)).size
    } catch (error) {
      if (error instanceof Deno.errors.NotFound) return null
      throw error
    }
  },
  async read(path, offset, length) {
    using file = await Deno.open(path)
    await file.seek(offset, Deno.SeekMode.Start)
    const bytes = new Uint8Array(length)
    let filled = 0
    while (filled < length) {
      const read = await file.read(bytes.subarray(filled))
      if (read === null) throw new Error(`${path} ended before byte ${offset + length}`)
      filled += read
    }
    return bytes
  },
  async readText(path) {
    try {
      return await Deno.readTextFile(path)
    } catch (error) {
      if (error instanceof Deno.errors.NotFound) return null
      throw error
    }
  },
}

if (import.meta.main) {
  const [slug, folder = `.`] = Deno.args
  if (!slug || Deno.args.length > 2) {
    console.error(`Usage: deno task video:send <slug> [folder written by video:cut]`)
    Deno.exit(2)
  }
  try {
    const link = await videoSend(
      { slug, folder: resolve(folder), settings: sendSettings((name) => Deno.env.get(name)) },
      { fetch, files: denoFiles, log: (line) => console.log(line), now: Date.now },
    )
    console.log(`\nDraft ready for review: ${link}\nNothing was approved or published.`)
  } catch (error) {
    console.error(`\n  ✗ ${(error as Error).message}\n`)
    Deno.exit(1)
  }
}
