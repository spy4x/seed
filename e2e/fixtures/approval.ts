import { type APIRequestContext, expect } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { payForGroup, signUpWithCode } from "./sign-up.ts"

/**
 * Claude's own published metadata documents, the only two on the host the server trusts. The API
 * under test really loads them, so a spec that uses one needs the internet: a stand-in host would
 * have to be trusted by the product too.
 */
export const CLAUDE_AI = "https://claude.ai/oauth/mcp-oauth-client-metadata"
/** Claude Code's, whose app listens on the person's own computer, on any port. */
export const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata"

export const password = "Passw0rd!"

/**
 * Waits until the API draws the approval page at `url` for the signed-in `api`. The API loads the
 * app's document from claude.ai on a short budget and keeps only a success, so one slow load would
 * show the browser a dead end.
 */
export async function waitForClient(api: APIRequestContext, url: string): Promise<void> {
  await expect.poll(
    // A GET that throws would end the poll at once, without the message below.
    () => api.get(url, { timeout: 10_000 }).then((response) => response.text()).catch(String),
    {
      message: `the API could not load the app's document from claude.ai: ${url}`,
      timeout: 30_000,
    },
  ).toContain(`data-e2e="approval-approve"`)
}

/** Signs `email` up over the API as `api` and returns the id of its own group. */
export async function newAccount(
  api: APIRequestContext,
  origin: string,
  email: string,
): Promise<string> {
  const headers = { origin, "sec-fetch-site": "same-origin" }
  const signUp = await signUpWithCode(api, `${origin}/api/auth/password/sign-up`, {
    headers,
    data: { email, password },
  })
  expect(signUp.ok(), await signUp.text()).toBe(true)
  return (await (await api.get(`${origin}/api/groups/selected`)).json()).groupId
}

/** Makes a second group for the account `api` is signed in as. */
export async function newGroup(
  api: APIRequestContext,
  origin: string,
  name: string,
): Promise<void> {
  const id = uuidV7()
  const group = await api.post(`${origin}/api/groups`, {
    headers: { origin, "sec-fetch-site": "same-origin" },
    data: { id, name },
  })
  expect(group.status(), await group.text()).toBe(201)
  await payForGroup(api, origin, id)
}

/** Removes `email`'s account; `soft` for a `finally`, so the test's own error is the one shown. */
export async function removeAccount(
  api: APIRequestContext,
  origin: string,
  email: string,
  soft = false,
): Promise<void> {
  const response = await api.post(`${origin}/api/test/cleanup-user`, { data: { login: email } })
  ;(soft ? expect.soft : expect)(response.status(), await response.text()).toBe(200)
}
