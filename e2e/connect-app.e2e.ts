/**
 * An app connects to the MCP endpoint over OAuth, with nothing stubbed: the client is the MCP
 * project's own, it knows the endpoint's address alone, and it names itself with the metadata
 * document Claude Code publishes, which the API loads from claude.ai (so this needs the internet).
 * The person has used the app before, so a service worker answers their navigations: the approval
 * page has to reach the API through it, both on the way out and back from sign-in.
 */
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import {
  type OAuthClientProvider,
  UnauthorizedError,
} from "@modelcontextprotocol/sdk/client/auth.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"
import type { OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { expect, test } from "./fixtures/stack.ts"
import { gotoApp } from "./fixtures/app.ts"
import { CLAUDE_CODE, newAccount, password, removeAccount } from "./fixtures/approval.ts"

const appBase = "http://app.localhost"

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
function provider(redirectUrl: string, state: string) {
  const kept: { tokens?: OAuthTokens; verifier?: string; opens?: URL } = {}
  const oauth: OAuthClientProvider = {
    redirectUrl,
    clientMetadataUrl: CLAUDE_CODE,
    clientMetadata: { redirect_uris: [redirectUrl], token_endpoint_auth_method: "none" },
    state: () => state,
    clientInformation: () => ({ client_id: CLAUDE_CODE }),
    tokens: () => kept.tokens,
    saveTokens: (tokens: OAuthTokens) => void (kept.tokens = tokens),
    redirectToAuthorization: (url: URL) => void (kept.opens = url),
    saveCodeVerifier: (verifier: string) => void (kept.verifier = verifier),
    codeVerifier: () => kept.verifier ?? "",
    invalidateCredentials: () => void (kept.tokens = undefined),
  }
  return { kept, oauth }
}

test("an app finds the server, is approved after sign-in, works on the notes, and stops when revoked", async ({ page, playwright }) => {
  const email = `e2e-connect-${uuidV7().slice(-8)}@example.com`
  const api = await playwright.request.newContext()
  const listener = await listen()
  const endpoint = new URL(`${appBase}/api/v1/mcp`)
  const state = uuidV7()
  const { kept, oauth } = provider(listener.redirectUrl, state)
  const connect = () => {
    const transport = new StreamableHTTPClientTransport(endpoint, { authProvider: oauth })
    const client = new Client({ name: "e2e", version: "1.0.0" })
    return { client, transport, connected: client.connect(transport) }
  }
  await removeAccount(api, appBase, email)
  try {
    await newAccount(api, appBase, email)
    await gotoApp(page, "/sign-in", page.locator("[data-e2e=auth-form-login]"))
    await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true))
    await page.reload()
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true)

    // Without a token the endpoint refuses, and its answer alone leads the client to the page.
    const first = connect()
    await expect(first.connected).rejects.toThrow(UnauthorizedError)
    const approval = String(kept.opens)
    expect(approval.startsWith(`${appBase}/authorize?`), approval).toBe(true)

    await page.goto(approval)
    await expect(page).toHaveURL((url) => url.pathname === "/sign-in")
    await expect(page.getByText("Sign in to continue connecting the app.")).toBeVisible()
    await page.locator("[data-e2e=auth-form-login]").fill(email)
    await page.locator("[data-e2e=auth-form-password]").fill(password)
    await page.locator("[data-e2e=auth-form-submit]").click()
    await expect(page).toHaveURL(approval)
    await page.getByText("Read and write", { exact: true }).click()
    await page.locator("[data-e2e=approval-password]").fill(password)
    await page.locator("[data-e2e=approval-approve]").click()
    await expect(page).toHaveURL((url) => url.href.startsWith(listener.redirectUrl))

    const answer = await listener.answer
    expect(answer.searchParams.get("state")).toBe(state)
    await first.transport.finishAuth(answer.searchParams.get("code") ?? "")

    const { client, connected } = connect()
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
    await page.getByRole("button", { name: "Revoke claude.ai" }).click()
    await page.locator("[data-e2e=api-token-revoke-confirm]").getByRole("button", {
      name: "Revoke",
      exact: true,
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
