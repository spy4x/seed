import type { BrowserContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { expectFitsInLanguages, expectNotCovered } from "@jsr/spy4x__preact-playwright"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { lastMail, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The Feedback page of the operator area: a person sends feedback from the app with `f`, an
 * operator finds it under New, answers it by e-mail, marks it done, finds it under Done and marks
 * it as new again.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"
const OPERATOR = 2

function address(name: string): string {
  return `e2e-admin-feedback-${name}-${uuidV7().slice(-8)}@example.com`
}

/** Opens the Feedback page on the admin host, signed in as `email`. */
async function openFeedback(admin: BrowserContext, email: string): Promise<Page> {
  const ops = await admin.newPage()
  const login = ops.locator("[data-e2e=auth-form-login]")
  await gotoApp(ops, `${adminBase}/sign-in`, login)
  await login.fill(email)
  await ops.locator("[data-e2e=auth-form-password]").fill(password)
  await ops.locator("[data-e2e=auth-form-submit]").click()
  await expect(ops).toHaveURL(`${adminBase}/`)
  await ops.getByRole("navigation", { name: "Admin sections" })
    .getByRole("link", { name: "Feedback" }).click()
  await expect(ops).toHaveURL(`${adminBase}/feedback`)
  await expect(ops.locator("[data-e2e=admin-feedback-title]")).toHaveText("Feedback")
  return ops
}

test("an operator answers feedback sent from the app, marks it done, then new again", async ({ browser, page, request }) => {
  const operatorEmail = address("ops")
  const senderEmail = address("sender")
  // A message of this run only, so other runs' feedback on the same stack is left out.
  const text = `The export is quick ${uuidV7().slice(-8)} مرحبا ${`x`.repeat(180)}`
  let admin: BrowserContext | null = null
  try {
    for (const email of [operatorEmail, senderEmail]) {
      const signUp = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
        headers,
        data: { email, password },
      })
      expect(signUp.ok(), await signUp.text()).toBe(true)
      expect((await request.post(`${appBase}/api/auth/sign-out`, { headers })).ok()).toBe(true)
    }
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: operatorEmail, role: OPERATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    // The person sends feedback with `f`, agreeing to be quoted.
    await signIn(page, senderEmail, password)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await page.keyboard.press("f")
    const dialog = page.locator("[data-e2e=feedback-dialog]")
    await dialog.locator("[data-e2e=feedback-message]").fill(text)
    // The radio itself is visually hidden; its label takes the click.
    await dialog.locator("label", { has: page.getByRole("radio", { name: "5" }) }).click()
    const consent = dialog.locator("[data-e2e=feedback-may-quote]")
    const quoteName = dialog.locator("[data-e2e=feedback-quote-name]")
    await consent.check()
    await expect(quoteName).toBeInViewport()
    await consent.focus()
    await page.keyboard.press("Space")
    await expect(quoteName).toHaveCount(0)
    await expect(consent).toBeFocused()
    await page.keyboard.press("Space")
    await quoteName.fill("Maria Lopez")
    // On a short phone the dialog scrolls inside itself, so its lower edge stays on the screen.
    const wide = page.viewportSize()!
    await page.setViewportSize({ width: 360, height: 640 })
    const box = (await dialog.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(640)
    await page.setViewportSize(wide)
    await dialog.locator("[data-e2e=feedback-send]").click()
    await expect(page.locator("[data-e2e=feedback-sent]")).toBeVisible()

    // The operator finds it under New, with who sent it, the rating and the consent.
    admin = await browser.newContext({ baseURL: adminBase })
    const ops = await openFeedback(admin, operatorEmail)
    await expect(ops.getByRole("radio", { name: "New" })).toHaveAttribute("aria-checked", "true")
    const item = ops.locator("[data-e2e=admin-feedback-item]").filter({ hasText: text })
    await expect(item).toHaveCount(1)
    await expect(item.locator("[data-e2e=admin-feedback-sender]")).toContainText(senderEmail)
    await expect(item.locator("[data-e2e=admin-feedback-rating]")).toHaveText("5 / 5")
    await expect(item).toContainText("May quote")
    await expect(item).toContainText("Name to show: Maria Lopez")
    await expect(item).toContainText("No picture")

    // Escape closes the reply dialog, hands focus back to the button and keeps the text.
    const reply = `Glad it helps ${uuidV7().slice(-8)}`
    const replyDialog = ops.locator("[data-e2e=admin-feedback-reply-dialog]")
    await item.locator("[data-e2e=admin-feedback-reply]").click()
    await expect(replyDialog).toContainText(senderEmail)
    await expect(replyDialog).toContainText(text)
    await expect(replyDialog.locator("[data-e2e=admin-feedback-reply-message]")).toBeFocused()
    await ops.keyboard.type(reply)
    await ops.keyboard.press("Escape")
    await expect(replyDialog).toBeHidden()
    await expect(item.locator("[data-e2e=admin-feedback-reply]")).toBeFocused()

    // Sending shows the reply and its sender on the item, which stays under New.
    await ops.keyboard.press("Enter")
    await expect(replyDialog.locator("[data-e2e=admin-feedback-reply-message]")).toHaveValue(reply)
    await replyDialog.locator("[data-e2e=admin-feedback-reply-send]").click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Your reply is on its way.")
    await expect(replyDialog).toBeHidden()
    const sent = item.locator("[data-e2e=admin-feedback-reply-item]")
    await expect(sent).toContainText(reply)
    await expect(sent).toContainText(operatorEmail)

    // The worker mails the person the answer and their own message.
    await expect.poll(async () => {
      const mail = await lastMail(request, `${appBase}/api/test/last-mail`, senderEmail)
      return mail?.text.includes(reply) && mail.text.includes(text)
    }, { timeout: 20_000, message: "the worker mails the reply" }).toBe(true)

    // Review the exact quote by keyboard. Neither the reply nor the account is part of it.
    await ops.setViewportSize({ width: 390, height: 844 })
    const preview = item.locator(`[data-e2e=admin-feedback-preview]`)
    const testimonial = ops.locator(`[data-e2e=admin-feedback-testimonial]`)
    const action = testimonial.locator(`[data-e2e=admin-feedback-approval]`)
    const approved = ops.getByRole(`radio`, { name: `Approved` })
    await expectNotCovered(preview)
    await preview.press(`Enter`)
    await expect(testimonial.locator(`blockquote`)).toHaveText(text)
    await expect(testimonial.locator(`figcaption`)).toHaveText(`Maria Lopez`)
    await expect(testimonial).not.toContainText(senderEmail)
    await expect(testimonial).not.toContainText(reply)
    await ops.keyboard.press(`Escape`)
    await expect(preview).toBeFocused()
    await ops.keyboard.press(`Enter`)
    await expectNotCovered(action)
    expect(await action.innerText()).toBe(`Approve as testimonial`)
    await action.press(`Enter`)
    await expect(item).toContainText(`Approved`)
    await expect(preview).toBeFocused()

    // Mark done moves it from New to Done.
    await item.locator("[data-e2e=admin-feedback-mark]").click()
    await expect(ops.locator("[data-e2e=toasts]")).toContainText("Marked done.")
    await expect(item).toHaveCount(0)
    await ops.getByRole("radio", { name: "Done" }).click()
    await expect(item).toHaveCount(1)
    await expect(item.locator("[data-e2e=admin-feedback-mark]")).toHaveText("Mark as new")

    // Approval is independent of Done. Check the narrow controls in each translation.
    await expectNotCovered(approved)
    await approved.press(`Space`)
    await expect(ops).toHaveURL(`${adminBase}/feedback?status=approved`)
    await expect(item).toContainText(`Done`)
    await expectFitsInLanguages(ops, {
      languages: [`ar`, `de`, `es`, `fr`, `ja`, `pt-BR`, `ru`, `zh-CN`, `en`],
      open: async (language) => {
        await ops.keyboard.press(`Escape`)
        await ops.locator(`[data-e2e=rail-shell-more]`).click()
        await ops.locator(`[data-e2e=app-shell-sheet-language]`).click()
        const picker = ops.locator(`[data-e2e=language-dialog]`)
        await picker.locator(`[role=option][data-value="${language}"]`).click()
        await expect(ops.locator(`html`)).toHaveAttribute(`lang`, language)
        await picker.locator(`[data-e2e=language-dialog-done]`).click()
        for (const control of [ops.getByRole(`radio`, { checked: true }), preview]) {
          await expectFitsInLanguages(ops, {
            languages: [language],
            open: () => {},
            target: () => control,
          })
        }
        await preview.press(`Enter`)
      },
      target: () => action,
    })
    await expectNotCovered(action)
    await expect(action).toHaveText(`Withdraw approval`)
    await action.press(`Enter`)
    await expect(item).toHaveCount(0)
    await expect(ops.locator(`[data-e2e=admin-feedback-empty]`)).toBeFocused()
    await ops.getByRole(`radio`, { name: `Done` }).click()
    await expect(item).not.toContainText(`Approved`)

    // Mark as new moves it back.
    await item.locator("[data-e2e=admin-feedback-mark]").click()
    await expect(item).toHaveCount(0)
    await ops.getByRole("radio", { name: "New" }).click()
    await expect(item).toHaveCount(1)
  } finally {
    await admin?.close()
    // Deleting the sender deletes their feedback with them.
    for (const login of [senderEmail, operatorEmail]) {
      const cleaned = await request.post(`${appBase}/api/test/cleanup-user`, { data: { login } })
      expect.soft(cleaned.status(), await cleaned.text()).toBe(200)
    }
  }
})
