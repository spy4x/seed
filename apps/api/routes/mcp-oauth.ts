import { type Context, Hono } from "hono"
import type postgres from "postgres"
import { type Clock, systemClock } from "@spy4x/platform/universal/time"
import { isUuid } from "@spy4x/platform/universal/uuid"
import {
  type AuthorizeError,
  type ClientMetadataSource,
  type ConsentDetails,
  createAuthorizationServer,
  createResourceServer,
  isClientIdUrl,
} from "@spy4x/server/mcp-oauth"
import type { Lockout } from "@spy4x/server/lockout"
import { secondFactorSatisfied } from "@spy4x/server/sign-in"
import {
  API_TOKENS_MAX,
  ApiTokenAccess,
  ApiTokenError,
  apiTokenExpiresAt,
  McpScope,
} from "@domain/api-tokens"
import type { GroupSummary } from "@domain/groups"
import { type User, UserMFAStatus } from "@domain/identity"
import { apiTokenRows } from "@server/api-tokens/api-tokens.ts"
import { appCredentialsRows, type FoundAppCredentials } from "@server/api-tokens/app-credentials.ts"
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { writerFor } from "@server/mail/mail.ts"
import type { NotesSetup } from "@server/notes/setup.ts"
import { readMailReader, requestReader } from "@server/mail/reader.ts"
import {
  APPROVAL_FIELDS,
  type ApprovalDeadEndKind,
  type ApprovalScreenProps,
} from "@ui/auth/approval-screen.tsx"
import { AUTHORIZE_PATH } from "@platform/oauth-paths.ts"
import type { APIContext } from "../_types.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import { type ApiTokens, APP_APPROVAL_DAYS } from "../services/api-tokens.ts"
import { clientSource } from "../services/app-credentials.ts"
import { approvalDeadEndPage, approvalPage } from "../services/approval-page.tsx"
import { mcpResourceUrl } from "../services/mcp-grants.ts"
import { ApprovalOAuthStore } from "../services/mcp-oauth-store.ts"
import { PasswordLockedError } from "@server/auth/password-locked.ts"
import type { SignIn } from "../services/sign-in.ts"
import { signUpLanguage } from "../services/sign-up-language.ts"
import { checkCounted } from "../services/totp-failures.ts"

/** Options for {@link createMcpOAuth}. */
export interface McpOAuthOptions {
  /** The API's pool: the groups, the approvals and the library's OAuth records. */
  sql: postgres.Sql
  /** The web app's address: the issuer, and the origin the endpoints answer on. */
  webAppUrl: string
  /**
   * Finds an app that publishes its own client address, with its registered redirect addresses. A
   * `client_id` that is a UUID never reaches it: that names credentials a person created here.
   */
  clients: ClientMetadataSource
  /** The hosts `clients` loads from. An app on any other is told that a retry won't help. */
  trustedHosts: readonly string[]
  signIn: Pick<SignIn, "emailStatus" | "hasPassword" | "checkPassword" | "verifyTotpCode">
  tokens: Pick<ApiTokens, "approve" | "list">
  /** The count of wrong one-time codes the sign-in uses too. */
  totpFailures: Lockout
  /** `normal` covers every caller, signed in or not; `strictByUser` each password check. */
  rateLimits: Pick<AuthRateLimits, "normal" | "strictByUser">
  /** Whether the product keeps the notes example, which the page's hints name. */
  notes: NotesSetup
  /** Told when an approval failed and the person was shown the page again. */
  reportError: (c: Context, error: unknown) => void
  /** Injected by tests. */
  clock?: Clock
}

/** The library's own app, handed the API's context, which holds the session. */
interface ServerEnv {
  Bindings: { outer: Context<APIContext> }
}

/** Names nothing: whoever is not the creator learns nothing about the credentials. */
const NOT_YOURS: DeadEnd = { kind: `notYours`, app: `` }

const hasSecondFactor = (user: User) => user.mfa === UserMFAStatus.CONFIGURED

const outerOf = (c: Context) => (c as unknown as Context<ServerEnv>).env.outer

/** What the page needs to know about the person before it can ask them anything. */
interface Approver {
  groups: readonly GroupSummary[]
  /** The groups in which a new approval of this app replaces an earlier one, and since when. */
  replaceable: ReadonlyMap<string, Date>
  /** The person's own credentials the app connects with, unless it publishes a client address. */
  credentials?: FoundAppCredentials
}

/** Why a person cannot approve an app, and the app's name if they may read it. */
interface DeadEnd {
  kind: ApprovalDeadEndKind
  app: string
}

/**
 * The authorization server an MCP client connects through, for the app's own host. The library
 * speaks OAuth; here is who may approve, what they see and what an approval is: one `api_tokens`
 * row, made under the rules of a personal token (docs/token-api.md).
 *
 * `GET /authorize` never approves anything, since a signed-in person can be sent there by any
 * link: it only shows the page. `POST` approves after the password and an owed second factor.
 *
 * The proxies put `/api` in front of the public path (`@platform/oauth-paths.ts`), so it is taken
 * off again before the library sees the request. `resourceMetadataUrl` goes into the MCP
 * endpoint's 401.
 */
export function createMcpOAuth(
  options: McpOAuthOptions,
): { app: Hono<APIContext>; resourceMetadataUrl: string } {
  const { sql, webAppUrl, signIn, tokens, rateLimits, clock = systemClock } = options
  const issuer = new URL(webAppUrl).origin
  const resource = mcpResourceUrl(webAppUrl)
  const scopes = [McpScope.READ, McpScope.WRITE]
  const groups = new PostgresGroupRepository(sql)
  const approvals = apiTokenRows(sql)
  const credentials = appCredentialsRows(sql)

  const readerOf = (c: Context<APIContext>) => {
    const requested = signUpLanguage(null, c.req.header(`accept-language`))
    const userId = c.get(`auth`)?.user.id
    return userId === undefined ? requestReader(requested) : readMailReader(sql, userId, requested)
  }
  const deadEnd = async (c: Context<APIContext>, { kind, app }: DeadEnd) =>
    approvalDeadEndPage(kind, app, await readerOf(c))

  async function groupsOf(userId: number): Promise<GroupSummary[]> {
    const all: GroupSummary[] = []
    let after: Parameters<typeof groups.listForUser>[1]["after"]
    do {
      const page = await groups.listForUser(userId, { limit: 100, after })
      all.push(...page.groups)
      after = page.nextPageKey ?? undefined
    } while (after)
    return all
  }

  /** The person as an approver of the app, or the dead end that says why they cannot be one. */
  async function approverOf(
    c: Context<APIContext>,
    { clientId, clientHost, loopbackRedirect }: ConsentDetails,
  ): Promise<Approver | DeadEnd> {
    const { user } = c.get(`auth`)!
    const found = isUuid(clientId) ? await credentials.find(clientId) : undefined
    if (found === null) return { kind: `unknown`, app: `` }
    // The pending request names the app too, so the check of the address alone is not enough.
    if (found && found.userId !== user.id) return NOT_YOURS
    const app = found?.name ?? clientHost
    // A guest has no password either, but is refused whatever their account holds.
    if (user.guestSince || !await signIn.hasPassword(user.id)) return { kind: `noPassword`, app }
    const own = await groupsOf(user.id)
    if (own.length === 0) return { kind: `noGroup`, app }
    const replaced = loopbackRedirect ? [] : await approvals.listReplaceable(user.id, clientId)
    if (replaced.length === 0 && (await tokens.list(user.id)).length >= API_TOKENS_MAX) {
      return { kind: `limit`, app }
    }
    return {
      credentials: found,
      groups: own,
      replaceable: new Map(replaced.map(({ groupId, createdAt }) => [groupId, createdAt])),
    }
  }

  async function formPage(
    c: Context<APIContext>,
    details: ConsentDetails,
    { groups, replaceable, credentials }: Approver,
    refused?: Pick<ApprovalScreenProps, "chosen" | "error">,
  ): Promise<string> {
    const auth = c.get(`auth`)!
    const { user } = auth
    const reader = await readerOf(c)
    const { day } = writerFor(reader)
    return approvalPage({
      // The query stays, so a session that ends before the submit comes back to the same page.
      action: details.action + new URL(c.req.url).search,
      consentId: details.consentId,
      app: credentials?.name ?? details.clientHost,
      selfName: details.clientName,
      credentialsCreated: credentials && day(credentials.createdAt),
      signedInAs: (await signIn.emailStatus(auth)).email ??
        `${user.firstName} ${user.lastName}`.trim(),
      redirectHost: details.redirectHost,
      loopback: details.loopbackRedirect,
      accessEnds: day(apiTokenExpiresAt(new Date(clock.now()), APP_APPROVAL_DAYS)!),
      groups: groups.map(({ id, name }) => {
        const replaces = replaceable.get(id)
        return { id, name, replaces: replaces && day(replaces) }
      }),
      mayWrite: details.scopes.includes(McpScope.WRITE),
      notes: options.notes.on,
      needsCode: hasSecondFactor(user),
      ...refused,
    }, reader)
  }

  /**
   * Sends a request without a full session of the person's own to sign in and come back, and stops
   * one for credentials another account created before anything else about them is checked, so that
   * no answer tells a stranger which address they were created with.
   */
  async function confirmOwner(inner: Context): Promise<true | Response> {
    const c = outerOf(inner)
    const auth = c.get(`auth`)
    if (
      auth && !auth.viewAs &&
      secondFactorSatisfied(auth.session.secondFactor, hasSecondFactor(auth.user))
    ) {
      const clientId = new URL(inner.req.url).searchParams.get(`client_id`) ?? ``
      const found = isUuid(clientId) ? await credentials.find(clientId) : null
      if (!found || found.userId === auth.user.id) return true
      return page(await deadEnd(c, NOT_YOURS), 403)
    }
    // The same query each time: the sign-in page counts how often an address comes back.
    const next = AUTHORIZE_PATH + new URL(inner.req.url).search
    inner.header(`Cache-Control`, `no-store`)
    return inner.redirect(`/sign-in?${new URLSearchParams({ next })}`, 302)
  }

  /** The approval's row id once every check has passed; else the page to show instead. */
  async function approveSubject(
    inner: Context,
    details: ConsentDetails,
    form: URLSearchParams,
  ): Promise<string | Response> {
    const c = outerOf(inner)
    const auth = c.get(`auth`)!
    const { user } = auth
    const approver = await approverOf(c, details)
    if (`kind` in approver) return page(await deadEnd(c, approver), 403)
    const app = approver.credentials?.name ?? details.clientHost

    const groupId = form.get(APPROVAL_FIELDS.group) ?? ``
    const mayWrite = details.scopes.includes(McpScope.WRITE) &&
      form.get(APPROVAL_FIELDS.access) === String(ApiTokenAccess.WRITE)
    const access = mayWrite ? ApiTokenAccess.WRITE : ApiTokenAccess.READ
    const password = form.get(APPROVAL_FIELDS.password)
    const code = form.get(APPROVAL_FIELDS.code)?.replaceAll(/\s/g, ``)
    const needsCode = hasSecondFactor(user)
    const refuse = async (
      error: NonNullable<ApprovalScreenProps["error"]>,
      status = 400,
      headers?: HeadersInit,
    ) =>
      page(
        await formPage(c, details, approver, { chosen: { groupId, access }, error }),
        status,
        headers,
      )
    const locked = (retryAfterSeconds: number) =>
      refuse({ retryAfterSeconds }, 429, { "retry-after": String(retryAfterSeconds) })
    const lockedFor = (ms: number) => locked(Math.ceil(ms / 1000))

    if (!isUuid(groupId) || !approver.groups.some(({ id }) => id === groupId)) {
      return await refuse(`groupMissing`)
    }
    if (!password) return await refuse(`passwordMissing`)
    if (needsCode && !code) return await refuse(`codeMissing`)
    // The budget of every other password check, spent before the password is looked at.
    const spent = await rateLimits.strictByUser(c, () => Promise.resolve())
    if (spent) return await locked(Number(spent.headers.get(`retry-after`) ?? 60))
    try {
      if (needsCode) {
        // The password first, so a stranger learns nothing about the code and spends none.
        if (!await signIn.checkPassword(user.id, password)) return await refuse(`passwordInvalid`)
        const { waitMs, valid } = await checkCounted(
          options.totpFailures,
          user.id,
          () => signIn.verifyTotpCode(auth, code!),
        )
        if (waitMs > 0) return await lockedFor(waitMs)
        if (!valid) return await refuse(`codeInvalid`)
      }
      return await tokens.approve(c, user.id, {
        groupId,
        access,
        password,
        name: app,
        clientId: details.clientId,
        loopback: details.loopbackRedirect,
        selfName: details.clientName === app ? null : details.clientName,
      })
    } catch (error) {
      if (error instanceof PasswordLockedError) return await lockedFor(error.retryAfterMs)
      if (error instanceof ApiTokenError) {
        if (error.code === `PASSWORD_INVALID`) return await refuse(`passwordInvalid`)
        if (error.code === `TOO_MANY_TOKENS`) {
          return page(await deadEnd(c, { kind: `limit`, app }), 409)
        }
        if (error.code === `GROUP_NOT_FOUND`) return await refuse(`groupMissing`)
        // Deleted since the page was opened, or in another tab just now.
        if (error.code === `CREDENTIALS_NOT_FOUND`) {
          return page(await deadEnd(c, { kind: `unknown`, app: `` }), 403)
        }
      }
      // Thrown on, it would cost the person the request they came with; shown, they can try again.
      options.reportError(c, error)
      return await refuse(`failed`, 500)
    }
  }

  const server = createAuthorizationServer({
    issuer,
    resources: [resource],
    scopes,
    store: new ApprovalOAuthStore({ sql }),
    clients: clientSource(credentials, options.clients),
    confidentialClients: true,
    grantTtlMs: APP_APPROVAL_DAYS * 24 * 60 * 60_000,
    ownOriginAssets: true,
    clock,
    confirmOwner,
    approveSubject,
    renderConsent: async (details, inner) => {
      const c = outerOf(inner)
      const approver = await approverOf(c, details)
      return `kind` in approver ? await deadEnd(c, approver) : await formPage(c, details, approver)
    },
    renderError: async (error, inner) => {
      const query = new URL(inner.req.url).searchParams
      return await deadEnd(outerOf(inner), deadEndOf(error, query, options.trustedHosts))
    },
  })
  // The API's own handler answers and reports an error.
  server.app.onError((error) => {
    throw error
  })
  const { metadataPath, metadataUrl, metadataHandler } = createResourceServer({
    resource,
    issuer,
    scopes,
    verifier: server.verifier,
  })

  const forward = (c: Context<APIContext>) => {
    const { host, pathname, search } = new URL(c.req.url)
    // Behind the proxy the request is `http`; its host stays, for the library to check.
    const url = `${new URL(issuer).protocol}//${host}${pathname.replace(/^\/api/, ``)}${search}`
    return server.app.fetch(new Request(url, c.req.raw), { outer: c })
  }
  const app = new Hono<APIContext>()
    .get(`/.well-known/oauth-authorization-server`, forward)
    .get(metadataPath, metadataHandler)
    .on([`GET`, `POST`], AUTHORIZE_PATH, rateLimits.normal, forward)
    .post(`/token`, rateLimits.normal, forward)
    .post(`/revoke`, rateLimits.normal, forward)
  return { app, resourceMetadataUrl: metadataUrl }
}

/** The dead end for an address `/authorize` cannot go on with, and the app it names. */
function deadEndOf(
  { code }: AuthorizeError,
  query: URLSearchParams,
  trustedHosts: readonly string[],
): DeadEnd {
  const clientId = query.get(`client_id`) ?? ``
  const isUrl = isClientIdUrl(clientId)
  const app = isUrl ? new URL(clientId).host : ``
  if (code === `expired_request`) return { kind: `expired`, app }
  if (!clientId || !query.get(`redirect_uri`)) return { kind: `broken`, app }
  if (code === `unknown_client`) {
    if (!isUrl) return { kind: `unknown`, app }
    // The port is ignored, as the library ignores it.
    const trusted = trustedHosts.includes(new URL(clientId).hostname)
    return { kind: trusted ? `unreachable` : `untrusted`, app }
  }
  if (code === `redirect_not_allowed`) {
    return { kind: isUuid(clientId) ? `redirectOwn` : `redirect`, app }
  }
  return { kind: `broken`, app }
}

/** A page drawn while an approval is refused, with the headers the library gives its own pages. */
function page(html: string, status: number, headers?: HeadersInit): Response {
  return new Response(html, {
    status,
    headers: {
      "content-type": `text/html; charset=UTF-8`,
      "cache-control": `no-store`,
      "referrer-policy": `no-referrer`,
      "x-frame-options": `DENY`,
      "content-security-policy":
        `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; ` +
        `base-uri 'none'; font-src 'self'; img-src 'self'`,
      ...Object.fromEntries(new Headers(headers)),
    },
  })
}
