# Cutting a recording

`deno task video:cut` turns a talking-head recording into the finished cut with nothing done by
hand: the long video, one Short, captions, thumbnail candidates, a Kdenlive project and the
drafts to publish it. Everything runs on your machine; nothing is uploaded. With
`SEED_UPLOAD_TOKEN` set it also asks your server for a change requested in the admin panel
([Changing the cut](#changing-the-cut)). The code is `infra/scripts/video-cut.ts` (the steps) and
`video-cut-lib.ts` (the pure logic).

```sh
deno task video:cut <recording> <slug> [--out <dir>] [--layout <file>] [--no-claude] [--denoise] [--min-silence 0.8]
```

- `<slug>` names the Kdenlive project; one plain name, no `/` or `..`.
- `--out` is the work and output folder. By default it is `cut/` next to the recording, so
  `~/recordings/<slug>/raw.mkv` gives `~/recordings/<slug>/cut/`. The folder's `source.txt` names
  its recording, and a run on another recording in that folder stops before it touches a file:
  give each recording its own folder or its own `--out`.
- `--layout` names a layout file: where the screen and the face are in the recording, so the Short
  stacks them (see "The Short"). Without it, the Short is the recording's centre.
- `--no-claude` stops after the brief (see "Without Claude").
- `--denoise` adds ffmpeg's `afftdn` noise filter before the audio is levelled. Off by default.
- `--min-silence` is the shortest pause, in seconds, that is cut (at least 0.3).

## What it needs

| Tool                | Install                                                                                                          |
| ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `ffmpeg`, `ffprobe` | `sudo dnf install ffmpeg` (Fedora) or `sudo apt install ffmpeg` (Debian, Ubuntu)                                 |
| `whisper-cli`       | build [whisper.cpp](https://github.com/ggml-org/whisper.cpp) and copy `build/bin/whisper-cli` to `~/.local/bin/` |
| a model             | `ggml-small.en.bin` in `~/.local/share/whisper.cpp/models/`, or any model path in `WHISPER_MODEL`                |
| `claude`            | Claude Code, signed in with your subscription. Not needed with `--no-claude`                                     |

A missing tool or model stops the command with its name and the line that installs it.

## The steps

Each step leaves files in the work folder, and a rerun picks up from them.

1. **Transcript.** ffmpeg extracts 16 kHz mono audio and whisper.cpp writes word times
   (`--output-json-full`), kept as `transcript.json`. Skipped when `transcript.json` exists.
2. **Silences.** A pause between words longer than `--min-silence` is cut, keeping 0.2 s of quiet
   on each side.
3. **Edit list.** `brief.md` is the transcript with numbered segments, the retake candidates
   (below) and what to return. With
   `edit-list.json` already in the folder, that list is used. Otherwise `claude -p` answers the
   brief (no API key: your Claude Code subscription), the raw reply is kept in `claude-reply.txt`,
   and the list is saved as `edit-list.json` only when it is valid. An invalid list stops the
   command with every problem and the range it concerns. With `SEED_UPLOAD_TOKEN` set, a change
   requested in the admin panel becomes `edit-list.json` first
   ([Changing the cut](#changing-the-cut)).
4. **Render.** Every cut point first moves to a quiet moment (see "Clean cuts"); ffmpeg measures
   the audio for it once and keeps the result as `energy.txt`. Then ffmpeg cuts the long video and
   one Short (1080x1920, stacked by the layout or cut from the centre, captions burned in; see
   "The Short"). Always runs, so a changed edit list renders again.
5. **Audio.** Both videos are levelled in two loudnorm passes to −14 LUFS with a true peak of at
   most −1 dBTP: the first measures, the second applies one linear gain, or loudnorm's dynamic
   levelling when one gain would push the peak over. loudnorm aims at −1.5 dBTP, since the AAC
   encode after it adds about 0.2 dB. The video is copied.
6. **Thumbnails and drafts.** Three thumbnail candidates from the long cut (see "Thumbnails"),
   then titles, description and transcript for publishing (below). Claude's titles and
   description are used when the edit list has them; otherwise they are drafted from the
   transcript.

## The Short

Without `--layout`, the Short is the centre 9:16 of the recording, scaled to 1080x1920, with the
captions 420 px above the bottom edge, clear of the app's buttons. On a screen-and-face recording
that shows half the screen and no face.

With `--layout <file>`, the Short is stacked: the screen region on top, as wide as the Short, the
captions in a 320 px band below it, and the face region in the rest. Each region is scaled whole
with its aspect kept and padded with black, never cropped. A screen region too tall for that is
scaled down until the face keeps at least 640 px.

The layout file is JSON with two rectangles in the recording's own pixels, both required:
`docs/video-layout.example.json` is the one for a 1920x1080 OBS scene with the screen on the left
three quarters and the face in the bottom-right corner.

```json
{
  "screen": { "x": 0, "y": 0, "width": 1440, "height": 1080 },
  "face": { "x": 1440, "y": 600, "width": 480, "height": 480 }
}
```

`x` and `y` are the top-left corner, counted from the recording's top-left. The command reads the
file right after it probes the recording, before anything long runs, and stops with the file's
name and the rectangle at fault when the file is over 64 KiB or not JSON, a key is missing or
unknown, a value is not a whole number, a size is not positive or a corner is negative, or a
rectangle reaches past the recording's width or height. One layout serves every recording made
with the same scene.

## Thumbnails

Three candidates at 1280x720, each as `thumb-<n>.jpg` and, with one line of text over its lower
part, `thumb-<n>-text.jpg`. They are taken at the first three chapter starts in the cut; with fewer
chapters, evenly spread times of the cut (a quarter, a half, three quarters) fill the rest, away
from the chapters where the cut is long enough. From 0.5 s to 2.5 s after each time (moved back to
fit inside the cut), ffmpeg's `blurdetect` rates four frames a second and the sharpest is used.
The whole 16:9 frame is used, scaled and never cropped, so the face stays in. The text line is the
chapter's title, or for a filled-in time the edit list's first title option, or the Short's title
when it has none. The text is burned in with the same font as the captions; nothing is generated.

## Retakes

You record in one take and say a sentence again when it comes out wrong. The brief tells Claude
that the last complete try is the one to keep, and to cut every earlier try with the reason
`retake`. To help, the script lists retake candidates under their own heading: neighbouring
segments (each with the next two) that share at least 60% of the shorter one's words in order,
ignoring case and punctuation, when the shorter has three words or more. A first try that stops
early counts, since it is the start of the next. Claude decides; the script never cuts a retake by
itself.

## Clean cuts

No cut lands inside a word, and no joint clicks:

- **Cut points move to quiet moments.** Every edge of a kept range, except the recording's start
  and end, belongs to the gap between the words around it; an edge inside a word belongs to the
  gap at that word's nearer edge. It lands on the quietest 10 ms of audio within 0.1 s of there,
  so the 0.2 s of quiet kept around a silence stays. The search may reach into a word, but never
  past its middle: Whisper's word times can be tens of milliseconds off, and in connected speech
  they touch. On equally quiet moments, one inside the gap wins, then the one nearest the cut.
  Ranges that meet merge, and kept slivers under 0.1 s are dropped. The long cut, the Short and the
  Kdenlive project use the same moved ranges.
- **Each kept range fades in and out over 20 ms**, so a joint never clicks.

The quiet is measured in one ffmpeg pass: the RMS level of every 10 ms, about 30 MB of
`energy.txt` per hour of recording. A file over 64 MiB (a bit over two hours) is not read. Without
an audio stream, a failed measure or an unusable file, the command says so and snaps by word times
alone: to the middle of the gap within 0.1 s, or where touching words meet. It never stops for it.

## The files it writes

| File                          | What                                                                  |
| ----------------------------- | --------------------------------------------------------------------- |
| `long.mp4`, `long.srt`        | The long cut and its captions                                         |
| `short.mp4`, `short.ass`      | The Short and its burned-in captions                                  |
| `thumb-1.jpg` … `thumb-3.jpg` | Thumbnail candidates; `thumb-<n>-text.jpg` adds the text line         |
| `<slug>.kdenlive`             | The long cut as a Kdenlive project, chapters as guides                |
| `titles.md`                   | Three title options                                                   |
| `description.md`              | The description, ending with the chapters as YouTube timestamps       |
| `transcript.md`               | The cut's words under their chapter titles: raw material for the post |
| `transcript.json`             | whisper.cpp's word times                                              |
| `energy.txt`                  | The audio's RMS level per 10 ms, where the cuts find quiet moments    |
| `brief.md`, `edit-list.json`  | The request for the edit list, and the list                           |
| `claude-reply.txt`            | Claude's raw reply, when Claude was asked                             |
| `edit-list.previous.json`     | The list a change from the admin panel replaced                       |
| `edit-list.requested.json`    | The last change from the admin panel applied, so it is applied once   |
| `review.json`                 | Words, kept ranges, cuts with reasons, chapters, Short, titles: sent  |

## Sending the cut

`deno task video:send` sends a finished cut to a blog post as a draft. Nothing is approved or
published: an operator reviews the draft in the admin panel.

```sh
export SEED_ADMIN_URL=https://admin.example.com  # the admin host
export SEED_UPLOAD_TOKEN=tpu_...                 # an upload token (docs/blog.md, "The upload token")
deno task video:send <slug> <folder>             # the post's slug, the folder video:cut wrote
```

- **What goes up.** `long.mp4` as the post's video and `short.mp4` as its Short, each in parts
  straight to the file store. Then the long video's title (the first option of `titles.md`), its
  description (`description.md`) and the chapters read from the description's timestamp lines.
  Last, `review.json` (what was cut and why, in recording seconds) for the cut it sent or found,
  whatever its status; a rerun sends it again. A folder without one logs a line and goes on, and a
  file over 4 MiB stops the command, naming it.
- **Captions and thumbnails.** `long.srt`, converted to WebVTT, becomes the long cut's captions,
  only while it is a draft; an approved or published cut keeps its captions. The six candidates
  `thumb-<n>.jpg` and `thumb-<n>-text.jpg` are stored with the long cut in any status, and a new
  cut clears them. A missing file logs a line; a `long.srt` over 1 MiB or an image over 2,000,000
  bytes stops the command, naming it. The operator picks one on the post's video page
  ([blog.md, "The video page"](blog.md#the-video-page)).
- **Resuming.** Stopped halfway, the same command picks up where it left off: the server lists the
  parts it already has and only the missing ones are sent. A file the server already holds as the
  current cut, with the same size, is skipped, so a rerun after a finished send sends nothing.
  A changed file goes up as a new cut and is a draft again.
- **An approved cut** keeps its text: send a new cut to change it.
- **At the end** it prints the admin link to the post.
- **Errors.** A missing or refused token names `SEED_UPLOAD_TOKEN`; a missing address names
  `SEED_ADMIN_URL`. The token is never printed.
- **Not sent.** The chosen thumbnail: the operator picks a candidate, or uploads another image, on
  the post's video page.

The tests (`infra/scripts/video-send.test.ts`) drive the whole command against a fake server.

## Changing the cut

Edit `edit-list.json` (drop a cut, move the Short, rename a chapter) and run the same command
again. It reuses `transcript.json` and `energy.txt` and renders everything again. Delete
`edit-list.json` to ask Claude again, or `transcript.json` to transcribe again.

A change requested on the post's video page in the admin panel needs no retyping. On the machine
that has the recording, run the cut with the same arguments as before, then send it:

```sh
export SEED_ADMIN_URL=https://admin.example.com  # the admin host
export SEED_UPLOAD_TOKEN=tpu_...                 # an upload token (docs/blog.md, "The upload token")
deno task video:cut <recording> <slug>           # <slug> must be the post's slug
deno task video:send <slug> <folder>             # sending the new cut clears the request
```

- The requested list replaces `edit-list.json`, with that file's `description` kept and the old
  file saved as `edit-list.previous.json`. Claude is not asked.
- A request already applied is not applied again, so an edit you make to `edit-list.json`
  afterwards stays.
- The command says when nothing is requested, or when the request is for a recording of another
  length, and cuts with the folder's list.
- A server it cannot reach or that refuses the token stops the command. Unset `SEED_UPLOAD_TOKEN`
  to cut without asking.

## Without Claude

`--no-claude` writes `brief.md` and stops. An agent in a Claude Code session reads it, writes its
JSON answer to `edit-list.json` in the same folder, and runs the command again: the transcript is
reused and the cut renders. An `edit-list.json` that is already there is used with or without the
flag.

## Tests

`infra/scripts/video-cut-lib.test.ts` and `video-cut.test.ts` (the steps against fake tools) run
in `deno task test`. `deno task video:test` runs the whole command on a generated 80 s clip with
fake `whisper-cli` and `claude` and real ffmpeg: it measures the loudness of both outputs, checks
that each of the long cut's eleven joints is quiet, that a retake leaves only its last try, that
the Short is the centre crop without a layout and holds the whole screen and the whole face with
one, and that the six thumbnails are 1280x720 with the text line only in the text versions. It
needs ffmpeg, so CI runs it in its own `video` step, only when a pull request changes the tool.
