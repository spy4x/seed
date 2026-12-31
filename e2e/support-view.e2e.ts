import type { APIRequestContext, Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { seedNote } from "./fixtures/notes.ts"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The support view: an administrator opens a read-only view of a person from their page in the
 * admin app, the app names both in a banner on every screen of a new tab, refuses writes, and
 * Leave ends the view. A view that cannot open says why and can be tried again.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const password = "Passw0rd!"
const VIEWER = 1
const OPERATOR = 2
const ADMINISTRATOR = 4
const READ_ONLY = "You are viewing this account as its owner, so you cannot change it."

interface Person {
  email: string
  id: number
  api: APIRequestContext
  headers: Record<string, string>
  /** The group sign-up made and selected. */
  groupId: string
}

/** Signs a new account up in its own cookie jar and gives it a name. */
async function person(
  newContext: () => Promise<APIRequestContext>,
  firstName: string,
  lastName: string,
): Promise<Person> {
  const email = `e2e-support-view-${uuidV7().slice(-10)}@example.com`
  const api = await newContext()
  const headers: Record<string, string> = { origin: appBase, "sec-fetch-site": "same-origin" }
  const signedUp = await signUpWithCode(api, `${appBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(signedUp.ok(), await signedUp.text()).toBe(true)
  const me = await api.get(`${appBase}/api/auth/me`)
  const { id } = await me.json() as { id: number }
  const selected = await api.get(`${appBase}/api/groups/selected`)
  const { groupId } = await selected.json() as { groupId: string }
  const self = { email, id, api, headers, groupId }
  await call(self, "profile.update", { firstName, lastName })
  return self
}

async function call(as: Person, name: string, data: unknown): Promise<void> {
  const response = await as.api.post(`${appBase}/api/call/${name}`, {
    headers: { ...as.headers, "x-realtime-user": String(as.id), "idempotency-key": uuidV7() },
    data,
  })
  expect(response.status(), await response.text()).toBe(200)
}

async function note(as: Person, groupId: string, title: string): Promise<void> {
  await seedNote(as.api, as.headers, { groupId, id: uuidV7(), title, body: "" })
}

/** Opens the "View as this person" dialog on the admin page of `id`. */
async function askForView(desk: Page, id: number): Promise<void> {
  await desk.goto(`${adminBase}/users/${id}`)
  await desk.locator("[data-e2e=admin-user-menu]").click()
  await desk.locator("[data-e2e=admin-view-as-open]").click()
  await expect(desk.locator("[data-e2e=admin-action-dialog]")).toBeVisible()
}

/** Confirms the open dialog and returns the new tab. The admin page keeps no trace of the link. */
async function openView(desk: Page): Promise<Page> {
  const opened = desk.context().waitForEvent("page")
  const answered = desk.waitForResponse((response) => response.url().endsWith("/view-as"))
  await desk.locator("[data-e2e=admin-action-submit]").click()
  const { url } = await (await answered).json() as { url: string }
  // The message goes after five seconds, which the new tab can take to load on a busy machine.
  await expect(desk.getByText("opened in a new tab")).toBeVisible()
  const code = new URL(url).searchParams.get("code")!
  expect(await desk.content()).not.toContain(code)
  const view = await opened
  const banner = view.locator("[data-e2e=support-view-banner]")
  await gotoApp(view, `${appBase}/`, banner, () => view.waitForURL(`${appBase}/**`))
  expect(await view.evaluate(() => opener)).toBeNull()
  await expect(desk.locator("[data-e2e=admin-action-dialog]")).toHaveCount(0)
  expect(await desk.content()).not.toContain(code)
  expect(desk.url()).not.toContain(code)
  return view
}

/** The dialog says `message` and can be confirmed again, and no new tab stays open. */
async function expectFailure(desk: Page, message: string): Promise<void> {
  await expect(desk.locator("[data-e2e=admin-action-dialog]")).toContainText(message)
  await expect(desk.locator("[data-e2e=admin-action-submit]")).toBeEnabled()
  await expect.poll(() => desk.context().pages().length).toBe(1)
}

/** The menu of the admin page on screen shows the entry disabled, with `reason` under it. */
async function expectDisabled(desk: Page, reason: string): Promise<void> {
  await desk.locator("[data-e2e=admin-user-menu]").click()
  const entry = desk.locator("[data-e2e=admin-view-as-open]")
  await expect(entry).toBeDisabled()
  await expect(entry).toContainText(reason)
}

/** Makes the page's next `window.open` answer `null`, as a pop-up blocker does. */
async function blockNextTab(desk: Page): Promise<void> {
  await desk.evaluate(() => {
    const open = globalThis.open
    globalThis.open = () => {
      globalThis.open = open
      return null
    }
  })
}

test("a support view is named, read-only and can be left", async ({ browser, playwright, request }) => {
  test.setTimeout(240_000)
  const newContext = () => playwright.request.newContext()
  const people: Person[] = []
  const admin = await browser.newContext({ baseURL: appBase })
  try {
    const operator = await person(newContext, "Olivia", "Operator")
    people.push(operator)
    const ada = await person(newContext, "Adaeze-Konstantina", "Wolfeschlegelsteinhausen-Berger")
    people.push(ada)
    const bo = await person(newContext, "Bo", "Second")
    people.push(bo)
    const team = uuidV7()
    await call(ada, "group.create", { id: team, name: "Field team" })
    await payForGroup(ada.api, appBase, team)
    await note(ada, ada.groupId, "Ada private plan")
    await note(ada, team, "Ada team minutes")
    const setRole = async (login: string, role: number) => {
      const changed = await request.post(`${appBase}/api/test/set-role`, { data: { login, role } })
      expect(changed.ok(), await changed.text()).toBe(true)
    }
    await setRole(operator.email, ADMINISTRATOR)

    const desk = await admin.newPage()
    await desk.goto(`${adminBase}/sign-in`)
    await desk.locator("[data-e2e=auth-form-login]").fill(operator.email)
    await desk.locator("[data-e2e=auth-form-password]").fill(password)
    await desk.locator("[data-e2e=auth-form-submit]").click()
    await expect(desk).toHaveURL(`${adminBase}/`)

    await askForView(desk, ada.id)
    await desk.keyboard.press("Escape")
    await expect(desk.locator("[data-e2e=admin-action-dialog]")).toHaveCount(0)
    await expect(desk.locator("[data-e2e=admin-user-menu]")).toBeFocused()

    // A blocked tab asks the API for nothing; a request that fails takes its tab away again.
    const asked: string[] = []
    desk.on("request", (sent) => {
      if (sent.url().endsWith("/view-as")) asked.push(sent.method())
    })
    await askForView(desk, ada.id)
    await blockNextTab(desk)
    await desk.locator("[data-e2e=admin-action-submit]").click()
    await expectFailure(desk, "Your browser blocked the new tab")
    expect(asked).toEqual([])
    await desk.route("**/view-as", (route) => route.abort(), { times: 1 })
    await desk.locator("[data-e2e=admin-action-submit]").click()
    await expectFailure(desk, "Something went wrong")
    expect(asked).toEqual(["POST"])

    const ops = await openView(desk)
    const banner = ops.locator("[data-e2e=support-view-banner]")
    const notes = ops.getByRole("navigation", { name: "Main navigation" })
      .getByRole("link", { name: "Notes" })
    await expect(banner).toContainText("Adaeze-Konstantina Wolfeschlegelsteinhausen-Berger")
    await expect(banner).toContainText("Olivia Operator")
    await gotoApp(ops, `${appBase}/notes`, banner)
    await expect(ops.getByText("Ada private plan")).toBeVisible()

    await ops.locator("[data-e2e=group-picker]").click()
    await ops.locator(`[data-e2e=group-picker-${team}]`).click()
    await expect(ops.getByText("Ada team minutes")).toBeVisible()
    await expect(ops.getByText("Ada private plan")).toHaveCount(0)

    // The choice stayed in the page: a reload keeps the view and forgets the group.
    await gotoApp(ops, `${appBase}/notes`, banner, () => ops.reload())
    await expect(ops.getByText("Ada private plan")).toBeVisible()

    await gotoApp(ops, `${appBase}/profile/account`, ops.locator("[data-e2e=data-export-request]"))
    await ops.locator("[data-e2e=data-export-request]").click()
    await expect(ops.locator("[data-e2e=data-export-error]")).toContainText(READ_ONLY)

    // On a phone the banner is in view after going to another page from a scrolled one.
    await ops.setViewportSize({ width: 390, height: 700 })
    await ops.evaluate(() => scrollTo(0, document.documentElement.scrollHeight))
    expect(await ops.evaluate(() => scrollY)).toBeGreaterThan(0)
    await notes.click()
    await expect(ops.getByText("Ada private plan")).toBeVisible()
    await expect(banner).toBeInViewport({ ratio: 1 })
    expect(
      await ops.evaluate(() =>
        document.documentElement.scrollWidth - document.documentElement.clientWidth
      ),
    ).toBe(0)
    const axe = await new AxeBuilder({ page: ops }).analyze()
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`))
      .toEqual([])

    const leave = ops.locator("[data-e2e=support-view-leave]")
    await ops.route("**/api/auth/sign-out", (route) => route.abort())
    await leave.click()
    await expect(ops.locator("[data-e2e=support-view-error]")).toContainText("Could not leave")
    await expect(leave).toBeFocused()
    await ops.unroute("**/api/auth/sign-out")
    await leave.click()
    await expect(ops).toHaveURL(`${appBase}/sign-in`)
    await expect(banner).toHaveCount(0)
    await ops.close()

    await askForView(desk, bo.id)
    await desk.route("**/view-as", (route) => route.fulfill({ status: 500 }), { times: 1 })
    await desk.locator("[data-e2e=admin-action-submit]").click()
    await expectFailure(desk, "Something went wrong")
    const next = await openView(desk)
    const nextBanner = next.locator("[data-e2e=support-view-banner]")
    await expect(nextBanner).toContainText("Bo Second")
    await gotoApp(next, `${appBase}/notes`, nextBanner)
    await expect(next.locator("[data-e2e=note-new]").first()).toBeVisible()
    await expect(next.getByText(/Ada (private plan|team minutes)/)).toHaveCount(0)
    await expect(nextBanner).not.toContainText("Adaeze")

    await next.locator("[data-e2e=support-view-leave]").click()
    await expect(next).toHaveURL(`${appBase}/sign-in`)
    await next.reload()
    await expect(next.locator("[data-e2e=auth-form-login]")).toBeVisible()
    await desk.goto(`${adminBase}/users`)
    await expect(desk.locator("[data-e2e=admin-users-title]")).toBeVisible()

    // Someone with a role of their own, or blocked, cannot be viewed, and the menu says why.
    await setRole(ada.email, OPERATOR)
    await desk.goto(`${adminBase}/users/${ada.id}`)
    await expectDisabled(desk, "Not available for operators and higher roles")
    await setRole(ada.email, VIEWER)
    await desk.goto(`${adminBase}/users/${ada.id}`)
    await desk.locator("[data-e2e=admin-user-menu]").click()
    await desk.locator("[data-e2e=admin-block-open]").click()
    await desk.locator("[data-e2e=admin-action-submit]").click()
    await expect(desk.locator("[data-e2e=admin-user-blocked-notice]")).toBeVisible()
    await expect(desk.locator("[data-e2e=admin-action-dialog]")).toHaveCount(0)
    await expectDisabled(desk, "Not available while they're blocked")

    await signIn(next, bo.email, password)
    await expect(next.locator("[data-e2e=account-menu-button]").first()).toBeAttached()
    await expect(nextBanner).toHaveCount(0)
  } finally {
    await admin.close()
    for (const { email, api } of people) {
      const response = await request.post(`${appBase}/api/test/cleanup-user`, {
        data: { login: email },
      })
      expect.soft(response.status(), await response.text()).toBe(200)
      await api.dispose()
    }
  }
})
