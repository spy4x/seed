import type { APIRequestContext, Page } from "@playwright/test"
import { AxeBuilder } from "@axe-core/playwright"
import { expect, test } from "./fixtures/stack.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { gotoApp, signIn } from "./fixtures/app.ts"
import { seedNote } from "./fixtures/notes.ts"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

/**
 * The support view: an administrator opens a read-only view of a person from the admin host, the
 * app names both in a banner on every screen, refuses writes, and Leave ends the view.
 */

const appBase = "http://app.localhost"
const adminBase = "http://admin.localhost"
const password = "Passw0rd!"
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

/** Asks for a view of `id` on the admin page and follows the link, as an operator would. */
async function openView(ops: Page, id: number): Promise<void> {
  await ops.goto(`${adminBase}/users`)
  await expect(ops.locator("[data-e2e=admin-users-title]")).toBeVisible()
  const url = await ops.evaluate(async (id) => {
    const response = await fetch(`/api/admin/users/${id}/view-as`, { method: "POST" })
    if (!response.ok) throw new Error(`view-as: ${response.status} ${await response.text()}`)
    return (await response.json() as { url: string }).url
  }, id)
  await ops.evaluate((url) => {
    const link = document.createElement("a")
    Object.assign(link, { href: url, referrerPolicy: "origin", textContent: "open", id: "view" })
    link.style.cssText = "position:fixed;top:0;left:0;z-index:2147483647;padding:8px"
    document.body.append(link)
  }, url)
  await ops.locator("#view").click()
  await expect(ops.locator("[data-e2e=support-view-banner]")).toBeVisible()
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
    const promoted = await request.post(`${appBase}/api/test/set-role`, {
      data: { login: operator.email, role: ADMINISTRATOR },
    })
    expect(promoted.ok(), await promoted.text()).toBe(true)

    const ops = await admin.newPage()
    await ops.goto(`${adminBase}/sign-in`)
    await ops.locator("[data-e2e=auth-form-login]").fill(operator.email)
    await ops.locator("[data-e2e=auth-form-password]").fill(password)
    await ops.locator("[data-e2e=auth-form-submit]").click()
    await expect(ops).toHaveURL(`${adminBase}/`)

    await openView(ops, ada.id)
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

    await openView(ops, bo.id)
    await expect(banner).toContainText("Bo Second")
    await gotoApp(ops, `${appBase}/notes`, banner)
    await expect(ops.locator("[data-e2e=note-new]").first()).toBeVisible()
    await expect(ops.getByText(/Ada (private plan|team minutes)/)).toHaveCount(0)
    await expect(banner).not.toContainText("Adaeze")

    await leave.click()
    await expect(ops).toHaveURL(`${appBase}/sign-in`)
    await ops.reload()
    await expect(ops.locator("[data-e2e=auth-form-login]")).toBeVisible()
    const still = await admin.newPage()
    await still.goto(`${adminBase}/users`)
    await expect(still.locator("[data-e2e=admin-users-title]")).toBeVisible()

    await signIn(ops, bo.email, password)
    await expect(ops.locator("[data-e2e=account-menu-button]").first()).toBeAttached()
    await expect(banner).toHaveCount(0)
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
