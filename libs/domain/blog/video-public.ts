/**
 * Pure types and helpers for a published blog post video shown on the public website.
 *
 * @module
 */

/** A YouTube video id: exactly 11 URL-safe base64 characters. */
export const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

/** Maximum transcript length returned in HTML and JSON-LD, so huge caption files cannot bloat pages. */
const MAX_TRANSCRIPT_CHARS = 100_000

/** A published long video attached to a public blog post. */
export interface PublicBlogPostVideo {
  youtubeId: string
  title: string
  description: string
  /** ISO 8601 timestamp for `VideoObject.uploadDate`. */
  uploadDate: string
  /** Positive integer seconds, or `null` when unknown. */
  durationSeconds: number | null
  hasThumbnail: boolean
  /** Plain-text paragraphs separated by `\n\n`, or `null` when no captions exist. */
  transcript: string | null
}

/** A WebVTT cue timestamp: `HH:MM:SS.mmm` or `MM:SS.mmm` (comma or dot before ms). */
const VTT_TIME_PATTERN = /^(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})$/

function parseVttTime(token: string): number | null {
  const match = token.match(VTT_TIME_PATTERN)
  if (!match) return null
  const hours = match[1] ? Number(match[1]) : 0
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const millis = Number(match[4].padEnd(3, `0`))
  if (minutes >= 60 || seconds >= 60) return null
  const total = hours * 3600 + minutes * 60 + seconds + millis / 1000
  return Number.isFinite(total) ? total : null
}

function decodeHtmlEntities(text: string): string {
  return text
    .replaceAll(`&nbsp;`, ` `)
    .replaceAll(`&lt;`, `<`)
    .replaceAll(`&gt;`, `>`)
    .replaceAll(`&quot;`, `"`)
    .replaceAll(`&#39;`, `'`)
    .replaceAll(`&amp;`, `&`)
}

/**
 * Extracts plain-text transcript paragraphs and the max cue end time from a WebVTT file.
 * Skips the `WEBVTT` header, `NOTE`, `STYLE`, and `REGION` blocks, strips inline tags, decodes
 * basic HTML entities, collapses consecutive duplicate lines, and caps output at 100,000 chars.
 */
export function parseWebVttTranscript(
  vtt: string,
): { transcript: string | null; durationSeconds: number | null } {
  const text = vtt.startsWith(`\uFEFF`) ? vtt.slice(1) : vtt
  const blocks = text.split(/\r?\n(?:\r?\n)+/)
  const linesOut: string[] = []
  let maxEnd = 0
  let lastLine = ``

  for (const block of blocks) {
    const rawLines = block.split(/\r?\n/)
    const firstTrimmed = rawLines[0]?.trim() ?? ``
    if (firstTrimmed === ``) continue
    if (
      firstTrimmed === `WEBVTT` || firstTrimmed.startsWith(`WEBVTT `) ||
      firstTrimmed.startsWith(`WEBVTT\t`) ||
      firstTrimmed === `NOTE` || firstTrimmed.startsWith(`NOTE `) ||
      firstTrimmed.startsWith(`NOTE\t`) ||
      firstTrimmed === `STYLE` || firstTrimmed === `REGION`
    ) {
      continue
    }

    const timingIndex = rawLines.findIndex((line) => line.includes(`-->`))
    if (timingIndex === -1) continue

    const timingLine = rawLines[timingIndex]
    const [, afterArrow = ``] = timingLine.split(`-->`)
    const endToken = afterArrow.trim().split(/\s+/)[0] ?? ``
    const endSeconds = parseVttTime(endToken)
    if (endSeconds !== null && endSeconds > maxEnd) {
      maxEnd = endSeconds
    }

    for (let i = timingIndex + 1; i < rawLines.length; i++) {
      const cleaned = decodeHtmlEntities(rawLines[i].replace(/<[^<>]+>/g, ``))
        .replace(/\s+/g, ` `)
        .trim()
      if (cleaned === `` || cleaned === lastLine) continue
      lastLine = cleaned
      linesOut.push(cleaned)
    }
  }

  let transcript: string | null = null
  if (linesOut.length > 0) {
    const paragraphs: string[] = []
    let current: string[] = []
    let sentenceCount = 0

    for (const line of linesOut) {
      current.push(line)
      const endings = line.match(/[.!?]+(?:\s|$)/g)
      if (endings) sentenceCount += endings.length
      if (sentenceCount >= 4 && /[.!?]$/.test(line)) {
        paragraphs.push(current.join(` `))
        current = []
        sentenceCount = 0
      }
    }
    if (current.length > 0) paragraphs.push(current.join(` `))

    const joined = paragraphs.join(`\n\n`)
    transcript = joined.length > MAX_TRANSCRIPT_CHARS
      ? joined.slice(0, MAX_TRANSCRIPT_CHARS)
      : joined
  }

  return {
    transcript,
    durationSeconds: maxEnd >= 1 ? Math.round(maxEnd) : null,
  }
}

/**
 * Sums finite positive `end - start` intervals from `review.keeps`, rounded to the nearest second.
 * Returns `null` when missing, malformed, or under one second.
 */
export function cutDurationSeconds(review: unknown): number | null {
  if (typeof review !== `object` || review === null || !(`keeps` in review)) return null
  const { keeps } = review as { keeps: unknown }
  if (!Array.isArray(keeps)) return null
  let total = 0
  for (const item of keeps) {
    if (typeof item !== `object` || item === null) continue
    const { start, end } = item as { start: unknown; end: unknown }
    if (typeof start !== `number` || typeof end !== `number`) continue
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue
    total += end - start
  }
  return total >= 1 ? Math.round(total) : null
}

/** Formats a duration in seconds as an ISO 8601 duration (`PT...`). */
export function isoVideoDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total === 0) return `PT0S`
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  return `PT${hours > 0 ? `${hours}H` : ``}${minutes > 0 ? `${minutes}M` : ``}${
    secs > 0 ? `${secs}S` : ``
  }`
}
