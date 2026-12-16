/**
 * The pure parts of `deno task video:cut` (docs/video.md): the command line, whisper.cpp's word
 * times, silence cuts, energy-based snapping, retake detection, plus re-exports of edit-list
 * validation (`video-cut-edit.ts`), ffmpeg filter builders (`video-cut-ffmpeg.ts`) and captions,
 * Kdenlive and packaging drafts (`video-cut-outputs.ts`). Nothing here runs a process or touches a
 * file; `video-cut.ts` does the I/O.
 */
import { type } from "arktype"
import {
  type Cut,
  DEFAULT_MIN_SILENCE_SECONDS,
  EPSILON,
  type Layout,
  MAX_WHISPER_CHARS,
  mergeRanges,
  ms,
  type Range,
  type RetakeCandidate,
  type Segment,
  type Word,
} from "./video-cut-types.ts"

export {
  type Chapter,
  type Cut,
  CUT_REASONS,
  type CutReason,
  DEFAULT_MIN_SILENCE_SECONDS,
  type EditList,
  FADE_SECONDS,
  keepRanges,
  type Layout,
  MAX_BRIEF_CHARS,
  MAX_CUTS,
  MAX_REPLY_CHARS,
  MAX_WHISPER_CHARS,
  mergeRanges,
  ms,
  type Range,
  type Rect,
  type RetakeCandidate,
  type Segment,
  type Short,
  SHORT_COUNT,
  SHORT_MAX_SECONDS,
  SHORT_MIN_SECONDS,
  TITLE_COUNT,
  toCutTime,
  totalSeconds,
  type Word,
} from "./video-cut-types.ts"
export { editBrief, parseClaudeReply, validateEditList } from "./video-cut-edit.ts"
export {
  type AssStyle,
  buildCues,
  buildKdenlive,
  type Cue,
  type CueOptions,
  descriptionDraft,
  formatTimestamp,
  type KdenliveInput,
  keptWords,
  LONG_CUES,
  SHORT_CUES,
  titleOptions,
  titlesDraft,
  toAss,
  toSrt,
  transcriptDraft,
} from "./video-cut-outputs.ts"
export {
  applyArgs,
  blurArgs,
  CAPTION_BAND,
  LOUDNESS,
  loudnessFilter,
  type LoudnormMeasure,
  measureArgs,
  MIN_FACE_BAND,
  parseLoudnorm,
  sharpestTime,
  SHORT_FONT_SIZE,
  SHORT_HEIGHT,
  SHORT_WIDTH,
  type ShortFrame,
  shortFrame,
  type Thumb,
  THUMB_AFTER_SECONDS,
  THUMB_COUNT,
  THUMB_HEIGHT,
  THUMB_WIDTH,
  THUMB_WINDOW_SECONDS,
  thumbArgs,
  thumbAss,
  thumbnailTimes,
  thumbWindow,
  trimConcatGraph,
} from "./video-cut-ffmpeg.ts"

/** Quiet kept on each side of a cut silence, so speech does not start abruptly. */
const SILENCE_PAD_SECONDS = 0.2

/** The parsed command line of `deno task video:cut`. */
export interface CutArgs {
  recording: string
  slug: string
  out?: string
  /** A layout file: where the screen and the face are in the recording (docs/video.md). */
  layout?: string
  claude: boolean
  denoise: boolean
  minSilence: number
}

export const USAGE =
  `Usage: deno task video:cut <recording> <slug> [--out <dir>] [--layout <file>] [--no-claude] [--denoise] [--min-silence ${DEFAULT_MIN_SILENCE_SECONDS}]`

/** A slug names the cut's files and its Kdenlive project, so it may not point anywhere else. */
export function assertSlug(slug: string): void {
  if (slug === `` || /[\\/]/.test(slug) || slug.includes(`..`)) {
    throw new Error(`The slug "${slug}" must be one plain name: no "/", "\\" or "..".`)
  }
}

/** Reads the command line; throws with the usage line on anything it does not know. */
export function parseArgs(args: string[]): CutArgs {
  const positional: string[] = []
  const parsed: Omit<CutArgs, `recording` | `slug`> = {
    claude: true,
    denoise: false,
    minSilence: DEFAULT_MIN_SILENCE_SECONDS,
  }
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === `--no-claude`) parsed.claude = false
    else if (arg === `--denoise`) parsed.denoise = true
    else if (arg === `--out`) {
      const value = args[++i]
      if (!value) throw new Error(`--out needs a directory.\n${USAGE}`)
      parsed.out = value
    } else if (arg === `--layout`) {
      const value = args[++i]
      if (!value) throw new Error(`--layout needs a file.\n${USAGE}`)
      parsed.layout = value
    } else if (arg === `--min-silence`) {
      const value = Number(args[++i])
      if (!(value >= 0.3)) {
        throw new Error(`--min-silence must be a number of at least 0.3 seconds.\n${USAGE}`)
      }
      parsed.minSilence = value
    } else if (arg.startsWith(`--`)) throw new Error(`Unknown option "${arg}".\n${USAGE}`)
    else positional.push(arg)
  }
  if (positional.length !== 2) throw new Error(USAGE)
  const [recording, slug] = positional
  assertSlug(slug)
  return { recording, slug, ...parsed }
}

/** What the cut needs to know about the recording. */
export interface MediaInfo {
  seconds: number
  width: number
  height: number
  fpsNum: number
  fpsDen: number
  hasAudio: boolean
}

/** Reads ffprobe's `-print_format json -show_format -show_streams` output. */
export function parseProbe(json: string, path: string): MediaInfo {
  let data: {
    format?: { duration?: string }
    streams?: { codec_type?: string; width?: number; height?: number; r_frame_rate?: string }[]
  }
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error(`ffprobe printed no JSON for "${path}".`)
  }
  const streams = data.streams ?? []
  const video = streams.find((s) => s.codec_type === `video`)
  if (!video) throw new Error(`"${path}" has no video stream.`)
  const seconds = Number(data.format?.duration)
  if (!(seconds > 0)) throw new Error(`ffprobe found no duration in "${path}".`)
  const [num, den] = (video.r_frame_rate ?? `25/1`).split(`/`).map(Number)
  return {
    seconds,
    width: video.width ?? 0,
    height: video.height ?? 0,
    fpsNum: num || 25,
    fpsDen: den || 1,
    hasAudio: streams.some((s) => s.codec_type === `audio`),
  }
}

/** A layout file is a few hundred bytes; a bigger one is not a layout. */
export const MAX_LAYOUT_CHARS = 64 * 1024

const rect = type({
  "+": `reject`,
  x: `number.integer >= 0`,
  y: `number.integer >= 0`,
  width: `number.integer > 0`,
  height: `number.integer > 0`,
})
const layoutShape = type({ "+": `reject`, screen: rect, face: rect })

/**
 * Reads a layout file's text for a `width` x `height` recording. Throws, naming the file and the
 * rectangle, when it is too big, not JSON, has a missing, unknown or non-integer key, a size that
 * is not positive, or a rectangle that reaches outside the recording.
 */
export function parseLayout(text: string, path: string, width: number, height: number): Layout {
  if (text.length > MAX_LAYOUT_CHARS) {
    throw new Error(
      `The layout "${path}" is ${text.length} characters, over the ${MAX_LAYOUT_CHARS} limit.`,
    )
  }
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (error) {
    throw new Error(`The layout "${path}" is not valid JSON: ${(error as Error).message}`)
  }
  const layout = layoutShape(raw)
  if (layout instanceof type.errors) {
    throw new Error(`The layout "${path}" is not valid: ${layout.summary}`)
  }
  for (const name of [`screen`, `face`] as const) {
    const r = layout[name]
    if (r.x + r.width > width || r.y + r.height > height) {
      throw new Error(
        `The layout "${path}": the ${name} rectangle (${r.width}x${r.height} at ${r.x},${r.y}) does not lie inside the ${width}x${height} recording.`,
      )
    }
  }
  return layout
}

interface WhisperToken {
  text?: string
  offsets?: { from?: number; to?: number }
}

interface WhisperSegment {
  text?: string
  offsets?: { from?: number; to?: number }
  tokens?: WhisperToken[]
}

/**
 * Reads whisper.cpp's `--output-json-full` file. Words come from the tokens (a token starting with
 * a space begins a word, one without it, such as a comma, continues the previous word); a segment
 * without tokens falls back to its words spread evenly over its time. The special `[_BEG_]` and
 * `[_TT_n]` tokens are ignored.
 */
export function parseWhisperJson(text: string): { words: Word[]; segments: Segment[] } {
  if (text.length > MAX_WHISPER_CHARS) {
    throw new Error(
      `The Whisper file is ${text.length} characters, over the ${MAX_WHISPER_CHARS} limit.`,
    )
  }
  let data: { transcription?: WhisperSegment[] }
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`The Whisper file is not valid JSON.`)
  }
  if (!Array.isArray(data?.transcription)) {
    throw new Error(
      `The Whisper file has no "transcription" list. Run whisper.cpp with --output-json-full.`,
    )
  }
  const words: Word[] = []
  const segments: Segment[] = []
  const seconds = (value: unknown) =>
    typeof value === `number` && isFinite(value) ? value / 1000 : 0
  for (const seg of data.transcription) {
    const from = seconds(seg?.offsets?.from)
    const to = seconds(seg?.offsets?.to)
    const segText = typeof seg?.text === `string` ? seg.text.trim() : ``
    if (segText) segments.push({ n: segments.length + 1, start: from, end: to, text: segText })
    const tokens = (Array.isArray(seg?.tokens) ? seg.tokens : []).filter((t) =>
      typeof t?.text === `string` && !/^\[_[^\]]*\]$/.test(t.text.trim()) && t.offsets
    )
    if (tokens.length > 0) {
      let current: Word | undefined
      for (const t of tokens) {
        const tStart = seconds(t.offsets!.from)
        const tEnd = Math.max(tStart, seconds(t.offsets!.to))
        const raw = t.text!
        if (!current || /^\s/.test(raw)) {
          if (current) words.push(current)
          if (raw.trim() === ``) {
            current = undefined
            continue
          }
          current = { start: tStart, end: tEnd, text: raw.trim() }
        } else {
          current.text += raw
          current.end = Math.max(current.end, tEnd)
        }
      }
      if (current) words.push(current)
    } else if (segText) {
      const parts = segText.split(/\s+/)
      const step = (to - from) / parts.length
      parts.forEach((p, i) =>
        words.push({ start: from + i * step, end: from + (i + 1) * step, text: p })
      )
    }
  }
  if (words.length === 0) throw new Error(`The Whisper file holds no words.`)
  return { words, segments }
}

/**
 * Silences longer than `minSilence` seconds between words (and before the first or after the last
 * word), as cuts that keep 0.2 s of quiet on each side. Decided from the word times alone, so it
 * is deterministic.
 */
export function silenceCuts(
  words: Word[],
  mediaSeconds: number,
  minSilence = DEFAULT_MIN_SILENCE_SECONDS,
): Cut[] {
  const cuts: Cut[] = []
  const add = (start: number, end: number) => {
    if (end - start > EPSILON) cuts.push({ start: ms(start), end: ms(end), reason: `silence` })
  }
  // Gaps are rounded to the millisecond, so 2.3 − 1.5 (0.7999… in floating point) counts as 0.8.
  if (ms(words[0].start) > minSilence) add(0, words[0].start - SILENCE_PAD_SECONDS)
  for (let i = 1; i < words.length; i++) {
    if (ms(words[i].start - words[i - 1].end) > minSilence) {
      add(words[i - 1].end + SILENCE_PAD_SECONDS, words[i].start - SILENCE_PAD_SECONDS)
    }
  }
  const last = words[words.length - 1]
  if (ms(mediaSeconds - last.end) > minSilence) add(last.end + SILENCE_PAD_SECONDS, mediaSeconds)
  return cuts
}

/** Kept ranges shorter than this are dropped: a one-frame sliver adds nothing. */
export const MIN_KEEP_SECONDS = 0.1
/** The audio energy is measured in frames this long: 160 samples at 16 kHz. */
export const ENERGY_FRAME_SECONDS = 0.01
/**
 * ffmpeg writes about 82 characters per 10 ms frame, so about 30 MB an hour; this cap is a bit
 * over two hours of recording. A larger file is not read, and the cuts snap to word times alone.
 */
export const MAX_ENERGY_CHARS = 64 * 1024 * 1024
/** A cut point moves at most this far inside the gap, so the 0.2 s kept around a silence stays. */
export const SNAP_RADIUS_SECONDS = 0.1

/** The audio's loudness per frame: start times (s) and RMS levels (dBFS, -Infinity silent). */
export interface Energy {
  times: Float64Array
  levels: Float64Array
}

/**
 * The `-af` filter that writes one RMS level per 10 ms frame of 16 kHz mono audio to `file`. It
 * resamples itself: `-ar` would resample after the filter, and 160 samples of 48 kHz are 3.3 ms.
 */
export function energyFilter(file: string): string {
  return `aresample=16000,aformat=channel_layouts=mono,asetnsamples=n=160:p=0,` +
    `astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=${file}`
}

/** ffmpeg arguments that measure the energy of `input`'s audio into `file`, in the cwd. */
export function energyArgs(input: string, file: string): string[] {
  return [`-i`, input, `-vn`, `-af`, energyFilter(file), `-f`, `null`, `-`]
}

/**
 * Reads the file `energyFilter` writes: pairs of lines `frame:40 pts:6400 pts_time:0.4` and
 * `lavfi.astats.Overall.RMS_level=-inf`. `-inf` is silence; a pair whose level is not a number is
 * skipped. Throws when the text is over `MAX_ENERGY_CHARS`.
 */
export function parseEnergy(text: string): Energy {
  if (text.length > MAX_ENERGY_CHARS) {
    throw new Error(
      `The energy file is ${text.length} characters, over the ${MAX_ENERGY_CHARS} limit.`,
    )
  }
  const times: number[] = []
  const levels: number[] = []
  const pair = /pts_time:(\S+)\s*\r?\n\s*lavfi\.astats\.Overall\.RMS_level=(\S+)/g
  for (const [, time, level] of text.matchAll(pair)) {
    const t = Number(time)
    const l = level === `-inf` ? -Infinity : Number(level)
    if (isFinite(t) && !isNaN(l)) {
      times.push(t)
      levels.push(l)
    }
  }
  return { times: Float64Array.from(times), levels: Float64Array.from(levels) }
}

/**
 * Where a cut at `b` should land. Its gap is the one between the words around `b`, or, when `b` is
 * inside a word, the one at that word's nearer edge (the anchor). With energy data: the middle of
 * the quietest whole frame within `SNAP_RADIUS_SECONDS` of the anchor and not past the middle of
 * either word around the gap, since whisper's word times can be tens of ms off and touch in
 * connected speech; on a tie, a frame inside the gap wins, then the one nearest `b`. Without energy
 * data, or when no whole frame fits: the middle of the gap within the radius, or the touching
 * point when the words touch. `words` are in time order.
 */
export function snapBoundary(
  b: number,
  words: Word[],
  energy: Energy | undefined,
  mediaSeconds: number,
): number {
  // `i` words start before `b`.
  let low = 0
  let high = words.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (words[mid].start < b) low = mid + 1
    else high = mid
  }
  const i = low
  const inside = words[i - 1] && words[i - 1].end > b ? words[i - 1] : undefined
  // The words before and after the gap; `anchor` is the cut, or the edge of the word it is in.
  let [before, after] = [words[i - 1], words[i]]
  let anchor = b
  if (inside && b - inside.start <= inside.end - b) {
    ;[before, after] = [words[i - 2], inside]
    anchor = inside.start
  } else if (inside) anchor = inside.end
  const lo = before?.end ?? 0
  const hi = after?.start ?? mediaSeconds
  const byWords = hi - lo <= EPSILON ? ms(anchor) : ms(
    (Math.max(lo, anchor - SNAP_RADIUS_SECONDS) + Math.min(hi, anchor + SNAP_RADIUS_SECONDS)) / 2,
  )
  if (!energy) return byWords
  const from = Math.max(before ? (before.start + before.end) / 2 : 0, anchor - SNAP_RADIUS_SECONDS)
  const to = Math.min(
    after ? (after.start + after.end) / 2 : mediaSeconds,
    anchor + SNAP_RADIUS_SECONDS,
  )
  const { times, levels } = energy
  low = 0
  high = times.length
  while (low < high) {
    const mid = (low + high) >> 1
    if (times[mid] < from - EPSILON) low = mid + 1
    else high = mid
  }
  /** Ranks a frame: quieter first, then inside the gap, then nearer `b`. */
  const rank = (f: number) => [
    levels[f],
    times[f] >= lo - EPSILON && times[f] + ENERGY_FRAME_SECONDS <= hi + EPSILON ? 0 : 1,
    Math.abs(times[f] + ENERGY_FRAME_SECONDS / 2 - b),
  ]
  let best = -1
  let bestRank: number[] = []
  for (let f = low; f < times.length && times[f] + ENERGY_FRAME_SECONDS <= to + EPSILON; f++) {
    const r = rank(f)
    const k = r.findIndex((value, n) => value !== bestRank[n])
    if (best < 0 || (k >= 0 && r[k] < bestRank[k])) {
      best = f
      bestRank = r
    }
  }
  return best < 0 ? byWords : ms(times[best] + ENERGY_FRAME_SECONDS / 2)
}

/**
 * The kept ranges with every boundary except the media's start and end moved by `snapBoundary`,
 * re-merged where two met or crossed, without ranges shorter than `MIN_KEEP_SECONDS`.
 */
export function snapKeeps(
  keeps: Range[],
  words: Word[],
  energy: Energy | undefined,
  mediaSeconds: number,
): Range[] {
  const snap = (t: number) =>
    t <= EPSILON || t >= mediaSeconds - EPSILON ? t : snapBoundary(t, words, energy, mediaSeconds)
  const moved = keeps.map((k) => ({ start: snap(k.start), end: snap(k.end) }))
  return mergeRanges(moved.filter((k) => k.end > k.start))
    .filter((k) => k.end - k.start >= MIN_KEEP_SECONDS)
}

/** Words compared per segment; longer segments are compared on their first words only. */
export const RETAKE_MAX_WORDS = 100
const RETAKE_MIN_WORDS = 3
const RETAKE_MIN_SIMILARITY = 0.6
/** Each segment is compared with this many segments after it. */
const RETAKE_REACH = 2

const retakeWords = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ``).split(/\s+/).filter(Boolean)
    .slice(0, RETAKE_MAX_WORDS)

/** The length of the longest common subsequence of two word lists, in one row of memory. */
function commonWords(a: string[], b: string[]): number {
  const row = new Array<number>(b.length + 1).fill(0)
  for (const word of a) {
    let diagonal = 0
    for (let j = 1; j <= b.length; j++) {
      const above = row[j]
      row[j] = word === b[j - 1] ? diagonal + 1 : Math.max(row[j], row[j - 1])
      diagonal = above
    }
  }
  return row[b.length]
}

/**
 * Pairs of segments, each with one of the next two, that share at least 60% of the shorter one's
 * words in order (lowercased, punctuation stripped), when the shorter has three words or more. A
 * fumbled first try that stops early is a prefix of the next and counts. At most
 * `RETAKE_MAX_WORDS` words per segment are compared, so each pair costs at most 10,000 steps.
 */
export function retakeCandidates(segments: Segment[]): RetakeCandidate[] {
  const words = segments.map((s) => retakeWords(s.text))
  const found: RetakeCandidate[] = []
  for (let i = 0; i < segments.length; i++) {
    for (let j = i + 1; j <= i + RETAKE_REACH && j < segments.length; j++) {
      const shorter = Math.min(words[i].length, words[j].length)
      if (shorter < RETAKE_MIN_WORDS) continue
      const similarity = commonWords(words[i], words[j]) / shorter
      if (similarity >= RETAKE_MIN_SIMILARITY) {
        found.push({ first: segments[i], second: segments[j], similarity })
      }
    }
  }
  return found
}
