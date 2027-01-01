import type { APIRequestContext, BrowserContext, Locator, Page } from "@playwright/test"
import { Buffer } from "node:buffer"
import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp } from "./fixtures/app.ts"
import { signUpWithCode } from "./fixtures/sign-up.ts"
import { sendCandidates, sendCut, sendReview, TITLES, WEBM } from "./fixtures/blog-video.ts"

/**
 * A post's video page in the admin app: a cut arrives through an upload token, as
 * `deno task video:send` sends it, and the operator requests changes to it, edits its title,
 * approves it and withdraws the approval, on a desktop and on a phone's width.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2
/** A 1 x 1 PNG. */
const PNG = Buffer.from(
  `iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==`,
  `base64`,
)

async function cleanup(request: APIRequestContext, email: string) {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/**
 * Scans the page at rest. A toast fades in over 300 ms, and axe measures its text's contrast
 * against a half-transparent box while it does, so the scan waits for every finite animation.
 */
async function expectNoAxeViolations(page: Page) {
  await page.waitForFunction(() =>
    document.getAnimations().every((animation) =>
      animation.playState !== `running` ||
      animation.effect?.getComputedTiming().endTime === Infinity
    )
  )
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"])
    .analyze()
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`))
    .toEqual([])
}

/** Every language of the admin app. */
const LANGUAGES = ["en", "ar", "de", "es", "fr", "ja", "pt-BR", "ru", "zh-CN"]

/** Reloads the video's tab until its transcript shows, also when a network change breaks a load. */
async function reload(ops: Page) {
  const transcript = ops.locator("[data-e2e=admin-blog-video-transcript]")
  await gotoApp(ops, ops.url(), transcript, () => ops.reload())
}

/**
 * On the video's tab of an open draft: the operator restores the removed passage and moves the
 * Short's start with the keyboard, requests both, takes a suggested title and cancels the request.
 * Each step is read again from the server. `language` opens the page in a language.
 */
async function requestAndCancelChanges(ops: Page, language: (code: string) => Promise<void>) {
  const part = (name: string) => ops.locator(`[data-e2e=admin-blog-video-${name}]`)
  const row = (name: RegExp) => part("transcript").getByRole("button", { name })

  // In every language each button of the footer fits a phone and can be pressed.
  for (const code of LANGUAGES) {
    await language(code)
    await ops.setViewportSize({ width: 390, height: 800 })
    await row(/Drop that\./).focus()
    await ops.keyboard.press("r")
    await ops.keyboard.press("ArrowDown")
    for (const name of ["toggle", "short-start", "short-end", "discard", "request"]) {
      await part(name).click({ trial: true })
      expect(
        await part(name).evaluate((button) => button.scrollWidth - button.clientWidth),
        `${name} is cut off in ${code}`,
      ).toBeLessThanOrEqual(0)
    }
    expect(await ops.evaluate(() => document.documentElement.scrollWidth), code)
      .toBeLessThanOrEqual(390)
    await ops.keyboard.press("ArrowUp")
    await ops.keyboard.press("r")
    await expect(part("request")).toHaveCount(0)
  }
  await language("en")
  await ops.setViewportSize({ width: 1440, height: 900 })

  await expect(part("approve")).toBeEnabled()
  await row(/Drop that\./).focus()
  await ops.keyboard.press("r")
  await expect(row(/Drop that\./)).toContainText("Will be restored")
  await ops.keyboard.press("ArrowDown")
  await ops.keyboard.press("s")
  await expect(row(/Seek here\./)).toContainText("Short starts")
  await expect(part("changes-count")).toHaveText("2 changes not requested yet")
  await expect(part("approve")).toBeDisabled()
  await expectNoAxeViolations(ops)

  // The tabs keep the changes, so neither the Short's tab nor its link back asks before it opens.
  await ops.getByRole("tab", { name: /Short/ }).click()
  await part("approve-go").click()
  await expect(part("changes-count")).toHaveText("2 changes not requested yet")
  await part("request").click()
  await expect(part("status")).toContainText("Changes requested")
  await expect(part("status")).toBeFocused()

  await reload(ops)
  await expect(part("status")).toContainText("Changes requested")
  await expect(part("approve")).toBeDisabled()
  await expect(row(/Drop that\./)).toContainText("Will be restored")
  await expect(row(/Seek here\./)).toContainText("Short starts")
  await expect(part("changes-count")).toHaveText("2 changes requested")
  await expectNoAxeViolations(ops)

  // The Short waits too, and leads back to the request.
  await ops.getByRole("tab", { name: /Short/ }).click()
  await expect(part("status")).toContainText("Changes requested")
  await expect(part("approve")).toBeDisabled()
  await part("approve-go").click()
  await expect(part("transcript")).toBeVisible()
  await expect(part("status")).toBeFocused()

  // A suggested title fills the field, and Save draft stores it while the request is open.
  await part("title-option").filter({ hasText: TITLES[1] }).click()
  await expect(part("title-field")).toHaveValue(TITLES[1])
  await part("save").click()
  await expect(ops.locator("[data-e2e=toasts]")).toContainText("Draft saved.")
  await reload(ops)
  await expect(part("title-field")).toHaveValue(TITLES[1])

  await part("cancel-request").click()
  await part("changes-confirm").click()
  await expect(part("status")).toContainText("Draft")
  await expect(part("status")).toBeFocused()
  await reload(ops)
  await expect(part("approve")).toBeEnabled()
  await expect(row(/Drop that\./)).not.toContainText("Will be restored")
}

test("an operator edits a sent cut's title, approves it and withdraws the approval", async ({ browser, request }) => {
  // Sign-up, a saved post, two uploads, a request for changes, every language and four axe scans.
  test.setTimeout(300_000)
  const email = `e2e-blog-video-${uuidV7().slice(-8)}@example.com`
  let admin: BrowserContext | null = null
  try {
    const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password },
    })
    expect(signUp.ok(), await signUp.text()).toBe(true)
    expect((await request.post(`${appBase}/api/auth/sign-out`, { headers })).ok()).toBe(true)
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: email, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)
    admin = await browser.newContext({ baseURL: adminBase })
    const ops = await admin.newPage()
    await ops.goto(`${adminBase}/sign-in`)
    await ops.locator("[data-e2e=auth-form-login]").fill(email)
    await ops.locator("[data-e2e=auth-form-password]").fill(password)
    await ops.locator("[data-e2e=auth-form-submit]").click()
    await expect(ops).toHaveURL(`${adminBase}/`)

    // A new draft post, saved so it has an id. The editor saves no post without a description.
    const postTitle = `Video post ${uuidV7().slice(-6)}`
    await ops.goto(`${adminBase}/blog/new`)
    await ops.locator("[data-e2e=admin-blog-title-field]").fill(postTitle)
    await ops.locator("[data-e2e=admin-blog-description]").fill("A post with a video.")
    await ops.locator("[data-e2e=admin-blog-body]").fill("A post with a video.")
    await ops.keyboard.press("ControlOrMeta+s")
    await expect(ops.locator("[data-e2e=admin-blog-saved]")).toHaveText("Saved")
    await expect(ops).toHaveURL(/\/blog\/[0-9a-f-]{36}$/)
    const postId = new URL(ops.url()).pathname.split("/").at(-1)!

    // Before a cut arrives, the page points at the command that sends one.
    await ops.goto(`${adminBase}/blog/${postId}/video`)
    await expect(ops.locator("[data-e2e=admin-blog-video-title]")).toHaveText("Video and Short")
    await expect(ops.locator("[data-e2e=admin-blog-video-subtitle]")).toHaveText(postTitle)
    await expect(ops.locator("[data-e2e=admin-blog-video-empty]")).toContainText(
      "deno task video:send",
    )

    const secret = await sendCut(ops, request, postId, password)
    await sendCut(ops, request, postId, password, "short")
    const ranged = ops.waitForResponse((response) =>
      response.url().includes(`/videos/video/file?v=1`) && response.status() === 206
    )
    await ops.reload()
    const status = ops.locator("[data-e2e=admin-blog-video-status]")
    await expect(status).toContainText("Draft")
    await expect(status).toContainText("Cut 1")

    // The operator watches the cut before approving it: the store answers a range, and the
    // player loads its length and seeks.
    const range = (await ranged).headers()["content-range"]
    expect(range).toBe(`bytes 0-${WEBM.length - 1}/${WEBM.length}`)
    const player = ops.locator("[data-e2e=admin-blog-video-player]")
    await expect(player).toHaveAttribute("aria-label", "Video, Cut 1")
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.duration)).toBe(2)
    await player.evaluate((video: HTMLVideoElement) =>
      new Promise<void>((resolve) => {
        video.addEventListener(`seeked`, () => resolve(), { once: true })
        video.currentTime = 1
      })
    )
    expect(await player.evaluate((video: HTMLVideoElement) => video.currentTime)).toBe(1)

    // A cut without review material says so. Once `video:send` sends the review, a kept sentence
    // after a removed one moves the player to its time in the cut (0.6 s), not in the recording
    // (1.6 s).
    const note = ops.locator("[data-e2e=admin-blog-video-no-transcript]")
    await expect(note).toContainText("This cut has no transcript.")
    const word = (text: string, start: number) => ({ text, start, end: start + 0.4 })
    await sendReview(ops, postId, secret, {
      recordingSeconds: 42,
      words: [
        word("Keep", 0),
        word("this.", 0.1),
        word("Drop", 0.6),
        word("that.", 1),
        word("Seek", 1.6),
        word("here.", 2),
        word("Stay.", 10),
        word("Then", 20),
        word("go.", 20.5),
      ],
      keeps: [{ start: 0, end: 0.5 }, { start: 1.5, end: 42 }],
      cuts: [{ start: 0.5, end: 1.5, reason: "retake", note: "Said again below." }],
    })
    await ops.reload()
    const transcript = ops.locator("[data-e2e=admin-blog-video-transcript]")
    await expect(transcript.locator("del")).toHaveText("Drop that.")
    await expect(transcript).toContainText("Removed: retake")
    await expect.poll(() => player.evaluate((video: HTMLVideoElement) => video.duration)).toBe(2)
    const sentence = transcript.getByRole("button", { name: /Seek here\./ })
    const time = () => player.evaluate((video: HTMLVideoElement) => video.currentTime)
    await sentence.click()
    await expect.poll(time).toBeCloseTo(0.6, 3)
    await player.evaluate((video: HTMLVideoElement) => video.currentTime = 0)
    await sentence.press("Enter")
    await expect.poll(time).toBeCloseTo(0.6, 3)
    await expect(sentence).toBeFocused()
    await expectNoAxeViolations(ops)

    // The rows are one Tab stop: the arrows move inside them, removed ones too, and Tab leaves them.
    const first = transcript.getByRole("button", { name: /Keep this\./ })
    const inside = () =>
      transcript.getByRole("list").evaluate((box) => box.contains(document.activeElement))
    await player.evaluate((video: HTMLVideoElement) => video.currentTime = 0)
    await first.focus()
    await ops.keyboard.press("ArrowDown")
    await expect(transcript.getByRole("button", { name: /Drop that\./ })).toBeFocused()
    await ops.keyboard.press("ArrowDown")
    await expect(sentence).toBeFocused()
    await ops.keyboard.press("Enter")
    await expect.poll(time).toBeCloseTo(0.6, 3)
    await ops.keyboard.press("Tab")
    await expect.poll(inside).toBe(false)
    await ops.keyboard.press("Shift+Tab")
    await expect(sentence).toBeFocused()
    await first.focus()
    await ops.keyboard.press("Tab")
    await expect.poll(inside).toBe(false)

    // A removed passage shows the cut time of its join, in the kept sentences' time column.
    const removed = transcript.locator("[data-e2e=admin-blog-video-removed]")
    await expect(removed).toContainText("0:00")
    const left = async (text: Locator) => (await text.boundingBox())!.x
    const offset = await left(removed.locator("del")) -
      await left(first.locator("span[dir=auto]"))
    expect(Math.abs(offset)).toBeLessThanOrEqual(1)

    await ops.setViewportSize({ width: 1440, height: 900 })
    expect((await player.boundingBox())!.width).toBeLessThanOrEqual(768)

    // On an Arabic page the English note has a line of its own, which reads left to right.
    const language = async (code: string) => {
      await ops.evaluate((code) => localStorage.setItem("language", code), code)
      await reload(ops)
    }
    await language("ar")
    const editorNote = removed.getByText("Said again below.")
    const reason = (await removed.getByText("مُزال").boundingBox())!
    expect((await editorNote.boundingBox())!.y).toBeGreaterThanOrEqual(reason.y + reason.height - 1)
    expect(await editorNote.evaluate((el) => getComputedStyle(el).direction)).toBe("ltr")
    await language("en")
    await expect(transcript).toContainText("Removed: retake")

    await requestAndCancelChanges(ops, language)

    // Captions and a thumbnail are stored and shown as added; a file of the wrong kind shows the
    // server's refusal next to its row, and the other row keeps its state.
    const captionsState = ops.locator("[data-e2e=admin-blog-video-captions-state]")
    const thumbnailState = ops.locator("[data-e2e=admin-blog-video-thumbnail-state]")
    const captionsError = ops.locator("[data-e2e=admin-blog-video-captions-error]")
    await expect(captionsState).toHaveText("Missing")
    await expect(thumbnailState).toHaveText("Missing")
    await ops.locator("#blog-video-captions-input").setInputFiles({
      name: "talk.srt",
      mimeType: "application/x-subrip",
      buffer: Buffer.from("1\n00:00:00,000 --> 00:00:01,000\nHi\n"),
    })
    await expect(captionsError).toHaveText(/\S/)
    await expect(captionsState).toHaveText("Missing")
    await ops.locator("#blog-video-captions-input").setInputFiles({
      name: "talk.vtt",
      mimeType: "text/vtt",
      buffer: Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nHi\n"),
    })
    await expect(captionsState).toHaveText("Added")
    await expect(captionsError).toHaveText("")
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Captions saved.")
    await ops.locator("#blog-video-thumbnail-input").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: PNG,
    })
    await expect(thumbnailState).toHaveText("Added")
    await expect(ops.locator("#blog-video-captions")).toHaveText("Replace captions")

    // The title is editable while the cut is a draft; approve saves it, then approves.
    const title = `Cut title ${uuidV7().slice(-6)}`
    await ops.locator("[data-e2e=admin-blog-video-title-field]").fill(title)
    await ops.locator("[data-e2e=admin-blog-video-approve]").click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Approved and scheduled.")
    await expect(status).toContainText("Approved")
    await expect(status).toBeFocused()
    await expect(ops.locator("[data-e2e=admin-blog-video-facts]")).toContainText(title)
    await expect(ops.locator("[data-e2e=admin-blog-video-approve]")).toHaveCount(0)

    // Replacing a file of an approved cut makes it a draft again, which needs a new approval.
    await expect(ops.locator("[data-e2e=admin-blog-video-assets]")).toContainText(
      "needs a new approval",
    )
    await ops.locator("#blog-video-thumbnail-input").setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: PNG,
    })
    await expect(status).toContainText("Draft")
    await expect(ops.locator("[data-e2e=admin-blog-video-title-field]")).toHaveValue(title)
    await ops.locator("[data-e2e=admin-blog-video-approve]").click()
    await expect(status).toContainText("Approved")

    // The token sends images from the video; the operator picks one, which replaces the thumbnail.
    await sendCandidates(ops, postId, secret, ["thumb-1", "thumb-2", "thumb-2-text"])
    await ops.reload()
    const candidates = ops.locator("[data-e2e=admin-blog-video-candidates] button")
    await expect(candidates).toHaveText(["Image 1", "Image 2", "Image 2 with text"])
    const picked = candidates.nth(1)
    await expect.poll(() =>
      picked.locator("img").evaluate((image: HTMLImageElement) => image.naturalWidth)
    ).toBe(640)
    await expect(picked).toHaveAttribute("aria-pressed", "false")
    await picked.click()
    await expect(picked).toHaveAttribute("aria-pressed", "true")
    await expect(picked).toBeFocused()
    await expect(status).toContainText("Draft")
    await ops.reload()
    await expect(picked).toHaveAttribute("aria-pressed", "true")
    await expect(status).toContainText("Draft")
    await ops.locator("[data-e2e=admin-blog-video-approve]").click()
    await expect(status).toContainText("Approved")

    // On a phone's width nothing overflows, and Withdraw sits in "More actions".
    await ops.setViewportSize({ width: 390, height: 800 })
    expect(await ops.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await ops.locator("[data-e2e=admin-blog-video-menu]").click()
    await ops.locator("[data-e2e=admin-blog-video-withdraw]").click()
    const dialog = ops.locator("[data-e2e=admin-blog-video-withdraw-dialog]")
    await expect(dialog).toContainText("Withdraw the approval?")
    await ops.locator("[data-e2e=admin-blog-video-withdraw-confirm]").click()
    await expect(dialog).toHaveCount(0)
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Approval withdrawn.")
    await expect(status).toContainText("Draft")
    const field = ops.locator("[data-e2e=admin-blog-video-title-field]")
    await expect(field).toHaveValue(title)
    await expect(field).toBeFocused()
    expect(await ops.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await expectNoAxeViolations(ops)
  } finally {
    await admin?.close()
    await cleanup(request, email)
  }
})
