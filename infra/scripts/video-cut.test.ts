/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { RunCommandResult } from "@spy4x/platform/server/run-command"
import {
  buildPostVideoEditList,
  parsePostVideoReview,
  type PostVideoRequestedEditList,
} from "@domain/blog"
import { type CutOptions, defaultModel, type Files, type Ports, videoCut } from "./video-cut.ts"
import { validateEditList } from "./video-cut-edit.ts"

/**
 * The steps of `videoCut` against an in-memory folder and fake tools: which tool runs when, what
 * each step leaves behind, and how each failure reads. `video-cut-flow.test.ts` runs real ffmpeg.
 */

const OUT = `/rec/cut`
const MODEL = `/models/ggml-small.en.bin`

/** Ten words a second apart, 0.5 s each, then a 3 s pause and ninety more: 104 s of talk. */
function whisperJson(): string {
  const tokens = Array.from({ length: 100 }, (_, i) => {
    const from = (i < 10 ? i : i + 3) * 1000
    return { text: ` w${i}${i % 5 === 4 ? `.` : ``}`, offsets: { from, to: from + 500 } }
  })
  return JSON.stringify({
    transcription: [{
      text: tokens.map((t) => t.text).join(``),
      offsets: { from: 0, to: 103_500 },
      tokens,
    }],
  })
}

const EDIT_LIST = {
  cuts: [{ start: 2.5, end: 3, reason: `filler` }],
  chapters: [{ start: 0, title: `Start` }, { start: 40, title: `Middle` }],
  shorts: [{ start: 20, end: 60, title: `The short` }],
}

/**
 * The energy file of the fake recording: 104 s of loud 10 ms frames, with one quiet frame in each
 * window a cut point of `EDIT_LIST` searches (2.55, 2.93, 9.62, 12.86, 19.93, 59.91, 102.71 s).
 */
function energyText(): string {
  const quiet = new Set([255, 293, 962, 1286, 1993, 5991, 10271])
  return Array.from(
    { length: 10_400 },
    (_, i) =>
      `frame:${i} pts:${i * 160} pts_time:${i / 100}\n` +
      `lavfi.astats.Overall.RMS_level=${quiet.has(i) ? -60 : -20}\n`,
  ).join(``)
}

const MEASURE =
  `{"input_i":"-21","input_tp":"-6","input_lra":"2","input_thresh":"-31","target_offset":"0.1"}`

/** `blurdetect` on four frames of a thumbnail's window: the third, 0.5 s in, is the sharpest. */
const BLUR = [7, 6, 2, 5].map((blur, i) =>
  `frame:${i} pts:${i} pts_time:${i / 4}\nlavfi.blur=${blur}\n`
).join(``)

interface Fake {
  ports: Ports
  files: Map<string, string>
  calls: string[][]
  logs: string[]
}

type Override = (command: string[]) => Partial<RunCommandResult> | undefined

/** A folder in memory and tools that write what the real ones would; `override` changes one. */
function fake(override: Override = () => undefined, seed: Record<string, string> = {}): Fake {
  const files = new Map<string, string>(Object.entries({ [MODEL]: `model`, ...seed }))
  const calls: string[][] = []
  const logs: string[] = []
  const fs: Files = {
    exists: (path) => Promise.resolve(files.has(path)),
    readText: (path) => Promise.resolve(files.get(path) ?? null),
    writeText: (path, text) => Promise.resolve(void files.set(path, text)),
    remove: (path) => Promise.resolve(void files.delete(path)),
    mkdirp: () => Promise.resolve(),
    rename: (from, to) => {
      files.set(to, files.get(from) ?? ``)
      return Promise.resolve(void files.delete(from))
    },
  }
  const ok = (stdout = ``, stderr = ``): RunCommandResult => ({
    success: true,
    code: 0,
    stdout,
    stderr,
  })
  const run = (command: string[], { cwd }: { cwd?: string }) => {
    calls.push(command)
    const changed = override(command)
    if (changed) return Promise.resolve({ ...ok(), ...changed })
    const [name] = command
    if (name === `ffprobe`) {
      return Promise.resolve(ok(JSON.stringify({
        format: { duration: `104` },
        streams: [{ codec_type: `video`, width: 1920, height: 1080, r_frame_rate: `30/1` }, {
          codec_type: `audio`,
        }],
      })))
    }
    if (name === `whisper-cli`) files.set(`${cwd}/whisper.json`, whisperJson())
    if (name === `claude`) {
      return Promise.resolve(ok(`\`\`\`json\n${JSON.stringify(EDIT_LIST)}\n\`\`\``))
    }
    const energyFile = command.find((arg) => arg.includes(`ametadata`))?.match(/file=(.+)$/)
    if (name === `ffmpeg` && energyFile) {
      files.set(`${cwd}/${energyFile[1]}`, energyText())
      return Promise.resolve(ok())
    }
    const blurFile = command.find((arg) => arg.includes(`blurdetect`))?.match(/file=(.+)$/)
    if (name === `ffmpeg` && blurFile) {
      files.set(`${cwd}/${blurFile[1]}`, BLUR)
      return Promise.resolve(ok())
    }
    if (name === `ffmpeg` && command.includes(`null`)) return Promise.resolve(ok(``, MEASURE))
    if (name === `ffmpeg` && command.includes(`-filter_complex`)) {
      for (const arg of command.filter((a) => a.endsWith(`.jpg`))) files.set(`${cwd}/${arg}`, `jpg`)
    } else if (name === `ffmpeg`) files.set(`${cwd}/${command.at(-1)}`, `media`)
    return Promise.resolve(ok())
  }
  return { ports: { files: fs, run, log: (line) => logs.push(line) }, files, calls, logs }
}

const options = (extra: Partial<CutOptions> = {}): CutOptions => ({
  recording: `/rec/raw.mkv`,
  slug: `demo`,
  outDir: OUT,
  model: MODEL,
  claude: true,
  denoise: false,
  minSilence: 0.8,
  ...extra,
})

const names = (calls: string[][]) => calls.map((c) => c[0])

const THUMBS = [1, 2, 3].flatMap((n) => [`thumb-${n}.jpg`, `thumb-${n}-text.jpg`])

Deno.test("a first run transcribes, asks Claude, renders, levels the audio twice per output and writes the drafts", async () => {
  const f = fake()
  const result = await videoCut(options(), f.ports)
  expect(result.status).toBe(`done`)
  expect(names(f.calls)).toEqual([
    `ffprobe`,
    `ffmpeg`, // 16 kHz WAV for whisper
    `whisper-cli`,
    `claude`,
    `ffmpeg`, // energy per 10 ms, for clean cuts
    `ffmpeg`, // long cut
    `ffmpeg`, // Short
    `ffmpeg`, // long: measure
    `ffmpeg`, // long: apply
    `ffmpeg`, // Short: measure
    `ffmpeg`, // Short: apply
    ...[1, 2, 3].flatMap(() => [`ffmpeg`, `ffmpeg`]), // each thumbnail: blurdetect, then the frame
  ])
  for (
    const name of [
      `transcript.json`,
      `energy.txt`,
      `brief.md`,
      `claude-reply.txt`,
      `edit-list.json`,
      `long.mp4`,
      `long.srt`,
      `short.mp4`,
      `short.ass`,
      `demo.kdenlive`,
      `titles.md`,
      `description.md`,
      `transcript.md`,
      `review.json`,
      ...THUMBS,
    ]
  ) expect({ name, kept: f.files.has(`${OUT}/${name}`) }).toEqual({ name, kept: true })
  for (
    const name of [
      `audio.wav`,
      `whisper.json`,
      `energy.part.txt`,
      `long.render.mp4`,
      `short.render.mp4`,
      ...[1, 2, 3].flatMap((n) => [`thumb-${n}.blur.txt`, `thumb-${n}.ass`]),
    ]
  ) {
    expect({ name, kept: f.files.has(`${OUT}/${name}`) }).toEqual({ name, kept: false })
  }
  expect(f.files.get(`${OUT}/description.md`)).toContain(`0:00 Start\n`)
})

Deno.test("review.json holds the words, the keeps, every cut with its reason, the chapters, the Short and the titles, in a shape the server takes", async () => {
  const f = fake()
  await videoCut(options(), f.ports)
  const review = JSON.parse(f.files.get(`${OUT}/review.json`)!)

  expect(review.recordingSeconds).toBe(104)
  expect(review.words.length).toBe(100)
  expect(review.words[1]).toEqual({ start: 1, end: 1.5, text: `w1` })
  // One 3 s gap is a silence cut; the edit list's filler sits before it, by start time.
  expect(review.cuts).toEqual([
    { start: 2.5, end: 3, reason: `filler` },
    { start: 9.7, end: 12.8, reason: `silence` },
    { start: 102.7, end: 104, reason: `silence` },
  ])
  expect(review.chapters).toEqual(EDIT_LIST.chapters)
  expect(review.shorts).toEqual(EDIT_LIST.shorts)
  expect(review.keeps.length).toBeGreaterThan(1)
  expect(review.titles.length).toBeGreaterThan(0)
  // The server accepts what the script writes.
  const sent = parsePostVideoReview({ cutVersion: 1, review }).review
  expect(sent).toEqual(review)
  // And `video:cut` takes the list the server makes from it for a requested change.
  const list = buildPostVideoEditList(sent, {
    cutVersion: 1,
    cuts: [{ start: 70, end: 71, reason: `retake`, note: `Said twice` }],
    short: { start: 30, end: 65 },
  })
  expect(validateEditList(list, sent.recordingSeconds)).toEqual(list)
})

Deno.test("a rerun reuses the transcript, the energy and the edit list and renders again", async () => {
  const first = fake()
  await videoCut(options(), first.ports)
  const seed = Object.fromEntries(
    [`transcript.json`, `energy.txt`, `edit-list.json`].map((
      name,
    ) => [`${OUT}/${name}`, first.files.get(`${OUT}/${name}`)!]),
  )
  const again = fake(undefined, seed)
  const result = await videoCut(options(), again.ports)
  expect(result.status).toBe(`done`)
  expect(names(again.calls)).not.toContain(`whisper-cli`)
  expect(names(again.calls)).not.toContain(`claude`)
  expect(names(again.calls).filter((n) => n === `ffmpeg`).length).toBe(12)
  expect(again.logs).toContain(`transcript: reusing ${OUT}/transcript.json`)
  expect(again.logs).toContain(`clean cuts: reusing ${OUT}/energy.txt`)
})

/** A fake whose ffmpeg renders keep a copy of their filter graph, which `render` deletes after. */
function recordingGraphs(override: Override = () => undefined, seed: Record<string, string> = {}) {
  const graphs: string[] = []
  const f = fake((c) => {
    const at = c.indexOf(`-/filter_complex`)
    if (at >= 0) graphs.push(f.files.get(`${OUT}/${c[at + 1]}`) ?? ``)
    return override(c)
  }, seed)
  return { ...f, graphs }
}

const trims = (graph: string) =>
  [...graph.matchAll(/\[0:v\]trim=start=([\d.]+):end=([\d.]+)/g)].map((m) => [+m[1], +m[2]])

Deno.test("every cut point moves to the quietest frame near it, in the long cut, the Short and the Kdenlive project", async () => {
  const f = recordingGraphs()
  await videoCut(options(), f.ports)
  // Cut at 2.5–3 (filler), 9.7–12.8 and 102.7–104 (silences); each edge lands on its quiet frame.
  expect(trims(f.graphs[0])).toEqual([[0, 2.555], [2.935, 9.625], [12.865, 102.715]])
  // The Short, 20–60 s, starts and ends on quiet frames too.
  expect(trims(f.graphs[1])).toEqual([[19.935, 59.915]])
  const xml = f.files.get(`${OUT}/demo.kdenlive`)!
  const entries = [...xml.matchAll(/<entry producer="producer_v" in="(\d+)" out="(\d+)"\/>/g)]
  // The same keeps at 30 fps: 2.555 s is frame 77, 2.935 s frame 88, and so on.
  expect(entries.map((e) => [+e[1], +e[2]])).toEqual([[0, 76], [88, 288], [386, 3080]])
  expect(f.graphs[0]).toContain(`afade=t=in:d=0.02,afade=t=out:st=2.535:d=0.02[a0]`)
})

const quietFallback = `cuts snap to the middle of the gaps between words`

Deno.test("without an audio stream the cut measures no energy, snaps by word times and says so", async () => {
  const f = recordingGraphs((c) =>
    c[0] === `ffprobe`
      ? {
        stdout: JSON.stringify({
          format: { duration: `104` },
          streams: [{ codec_type: `video`, width: 1920, height: 1080, r_frame_rate: `30/1` }],
        }),
      }
      : undefined
  )
  expect((await videoCut(options(), f.ports)).status).toBe(`done`)
  expect(f.logs).toContain(`clean cuts: no audio stream; ${quietFallback}`)
  expect(f.calls.some((c) => c.some((arg) => arg.includes(`ametadata`)))).toBe(false)
  // The middle of each searched window: 2.5–2.6, 2.9–3, 9.6–9.8, 12.7–12.9, 102.6–102.8.
  expect(trims(f.graphs[0])).toEqual([[0, 2.55], [2.95, 9.7], [12.8, 102.7]])
})

Deno.test("an energy measure that fails or writes nothing still cuts, by word times, and says why", async () => {
  const isEnergy = (c: string[]) => c.some((arg) => arg.includes(`ametadata`))
  const failed = fake((c) => isEnergy(c) ? { success: false, code: 1, stderr: `boom` } : undefined)
  expect((await videoCut(options(), failed.ports)).status).toBe(`done`)
  expect(failed.logs).toContain(
    `clean cuts: the energy measure failed (ffmpeg failed with exit code 1:); ${quietFallback}`,
  )
  const nothing = fake((c) => isEnergy(c) ? {} : undefined)
  expect((await videoCut(options(), nothing.ports)).status).toBe(`done`)
  expect(nothing.logs).toContain(`clean cuts: ffmpeg wrote no energy.part.txt; ${quietFallback}`)
  expect(nothing.files.has(`${OUT}/energy.txt`)).toBe(false)
  const empty = fake(undefined, { [`${OUT}/energy.txt`]: `` })
  expect((await videoCut(options(), empty.ports)).status).toBe(`done`)
  expect(empty.logs).toContain(`clean cuts: ${OUT}/energy.txt holds no frames; ${quietFallback}`)
})

/** whisper.cpp JSON of segments whose words are spread evenly over each segment's time. */
function segmentsJson(segments: [string, number, number][]): string {
  return JSON.stringify({
    transcription: segments.map(([text, from, to]) => {
      const words = text.split(` `)
      const step = (to - from) / words.length
      return {
        text,
        offsets: { from: from * 1000, to: to * 1000 },
        tokens: words.map((word, i) => ({
          text: ` ${word}`,
          offsets: {
            from: Math.round((from + i * step) * 1000),
            to: Math.round((from + (i + 0.8) * step) * 1000),
          },
        })),
      }
    }),
  })
}

Deno.test("a sentence said twice is listed as a retake candidate, and cutting the first try leaves only the last in the captions", async () => {
  const talk = Array.from({ length: 60 }, (_, i) => `w${i}`).join(` `)
  const transcript = segmentsJson([
    [`So here is the plan.`, 0, 3],
    [`This is how the cat`, 4, 6],
    [`This is how the cut works today.`, 7, 10],
    [talk, 11, 71],
  ])
  const list = {
    cuts: [{ start: 4, end: 7, reason: `retake` }],
    chapters: [{ start: 0, title: `Start` }],
    shorts: [{ start: 11, end: 60, title: `The short` }],
  }
  const f = fake(
    (c) => c[0] === `claude` ? { stdout: JSON.stringify(list) } : undefined,
    { [`${OUT}/transcript.json`]: transcript },
  )
  expect((await videoCut(options(), f.ports)).status).toBe(`done`)
  expect(f.logs).toContain(`retakes: 1 candidate pairs for Claude`)
  expect(f.files.get(`${OUT}/brief.md`)).toContain(
    `- [2] 4.0–6.0 s and [3] 7.0–10.0 s: 80% of the words match`,
  )
  const srt = f.files.get(`${OUT}/long.srt`)!
  expect(srt).toContain(`This is how the cut works today.`)
  expect(srt).not.toContain(`cat`)
})

Deno.test("a second recording in the same work folder fails and leaves the first one's cut alone", async () => {
  const first = fake()
  await videoCut(options(), first.ports)
  expect(first.files.get(`${OUT}/source.txt`)).toBe(`/rec/raw.mkv\n`)
  const before = new Map(first.files)
  first.calls.length = 0
  await expect(videoCut(options({ recording: `/rec/other.mkv` }), first.ports)).rejects.toThrow(
    `${OUT} holds the cut of /rec/raw.mkv, not /rec/other.mkv. Pass --out <dir>`,
  )
  expect(first.calls).toEqual([])
  expect(first.files).toEqual(before)
})

Deno.test("--no-claude stops after the brief and says where the edit list goes", async () => {
  const f = fake()
  const result = await videoCut(options({ claude: false }), f.ports)
  expect(result).toEqual({
    status: `needs-edit-list`,
    brief: `${OUT}/brief.md`,
    editList: `${OUT}/edit-list.json`,
  })
  expect(names(f.calls)).toEqual([`ffprobe`, `ffmpeg`, `whisper-cli`])
  expect(f.files.get(`${OUT}/brief.md`)).toContain(`[1] 0.0–103.5 s`)
})

Deno.test("an edit list an agent wrote is used even with --no-claude", async () => {
  const f = fake(undefined, { [`${OUT}/edit-list.json`]: JSON.stringify(EDIT_LIST) })
  expect((await videoCut(options({ claude: false }), f.ports)).status).toBe(`done`)
  expect(names(f.calls)).not.toContain(`claude`)
})

Deno.test("an invalid edit list on disk fails with its problems and renders nothing", async () => {
  const bad = { ...EDIT_LIST, shorts: [...EDIT_LIST.shorts, EDIT_LIST.shorts[0]] }
  const f = fake(undefined, { [`${OUT}/edit-list.json`]: JSON.stringify(bad) })
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`"shorts" needs exactly 1, got 2`)
  const broken = fake(undefined, { [`${OUT}/edit-list.json`]: `{` })
  await expect(videoCut(options(), broken.ports)).rejects.toThrow(
    `/rec/cut/edit-list.json" is not valid JSON`,
  )
  expect(names(f.calls)).not.toContain(`claude`)
  expect(f.files.has(`${OUT}/long.mp4`)).toBe(false)
})

Deno.test("an invalid Claude reply fails with the validation errors and keeps the raw reply", async () => {
  const f = fake((c) =>
    c[0] === `claude` ? { stdout: `{"cuts": [], "chapters": [], "shorts": []}` } : undefined
  )
  await expect(videoCut(options(), f.ports)).rejects.toThrow(
    `"chapters" needs at least one chapter.\n- "shorts" needs exactly 1, got 0.\nClaude's raw reply is in /rec/cut/claude-reply.txt.`,
  )
  expect(f.files.get(`${OUT}/claude-reply.txt`)).toBe(`{"cuts": [], "chapters": [], "shorts": []}`)
  expect(f.files.has(`${OUT}/edit-list.json`)).toBe(false)
})

Deno.test("a reply that is not JSON fails the same way", async () => {
  const f = fake((c) => c[0] === `claude` ? { stdout: `I cannot help with that.` } : undefined)
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`Claude's reply holds no JSON object`)
  expect(f.files.get(`${OUT}/claude-reply.txt`)).toBe(`I cannot help with that.`)
})

Deno.test("a missing tool fails with its name and an install line", async () => {
  const missing = (tool: string): Override => (c) =>
    c[0] === tool
      ? { success: false, code: -1, error: `No such file or directory (os error 2)` }
      : undefined
  const cases = [
    [
      `ffprobe`,
      `ffprobe could not start (No such file or directory (os error 2)). Install it: it comes with ffmpeg`,
    ],
    [
      `ffmpeg`,
      `ffmpeg could not start (No such file or directory (os error 2)). Install it: sudo dnf install ffmpeg`,
    ],
    [
      `whisper-cli`,
      `whisper-cli could not start (No such file or directory (os error 2)). Install it: git clone`,
    ],
    [
      `claude`,
      `claude could not start (No such file or directory (os error 2)). Install it: npm install -g`,
    ],
  ]
  for (const [tool, message] of cases) {
    await expect(videoCut(options(), fake(missing(tool)).ports)).rejects.toThrow(message)
  }
})

Deno.test("a missing model fails with its path and how to get it, before whisper runs", async () => {
  const f = fake()
  f.files.delete(MODEL)
  await expect(videoCut(options(), f.ports)).rejects.toThrow(
    `The whisper.cpp model "${MODEL}" is missing. Install it: mkdir -p`,
  )
  expect(names(f.calls)).not.toContain(`whisper-cli`)
})

Deno.test("an ffmpeg failure shows the end of its log; a stopped tool says it timed out", async () => {
  const failing = fake((c) =>
    c.includes(`-/filter_complex`)
      ? { success: false, code: 1, stderr: `Invalid argument` }
      : undefined
  )
  await expect(videoCut(options(), failing.ports)).rejects.toThrow(
    `ffmpeg failed with exit code 1:\nInvalid argument`,
  )
  expect([...failing.files.keys()].some((k) => k.endsWith(`.filter.txt`))).toBe(false)
  const stopped = fake((c) =>
    c[0] === `whisper-cli` ? { success: false, code: 143, signal: `SIGTERM` } : undefined
  )
  await expect(videoCut(options(), stopped.ports)).rejects.toThrow(
    `whisper-cli did not finish within 120 minutes`,
  )
})

Deno.test("a whisper run that writes no usable JSON leaves no transcript a rerun would trust", async () => {
  const f = fake((c) => {
    if (c[0] === `whisper-cli`) return { stdout: `` }
  })
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`whisper-cli wrote no whisper.json`)
  const garbage = fake((c) => {
    if (c[0] === `whisper-cli`) {
      garbage.files.set(`${OUT}/whisper.json`, `{"nope":1}`)
      return {}
    }
  })
  await expect(videoCut(options(), garbage.ports)).rejects.toThrow(`--output-json-full`)
  expect(garbage.files.has(`${OUT}/transcript.json`)).toBe(false)
})

Deno.test("silent audio fails the loudness step instead of levelling it", async () => {
  const silent =
    `{"input_i":"-inf","input_tp":"-inf","input_lra":"0","input_thresh":"-70","target_offset":"0"}`
  const f = fake((c) => c[0] === `ffmpeg` && c.includes(`null`) ? { stderr: silent } : undefined)
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`The audio is silent`)
})

Deno.test("--denoise puts afftdn in both loudness passes", async () => {
  const f = fake()
  await videoCut(options({ denoise: true }), f.ports)
  const filters = f.calls.filter((c) => c.includes(`-af`)).map((c) => c[c.indexOf(`-af`) + 1])
    .filter((filter) => !filter.includes(`ametadata`))
  expect(filters.length).toBe(4)
  expect(filters.every((filter) => filter.startsWith(`afftdn,loudnorm=`))).toBe(true)
})

Deno.test("a brief too long for one argument to claude fails and points to --no-claude", async () => {
  const words = Array.from({ length: 20_000 }, (_, i) => ({
    text: ` word${i}`,
    offsets: { from: i * 5, to: i * 5 + 4 },
  }))
  const long = JSON.stringify({
    transcription: words.map((t) => ({ text: t.text, offsets: t.offsets, tokens: [t] })),
  })
  const f = fake(undefined, { [`${OUT}/transcript.json`]: long })
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`Rerun with --no-claude`)
  expect(names(f.calls)).not.toContain(`claude`)
})

const LAYOUT_PATH = `/rec/layout.json`
const LAYOUT = {
  screen: { x: 0, y: 0, width: 1440, height: 1080 },
  face: { x: 1440, y: 600, width: 480, height: 480 },
}

Deno.test("with a layout the Short is stacked, its captions move to the middle band, and the long cut is unchanged", async () => {
  const plain = recordingGraphs()
  await videoCut(options(), plain.ports)
  const f = recordingGraphs()
  f.files.set(LAYOUT_PATH, JSON.stringify(LAYOUT))
  expect((await videoCut(options({ layout: LAYOUT_PATH }), f.ports)).status).toBe(`done`)
  expect(f.graphs[0]).toBe(plain.graphs[0])
  expect(f.graphs[1]).toContain(`[vc]split[screen][face];[screen]crop=1440:1080:0:0,`)
  expect(f.graphs[1]).toContain(`[top][bottom]vstack,ass=short.ass[v]`)
  expect(plain.graphs[1]).toContain(
    `[vc]crop=floor(ih*9/16/2)*2:ih,scale=1080:1920,ass=short.ass[v]`,
  )
  // 1440x1080 scales to 1080x810; the face band is 1920 − 810 − 320 = 790 px.
  expect(f.files.get(`${OUT}/short.ass`)).toContain(`,60,60,918,1`)
  expect(plain.files.get(`${OUT}/short.ass`)).toContain(`,60,60,420,1`)
})

Deno.test("a missing or invalid layout fails after the probe, before anything is transcribed", async () => {
  const missing = fake()
  await expect(videoCut(options({ layout: LAYOUT_PATH }), missing.ports)).rejects.toThrow(
    `The layout "${LAYOUT_PATH}" does not exist.`,
  )
  expect(names(missing.calls)).toEqual([`ffprobe`])
  const outside = { ...LAYOUT, face: { ...LAYOUT.face, x: 1441 } }
  const bad = fake(undefined, { [LAYOUT_PATH]: JSON.stringify(outside) })
  await expect(videoCut(options({ layout: LAYOUT_PATH }), bad.ports)).rejects.toThrow(
    `the face rectangle (480x480 at 1441,600) does not lie inside the 1920x1080 recording`,
  )
  expect(names(bad.calls)).toEqual([`ffprobe`])
})

/** A fake that keeps each thumbnail's ASS text line file, which `thumbnails` deletes after. */
function thumbTexts(seed: Record<string, string> = {}) {
  const texts: string[] = []
  const f = fake((c) => {
    const at = c.indexOf(`-filter_complex`)
    if (at >= 0) texts.push(f.files.get(`${OUT}/${c[at + 1].match(/ass=([^[]+)/)![1]}`) ?? ``)
    return undefined
  }, seed)
  return { f, texts }
}

Deno.test("three thumbnail candidates come from the chapter starts and an evenly spread time, each at its sharpest frame, with and without its text line", async () => {
  const { f, texts } = thumbTexts()
  const result = await videoCut(options(), f.ports)
  expect(result.status === `done` && result.files.filter((p) => p.includes(`/thumb-`))).toEqual(
    THUMBS.map((name) => `${OUT}/${name}`),
  )
  // Chapters at 0 and 40 s are at 0 and 36.38 s of the 99.095 s cut; a quarter of it, 24.774 s,
  // fills the third. Each window starts 0.5 s after its time; its sharpest frame is 0.5 s in.
  const thumbCalls = f.calls.filter((c) => c.includes(`-filter_complex`))
  expect(thumbCalls.map((c) => c[c.indexOf(`-ss`) + 1])).toEqual([`1`, `25.774`, `37.38`])
  expect(texts.map((t) => t.match(/Default,,0,0,0,,(.*)/)![1])).toEqual([
    `Start`,
    `The short`,
    `Middle`,
  ])
  // With title options, the first one is the text line where no chapter applies.
  const titled = thumbTexts({
    [`${OUT}/edit-list.json`]: JSON.stringify({ ...EDIT_LIST, titles: [`A`, `B`, `C`] }),
  })
  await videoCut(options(), titled.f.ports)
  expect(titled.texts.map((t) => t.match(/Default,,0,0,0,,(.*)/)![1])).toEqual([
    `Start`,
    `A`,
    `Middle`,
  ])
})

Deno.test("a thumbnail ffmpeg did not write fails, naming the file", async () => {
  const f = fake((c) => c.includes(`-filter_complex`) ? {} : undefined)
  await expect(videoCut(options(), f.ports)).rejects.toThrow(`ffmpeg wrote no thumb-1.jpg at 1 s.`)
})

Deno.test("the model defaults to small.en under HOME, WHISPER_MODEL overrides it, and no HOME fails", () => {
  const env = (vars: Record<string, string>) => (name: string) => vars[name]
  expect(defaultModel(env({ HOME: `/home/x` }))).toBe(
    `/home/x/.local/share/whisper.cpp/models/ggml-small.en.bin`,
  )
  expect(defaultModel(env({ HOME: `/home/x`, WHISPER_MODEL: `/m.bin` }))).toBe(`/m.bin`)
  expect(() => defaultModel(env({}))).toThrow(`HOME is not set`)
})

/** The folder's list: a second cut removes 70–75 s, words w67–w71, and Claude described it. */
const LOCAL = {
  ...EDIT_LIST,
  cuts: [...EDIT_LIST.cuts, { start: 70, end: 75, reason: `retake` }],
  description: `Claude's words.`,
}

/** The server's answer: 70–75 s restored and the Short moved. It never has a description. */
const requested = (
  extra: Partial<PostVideoRequestedEditList> = {},
): PostVideoRequestedEditList => ({
  cutVersion: 1,
  recordingSeconds: 104,
  editList: {
    cuts: [{ start: 2.5, end: 3, reason: `filler` }],
    chapters: EDIT_LIST.chapters,
    shorts: [{ start: 30, end: 65, title: `The short` }],
  },
  ...extra,
})

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
const LIST = `${OUT}/edit-list.json`
const BACKUP = `${OUT}/edit-list.previous.json`
const MARKER = `${OUT}/edit-list.requested.json`
const applied = (answer = requested(), description: string | null = LOCAL.description) =>
  json({ ...answer.editList, ...description === null ? {} : { description } })

/** A run that asks a server answering `answer`, on a folder holding `seed`. */
function asking(
  answer: PostVideoRequestedEditList | null,
  seed: Record<string, string> = { [LIST]: json(LOCAL) },
) {
  const f = recordingGraphs(undefined, seed)
  f.ports.requested = () => Promise.resolve(answer)
  return f
}

Deno.test("a requested list is applied: the restored passage and the moved Short are in the cut, the old list is backed up and Claude is not asked", async () => {
  const f = asking(requested())
  expect((await videoCut(options(), f.ports)).status).toBe(`done`)

  expect(f.files.get(LIST)).toBe(applied())
  expect(f.files.get(BACKUP)).toBe(json(LOCAL))
  expect(f.files.get(MARKER)).toBe(json(requested()))
  expect(names(f.calls)).not.toContain(`claude`)
  expect(f.files.get(`${OUT}/long.srt`)).toContain(`w68`)
  const review = JSON.parse(f.files.get(`${OUT}/review.json`)!)
  expect(review.shorts).toEqual(requested().editList.shorts)
  const [[from, to]] = trims(f.graphs[1])
  expect([Math.round(from), Math.round(to)]).toEqual([30, 65])
})

for (const claude of [true, false]) {
  Deno.test(`a requested list is applied in a folder with no edit list, ${claude ? `without asking Claude` : `also with --no-claude`}`, async () => {
    const f = asking(requested(), {})
    expect((await videoCut(options({ claude }), f.ports)).status).toBe(`done`)
    expect(f.files.get(LIST)).toBe(applied(requested(), null))
    expect(f.files.has(BACKUP)).toBe(false)
    expect(names(f.calls)).not.toContain(`claude`)
  })
}

for (
  const [name, old] of [
    [`that is not JSON`, `{ "cuts": [`],
    [`that is JSON null`, `null`],
    [`with a blank description`, json({ ...LOCAL, description: `  ` })],
  ]
) {
  Deno.test(`a folder list ${name} is backed up as it is, and no description is taken from it`, async () => {
    const f = asking(requested(), { [LIST]: old })
    await videoCut(options(), f.ports)
    expect(f.files.get(BACKUP)).toBe(old)
    expect(f.files.get(LIST)).toBe(applied(requested(), null))
  })
}

Deno.test("the same answer again keeps a hand edit made after it was applied, and the backup", async () => {
  const hand = json({ ...LOCAL, cuts: [] })
  const f = asking(requested(), { [LIST]: hand, [BACKUP]: `old`, [MARKER]: json(requested()) })
  await videoCut(options(), f.ports)

  expect(f.files.get(LIST)).toBe(hand)
  expect(f.files.get(BACKUP)).toBe(`old`)
  expect(f.logs).toContain(`edit list: the requested changes are already applied`)
})

Deno.test("an applied request whose edit-list.json was deleted leaves Claude to be asked again", async () => {
  const f = asking(requested(), { [MARKER]: json(requested()) })
  await videoCut(options(), f.ports)
  expect(names(f.calls)).toContain(`claude`)
})

for (
  const [name, next] of [
    [`the same list requested on a later cut`, requested({ cutVersion: 2 })],
    [
      `a second, different request`,
      requested({ editList: { ...requested().editList, cuts: [] } }),
    ],
  ] as const
) {
  Deno.test(`${name} is applied over the first, which becomes the backup`, async () => {
    const hand = json({ ...LOCAL, cuts: [] })
    const f = asking(next, { [LIST]: hand, [MARKER]: json(requested()) })
    await videoCut(options(), f.ports)

    expect(f.files.get(LIST)).toBe(applied(next))
    expect(f.files.get(BACKUP)).toBe(hand)
    expect(f.files.get(MARKER)).toBe(json(next))
  })
}

for (const [after, failing] of [[`the backup`, LIST], [`the list`, MARKER]]) {
  Deno.test(`a crash after writing ${after} is repaired by a rerun, which keeps the old list as the backup`, async () => {
    const crashed = asking(requested())
    const { writeText } = crashed.ports.files
    crashed.ports.files.writeText = (path, text) =>
      path === failing ? Promise.reject(new Error(`crash`)) : writeText(path, text)
    await expect(videoCut(options(), crashed.ports)).rejects.toThrow(`crash`)

    const again = asking(requested(), Object.fromEntries(crashed.files))
    await videoCut(options(), again.ports)
    expect(again.files.get(BACKUP)).toBe(json(LOCAL))
    expect(again.files.get(LIST)).toBe(applied())
    expect(again.files.get(MARKER)).toBe(json(requested()))
  })
}

for (
  const [name, answer, line] of [
    [`with nothing requested`, null, `edit list: no changes are requested for demo`],
    [
      `with a request for another recording`,
      requested({ recordingSeconds: 90 }),
      `edit list: the changes requested for demo are for another recording (90 s, this one is 104 s); not used`,
    ],
  ] as const
) {
  Deno.test(`a run ${name} says so and cuts with the folder's list`, async () => {
    const f = asking(answer)
    expect((await videoCut(options(), f.ports)).status).toBe(`done`)
    expect(f.logs).toContain(line)
    expect(f.files.get(LIST)).toBe(json(LOCAL))
    expect(f.files.has(BACKUP) || f.files.has(MARKER)).toBe(false)
  })
}

Deno.test("an invalid requested list fails, naming the admin panel and the problem, and leaves the folder's list alone", async () => {
  const f = asking(
    requested({
      editList: { ...requested().editList, shorts: [{ start: 30, end: 40, title: `S` }] },
    }),
  )
  const error = await videoCut(options(), f.ports).catch((e) => e)

  expect((error as Error).message).toContain(`requested in the admin panel`)
  expect((error as Error).message).toContain(`shorts[0]`)
  expect(f.files.get(LIST)).toBe(json(LOCAL))
  expect(f.files.has(BACKUP) || f.files.has(MARKER)).toBe(false)
  expect(f.graphs).toEqual([])
})

Deno.test("a server that cannot be asked stops the run before anything is rendered, and says how to cut without it", async () => {
  const f = asking(null)
  f.ports.requested = () => Promise.reject(new TypeError(`connection refused`))
  const error = await videoCut(options(), f.ports).catch((e) => e)

  expect((error as Error).message).toContain(`connection refused`)
  expect((error as Error).message).toContain(`Unset SEED_UPLOAD_TOKEN`)
  expect(f.graphs).toEqual([])
})
