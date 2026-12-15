/**
 * Pure ffmpeg filter graphs, Short framing, thumbnail selection and two-pass loudness helpers for
 * `deno task video:cut`.
 */
import { toAss } from "./video-cut-outputs.ts"
import {
  type Chapter,
  EPSILON,
  FADE_SECONDS,
  type Layout,
  ms,
  type Range,
  type Rect,
} from "./video-cut-types.ts"

/**
 * An ffmpeg filter graph that keeps the given source ranges and joins them, ending in the labels
 * `[v]` (and `[a]` with audio). Each kept range's audio fades in and out over `FADE_SECONDS` (at
 * most half its length), so a joint never clicks. `videoTail` is appended to the video chain
 * (crop, scale, captions).
 */
export function trimConcatGraph(keeps: Range[], hasAudio: boolean, videoTail = ``): string {
  const parts: string[] = []
  keeps.forEach((k, i) => {
    parts.push(`[0:v]trim=start=${k.start}:end=${k.end},setpts=PTS-STARTPTS[v${i}]`)
    if (!hasAudio) return
    const length = k.end - k.start
    const fade = ms(Math.min(FADE_SECONDS, length / 2))
    parts.push(
      `[0:a]atrim=start=${k.start}:end=${k.end},asetpts=PTS-STARTPTS,afade=t=in:d=${fade},` +
        `afade=t=out:st=${ms(length - fade)}:d=${fade}[a${i}]`,
    )
  })
  const inputs = keeps.map((_, i) => hasAudio ? `[v${i}][a${i}]` : `[v${i}]`).join(``)
  parts.push(
    `${inputs}concat=n=${keeps.length}:v=1:a=${hasAudio ? 1 : 0}${hasAudio ? `[vc][a]` : `[vc]`}`,
  )
  parts.push(`[vc]${videoTail || `null`}[v]`)
  return parts.join(`;\n`)
}

export const SHORT_WIDTH = 1080
export const SHORT_HEIGHT = 1920
/** The Short's caption letters, in pixels of its 1080x1920 frame. */
export const SHORT_FONT_SIZE = 64
/** The stacked Short's band for the captions, between the screen and the face. */
export const CAPTION_BAND = 320
/** The stacked Short's face band is never lower than this, however tall the screen region is. */
export const MIN_FACE_BAND = 640

/** The Short's video chain after the cuts (`trimConcatGraph`'s `videoTail`) and where its captions sit. */
export interface ShortFrame {
  tail: string
  /** The captions' distance from the bottom edge (`AssStyle.marginBottom`). */
  marginBottom: number
}

const even = (n: number) => Math.max(2, Math.floor(n / 2) * 2)

/** `r`'s size scaled to fit `maxWidth` x `maxHeight` with its aspect kept, in even pixels. */
function fit(r: Rect, maxWidth: number, maxHeight: number) {
  return maxWidth / r.width <= maxHeight / r.height
    ? { width: maxWidth, height: even(r.height * maxWidth / r.width) }
    : { width: even(r.width * maxHeight / r.height), height: maxHeight }
}

/**
 * The Short's frame. Without a layout: the centre 9:16 of the recording, captions 420 px above the
 * bottom edge, clear of the app's buttons. With one: the screen region on top, as wide as the Short
 * (or as tall as leaves `MIN_FACE_BAND` for the face), then the captions' band, then the face
 * region in the rest. Both regions are scaled whole with their aspect kept and padded with black,
 * never cropped.
 */
export function shortFrame(layout?: Layout): ShortFrame {
  if (!layout) {
    return {
      tail: `crop=floor(ih*9/16/2)*2:ih,scale=${SHORT_WIDTH}:${SHORT_HEIGHT},ass=short.ass`,
      marginBottom: 420,
    }
  }
  const screen = fit(layout.screen, SHORT_WIDTH, SHORT_HEIGHT - CAPTION_BAND - MIN_FACE_BAND)
  const top = screen.height + CAPTION_BAND
  const bottom = SHORT_HEIGHT - top
  const face = fit(layout.face, SHORT_WIDTH, bottom)
  const band = (r: Rect, size: { width: number; height: number }, height: number, y: string) =>
    `crop=${r.width}:${r.height}:${r.x}:${r.y},scale=${size.width}:${size.height},setsar=1,` +
    `pad=${SHORT_WIDTH}:${height}:(ow-iw)/2:${y}`
  return {
    tail: [
      `split[screen][face]`,
      `[screen]${band(layout.screen, screen, top, `0`)}[top]`,
      `[face]${band(layout.face, face, bottom, `(oh-ih)/2`)}[bottom]`,
      `[top][bottom]vstack,ass=short.ass`,
    ].join(`;`),
    marginBottom: bottom + Math.round((CAPTION_BAND - SHORT_FONT_SIZE) / 2),
  }
}

export const THUMB_COUNT = 3
export const THUMB_WIDTH = 1280
export const THUMB_HEIGHT = 720
/** The sharpest frame is looked for from this long after a candidate's time… */
export const THUMB_AFTER_SECONDS = 0.5
/** …for this long, at `THUMB_FPS` frames a second. */
export const THUMB_WINDOW_SECONDS = 2
const THUMB_FPS = 4

/** A thumbnail candidate: a time of the cut and the text line of its text version. */
export interface Thumb {
  time: number
  title: string
}

/**
 * The thumbnail candidates' times in the cut: the first `THUMB_COUNT` chapter starts with their
 * titles; when there are fewer, evenly spread times of the cut fill the rest, away from the
 * chapters' windows where the cut is long enough, with `fallbackTitle`.
 */
export function thumbnailTimes(
  chapters: Chapter[],
  cutSeconds: number,
  fallbackTitle: string,
): Thumb[] {
  const thumbs: Thumb[] = []
  const near = (t: number, reach: number) => thumbs.some((p) => Math.abs(p.time - t) < reach)
  for (const c of chapters) {
    if (thumbs.length < THUMB_COUNT && !near(c.start, EPSILON)) {
      thumbs.push({ time: c.start, title: c.title })
    }
  }
  const spread = Array.from(
    { length: THUMB_COUNT },
    (_, k) => ms(cutSeconds * (k + 1) / (THUMB_COUNT + 1)),
  )
  for (const reach of [THUMB_AFTER_SECONDS + THUMB_WINDOW_SECONDS, 0]) {
    for (const time of spread) {
      if (thumbs.length < THUMB_COUNT && (reach === 0 || !near(time, reach))) {
        thumbs.push({ time, title: fallbackTitle })
      }
    }
  }
  return thumbs.sort((a, b) => a.time - b.time)
}

/** The range after `time` where its sharpest frame is looked for, inside the cut's length. */
export function thumbWindow(time: number, cutSeconds: number): Range {
  const end = ms(Math.min(time + THUMB_AFTER_SECONDS + THUMB_WINDOW_SECONDS, cutSeconds))
  return {
    start: ms(Math.max(0, Math.min(time + THUMB_AFTER_SECONDS, end - THUMB_WINDOW_SECONDS))),
    end,
  }
}

/** ffmpeg arguments that write `blurdetect`'s value of each sampled frame of `window` to `file`. */
export function blurArgs(input: string, window: Range, file: string): string[] {
  return [
    `-ss`,
    `${window.start}`,
    `-t`,
    `${ms(window.end - window.start)}`,
    `-i`,
    input,
    `-an`,
    `-vf`,
    `fps=${THUMB_FPS},blurdetect,metadata=print:file=${file}`,
    `-f`,
    `null`,
    `-`,
  ]
}

/**
 * The time of the sharpest frame (the lowest `lavfi.blur`) in `blurArgs`' file, whose times count
 * from `start`. A frame with no number (a flat picture prints `-nan`) is skipped; with none left
 * it is `start`.
 */
export function sharpestTime(text: string, start: number): number {
  let best = { time: start, blur: Infinity }
  let time = 0
  for (const line of text.split(`\n`)) {
    const at = line.match(/pts_time:(\S+)/)
    if (at) time = Number(at[1])
    const blur = Number(line.match(/^lavfi\.blur=(\S+)/)?.[1])
    if (blur < best.blur && Number.isFinite(time)) best = { time: ms(start + time), blur }
  }
  return best.time
}

/** The text version's caption: the line across the lower part of the 1280x720 frame. */
export function thumbAss(title: string): string {
  return toAss([{ start: 0, end: 60, text: title }], {
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
    fontSize: 72,
    marginBottom: 56,
    marginSide: 64,
  })
}

/**
 * ffmpeg arguments that write the frame of `input` at `time` as `thumb-<n>.jpg` and, with
 * `thumb-<n>.ass` burned in, `thumb-<n>-text.jpg`: the whole frame scaled to fit 1280x720 and
 * padded, never cropped, so the face in a screen-and-face recording stays in.
 */
export function thumbArgs(input: string, time: number, n: number): string[] {
  const graph = `[0:v]scale=${THUMB_WIDTH}:${THUMB_HEIGHT}:force_original_aspect_ratio=decrease,` +
    `pad=${THUMB_WIDTH}:${THUMB_HEIGHT}:(ow-iw)/2:(oh-ih)/2,setsar=1,split[plain][t];` +
    `[t]ass=thumb-${n}.ass[text]`
  const image = (
    label: string,
    file: string,
  ) => [`-map`, label, `-frames:v`, `1`, `-q:v`, `2`, file]
  return [
    `-ss`,
    `${time}`,
    `-i`,
    input,
    `-filter_complex`,
    graph,
    ...image(`[plain]`, `thumb-${n}.jpg`),
    ...image(`[text]`, `thumb-${n}-text.jpg`),
  ]
}

/**
 * Where the audio of every output is levelled to: YouTube's loudness. The true peak must end at
 * or under −1 dBTP; loudnorm aims at −1.5, because the AAC encode after it raised a real
 * recording's peak by 0.2 dB, to −0.8 when it aimed at −1.
 */
export const LOUDNESS = { integrated: -14, truePeak: -1.5, range: 11 }

/** The values loudnorm's first pass prints, which its second pass takes back. */
export interface LoudnormMeasure {
  input_i: string
  input_tp: string
  input_lra: string
  input_thresh: string
  target_offset: string
}

const MEASURE_KEYS = [`input_i`, `input_tp`, `input_lra`, `input_thresh`, `target_offset`] as const

/**
 * The audio filter of a loudness pass. Without `measured` it is the first pass, which only
 * measures and prints JSON; with it, the second pass applies one linear gain from those values.
 * `denoise` puts `afftdn` first, in both passes, so the measure is of the audio that is levelled.
 */
export function loudnessFilter(denoise: boolean, measured?: LoudnormMeasure): string {
  const base = `loudnorm=I=${LOUDNESS.integrated}:TP=${LOUDNESS.truePeak}:LRA=${LOUDNESS.range}`
  const loudnorm = measured
    ? `${base}:measured_I=${measured.input_i}:measured_TP=${measured.input_tp}` +
      `:measured_LRA=${measured.input_lra}:measured_thresh=${measured.input_thresh}` +
      `:offset=${measured.target_offset}:linear=true:print_format=summary`
    : `${base}:print_format=json`
  return denoise ? `afftdn,${loudnorm}` : loudnorm
}

/** ffmpeg arguments of the first pass: decode the audio of `input` and measure it. */
export function measureArgs(input: string, denoise: boolean): string[] {
  return [
    `-hide_banner`,
    `-nostats`,
    `-i`,
    input,
    `-af`,
    loudnessFilter(denoise),
    `-vn`,
    `-f`,
    `null`,
    `-`,
  ]
}

/** ffmpeg arguments of the second pass: level the audio of `input` into `output`, video copied. */
export function applyArgs(
  input: string,
  output: string,
  denoise: boolean,
  measured: LoudnormMeasure,
): string[] {
  return [
    `-y`,
    `-hide_banner`,
    `-loglevel`,
    `error`,
    `-i`,
    input,
    `-af`,
    loudnessFilter(denoise, measured),
    `-c:v`,
    `copy`,
    `-c:a`,
    `aac`,
    `-b:a`,
    `192k`,
    `-ar`,
    `48000`,
    `-movflags`,
    `+faststart`,
    output,
  ]
}

/**
 * The JSON block loudnorm's first pass prints at the end of ffmpeg's log. Throws when there is
 * none, when a value is not a number, or when the audio is silent (`-inf`), which no gain can level.
 */
export function parseLoudnorm(stderr: string): LoudnormMeasure {
  const start = stderr.lastIndexOf(`{`)
  const end = stderr.lastIndexOf(`}`)
  let data: Record<string, unknown>
  try {
    if (start < 0 || end < start) throw new Error()
    data = JSON.parse(stderr.slice(start, end + 1))
  } catch {
    throw new Error(`ffmpeg's loudnorm printed no measurement:\n${stderr.slice(-500)}`)
  }
  for (const key of MEASURE_KEYS) {
    const value = data[key]
    if (value === `-inf`) {
      throw new Error(`The audio is silent (loudnorm ${key} is -inf); nothing to level.`)
    }
    if (typeof value !== `string` || !isFinite(Number(value))) {
      throw new Error(`loudnorm's measurement has no number for ${key}: ${JSON.stringify(value)}.`)
    }
  }
  return Object.fromEntries(
    MEASURE_KEYS.map((key) => [key, data[key]]),
  ) as unknown as LoudnormMeasure
}
