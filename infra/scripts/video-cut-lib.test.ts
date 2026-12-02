/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  applyArgs,
  assertSlug,
  blurArgs,
  buildCues,
  buildKdenlive,
  descriptionDraft,
  editBrief,
  type EditList,
  type Energy,
  energyArgs,
  formatTimestamp,
  keepRanges,
  loudnessFilter,
  MAX_CUTS,
  MAX_ENERGY_CHARS,
  MAX_LAYOUT_CHARS,
  MAX_REPLY_CHARS,
  MAX_WHISPER_CHARS,
  measureArgs,
  mergeRanges,
  parseArgs,
  parseClaudeReply,
  parseEnergy,
  parseLayout,
  parseLoudnorm,
  parseProbe,
  parseWhisperJson,
  RETAKE_MAX_WORDS,
  retakeCandidates,
  sharpestTime,
  shortFrame,
  silenceCuts,
  snapBoundary,
  snapKeeps,
  thumbArgs,
  thumbAss,
  thumbnailTimes,
  thumbWindow,
  titleOptions,
  toAss,
  toCutTime,
  toSrt,
  transcriptDraft,
  trimConcatGraph,
  validateEditList,
  type Word,
} from "./video-cut-lib.ts"

const tok = (text: string, from: number, to: number) => ({ text, offsets: { from, to } })

Deno.test("parseWhisperJson joins punctuation tokens to their word and skips special tokens", () => {
  const json = JSON.stringify({
    transcription: [{
      text: ` Hello, world.`,
      offsets: { from: 0, to: 1500 },
      tokens: [
        tok(`[_BEG_]`, 0, 0),
        tok(` Hello`, 100, 600),
        tok(`,`, 600, 650),
        tok(` world`, 700, 1200),
        tok(`.`, 1200, 1250),
        tok(`[_TT_75]`, 1500, 1500),
      ],
    }],
  })
  const { words, segments } = parseWhisperJson(json)
  expect(words).toEqual([
    { start: 0.1, end: 0.65, text: `Hello,` },
    { start: 0.7, end: 1.25, text: `world.` },
  ])
  expect(segments).toEqual([{ n: 1, start: 0, end: 1.5, text: `Hello, world.` }])
})

Deno.test("parseWhisperJson spreads a segment without tokens evenly over its time", () => {
  const { words } = parseWhisperJson(
    JSON.stringify({ transcription: [{ text: ` one two`, offsets: { from: 1000, to: 3000 } }] }),
  )
  expect(words).toEqual([{ start: 1, end: 2, text: `one` }, { start: 2, end: 3, text: `two` }])
})

Deno.test("parseWhisperJson says to use --output-json-full when there is no transcription", () => {
  expect(() => parseWhisperJson(`{"result":{}}`)).toThrow(`--output-json-full`)
  expect(() => parseWhisperJson(`null`)).toThrow(`--output-json-full`)
  expect(() => parseWhisperJson(`not json`)).toThrow(`not valid JSON`)
  expect(() => parseWhisperJson(`{"transcription":[]}`)).toThrow(`holds no words`)
})

Deno.test("parseWhisperJson skips malformed segments and tokens instead of crashing", () => {
  const json = JSON.stringify({
    transcription: [
      null,
      { text: 5, offsets: `x`, tokens: [null, { text: 3 }] },
      { text: ` ok`, offsets: { from: `a`, to: 500 }, tokens: [tok(` ok`, 0, 500)] },
    ],
  })
  expect(parseWhisperJson(json).words).toEqual([{ start: 0, end: 0.5, text: `ok` }])
})

Deno.test("parseWhisperJson refuses a file over the size limit before parsing it", () => {
  const huge = { length: MAX_WHISPER_CHARS + 1 } as unknown as string
  expect(() => parseWhisperJson(huge)).toThrow(`over the ${MAX_WHISPER_CHARS} limit`)
})

const words: Word[] = [
  { start: 0.1, end: 0.5, text: `a` },
  { start: 0.6, end: 1.0, text: `b` },
  { start: 3.0, end: 3.4, text: `c` },
]

Deno.test("silenceCuts cuts only gaps longer than the threshold and keeps 0.2 s each side", () => {
  expect(silenceCuts(words, 3.5, 0.8)).toEqual([{ start: 1.2, end: 2.8, reason: `silence` }])
  expect(silenceCuts(words, 3.5, 2.5)).toEqual([])
})

Deno.test("silenceCuts keeps a gap of the threshold or shorter", () => {
  const close: Word[] = [
    { start: 0, end: 0.5, text: `a` },
    { start: 1.1, end: 1.4, text: `b` }, // 0.6 s gap
    { start: 2.2, end: 2.7, text: `c` }, // 0.8 s gap, the threshold (0.8000…3 in floating point)
    { start: 3.5, end: 3.9, text: `d` }, // 0.8 s gap, the threshold (0.7999…8 in floating point)
  ]
  expect(silenceCuts(close, 3.9)).toEqual([])
})

Deno.test("silenceCuts cuts a long lead-in and a long tail", () => {
  expect(silenceCuts([{ start: 2, end: 3, text: `x` }], 10, 0.8)).toEqual([
    { start: 0, end: 1.8, reason: `silence` },
    { start: 3.2, end: 10, reason: `silence` },
  ])
})

Deno.test("keepRanges returns what the merged cuts leave inside the window", () => {
  const cuts = [{ start: 2, end: 4 }, { start: 3, end: 5 }, { start: 8, end: 9 }]
  expect(mergeRanges(cuts)).toEqual([{ start: 2, end: 5 }, { start: 8, end: 9 }])
  expect(keepRanges(cuts, 0, 10)).toEqual([
    { start: 0, end: 2 },
    { start: 5, end: 8 },
    { start: 9, end: 10 },
  ])
  expect(keepRanges(cuts, 3, 8.5)).toEqual([{ start: 5, end: 8 }])
})

Deno.test("toCutTime shifts a time by the cuts before it and moves a cut time to the next kept one", () => {
  const keeps = [{ start: 0, end: 2 }, { start: 5, end: 8 }]
  expect(toCutTime(1, keeps)).toBe(1)
  expect(toCutTime(6, keeps)).toBe(3)
  expect(toCutTime(3, keeps)).toBe(2)
})

const goodList = {
  cuts: [{ start: 5, end: 6, reason: `filler` }, { start: 20, end: 22, reason: `retake` }],
  chapters: [{ start: 0, title: `Start` }, { start: 40, title: `Later` }],
  shorts: [{ start: 10, end: 50, title: `A` }],
}
type Loose = Record<string, unknown>
const clone = () =>
  structuredClone(goodList) as unknown as {
    cuts: Loose[]
    chapters: Loose[]
    shorts: Loose[]
    titles?: unknown
    description?: unknown
  }

Deno.test("validateEditList accepts a well-formed list with one Short", () => {
  expect(validateEditList(goodList, 100).shorts.length).toBe(1)
})

Deno.test("validateEditList refuses two Shorts and none", () => {
  const two = clone()
  two.shorts.push({ start: 60, end: 95, title: `B` })
  expect(() => validateEditList(two, 100)).toThrow(`"shorts" needs exactly 1, got 2`)
  const none = clone()
  none.shorts = []
  expect(() => validateEditList(none, 100)).toThrow(`"shorts" needs exactly 1, got 0`)
})

Deno.test("validateEditList names an overlapping cut by its range", () => {
  const list = clone()
  list.cuts[1] = { start: 5.5, end: 8, reason: `filler` }
  expect(() => validateEditList(list, 100)).toThrow(
    `cuts[1] 5.5–8 s: overlaps with the range before it (5–6 s)`,
  )
})

Deno.test("validateEditList names a cut that is out of order", () => {
  const list = clone()
  list.cuts = [{ start: 20, end: 22, reason: `retake` }, { start: 5, end: 6, reason: `filler` }]
  expect(() => validateEditList(list, 100)).toThrow(`cuts[1] 5–6 s: out of order`)
})

Deno.test("validateEditList names a range outside the media and one that ends before it starts", () => {
  const list = clone()
  list.cuts = [{ start: 90, end: 120, reason: `filler` }]
  expect(() => validateEditList(list, 100)).toThrow(`cuts[0] 90–120 s: outside the media`)
  list.cuts = [{ start: 9, end: 8, reason: `filler` }]
  expect(() => validateEditList(list, 100)).toThrow(`cuts[0] 9–8 s: ends before it starts`)
})

Deno.test("validateEditList rejects a reason outside the four allowed", () => {
  const list = clone()
  list.cuts[0].reason = `boring`
  expect(() => validateEditList(list, 100)).toThrow(`cuts[0]: reason must be one of`)
})

Deno.test("validateEditList measures the Short after the cuts, silences included", () => {
  const list = clone()
  // 10–50 is 40 s; the 20–22 retake leaves 38. A silence cut over 25–58 leaves 13 s.
  expect(validateEditList(list, 100).shorts[0].end).toBe(50)
  expect(() => validateEditList(list, 100, [{ start: 25, end: 58 }])).toThrow(
    `shorts[0] 10–50 s: 13 s after the cuts, must be 30–55 s`,
  )
  list.shorts[0] = { start: 20, end: 99, title: `B` }
  expect(() => validateEditList(list, 100)).toThrow(`shorts[0] 20–99 s`)
})

Deno.test("validateEditList needs a first chapter at 0", () => {
  const list = clone()
  list.chapters[0].start = 3
  expect(() => validateEditList(list, 100)).toThrow(`chapters[0] at 3 s: the first chapter`)
})

Deno.test("validateEditList keeps three titles and a description, and refuses malformed ones", () => {
  const list = clone()
  list.titles = [`One`, `Two`, `Three`]
  list.description = `What it shows.`
  const valid = validateEditList(list, 100)
  expect(valid.titles).toEqual([`One`, `Two`, `Three`])
  expect(valid.description).toBe(`What it shows.`)
  list.titles = [`One`, ``]
  list.description = 5
  expect(() => validateEditList(list, 100)).toThrow(
    `"titles", when given, must be 3 non-empty strings`,
  )
  expect(() => validateEditList(list, 100)).toThrow(
    `"description", when given, must be a non-empty string`,
  )
})

Deno.test("validateEditList refuses more cuts than the limit without checking each", () => {
  const list = clone()
  list.cuts = Array.from(
    { length: MAX_CUTS + 1 },
    (_, i) => ({ start: i / 100, end: i / 100 + 0.005, reason: `filler` }),
  )
  expect(() => validateEditList(list, 100)).toThrow(
    `"cuts" holds ${MAX_CUTS + 1} ranges, more than ${MAX_CUTS}`,
  )
})

Deno.test("validateEditList reports a non-object as missing lists", () => {
  expect(() => validateEditList(`nope`, 100)).toThrow(`"cuts" must be a list`)
})

Deno.test("parseClaudeReply reads a bare object, a fenced block and an object amid prose", () => {
  expect(parseClaudeReply(`{"a":1}`)).toEqual({ a: 1 })
  expect(parseClaudeReply('Here it is:\n```json\n{"a":2}\n```\nDone.')).toEqual({ a: 2 })
  expect(parseClaudeReply(`Sure. {"a":{"b":3}} Hope it helps.`)).toEqual({ a: { b: 3 } })
})

Deno.test("parseClaudeReply fails on a reply with no JSON, broken JSON or too many characters", () => {
  expect(() => parseClaudeReply(`I cannot do that.`)).toThrow(`holds no JSON object`)
  expect(() => parseClaudeReply(`{"a":`)).toThrow(`holds no JSON object`)
  expect(() => parseClaudeReply(`{"a": nope}`)).toThrow(`not valid JSON`)
  expect(() => parseClaudeReply(`x`.repeat(MAX_REPLY_CHARS + 1))).toThrow(
    `over the ${MAX_REPLY_CHARS} limit`,
  )
})

Deno.test("loudnessFilter measures in the first pass and applies a linear gain from it in the second", () => {
  const measured = {
    input_i: `-23.5`,
    input_tp: `-4.2`,
    input_lra: `3.1`,
    input_thresh: `-34.0`,
    target_offset: `0.4`,
  }
  expect(loudnessFilter(false)).toBe(`loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json`)
  expect(loudnessFilter(false, measured)).toBe(
    `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=-23.5:measured_TP=-4.2:measured_LRA=3.1:measured_thresh=-34.0:offset=0.4:linear=true:print_format=summary`,
  )
  expect(loudnessFilter(true)).toMatch(/^afftdn,loudnorm=/)
  expect(loudnessFilter(true, measured)).toMatch(/^afftdn,loudnorm=.*linear=true/)
})

Deno.test("the loudness passes measure the audio alone and copy the video when applying", () => {
  const measure = measureArgs(`long.render.mp4`, false)
  expect(measure.slice(-4)).toEqual([`-vn`, `-f`, `null`, `-`])
  expect(measure).not.toContain(`error`)
  const m = {
    input_i: `-20`,
    input_tp: `-3`,
    input_lra: `2`,
    input_thresh: `-30`,
    target_offset: `0`,
  }
  const apply = applyArgs(`long.render.mp4`, `long.mp4`, false, m)
  expect(apply.join(` `)).toContain(`-c:v copy`)
  expect(apply.join(` `)).toContain(`linear=true`)
  expect(apply.at(-1)).toBe(`long.mp4`)
})

Deno.test("parseLoudnorm reads the last JSON block of ffmpeg's log", () => {
  const log =
    `[Parsed_loudnorm_0 @ 0x1] \n{\n\t"input_i" : "-21.03",\n\t"input_tp" : "-17.99",\n\t` +
    `"input_lra" : "0.00",\n\t"input_thresh" : "-31.03",\n\t"output_i" : "-14.0",\n\t` +
    `"normalization_type" : "dynamic",\n\t"target_offset" : "0.01"\n}\n`
  expect(parseLoudnorm(`noise {x} ${log}`)).toEqual({
    input_i: `-21.03`,
    input_tp: `-17.99`,
    input_lra: `0.00`,
    input_thresh: `-31.03`,
    target_offset: `0.01`,
  })
})

Deno.test("parseLoudnorm fails on a log without a measure, a missing number and silent audio", () => {
  expect(() => parseLoudnorm(`error: no audio`)).toThrow(`printed no measurement`)
  expect(() => parseLoudnorm(`{"input_i": "-20"}`)).toThrow(`no number for input_tp`)
  const silent =
    `{"input_i":"-inf","input_tp":"-inf","input_lra":"0","input_thresh":"-70","target_offset":"0"}`
  expect(() => parseLoudnorm(silent)).toThrow(`The audio is silent`)
})

Deno.test("parseProbe reads length, frame size, rate and audio, and fails without video", () => {
  const json = JSON.stringify({
    format: { duration: `101.3` },
    streams: [{ codec_type: `video`, width: 1920, height: 1080, r_frame_rate: `30000/1001` }, {
      codec_type: `audio`,
    }],
  })
  expect(parseProbe(json, `a.mkv`)).toEqual({
    seconds: 101.3,
    width: 1920,
    height: 1080,
    fpsNum: 30000,
    fpsDen: 1001,
    hasAudio: true,
  })
  expect(() => parseProbe(`{"streams":[]}`, `a.mkv`)).toThrow(`"a.mkv" has no video stream`)
  expect(() => parseProbe(`oops`, `a.mkv`)).toThrow(`ffprobe printed no JSON`)
})

Deno.test("buildCues drops words in cuts, shifts the rest onto the cut timeline and splits at sentence ends", () => {
  const w: Word[] = [
    { start: 0, end: 0.4, text: `one` },
    { start: 0.5, end: 0.9, text: `two` },
    { start: 1.0, end: 1.4, text: `three.` },
    { start: 1.5, end: 1.9, text: `cut` },
    { start: 5.0, end: 5.4, text: `four` },
  ]
  const cues = buildCues(w, [{ start: 0, end: 1.5 }, { start: 5, end: 6 }], {
    maxWords: 12,
    maxChars: 42,
  })
  expect(cues).toEqual([
    { start: 0, end: 1.4, text: `one two three.` },
    { start: 1.5, end: 1.9, text: `four` },
  ])
  expect(toSrt(cues)).toBe(
    `1\n00:00:00,000 --> 00:00:01,400\none two three.\n\n2\n00:00:01,500 --> 00:00:01,900\nfour\n`,
  )
})

Deno.test("buildCues keeps phone captions to the word and character limits", () => {
  const w: Word[] = Array.from(
    { length: 9 },
    (_, i) => ({ start: i * 0.5, end: i * 0.5 + 0.4, text: `word${i}` }),
  )
  const cues = buildCues(w, [{ start: 0, end: 10 }], { maxWords: 4, maxChars: 24 })
  expect(cues.map((c) => c.text)).toEqual([
    `word0 word1 word2 word3`,
    `word4 word5 word6 word7`,
    `word8`,
  ])
})

Deno.test("toAss sizes the caption in pixels of the video frame and strips override braces", () => {
  const ass = toAss([{ start: 1.5, end: 62.25, text: `hi {there}` }], {
    width: 1080,
    height: 1920,
    fontSize: 64,
    marginBottom: 420,
    marginSide: 60,
  })
  expect(ass).toContain(`PlayResX: 1080\nPlayResY: 1920`)
  expect(ass).toContain(`Style: Default,DejaVu Sans,64,`)
  expect(ass).toContain(`,2,60,60,420,1`)
  expect(ass).toContain(`Dialogue: 0,0:00:01.50,0:01:02.25,Default,,0,0,0,,hi there`)
})

Deno.test("trimConcatGraph trims every kept range and joins them", () => {
  const graph = trimConcatGraph([{ start: 0, end: 2 }, { start: 5, end: 8 }], true, `crop=1:1`)
  expect(graph).toContain(`[0:v]trim=start=5:end=8,setpts=PTS-STARTPTS[v1]`)
  expect(graph).toContain(
    `[0:a]atrim=start=5:end=8,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=2.98:d=0.02[a1]`,
  )
  expect(graph).toContain(`[v0][a0][v1][a1]concat=n=2:v=1:a=1[vc][a]`)
  expect(graph).toContain(`[vc]crop=1:1[v]`)
  expect(trimConcatGraph([{ start: 0, end: 2 }], false)).toContain(
    `[v0]concat=n=1:v=1:a=0[vc];\n[vc]null[v]`,
  )
})

Deno.test("trimConcatGraph fades every kept range's audio in and out, at most over half its length", () => {
  const graph = trimConcatGraph([{ start: 0, end: 2 }, { start: 5, end: 5.03 }], true)
  expect(graph).toContain(`afade=t=in:d=0.02,afade=t=out:st=1.98:d=0.02[a0]`)
  expect(graph).toContain(`afade=t=in:d=0.015,afade=t=out:st=0.015:d=0.015[a1]`)
})

Deno.test("buildKdenlive writes the kept ranges as frame entries on a video and an audio track, plus guides", () => {
  const xml = buildKdenlive({
    title: `demo & <co>`,
    mediaPath: `/tmp/a b.mp4`,
    width: 1920,
    height: 1080,
    fpsNum: 25,
    fpsDen: 1,
    mediaSeconds: 100,
    keeps: [{ start: 0, end: 5 }, { start: 6, end: 20 }, { start: 22, end: 100 }],
    chapters: [{ start: 0, title: `Intro "x"` }, { start: 4.4, title: `Next` }],
  })
  expect(xml.startsWith(`<?xml version="1.0" encoding="utf-8"?>\n<mlt `)).toBe(true)
  // Well formed: every opening tag is closed in order.
  const stack: string[] = []
  for (const m of xml.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    if (m[3] === `/` || m[2] === `xml`) continue
    if (m[1] === `/`) expect(stack.pop()).toBe(m[2])
    else stack.push(m[2])
  }
  expect(stack).toEqual([])
  expect(xml).toContain(`title="demo &amp; &lt;co&gt;"`)
  expect(xml).toContain(`<property name="resource">/tmp/a b.mp4</property>`)
  for (const track of [`producer_v`, `producer_a`]) {
    const entries = [
      ...xml.matchAll(new RegExp(`<entry producer="${track}" in="(\\d+)" out="(\\d+)"/>`, `g`)),
    ]
    expect(entries.map((e) => [e[1], e[2]])).toEqual([[`0`, `124`], [`150`, `499`], [
      `550`,
      `2499`,
    ]])
  }
  // Cut length: 125 + 350 + 1950 frames.
  expect(xml).toContain(`<tractor id="tractor_main" in="0" out="2424">`)
  const guides = xml.match(/docproperties\.guides">([^<]*)</)![1].replaceAll(`&quot;`, `"`)
  expect(JSON.parse(guides)).toEqual([
    { comment: `Intro "x"`, pos: 0, type: 0 },
    { comment: `Next`, pos: 110, type: 0 },
  ])
})

Deno.test("editBrief lists numbered segments, asks for one Short, titles and a description, and JSON only", () => {
  const brief = editBrief(
    [{ n: 1, start: 0, end: 4.5, text: `Hello there.` }, { n: 2, start: 5, end: 9, text: `Next.` }],
    [{ start: 1, end: 2, reason: `silence` }],
    120,
  )
  expect(brief).toContain(`[1] 0.0–4.5 s  Hello there.`)
  expect(brief).toContain(`[2] 5.0–9.0 s  Next.`)
  for (const reason of [`filler`, `retake`, `off-topic`]) expect(brief).toContain(`\`${reason}\``)
  expect(brief).toContain(`exactly 1 self-contained moment`)
  expect(brief).toContain(`30–55 s`)
  expect(brief).toContain(`\`titles\`: 3 title options`)
  expect(brief).toContain(`\`description\``)
  expect(brief).toContain(`one JSON object`)
  expect(brief).toContain(`## Retake candidates`)
  expect(brief).toContain(`None found: no neighbouring segments share most of their words.`)
})

Deno.test("editBrief says to keep the last complete try and lists each retake candidate with its times", () => {
  const first = { n: 3, start: 10, end: 12.5, text: `This is how the cat` }
  const second = { n: 4, start: 13, end: 16, text: `This is how the cut works.` }
  const brief = editBrief([first, second], [], 60, [{ first, second, similarity: 0.8 }])
  expect(brief).toContain(
    `Keep the last\ncomplete try and cut every earlier one, reason \`retake\``,
  )
  expect(brief).toContain(`- [3] 10.0–12.5 s and [4] 13.0–16.0 s: 80% of the words match`)
  expect(brief).not.toContain(`None found`)
})

const seg = (n: number, text: string) => ({ n, start: n * 10, end: n * 10 + 5, text })

Deno.test("retakeCandidates finds a sentence said again, ignoring case and punctuation", () => {
  const found = retakeCandidates([
    seg(1, `So, here we go.`),
    seg(2, `The cut keeps the last try.`),
    seg(3, `the cut keeps the LAST try!`),
  ])
  expect(found.map((r) => [r.first.n, r.second.n, r.similarity])).toEqual([[2, 3, 1]])
})

Deno.test("retakeCandidates counts a fumbled first try that is a prefix of the next", () => {
  const found = retakeCandidates([seg(1, `This is how`), seg(2, `This is how the cut works.`)])
  expect(found.map((r) => [r.first.n, r.second.n, r.similarity])).toEqual([[1, 2, 1]])
})

Deno.test("retakeCandidates looks two segments ahead, not three", () => {
  const line = `the cut keeps the last try`
  const twoAhead = retakeCandidates([seg(1, line), seg(2, `um`), seg(3, line)])
  expect(twoAhead.map((r) => [r.first.n, r.second.n])).toEqual([[1, 3]])
  const threeAhead = retakeCandidates([seg(1, line), seg(2, `a`), seg(3, `b`), seg(4, line)])
  expect(threeAhead).toEqual([])
})

Deno.test("retakeCandidates needs 60% of the shorter segment's words and at least three words", () => {
  // 3 of 5 words in order: 60%, a candidate; 2 of 5: 40%, not one.
  expect(retakeCandidates([seg(1, `a b c d e`), seg(2, `a x c y e`)]).length).toBe(1)
  expect(retakeCandidates([seg(1, `a b c d e`), seg(2, `a x y z e`)]).length).toBe(0)
  // Two words that match fully are too few to call a retake.
  expect(retakeCandidates([seg(1, `yes, right`), seg(2, `yes, right.`)]).length).toBe(0)
})

Deno.test("retakeCandidates compares only the first 100 words of a long segment, so it stays fast", () => {
  const words = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`)
  // The two segments differ in their first 100 words and match in the next 9,900.
  const a = [...words(`a`, RETAKE_MAX_WORDS), ...words(`s`, 9_900)].join(` `)
  const b = [...words(`b`, RETAKE_MAX_WORDS), ...words(`s`, 9_900)].join(` `)
  const started = performance.now()
  expect(retakeCandidates([seg(1, a), seg(2, b), seg(3, a)]).map((r) => [r.first.n, r.second.n]))
    .toEqual([[1, 3]])
  expect(performance.now() - started).toBeLessThan(1000)
})

const ENERGY_TEXT = `frame:0    pts:0       pts_time:0
lavfi.astats.Overall.RMS_level=-inf
frame:1    pts:160     pts_time:0.01
lavfi.astats.Overall.RMS_level=-42.5
frame:2    pts:320     pts_time:0.02
lavfi.astats.Overall.RMS_level=nan
frame:3    pts:480     pts_time:0.03
lavfi.astats.Overall.RMS_level=-20
`

Deno.test("parseEnergy reads each frame's time and RMS level, -inf as silence, and skips a level that is no number", () => {
  const energy = parseEnergy(ENERGY_TEXT)
  expect([...energy.times]).toEqual([0, 0.01, 0.03])
  expect([...energy.levels]).toEqual([-Infinity, -42.5, -20])
  expect(parseEnergy(``).times.length).toBe(0)
})

Deno.test("parseEnergy refuses a file over the size limit before parsing it", () => {
  expect(() => parseEnergy(`x`.repeat(MAX_ENERGY_CHARS + 1))).toThrow(`over the`)
})

Deno.test("energyArgs measures one RMS level per 10 ms frame of 16 kHz mono audio into a file", () => {
  expect(energyArgs(`raw.mkv`, `energy.txt`)).toEqual([
    `-i`,
    `raw.mkv`,
    `-vn`,
    `-af`,
    `aresample=16000,aformat=channel_layouts=mono,asetnsamples=n=160:p=0,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=energy.txt`,
    `-f`,
    `null`,
    `-`,
  ])
})

/** Energy frames from `start`, 10 ms apart, with the given levels. */
const frames = (start: number, levels: number[]): Energy => ({
  times: Float64Array.from(levels, (_, i) => Math.round((start + i * 0.01) * 1000) / 1000),
  levels: Float64Array.from(levels),
})

/** Two words, 1–2 s and 3–4 s, with a 1 s gap between them. */
const GAP_WORDS: Word[] = [{ start: 1, end: 2, text: `one` }, { start: 3, end: 4, text: `two` }]

Deno.test("snapBoundary moves a cut inside a gap to the quietest frame near it", () => {
  // Frames 2.40–2.69; the quietest starts at 2.55, so the cut lands on its middle.
  const levels = Array.from({ length: 30 }, (_, i) => (i === 15 ? -70 : -40))
  expect(snapBoundary(2.5, GAP_WORDS, frames(2.4, levels), 10)).toBe(2.555)
})

Deno.test("snapBoundary breaks a tie between equally quiet frames by the one nearest the cut", () => {
  const levels = Array.from({ length: 30 }, (_, i) => (i === 3 || i === 12 || i === 25 ? -70 : -40))
  // Quiet frames start at 2.43, 2.52 and 2.65; 2.525 is nearest 2.5.
  expect(snapBoundary(2.5, GAP_WORDS, frames(2.4, levels), 10)).toBe(2.525)
})

Deno.test("snapBoundary moves a cut inside a word into the gap after it when the word's end is nearer", () => {
  const silent = frames(1.5, Array(300).fill(-50))
  // 1.8 is inside 1–2 s, nearer its end; the frame at 2.00 is the nearest whole one in the gap.
  expect(snapBoundary(1.8, GAP_WORDS, silent, 10)).toBe(2.005)
})

Deno.test("snapBoundary moves a cut inside a word into the gap before it when the word's start is nearer", () => {
  const silent = frames(2.5, Array(300).fill(-50))
  expect(snapBoundary(3.2, GAP_WORDS, silent, 10)).toBe(2.995)
})

Deno.test("snapBoundary keeps a cut between touching words at the touching point without energy data", () => {
  const touching: Word[] = [{ start: 1, end: 2, text: `a` }, { start: 2, end: 3, text: `b` }]
  expect(snapBoundary(2, touching, undefined, 10)).toBe(2)
  // Inside the second word, nearer its start: the gap before it is the touching point too.
  expect(snapBoundary(2.3, touching, undefined, 10)).toBe(2)
})

Deno.test("snapBoundary between touching words takes the quietest frame near them, trusting the audio over the word times", () => {
  const touching: Word[] = [{ start: 1, end: 2, text: `a` }, { start: 2, end: 3, text: `b` }]
  // Whisper says the words touch at 2.0; the audio is quietest at 2.03–2.04, inside "b".
  const levels = Array.from({ length: 150 }, (_, i) => (i === 53 ? -70 : -30))
  expect(snapBoundary(2, touching, frames(1.5, levels), 10)).toBe(2.035)
  expect(snapBoundary(2.3, touching, frames(1.5, levels), 10)).toBe(2.035)
  // It never looks past the middle of a word around the cut: with short words 1.9–2.0 and
  // 2.0–2.06, only 1.95–2.03 is searched, so the quieter frame at 2.05 is not taken.
  const short: Word[] = [
    { start: 1.9, end: 2, text: `a` },
    { start: 2, end: 2.06, text: `b` },
    { start: 2.06, end: 3, text: `c` },
  ]
  const levels2 = Array.from({ length: 150 }, (_, i) => (i === 55 ? -90 : i === 46 ? -70 : -30))
  expect(snapBoundary(2, short, frames(1.5, levels2), 10)).toBe(1.965)
})

Deno.test("snapBoundary without energy data takes the middle of the gap, within 0.1 s of the cut", () => {
  expect(snapBoundary(2.5, GAP_WORDS, undefined, 10)).toBe(2.5)
  // A gap narrower than the reach: its middle.
  const narrow: Word[] = [{ start: 1, end: 2, text: `a` }, { start: 2.06, end: 3, text: `b` }]
  expect(snapBoundary(2.01, narrow, undefined, 10)).toBe(2.03)
  // Inside a word: the middle of the 0.1 s next to its nearer edge.
  expect(snapBoundary(1.8, GAP_WORDS, undefined, 10)).toBe(2.05)
})

Deno.test("snapBoundary snaps by word times when the energy data has no whole frame near the cut", () => {
  const narrow: Word[] = [{ start: 1, end: 2, text: `a` }, { start: 2.006, end: 3, text: `b` }]
  // The energy ends at 1.5 s, before the window 1.902–2.102 around the cut.
  expect(snapBoundary(2.002, narrow, frames(1, Array(50).fill(-90)), 10)).toBe(2.003)
})

Deno.test("snapBoundary stays within 0.1 s of a silence cut, so the quiet kept around it stays", () => {
  // The gap's quietest frames start at 2.05 and 2.90, but only 2.10–2.30 is searched from 2.2.
  const levels = Array.from(
    { length: 100 },
    (_, i) => (i === 5 || i === 90 ? -90 : i === 11 ? -60 : -40),
  )
  expect(snapBoundary(2.2, GAP_WORDS, frames(2, levels), 10)).toBe(2.115)
})

Deno.test("snapKeeps leaves the media's start and end alone and moves every other boundary", () => {
  const keeps = snapKeeps(
    [{ start: 0, end: 1.8 }, { start: 3.2, end: 10 }],
    GAP_WORDS,
    undefined,
    10,
  )
  expect(keeps).toEqual([{ start: 0, end: 2.05 }, { start: 2.95, end: 10 }])
})

Deno.test("snapKeeps re-merges ranges whose boundaries snap past each other and drops tiny ones", () => {
  // The cut 3.2–3.25 is inside the word "two", near its start: both sides move to 2.95 and meet.
  expect(snapKeeps([{ start: 0, end: 3.2 }, { start: 3.25, end: 10 }], GAP_WORDS, undefined, 10))
    .toEqual([{ start: 0, end: 10 }])
  // A kept sliver 2.5–2.55 inside the gap stays under 0.1 s and is dropped.
  const keeps = snapKeeps(
    [{ start: 0, end: 1 }, { start: 2.5, end: 2.55 }, { start: 3, end: 10 }],
    GAP_WORDS,
    undefined,
    10,
  )
  expect(keeps).toEqual([{ start: 0, end: 0.95 }, { start: 2.95, end: 10 }])
})

Deno.test("assertSlug rejects a slug that names another folder", () => {
  for (const bad of [``, `../x`, `a/b`, `a\\b`, `..`, `x..y`]) {
    expect(() => assertSlug(bad)).toThrow(`must be one plain name`)
  }
  assertSlug(`my-video-2`)
})

Deno.test("parseArgs reads the recording, the slug and every option", () => {
  expect(parseArgs([`raw.mkv`, `demo`])).toEqual({
    recording: `raw.mkv`,
    slug: `demo`,
    claude: true,
    denoise: false,
    minSilence: 0.8,
  })
  expect(
    parseArgs([
      `raw.mkv`,
      `demo`,
      `--out`,
      `/tmp/x`,
      `--layout`,
      `obs.json`,
      `--no-claude`,
      `--denoise`,
      `--min-silence`,
      `1.5`,
    ]),
  )
    .toEqual({
      recording: `raw.mkv`,
      slug: `demo`,
      out: `/tmp/x`,
      layout: `obs.json`,
      claude: false,
      denoise: true,
      minSilence: 1.5,
    })
})

Deno.test("parseArgs refuses a missing slug, an unknown option, a short silence and a bad slug", () => {
  expect(() => parseArgs([`raw.mkv`])).toThrow(`Usage: deno task video:cut`)
  expect(() => parseArgs([`raw.mkv`, `demo`, `--burn`])).toThrow(`Unknown option "--burn"`)
  expect(() => parseArgs([`raw.mkv`, `demo`, `--min-silence`, `0.1`])).toThrow(
    `at least 0.3 seconds`,
  )
  expect(() => parseArgs([`raw.mkv`, `demo`, `--min-silence`])).toThrow(`at least 0.3 seconds`)
  expect(() => parseArgs([`raw.mkv`, `demo`, `--out`])).toThrow(`--out needs a directory`)
  expect(() => parseArgs([`raw.mkv`, `demo`, `--layout`])).toThrow(`--layout needs a file`)
  expect(() => parseArgs([`raw.mkv`, `../up`])).toThrow(`must be one plain name`)
})

const LAYOUT = {
  screen: { x: 0, y: 0, width: 1440, height: 1080 },
  face: { x: 1440, y: 600, width: 480, height: 480 },
}
const layoutOf = (value: unknown) => parseLayout(JSON.stringify(value), `obs.json`, 1920, 1080)

Deno.test("parseLayout reads both rectangles, up to the recording's edges", () => {
  expect(layoutOf(LAYOUT)).toEqual(LAYOUT)
  const edge = { ...LAYOUT, face: { x: 1919, y: 1079, width: 1, height: 1 } }
  expect(layoutOf(edge)).toEqual(edge)
})

Deno.test("parseLayout refuses a rectangle outside the recording, naming it", () => {
  expect(() => layoutOf({ ...LAYOUT, face: { ...LAYOUT.face, x: 1441 } })).toThrow(
    `The layout "obs.json": the face rectangle (480x480 at 1441,600) does not lie inside the 1920x1080 recording.`,
  )
  expect(() => layoutOf({ ...LAYOUT, screen: { ...LAYOUT.screen, height: 1081 } })).toThrow(
    `the screen rectangle (1440x1081 at 0,0)`,
  )
  // Huge numbers are integers too; the recording's size stops them.
  expect(() => layoutOf({ ...LAYOUT, screen: { ...LAYOUT.screen, x: 1e300 } })).toThrow(
    `the screen rectangle`,
  )
})

Deno.test("parseLayout refuses a missing, unknown, fractional, negative or empty value, naming it", () => {
  const bad = (value: unknown, message: string) => expect(() => layoutOf(value)).toThrow(message)
  bad({ screen: LAYOUT.screen }, `face must be an object`)
  bad({ ...LAYOUT, extra: 1 }, `extra must be removed`)
  bad({ ...LAYOUT, face: { ...LAYOUT.face, z: 1 } }, `face.z must be removed`)
  bad({ ...LAYOUT, face: { ...LAYOUT.face, width: 0 } }, `face.width must be positive`)
  bad({ ...LAYOUT, screen: { ...LAYOUT.screen, height: -4 } }, `screen.height must be positive`)
  bad({ ...LAYOUT, screen: { ...LAYOUT.screen, x: -1 } }, `screen.x must be non-negative`)
  bad({ ...LAYOUT, screen: { ...LAYOUT.screen, y: 1.5 } }, `screen.y must be an integer`)
  bad({ ...LAYOUT, screen: { ...LAYOUT.screen, width: `1440` } }, `screen.width must be a number`)
  expect(() => parseLayout(`{`, `obs.json`, 1920, 1080)).toThrow(
    `The layout "obs.json" is not valid JSON`,
  )
})

Deno.test("parseLayout refuses a file over 64 KiB before parsing it", () => {
  const big = JSON.stringify(LAYOUT) + ` `.repeat(MAX_LAYOUT_CHARS)
  expect(() => parseLayout(big, `obs.json`, 1920, 1080)).toThrow(`over the 65536 limit`)
  expect(() => parseLayout(` `.repeat(MAX_LAYOUT_CHARS - 1) + `{`, `obs.json`, 1920, 1080)).toThrow(
    `not valid JSON`,
  )
})

Deno.test("without a layout the Short is the centre 9:16 crop with captions 420 px up, as before", () => {
  expect(shortFrame()).toEqual({
    tail: `crop=floor(ih*9/16/2)*2:ih,scale=1080:1920,ass=short.ass`,
    marginBottom: 420,
  })
})

Deno.test("with a layout the screen fills the top at 1080 wide, captions sit in the band below it and the face fits the rest", () => {
  const frame = shortFrame(LAYOUT)
  // 1440x1080 → 1080x810; the top band is 810 + 320 = 1130 px, the face band 790 px.
  expect(frame.tail).toBe(
    `split[screen][face];` +
      `[screen]crop=1440:1080:0:0,scale=1080:810,setsar=1,pad=1080:1130:(ow-iw)/2:0[top];` +
      `[face]crop=480:480:1440:600,scale=790:790,setsar=1,pad=1080:790:(ow-iw)/2:(oh-ih)/2[bottom];` +
      `[top][bottom]vstack,ass=short.ass`,
  )
  // The caption line's foot is 128 px into the 320 px band: (320 − 64) / 2 above the face band.
  expect(frame.marginBottom).toBe(790 + 128)
})

Deno.test("a tall screen region is held to leave the face its least band, and odd sizes round to even", () => {
  const frame = shortFrame({
    screen: { x: 0, y: 0, width: 333, height: 1000 },
    face: { x: 0, y: 0, width: 1001, height: 333 },
  })
  // 960 px is what 1920 − 320 − 640 leaves: 333x1000 → 319.68x960 → 318x960.
  expect(frame.tail).toContain(`scale=318:960,setsar=1,pad=1080:1280:`)
  // The face band is 640 px; 1001x333 at 1080 wide is 359.3 high → 358, inside it.
  expect(frame.tail).toContain(`scale=1080:358,setsar=1,pad=1080:640:`)
  expect(frame.marginBottom).toBe(640 + 128)
})

Deno.test("thumbnail times are the first three chapter starts, with their titles", () => {
  const chapters = [0, 10, 20, 30].map((start) => ({ start, title: `C${start}` }))
  expect(thumbnailTimes(chapters, 100, `Fallback`)).toEqual([
    { time: 0, title: `C0` },
    { time: 10, title: `C10` },
    { time: 20, title: `C20` },
  ])
})

Deno.test("with fewer than three chapters, evenly spread times away from them fill the rest with the fallback title", () => {
  expect(thumbnailTimes([{ start: 0, title: `Start` }], 100, `Fallback`)).toEqual([
    { time: 0, title: `Start` },
    { time: 25, title: `Fallback` },
    { time: 50, title: `Fallback` },
  ])
  // 26 s is within 2.5 s of 25, so 25 is skipped and 50 comes next.
  expect(thumbnailTimes([{ start: 0, title: `A` }, { start: 26, title: `B` }], 100, `F`)).toEqual([
    { time: 0, title: `A` },
    { time: 26, title: `B` },
    { time: 50, title: `F` },
  ])
  // Two chapters moved onto one cut time count once.
  expect(thumbnailTimes([{ start: 0, title: `A` }, { start: 0, title: `B` }], 100, `F`).length)
    .toBe(3)
})

Deno.test("a cut too short to space the candidates still gets three", () => {
  // 4 s: of the spread times 1, 2 and 3, only 3 is 2.5 s clear of the chapter at 0; 1 comes next.
  expect(thumbnailTimes([{ start: 0, title: `A` }], 4, `F`)).toEqual([
    { time: 0, title: `A` },
    { time: 1, title: `F` },
    { time: 3, title: `F` },
  ])
})

Deno.test("a thumbnail's window starts 0.5 s after its time and lasts 2 s, inside the cut", () => {
  expect(thumbWindow(10, 100)).toEqual({ start: 10.5, end: 12.5 })
  expect(thumbWindow(99, 100)).toEqual({ start: 98, end: 100 })
  expect(thumbWindow(0, 1.2)).toEqual({ start: 0, end: 1.2 })
})

Deno.test("the sharpest frame is the lowest blur, counted from the window's start; none usable keeps the start", () => {
  const text = (blurs: string[]) =>
    blurs.map((b, i) => `frame:${i}    pts:${i}       pts_time:${i / 4}\nlavfi.blur=${b}\n`)
      .join(``)
  expect(sharpestTime(text([`4.9`, `3.2`, `4.1`]), 10.5)).toBe(10.75)
  expect(sharpestTime(text([`-nan`, `2`, `-nan`]), 10.5)).toBe(10.75)
  expect(sharpestTime(text([`-nan`, `-nan`]), 10.5)).toBe(10.5)
  expect(sharpestTime(``, 3)).toBe(3)
  expect(blurArgs(`long.mp4`, { start: 10.5, end: 12.5 }, `b.txt`)).toEqual([
    `-ss`,
    `10.5`,
    `-t`,
    `2`,
    `-i`,
    `long.mp4`,
    `-an`,
    `-vf`,
    `fps=4,blurdetect,metadata=print:file=b.txt`,
    `-f`,
    `null`,
    `-`,
  ])
})

Deno.test("a thumbnail is the whole frame fit into 1280x720, written plain and with its text line burned in", () => {
  const args = thumbArgs(`long.mp4`, 12.25, 2)
  expect(args.slice(0, 4)).toEqual([`-ss`, `12.25`, `-i`, `long.mp4`])
  expect(args[args.indexOf(`-filter_complex`) + 1]).toBe(
    `[0:v]scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,` +
      `setsar=1,split[plain][t];[t]ass=thumb-2.ass[text]`,
  )
  expect(args.slice(-14)).toEqual([
    `-map`,
    `[plain]`,
    `-frames:v`,
    `1`,
    `-q:v`,
    `2`,
    `thumb-2.jpg`,
    `-map`,
    `[text]`,
    `-frames:v`,
    `1`,
    `-q:v`,
    `2`,
    `thumb-2-text.jpg`,
  ])
  const ass = thumbAss(`Fix {the} bug`)
  expect(ass).toContain(`PlayResX: 1280\nPlayResY: 720\n`)
  expect(ass).toContain(`Dialogue: 0,0:00:00.00,0:01:00.00,Default,,0,0,0,,Fix the bug\n`)
})

Deno.test("formatTimestamp matches YouTube's chapter format", () => {
  expect([0, 134.9, 3734].map(formatTimestamp)).toEqual([`0:00`, `2:14`, `1:02:14`])
})

const list: EditList = {
  cuts: [],
  chapters: [{ start: 0, title: `Start here` }, { start: 30, title: `The fix` }],
  shorts: [{ start: 0, end: 40, title: `The short title` }],
}

Deno.test("titleOptions uses Claude's titles, else three drafts from the transcript and the edit list", () => {
  expect(titleOptions({ ...list, titles: [`A`, `B`, `C`] }, `whatever`)).toEqual([`A`, `B`, `C`])
  expect(titleOptions(list, `Hi. This sentence is long enough to title. Short.`)).toEqual([
    `This sentence is long enough to title.`,
    `The short title`,
    `Start here`,
  ])
})

Deno.test("descriptionDraft ends with the chapters as YouTube timestamps", () => {
  const chapters = [{ start: 0, title: `Start here` }, { start: 75.4, title: `The fix` }]
  expect(descriptionDraft(list, `One. Two. Three. Four.`, chapters)).toBe(
    `One. Two. Three.\n\n0:00 Start here\n1:15 The fix\n`,
  )
  expect(descriptionDraft({ ...list, description: `Claude's.` }, `One.`, chapters)).toMatch(
    /^Claude's\.\n\n0:00/,
  )
})

Deno.test("transcriptDraft puts the cut's words under their chapter titles", () => {
  const w: Word[] = [
    { start: 0, end: 1, text: `Hello` },
    { start: 1, end: 2, text: `there.` },
    { start: 31, end: 32, text: `Fixed.` },
  ]
  expect(transcriptDraft(`demo`, w, list.chapters)).toBe(
    `# demo: transcript of the cut\n\n## Start here\n\nHello there.\n\n## The fix\n\nFixed.\n`,
  )
})
