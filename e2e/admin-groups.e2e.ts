import type { APIRequestContext, BrowserContext } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The admin app's groups module: an operator finds a group by its name, sees its members,
 * its invitations and its activity, removes a member and revokes an invitation, and the group's
 * activity says an operator did both. The person page links to the group. In the Files tab
 * the operator finds a file by its name among many, sees its thumbnail, opens and downloads it,
 * each written to the audit log once, and removes it.
 */

// In double quotes: `deno task e2e:local` adds its ports to these two strings only in that form.
const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const headers = { origin: appBase, "sec-fetch-site": `same-origin` }
const password = `Passw0rd!`
const OPERATOR = 2
const SUPERVISOR = 3
const EDITOR = 2

async function cleanup(request: APIRequestContext, email: string) {
  const response = await request.post(`${appBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  expect.soft(response.status(), await response.text()).toBe(200)
}

/** Creates `email`'s account over the API; the request stays signed in as them. */
async function signUp(request: APIRequestContext, email: string) {
  const response = await signUpWithCode(request, `${appBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(response.ok(), await response.text()).toBe(true)
}

/** A 1x1 PNG a browser draws. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4o6EBAAMQAS0ujiXaAAAAAElFTkSuQmCC",
  "base64",
)

/** Calls one operation as the signed-in `request`, as the SPA does without a socket. */
async function call(request: APIRequestContext, userId: number, name: string, data: unknown) {
  const response = await request.post(`${appBase}/api/call/${name}`, {
    headers: { ...headers, "x-realtime-user": String(userId), "idempotency-key": uuidV7() },
    data,
  })
  expect(response.ok(), `${name}: ${await response.text()}`).toBe(true)
  return (await response.json()).result
}

/** Uploads `name` to the note as the signed-in `request`: sign, PUT the bytes, confirm. */
async function attach(
  request: APIRequestContext,
  userId: number,
  groupId: string,
  noteId: string,
  name: string,
) {
  const signed = await call(request, userId, `attachment.sign`, {
    groupId,
    noteId,
    name,
    contentType: `image/png`,
    size: PNG.length,
  })
  const put = await request.put(signed.url, { headers: signed.headers, data: PNG })
  expect(put.ok(), await put.text()).toBe(true)
  await call(request, userId, `attachment.confirm`, { groupId, id: signed.id })
}

async function signOut(request: APIRequestContext) {
  const response = await request.post(`${appBase}/api/auth/sign-out`, { headers })
  expect(response.ok(), await response.text()).toBe(true)
}

test.describe(`the admin app's groups`, () => {
  test(`an operator finds a group, removes a member and revokes an invitation, both on its activity`, async ({ browser, request }) => {
    const id = uuidV7().slice(-8)
    const ownerEmail = `e2e-admin-groups-owner-${id}@example.com`
    const memberEmail = `e2e-admin-groups-member-${id}@example.com`
    const operatorEmail = `e2e-admin-groups-ops-${id}@example.com`
    const groupName = `Admin team ${id}`
    let admin: BrowserContext | null = null
    try {
      // The owner makes a group with an invitation link; a second person joins it as an editor.
      await signUp(request, ownerEmail)
      const groupId = uuidV7()
      const created = await request.post(`${appBase}/api/groups`, {
        headers,
        data: { id: groupId, name: groupName },
      })
      expect(created.status(), await created.text()).toBe(201)
      await payForGroup(request, appBase, groupId)
      const invited = await request.post(`${appBase}/api/groups/${groupId}/invitations`, {
        headers,
        data: {
          role: 1,
          expiresInDays: 7,
          maxUses: 1,
          email: null,
          sendEmail: false,
          acceptSeatPrice: true,
        },
      })
      expect(invited.status(), await invited.text()).toBe(201)
      const exported = await request.get(
        `${appBase}/api/groups/${groupId}/export?format=csv&language=en`,
        { headers },
      )
      expect(exported.status(), await exported.text()).toBe(200)
      await signOut(request)
      await signUp(request, memberEmail)
      await signOut(request)
      const added = await request.post(`${appBase}/api/test/add-member`, {
        data: { login: memberEmail, groupId, role: EDITOR },
      })
      expect(added.status(), await added.text()).toBe(200)
      await signUp(request, operatorEmail)
      await signOut(request)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator(`[data-e2e=auth-form-login]`).fill(operatorEmail)
      await ops.locator(`[data-e2e=auth-form-password]`).fill(password)
      await ops.locator(`[data-e2e=auth-form-submit]`).click()
      await expect(ops.locator(`[data-e2e=admin-dashboard-title]`)).toBeVisible()

      // The sidebar opens the groups; the search finds the group by its name as it is typed.
      await ops.getByRole(`navigation`, { name: `Admin sections` })
        .getByRole(`link`, { name: `Groups` }).click()
      await expect(ops).toHaveURL(`${adminBase}/groups`)
      await expect(ops.locator(`[data-e2e=admin-groups-title]`)).toBeVisible()
      await ops.locator(`[data-e2e=admin-groups-filters] [data-e2e=filter-search]`).fill(groupName)
      await expect(ops.locator(`[data-e2e=admin-groups-count]`)).toHaveText(`1 group`)
      const row = ops.locator(`[data-e2e=admin-groups-list] tbody tr`)
      await expect(row).toHaveCount(1)
      await expect(row).toContainText(ownerEmail)

      // At 1280px every column fits without scrolling, the table is as tall as its one row, and
      // the owner's long address stays on one line with the full address in its tooltip.
      const box = ops.locator(`[data-e2e=admin-groups-list] table`).locator(`..`)
      const fit = await box.evaluate((element) => ({
        scrolls: element.scrollWidth > element.clientWidth,
        spare: element.clientHeight - element.querySelector(`table`)!.offsetHeight,
      }))
      expect(fit.scrolls).toBe(false)
      expect(fit.spare).toBeLessThan(8)
      const owner = row.locator(`[data-e2e=admin-groups-owner]`)
      await expect(owner).toHaveAttribute(`title`, ownerEmail)
      expect((await owner.boundingBox())!.height).toBeLessThan(30)

      // On a phone only the group and its member count stay, and they fit. The group's cell names
      // the owner instead, with the whole address as text: a touch screen opens no tooltip.
      const columns = ops.locator(`[data-e2e=admin-groups-list] th:visible`)
      await ops.setViewportSize({ width: 390, height: 844 })
      await expect(columns).toHaveText([/Group/, /Members/])
      await expect(row.locator(`[data-e2e=admin-groups-owner-phone]`)).toBeVisible()
      await expect(row.locator(`[data-e2e=admin-groups-owner-phone]`)).toContainText(ownerEmail)
      expect(await box.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false)
      // Between the two, the plan, the note count and the creation date go, and nothing scrolls.
      await ops.setViewportSize({ width: 1024, height: 768 })
      await expect(columns).toHaveText([/Group/, `Owner`, /Members/, /Last activity/])
      expect(await box.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(false)
      await ops.setViewportSize({ width: 1280, height: 720 })
      await expect(columns).toHaveCount(7)
      await ops.locator(`[data-e2e=admin-group-${groupId}]`).click()

      // The group's page: the header card and its members with their roles.
      await expect(ops).toHaveURL(`${adminBase}/groups/${groupId}`)
      await expect(ops.locator(`[data-e2e=admin-group-title]`)).toHaveText(groupName)
      await expect(ops.locator(`[data-e2e=admin-group-owner]`)).toHaveText(ownerEmail)
      const members = ops.locator(`[data-e2e=admin-group-members] > li`)
      await expect(members).toHaveCount(2)
      const member = members.filter({ hasText: memberEmail })
      await expect(member).toContainText(`Editor`)
      await expect(members.filter({ hasText: ownerEmail })).toContainText(`Owner`)

      // Removes the member: the dialog only confirms, it asks for no password.
      await member.locator(`[data-e2e=admin-group-member-menu]`).click()
      await ops.locator(`[data-e2e=admin-group-remove-open]`).click()
      await expect(ops.locator(`[data-e2e=admin-group-dialog] input`)).toHaveCount(0)
      await ops.locator(`[data-e2e=admin-group-action-submit]`).click()
      await expect(ops.locator(`[data-e2e=toasts]`)).toContainText(
        `is no longer in \u2068${groupName}\u2069`,
      )
      await expect(members).toHaveCount(1)

      // Revokes the invitation link from its tab.
      await ops.getByRole(`tab`, { name: /Invitations/ }).click()
      await expect(ops).toHaveURL(/\?tab=invitations$/)
      const state = ops.locator(`[data-e2e=admin-group-invitation-state]`)
      await expect(state).toHaveText(`Pending`)
      await ops.locator(`[data-e2e=admin-group-invitation-menu]`).click()
      await ops.locator(`[data-e2e=admin-group-revoke-open]`).click()
      await ops.locator(`[data-e2e=admin-group-action-submit]`).click()
      await expect(ops.locator(`[data-e2e=toasts]`)).toContainText(`Invitation to`)
      await expect(state).toHaveText(`Revoked`)

      // The activity names both, as done from the admin area.
      await ops.getByRole(`tab`, { name: `Activity` }).click()
      const exportRow = ops.locator(`[data-e2e=admin-group-export-row]`)
      await expect(exportRow).toHaveCount(1)
      await expect(exportRow).toContainText(`Spreadsheets`)
      await expect(exportRow).toContainText(ownerEmail)
      const activity = ops.locator(`[data-e2e=admin-group-activity]`)
      await expect(activity.locator(`[data-e2e=admin-group-event-group\\.member_removed]`))
        .toContainText(`By an operator`)
      await expect(activity.locator(`[data-e2e=admin-group-event-group\\.invitation_revoked]`))
        .toContainText(`By an operator`)

      // The owner's page in the admin app links back to the group.
      await ops.locator(`[data-e2e=admin-group-owner]`).click()
      await ops.getByRole(`tab`, { name: /Groups/ }).click()
      await ops.locator(`[data-e2e=admin-user-group-${groupId}]`).click()
      await expect(ops).toHaveURL(`${adminBase}/groups/${groupId}`)
    } finally {
      await admin?.close()
      for (const email of [memberEmail, operatorEmail, ownerEmail]) await cleanup(request, email)
    }
  })

  test(`an operator finds a file by its name among many, opens and downloads it, each audited once, and removes it`, async ({ browser, request }) => {
    // 27 uploads over the API take longer than the default 30 seconds.
    test.setTimeout(120_000)
    const id = uuidV7().slice(-8)
    const ownerEmail = `e2e-admin-files-owner-${id}@example.com`
    const operatorEmail = `e2e-admin-files-ops-${id}@example.com`
    const groupName = `Files team ${id}`
    let admin: BrowserContext | null = null
    try {
      // The owner fills three notes with 27 pictures: more than one page of 25.
      await signUp(request, ownerEmail)
      const me = await (await request.get(`${appBase}/api/auth/me`)).json()
      const groupId = uuidV7()
      const created = await request.post(`${appBase}/api/groups`, {
        headers,
        data: { id: groupId, name: groupName },
      })
      expect(created.status(), await created.text()).toBe(201)
      await payForGroup(request, appBase, groupId)
      for (let note = 0; note < 3; note++) {
        const noteId = uuidV7()
        const title = note === 0 ? `Trip receipts` : `Album ${note}`
        await call(request, me.id, `note.create`, { groupId, id: noteId, title, body: `` })
        for (let file = 0; file < 9; file++) {
          const name = note === 0 && file === 4 ? `abusive-${id}.png` : `IMG_${note}${file}.png`
          await attach(request, me.id, groupId, noteId, name)
        }
      }
      await signOut(request)
      await signUp(request, operatorEmail)
      await signOut(request)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: OPERATOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase, acceptDownloads: true })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator(`[data-e2e=auth-form-login]`).fill(operatorEmail)
      await ops.locator(`[data-e2e=auth-form-password]`).fill(password)
      await ops.locator(`[data-e2e=auth-form-submit]`).click()
      await expect(ops.locator(`[data-e2e=admin-dashboard-title]`)).toBeVisible()

      // The Files tab: a page of 25 named rows with thumbnails, and the pages under them.
      await ops.goto(`${adminBase}/groups/${groupId}?tab=files`)
      const count = ops.locator(`[data-e2e=admin-group-files-count]`)
      await expect(count).toHaveText(`27 files`)
      const rows = ops.getByRole(`list`, { name: `Files` }).getByRole(`listitem`)
      await expect(rows).toHaveCount(25)
      await expect(ops.getByRole(`navigation`, { name: `Pages of files` })).toBeVisible()
      const thumbnail = rows.first().locator(`img`)
      await expect(thumbnail).toHaveAttribute(`src`, /\/api\/admin\/groups\/.+\/thumbnail$/)
      await expect.poll(() => thumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(1)

      // The search finds the file by part of its name; the address keeps it.
      await ops.getByLabel(`File name`).fill(`ABUSIVE`)
      await ops.locator(`[data-e2e=admin-group-files-submit]`).click()
      await expect(count).toHaveText(`1 file matches “ABUSIVE”`)
      await expect(ops).toHaveURL(/\?tab=files&q=ABUSIVE$/)
      const row = rows.filter({ hasText: `abusive-${id}.png` })
      await expect(rows).toHaveCount(1)
      await expect(row).toContainText(`in “Trip receipts”`)

      // Opening shows the picture in the lightbox; downloading saves it under its name.
      await ops.getByRole(`button`, { name: `Open abusive-${id}.png` }).click()
      const shown = ops.locator(`dialog[open] img`)
      await expect.poll(() => shown.evaluate((image: HTMLImageElement) => image.naturalWidth))
        .toBe(1)
      await ops.keyboard.press(`Escape`)
      await ops.getByRole(`button`, { name: `Actions for abusive-${id}.png` }).click()
      const [download] = await Promise.all([
        ops.waitForEvent(`download`),
        ops.getByRole(`menuitem`, { name: `Download` }).click(),
      ])
      expect(download.suggestedFilename()).toBe(`abusive-${id}.png`)

      // Removing it asks first, names the file, and leaves nothing that matches: focus goes back
      // to the search field, since the row it would move to is gone.
      await ops.getByRole(`button`, { name: `Actions for abusive-${id}.png` }).click()
      await ops.getByRole(`menuitem`, { name: `Remove file` }).click()
      await expect(ops.locator(`[data-e2e=admin-group-dialog]`)).toContainText(
        `Remove “abusive-${id}.png”?`,
      )
      await ops.locator(`[data-e2e=admin-group-action-submit]`).click()
      await expect(ops.locator(`[data-e2e=toasts]`)).toContainText(`File removed from`)
      await expect(count).toHaveText(`No files match “ABUSIVE”`)
      await expect(ops.getByLabel(`File name`)).toBeFocused()

      // The audit log names the operator's open and download of the file.
      await ops.goto(`${adminBase}/audit`)
      const log = ops.locator(`main`)
      await expect(log).toContainText(`File opened by an operator`)
      await expect(log).toContainText(`File downloaded by an operator`)
      await expect(log).toContainText(`abusive-${id}.png`)
      // One Download is one row: Chromium fetches the download's address a second time, and the
      // request id in that address keeps the repeat out of the log. The request goes from the
      // admin page: the browser resolves `admin.localhost`, but the CI container's Node resolver
      // does not.
      const downloads = await ops.evaluate(async () => {
        const response = await fetch(`/api/admin/audit?event=activity%3Aoperator.file_downloaded`)
        return { status: response.status, body: await response.json() }
      })
      expect(downloads.status).toBe(200)
      const { entries } = downloads.body as { entries: { fileName: string | null }[] }
      expect(entries.filter((entry) => entry.fileName === `abusive-${id}.png`)).toHaveLength(1)
    } finally {
      await admin?.close()
      for (const email of [operatorEmail, ownerEmail]) await cleanup(request, email)
    }
  })

  test(`a supervisor gives a group the paid plan free with a reason and an end date, then ends the gift after confirming`, async ({ browser, request }) => {
    const id = uuidV7().slice(-8)
    const ownerEmail = `e2e-admin-gift-owner-${id}@example.com`
    const operatorEmail = `e2e-admin-gift-ops-${id}@example.com`
    const groupName = `Gifted team ${id}`
    const reason = `Partner school ${id}`
    let admin: BrowserContext | null = null
    try {
      // The owner makes a group and pays for nothing: only a group with no live subscription
      // may get a gift.
      await signUp(request, ownerEmail)
      const groupId = uuidV7()
      const created = await request.post(`${appBase}/api/groups`, {
        headers,
        data: { id: groupId, name: groupName },
      })
      expect(created.status(), await created.text()).toBe(201)
      await signOut(request)
      await signUp(request, operatorEmail)
      await signOut(request)
      const promoted = await request.post(`${appBase}/api/test/set-role`, {
        data: { login: operatorEmail, role: SUPERVISOR },
      })
      expect(promoted.ok(), await promoted.text()).toBe(true)

      admin = await browser.newContext({ baseURL: adminBase })
      const ops = await admin.newPage()
      await ops.goto(`${adminBase}/sign-in`)
      await ops.locator(`[data-e2e=auth-form-login]`).fill(operatorEmail)
      await ops.locator(`[data-e2e=auth-form-password]`).fill(password)
      await ops.locator(`[data-e2e=auth-form-submit]`).click()
      await expect(ops.locator(`[data-e2e=admin-dashboard-title]`)).toBeVisible()
      await ops.goto(`${adminBase}/groups/${groupId}`)
      await expect(ops.locator(`[data-e2e=admin-group-title]`)).toHaveText(groupName)
      const gift = ops.locator(`[data-e2e=admin-group-gift]`)
      await expect(gift).toHaveCount(0)

      // Gives the plan with a reason and an end date a month away.
      const menu = ops.locator(`[data-e2e=admin-group-menu]`)
      await menu.click()
      await ops.locator(`[data-e2e=admin-group-gift-open]`).click()
      const dialog = ops.locator(`[data-e2e=admin-group-dialog]`)
      await expect(dialog).toBeVisible()
      await dialog.locator(`[data-e2e=admin-group-gift-reason]`).fill(reason)
      const ends = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
      await dialog.locator(`[data-e2e=admin-group-gift-ends]`).fill(ends)
      await dialog.locator(`[data-e2e=admin-group-action-submit]`).click()
      await expect(ops.locator(`[data-e2e=toasts]`)).toContainText(`plan free now`)
      await expect(dialog).toHaveCount(0)
      await expect(menu).toBeFocused()
      await expect(gift).toContainText(reason)
      await expect(gift).toContainText(`given free`)

      // The gift survives a reload: the page reads it from the API.
      await ops.reload()
      await expect(gift).toContainText(reason)

      // Ends it: the menu offers no second gift, and the end waits for the confirmation.
      await menu.click()
      await expect(ops.locator(`[data-e2e=admin-group-gift-open]`)).toHaveCount(0)
      await ops.locator(`[data-e2e=admin-group-end-gift-open]`).click()
      await expect(dialog).toBeVisible()
      await expect(gift).toContainText(reason)
      await dialog.locator(`[data-e2e=admin-group-action-submit]`).click()
      await expect(ops.locator(`[data-e2e=toasts]`)).toContainText(`has ended`)
      await expect(gift).toHaveCount(0)
      await expect(ops.locator(`[data-e2e=admin-group-card]`)).toContainText(`Free plan`)
      await ops.reload()
      await expect(ops.locator(`[data-e2e=admin-group-title]`)).toHaveText(groupName)
      await expect(gift).toHaveCount(0)
    } finally {
      await admin?.close()
      for (const email of [operatorEmail, ownerEmail]) await cleanup(request, email)
    }
  })
})
// Temporary: CI measurement, reverted by the next commit.
