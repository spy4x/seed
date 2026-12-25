/// <reference lib="deno.ns" />
/**
 * Records the admin panel video of the public website's `/admin` page: the videos go to
 * `apps/mpa/media/video/` (served by `apps/mpa/routes/video/[file].ts`), the two posters and one
 * still to `apps/mpa/static/video/`. The Dashboard, one support case end to end, then short
 * glimpses of the other screens, in the dark theme, with burned-in captions, a "Sample data" label
 * on every screen, a zoom in each shot on what its caption is about, a title and an end card, and
 * soft music under it all (`admin-video-music.opus`, see `MUSIC.md`). The still on `/features`,
 * `admin-panel-users-1280.webp`, is the Users list without any of that; the 1920 px poster, for the
 * JSON-LD and the video sitemap, is the Dashboard the video opens on, without any of that either,
 * and the player on `/admin` shows the same frame at 960 px on every screen
 * (`admin-panel-poster-960.webp`, at most 25 KB). The shot list and the copy are on issues #279,
 * #285 and #1169. It lasts at most 60 s, and each file stays within 4 MB.
 *
 * After a run, update `apps/mpa/admin-video.ts` with what it prints and what the new cut shows: the
 * length in seconds, the MP4's size, the sound, the upload date and one transcript line per shot.
 * The website's caption, the player's label, the JSON-LD and the sitemap all read from there.
 *
 * Needs a stack of its own on loopback, never the live server, and not the compose stack, whose
 * Traefik hands the API Docker's addresses, which the recording refuses. Start it as
 * `infra/scripts/e2e-local.sh` does, with these differences:
 *
 * 1. Own Postgres and Valkey containers, the script's environment (`ENV=dev`, `DOMAIN` and
 *    `ADMIN_DOMAIN` with their ports), then `deno task db:migrate` and `deno task db:seed` with
 *    `SEED_PASSWORD` set. The video shows the seed's fake example.com people, groups and customers.
 * 2. Run the API as a release build runs: `APP_VERSION` (a release tag, or `main` until Seed has
 *    one) and `APP_COMMIT` (`git rev-parse origin/main` after a `git fetch`, so it exists on
 *    GitHub), which System shows.
 * 3. Start the file store, API, worker, both dev servers and both proxies. The worker keeps the
 *    real file store's settings, so System says everything is working.
 * 4. Give each proxy a `CLIENT_ADDRESS`, and add that name to its `--allow-env`: `203.0.113.24`
 *    for the app host (the person's sign-ins), `198.51.100.7` for the admin host (the operator).
 * 5. Record, with the seed's password and the same version:
 *
 * ```sh
 * APP_URL=http://app.localhost:<port> ADMIN_URL=http://admin.localhost:<port> SEED_PASSWORD=… \
 *   APP_VERSION=main deno task video:admin
 * ```
 *
 * First the seeded person the video follows, Claire Hartley, gets a password the way a person
 * does: the product app mails her a reset code (read back through the development-only
 * `/api/test/last-mail`), and the reset sets a new random password. She then signs in from a phone
 * and a desktop browser, so her page has sessions to end. Then `admin@example.com` signs in and the
 * recording starts. Each run adds those sign-ins and one "Sessions ended" row to the audit log.
 * The product sends an address at most three reset mails an hour asked from one network, so a
 * fourth run from the same network within the hour stops with a message saying so.
 * Needs `ffmpeg` with libsvtav1, libopus, libx264 and libwebp on the PATH. `CHROME_PATH` points
 * Playwright at a Chromium already on disk instead of its own download.
 *
 * How it records: Chrome's screencast sends a 2560×1600 frame each time the page paints, which
 * stays sharp where Playwright's own video would blur the text. The zooms, the captions, the label,
 * the pointer and the cards are drawn into the page itself (`admin-video-overlay.ts`); ffmpeg only
 * joins the shots, holds each frame until the next one, lays the music under it (trimmed to the
 * video, faded in over 1 s and out over 2 s, quieter by `MUSIC_GAIN_DB`) and encodes
 * (`admin-video-encode.ts`). It refuses a mix louder than `LOUDNESS`. Before publishing, look at
 * stills of the result (`ffmpeg -i admin-panel.mp4 -vf fps=2 still-%03d.png`) for anything that is
 * not sample data.
 */
import { chromium, devices, type Locator, type Page } from "playwright"
import { h } from "preact"
import { renderToString } from "preact-render-to-string"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { BrandMark } from "@spy4x/preact-ui/brand-mark"
import { IconSprout } from "@spy4x/preact-icons"
import { checkAddresses } from "./admin-video-addresses.ts"
import { clickLike, moveLike, typeLike } from "./human-mouse.ts"
import { Recorder } from "./screencast.ts"
import {
  box,
  caption,
  dataUrl,
  fillAboveCaption,
  overlayScript,
  pause,
  settle,
  union,
  unzoom,
  video,
  VIEWPORT,
  zoomOn,
} from "./admin-video-overlay.ts"
import { encodeAdminVideo, POSTER } from "./admin-video-encode.ts"

const ADMIN_URL = Deno.env.get(`ADMIN_URL`) ?? `http://admin.localhost`
const APP_URL = Deno.env.get(`APP_URL`) ?? `http://app.localhost`
const SEED_PASSWORD = Deno.env.get(`SEED_PASSWORD`)
if (!SEED_PASSWORD) throw new Error(`SEED_PASSWORD is required: the seed's shared password`)
/** The release version the recorded API reports on System, as a release build does. */
// `?? ""` keeps the type a string inside functions, where the check below no longer narrows it.
const VERSION = Deno.env.get(`APP_VERSION`) ?? ``
if (!VERSION) {
  throw new Error(`APP_VERSION is required: the version the stack's API runs with (see the header)`)
}
for (const [name, url] of [[`ADMIN_URL`, ADMIN_URL], [`APP_URL`, APP_URL]]) {
  if (!/^https?:\/\/([a-z0-9-]+\.)*localhost(:\d+)?$/.test(url)) {
    throw new Error(`${name} must be a local host such as http://app.localhost, not ${url}`)
  }
}

const VIDEO_DIR = new URL(`../../apps/mpa/media/video/`, import.meta.url).pathname
const POSTER_DIR = new URL(`../../apps/mpa/static/video/`, import.meta.url).pathname
const FONT = new URL(`../../apps/mpa/static/fonts/geist-sans.var.woff2`, import.meta.url)
const ADMIN_EMAIL = `admin@example.com`
/** The seeded person the support case follows, and what the operator types to find her. */
const PERSON = { name: `Claire Hartley`, email: `claire.hartley@example.com`, search: `hartley` }

/** A POST to the product app's API as its own pages send it, from a browser with `userAgent`. */
async function post(
  path: string,
  body: unknown,
  userAgent?: string,
  cookie?: string,
): Promise<Response> {
  return await fetch(`${APP_URL}/api${path}`, {
    method: `POST`,
    headers: {
      "Content-Type": `application/json`,
      Origin: APP_URL,
      "Sec-Fetch-Site": `same-origin`,
      ...(userAgent ? { "User-Agent": userAgent } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  })
}

/**
 * Gives {@link PERSON} a fresh random password through the product's own reset flow, then signs her
 * in from a phone and a desktop browser, so her page lists two sessions for the video to end. The
 * API names each device from the user agent it sees.
 */
async function signInPerson(): Promise<void> {
  const lastMail = async () => {
    const response = await post(`/test/last-mail`, { email: PERSON.email })
    return response.ok ? await response.json() as { subject: string; text: string } : null
  }
  // A mail from an earlier run carries a spent code: wait for one that differs from it.
  const before = (await lastMail())?.text
  const forgot = await post(`/auth/password/forgot`, {
    email: PERSON.email,
    [HONEYPOT_FIELD_NAME]: ``,
  })
  if (forgot.status === 429) {
    throw new Error(
      `${PERSON.email} had too many reset mails this hour already; record again later`,
    )
  }
  if (!forgot.ok) throw new Error(`the reset request answered ${forgot.status}`)
  await forgot.body?.cancel()
  // The reset belongs to the browser that asked, through this cookie.
  const cookie = forgot.headers.getSetCookie().map((line) => line.split(`;`)[0]).join(`; `)
  let code: string | null = null
  const deadline = Date.now() + 30_000
  while (!code && Date.now() < deadline) {
    const mail = await lastMail()
    const fresh = mail?.subject === `Your code to reset your password` && mail.text !== before
    code = fresh ? mail.text.match(/^([A-Za-z0-9_-]{8})$/m)?.[1] ?? null : null
    if (!code) await new Promise((resolve) => setTimeout(resolve, 500))
  }
  if (!code) {
    throw new Error(`no reset mail reached ${PERSON.email} within 30 s; is the worker running?`)
  }
  const password = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18))))
  const verified = await post(`/auth/password/reset/verify`, { code }, undefined, cookie)
  if (!verified.ok) throw new Error(`the reset code answered ${verified.status}`)
  const { token } = await verified.json() as { token: string }
  const reset = await post(
    `/auth/password/reset`,
    { token, newPassword: password },
    undefined,
    cookie,
  )
  if (!reset.ok) throw new Error(`the reset answered ${reset.status}: ${await reset.text()}`)
  for (const device of [`iPhone 15`, `Desktop Firefox`]) {
    const response = await post(
      `/auth/password/check`,
      { login: PERSON.email, password },
      devices[device].userAgent,
    )
    if (!response.ok) throw new Error(`${PERSON.name}'s sign-in answered ${response.status}`)
    await response.body?.cancel()
    // The app's first request after a sign-in, which also marks her as seen.
    const cookie = response.headers.getSetCookie().map((line) => line.split(`;`)[0]).join(`; `)
    const me = await fetch(`${APP_URL}/api/auth/me`, {
      headers: { Cookie: cookie, "User-Agent": devices[device].userAgent },
    })
    if (!me.ok) throw new Error(`${PERSON.name}'s first request answered ${me.status}`)
    await me.body?.cancel()
  }
}

/** The screens the video opens, by path and page title; the warm-up visits each. */
const SCREENS = [
  [`/`, `Dashboard`],
  [`/users`, `Users`],
  [`/newsletter`, `Newsletter`],
  [`/blog`, `Blog`],
  [`/jobs`, `Jobs`],
  [`/audit`, `Audit log`],
  [`/billing`, `Billing`],
  [`/system`, `System`],
] as const

/**
 * The customer the Billing shot opens: the one whose history holds the demo data's refund
 * (`apps/worker/demo/fake-data.ts`, "What the operator did"). The warm-up finds it.
 */
let customer = ``

/**
 * Signs the administrator in through the form, then opens every screen once so none loads slowly.
 */
async function signInAndWarmUp(page: Page): Promise<void> {
  // A fresh development server optimizes its dependencies on the first load and reloads the page,
  // which can take longer than Playwright's default 30 s.
  await page.goto(`/sign-in`, { timeout: 120_000 })
  await page.locator(`[data-e2e=auth-form-login]`).fill(ADMIN_EMAIL)
  await page.locator(`[data-e2e=auth-form-password]`).fill(SEED_PASSWORD!)
  await page.locator(`[data-e2e=auth-form-submit]`).click()
  await page.getByRole(`heading`, { level: 1, name: `Dashboard` }).waitFor({ timeout: 120_000 })
  for (const [path, name] of SCREENS) {
    await page.goto(path)
    await page.getByRole(`heading`, { level: 1, name }).waitFor({ timeout: 120_000 })
    await page.waitForLoadState(`networkidle`)
  }
  // The person page and a group's page load their own code on first use.
  await page.goto(`/users?q=${encodeURIComponent(PERSON.search)}`)
  await page.getByRole(`link`, { name: PERSON.name }).click()
  await page.getByRole(`heading`, { level: 1, name: PERSON.name }).waitFor({ timeout: 120_000 })
  // So is a customer's billing page.
  // The demo data gives the refund to a different customer depending on the day it was seeded,
  // so open each customer until one shows it.
  const rows = page.locator(`table tbody tr a`)
  for (let i = 0; !customer; i++) {
    await page.goto(`/billing`)
    await rows.first().waitFor({ timeout: 120_000 })
    if (i >= await rows.count()) throw new Error(`No customer in the demo data shows a refund`)
    await rows.nth(i).click()
    await page.waitForURL(/\/billing\/./, { timeout: 120_000 })
    const heading = page.getByRole(`heading`, { level: 1 })
    await heading.waitFor({ timeout: 120_000 })
    // The history and the last payment render after the heading; both can say "refunded".
    await page.locator(`#admin-billing-history`).waitFor({ timeout: 120_000 })
    await page.locator(`[data-e2e=admin-billing-payment], [data-e2e=admin-billing-payment-error]`)
      .waitFor({ timeout: 120_000 })
    await page.waitForLoadState(`networkidle`)
    if (await page.getByText(/refunded$/).count()) customer = (await heading.innerText()).trim()
  }
}

const H = VIEWPORT.height

/** Scrolls `target` to the middle of the frame, as a person scrolls down to it. */
async function scrollTo(page: Page, target: Locator): Promise<void> {
  await target.evaluate((el) => el.scrollIntoView({ behavior: `smooth`, block: `center` }))
  await pause(page, 800)
}

/** The brand mark of the cards: the website header's own component. */
const BRAND = renderToString(h(BrandMark, { Icon: IconSprout, name: `Seed` }))

/**
 * Plays the shot list into the recorder. Every shot starts on a settled screen, shows its caption
 * for at least 2.5 seconds, and ends with a hard cut; nothing between shots is kept. Returns the
 * posters' frames: the cropped still of the Users list, and the Dashboard the video opens on.
 */
async function play(
  page: Page,
  rec: Recorder,
  frames: string,
): Promise<{ still: string; opening: string }> {
  const pointer = { x: 1100, y: 700 }
  await page.mouse.move(pointer.x, pointer.y)
  const shot = async (text: string | null, body: () => Promise<void>) => {
    await settle(page)
    await rec.begin()
    if (text) await caption(page, text)
    await body()
    rec.end()
    await caption(page, null)
  }
  /** A hard cut inside a shot, over a page that is still loading; the caption stays. */
  const cut = async (loaded: () => Promise<void>) => {
    rec.end()
    await loaded()
    await settle(page)
    await rec.begin()
  }
  /**
   * Glides to `target`, scrolling it into view as `clickLike` does, and presses the button
   * without letting go: a shot that ends on a link ends here, before the next page starts loading,
   * and the release follows after the cut.
   */
  const press = async (target: Locator) => {
    await target.waitFor()
    let found = await box(target)
    if (found.y < 96 || found.y + found.height > H - 48) {
      const delta = Math.round(found.y + found.height / 2 - H / 2)
      await page.evaluate(`scrollBy({ top: ${delta}, behavior: "smooth" })`)
      await pause(page, 800)
      found = await box(target)
    }
    await moveLike(page, pointer, {
      x: Math.round(found.x + found.width / 2),
      y: Math.round(found.y + found.height / 2),
    })
    await pause(page, 150)
    await page.mouse.down()
    await pause(page, 350)
  }
  const card = (content: { title: string; sub?: string } | null) =>
    video(page, `__video.card(${JSON.stringify(content && { ...content, brand: BRAND })})`)

  // The `/features` still, off the record: the Users list without the layer, cropped from the
  // page's title to its right edge, so it carries no text of ours, leaves the rail out and cuts no
  // word.
  await page.goto(`/users`)
  await page.getByRole(`heading`, { level: 1, name: `Users` }).waitFor()
  await settle(page)
  await video(page, `__video.bare(true)`)
  const heading = await box(page.getByRole(`heading`, { level: 1, name: `Users` }))
  const width = Math.round(VIEWPORT.width - heading.x + 16)
  const height = Math.round(width * POSTER.height / POSTER.width)
  if (height > H) throw new Error(`the poster's crop runs past the page`)
  const poster = `${frames}/poster.png`
  await page.screenshot({
    path: poster,
    clip: { x: VIEWPORT.width - width, y: 0, width, height },
  })
  await video(page, `__video.bare(false)`)

  // 0. Title card, over the Dashboard it cuts to. First, off the record, the player's poster: the
  // Dashboard without the layer, so no pointer, caption or label.
  await page.goto(`/`)
  await page.getByRole(`heading`, { level: 1, name: `Dashboard` }).waitFor()
  await page.locator(`[data-e2e=admin-chart-active]`).waitFor()
  await settle(page)
  await video(page, `__video.bare(true)`)
  const opening = `${frames}/opening.png`
  await page.screenshot({ path: opening })
  await video(page, `__video.bare(false)`)
  await card({
    title: `Seed's admin panel, built for support work`,
    sub: `Part of Seed. Free and MIT-licensed.`,
  })
  await shot(null, () => pause(page, 3000))
  await card(null)

  // 1. Dashboard: the top of the screen, then down to the chart of who was active each day, zoomed.
  await shot(`The last 30 days at a glance`, async () => {
    await pause(page, 2000)
    const chart = page.locator(`[data-e2e=admin-chart-active]`)
    await scrollTo(page, chart)
    await zoomOn(page, await box(chart))
    await pause(page, 2600)
  })
  await unzoom(page)
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Users` }), H)
  await page.getByRole(`heading`, { level: 1, name: `Users` }).waitFor()
  await moveLike(page, pointer, { x: 1100, y: 700 })

  // 2. Users: the filter bar's search narrows the list to the Hartleys as the operator types,
  // zoomed in on the bar and the results.
  await shot(`Find anyone, then filter by status, account or role`, async () => {
    await pause(page, 500)
    const filters = page.locator(`[data-e2e=admin-users-filters]`)
    const field = filters.locator(`[data-e2e=filter-search]`)
    await typeLike(page, pointer, field, PERSON.search, H)
    // The seed has exactly three people named Hartley; the list narrows to them.
    await page.getByText(/^3 people$/).waitFor()
    await pause(page, 500)
    const last = page.locator(`table tbody tr`).last().locator(`td`).first()
    // The search field and the filters beside it, down to the last Hartley.
    const role = await box(filters.getByRole(`button`, { name: /Role/ }))
    const bar = await box(field)
    await zoomOn(page, union(bar, role, await box(last)))
    await pause(page, 2400)
    await video(page, `__video.unzoom()`)
    await pause(page, 700)
    await press(page.getByRole(`link`, { name: PERSON.name }))
  })
  await page.mouse.up()

  // 3. The person's page on its Sessions tab, opened off the record, zoomed in on the tabs and her
  // two sessions.
  await page.getByRole(`heading`, { level: 1, name: PERSON.name }).waitFor()
  await clickLike(page, pointer, page.getByRole(`tab`, { name: /Sessions/ }), H)
  const sessions = page.locator(`[data-e2e=admin-user-sessions]`)
  await sessions.locator(`li`).first().waitFor()
  checkAddresses(`The Sessions tab`, await sessions.innerText())
  await shot(`Sign-in methods, sessions, groups and history`, async () => {
    await pause(page, 300)
    const tabs = await box(page.getByRole(`tablist`))
    await zoomOn(page, { ...union(tabs, await box(sessions)), width: Math.min(tabs.width, 740) })
    await pause(page, 3200)
  })
  await unzoom(page)

  // 4. End all sessions: the confirmation, zoomed in, then confirmed.
  await shot(`Every action asks first`, async () => {
    await clickLike(page, pointer, page.locator(`[data-e2e=admin-sessions-end-all-open]`), H)
    const dialog = page.locator(`[data-e2e=admin-action-dialog]`)
    await dialog.waitFor()
    await pause(page, 400)
    const submit = await box(page.locator(`[data-e2e=admin-action-submit]`))
    await moveLike(page, pointer, {
      x: Math.round(submit.x + submit.width / 2),
      y: Math.round(submit.y + submit.height / 2),
    })
    await pause(page, 200)
    await zoomOn(page, await box(dialog))
    await pause(page, 2600)
    await video(page, `__video.unzoom()`)
    await pause(page, 700)
    await clickLike(page, pointer, page.locator(`[data-e2e=admin-action-submit]`), H)
    await dialog.waitFor({ state: `hidden` })
    await pause(page, 1600)
  })
  // The confirmation's toast closes before the next shot.
  await page.getByText(`Every session of ${PERSON.name} has ended.`).waitFor({
    state: `hidden`,
    timeout: 20_000,
  })

  // 5. The audit log, zoomed in on its newest row: the one just written.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Audit log` }), H)
  await page.getByRole(`heading`, { level: 1, name: `Audit log` }).waitFor()
  await moveLike(page, pointer, { x: 1150, y: 260 })
  const rows = page.locator(`table tbody tr`)
  await rows.first().getByText(`Sessions ended`).waitFor()
  checkAddresses(`The audit log`, await page.locator(`table`).innerText())
  await shot(`…and lands in the audit log`, async () => {
    await pause(page, 300)
    // The header, the new row and the one before it, from When to Done by.
    const header = await box(page.locator(`table thead tr`))
    await zoomOn(page, { ...union(header, await box(rows.nth(1))), width: 640 })
    await pause(page, 3200)
  })
  await unzoom(page)

  // 6. Billing: its figures and first customers, then a hard cut to one customer's page with a
  // refund in its history.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Billing` }), H)
  await page.getByRole(`heading`, { level: 1, name: `Billing` }).waitFor()
  const customers = page.locator(`table tbody tr`)
  await customers.first().waitFor()
  await moveLike(page, pointer, { x: 1000, y: 300 })
  await shot(`Who pays, what they pay, and every refund`, async () => {
    await pause(page, 300)
    // From the title to the third customer, which ends where the caption starts.
    const title = await box(page.getByRole(`heading`, { level: 1, name: `Billing` }))
    const third = await box(customers.nth(2))
    await fillAboveCaption(page, union({ ...title, y: title.y - 16 }, third))
    await pause(page, 2600)
    await cut(async () => {
      await unzoom(page)
      await clickLike(page, pointer, page.getByRole(`link`, { name: customer }), H)
      await page.getByRole(`heading`, { level: 1, name: customer }).waitFor()
      await page.getByText(/refunded$/).first().waitFor()
      await moveLike(page, pointer, { x: 1000, y: 620 })
    })
    // Its plan, its last payment and the refund, with the operator's note.
    await pause(page, 300)
    const plan = await box(page.locator(`[data-e2e=admin-billing-summary]`))
    const note = await box(page.getByText(/^By .+ Note:/))
    await zoomOn(page, { ...union(plan, note), width: 620 }, 1.3)
    await pause(page, 3000)
  })
  await unzoom(page)

  // 7. Newsletter: its numbers and how the list grew, slightly zoomed in.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Newsletter` }), H)
  await page.getByRole(`heading`, { level: 1, name: `Newsletter` }).waitFor()
  await page.locator(`[data-e2e=admin-newsletter-chart]`).waitFor()
  await moveLike(page, pointer, { x: 1100, y: 700 })
  await shot(`Newsletter subscribers and sent issues`, async () => {
    await pause(page, 300)
    const title = await box(page.locator(`[data-e2e=admin-newsletter-title]`))
    const chart = await box(page.locator(`[data-e2e=admin-newsletter-chart]`))
    await zoomOn(page, union(title, chart), 1)
    await pause(page, 3000)
  })
  await unzoom(page)

  // 8. Blog: its newest posts, Seed's own in several languages, with their status and sharing.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Blog`, exact: true }), H)
  await page.getByRole(`heading`, { level: 1, name: `Blog` }).waitFor()
  const posts = page.locator(`[data-e2e=admin-blog-row]`)
  await posts.nth(3).waitFor()
  await moveLike(page, pointer, { x: 1100, y: 700 })
  await shot(`Blog posts in every language, from draft to shared`, async () => {
    await pause(page, 300)
    // From the search field to the fourth post, across the title, status and sharing columns.
    const filters = await box(page.locator(`[data-e2e=admin-blog-filters]`))
    await zoomOn(page, { ...union(filters, await box(posts.nth(3))), width: 700 })
    await pause(page, 3300)
  })
  await unzoom(page)

  // 9. Jobs: the work the server does in the background, by state, and its newest runs.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `Jobs`, exact: true }), H)
  await page.getByRole(`heading`, { level: 1, name: `Jobs` }).waitFor()
  const runs = page.locator(`[data-e2e=admin-jobs-list] tbody tr`)
  await runs.nth(2).waitFor()
  await moveLike(page, pointer, { x: 1100, y: 700 })
  await shot(`Every background job, and how each run went`, async () => {
    await pause(page, 300)
    // Each row also holds a phone-only copy of its badge, hidden at this width: skip it.
    const states = await box(page.locator(`[data-e2e=admin-job-state]:visible`).first())
    await zoomOn(page, { ...union(states, await box(runs.nth(2))), width: 720 })
    await pause(page, 3000)
  })
  await unzoom(page)

  // 10. System: the health banner and the services at the top, then down to the API's build,
  // zoomed in: the version and the commit it runs.
  await clickLike(page, pointer, page.getByRole(`link`, { name: `System` }), H)
  await page.getByRole(`heading`, { level: 1, name: `System` }).waitFor()
  await page.locator(`[data-e2e=admin-system-summary]`).waitFor()
  const build = page.locator(`[data-e2e=admin-system-build]`)
  await build.getByText(VERSION).waitFor()
  await moveLike(page, pointer, { x: 1100, y: 690 })
  await shot(`The health of every service`, async () => {
    await pause(page, 2400)
    await scrollTo(page, build)
    await zoomOn(page, await box(build))
    await pause(page, 2600)
  })

  // 11. End card.
  await card({ title: `Free and MIT-licensed. The code is on GitHub.` })
  await shot(null, () => pause(page, 3000))

  return { still: poster, opening }
}

const browser = await chromium.launch({ executablePath: Deno.env.get(`CHROME_PATH`) || undefined })
const frames = await Deno.makeTempDir({ prefix: `admin-video-` })
try {
  await signInPerson()
  const context = await browser.newContext({
    baseURL: ADMIN_URL,
    // The audit log prints the browser's user agent; headless Chromium names itself
    // "HeadlessChrome", which no operator's browser does.
    userAgent: (await browser.newPage().then(async (p) => {
      const agent = await p.evaluate(() => navigator.userAgent)
      await p.close()
      return agent
    })).replace(`HeadlessChrome`, `Chrome`),
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    colorScheme: `dark`,
    locale: `en-GB`,
    timezoneId: `Etc/UTC`,
  })
  try {
    const font = dataUrl(await Deno.readFile(FONT), `font/woff2`)
    await context.addInitScript(overlayScript(font))
    const page = await context.newPage()
    await signInAndWarmUp(page)
    const rec = new Recorder(await context.newCDPSession(page), frames, VIEWPORT)
    await rec.start()
    const posterFrames = await play(page, rec, frames)
    await rec.stop()
    await encodeAdminVideo(rec.segments, posterFrames, frames, VIDEO_DIR, POSTER_DIR)
  } finally {
    await context.close()
  }
} finally {
  await browser.close()
  await Deno.remove(frames, { recursive: true })
}
