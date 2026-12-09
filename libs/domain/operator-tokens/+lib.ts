import { type } from "arktype"
import { hasUnsafeTextCharacters } from "@spy4x/platform/universal/text"
import { type FieldErrors, fieldErrors } from "@spy4x/validation"
import {
  API_TOKEN_EXPIRY_DAYS,
  API_TOKEN_NAME_MAX_LENGTH,
  ApiTokenAccess,
} from "@domain/api-tokens"
import { ADMIN_MIN_ROLE, UserRole } from "@domain/identity"

/**
 * Operator tokens (docs/operator-access.md, "Operator tokens"): an operator lets an agent act in
 * the operator area as a named token, with a role no higher than their own, read-only or not, and
 * an expiry. The secret is shown once; the server keeps only a keyed hash, as with personal API
 * tokens. A token acts only while its maker still holds its role. The SQL is
 * `libs/server/api-tokens/operator-tokens.ts`; the routes are
 * `apps/api/routes/admin/operator-tokens.ts`.
 *
 * @module
 */

/**
 * The start of every operator token, so a secret scanner recognises one and it can never pass as a
 * personal API token (`tpl_`) or a blog upload token (`tpu_`), or the reverse.
 */
export const OPERATOR_TOKEN_PREFIX = `tpo_`

/** The lifetimes an operator may choose, in days: a personal token's. Every operator token expires. */
export const OPERATOR_TOKEN_EXPIRY_DAYS = API_TOKEN_EXPIRY_DAYS

/** The roles a token may carry: the operator area's, never a viewer's. */
export const OPERATOR_TOKEN_ROLES = [
  UserRole.OPERATOR,
  UserRole.SUPERVISOR,
  UserRole.ADMIN,
] as const

/** `POST /api/admin/operator-tokens`: a name, a role, an access, a lifetime and the password. */
export const operatorTokenCreateSchema = type({
  // Counted in characters by `parseOperatorTokenCreate`: arktype counts UTF-16 units.
  name: `string`,
  role: type.enumerated(...OPERATOR_TOKEN_ROLES),
  access: type.enumerated(ApiTokenAccess.READ, ApiTokenAccess.WRITE),
  expiresInDays: type.enumerated(...OPERATOR_TOKEN_EXPIRY_DAYS),
  password: `1 <= string <= 50`,
  "+": `reject`,
})
export type OperatorTokenCreateRequest = typeof operatorTokenCreateSchema.infer

/** One operator token as the list shows it. Never the secret or its hash. */
export interface OperatorToken {
  /** A UUID. */
  id: string
  name: string
  /** The role it acts with; never above its maker's. */
  role: UserRole
  access: ApiTokenAccess
  /** The operator who made it. */
  createdBy: number
  /** ISO 8601. */
  createdAt: string
  /** ISO 8601. */
  expiresAt: string
  /** ISO 8601, to within a few minutes; `null` until first used. */
  lastUsedAt: string | null
}

/** The answer to a create: the token, and the secret that is never shown again. */
export interface OperatorTokenCreateResponse {
  token: OperatorToken
  secret: string
}

export type OperatorTokenErrorCode =
  | `INVALID_REQUEST`
  /** The password sent with a create is not the operator's current one. */
  | `PASSWORD_INVALID`
  /** The role asked for is above the operator's own. */
  | `ROLE_TOO_HIGH`
  | `TOKEN_NOT_FOUND`
  | `TOKEN_ALREADY_REVOKED`

/** A refused operator token request; the routes map `code` to a status. */
export class OperatorTokenError extends Error {
  constructor(
    public readonly code: OperatorTokenErrorCode,
    message: string,
    public readonly fields?: FieldErrors,
  ) {
    super(message)
    this.name = `OperatorTokenError`
  }
}

/**
 * Whether an operator whose role is now `makerRole` may hold a token of `tokenRole`: the maker is
 * at least an operator, and the token's role is no higher than theirs.
 */
export function operatorTokenRoleAllowed(makerRole: UserRole, tokenRole: UserRole): boolean {
  return makerRole >= ADMIN_MIN_ROLE && tokenRole >= ADMIN_MIN_ROLE && tokenRole <= makerRole
}

/**
 * Reads a token create with its name trimmed, or throws `INVALID_REQUEST`: a viewer's role, an
 * unknown access, a lifetime not offered, or a name that is empty, longer than
 * {@link API_TOKEN_NAME_MAX_LENGTH} characters or holds a character a one-line name must not
 * (`hasUnsafeTextCharacters`).
 */
export function parseOperatorTokenCreate(body: unknown): OperatorTokenCreateRequest {
  const result = operatorTokenCreateSchema(body)
  if (result instanceof type.errors) {
    throw new OperatorTokenError(`INVALID_REQUEST`, result.summary, fieldErrors(result))
  }
  const name = result.name.trim()
  const length = Array.from(name).length
  const failed = length < 1
    ? { code: `required` }
    : length > API_TOKEN_NAME_MAX_LENGTH
    ? { code: `maxLength`, values: { rule: API_TOKEN_NAME_MAX_LENGTH } }
    : hasUnsafeTextCharacters(name)
    ? { code: `unsafeCharacters` }
    : null
  if (failed) {
    throw new OperatorTokenError(
      `INVALID_REQUEST`,
      `Name must be 1 to ${API_TOKEN_NAME_MAX_LENGTH} characters`,
      { name: failed },
    )
  }
  return { ...result, name }
}
