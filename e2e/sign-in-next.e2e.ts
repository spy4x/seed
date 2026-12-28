import type { APIRequestContext, Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp } from "./fixtures/app.ts"
import { currentStep, enrolTotp, totpCode } from "./fixtures/totp.ts"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { signUpWithCode } from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }
const password = "Passw0rd!"

async function cleanup(request: APIRequestContext, email: string, soft = false): Promise<void> {
  const response = await request.post(`${apiBase}/api/test/cleanup-user`, {
    data: { login: email },
  })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}

/** Signs `email` up through `api` and writes one note into its group; returns the note's id. */
async function accountWithNote(api: APIRequestContext, email: string): Promise<string> {
  const signUp = await signUpWithCode(api, `${apiBase}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(signUp.ok(), await signUp.text()).toBe(true)
  const { groupId } = await (await api.get(`${apiBase}/api/groups/selected`)).json()
  const noteId = uuidV7()
  const note = await api.post(`${apiBase}/api/groups/${groupId}/notes`, {
    headers,
    data: { id: noteId, title: "Shared link", body: "" },
  })
  expect(note.status(), await note.text()).toBe(201)
  return noteId
}

/**
 * Opens the note while signed out, which lands on sign-in with the note as `next`, and submits the
 * password there.
 */
async function openSignedOut(page: Page, noteId: string, email: string): Promise<void> {
  await gotoApp(page, `/notes/${noteId}`, page.locator("[data-e2e=auth-form-login]"))
  await expect(page).toHaveURL(`/sign-in?next=%2Fnotes%2F${noteId}`)
  await page.locator("[data-e2e=auth-form-login]").fill(email)
  await page.locator("[data-e2e=auth-form-password]").fill(password)
}

/** Submits the auth form, after which the app loads `path` itself, and waits for `ready`. */
async function submitTo(page: Page, path: string, ready: string): Promise<void> {
  await gotoApp(page, path, page.locator(ready), async () => {
    await page.locator("[data-e2e=auth-form-submit]").click()
    await page.waitForURL((url) => `${url.pathname}${url.search}` === path)
  })
}

test.describe("returning to the requested page after sign-in", () => {
  test("a signed-out person who opens a note signs in and lands on that note", async ({ page, request }) => {
    const email = `e2e-next-${uuidV7().slice(-8)}@example.com`
    await cleanup(request, email)
    try {
      const noteId = await accountWithNote(request, email)

      await openSignedOut(page, noteId, email)
      await submitTo(page, `/notes/${noteId}`, "[data-e2e=note-title]")
      await expect(page.locator("[data-e2e=note-title]")).toHaveValue("Shared link")
    } finally {
      await cleanup(request, email, true)
    }
  })

  // Each page with what proves it loaded for the signed-in person: the tags name their group, and
  // a new account's inbox says it is empty.
  for (
    const [path, title, loaded] of [
      ["/tags", "Tags", "[data-e2e=tags-group]"],
      ["/notifications", "Notifications", "text=You're all caught up."],
    ]
  ) {
    test(`a signed-out person who opens ${path} signs in and lands there`, async ({ page, request }) => {
      const email = `e2e-next-page-${uuidV7().slice(-8)}@example.com`
      await cleanup(request, email)
      try {
        await accountWithNote(request, email)

        await gotoApp(page, path, page.locator("[data-e2e=auth-form-login]"))
        await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`)
        await page.locator("[data-e2e=auth-form-login]").fill(email)
        await page.locator("[data-e2e=auth-form-password]").fill(password)
        await submitTo(page, path, "h1")
        await expect(page.locator("h1")).toHaveText(title)
        await expect(page.locator(loaded)).toBeVisible()
      } finally {
        await cleanup(request, email, true)
      }
    })
  }

  test("a signed-out person with a one-time code lands on the note after the code", async ({ page, request }) => {
    const email = `e2e-next-2fa-${uuidV7().slice(-8)}@example.com`
    await cleanup(request, email)
    try {
      const noteId = await accountWithNote(request, email)
      const { secret, enrolStep } = await enrolTotp(request, apiBase, password)

      await openSignedOut(page, noteId, email)
      await submitTo(page, `/totp?next=%2Fnotes%2F${noteId}`, "[data-e2e=auth-form-code]")
      // A code for the step the enrolment used is refused as a replay, so use a later step.
      const step = Math.max(currentStep(), enrolStep + 1)
      await page.locator("[data-e2e=auth-form-code]").fill(await totpCode(secret, step))
      await submitTo(page, `/notes/${noteId}`, "[data-e2e=note-title]")
      await expect(page.locator("[data-e2e=note-title]")).toHaveValue("Shared link")
    } finally {
      await cleanup(request, email, true)
    }
  })

  test("a link that names another site lands on the notes after sign-in", async ({ page, request }) => {
    const email = `e2e-next-evil-${uuidV7().slice(-8)}@example.com`
    await cleanup(request, email)
    try {
      await accountWithNote(request, email)

      await gotoApp(
        page,
        "/sign-in?next=%2F%2Fevil.example",
        page.locator("[data-e2e=auth-form-login]"),
      )
      await page.locator("[data-e2e=auth-form-login]").fill(email)
      await page.locator("[data-e2e=auth-form-password]").fill(password)
      await submitTo(page, "/notes", "[data-e2e=note-new]")
    } finally {
      await cleanup(request, email, true)
    }
  })
})

test.describe("returning to an app's approval after sign-in", () => {
  // `page.route` stands in for the API's approval page, and never sees a service worker's requests.
  test.use({ serviceWorkers: "block" })

  test("the approval opens with its query unchanged, and one that sends the person back shows the form", async ({ page, request }) => {
    const email = `e2e-next-app-${uuidV7().slice(-8)}@example.com`
    const approval = "/authorize?redirect_uri=https%3A%2F%2Fapp.example%2Fcb%3Fa%3D1%26b%3D2" +
      "&scope=notes%3Aread+notes%3Awrite&state=aB3-_%2F%2B%3D"
    const signIn = `/sign-in?${new URLSearchParams({ next: approval })}`
    const visits: string[] = []
    let sendsBack = false
    await page.route(`${apiBase}/authorize?**`, (route) => {
      visits.push(route.request().url())
      return route.fulfill({
        contentType: "text/html",
        body: sendsBack ? `<script>location.replace("${signIn}")</script>` : "<h1>Approve</h1>",
      })
    })
    await cleanup(request, email)
    try {
      await accountWithNote(request, email)

      await gotoApp(page, signIn, page.locator("[data-e2e=auth-form-login]"))
      await expect(page.getByText("Sign in to continue connecting the app.")).toBeVisible()
      await page.locator("[data-e2e=auth-form-login]").fill(email)
      await page.locator("[data-e2e=auth-form-password]").fill(password)
      await submitTo(page, approval, "h1")
      expect(visits).toEqual([`${apiBase}${approval}`])

      // Signed in for the app, but not for the approval page: one more try, then the form.
      sendsBack = true
      await page.goto(signIn)
      await expect.poll(() => visits.length).toBe(2)
      await expect(page.locator("[data-e2e=auth-form-login]")).toBeVisible()
      expect(visits).toHaveLength(2)
    } finally {
      await cleanup(request, email, true)
    }
  })
})
