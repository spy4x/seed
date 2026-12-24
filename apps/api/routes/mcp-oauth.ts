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
import { PostgresGroupRepository } from "@server/groups/postgres-group-repository.ts"
import { writerFor } from "@server/mail/mail.ts"
import type { NotesSetup } from "@server/notes/setup.ts"
import { readMailReader, requestReader } from "@server/mail/reader.ts"
import {
  APPROVAL_FIELDS,
  type ApprovalDeadEndKind,
  type ApprovalError,
  type ApprovalScreenProps,
} from "@ui/approval-screen.tsx"
import { AUTHORIZE_PATH } from "@platform/oauth-paths.ts"
import type { APIContext } from "../_types.ts"
import type { AuthRateLimits } from "../middlewares/auth-rate-limits.ts"
import { type ApiTokens, APP_APPROVAL_DAYS } from "../services/api-tokens.ts"
import { approvalDeadEndPage, approvalPage } from "../services/approval-page.tsx"
import { mcpResourceUrl } from "../services/mcp-grants.ts"
import { ApprovalOAuthStore } from "../services/mcp-oauth-store.ts"
import { PasswordLockedError } from "../services/password-locked.ts"
import type { SignIn } from "../services/sign-in.ts"
import { signUpLanguage } from "../services/sign-up-language.ts"
import { checkCounted } from "../services/totp-failures.ts"

/** Options for {@link createMcpOAuth}. */
export interface McpOAuthOptions {
  /** The API's pool: the groups, the approvals and the library's OAuth records. */
  sql: postgres.Sql
  /** The web app's address: the issuer, and the origin the endpoints answer on. */
  webAppUrl: string
  /** Finds the app a `client_id` names, with its registered redirect addresses. */
  clients: ClientMetadataSource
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

const hasSecondFactor = (user: User) => user.mfa === UserMFAStatus.CONFIGURED

const outerOf = (c: Context) => (c as unknown as Context<ServerEnv>).env.outer

/** What the page needs to know about the person before it can ask them anything. */
interface Approver {
  groups: readonly GroupSummary[]
  /** The groups in which a new approval of this app replaces an earlier one, and since when. */
  replaceable: ReadonlyMap<string, Date>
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

  const readerOf = (c: Context<APIContext>) => {
    const requested = signUpLanguage(null, c.req.header(`accept-language`))
    const userId = c.get(`auth`)?.user.id
    return userId === undefined ? requestReader(requested) : readMailReader(sql, userId, requested)
  }
  const deadEnd = async (c: Context<APIContext>, kind: ApprovalDeadEndKind, app: string) =>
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
    { clientId, loopbackRedirect }: ConsentDetails,
  ): Promise<Approver | ApprovalDeadEndKind> {
    const { user } = c.get(`auth`)!
    // A guest has no password either, but is refused whatever their account holds.
    if (user.guestSince || !await signIn.hasPassword(user.id)) return `noPassword`
    const own = await groupsOf(user.id)
    if (own.length === 0) return `noGroup`
    const replaced = loopbackRedirect ? [] : await approvals.listReplaceable(user.id, clientId)
    if (replaced.length === 0 && (await tokens.list(user.id)).length >= API_TOKENS_MAX) {
      return `limit`
    }
    return {
      groups: own,
      replaceable: new Map(replaced.map(({ groupId, createdAt }) => [groupId, createdAt])),
    }
  }

  async function formPage(
    c: Context<APIContext>,
    details: ConsentDetails,
    { groups, replaceable }: Approver,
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
      app: details.clientHost,
      selfName: details.clientName,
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

  /** Sends a request without a full session of the person's own to sign in and come back. */
  function confirmOwner(inner: Context): true | Response {
    const c = outerOf(inner)
    const auth = c.get(`auth`)
    if (
      auth && !auth.viewAs &&
      secondFactorSatisfied(auth.session.secondFactor, hasSecondFactor(auth.user))
    ) return true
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
    const app = details.clientHost
    const approver = await approverOf(c, details)
    if (typeof approver === `string`) return page(await deadEnd(c, approver, app), 403)

    const groupId = form.get(APPROVAL_FIELDS.group) ?? ``
    const mayWrite = details.scopes.includes(McpScope.WRITE) &&
      form.get(APPROVAL_FIELDS.access) === String(ApiTokenAccess.WRITE)
    const access = mayWrite ? ApiTokenAccess.WRITE : ApiTokenAccess.READ
    const password = form.get(APPROVAL_FIELDS.password)
    const code = form.get(APPROVAL_FIELDS.code)?.replaceAll(/\s/g, ``)
    const needsCode = hasSecondFactor(user)
    const refuse = async (error: ApprovalError, status = 400, headers?: HeadersInit) =>
      page(
        await formPage(c, details, approver, { chosen: { groupId, access }, error }),
        status,
        headers,
      )
    const locked = (retryAfter: string) => refuse(`locked`, 429, { "retry-after": retryAfter })
    const lockedFor = (ms: number) => locked(String(Math.ceil(ms / 1000)))

    if (!isUuid(groupId) || !approver.groups.some(({ id }) => id === groupId)) {
      return await refuse(`groupMissing`)
    }
    if (!password) return await refuse(`passwordMissing`)
    if (needsCode && !code) return await refuse(`codeMissing`)
    // The budget of every other password check, spent before the password is looked at.
    const spent = await rateLimits.strictByUser(c, () => Promise.resolve())
    if (spent) return await locked(spent.headers.get(`retry-after`) ?? `60`)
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
        host: app,
        clientId: details.clientId,
        loopback: details.loopbackRedirect,
      })
    } catch (error) {
      if (error instanceof PasswordLockedError) return await lockedFor(error.retryAfterMs)
      if (error instanceof ApiTokenError) {
        if (error.code === `PASSWORD_INVALID`) return await refuse(`passwordInvalid`)
        if (error.code === `TOO_MANY_TOKENS`) return page(await deadEnd(c, `limit`, app), 409)
        if (error.code === `GROUP_NOT_FOUND`) return await refuse(`groupMissing`)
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
    clients: options.clients,
    grantTtlMs: APP_APPROVAL_DAYS * 24 * 60 * 60_000,
    ownOriginAssets: true,
    clock,
    confirmOwner,
    approveSubject,
    renderConsent: async (details, inner) => {
      const c = outerOf(inner)
      const approver = await approverOf(c, details)
      return typeof approver === `string`
        ? await deadEnd(c, approver, details.clientHost)
        : await formPage(c, details, approver)
    },
    renderError: async (error, inner) => {
      const query = new URL(inner.req.url).searchParams
      const { kind, app } = deadEndOf(error, query)
      return await deadEnd(outerOf(inner), kind, app)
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
): { kind: ApprovalDeadEndKind; app: string } {
  const clientId = query.get(`client_id`) ?? ``
  const isUrl = isClientIdUrl(clientId)
  const app = isUrl ? new URL(clientId).host : ``
  if (code === `expired_request`) return { kind: `expired`, app }
  if (!clientId || !query.get(`redirect_uri`)) return { kind: `broken`, app }
  if (code === `unknown_client`) return { kind: isUrl ? `unreachable` : `unknown`, app }
  if (code === `redirect_not_allowed`) return { kind: `redirect`, app }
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
