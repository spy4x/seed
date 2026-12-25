import type { Context } from "hono"
import { requestInfoFromContext } from "@spy4x/platform/request-info"
import {
  type ApiToken,
  type ApiTokenAccess,
  type ApiTokenCreateRequest,
  type ApiTokenCreateResponse,
  ApiTokenError,
  apiTokenExpiresAt,
} from "@domain/api-tokens"
import { AuthAuditEventType } from "@domain/identity"
import {
  type ApiTokenAuditRequest,
  type ApiTokenRefusalReason,
  type ApiTokenRowInput,
  type FoundApiToken,
  hashApiToken,
  type LiveApiToken,
  mintApiToken,
} from "@server/api-tokens/api-tokens.ts"
import type { AppDbBase } from "./db-base.ts"
import { isUuid, uuidV7 } from "@spy4x/platform/universal/uuid"

/** Options for {@link createApiTokens}. */
export interface ApiTokensOptions {
  db: AppDbBase
  /**
   * The server key every token hash is made with, at least 32 characters. The API derives it from
   * the auth pepper; changing it makes every token stop working.
   */
  key: string
  /**
   * Whether `password` is the current password of user `userId`, read inside transaction `tx`:
   * the sign-in's own check. `null` when the account has no password. Not counted itself: the
   * create runs it inside {@link countPasswordCheck}.
   */
  checkPassword: (tx: AppDbBase, userId: number, password: string) => Promise<boolean | null>
  /**
   * The sign-in's count of wrong passwords per account (`SignIn.countPasswordCheck`): runs
   * `check` and counts a `false`, and throws `PasswordLockedError` without running it while the
   * account is locked.
   */
  countPasswordCheck: <Right extends boolean | null>(
    userId: number,
    check: () => Promise<Right>,
  ) => Promise<Right>
  /**
   * Whether one more refusal may be audited under `key`, a token's id and the reason. It spends
   * the budget that keeps a flood of refused requests from filling `auth_audits`
   * (`TokenRateLimits.refusalAudit`). When it throws, the refusal is not audited.
   */
  mayAuditRefusal: (key: string) => Promise<boolean>
  /** Told when recording a token's use or refusal failed; the request goes on. */
  logError: (message: string, error: unknown) => void
  /** Injected by tests. */
  now?: () => Date
}

/** What a person approved at `/authorize`. */
export interface AppApproval {
  groupId: string
  access: ApiTokenAccess
  /** The app's verified host, or the name the person gave its credentials. */
  name: string
  clientId: string
  /** Whether the app receives its code on the person's own computer. */
  loopback: boolean
  /** What the app calls itself, which nobody checked; `null` when that is `name`. */
  selfName: string | null
  password: string
}

/** How many days an approved app keeps its access. */
export const APP_APPROVAL_DAYS = 90

/** The token operations the routes call. */
export interface ApiTokens {
  /** The user's live tokens, newest first. */
  list(userId: number): Promise<ApiToken[]>
  /**
   * Creates a token for `userId` with its audit row and the mail that tells them, in one
   * transaction, and returns it with the secret, which is never available again. Throws
   * `PASSWORD_INVALID` unless `request.password` is the person's current password, which a stolen
   * session does not have (an account with no password can create none), `GROUP_NOT_FOUND` when
   * the user is not a member of the group and `TOO_MANY_TOKENS` at the cap.
   */
  create(
    c: Context,
    userId: number,
    request: ApiTokenCreateRequest,
  ): Promise<ApiTokenCreateResponse>
  /**
   * Writes the approval of an app that connects over OAuth, as {@link ApiTokens.create} writes a
   * token, with the same refusals and the same count of wrong passwords, and returns its id. Throws
   * `CREDENTIALS_NOT_FOUND` too, for a client id that is a UUID, unless `userId` holds the app
   * credentials it names. It is never named after the name the app gives itself.
   */
  approve(c: Context, userId: number, approval: AppApproval): Promise<string>
  /**
   * Revokes token `tokenId` of `userId` with its audit row, in one statement. `false` when the
   * user has no such live token, the answer for another person's token too.
   */
  revoke(c: Context, userId: number, tokenId: string): Promise<boolean>
  /**
   * The token `presented` names, when it may act now; `null` for anything else. Reads Postgres on
   * every call, so a revoked or expired token is refused at once. Records the use, and audits it,
   * at most once every few minutes per token. A revoked or an expired token is audited as refused
   * ({@link ApiTokens.auditRefusal}); a token nobody has leaves no row, as it has no owner.
   */
  authenticate(c: Context, presented: string | undefined): Promise<LiveApiToken | null>
  /**
   * The token of `found` when it may act now, its use recorded and audited as
   * {@link ApiTokens.authenticate} says; `null`, audited as refused, when it was revoked or expired.
   */
  admit(c: Context, found: FoundApiToken): Promise<LiveApiToken | null>
  /**
   * Writes the audit row of a request refused for `reason`, for the owner of token `tokenId`,
   * unless the budget for that token and reason is spent. Never throws: the refusal is answered
   * either way.
   */
  auditRefusal(c: Context, tokenId: string, reason: ApiTokenRefusalReason): Promise<void>
}

/**
 * What the form shows under the password field of an account that has none, instead of calling a
 * password wrong that does not exist. No sign-up path makes such an account today.
 */
export const PASSWORD_NOT_SET_MESSAGE = "This account has no password, so it cannot create a token"

/** What a password-checked write did: its result, or why it was refused. */
type WriteOutcome<Created> = { created: Created } | { refused: keyof typeof REFUSAL_MESSAGES }

/**
 * Runs `write` for user `userId` in one transaction once `password` is their current one, and
 * answers what it created. Throws an `ApiTokenError` for a refusal: `PASSWORD_INVALID` for the
 * password's, before `write` runs. A transaction holds the lock on the person's `users` row.
 */
export type PasswordCheckedWrite = <Created>(
  userId: number,
  password: string,
  write: (tx: AppDbBase) => Promise<WriteOutcome<Created>>,
) => Promise<Created>

const REFUSAL_MESSAGES = {
  PASSWORD_INVALID: "The password is incorrect",
  GROUP_NOT_FOUND: "Group not found",
  TOO_MANY_TOKENS: "Too many tokens",
  CREDENTIALS_NOT_FOUND: "Credentials not found",
  TOO_MANY_CREDENTIALS: "Too many sets of credentials",
} as const

/** Builds the write a password guards, for tokens, approvals and app credentials. */
export function passwordCheckedWrite(
  { db, checkPassword, countPasswordCheck }: Pick<
    ApiTokensOptions,
    "db" | "checkPassword" | "countPasswordCheck"
  >,
): PasswordCheckedWrite {
  return async <Created>(
    userId: number,
    password: string,
    write: (tx: AppDbBase) => Promise<WriteOutcome<Created>>,
  ) => {
    const run = () =>
      db.begin(async (tx) => {
        // The password is checked under the lock a password change and a reset take: this
        // create either commits before their revoke runs, or reads the new password and is
        // refused. The connection is held for one verify.
        await tx.lockUser(userId)
        const valid = await checkPassword(tx, userId, password)
        if (valid === null) return { refused: "PASSWORD_NOT_SET" as const }
        if (!valid) return { refused: "PASSWORD_INVALID" as const }
        return await write(tx)
      })
    // Counted around the transaction, which holds its connection. Only a wrong password
    // is a guess; an account with none has nothing to guess.
    const held: { outcome?: Awaited<ReturnType<typeof run>> } = {}
    await countPasswordCheck(userId, async () => {
      const outcome = held.outcome = await run()
      const refused = "refused" in outcome ? outcome.refused : null
      return refused === "PASSWORD_INVALID" ? false : refused === "PASSWORD_NOT_SET" ? null : true
    })
    const outcome = held.outcome!
    if ("refused" in outcome) {
      if (outcome.refused === "PASSWORD_NOT_SET") {
        throw new ApiTokenError("PASSWORD_INVALID", PASSWORD_NOT_SET_MESSAGE)
      }
      throw new ApiTokenError(outcome.refused, REFUSAL_MESSAGES[outcome.refused])
    }
    return outcome.created
  }
}

/** Builds the token operations over `options.db`. */
export function createApiTokens(
  { db, key, mayAuditRefusal, logError, now = () => new Date(), ...password }: ApiTokensOptions,
): ApiTokens {
  const checkedWrite = passwordCheckedWrite({ db, ...password })

  async function auditRefusal(
    c: Context,
    tokenId: string,
    reason: ApiTokenRefusalReason,
  ): Promise<void> {
    try {
      if (!(await mayAuditRefusal(`${tokenId}:${reason}`))) return
      await db.apiTokens.audit(tokenId, AuthAuditEventType.API_TOKEN_REFUSED, reason, requestOf(c))
    } catch (error) {
      // An audit row is a record, never a reason to answer the refusal differently.
      logError("error: cannot record that an API token was refused", error)
    }
  }

  async function admit(
    c: Context,
    { token, refused }: FoundApiToken,
  ): Promise<LiveApiToken | null> {
    if (refused) {
      await auditRefusal(c, token.id, refused)
      return null
    }
    try {
      await db.begin(async (tx) => {
        if (await tx.apiTokens.touch(token.id, now())) {
          await tx.apiTokens.audit(token.id, AuthAuditEventType.API_TOKEN_USED, null, requestOf(c))
        }
      })
    } catch (error) {
      // The time shown and the audit of use are records, never a reason to refuse the request.
      logError("error: cannot record that an API token was used", error)
    }
    return token
  }

  /**
   * Writes one row for `row.userId`, a token's or an approval's, with its `event` audit row and the
   * mail that tells them, once `password` is right.
   */
  function issue(
    c: Context,
    password: string,
    row: ApiTokenRowInput,
    event: AuthAuditEventType,
  ): Promise<ApiToken> {
    const { userId, oauthClientId } = row
    return checkedWrite(userId, password, async (tx) => {
      // Read under the lock a delete of the credentials takes, so no approval outlives them.
      if (oauthClientId !== undefined && isUuid(oauthClientId)) {
        const credentials = await tx.appCredentials.find(oauthClientId)
        if (credentials?.userId !== userId) return { refused: "CREDENTIALS_NOT_FOUND" }
      }
      const result = await tx.apiTokens.create(row)
      if ("created" in result) {
        await tx.apiTokens.audit(row.id, event, null, requestOf(c))
        await tx.apiTokenMail.queue(row.id)
      }
      return result
    })
  }

  return {
    list: (userId) => db.apiTokens.listLive(userId),

    async create(c, userId, { password, groupId, name, access, expiresInDays }) {
      const { secret, hash } = await mintApiToken(key)
      const expiresAt = apiTokenExpiresAt(now(), expiresInDays)
      const row = { id: uuidV7(), userId, groupId, name, hash, access, expiresAt }
      const token = await issue(c, password, row, AuthAuditEventType.API_TOKEN_CREATED)
      return { token, secret }
    },

    async approve(c, userId, { password, groupId, access, name, clientId, loopback, selfName }) {
      const { id } = await issue(c, password, {
        id: uuidV7(),
        userId,
        groupId,
        name,
        access,
        oauthClientId: clientId,
        oauthLoopback: loopback,
        oauthClientName: selfName,
        expiresAt: apiTokenExpiresAt(now(), APP_APPROVAL_DAYS)!,
      }, AuthAuditEventType.APP_APPROVED)
      return id
    },

    async revoke(c, userId, tokenId) {
      return await db.apiTokens.revoke({ userId, tokenId }, "owner", requestOf(c)) > 0
    },

    async authenticate(c, presented) {
      if (presented === undefined) return null
      const hash = await hashApiToken(presented, key)
      if (hash === null) return null
      const found = await db.apiTokens.find(hash)
      return found && await admit(c, found)
    },

    admit,
    auditRefusal,
  }
}

/**
 * Where a token action came from, for its `auth_audits` row. The address is read as the sign-in's
 * rows read it, trusting `X-Forwarded-For` and `X-Real-IP` from the proxy in front of the API.
 */
export function requestOf(c: Context): ApiTokenAuditRequest {
  const request = requestInfoFromContext(c, { trustedProxy: true })
  return { ip: request.ip || null, userAgent: request.userAgent || null }
}
