import type { APIRequestContext, BrowserContext, Page } from "@playwright/test"
import { Buffer } from "node:buffer"
import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * A post's video page in the admin app: a cut arrives through an upload token, as
 * `deno task video:send` sends it, and the operator edits its title, approves it and withdraws
 * the approval, on a desktop and on a phone's width.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2
/**
 * A 734-byte WebM that plays: two seconds of a blue 16 x 16 frame, made with ffmpeg and libvpx-vp9.
 * It is WebM because the browser Playwright drives has no H.264.
 */
const WEBM = Buffer.from(
  `GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAKuEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHGTbuMU6uEElTDZ1OsggEiTbuMU6uEHFO7a1OsggKG7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmoCrXsYMPQkBNgIRMYXZmV0GETGF2ZkSJiECfQAAAAAAAFlSua9euAQAAAAAAAE7XgQFzxYgAAAAAAAAAAZyBACK1nIN1bmSIgQCGhVZfVlA5g4EBI+ODhAvrwgDgkLCBELqBEJqBAlWwhFW5gQFV7oEA7AEAAAAAAAACAAASVMNn1HNz0WPAi2PFiAAAAAAAAAABZ8icRaOHRU5DT0RFUkSHj0xhdmMgbGlidnB4LXZwOWfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnVBBeeBAKOrgQAAgIJJg0IAAPAA9gA4JBwYQgAAMGAAABC///w6xP////+frH///22QAKOTgQDIAIYAQJKcAElAAAMgAABCQKOTgQGQAIYAQJKcAErAAAMgAABCQKOTgQJYAIYAQJKcAEnAAAMgAABCQKOTgQMgAIYAQJKcAEigAAMgAABCQKOrgQPogIJJg0IAAPAA9gA4JBwYQgAAMGAAABC///w6xP////+frH///22QAKOTgQSwAIYAQJKcAEeAAAMgAABCQKOTgQV4AIYAQJKcAEbgAAMgAABCQKOTgQZAAIYAQJKcAEZAAAMgAABCQKOTgQcIAIYAQJKcAEXAAAMgAABCQBxTu2uju4+zgQC3iveBAfGCAXvwgQO7kLOCA+i3iveBAfGCAXvwgYQ=`,
  `base64`,
)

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
 * Calls the admin API from the admin page, because the browser resolves `admin.localhost` and
 * the CI container's Node resolver does not. With `secret`, the call sends only the upload token
 * and no cookie, as `video:send` does; without it, the operator's session.
 */
async function callAdmin(
  page: Page,
  method: string,
  route: string,
  body?: unknown,
  secret?: string,
): Promise<{ status: number; json: Record<string, unknown> }> {
  return await page.evaluate(async ({ method, route, body, secret }) => {
    const response = await fetch(route, {
      method,
      credentials: secret ? `omit` : `same-origin`,
      headers: {
        ...(body === undefined ? {} : { "content-type": `application/json` }),
        ...(secret ? { authorization: `Bearer ${secret}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await response.text()
    return { status: response.status, json: text ? JSON.parse(text) : {} }
  }, { method, route, body, secret })
}

/** Sends a one-part WebM cut to `postId` with a new upload token, as `video:send` would. */
async function sendCut(page: Page, request: APIRequestContext, postId: string) {
  const token = await callAdmin(page, `POST`, `/api/admin/blog/upload-tokens`, {
    name: `Studio ${uuidV7().slice(-6)}`,
    expiresInDays: 30,
    password,
  })
  expect(token.status, JSON.stringify(token.json)).toBe(201)
  const secret = token.json.secret as string
  const uploads = `/api/admin/blog/posts/${postId}/videos/video/uploads`
  const started = await callAdmin(
    page,
    `POST`,
    uploads,
    { contentType: `video/webm`, size: WEBM.length },
    secret,
  )
  expect(started.status, JSON.stringify(started.json)).toBe(201)
  const uploadId = started.json.uploadId as string
  const parts = await callAdmin(page, `GET`, `${uploads}/${uploadId}/parts`, undefined, secret)
  expect(parts.status, JSON.stringify(parts.json)).toBe(200)
  const missing = parts.json.missing as { partNumber: number; url: string }[]
  expect(missing).toHaveLength(1)
  // The signed URL names the store's public host on app.localhost, which Node resolves.
  const put = await request.put(missing[0].url, { data: WEBM })
  expect(put.ok(), await put.text()).toBe(true)
  const done = await callAdmin(page, `POST`, `${uploads}/${uploadId}/complete`, {}, secret)
  expect(done.status, JSON.stringify(done.json)).toBe(200)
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

test("an operator edits a sent cut's title, approves it and withdraws the approval", async ({ browser, request }) => {
  // Sign-up, a saved post, an upload token, a multipart upload and two axe scans.
  test.setTimeout(120_000)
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

    await sendCut(ops, request, postId)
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
    await expectNoAxeViolations(ops)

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
// Temporary: CI measurement, reverted by the next commit.
