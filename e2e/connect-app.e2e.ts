/**
 * An app connects to the MCP endpoint over OAuth, with nothing stubbed: the client is the MCP
 * project's own. In the first test it knows the endpoint's address alone, and it names itself with
 * the metadata document Claude Code publishes, which the API loads from claude.ai (so that test
 * needs the internet). There the person has used the app before, so a service worker answers their
 * navigations: the approval page has to reach the API through it, both on the way out and back from
 * sign-in. In the second test it signs in with the credentials a person created for it.
 */
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import {
  type OAuthClientProvider,
  UnauthorizedError,
} from "@modelcontextprotocol/sdk/client/auth.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp } from "./fixtures/app.ts"
import {
  CLAUDE_CODE,
  newAccount,
  password,
  removeAccount,
  waitForClient,
} from "./fixtures/approval.ts"

const appBase = "http://app.localhost"
const endpoint = `${appBase}/api/v1/mcp`

/** Listens as a program on the person's computer does, for the address the approval sends back. */
async function listen(): Promise<{ redirectUrl: string; answer: Promise<URL>; close(): void }> {
  const arrived = Promise.withResolvers<URL>()
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost")
    if (url.pathname === "/callback") arrived.resolve(url)
    response.end("Connected")
  })
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve))
  const { port } = server.address() as AddressInfo
  return {
    redirectUrl: `http://localhost:${port}/callback`,
    answer: arrived.promise,
    close: () => void server.close(),
  }
}

/** What a client keeps between its steps, and the address it would open in the browser. */
function provider(redirectUrl: string, state: string, client: OAuthClientInformationMixed) {
  const kept: { tokens?: OAuthTokens; verifier?: string; opens?: URL } = {}
  const oauth: OAuthClientProvider = {
    redirectUrl,
    clientMetadata: { redirect_uris: [redirectUrl] },
    state: () => state,
    clientInformation: () => client,
    tokens: () => kept.tokens,
    saveTokens: (tokens: OAuthTokens) => void (kept.tokens = tokens),
    redirectToAuthorization: (url: URL) => void (kept.opens = url),
    saveCodeVerifier: (verifier: string) => void (kept.verifier = verifier),
    codeVerifier: () => kept.verifier ?? "",
    invalidateCredentials: () => void (kept.tokens = undefined),
  }
  return { kept, oauth }
}

/** Starts a connection; an app that has no access yet is refused, and `oauth` learns where to go. */
function connect(oauth: OAuthClientProvider) {
  const transport = new StreamableHTTPClientTransport(new URL(endpoint), { authProvider: oauth })
  const client = new Client({ name: "e2e", version: "1.0.0" })
  return { client, transport, connected: client.connect(transport) }
}

/** Every line of text in `selector` ends inside the screen. */
async function expectTextOnScreen(page: Page, selector: string): Promise<void> {
  await expect(page.locator(selector)).toBeVisible()
  const over = await page.locator(selector).evaluate((box) =>
    [...box.querySelectorAll("*:not(.sr-only)")].flatMap((one) => [...one.childNodes])
      .filter((node) => {
        if (node.nodeType !== Node.TEXT_NODE) return false
        // The text's own lines: a box keeps its width when a long word runs out of it.
        const text = document.createRange()
        text.selectNodeContents(node)
        return text.getBoundingClientRect().right > innerWidth
      })
      .map((node) => node.textContent)
  )
  expect(over).toEqual([])
}

async function signIn(page: Page, email: string): Promise<void> {
  await page.locator("[data-e2e=auth-form-login]").fill(email)
  await page.locator("[data-e2e=auth-form-password]").fill(password)
  await page.locator("[data-e2e=auth-form-submit]").click()
}

test("an app finds the server, is approved after sign-in, works on the notes, and stops when revoked", async ({ page, playwright }) => {
  const email = `e2e-connect-${uuidV7().slice(-8)}@example.com`
  const api = await playwright.request.newContext()
  const listener = await listen()
  const state = uuidV7()
  const { kept, oauth } = provider(listener.redirectUrl, state, {
    client_id: CLAUDE_CODE,
  })
  await removeAccount(api, appBase, email)
  try {
    await newAccount(api, appBase, email)
    await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true))
    await page.reload()
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true)

    // Without a token the endpoint refuses, and its answer alone leads the client to the page.
    const first = connect(oauth)
    await expect(first.connected).rejects.toThrow(UnauthorizedError)
    const approval = String(kept.opens)
    expect(approval.startsWith(`${appBase}/authorize?`), approval).toBe(true)

    await waitForClient(api, approval)
    await page.goto(approval)
    await expect(page).toHaveURL((url) => url.pathname === "/sign-in")
    await expect(page.getByText("Sign in to continue connecting the app.")).toBeVisible()
    await signIn(page, email)
    await expect(page).toHaveURL(approval)
    await page.getByText("Read and write", { exact: true }).click()
    await page.locator("[data-e2e=approval-password]").fill(password)
    await page.locator("[data-e2e=approval-approve]").click()
    await expect(page).toHaveURL((url) => url.href.startsWith(listener.redirectUrl))

    const answer = await listener.answer
    expect(answer.searchParams.get("state")).toBe(state)
    await first.transport.finishAuth(answer.searchParams.get("code") ?? "")

    const { client, connected } = connect(oauth)
    await connected
    const created = await client.callTool({
      name: "create_note",
      arguments: { title: "From the app", body: "Written over MCP" },
    })
    expect(created.isError, JSON.stringify(created)).toBeFalsy()
    const listed = await client.callTool({ name: "list_notes", arguments: {} })
    expect(JSON.stringify(listed)).toContain("From the app")

    // The person ends it in their profile, under the app's address and not the name it gives itself.
    await gotoApp(page, "/profile/api-tokens", page.locator("[data-e2e=api-tokens]"))
    const approved = page.locator("[data-e2e=api-token-details]")
    await expect(approved.locator("[data-e2e=api-token-app]")).toHaveText("App")
    await expect(approved).toContainText("Calls itself “Claude Code”")
    await page.getByRole("button", { name: "Revoke claude.ai" }).click()
    await page.locator("[data-e2e=api-token-revoke-confirm]").getByRole("button", {
      name: "Revoke access",
    }).click()
    await expect(page.getByRole("button", { name: "Revoke claude.ai" })).toHaveCount(0)
    await expect(client.callTool({ name: "list_notes", arguments: {} })).rejects.toThrow(
      UnauthorizedError,
    )
    expect(kept.tokens).toBeUndefined()
  } finally {
    listener.close()
    await removeAccount(api, appBase, email, true)
    await api.dispose()
  }
})

test("a person creates credentials for an app, it connects with them, and deleting them ends it", async ({ page, playwright, context }) => {
  const email = `e2e-credentials-${uuidV7().slice(-8)}@example.com`
  const api = await playwright.request.newContext()
  // One long word, which has to wrap on a phone.
  const name = `Assistant${"x".repeat(51)}`
  // Credentials take an https address only. Nothing answers there: the request itself has the code.
  const redirectUrl = "https://assistant.invalid/oauth/callback"
  const state = uuidV7()
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: appBase })
  const copied = async (button: string) => {
    await page.getByRole("button", { name: button }).click()
    return page.evaluate(() => navigator.clipboard.readText())
  }
  await removeAccount(api, appBase, email)
  try {
    await newAccount(api, appBase, email)
    await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))
    await signIn(page, email)
    await expect(page).not.toHaveURL((url) => url.pathname === "/sign-in")

    await gotoApp(page, "/profile/api-tokens", page.locator("[data-e2e=api-tokens]"))
    await page.getByRole("link", { name: "Connect an app" }).click()
    await expect(page.locator("[data-e2e=app-new-title]")).toBeFocused()
    expect(await copied("Copy address")).toBe(endpoint)
    await page.locator("[data-e2e=app-name]").fill(name)
    await page.locator("[data-e2e=app-redirect]").fill(redirectUrl)
    await page.locator("[data-e2e=app-password]").fill(password)
    await page.locator("[data-e2e=app-create]").click()
    const client = {
      client_id: await copied("Copy client ID"),
      client_secret: await copied("Copy client secret"),
      token_endpoint_auth_method: "client_secret_post",
    }
    await page.locator("[data-e2e=app-done]").click()
    await expect(page.getByRole("button", { name: `Delete ${name}` })).toBeVisible()
    await expect(page).toHaveTitle(/^Profile/)

    const { kept, oauth } = provider(redirectUrl, state, client)
    const first = connect(oauth)
    await expect(first.connected).rejects.toThrow(UnauthorizedError)
    // Keep the callback error page in its own tab so it cannot interrupt the profile navigation.
    const approval = await context.newPage()
    await approval.goto(String(kept.opens))
    await expect(approval.getByRole("heading", { level: 1 })).toContainText(name)
    await approval.locator("[data-e2e=approval-password]").fill(password)
    const sentBack = approval.waitForRequest((request) => request.url().startsWith(redirectUrl))
    await approval.locator("[data-e2e=approval-approve]").click()
    const answer = new URL((await sentBack).url())
    await approval.close()
    expect(answer.searchParams.get("state")).toBe(state)
    await first.transport.finishAuth(answer.searchParams.get("code") ?? "")

    const second = connect(oauth)
    await second.connected
    const listed = await second.client.callTool({ name: "list_notes", arguments: {} })
    expect(listed.isError, JSON.stringify(listed)).toBeFalsy()

    await gotoApp(page, "/profile/api-tokens", page.locator("[data-e2e=api-tokens]"))
    const approved = page.getByRole("button", { name: `Revoke ${name}` })
    await expect(approved).toBeVisible()
    const desktop = page.viewportSize()!
    await page.setViewportSize({ width: 390, height: 844 })
    await expectTextOnScreen(page, "[data-e2e=api-tokens]")
    await approved.click()
    await expectTextOnScreen(page, "[data-e2e=api-token-revoke-confirm]")
    await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click()
    await page.getByRole("button", { name: `Delete ${name}` }).click()
    await expectTextOnScreen(page, "[data-e2e=app-credentials-delete-confirm]")
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete credentials" }).click()
    await expect(page.getByRole("button", { name: `Delete ${name}` })).toHaveCount(0)
    await expectTextOnScreen(page, "[data-e2e=app-credentials-deleted]")
    await page.setViewportSize(desktop)
    await expect(approved).toHaveCount(0)
    await expect(second.client.callTool({ name: "list_notes", arguments: {} })).rejects.toThrow()
    expect(kept.tokens).toBeUndefined()
  } finally {
    await removeAccount(api, appBase, email, true)
    await api.dispose()
  }
})
