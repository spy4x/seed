/**
 * Video and poster encoding, loudness measurement and budget checks for
 * `docs/screenshots/admin-video.ts`.
 */
import { concatList, type Segment } from "./screencast.ts"

/** The delivered size, and the size budgets of each file. */
export const OUTPUT = { width: 1920, height: 1200 }
export const BUDGET = { webm: 4_000_000, mp4: 4_000_000, poster: 60_000, phonePoster: 25_000 }
/** The music under the video: a CC0 track, its source and licence in `MUSIC.md`. */
export const MUSIC = new URL(`admin-video-music.opus`, import.meta.url).pathname
/** How much quieter than the track the music plays, so it stays in the background. */
export const MUSIC_GAIN_DB = -5
/** The loudest mix the recorder accepts: integrated loudness in LUFS, true peak in dBFS. */
export const LOUDNESS = { integrated: -20, peak: -1 }
/** The still's width and height: `/features` draws it at most 672 px wide. */
export const POSTER = { width: 1280, height: 800 }
/** The opening frame at half size: the player's poster on `/admin`, on every screen. */
export const PHONE_POSTER = { width: 960, height: 600 }
export const FPS = 30
/** The longest the video may run, as the `demo-video` skill allows. */
export const MAX_SECONDS = 60

/** Runs ffmpeg and fails with its error output. */
async function ffmpeg(args: string[]): Promise<void> {
  const { success, stderr } = await new Deno.Command(`ffmpeg`, {
    args: [`-y`, `-hide_banner`, `-loglevel`, `error`, ...args],
    stdout: `null`,
  }).output()
  if (!success) throw new Error(`ffmpeg failed: ${new TextDecoder().decode(stderr)}`)
}

/**
 * Encodes `list` with the music under it, with the quality settings tried in order, until the file
 * fits its budget.
 */
async function encode(
  list: string,
  out: string,
  budget: number,
  codec: (quality: number) => string[],
  qualities: number[],
  seconds: number,
): Promise<number> {
  // The fps filter holds each frame for its listed duration; `-fps_mode cfr` loses seconds.
  // The screencast's PNGs are full range; browsers expect TV range, so the scale converts to it.
  const filters =
    `fps=${FPS},scale=${OUTPUT.width}:${OUTPUT.height}:flags=lanczos:out_range=tv,format=yuv420p`
  const music = [
    `atrim=0:${seconds.toFixed(3)}`,
    `volume=${MUSIC_GAIN_DB}dB`,
    `afade=t=in:d=1`,
    `afade=t=out:st=${(seconds - 2).toFixed(3)}:d=2`,
  ].join(`,`)
  for (const quality of qualities) {
    await ffmpeg([
      `-f`,
      `concat`,
      `-safe`,
      `0`,
      `-i`,
      list,
      `-i`,
      MUSIC,
      `-map`,
      `0:v`,
      `-map`,
      `1:a`,
      `-vf`,
      filters,
      `-af`,
      music,
      // Ends the video where the recording ended, not after the list's closing repeat.
      `-t`,
      seconds.toFixed(3),
      `-color_range`,
      `tv`,
      ...codec(quality),
      out,
    ])
    const { size } = await Deno.stat(out)
    if (size <= budget) return size
  }
  throw new Error(`${out} stays above its budget of ${budget} bytes`)
}

/** The integrated loudness (LUFS) and true peak (dBFS) of a file's sound, as EBU R 128 measures. */
async function loudness(file: string): Promise<{ integrated: number; peak: number }> {
  const { success, stderr } = await new Deno.Command(`ffmpeg`, {
    args: [
      ...[`-hide_banner`, `-nostats`, `-i`, file, `-map`, `0:a`],
      ...[`-af`, `ebur128=peak=true`, `-f`, `null`, `-`],
    ],
    stdout: `null`,
  }).output()
  const text = new TextDecoder().decode(stderr)
  const summary = text.slice(text.lastIndexOf(`Summary:`))
  const integrated = summary.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]
  const peak = summary.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]
  if (!success || !integrated || !peak) throw new Error(`ffmpeg could not measure ${file}: ${text}`)
  return { integrated: Number(integrated), peak: Number(peak) }
}

/** The length of a media file in seconds, as ffprobe reads it. */
async function duration(file: string): Promise<number> {
  const { success, stdout } = await new Deno.Command(`ffprobe`, {
    args: [`-v`, `error`, `-show_entries`, `format=duration`, `-of`, `csv=p=0`, file],
  }).output()
  const seconds = Number(new TextDecoder().decode(stdout))
  if (!success || !seconds) throw new Error(`ffprobe could not read the length of ${file}`)
  return seconds
}

/** A poster: a frame `play` returned, at `size`, as WebP within its budget. */
async function encodePoster(
  frame: string,
  out: string,
  size: { width: number; height: number },
  budget = BUDGET.poster,
): Promise<number> {
  for (const quality of [82, 74, 66, 58]) {
    await ffmpeg([
      `-i`,
      frame,
      `-vf`,
      `scale=${size.width}:${size.height}:flags=lanczos`,
      `-c:v`,
      `libwebp`,
      `-quality`,
      String(quality),
      out,
    ])
    const bytes = (await Deno.stat(out)).size
    if (bytes <= budget) return bytes
  }
  throw new Error(`${out} stays above its budget of ${budget} bytes`)
}

/**
 * Encodes the recorded segments and poster frames in `frames`, verifies length, file-size budgets
 * and loudness, and copies the finished files into `videoDir` and `posterDir`.
 */
export async function encodeAdminVideo(
  segments: Segment[],
  posterFrames: { still: string; opening: string },
  frames: string,
  videoDir: string,
  posterDir: string,
): Promise<void> {
  await Deno.mkdir(videoDir, { recursive: true })
  await Deno.mkdir(posterDir, { recursive: true })
  const list = `${frames}/list.txt`
  await Deno.writeTextFile(list, concatList(segments, FPS))
  const seconds = segments.reduce((sum, s) => sum + s.end - s.frames[0].at, 0)
  if (seconds > MAX_SECONDS) {
    throw new Error(`the video lasts ${seconds.toFixed(1)} s, over ${MAX_SECONDS} s`)
  }
  if (await duration(MUSIC) < seconds) {
    throw new Error(`the music lasts less than the video's ${seconds.toFixed(1)} s`)
  }
  // Both files are encoded and measured in the scratch folder first, so a file over its budget
  // or too loud leaves the committed ones as they are.
  const webm = await encode(
    list,
    `${frames}/admin-panel.webm`,
    BUDGET.webm,
    (crf) => [
      `-c:v`,
      `libsvtav1`,
      `-preset`,
      `4`,
      `-crf`,
      String(crf),
      `-g`,
      `300`,
      `-c:a`,
      `libopus`,
      `-b:a`,
      `96k`,
    ],
    [36, 40, 44, 48],
    seconds,
  )
  const mp4 = await encode(
    list,
    `${frames}/admin-panel.mp4`,
    BUDGET.mp4,
    (crf) => [
      `-c:v`,
      `libx264`,
      `-preset`,
      `slow`,
      `-tune`,
      `animation`,
      `-crf`,
      String(crf),
      `-pix_fmt`,
      `yuv420p`,
      `-c:a`,
      `aac`,
      `-b:a`,
      `128k`,
      `-movflags`,
      `+faststart`,
    ],
    [24, 26, 28, 30, 32],
    seconds,
  )
  const files = [`admin-panel.webm`, `admin-panel.mp4`]
  for (const file of files) {
    const sound = await loudness(`${frames}/${file}`)
    if (sound.integrated > LOUDNESS.integrated || sound.peak > LOUDNESS.peak) {
      throw new Error(
        `${file}'s music is too loud: ${sound.integrated} LUFS, peak ${sound.peak} dBFS`,
      )
    }
    console.log(`${file}: ${sound.integrated} LUFS, true peak ${sound.peak} dBFS`)
  }
  // The posters go through the scratch folder too, so a failed run changes no committed file.
  const posters = [
    `admin-panel-poster-${POSTER.width}.webp`,
    `admin-panel-poster-${OUTPUT.width}.webp`,
    `admin-panel-poster-${PHONE_POSTER.width}.webp`,
  ]
  const poster = await encodePoster(posterFrames.still, `${frames}/${posters[0]}`, POSTER)
  const opening = await encodePoster(posterFrames.opening, `${frames}/${posters[1]}`, OUTPUT)
  const phone = await encodePoster(
    posterFrames.opening,
    `${frames}/${posters[2]}`,
    PHONE_POSTER,
    BUDGET.phonePoster,
  )
  for (const file of files) await Deno.copyFile(`${frames}/${file}`, `${videoDir}${file}`)
  for (const file of posters) await Deno.copyFile(`${frames}/${file}`, `${posterDir}${file}`)
  console.log(
    `admin-panel: ${seconds.toFixed(1)} s, webm ${webm} B, mp4 ${mp4} B, ` +
      `posters ${poster} B, ${opening} B and ${phone} B. Now update apps/mpa/admin-video.ts.`,
  )
}
