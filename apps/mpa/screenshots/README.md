# Website screenshots and social images

`capture.ts` makes the product pictures of the public website and its Open Graph images. Its output
is committed: the website serves the files, nothing builds them at deploy time.

| Output                                       | What it is                                      |
| -------------------------------------------- | ----------------------------------------------- |
| `static/shots/<name>-<light\|dark>-<w>.webp` | Product screenshots, the themes and widths used |
| `static/og/<page>.png`                       | 1200×630 social card per page, from `og.html`   |
| `screenshots/.out/masters/`                  | Full-resolution PNG masters (gitignored)        |
| `screenshots/.out/cache/`                    | The two Geist fonts the cards use (gitignored)  |

## Run it

1. Start the development stack: run `deno task proxy:start` and `deno task dev` from the repository
   root. The script, and `deno task loops`, talk to the `DOMAIN` of `infra/envs/.env`
   (`http://app.localhost` without one); `SHOTS_APP_URL` changes it.
2. Have `cwebp` (libwebp), `magick` (ImageMagick 7) and `tar` on the `PATH`.
3. From `apps/mpa`: `deno task screenshots`.
   `deno task screenshots --og-only` renders only the social cards, from the shots already there.
4. Look at every picture before you commit it.

A screen that fails is listed at the end and the run exits 1; the others are still written.

## What it does

- Signs up Ada Lovelace, Grace Hopper, Linus Torvalds and Margaret Hamilton (all `@example.com`),
  with a password made per run. It deletes the four accounts first and again at the end, even when
  the run fails, through the development route `/api/test/cleanup-user`.
- Builds the group "Acme Studio" on Pro, five tags and six notes, each note written by its author,
  the way the e2e tests do. Pro comes from a signed webhook of the development billing provider,
  so no Stripe account is needed. Every id it makes is a UUID version 7.
- Gives Ada three notifications from three other groups and two-factor sign-in.
- Photographs each screen in the themes the site uses, with reduced motion, a hidden caret, no
  transitions, and a clock fixed a few minutes after the data was made, so every time reads "3
  minutes ago". It delivers only the pictures a page, a post or a link-preview card draws:
  `static/shots/` holds nothing else, bar the hand-made `pursekin-overview-*` files.

| Screen             | Form              | Themes      | Delivered widths |
| ------------------ | ----------------- | ----------- | ---------------- |
| `notes`            | desktop           | dark        | 1280, 800, 640   |
| `palette`          | desktop           | dark        | 800              |
| `profile-security` | desktop           | light, dark | 1280, 800, 640   |
| `group-members`    | desktop           | dark        | 1280, 800        |
| `billing`          | desktop           | light, dark | 1280, 800, 640   |
| `billing-plan`     | mobile, plan only | dark        | 780              |
| `notifications`    | desktop           | light, dark | 1280, 800, 640   |
| `activity`         | desktop           | light, dark | 1280, 800, 640   |

Desktop is a 1280×800 viewport at device scale 2, mobile a 390×844 viewport at device scale 3.
`billing-plan` keeps only the 390×208 part of the phone's billing tab that shows the plan, which is
all the launch blog post's billing picture draws.

## Feature loops

`loops.ts` (`deno task loops`, or `deno task loops offline` for one) records the four silent
loops the feature pages play: realtime sync, offline editing, the keyboard
shortcuts and instant screens (`speed`), once, in the dark theme, which the site shows in both of its themes. It needs the same
running stack, plus `ffmpeg` built with `libsvtav1` and `libx264`, and `cwebp`.

- It seeds the same four people and notes as `capture.ts`, and deletes them again at the end.
- Each clip plays in the real SPA at 720×450 CSS px (realtime and speed: two windows of 360 px
  side by side) at device scale 2, with a drawn pointer moved at a person's pace and key caps for shortcuts.
- `speed` puts a made-up "usual app" (`speed-usual-app.html`, served from a fake origin, no
  network) on the left, which shows a spinner for about a second before each note opens, next to
  the SPA on the right, both clicked at the same moments. It has no speed figures and no words: the
  site names the two halves above the clip, in the page's language.
- Chromium's screencast is played back at 15 frames a second. The clip ends with a half-second
  fade into its own first frame, so it loops without a jump.
- It writes `media/video/<name>-loop-dark.webm` (AV1) and `.mp4` (H.264), each under 600 KB, and
  the first frame as `static/video/<name>-loop-dark-<720|1440>.webp`, the poster.

## Size budgets

`cwebp` starts at quality 80 and steps down until a file fits: 90 KB for the notes hero at 1280,
70 KB for every other file. The whole `static/shots` folder stays under 2.5 MB. A social card is a
full-colour PNG when it fits 150 KB and a 256-colour one when it does not.

## Fonts

The cards use Geist Sans and Geist Mono from the `geist` npm package, pinned to 1.7.2 in
`capture.ts`. Each run checks both cached files against their SHA-512 hashes. If either is
missing or corrupt, the script downloads the package, verifies the archive before unpacking it
and checks both fonts again. A failed image load reports the screenshot path. Geist is under
the SIL Open Font License. `og.html` loads nothing from outside: capture.ts serves it, the fonts
and the screenshots from a made-up origin and blocks every other request.
