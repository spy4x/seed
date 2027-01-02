/**
 * Account audit events (`auth_audits`): event types, row schemas and picture audit identifiers.
 *
 * This module imports nothing from `+lib.ts` at run time: `+lib.ts` re-exports it.
 *
 * @module
 */

import { type } from "arktype"
import { BaseModelSchema } from "@spy4x/platform/model"

/**
 * The `event_type` of an `auth_audits` row. Seed's numbers stay below 1000; 1000 and up (to 32767)
 * are for products built on Seed (docs/products.md, "Your own account events"). A migration that
 * adds a number keeps `OR event_type >= 1000` in the check.
 */
export enum AuthAuditEventType {
  SIGNED_UP = 1,
  SIGNED_IN = 2,
  SIGNED_OUT = 3,
  PROFILE_UPDATED = 4,
  /** The person asked to delete their account; it waits `ACCOUNT_DELETION_GRACE_DAYS` days. */
  ACCOUNT_DELETION_REQUESTED = 5,
  /** The person signed in while their account waited for deletion, which restored it. */
  ACCOUNT_RESTORED = 6,
  /** The person ended one of their other sessions, or all of them, from the devices list. */
  SESSIONS_ENDED = 7,
  /**
   * The person created a personal API token. `identifier` names the token, as in every token row
   * below: its id, group, access and name (`@server/api-tokens/api-tokens.ts` has the format), so
   * the row still says which token it was once the token is gone. Never the secret or its hash.
   */
  API_TOKEN_CREATED = 8,
  /** A personal API token was used; written at most once every few minutes per token. */
  API_TOKEN_USED = 9,
  /**
   * A personal API token was revoked, with the reason in `identifier`: by its owner, by a password
   * change or reset, because the owner's membership of the group ended, or because the group was
   * deleted.
   */
  API_TOKEN_REVOKED = 10,
  /** The worker deleted this person's token that expired long ago; one row per token. */
  API_TOKENS_PURGED = 11,
  /**
   * A request with a personal API token was refused, with the reason in `identifier`: the token was
   * revoked or expired, or it may not do what was asked. Written a few times an hour per token at
   * most, so a flood of refused requests cannot fill the table.
   */
  API_TOKEN_REFUSED = 12,
  /**
   * A Google or GitHub account became a way into this account, with the key's method in
   * `identifier` (`oauth:google`): the provider vouched for the address the account had proven.
   */
  SIGN_IN_METHOD_LINKED = 13,
  /** The person removed a sign-in method, with the key's method in `identifier`. */
  SIGN_IN_METHOD_UNLINKED = 14,
  /**
   * The account lost its password because it never confirmed its address, and someone a provider
   * vouched for as the owner of that address created an account of their own. `identifier` is the
   * method of that provider (`oauth:google`). The account keeps its data but has no way in.
   */
  UNCONFIRMED_ADDRESS_TAKEN = 15,
  /**
   * An operator blocked the person: every session ended and no sign-in is let in.
   * `identifier` names the operator (`operator:<id>`). An operator ending all of a person's
   * sessions writes {@link SESSIONS_ENDED} with the same `identifier`.
   */
  USER_BLOCKED = 16,
  /** An operator unblocked the person. `identifier` names the operator, as for `USER_BLOCKED`. */
  USER_UNBLOCKED = 17,
  /**
   * An operator removed one of the person's push devices. `identifier` names the operator
   * and the device's row: `operator:<id> device=<row id>`. An operator revoking a token writes
   * {@link API_TOKEN_REVOKED} with `reason=operator:<id>`.
   */
  PUSH_DEVICE_REMOVED = 18,
  /**
   * An operator removed an address from a mailing list. The row is on the operator; its
   * `identifier` is the list and the masked address (`news:j***@e***.com`), never the address
   * itself, which the removal erased.
   */
  NEWSLETTER_SUBSCRIBER_REMOVED = 19,
  /** An operator mailed a pending address its confirm link again; `identifier` as for 19. */
  NEWSLETTER_CONFIRMATION_RESENT = 20,
  /** An operator downloaded a list's addresses; `identifier` is the list and how many rows. */
  NEWSLETTER_SUBSCRIBERS_EXPORTED = 21,
  /**
   * The person's role changed. `identifier` names who changed it and both roles:
   * `operator:<id> from viewer to operator` from the admin app, `cli:user-role from …` from
   * `deno task user:role`.
   */
  USER_ROLE_CHANGED = 22,
  /**
   * An operator sent the person a password-reset email, which points them to "Forgot password".
   * `identifier` names the operator (`operator:<id>`).
   */
  PASSWORD_RESET_SENT = 23,
  /**
   * The operator exported the user list as CSV. Written on the operator's own trail, since the file
   * holds many people; `identifier` names the operator and the filter (`operator:<id> q=ada`).
   */
  USERS_EXPORTED = 24,
  /**
   * The person renamed one of their passkeys. `identifier` names both names:
   * `passkey name=<new> from=<old>`. Numbers 25 to 29 are the billing events of
   * `@domain/billing/admin.ts`.
   */
  SIGN_IN_METHOD_RENAMED = 30,
  /** A guest account was made with one click. */
  GUEST_STARTED = 31,
  /** A guest kept the account by adding a sign-in method; `identifier` names the method. */
  GUEST_KEPT = 32,
  /**
   * An operator deleted a guest account. The row is the operator's, because the guest's
   * own rows go with the account: `identifier` is `user:<id>` of the deleted guest.
   */
  GUEST_DELETED_BY_OPERATOR = 33,
  /**
   * The person linked a Telegram account: its chat gets their notifications and its
   * messages to the bot act as them. `identifier` is `telegram:<Telegram user id>`.
   */
  TELEGRAM_LINKED = 34,
  /**
   * The Telegram account was unlinked: by the person, in the app or with `/unlink` in the chat
   * (`telegram:<id>`), or by an operator (`operator:<id> telegram:<id>`).
   */
  TELEGRAM_UNLINKED = 35,
  /**
   * An operator removed the person's profile picture. `identifier` names the operator
   * (`operator:<id>`). The person's own changes of it are {@link PROFILE_UPDATED} rows: a new
   * picture with the `identifier` `picture`, a removal with `picture-removed`
   * ({@link PICTURE_AUDIT}).
   */
  PICTURE_REMOVED_BY_OPERATOR = 36,
  /**
   * The operator made a blog upload token (docs/blog.md, "Videos"). Every upload token row is on
   * the operator who made the token, and `identifier` names it: `<id>[ reason=<reason>]
   * name=<name>`, with ` post=<post id> kind=<video|short>` before the name on a use.
   */
  BLOG_UPLOAD_TOKEN_CREATED = 37,
  /** An upload token finished uploading a post's video or Short. */
  BLOG_UPLOAD_TOKEN_USED = 38,
  /**
   * An upload token was revoked: by an operator (`reason=operator:<id>`), or by its maker's
   * password change or reset (`reason=password-change`, `reason=password-reset`).
   */
  BLOG_UPLOAD_TOKEN_REVOKED = 39,
  /** A request with a revoked or expired upload token was refused (`reason=revoked|expired`). */
  BLOG_UPLOAD_TOKEN_REFUSED = 40,
  /**
   * The operator made an operator token (docs/operator-access.md, "Operator tokens"). Every
   * operator token row is on the operator who made the token, and `identifier` names it:
   * `<id>[ reason=<reason>] role=<role name> access=<read|write> name=<name>`. The number follows
   * billing's gift events (41 to 43, `BILLING_AUDIT_EVENTS` in `@domain/billing`).
   */
  OPERATOR_TOKEN_CREATED = 44,
  /**
   * An operator token was revoked: by an operator (`reason=operator:<id>`), or by its maker's
   * password change or reset (`reason=password-change`, `reason=password-reset`).
   */
  OPERATOR_TOKEN_REVOKED = 45,
  /**
   * A request with an operator token was refused (`reason=revoked|expired|blocked|role`): `role`
   * when its maker's role is now below the token's or below operator.
   */
  OPERATOR_TOKEN_REFUSED = 46,
  /**
   * An operator turned off the person's weekly digest e-mail (docs/weekly-digest.md). The row is
   * on the person; `identifier` is `operator:<id>`.
   */
  WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR = 47,
  /**
   * An agent called a tool of the operator MCP server (`POST /api/admin/mcp`) with an operator
   * token: `tool=<name>`, or `tool=unknown` for a name the server has no tool for. Written before
   * the tool runs, so a call refused for its arguments has its row too.
   */
  OPERATOR_TOKEN_MCP_CALL = 48,
  /**
   * An operator started a read-only "view as" session of the person. The row is on the
   * person; `identifier` is `operator:<id>`.
   */
  VIEW_AS_STARTED = 49,
  /**
   * The person's "view as" session ended: signed out, ended from the person's devices, by a
   * password change, by its 30 minutes running out, or by the operator's deletion. Written by the
   * database when the view's row goes, once per view. On the person; `identifier` is `operator:<id>`.
   */
  VIEW_AS_ENDED = 50,
  /**
   * The person approved an app: an OAuth client that may use the API in one of their groups.
   * `identifier` names the approval as a token row names its token.
   */
  APP_APPROVED = 51,
  /**
   * An approval of an app ended, with the reason in `identifier`: every way that ends a personal
   * token, or the app revoked it, one of its codes or refresh tokens was used twice, or a newer
   * approval replaced it.
   */
  APP_REVOKED = 52,
  /**
   * The person created app credentials. `identifier` is `<client id> name=<name>`: never the
   * secret or its digest.
   */
  APP_CREDENTIALS_CREATED = 53,
  /**
   * App credentials were deleted, by the person or by an operator, whom `identifier` then names:
   * `<client id> reason=<owner|operator:id> name=<name>`. Each approval that ended with them has
   * its own {@link APP_REVOKED} row.
   */
  APP_CREDENTIALS_DELETED = 54,
  /** The person kept every sign-in method reviewed after a password reset. */
  SIGN_IN_METHODS_KEPT = 57,
  /**
   * The person changed the address they sign in with. `identifier` is
   * `from=<masked old> to=<masked new>`, or `to=<masked new>` when the account had no prior
   * address (`status.email === null`).
   */
  EMAIL_CHANGED = 58,
}

export const authAuditBaseSchema = type({
  userId: "number = 0",
  eventType: type.enumerated(
    AuthAuditEventType.SIGNED_UP,
    AuthAuditEventType.SIGNED_IN,
    AuthAuditEventType.SIGNED_OUT,
    AuthAuditEventType.PROFILE_UPDATED,
    AuthAuditEventType.ACCOUNT_DELETION_REQUESTED,
    AuthAuditEventType.ACCOUNT_RESTORED,
    AuthAuditEventType.SESSIONS_ENDED,
    AuthAuditEventType.API_TOKEN_CREATED,
    AuthAuditEventType.API_TOKEN_USED,
    AuthAuditEventType.API_TOKEN_REVOKED,
    AuthAuditEventType.API_TOKENS_PURGED,
    AuthAuditEventType.API_TOKEN_REFUSED,
    AuthAuditEventType.SIGN_IN_METHOD_LINKED,
    AuthAuditEventType.SIGN_IN_METHOD_UNLINKED,
    AuthAuditEventType.UNCONFIRMED_ADDRESS_TAKEN,
    AuthAuditEventType.USER_BLOCKED,
    AuthAuditEventType.USER_UNBLOCKED,
    AuthAuditEventType.PUSH_DEVICE_REMOVED,
    AuthAuditEventType.NEWSLETTER_SUBSCRIBER_REMOVED,
    AuthAuditEventType.NEWSLETTER_CONFIRMATION_RESENT,
    AuthAuditEventType.NEWSLETTER_SUBSCRIBERS_EXPORTED,
    AuthAuditEventType.USER_ROLE_CHANGED,
    AuthAuditEventType.PASSWORD_RESET_SENT,
    AuthAuditEventType.USERS_EXPORTED,
    AuthAuditEventType.SIGN_IN_METHOD_RENAMED,
    AuthAuditEventType.GUEST_STARTED,
    AuthAuditEventType.GUEST_KEPT,
    AuthAuditEventType.GUEST_DELETED_BY_OPERATOR,
    AuthAuditEventType.TELEGRAM_LINKED,
    AuthAuditEventType.TELEGRAM_UNLINKED,
    AuthAuditEventType.PICTURE_REMOVED_BY_OPERATOR,
    AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED,
    AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED,
    AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED,
    AuthAuditEventType.BLOG_UPLOAD_TOKEN_REFUSED,
    AuthAuditEventType.OPERATOR_TOKEN_CREATED,
    AuthAuditEventType.OPERATOR_TOKEN_REVOKED,
    AuthAuditEventType.OPERATOR_TOKEN_REFUSED,
    AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR,
    AuthAuditEventType.OPERATOR_TOKEN_MCP_CALL,
    AuthAuditEventType.VIEW_AS_STARTED,
    AuthAuditEventType.VIEW_AS_ENDED,
    AuthAuditEventType.APP_APPROVED,
    AuthAuditEventType.APP_REVOKED,
    AuthAuditEventType.APP_CREDENTIALS_CREATED,
    AuthAuditEventType.APP_CREDENTIALS_DELETED,
    AuthAuditEventType.SIGN_IN_METHODS_KEPT,
    AuthAuditEventType.EMAIL_CHANGED,
  ),
  identifier: "string <= 320 | null = null",
  ip: "string <= 45 | null = null",
  userAgent: "string <= 300 | null = null",
})
export type AuthAuditBase = typeof authAuditBaseSchema.infer

export const authAuditSchema = BaseModelSchema.and(authAuditBaseSchema)
export type AuthAudit = typeof authAuditSchema.infer

/**
 * The `identifier` of the person's own {@link AuthAuditEventType.PROFILE_UPDATED} rows for their
 * profile picture: a new picture, and a removal. Older rows say `picture` for a
 * removal too.
 */
export const PICTURE_AUDIT = { changed: "picture", removed: "picture-removed" } as const
