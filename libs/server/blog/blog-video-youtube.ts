import {
  refreshYoutubeAccessToken,
  resumeYoutubeUpload,
  setYoutubeThumbnail,
  startYoutubeUpload,
  uploadYoutubeCaptions,
  type YoutubeVideoDetails,
} from "@spy4x/integrations/youtube"
import {
  blogPostPath,
  channelUtmSource,
  POST_VIDEO_ASSETS,
  type PostVideoChapter,
  PostVideoKind,
  withUtmSource,
} from "@domain/blog"
import type { ServerFiles } from "../files/files.ts"
import { autoPostReason } from "./auto-post.ts"
import type { VideoSender } from "./blog-video-send-job.ts"

/**
 * The YouTube {@link VideoSender}: uploads an approved long video or Short with YouTube's
 * resumable upload API (`startYoutubeUpload` / `resumeYoutubeUpload`), storing the session URL
 * before any byte is sent and the video id once complete so a retried run leaves one copy. Then
 * sends captions (`uploadYoutubeCaptions`) and a thumbnail (`setYoutubeThumbnail`), skipping each
 * asset already marked sent.
 *
 * @module
 */

const YOUTUBE_TITLE_MAX = 100
const YOUTUBE_DESCRIPTION_MAX = 5_000
const YOUTUBE_TAGS_MAX = 500
const MAX_TOKEN_REFRESHES = 5
const FILE_GONE = `The video's file is gone from the file store`
const SESSION_EXPIRED =
  `The YouTube upload session expired before finishing. Check the channel before uploading again.`

/** What the YouTube sender needs; credentials are never logged or returned. */
export interface YoutubeVideoSenderDeps {
  clientId: string
  clientSecret: string
  refreshToken: string
  files: Pick<ServerFiles, `readRange`>
  /** The website's origin, such as `https://seedsaas.com`. */
  siteUrl: string
  now?: () => number
  fetch?: typeof globalThis.fetch
  sleep?: (ms: number) => Promise<void>
}

/**
 * Reads `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REFRESH_TOKEN`, returning a
 * resumable YouTube sender when all three are set, or `null` otherwise. Logs only missing
 * variable names when partially configured.
 */
export function readYoutubeVideoSender(
  env: { get(name: string): string | undefined },
  deps: Pick<YoutubeVideoSenderDeps, `files` | `siteUrl` | `now` | `fetch` | `sleep`> & {
    log?: (line: string) => void
  },
): VideoSender | null {
  const clientId = env.get(`YOUTUBE_CLIENT_ID`)?.trim() ?? ``
  const clientSecret = env.get(`YOUTUBE_CLIENT_SECRET`)?.trim() ?? ``
  const refreshToken = env.get(`YOUTUBE_REFRESH_TOKEN`)?.trim() ?? ``
  const missing = [
    clientId === `` && `YOUTUBE_CLIENT_ID`,
    clientSecret === `` && `YOUTUBE_CLIENT_SECRET`,
    refreshToken === `` && `YOUTUBE_REFRESH_TOKEN`,
  ].filter((name): name is string => name !== false)
  if (missing.length === 3) return null
  if (missing.length > 0) {
    deps.log?.(`YouTube video upload is off: missing ${missing.join(`, `)}`)
    return null
  }
  return youtubeVideoSender({
    clientId,
    clientSecret,
    refreshToken,
    files: deps.files,
    siteUrl: deps.siteUrl,
    now: deps.now,
    fetch: deps.fetch,
    sleep: deps.sleep,
  })
}

/**
 * Cleans tags for YouTube and keeps only those fitting YouTube's 500-character total budget.
 * Tags containing spaces count as quoted (+2) and commas between tags add +1 each.
 */
export function fitYoutubeTags(tags: readonly string[]): string[] {
  const kept: string[] = []
  const seen = new Set<string>()
  let used = 0
  for (const raw of tags) {
    const clean = raw.replace(/[<>]/g, ``).replace(/,/g, ` `).replace(/\s+/g, ` `).trim()
    if (clean === ``) continue
    const key = clean.toLowerCase()
    if (seen.has(key)) continue
    const cost = codePointLength(clean) + (clean.includes(` `) ? 2 : 0)
    const sep = kept.length > 0 ? 1 : 0
    if (used + sep + cost > YOUTUBE_TAGS_MAX) continue
    seen.add(key)
    kept.push(clean)
    used += sep + cost
  }
  return kept
}

function codePointLength(text: string): number {
  return Array.from(text).length
}

function sliceCodePoints(text: string, max: number): string {
  return Array.from(text).slice(0, max).join(``)
}

function stripAngles(text: string): string {
  return text.replace(/[<>]/g, ``)
}

function formatTimestamp(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, `0`)}:${String(secs).padStart(2, `0`)}`
  }
  return `${minutes}:${String(secs).padStart(2, `0`)}`
}

function formatTitle(raw: string): string {
  const clean = stripAngles(raw).replace(/\s+/g, ` `).trim()
  const capped = sliceCodePoints(clean, YOUTUBE_TITLE_MAX).trim()
  return capped === `` ? `Untitled` : capped
}

function formatChapters(chapters: readonly PostVideoChapter[]): string[] {
  return [...chapters]
    .sort((a, b) => a.start - b.start)
    .flatMap((chapter) => {
      const title = stripAngles(chapter.title).replace(/\s+/g, ` `).trim()
      return title === `` ? [] : [`${formatTimestamp(chapter.start)} ${title}`]
    })
}

function formatDescription(
  rawBody: string,
  chapterLines: readonly string[],
  link: string,
  longVideoUrl?: string | null,
): string {
  const body = stripAngles(rawBody).trim()
  const safeLink = stripAngles(link).trim()
  const safeLong = longVideoUrl ? stripAngles(longVideoUrl).trim() : ``
  const linksBlock = safeLong === `` ? safeLink : `${safeLong}\n${safeLink}`
  const chaptersBlock = chapterLines.join(`\n`)
  const full = [body, chaptersBlock, linksBlock].filter(Boolean).join(`\n\n`)
  if (codePointLength(full) <= YOUTUBE_DESCRIPTION_MAX) return full

  // Trim description body first so chapters and links stay intact.
  const tail = [chaptersBlock, linksBlock].filter(Boolean).join(`\n\n`)
  const tailLen = codePointLength(tail)
  if (body !== `` && tailLen + 2 < YOUTUBE_DESCRIPTION_MAX) {
    const room = YOUTUBE_DESCRIPTION_MAX - tailLen - 2
    const trimmed = room >= 2
      ? `${sliceCodePoints(body, room - 1).trimEnd()}…`
      : sliceCodePoints(body, room).trimEnd()
    return trimmed === `` ? tail : `${trimmed}\n\n${tail}`
  }

  // Drop trailing chapters next while preserving the links.
  if (codePointLength(linksBlock) >= YOUTUBE_DESCRIPTION_MAX) {
    return sliceCodePoints(linksBlock, YOUTUBE_DESCRIPTION_MAX)
  }
  const kept = [...chapterLines]
  while (kept.length > 0) {
    const candidate = `${kept.join(`\n`)}\n\n${linksBlock}`
    if (codePointLength(candidate) <= YOUTUBE_DESCRIPTION_MAX) return candidate
    kept.pop()
  }
  return linksBlock
}

function secretValues(
  clientSecret: string,
  refreshToken: string,
  accessToken: string | null,
  uploadUrl: string | null,
): string[] {
  const secrets = [clientSecret, refreshToken]
  if (accessToken) secrets.push(accessToken)
  if (uploadUrl) {
    secrets.push(uploadUrl)
    for (const match of uploadUrl.matchAll(/[?&]upload_id=([^&#]+)/g)) secrets.push(match[1])
    try {
      for (const value of new URL(uploadUrl).searchParams.getAll(`upload_id`)) {
        secrets.push(value)
      }
    } catch {
      // Full URL is already included above.
    }
  }
  return secrets
}

function isPermanentYoutubeError(error: string): boolean {
  const statusMatch = /^youtube answered HTTP (4\d\d)\b/.exec(error)
  if (statusMatch) return statusMatch[1] !== `408` && statusMatch[1] !== `429`
  return /^youtube answered with a redirect\b/.test(error) ||
    /^youtube answered with a malformed Range\b/.test(error) ||
    /^youtube answered without a usable upload address\b/.test(error) ||
    /^youtube (?:caption|thumbnail) answer is malformed$/.test(error) ||
    /^invalid (?:options|video):/.test(error)
}

function thumbnailMimeType(
  bytes: Uint8Array,
  key: string,
): `image/jpeg` | `image/png` | `application/octet-stream` {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return `image/png`
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return `image/jpeg`
  }
  const lower = key.toLowerCase()
  if (lower.endsWith(`.png`)) return `image/png`
  if (lower.endsWith(`.jpg`) || lower.endsWith(`.jpeg`)) return `image/jpeg`
  return `application/octet-stream`
}

/** The resumable sender of approved long videos and Shorts to YouTube. */
export function youtubeVideoSender({
  clientId,
  clientSecret,
  refreshToken,
  files,
  siteUrl,
  now = Date.now,
  fetch,
  sleep,
}: YoutubeVideoSenderDeps): VideoSender {
  const send: VideoSender = async ({ channel, post, video, longVideoUrl }, session) => {
    const needsCaptions = () => video.captionsKey !== null && !session.captionsSent
    const needsThumbnail = () => video.thumbnailKey !== null && !session.thumbnailSent
    if (session.externalVideoId !== null && !needsCaptions() && !needsThumbnail()) {
      return {
        url: `https://www.youtube.com/watch?v=${session.externalVideoId}`,
        externalVideoId: session.externalVideoId,
      }
    }

    let accessToken: string | null = null
    let uploadUrl = session.uploadUrl
    const scrub = (text: string) =>
      autoPostReason(text, secretValues(clientSecret, refreshToken, accessToken, uploadUrl))
    const classify = (error: string) => {
      const reason = scrub(error)
      return isPermanentYoutubeError(error) ? { problem: reason } : { retry: reason }
    }

    const refresh = async (): Promise<
      { token: string } | { stop: { problem: string } | { retry: string } }
    > => {
      const fresh = await refreshYoutubeAccessToken({
        clientId,
        clientSecret,
        refreshToken,
        fetch,
        sleep,
      })
      if (fresh.success) return { token: fresh.output.accessToken }
      const reason = scrub(fresh.error)
      return { stop: fresh.code === `invalid_grant` ? { problem: reason } : { retry: reason } }
    }

    const firstToken = await refresh()
    if (`stop` in firstToken) return firstToken.stop
    accessToken = firstToken.token

    let refreshes = 0
    const nextToken = async (): Promise<{ problem: string } | { retry: string } | null> => {
      if (refreshes >= MAX_TOKEN_REFRESHES) {
        return { retry: scrub(`YouTube rejected the refreshed access token ${refreshes} times`) }
      }
      refreshes++
      const next = await refresh()
      if (`stop` in next) return next.stop
      accessToken = next.token
      return null
    }

    let videoId = session.externalVideoId

    if (videoId === null) {
      if (uploadUrl === null) {
        const info = await files.readRange(video.fileKey, () => null)
        if (info === null) return { problem: FILE_GONE }
        if (info.size !== video.size) {
          return {
            problem:
              `The video's file size changed in the file store (expected ${video.size} bytes, found ${info.size})`,
          }
        }
        const canonical = `${siteUrl}${blogPostPath(post)}`
        const link = withUtmSource(canonical, channelUtmSource(channel))
        const tags = fitYoutubeTags(post.topic ? [post.topic] : [])
        const scheduled = video.publishAt !== null && video.publishAt.getTime() > now()
        const details: YoutubeVideoDetails = {
          title: formatTitle(video.title ?? post.title),
          description: formatDescription(
            video.description ?? post.description,
            formatChapters(video.chapters),
            link,
            video.kind === PostVideoKind.SHORT ? longVideoUrl : null,
          ),
          ...(tags.length > 0 ? { tags } : {}),
          ...(scheduled
            ? { privacyStatus: `private` as const, publishAt: video.publishAt!.toISOString() }
            : { privacyStatus: `public` as const }),
          selfDeclaredMadeForKids: false,
          containsSyntheticMedia: false,
        }
        const started = await startYoutubeUpload({
          accessToken,
          video: details,
          size: video.size,
          mimeType: video.contentType,
          fetch,
          sleep,
        })
        if (!started.success) return classify(started.error)
        uploadUrl = started.output.uploadUrl
        // Persist the session URL before any byte is sent so a crash resumes this session.
        await session.saveUploadUrl(uploadUrl)
      }

      let readProblem: string | null = null
      const stopRead = new Error(`video file unavailable`)
      const read = async (start: number, end: number): Promise<Uint8Array> => {
        const slice = await files.readRange(video.fileKey, () => ({ start, end }))
        if (slice === null) {
          readProblem = FILE_GONE
          throw stopRead
        }
        if (slice.size !== video.size) {
          readProblem =
            `The video's file size changed in the file store (expected ${video.size} bytes, found ${slice.size})`
          throw stopRead
        }
        return slice.bytes
      }

      while (true) {
        const uploaded = await resumeYoutubeUpload({
          accessToken,
          uploadUrl,
          size: video.size,
          read,
          fetch,
          sleep,
        })
        if (readProblem !== null) return { problem: readProblem }
        if (uploaded.success) {
          videoId = uploaded.output.id
          await session.saveExternalVideoId(videoId)
          break
        }
        if (uploaded.code === `expired`) return { problem: SESSION_EXPIRED }
        if (uploaded.code === `unauthorized`) {
          const stopped = await nextToken()
          if (stopped !== null) return stopped
          continue
        }
        return classify(uploaded.error)
      }
    }

    if (needsCaptions()) {
      const maxBytes = POST_VIDEO_ASSETS.captions.maxBytes
      const slice = await files.readRange(
        video.captionsKey!,
        (size) => (size >= 1 && size <= maxBytes ? { start: 0, end: size - 1 } : null),
      )
      if (slice === null) {
        return { problem: `The video's captions file is gone from the file store` }
      }
      if (slice.size < 1) return { problem: `The video's captions file is empty` }
      if (slice.size > maxBytes) return { problem: `The video's captions file is too large` }
      while (true) {
        const uploaded = await uploadYoutubeCaptions({
          accessToken,
          videoId,
          language: post.language,
          name: ``,
          body: slice.bytes,
          mimeType: `text/vtt`,
          fetch,
          sleep,
        })
        if (uploaded.success) {
          await session.markCaptionsSent()
          break
        }
        if (uploaded.code === `unauthorized`) {
          const stopped = await nextToken()
          if (stopped !== null) return stopped
          continue
        }
        if (/^youtube answered HTTP 429\b/.test(uploaded.error)) {
          return { retry: scrub(uploaded.error) }
        }
        const reason = scrub(uploaded.error)
        return {
          problem: isPermanentYoutubeError(uploaded.error)
            ? reason
            : `${reason}. Check YouTube's captions before uploading again.`,
        }
      }
    }

    if (needsThumbnail()) {
      const maxBytes = POST_VIDEO_ASSETS.thumbnail.maxBytes
      const key = video.thumbnailKey!
      const slice = await files.readRange(
        key,
        (size) => (size >= 4 && size <= maxBytes ? { start: 0, end: size - 1 } : null),
      )
      if (slice === null) {
        return { problem: `The video's thumbnail file is gone from the file store` }
      }
      if (slice.size < 4) return { problem: `The video's thumbnail file is too small` }
      if (slice.size > maxBytes) return { problem: `The video's thumbnail file is too large` }
      const mimeType = thumbnailMimeType(slice.bytes, key)
      while (true) {
        const uploaded = await setYoutubeThumbnail({
          accessToken,
          videoId,
          body: slice.bytes,
          mimeType,
          fetch,
          sleep,
        })
        if (uploaded.success) {
          await session.markThumbnailSent()
          break
        }
        if (uploaded.code === `unauthorized`) {
          const stopped = await nextToken()
          if (stopped !== null) return stopped
          continue
        }
        return classify(uploaded.error)
      }
    }

    return { url: `https://www.youtube.com/watch?v=${videoId}`, externalVideoId: videoId }
  }
  send.resumable = true
  return send
}
