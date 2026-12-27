/// <reference lib="deno.ns" />
/**
 * End to end, offline: `deno task video:cut` on an 80 s clip that ffmpeg makes (a screen and a face
 * in solid colours, and a tone that sounds only while the fixture's words are spoken), with fake
 * `whisper-cli` and `claude` first on PATH. Real ffmpeg renders, levels and measures. A machine without ffmpeg fails
 * at the fixture, never skips. `deno task video:test` runs it; the unit group leaves it out
 * (infra/scripts/test.ts), because CI's `check` image has no ffmpeg.
 */
import { expect } from "@std/expect"
import { fromFileUrl, join } from "@std/path"
import { energyArgs, parseEnergy } from "./video-cut-lib.ts"

const ROOT = fromFileUrl(new URL(`../../`, import.meta.url))
const SECONDS = 80
/** Word `i` starts at 0.5 i seconds and lasts 0.4 s; a 3 s pause follows word 39. */
const PAUSE_AFTER = 39
const PAUSE = 3
const WORDS = 150

/** Words 90–94 (48.0–50.4 s) are said again as words 95–99 (50.5–52.9 s): a retake. */
const word = (w: number) =>
  w === 10 ? `um` : w >= 90 && w < 100 ? `take${(w - 90) % 5}` : `word${w}`

/** The fixture's whisper.cpp `--output-json-full` text; word 10 is "um". */
function whisperJson(): string {
  const segments = []
  for (let s = 0; s < WORDS / 5; s++) {
    const tokens = []
    for (let w = s * 5; w < s * 5 + 5; w++) {
      const from = Math.round((0.5 * w + (w > PAUSE_AFTER ? PAUSE : 0)) * 1000)
      tokens.push({
        text: ` ${word(w)}${w % 5 === 4 ? `.` : ``}`,
        offsets: { from, to: from + 400 },
      })
    }
    segments.push({
      text: tokens.map((t) => t.text).join(``),
      offsets: { from: tokens[0].offsets.from, to: tokens[4].offsets.to },
      tokens: [{
        text: `[_BEG_]`,
        offsets: { from: tokens[0].offsets.from, to: tokens[0].offsets.from },
      }, ...tokens],
    })
  }
  return JSON.stringify({ transcription: segments })
}

/**
 * Ten cuts besides the silences. Most edges fall inside a word (7.1 is inside word 14, 7.0–7.4 s)
 * and must move into the gap next to it; the retake cuts the first try of words 90–94.
 */
const EDIT_LIST = {
  cuts: [
    { start: 5.0, end: 5.4, reason: `filler`, note: `um` },
    { start: 7.1, end: 8.3, reason: `off-topic` },
    { start: 10.1, end: 10.9, reason: `filler` },
    { start: 13.35, end: 14.3, reason: `filler` },
    { start: 16.0, end: 17.0, reason: `off-topic` },
    { start: 30.1, end: 31.3, reason: `filler` },
    { start: 35.0, end: 36.0, reason: `off-topic` },
    { start: 48.0, end: 50.45, reason: `retake` },
    { start: 60.1, end: 60.9, reason: `filler` },
    { start: 70.0, end: 71.0, reason: `off-topic` },
  ],
  chapters: [{ start: 0, title: `Start` }, { start: 30, title: `Middle` }, {
    start: 60,
    title: `End`,
  }],
  shorts: [{ start: 36, end: 75, title: `The short` }],
  titles: [`First title`, `Second title`, `Third title`],
  description: `A test clip.`,
}

/**
 * The long cut's kept ranges once every edge has moved to the quietest 10 ms frame within 0.1 s of
 * it, between words. The quiet floor between words dips at 0.445 s of every half second, so in a
 * 0.1 s gap the frame 0.44–0.45 is quietest and the edge lands on its middle (4.945 for the cut at
 * 5.0). In the pause and the tail the floor falls towards the next dip, so the edge lands on the
 * last frame of its window (20.195 for the silence cut at 20.1).
 */
const KEEPS = [
  [0, 4.945],
  [5.445, 6.945],
  [8.445, 9.945],
  [10.945, 13.445],
  [14.445, 15.945],
  [16.945, 20.195],
  [22.895, 29.945],
  [31.445, 34.945],
  [35.945, 47.945],
  [50.445, 59.945],
  [60.945, 69.945],
  [70.945, 78.195],
].map(([start, end]) => ({ start, end }))
const FPS = 25
/** Louder than this, in dBFS RMS per 10 ms, is not quiet: the levelled tone is about -14. */
const QUIET_DB = -40

/**
 * Where each joint of `keeps` is in the output's audio. ffmpeg's concat lasts as long as the
 * longer stream of each part, and trimmed video lasts a whole number of frames, so silence of up
 * to one frame can follow a part's audio: a joint spans from the end of one part's audio to the
 * start of the next part.
 */
function joints(keeps: { start: number; end: number }[]): { start: number; end: number }[] {
  const found = []
  let at = 0
  for (const [i, k] of keeps.entries()) {
    const audio = k.end - k.start
    const video = (Math.ceil(k.end * FPS - 1e-6) - Math.ceil(k.start * FPS - 1e-6)) / FPS
    const next = at + Math.max(audio, video)
    if (i < keeps.length - 1) found.push({ start: at + audio, end: next })
    at = next
  }
  return found
}

/** The loudest 10 ms frame (dBFS RMS) of `path`'s audio within 10 ms of each range. */
async function loudestAround(
  path: string,
  ranges: { start: number; end: number }[],
): Promise<number[]> {
  const dir = await Deno.makeTempDir({ prefix: `video-cut-energy-` })
  try {
    const r = await run([`ffmpeg`, `-hide_banner`, ...energyArgs(path, `energy.txt`)], { cwd: dir })
    expect(r.code).toBe(0)
    const { times, levels } = parseEnergy(await Deno.readTextFile(join(dir, `energy.txt`)))
    return ranges.map((range) =>
      Math.max(
        ...[...times.keys()].filter((f) =>
          times[f] < range.end + 0.01 && times[f] + 0.01 > range.start - 0.01
        ).map((f) => levels[f]),
      )
    )
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
}

async function run(
  command: string[],
  options: { cwd?: string; env?: Record<string, string> } = {},
): Promise<{ code: number; out: string; err: string }> {
  const r = await new Deno.Command(command[0], {
    args: command.slice(1),
    ...options,
    stdout: `piped`,
    stderr: `piped`,
  })
    .output()
  const dec = new TextDecoder()
  return { code: r.code, out: dec.decode(r.stdout), err: withoutDownloads(dec.decode(r.stderr)) }
}

/** Drops the `Download …` lines Deno writes to stderr on a cold cache (as on CI); keeps the rest. */
function withoutDownloads(err: string): string {
  const ESC = String.fromCharCode(27)
  const plain = (line: string) => line.split(ESC).join(``).replace(/\[[\d;]*m/g, ``)
  return err.split(`\n`).filter((line) => !plain(line).startsWith(`Download `)).join(`\n`)
}

/** Integrated loudness (LUFS) and true peak (dBTP) of a file's audio, by ffmpeg's ebur128. */
async function loudness(path: string): Promise<{ integrated: number; truePeak: number }> {
  const r = await run([
    `ffmpeg`,
    `-hide_banner`,
    `-nostats`,
    `-i`,
    path,
    `-af`,
    `ebur128=peak=true`,
    `-f`,
    `null`,
    `-`,
  ])
  expect(r.code).toBe(0)
  const summary = r.err.slice(r.err.lastIndexOf(`Summary:`))
  return {
    integrated: Number(summary.match(/I:\s+(-?[\d.]+) LUFS/)![1]),
    truePeak: Number(summary.match(/Peak:\s+(-?[\d.]+) dBFS/)![1]),
  }
}

async function probe(path: string): Promise<{ seconds: number; width: number; height: number }> {
  const r = await run([
    `ffprobe`,
    `-v`,
    `error`,
    `-print_format`,
    `json`,
    `-show_format`,
    `-show_streams`,
    path,
  ])
  const data = JSON.parse(r.out)
  const video = data.streams.find((s: { codec_type: string }) => s.codec_type === `video`)
  return { seconds: Number(data.format.duration), width: video.width, height: video.height }
}

/**
 * The fixture's picture: a blue frame with a red "screen" and a green "face", each a solid colour,
 * so a sampled pixel says which region of the recording it came from.
 */
const LAYOUT = {
  screen: { x: 40, y: 40, width: 320, height: 180 },
  face: { x: 480, y: 200, width: 120, height: 120 },
}
const box = (r: { x: number; y: number; width: number; height: number }, color: string) =>
  `drawbox=x=${r.x}:y=${r.y}:w=${r.width}:h=${r.height}:color=${color}:t=fill`

/** A frame of `path` (at `at` seconds) as a function from a pixel to its colour's name. */
async function colours(path: string, at?: number): Promise<(x: number, y: number) => string> {
  const { width } = await probe(path)
  const r = await new Deno.Command(`ffmpeg`, {
    args: [
      `-v`,
      `error`,
      ...(at === undefined ? [] : [`-ss`, `${at}`]),
      `-i`,
      path,
      `-frames:v`,
      `1`,
      `-f`,
      `rawvideo`,
      `-pix_fmt`,
      `rgb24`,
      `-`,
    ],
    stdout: `piped`,
    stderr: `piped`,
  }).output()
  expect(r.code).toBe(0)
  return (x, y) => {
    const [red, green, blue] = r.stdout.slice((y * width + x) * 3, (y * width + x) * 3 + 3)
    const high = (v: number) => v > 150
    const low = (v: number) => v < 90
    if (high(red) && low(green) && low(blue)) return `red`
    if (low(red) && high(green) && low(blue)) return `green`
    if (low(red) && low(green) && high(blue)) return `blue`
    if (red < 40 && green < 40 && blue < 40) return `black`
    return `rgb(${red},${green},${blue})`
  }
}

/** Writes an executable fake; it refuses to run inside another fake, so it can never recurse. */
async function fakeBinary(bin: string, name: string, body: string): Promise<void> {
  const path = join(bin, name)
  await Deno.writeTextFile(
    path,
    `#!/bin/sh\n[ -n "$VIDEO_CUT_FAKE" ] && exit 97\nexport VIDEO_CUT_FAKE=1\n${body}\n`,
  )
  await Deno.chmod(path, 0o755)
}

Deno.test("video:cut turns a recording into a levelled long cut, one Short, captions, thumbnails, a Kdenlive project and drafts, re-renders without transcribing again, and stacks the Short by a layout", async (t) => {
  const dir = await Deno.makeTempDir({ prefix: `video-cut-flow-` })
  try {
    const clip = join(dir, `raw.mkv`)
    const out = join(dir, `cut`)
    const bin = join(dir, `bin`)
    await Deno.mkdir(bin)
    // The tone sounds while a word is spoken (0.4 s of every 0.5 s) and not in the pause or the
    // tail. Between words a faint floor (at most -61 dBFS) dips to nothing at 0.445 s of every
    // half second, so each gap has one quietest frame. PCM keeps that floor exact.
    const speaking = `lt(mod(t,0.5),0.4)*not(between(t,19.9,23))*lt(t,77.9)`
    const floor = `0.002*sin(2*PI*1000*t)*abs(mod(t,0.5)-0.445)*(1-${speaking})`
    const tone = `0.1*sin(2*PI*220*t)*${speaking}+${floor}`
    const fixture = await run([
      `ffmpeg`,
      `-y`,
      `-hide_banner`,
      `-loglevel`,
      `error`,
      `-f`,
      `lavfi`,
      `-i`,
      `color=c=blue:size=640x360:rate=25:duration=${SECONDS},${box(LAYOUT.screen, `red`)},${
        box(LAYOUT.face, `lime`)
      }`,
      `-f`,
      `lavfi`,
      `-i`,
      `aevalsrc=exprs='${tone}':s=48000:d=${SECONDS}`,
      `-c:v`,
      `libx264`,
      `-preset`,
      `ultrafast`,
      `-pix_fmt`,
      `yuv420p`,
      `-c:a`,
      `pcm_s16le`,
      clip,
    ]).catch((error) => ({ code: -1, out: ``, err: String(error) }))
    expect({ fixture: fixture.code, err: fixture.err }).toEqual({ fixture: 0, err: `` })

    await Deno.writeTextFile(join(dir, `whisper.json`), whisperJson())
    await Deno.writeTextFile(join(dir, `model.bin`), `fake model`)
    await Deno.writeTextFile(
      join(dir, `reply.txt`),
      `Here:\n\`\`\`json\n${JSON.stringify(EDIT_LIST)}\n\`\`\`\n`,
    )
    // whisper-cli writes <-of>.json; each run adds a line to whisper-calls.
    await fakeBinary(
      bin,
      `whisper-cli`,
      `echo run >> "${dir}/whisper-calls"\nwhile [ $# -gt 0 ]; do [ "$1" = -of ] && of=$2; shift; done\ncp "${dir}/whisper.json" "$of.json"`,
    )
    await fakeBinary(bin, `claude`, `echo run >> "${dir}/claude-calls"\ncat "${dir}/reply.txt"`)
    // The empty token keeps a developer's exported one from sending a run to a real server.
    const env = {
      PATH: `${bin}:${Deno.env.get(`PATH`)}`,
      WHISPER_MODEL: join(dir, `model.bin`),
      SEED_UPLOAD_TOKEN: ``,
    }
    const cut = () =>
      run([`deno`, `task`, `--quiet`, `video:cut`, clip, `demo`], { cwd: ROOT, env })
    const lines = async (name: string) =>
      (await Deno.readTextFile(join(dir, name)).catch(() => ``)).split(`\n`).filter(Boolean).length

    const first = await cut()
    expect({ code: first.code, err: first.err }).toEqual({ code: 0, err: `` })

    await t.step(
      `the long cut is the recording less the silences and the edit's cuts`,
      async () => {
        // KEEPS add up to 63.495 s; each part lasts at least its whole video frames, 63.53 s in
        // all (`joints`), and ffprobe measured 63.6 s.
        expect(Math.abs((await probe(join(out, `long.mp4`))).seconds - 63.6)).toBeLessThan(0.15)
      },
    )

    await t.step(
      `each of the long cut's eleven joints is quiet within 10 ms, as no cut lands inside a word`,
      async () => {
        const around = joints(KEEPS)
        expect(around.length).toBe(11)
        const levels = await loudestAround(join(out, `long.mp4`), around)
        expect({ levels, quiet: levels.every((level) => level <= QUIET_DB) }).toEqual({
          levels,
          quiet: true,
        })
      },
    )

    await t.step(
      `the brief lists the retake, and the captions hold only its last try`,
      async () => {
        expect(await Deno.readTextFile(join(out, `brief.md`))).toContain(
          `- [19] 48.0–50.4 s and [20] 50.5–52.9 s: 100% of the words match`,
        )
        const srt = await Deno.readTextFile(join(out, `long.srt`))
        expect(srt.match(/\btake0\b/g)?.length).toBe(1)
      },
    )

    await t.step(
      `the one Short is 1080x1920 and as long as the edit list says after the cuts`,
      async () => {
        const short = await probe(join(out, `short.mp4`))
        expect([short.width, short.height]).toEqual([1080, 1920])
        // 36–75 s snaps to 35.945–74.945; less the three cuts inside it that is 34.5 s, and
        // ffprobe measured 34.6 s.
        expect(Math.abs(short.seconds - 34.6)).toBeLessThan(0.15)
        expect(
          await Array.fromAsync(Deno.readDir(out), (e) => e.name).then((n) =>
            n.filter((x) => /^short.*\.mp4$/.test(x))
          ),
        )
          .toEqual([`short.mp4`])
      },
    )

    await t.step(
      `without a layout the Short is the centre crop: the screen's middle, and no face`,
      async () => {
        const at = await colours(join(out, `short.mp4`), 5)
        // The centre 202x360 of the 640x360 frame: x 219–421. The screen (x 40–360) fills the left
        // of rows 213–1173: (10, 700) is source (221, 131), (1070, 700) source (419, 131) right of
        // it, and (540, 1700) source (320, 319) below it. The face (x ≥ 480) is cut off.
        expect([at(10, 700), at(1070, 700), at(540, 1700), at(1070, 1300)]).toEqual([
          `red`,
          `blue`,
          `blue`,
          `blue`,
        ])
      },
    )

    await t.step(
      `three thumbnail candidates are written at 1280x720, the whole frame, each plain and with its text line`,
      async () => {
        const thumbs = await Array.fromAsync(Deno.readDir(out), (e) => e.name)
        expect(thumbs.filter((name) => name.startsWith(`thumb-`)).sort()).toEqual(
          [1, 2, 3].flatMap((n) => [`thumb-${n}-text.jpg`, `thumb-${n}.jpg`]),
        )
        for (const n of [1, 2, 3]) {
          for (const name of [`thumb-${n}.jpg`, `thumb-${n}-text.jpg`]) {
            const { width, height } = await probe(join(out, name))
            expect({ name, size: [width, height] }).toEqual({ name, size: [1280, 720] })
          }
          // The 640x360 frame doubled: screen at (200, 200), face at (1080, 520), blue elsewhere.
          const plain = await colours(join(out, `thumb-${n}.jpg`))
          expect([plain(200, 200), plain(1080, 520), plain(1200, 100)]).toEqual([
            `red`,
            `green`,
            `blue`,
          ])
          const text = await colours(join(out, `thumb-${n}-text.jpg`))
          let changed = 0
          for (let y = 560; y < 720; y += 2) {
            for (let x = 0; x < 1280; x += 2) if (text(x, y) !== plain(x, y)) changed++
          }
          expect({ n, hasText: changed > 300, changed }).toEqual({ n, hasText: true, changed })
        }
      },
    )

    await t.step(
      `the long cut and the Short are at -14 LUFS (±1) with a true peak at or under -1 dBTP`,
      async () => {
        for (const name of [`long.mp4`, `short.mp4`]) {
          const { integrated, truePeak } = await loudness(join(out, name))
          expect({ name, near: Math.abs(integrated + 14) <= 1, integrated }).toEqual({
            name,
            near: true,
            integrated,
          })
          expect({ name, underPeak: truePeak <= -1, truePeak }).toEqual({
            name,
            underPeak: true,
            truePeak,
          })
        }
      },
    )

    await t.step(`captions, the Kdenlive project and the drafts are written`, async () => {
      const srt = await Deno.readTextFile(join(out, `long.srt`))
      expect(srt).toContain(`1\n00:00:00,000 --> `)
      expect(/\bum\b/.test(srt)).toBe(false)
      expect(await Deno.readTextFile(join(out, `short.ass`))).toContain(`PlayResY: 1920`)
      const xml = await Deno.readTextFile(join(out, `demo.kdenlive`))
      const entries = [...xml.matchAll(/<entry producer="producer_v" in="(\d+)" out="(\d+)"\/>/g)]
      // KEEPS at 25 fps: in is round(start × 25), out is round(end × 25) − 1.
      expect(entries.map((e) => [+e[1], +e[2]])).toEqual([
        [0, 123],
        [136, 173],
        [211, 248],
        [274, 335],
        [361, 398],
        [424, 504],
        [572, 748],
        [786, 873],
        [899, 1198],
        [1261, 1498],
        [1524, 1748],
        [1774, 1954],
      ])
      expect(await Deno.readTextFile(join(out, `titles.md`))).toBe(
        `# Title options\n\n1. First title\n2. Second title\n3. Third title\n`,
      )
      expect(await Deno.readTextFile(join(out, `description.md`))).toBe(
        // 30 s and 60 s were cut; each chapter starts at the next kept moment, 22.2 and 47.2 s.
        `A test clip.\n\n0:00 Start\n0:22 Middle\n0:47 End\n`,
      )
      expect(await Deno.readTextFile(join(out, `transcript.md`))).toContain(`## Middle\n\n`)
    })

    await t.step(
      `a changed edit list renders again without running whisper or Claude again`,
      async () => {
        const list = JSON.parse(await Deno.readTextFile(join(out, `edit-list.json`)))
        list.cuts = list.cuts.filter((c: { reason: string }) => c.reason !== `retake`)
        await Deno.writeTextFile(join(out, `edit-list.json`), JSON.stringify(list))
        const again = await cut()
        expect({ code: again.code, err: again.err }).toEqual({ code: 0, err: `` })
        expect(again.out).toContain(`transcript: reusing`)
        expect(await lines(`whisper-calls`)).toBe(1)
        expect(await lines(`claude-calls`)).toBe(1)
        // The retake's 47.945–50.445 s, 2.5 s, is back in.
        expect(Math.abs((await probe(join(out, `long.mp4`))).seconds - 66.1)).toBeLessThan(0.15)
      },
    )

    await t.step(
      `with a layout the Short stacks the whole screen on top, a caption band, and the whole face below`,
      async () => {
        const layout = join(dir, `layout.json`)
        await Deno.writeTextFile(layout, JSON.stringify(LAYOUT))
        const stacked = await run(
          [`deno`, `task`, `--quiet`, `video:cut`, clip, `demo`, `--layout`, layout],
          { cwd: ROOT, env },
        )
        expect({ code: stacked.code, err: stacked.err }).toEqual({ code: 0, err: `` })
        const short = join(out, `short.mp4`)
        const { width, height } = await probe(short)
        expect([width, height]).toEqual([1080, 1920])
        const at = await colours(short, 5)
        // The 320x180 screen at 1080x606, rows 0–605; the caption band to 925; the 120x120 face at
        // 994x994 from x 43, rows 926–1919. Each region is red or green to its corners, and the
        // pad beside the face and the band's edge are black, so nothing around a region came in.
        expect({
          screen: [at(6, 6), at(540, 300), at(1073, 599)],
          band: [at(20, 700), at(20, 900)],
          face: [at(49, 932), at(540, 1423), at(1030, 1913)],
          pad: [at(20, 1423), at(1060, 1423)],
        }).toEqual({
          screen: [`red`, `red`, `red`],
          band: [`black`, `black`],
          face: [`green`, `green`, `green`],
          pad: [`black`, `black`],
        })
        expect(await Deno.readTextFile(join(out, `short.ass`))).toContain(`,60,60,1122,1`)
      },
    )

    await t.step(
      `with an upload token, the changes requested on the server are fetched and rendered`,
      async () => {
        const token = `tpu_flow-test-token`
        const list = JSON.parse(await Deno.readTextFile(join(out, `edit-list.json`)))
        const review = JSON.parse(await Deno.readTextFile(join(out, `review.json`)))
        // 70–71 s restored (one second more), and the Short ends at 70 s instead of 75.
        const answer = {
          cutVersion: 1,
          recordingSeconds: review.recordingSeconds,
          editList: {
            cuts: list.cuts.filter((c: { start: number }) => c.start !== 70),
            chapters: list.chapters,
            shorts: [{ start: 36, end: 70, title: `The short` }],
          },
        }
        const answers: Record<string, unknown> = {
          "/api/admin/blog/posts/by-slug/demo/videos": { postId: `p1` },
          "/api/admin/blog/posts/p1/videos/video/edit-list": answer,
        }
        const server = Deno.serve(
          { hostname: `127.0.0.1`, port: 0, onListen: () => {} },
          (request) => {
            const found = answers[new URL(request.url).pathname]
            const known = request.headers.get(`authorization`) === `Bearer ${token}`
            return found && known ? Response.json(found) : new Response(`no`, { status: 401 })
          },
        )
        try {
          const before = await probe(join(out, `long.mp4`))
          const shortBefore = await probe(join(out, `short.mp4`))
          const fetched = await run([`deno`, `task`, `--quiet`, `video:cut`, clip, `demo`], {
            cwd: ROOT,
            env: {
              ...env,
              SEED_UPLOAD_TOKEN: token,
              SEED_ADMIN_URL: `http://127.0.0.1:${server.addr.port}`,
            },
          })
          expect({ code: fetched.code, err: fetched.err }).toEqual({ code: 0, err: `` })
          expect(fetched.out).not.toContain(token)
          const longer = (await probe(join(out, `long.mp4`))).seconds - before.seconds
          expect(Math.abs(longer - 1)).toBeLessThan(0.15)
          // The Short loses 71–75 s (3.9 s after the joints' frames).
          const shorter = shortBefore.seconds - (await probe(join(out, `short.mp4`))).seconds
          expect(shorter).toBeGreaterThan(3)
        } finally {
          await server.shutdown()
        }
      },
    )
  } finally {
    await Deno.remove(dir, { recursive: true })
  }
})
