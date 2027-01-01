/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  cutDurationSeconds,
  isoVideoDuration,
  parseWebVttTranscript,
  YOUTUBE_VIDEO_ID_PATTERN,
} from "./video-public.ts"

describe(`YOUTUBE_VIDEO_ID_PATTERN`, () => {
  it(`accepts 11-character YouTube IDs and rejects invalid values`, () => {
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(`dQw4w9WgXcQ`)).toBe(true)
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(`a_b-c012345`)).toBe(true)
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(`too-short`)).toBe(false)
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(`way-too-long-id`)).toBe(false)
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(`bad!char123`)).toBe(false)
    expect(YOUTUBE_VIDEO_ID_PATTERN.test(``)).toBe(false)
  })
})

describe(`parseWebVttTranscript`, () => {
  it(`extracts clean text and duration from a WebVTT file with BOM, header, NOTE, STYLE and tags`, () => {
    const vtt = [
      `\uFEFFWEBVTT`,
      `Kind: captions`,
      `Language: en`,
      ``,
      `NOTE This comment should be ignored`,
      `even across multiple lines.`,
      ``,
      `STYLE`,
      `::cue { color: white; }`,
      ``,
      `REGION`,
      `id:top`,
      ``,
      `1`,
      `00:00:01.200 --> 00:00:04.500 align:start`,
      `<v Speaker>Hello <b>world</b> &amp; friends!</v>`,
      ``,
      `2`,
      `00:04.500 --> 00:09.100`,
      `It&#39;s &quot;great&quot; &lt;here&gt;&nbsp;today.`,
      ``,
      `3`,
      `00:09.100 --> 00:12.400`,
      `It's "great" &lt;here&gt; today.`,
      `Next line.`,
    ].join(`\r\n`)

    const result = parseWebVttTranscript(vtt)
    expect(result.durationSeconds).toBe(12)
    expect(result.transcript).toBe(`Hello world & friends! It's "great" <here> today. Next line.`)
  })

  it(`groups long transcripts into paragraphs at sentence boundaries`, () => {
    const cues = Array.from({ length: 8 }, (_, i) => {
      const start = String(i * 5).padStart(2, `0`)
      const end = String(i * 5 + 4).padStart(2, `0`)
      return `00:00:${start}.000 --> 00:00:${end}.000\nSentence number ${i + 1} explains one step.`
    }).join(`\n\n`)
    const result = parseWebVttTranscript(`WEBVTT\n\n${cues}`)
    expect(result.durationSeconds).toBe(39)
    expect(result.transcript).toContain(`\n\n`)
    const paragraphs = result.transcript!.split(`\n\n`)
    expect(paragraphs.length).toBeGreaterThanOrEqual(2)
    expect(paragraphs[0]).toContain(`Sentence number 1`)
    expect(paragraphs[paragraphs.length - 1]).toContain(`Sentence number 8`)
  })

  it(`returns null transcript and null duration for empty or header-only VTT`, () => {
    expect(parseWebVttTranscript(``)).toEqual({ transcript: null, durationSeconds: null })
    expect(parseWebVttTranscript(`WEBVTT\n\nNOTE only a note\n`)).toEqual({
      transcript: null,
      durationSeconds: null,
    })
  })

  it(`ignores malformed timestamps and sub-second durations`, () => {
    const vtt = [
      `WEBVTT`,
      ``,
      `bad --> line`,
      `Still keep text.`,
      ``,
      `00:00:00.100 --> 00:00:00.400`,
      `Short cue.`,
    ].join(`\n`)
    expect(parseWebVttTranscript(vtt)).toEqual({
      transcript: `Still keep text. Short cue.`,
      durationSeconds: null,
    })
  })

  it(`handles HH:MM:SS.mmm hours in duration calculation`, () => {
    const vtt = `WEBVTT\n\n01:02:03.600 --> 01:02:05.700\nLate line.`
    expect(parseWebVttTranscript(vtt)).toEqual({
      transcript: `Late line.`,
      durationSeconds: 3726,
    })
  })

  it(`caps transcript length at 100,000 characters`, () => {
    const longCue = `a`.repeat(60_000)
    const vtt = [
      `WEBVTT`,
      ``,
      `00:00:00.000 --> 00:00:10.000`,
      longCue,
      ``,
      `00:00:10.000 --> 00:00:20.000`,
      `b`.repeat(60_000),
    ].join(`\n`)
    const result = parseWebVttTranscript(vtt)
    expect(result.transcript!.length).toBeLessThanOrEqual(100_000)
    expect(result.durationSeconds).toBe(20)
  })

  it(`strips closed tags without swallowing unclosed angle brackets or backtracking`, () => {
    const start = performance.now()
    const unclosed = `<`.repeat(40_000)
    const result = parseWebVttTranscript(
      `WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n${unclosed}\n\n00:00:05.000 --> 00:00:08.000\na < b <b>hi</b>`,
    )
    const elapsedMs = performance.now() - start
    expect(elapsedMs).toBeLessThan(100)
    expect(result.transcript).toBe(`${unclosed} a < b hi`)
    expect(result.durationSeconds).toBe(8)
  })
})

describe(`cutDurationSeconds`, () => {
  it(`sums valid keeps ranges and rounds to nearest second`, () => {
    expect(cutDurationSeconds({
      keeps: [{ start: 0, end: 10.4 }, { start: 15, end: 20.2 }],
    })).toBe(16)
  })

  it(`ignores invalid ranges and returns null when empty or below 1 second`, () => {
    expect(cutDurationSeconds(null)).toBeNull()
    expect(cutDurationSeconds({})).toBeNull()
    expect(cutDurationSeconds({ keeps: [] })).toBeNull()
    expect(cutDurationSeconds({
      keeps: [
        { start: 5, end: 5 },
        { start: 10, end: 8 },
        { start: Number.NaN, end: 12 },
        { start: 0, end: Number.POSITIVE_INFINITY },
        null,
      ],
    })).toBeNull()
    expect(cutDurationSeconds({ keeps: [{ start: 0, end: 0.4 }] })).toBeNull()
  })
})

describe(`isoVideoDuration`, () => {
  it(`formats seconds, minutes and hours as ISO 8601 duration`, () => {
    expect(isoVideoDuration(45)).toBe(`PT45S`)
    expect(isoVideoDuration(60)).toBe(`PT1M`)
    expect(isoVideoDuration(312)).toBe(`PT5M12S`)
    expect(isoVideoDuration(3600)).toBe(`PT1H`)
    expect(isoVideoDuration(3723)).toBe(`PT1H2M3S`)
    expect(isoVideoDuration(3605)).toBe(`PT1H5S`)
    expect(isoVideoDuration(0)).toBe(`PT0S`)
  })
})
