/// <reference lib="deno.ns" />
import type postgres from "postgres"
import type { MiddlewareHandler } from "hono"
import { CommandBus, QueryBus } from "@spy4x/platform/cqrs"
import { pkceChallenge } from "@spy4x/server/auth/oauth"
import { randomBase64Url } from "@spy4x/platform/tokens"
import { ApiTokenAccess, type AppCredentialsCreateResponse } from "@domain/api-tokens"
import { AuthAuditEventType } from "@domain/identity"
import { countApiCall } from "@server/api-tokens/api-call-counts.ts"
import { NOTES_ON } from "@server/notes/setup.ts"
import { APPROVAL_FIELDS } from "@ui/auth/approval-screen.tsx"
import { generousLimits } from "../../apps/api/_testing/auth-routes.ts"
import { createApiApp } from "../../apps/api/app.ts"
import { createAuthRateLimits } from "../../apps/api/middlewares/auth-rate-limits.ts"
import { createMutationGuards } from "../../apps/api/middlewares/mutation-guards.ts"
import { GUEST_LIMITED_PATHS, refuseGuests } from "../../apps/api/middlewares/guest-limits.ts"
import { OpenReads } from "../../apps/api/middlewares/open-reads.ts"
import { refuseViewWrites } from "../../apps/api/middlewares/view-only.ts"
import { createAppCredentialsRoute } from "../../apps/api/routes/app-credentials.ts"
import { createMcpOAuth } from "../../apps/api/routes/mcp-oauth.ts"
import { createTokenApiRoute } from "../../apps/api/routes/token-api.ts"
import { createApiTokens, passwordCheckedWrite } from "../../apps/api/services/api-tokens.ts"
import { createAppCredentials } from "../../apps/api/services/app-credentials.ts"
import { AppDbBase } from "../../apps/api/services/db-base.ts"
import { createMcpGrants } from "../../apps/api/services/mcp-grants.ts"
import { createSignIn } from "../../apps/api/services/sign-in.ts"
import { createTotpFailures } from "../../apps/api/services/totp-failures.ts"
import { COOKIE_SECRET, inRequest, PASSWORD, PEPPER } from "./demo.ts"

/**
 * The API with app credentials, the authorization server and the MCP endpoint on it, as
 * `index.ts` mounts them, against a real Postgres, and an app that connects with credentials.
 */

export const WEB_APP_URL = "https://app.example.com"
export const REDIRECT = "https://assistant.example.org/oauth/callback"
/** An app that publishes its own client address, and the address it is sent back to. */
export const METADATA_CLIENT = "https://client.example.org/client.json"
export const METADATA_REDIRECT = "https://claude.ai/api/mcp/auth_callback"
const VERIFIER = randomBase64Url(32)
const USER_AGENT = "Browser/1.0"

const passThrough: MiddlewareHandler = async (_c, next) => await next()

export type App = Awaited<ReturnType<typeof buildApp>>

export async function buildApp(sql: postgres.Sql) {
  const db = new AppDbBase({ sql })
  const signIn = createSignIn({
    db,
    pepper: PEPPER,
    cookieSecret: COOKIE_SECRET,
    secureCookie: false,
    sessionMinutes: 60,
    totpIssuer: "example.test",
  })
  const passwordChecks = {
    db,
    checkPassword: async (tx: AppDbBase, userId: number, password: string) =>
      (await signIn.hasPassword(userId, tx))
        ? await signIn.verifyPassword(userId, password, tx)
        : null,
    countPasswordCheck: signIn.countPasswordCheck,
  }
  const tokens = createApiTokens({
    ...passwordChecks,
    key: "integration-test-only-api-token-key-0123456789",
    mayAuditRefusal: () => Promise.resolve(true),
    logError: (message, error) => {
      throw new Error(`${message}: ${error}`)
    },
  })
  const logged: unknown[] = []
  const reported: unknown[] = []
  /** Every client id looked up as a published client address, which would be fetched. */
  const fetched: string[] = []
  const app = await createApiApp({
    write: (...data) => void logged.push(...data),
    parseAuth: signIn.auth.parseAuth,
    adminHost: "admin.example.com",
    spa: true,
    isProxyPeer: () => Promise.resolve(true),
  })
  const reportError = (_c: unknown, error: unknown) => void reported.push(error)
  const { app: oauth, resourceMetadataUrl } = createMcpOAuth({
    sql,
    webAppUrl: WEB_APP_URL,
    clients: {
      load: (clientId) => {
        fetched.push(clientId)
        return Promise.resolve(
          clientId === METADATA_CLIENT
            ? { clientId, clientName: "Published", redirectUris: [METADATA_REDIRECT] }
            : undefined,
        )
      },
    },
    trustedHosts: ["client.example.org"],
    signIn,
    tokens,
    totpFailures: createTotpFailures({ sql }),
    rateLimits: createAuthRateLimits(generousLimits),
    notes: NOTES_ON,
    reportError,
  })
  app.use("*", refuseViewWrites)
  app.on("POST", [...GUEST_LIMITED_PATHS["api-token"]], refuseGuests("api-token"))
  app.route("/", oauth)
  app.route(
    "/app-credentials",
    createAppCredentialsRoute({
      auth: signIn.auth,
      mutationGuards: createMutationGuards(WEB_APP_URL),
      limit: passThrough,
      passwordLimit: passThrough,
      credentials: createAppCredentials({
        db,
        checkedWrite: passwordCheckedWrite(passwordChecks),
      }),
    }),
  )
  app.route(
    "/v1",
    createTokenApiRoute({
      authenticate: (c, presented) => tokens.authenticate(c, presented),
      authenticateGrant: createMcpGrants({ sql, tokens, webAppUrl: WEB_APP_URL }),
      resourceMetadataUrl,
      commandBus: new CommandBus(),
      queryBus: new QueryBus(),
      limitByIp: passThrough,
      limitByToken: passThrough,
      openReads: new OpenReads(),
      auditRefusal: (c, tokenId, reason) => tokens.auditRefusal(c, tokenId, reason),
      countCall: (_c, groupId) => countApiCall(sql, groupId),
      reportError,
    }, []),
  )
  return { app, db, signIn, logged, reported, fetched }
}

export interface Person {
  userId: number
  groupId: string
  cookie: string
}

export const cookiesOf = (response: Response) =>
  response.headers.getSetCookie().map((set) => set.split(";")[0]).join("; ")

/** A signed-in person with the group the sign-up made. */
export async function person(sql: postgres.Sql, email: string): Promise<Person> {
  let cookie = ""
  const signedUp = await inRequest(sql, async (signIn, c) => {
    const result = await signIn.signUp(c, email, PASSWORD)
    cookie = cookiesOf(c.res)
    return result
  })
  const userId = signedUp!.user.id
  const [{ groupId }] = await sql<{ groupId: string }[]>`
    SELECT group_id FROM group_members WHERE user_id = ${userId}
  `
  return { userId, groupId, cookie }
}

/** Calls `/api/app-credentials…` as the web app does. */
export function call(
  { app }: App,
  cookie: string,
  method = "GET",
  path = "",
  body?: unknown,
) {
  return app.request(`http://app.example.com/api/app-credentials${path}`, {
    method,
    headers: {
      cookie,
      origin: WEB_APP_URL,
      "sec-fetch-site": "same-origin",
      "user-agent": USER_AGENT,
      "x-real-ip": "198.51.100.7",
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

export const REQUEST = { name: "My assistant", redirectUri: REDIRECT, password: PASSWORD }

/** Credentials as the app that connects with them holds them. */
export interface Client {
  id: string
  secret: string
}

export async function createClient(
  app: App,
  { cookie }: Person,
  changes: Partial<typeof REQUEST> = {},
): Promise<Client> {
  const response = await call(app, cookie, "POST", "", { ...REQUEST, ...changes })
  if (response.status !== 201) throw new Error(`no credentials: ${await response.text()}`)
  const { credentials, secret }: AppCredentialsCreateResponse = await response.json()
  return { id: credentials.id, secret }
}

/** The approval page's address for `clientId`. A hosted assistant names no `resource`. */
export async function approvalPath(
  clientId: string,
  changes: Record<string, string> = {},
): Promise<string> {
  return `/authorize?${new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: await pkceChallenge(VERIFIER),
    code_challenge_method: "S256",
    scope: "read write",
    state: "state-only-the-app-knows",
    ...changes,
  })}`
}

export function open({ app }: App, path: string, cookie = "") {
  return app.request(`http://app.example.com/api${path}`, {
    headers: { cookie, "user-agent": USER_AGENT, "x-real-ip": "198.51.100.7" },
  })
}

/** Posts a form, as the approval page's browser does with a cookie and an app does without. */
export function post({ app }: App, path: string, fields: Record<string, string>, cookie = "") {
  return app.request(`http://app.example.com/api${path}`, {
    method: "POST",
    headers: {
      ...(cookie ? { cookie, origin: "null", "sec-fetch-site": "same-origin" } : {}),
      "user-agent": USER_AGENT,
      "x-real-ip": "198.51.100.7",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields),
  })
}

/** What the page at `path` would send with the password typed in. */
export async function formOf(app: App, path: string, { cookie, groupId }: Person) {
  const html = await (await open(app, path, cookie)).text()
  const consent = html.match(/name="consent_id" value="([^"]+)"/)
  if (!consent) {
    throw new Error(`no form on the page: ${html.match(/data-e2e="approval[^"]*"/)?.[0]}`)
  }
  return {
    consent_id: consent[1],
    decision: "approve",
    [APPROVAL_FIELDS.group]: groupId,
    [APPROVAL_FIELDS.access]: String(ApiTokenAccess.READ),
    [APPROVAL_FIELDS.password]: PASSWORD,
  }
}

/** Approves `clientId` as `approver` and answers the code the app is sent back with. */
export async function approve(app: App, clientId: string, approver: Person): Promise<string> {
  const path = await approvalPath(
    clientId,
    clientId === METADATA_CLIENT ? { redirect_uri: METADATA_REDIRECT } : {},
  )
  const sent = await post(app, path, await formOf(app, path, approver), approver.cookie)
  const code = new URL(sent.headers.get("location") ?? REDIRECT).searchParams.get("code")
  if (!code) throw new Error(`no code: ${sent.status}`)
  return code
}

/** Asks for tokens. `client` names what the app presents, so a test can leave the secret out. */
export function redeem(app: App, code: string, client: Record<string, string>) {
  return post(app, "/token", {
    grant_type: "authorization_code",
    redirect_uri: REDIRECT,
    code_verifier: VERIFIER,
    code,
    ...client,
  })
}

export function refresh(app: App, refreshToken: string, client: Record<string, string>) {
  return post(app, "/token", {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    ...client,
  })
}

/** What an app sends to say who it is, in the body (`client_secret_post`). */
export const sentBy = ({ id, secret }: Client) => ({ client_id: id, client_secret: secret })

/** The status of an MCP request with `accessToken`. */
export async function mcpStatus({ app }: App, accessToken: string): Promise<number> {
  const response = await app.request("http://app.example.com/api/v1/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "x-real-ip": "198.51.100.7",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  })
  await response.body?.cancel()
  return response.status
}

/** The refusal an OAuth endpoint answered, as its status and its `error`. */
export async function refusal(response: Response): Promise<[number, string]> {
  return [response.status, (await response.json()).error]
}

/** The identifiers of the person's audit rows of one kind, oldest first. */
export async function auditsOf(
  sql: postgres.Sql,
  userId: number,
  eventType: AuthAuditEventType,
): Promise<string[]> {
  const rows = await sql<{ identifier: string }[]>`
    SELECT identifier FROM auth_audits
    WHERE user_id = ${userId} AND event_type = ${eventType} ORDER BY id
  `
  return rows.map(({ identifier }) => identifier)
}
