/**
 * Captions (SRT and ASS), the Kdenlive project XML and the packaging drafts for `deno task video:cut`.
 */
import { wordMiddle } from "@domain/blog"
import {
  type Chapter,
  type EditList,
  EPSILON,
  ms,
  type Range,
  TITLE_COUNT,
  type Word,
} from "./video-cut-types.ts"

export interface Cue extends Range {
  text: string
}

export interface CueOptions {
  maxWords: number
  maxChars: number
}

export const LONG_CUES: CueOptions = { maxWords: 12, maxChars: 42 }
/** Phone captions: short lines, big letters. */
export const SHORT_CUES: CueOptions = { maxWords: 4, maxChars: 24 }

/** The words whose middle a kept range holds, with their times on the cut timeline. */
export function keptWords(words: Word[], keeps: Range[]): Word[] {
  const kept: Word[] = []
  let offset = 0
  let w = 0
  for (const k of keeps) {
    while (w < words.length && wordMiddle(words[w]) < k.start) w++
    for (let i = w; i < words.length; i++) {
      const word = words[i]
      const mid = wordMiddle(word)
      if (mid >= k.end) break
      if (mid < k.start) continue
      kept.push({
        start: ms(offset + Math.max(word.start, k.start) - k.start),
        end: ms(offset + Math.min(word.end, k.end) - k.start),
        text: word.text,
      })
    }
    offset += k.end - k.start
  }
  return kept
}

/**
 * Caption cues on the cut timeline. A word counts when its middle is kept; a cue ends at sentence
 * punctuation (after three words), at the size limits, or when the speaker pauses.
 */
export function buildCues(words: Word[], keeps: Range[], options: CueOptions): Cue[] {
  const cues: Cue[] = []
  let current: Cue | undefined
  let count = 0
  const flush = () => {
    if (current) cues.push(current)
    current = undefined
    count = 0
  }
  for (const w of keptWords(words, keeps)) {
    if (current) {
      const tooLong = current.text.length + 1 + w.text.length > options.maxChars
      if (count >= options.maxWords || tooLong || w.start - current.end > 0.7) flush()
    }
    if (current) {
      current.text += ` ${w.text}`
      current.end = w.end
    } else current = { ...w }
    count++
    if (count >= 3 && /[.?!]$/.test(w.text)) flush()
  }
  flush()
  return cues
}

function srtTime(seconds: number): string {
  const total = Math.round(seconds * 1000)
  const p = (n: number, w = 2) => String(n).padStart(w, `0`)
  const h = Math.floor(total / 3600000)
  const m = Math.floor((total % 3600000) / 60000)
  const s = Math.floor((total % 60000) / 1000)
  return `${p(h)}:${p(m)}:${p(s)},${p(total % 1000, 3)}`
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`)
    .join(`\n`)
}

export interface AssStyle {
  width: number
  height: number
  /** Letter height in pixels of the `width` x `height` frame. */
  fontSize: number
  /** Distance from the bottom edge to the text, in pixels. */
  marginBottom: number
  /** Distance from the left and right edges, in pixels. */
  marginSide: number
}

function assTime(seconds: number): string {
  const cs = Math.round(seconds * 100)
  const p = (n: number) => String(n).padStart(2, `0`)
  const h = Math.floor(cs / 360000)
  const m = Math.floor((cs % 360000) / 6000)
  const s = Math.floor((cs % 6000) / 100)
  return `${h}:${p(m)}:${p(s)}.${p(cs % 100)}`
}

/**
 * Burned-in captions as an ASS file. Its play resolution is the video's own, so sizes are real
 * pixels; an SRT is read by libass at 384x288 and scaled, which puts a phone-sized margin off the
 * screen.
 */
export function toAss(cues: Cue[], style: AssStyle): string {
  const events = cues.map((c) =>
    `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${
      c.text.replace(/[{}\\]/g, ``)
    }`
  )
  const outline = Math.max(2, Math.round(style.fontSize / 14))
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${style.width}
PlayResY: ${style.height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,${style.fontSize},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,-1,0,0,0,100,100,0,0,1,${outline},0,2,${style.marginSide},${style.marginSide},${style.marginBottom},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join(`\n`)}
`
}

export interface KdenliveInput {
  title: string
  mediaPath: string
  width: number
  height: number
  fpsNum: number
  fpsDen: number
  /** Whole source length, for the bin clip. */
  mediaSeconds: number
  keeps: Range[]
  /** Chapter marks on the cut timeline, in seconds. */
  chapters: Chapter[]
}

const esc = (s: string) =>
  s.replace(/&/g, `&amp;`).replace(/</g, `&lt;`).replace(/>/g, `&gt;`).replace(/"/g, `&quot;`)

/**
 * A Kdenlive project (MLT XML, document version 1.1) of the cut: the source in the bin, one video
 * and one audio track holding the kept ranges back to back, and the chapters as guides. Edit it in
 * Kdenlive like any project.
 */
export function buildKdenlive(input: KdenliveInput): string {
  const fps = input.fpsNum / input.fpsDen
  const frames = (s: number) => Math.round(s * fps)
  const sourceFrames = frames(input.mediaSeconds)
  const entries = (producer: string) =>
    input.keeps.map((k) =>
      `  <entry producer="${producer}" in="${frames(k.start)}" out="${
        Math.max(frames(k.end) - 1, frames(k.start))
      }"/>`
    ).join(`\n`)
  const total = input.keeps.reduce((n, k) => n + Math.max(frames(k.end) - frames(k.start), 1), 0)
  const guides = JSON.stringify(
    input.chapters.map((c) => ({ comment: c.title, pos: frames(c.start), type: 0 })),
  )
  const clip = (id: string, extra: string) =>
    ` <producer id="${id}" in="0" out="${sourceFrames - 1}">
  <property name="length">${sourceFrames}</property>
  <property name="eof">pause</property>
  <property name="resource">${esc(input.mediaPath)}</property>
  <property name="mlt_service">avformat-novalidate</property>
  <property name="seekable">1</property>${extra}
  <property name="kdenlive:id">2</property>
 </producer>`
  const { width, height, fpsNum, fpsDen } = input
  return `<?xml version="1.0" encoding="utf-8"?>
<mlt LC_NUMERIC="C" version="7.22.0" title="${esc(input.title)}" producer="main_bin">
 <profile description="${width}x${height} ${
    fps.toFixed(2)
  } fps" width="${width}" height="${height}" progressive="1" sample_aspect_num="1" sample_aspect_den="1" display_aspect_num="${width}" display_aspect_den="${height}" frame_rate_num="${fpsNum}" frame_rate_den="${fpsDen}" colorspace="709"/>
${
    clip(
      `producer0`,
      `\n  <property name="kdenlive:clip_type">0</property>\n  <property name="kdenlive:folderid">-1</property>`,
    )
  }
${clip(`producer_v`, `\n  <property name="set.test_audio">1</property>`)}
${clip(`producer_a`, `\n  <property name="set.test_image">1</property>`)}
 <playlist id="playlist_a">
  <property name="kdenlive:audio_track">1</property>
  <property name="kdenlive:track_name">Audio</property>
${entries(`producer_a`)}
 </playlist>
 <tractor id="tractor_a" in="0" out="${total - 1}">
  <property name="kdenlive:audio_track">1</property>
  <property name="kdenlive:trackheight">67</property>
  <track hide="video" producer="playlist_a"/>
 </tractor>
 <playlist id="playlist_v">
  <property name="kdenlive:track_name">Video</property>
${entries(`producer_v`)}
 </playlist>
 <tractor id="tractor_v" in="0" out="${total - 1}">
  <property name="kdenlive:trackheight">67</property>
  <track hide="audio" producer="playlist_v"/>
 </tractor>
 <playlist id="main_bin">
  <property name="kdenlive:docproperties.version">1.1</property>
  <property name="kdenlive:docproperties.guides">${esc(guides)}</property>
  <property name="kdenlive:docproperties.profile">${width}x${height}</property>
  <entry producer="producer0" in="0" out="${sourceFrames - 1}"/>
 </playlist>
 <producer id="black_track" in="0" out="${total - 1}">
  <property name="resource">black</property>
  <property name="mlt_service">color</property>
  <property name="set.test_audio">0</property>
 </producer>
 <tractor id="tractor_main" in="0" out="${total - 1}">
  <property name="kdenlive:projectTractor">1</property>
  <track producer="black_track"/>
  <track producer="tractor_a"/>
  <track producer="tractor_v"/>
  <transition mlt_service="mix" a_track="0" b_track="1" always_active="1" sum="1"/>
  <transition mlt_service="qtblend" a_track="0" b_track="2" compositing="0" distort="0" rotate_center="0"/>
 </tractor>
</mlt>
`
}

/** Formats seconds as a YouTube chapter timestamp: `0:00`, `2:14`, `1:02:14`. */
export function formatTimestamp(totalSeconds: number): string {
  const s = Math.floor(totalSeconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, `0`)
  return h > 0 ? `${h}:${String(m).padStart(2, `0`)}:${ss}` : `${m}:${ss}`
}

const sentences = (text: string) =>
  text.replace(/\s+/g, ` `).trim().split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean)

/**
 * The three title options: Claude's when the edit list has them, else the first sentences of the
 * transcript that fit a title (15–90 characters), topped up with the Short's and the first
 * chapter's titles.
 */
export function titleOptions(list: EditList, fullText: string): string[] {
  if (list.titles) return list.titles
  const fitting = sentences(fullText).filter((s) => s.length >= 15 && s.length <= 90)
  const options = [
    ...new Set([...fitting, ...list.shorts.map((s) => s.title), list.chapters[0].title]),
  ]
  return options.slice(0, TITLE_COUNT)
}

export function titlesDraft(titles: string[]): string {
  return `# Title options\n\n${titles.map((title, i) => `${i + 1}. ${title}`).join(`\n`)}\n`
}

/**
 * The YouTube description: Claude's text, or the transcript's first three sentences, then the
 * chapters as timestamps on the cut timeline.
 */
export function descriptionDraft(list: EditList, fullText: string, chapters: Chapter[]): string {
  const summary = list.description ?? sentences(fullText).slice(0, 3).join(` `)
  const lines = chapters.map((c) => `${formatTimestamp(c.start)} ${c.title}`).join(`\n`)
  return `${summary}\n\n${lines}\n`
}

/** The cut's words as plain text under its chapter titles: raw material for the post. */
export function transcriptDraft(slug: string, words: Word[], chapters: Chapter[]): string {
  const parts: string[] = [`# ${slug}: transcript of the cut`]
  let next = 0
  let paragraph: string[] = []
  const flush = () => {
    if (paragraph.length) parts.push(paragraph.join(` `))
    paragraph = []
  }
  for (const w of words) {
    while (next < chapters.length && chapters[next].start <= w.start + EPSILON) {
      flush()
      parts.push(`## ${chapters[next++].title}`)
    }
    paragraph.push(w.text)
  }
  flush()
  return `${parts.join(`\n\n`)}\n`
}
