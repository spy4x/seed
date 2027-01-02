import type { APIRequestContext, Page, WebSocketRoute } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { expectTabStaysIn, gotoApp } from "./fixtures/app.ts"
import { PRODUCT_NAME } from "../libs/ui/shell/brand.ts"
import { seedNote } from "./fixtures/notes.ts"
import { lastMail, mailedCode, nextCode, signUpWithCode } from "./fixtures/sign-up.ts"
import { expectFitsInLanguages } from "@jsr/spy4x__preact-playwright"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"

const apiBase = "http://app.localhost"
const lastMailUrl = `${apiBase}/api/test/last-mail`

/** The signed-in person as the API sees them, read with the page's own cookies. */
async function me(page: Page): Promise<{ id: number; guestSince: string | null }> {
  return await page.evaluate(async () => {
    const response = await fetch(`/api/auth/me`)
    return await response.json()
  })
}

/** Deletes the page's guest account, as the Profile's "Delete my account" does. */
async function deleteGuest(page: Page): Promise<void> {
  const status = await page.evaluate(async () => {
    const response = await fetch(`/api/auth/guest/delete`, {
      method: `POST`,
      headers: { "content-type": `application/json` },
      body: JSON.stringify({ confirm: `delete` }),
    })
    return response.status
  })
  expect.soft(status).toBe(200)
}

async function cleanup(request: APIRequestContext, email: string): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/** Opens the sign-up page and presses "Try it now", waiting for the app to open as the guest. */
async function tryItNow(page: Page): Promise<void> {
  await gotoApp(page, `/sign-up`, page.locator(`[data-e2e=try-it-now]`))
  await gotoApp(page, `/notes`, page.locator(`[data-e2e=shell-ws-status]`), async () => {
    await page.locator(`[data-e2e=try-it-now] a`).click()
    await page.waitForURL(`/notes`)
  })
}

/**
 * A dialog's footer buttons, in order: one column of full-width buttons below 640 px, the last one
 * at the bottom; one line, the last one at the right, from 640 px.
 */
async function expectFooterRow(page: Page, width: number, dialog: string, buttons: string[]) {
  const boxes = []
  for (const button of buttons) boxes.push((await page.locator(button).boundingBox())!)
  const footer = await page.locator(buttons[0]).evaluate((button) => {
    const footer = button.parentElement!
    const box = footer.getBoundingClientRect()
    const style = getComputedStyle(footer)
    return {
      left: box.left + parseFloat(style.paddingLeft),
      right: box.right - parseFloat(style.paddingRight),
    }
  })
  for (let i = 1; i < boxes.length; i++) {
    const [before, box] = [boxes[i - 1], boxes[i]]
    if (width < 640) {
      expect(box.y, `${dialog} button ${i} under the one before at ${width} px`)
        .toBeGreaterThan(before.y + before.height)
    } else {
      expect(Math.abs(box.y - before.y), `${dialog} one line at ${width} px`).toBeLessThan(1)
      expect(box.x, `${dialog} button ${i} after the one before at ${width} px`)
        .toBeGreaterThan(before.x + before.width)
    }
  }
  if (width < 640) {
    for (const box of boxes) {
      expect(box.x, `${dialog} left at ${width} px`).toBeCloseTo(footer.left, 0)
      expect(box.x + box.width, `${dialog} right at ${width} px`).toBeCloseTo(footer.right, 0)
    }
  }
}

test("a phone visitor sees guest entry on demo sign-in before scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route("**/config.json", async (route) => {
    const config = await (await route.fetch()).json()
    await route.fulfill({ json: { ...config, demo: true, guest: true } })
  })
  const entry = page.locator("[data-e2e=try-from-sign-in]")
  await gotoApp(page, "/", entry)
  await expect(entry).toBeInViewport({ ratio: 1 })
  await entry.click()
  await expect(page.locator("[data-e2e=try-start]")).toBeVisible()
})

for (const billingProvider of ["fake", "off"]) {
  test(`sign-up shows the price only with billing on (${billingProvider})`, async ({ page }) => {
    await page.route("**/config.json", async (route) => {
      const config = await (await route.fetch()).json()
      await route.fulfill({ json: { ...config, demo: false, billingProvider } })
    })
    await gotoApp(page, "/sign-up", page.locator("[data-e2e=auth-form-login]"))
    await expect(page.locator("[data-e2e=price-line]")).toHaveCount(
      billingProvider === "off" ? 0 : 1,
    )
  })
}

for (const key of [`Enter`, `Space`]) {
  test(`a demo visitor reads the notice and starts by pressing ${key}`, async ({ page }) => {
    await page.route(`**/config.json`, async (route) => {
      const config = await (await route.fetch()).json()
      await route.fulfill({ json: { ...config, demo: true } })
    })
    const requests: string[] = []
    await page.route(`**/api/auth/guest`, async (route) => {
      requests.push(route.request().method())
      await route.fulfill({ status: 404, json: {} })
    })
    const start = page.locator(`[data-e2e=try-start]`)
    await gotoApp(page, `/try`, start)
    await expect(page.getByText(/other visitors can see your email address and IP address/))
      .toBeVisible()
    await page.keyboard.press(`Tab`)
    await expect(start).toBeFocused()
    expect(requests).toEqual([])
    await page.keyboard.press(key)
    await expect(page.locator(`[data-e2e=try-off]`)).toBeVisible()
    expect(requests).toEqual([`POST`])
  })
}

// Back from the app is not tested: Chromium skips a history entry that navigated on without a user
// gesture, as ordinary sites do on `/try`, so the test could not tell `location.replace` from `assign`.
test(`"Try it now" opens the app as a guest in one click`, async ({ page }) => {
  try {
    await tryItNow(page)
    await expect(page.locator(`[data-e2e=guest-banner]`)).toBeVisible()
    expect((await me(page)).guestSince).not.toBeNull()

    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      if (width < 640) {
        // A phone has no account menu on the rail: it is in the sheet of the More tab.
        await page.locator(`[data-e2e=rail-shell-more]`).click()
        await page.locator(`dialog[data-e2e=rail-shell-dialog]`).getByText(`Sign out`, {
          exact: true,
        }).click()
      } else {
        await page.locator(`[data-e2e=account-menu-button]`).click()
        await page.getByRole(`menuitem`, { name: `Sign out` }).click()
      }
      await expect(page.locator(`dialog[data-e2e=guest-sign-out]`)).toBeVisible()
      await expectFooterRow(
        page,
        width,
        `sign-out`,
        [`cancel`, `anyway`, `keep`].map((name) => `[data-e2e=guest-sign-out-${name}]`),
      )
      await page.locator(`[data-e2e=guest-sign-out-cancel]`).click()
      await expect(page.locator(`dialog[data-e2e=guest-sign-out]`)).toBeHidden()

      // A guest who opens an action that needs an account sees the refusal.
      await gotoApp(page, `/tokens/new`, page.locator(`dialog[data-e2e=guest-refusal]`))
      await expectFooterRow(
        page,
        width,
        `refusal`,
        [`close`, `keep`].map((name) => `[data-e2e=guest-refusal-${name}]`),
      )
      await page.locator(`[data-e2e=guest-refusal-close]`).click()
      await expect(page.locator(`dialog[data-e2e=guest-refusal]`)).toBeHidden()
    }
  } finally {
    await deleteGuest(page)
  }
})

test(`keeping a guest account by e-mail keeps its user id, drops the banner and signs in anew without a reload`, async ({ page, request }) => {
  const email = `e2e-guest-keep-${uuidV7().slice(-8)}@example.com`
  const sessionCookie = async () =>
    (await page.context().cookies()).find((c) => c.name === `sessionIdToken`)?.value
  try {
    await tryItNow(page)
    const guest = await me(page)
    const guestCookie = await sessionCookie()
    expect(guestCookie).toBeTruthy()

    // Signing out asks first; that dialog keeps Tab inside it.
    await page.locator(`[data-e2e=account-menu-button]`).click()
    await page.getByRole(`menuitem`, { name: `Sign out` }).click()
    await expect(page.locator(`dialog[data-e2e=guest-sign-out]`)).toBeVisible()
    await expectTabStaysIn(page, `dialog[data-e2e=guest-sign-out]`)
    await page.locator(`[data-e2e=guest-sign-out-cancel]`).click()
    await expect(page.locator(`dialog[data-e2e=guest-sign-out]`)).toBeHidden()

    await page.locator(`[data-e2e=guest-banner-keep]`).click()
    await expect(page).toHaveURL(`/keep`)
    await expect(page).toHaveTitle(`Keep your account · ${PRODUCT_NAME}`)
    const before = await lastMail(request, lastMailUrl, email)
    await page.locator(`[data-e2e=keep-email]`).fill(email)
    const password = page.locator(`[data-e2e=keep-password]`)
    await password.fill(`Passw0rd!`)
    // The eye button shows what was typed and hides it again.
    const toggle = page.locator(`[data-e2e=keep-password-toggle]`)
    await toggle.click()
    await expect(password).toHaveAttribute(`type`, `text`)
    await expect(toggle).toHaveAccessibleName(`Hide password`)
    await toggle.click()
    await expect(password).toHaveAttribute(`type`, `password`)
    await expect(password).toHaveValue(`Passw0rd!`)
    await page.locator(`[data-e2e=keep-email-submit]`).click()
    await expect(page.getByRole(`heading`, { level: 1, name: `Check your inbox` })).toBeVisible()
    const field = page.locator(`[data-e2e=mailed-code-step-code]`)
    await field.pressSequentially(await nextCode(request, lastMailUrl, email, before))
    await field.press(`Enter`)

    await expect(page.locator(`[data-e2e=keep-done]`)).toContainText(`your email`)
    const kept = await me(page)
    expect(kept).toMatchObject({ id: guest.id, guestSince: null })
    await expect(page.locator(`[data-e2e=guest-banner]`)).toHaveCount(0)
    // The guest's session ended with the keep: a new cookie, and the socket opens on it.
    expect(await sessionCookie()).not.toBe(guestCookie)
    // A screen that asks the server through the socket opens, rather than signing the page out.
    await page.getByRole(`navigation`, { name: `Main navigation` })
      .getByRole(`link`, { name: `Overview` }).click()
    await expect(page.locator(`[data-e2e="overview-widget-notes.added"]`)).toBeVisible()
    await expect(page).toHaveURL(/\/overview\/[0-9a-f-]{36}$/)
    await expect(page.locator(`[data-e2e=shell-ws-status]`)).toHaveText(`Online`)
  } finally {
    await cleanup(request, email)
  }
})

test(`a guest who signs in by a code to a new address keeps the guest account`, async ({ page, request }) => {
  const email = `e2e-guest-code-${uuidV7().slice(-8)}@example.com`
  try {
    await tryItNow(page)
    const guest = await me(page)

    await gotoApp(page, `/sign-in/code`, page.locator(`[data-e2e=sign-in-code-email]`))
    await expect(page.locator(`[data-e2e=sign-in-code-guest]`)).toBeVisible()
    await page.locator(`[data-e2e=sign-in-code-email]`).fill(email)
    await page.locator(`[data-e2e=sign-in-code-submit]`).click()
    const field = page.locator(`[data-e2e=mailed-code-step-code]`)
    await expect(field).toBeFocused()
    await field.pressSequentially(
      await mailedCode(request, lastMailUrl, email, `Your sign-in code for `),
    )
    await field.press(`Enter`)

    await page.waitForURL(`/keep`)
    expect(await me(page)).toMatchObject({ id: guest.id, guestSince: null })
  } finally {
    await cleanup(request, email)
  }
})

test(`a guest who moves to another account takes along an edit written offline`, async ({ page, request }) => {
  test.setTimeout(120_000)
  const email = `e2e-guest-move-${uuidV7().slice(-8)}@example.com`
  const headers = { origin: apiBase, "sec-fetch-site": `same-origin` }
  const update = `**/api/call/note.update`
  // Going offline leaves an open socket open. The test closes it, so the edit goes over HTTP.
  let closeSockets = false
  const sockets: WebSocketRoute[] = []
  await page.routeWebSocket(/\/api\/ws$/, (socket) => {
    if (closeSockets) return void socket.close()
    sockets.push(socket)
    socket.connectToServer()
  })
  try {
    const signedUp = await signUpWithCode(request, `${apiBase}/api/auth/password/sign-up`, {
      headers,
      data: { email, password: `Passw0rd!` },
    })
    expect(signedUp.ok(), await signedUp.text()).toBe(true)
    await tryItNow(page)
    const guest = await me(page)
    const { groups: [{ id: groupId }] } = await (await page.request.get(`/api/groups`)).json()
    await seedNote(page.request, headers, {
      groupId,
      id: uuidV7(),
      title: `Plan`,
      body: `Old text`,
    })

    await page.locator(`[data-e2e=note-item-title] a`).filter({ hasText: `Plan` }).click()
    await expect(page.locator(`[data-e2e=note-body]`)).toHaveValue(`Old text`)
    closeSockets = true
    for (const socket of sockets) await socket.close()
    await page.route(update, (route) => route.abort(`internetdisconnected`))
    await page.context().setOffline(true)
    await page.locator(`[data-e2e=note-body]`).fill(`Newest text`)
    await page.locator(`[data-e2e=note-save]`).click()
    await expect(page.locator(`[data-e2e=offline-status]`)).toContainText(`1 change waiting`)
    await page.context().setOffline(false)

    await page.locator(`[data-e2e=guest-banner-keep]`).click()
    const before = await lastMail(request, lastMailUrl, email)
    await page.locator(`[data-e2e=keep-email]`).fill(email)
    await page.locator(`[data-e2e=keep-password]`).fill(`An0ther-one!`)
    await page.locator(`[data-e2e=keep-email-submit]`).click()
    const code = page.locator(`[data-e2e=mailed-code-step-code]`)
    await code.pressSequentially(await nextCode(request, lastMailUrl, email, before))
    await code.press(`Enter`)
    await expect(page).toHaveURL(`/keep/taken`)
    // A provider's round trip lands here with a page load: the edits are found after one too.
    await page.reload()

    await page.locator(`input[value=move]`).check()
    const password = page.locator(`[data-e2e=taken-password]`)
    await password.fill(`Passw0rd!`)
    const submit = page.locator(`[data-e2e=taken-submit]`)
    const dialog = page.locator(`dialog[data-e2e=taken-send]`)
    const cancel = dialog.locator(`[data-e2e=confirm-dialog-cancel]`)
    const confirm = dialog.locator(`[data-e2e=confirm-dialog-confirm]`)
    for (
      const close of [
        () => page.keyboard.press(`Escape`),
        () => cancel.click(),
        () => dialog.getByRole(`button`, { name: `Close` }).click(),
      ]
    ) {
      await submit.click()
      await expect(cancel).toBeFocused()
      await close()
      await expect(dialog).toHaveCount(0)
      await expect(submit).toBeFocused()
      await expect(password).toHaveValue(`Passw0rd!`)
    }

    const setLanguage = async (language: string) => {
      await page.keyboard.press(`Escape`)
      await page.locator(`[data-e2e=rail-shell-more]`).click()
      await page.locator(`[data-e2e=app-shell-sheet-language]`).click()
      const picker = page.locator(`[data-e2e=language-dialog]`)
      await picker.locator(`[role=option][data-value="${language}"]`).click()
      await expect(page.locator(`html`)).toHaveAttribute(`lang`, language)
      await picker.locator(`[data-e2e=language-dialog-done]`).click()
    }
    await expectFitsInLanguages(page, {
      languages: [`ar`, `de`, `es`, `fr`, `ja`, `pt-BR`, `ru`, `zh-CN`, `en`],
      open: async (language) => {
        await setLanguage(language)
        await submit.click()
        await expectFitsInLanguages(page, {
          languages: [language],
          open: () => {},
          target: () => cancel,
        })
      },
      target: () => confirm,
    })

    // Still no way to send: nothing moves, and the page says so.
    await confirm.click()
    await expect(page.locator(`[data-e2e=taken-error]`)).toContainText(`nothing was moved`)
    expect((await me(page)).id).toBe(guest.id)

    await submit.click()
    await expect(confirm).toBeVisible()
    await page.unroute(update)
    await confirm.click()
    await page.waitForURL(`/profile?moved=1`)
    expect((await me(page)).guestSince).toBeNull()
    const moved = await page.request.get(`/api/groups/${groupId}/notes`)
    expect((await moved.json()).notes).toContainEqual(
      expect.objectContaining({ title: `Plan`, body: `Newest text` }),
    )
  } finally {
    await cleanup(request, email)
  }
})
