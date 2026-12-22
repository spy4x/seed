/**
 * Core user account types and schemas: roles, MFA status, profile validation, onboarding status,
 * push device tokens, actor identity and access errors.
 *
 * This module imports nothing from `+lib.ts` at run time: `+lib.ts` re-exports it.
 *
 * @module
 */

import { type } from "arktype"
import { BaseModelSchema, dateSchema, PUSH_SUBSCRIPTION_LIMITS } from "@spy4x/platform/model"
import type { SecondFactorStatus } from "@spy4x/server/sign-in"
import {
  hasUnsafeTextCharacters,
  hasUnstorableTextCharacters,
} from "@spy4x/platform/universal/text"

// Not in @spy4x/platform/model: too template-specific (a user's name length limit) to belong in a
// general-purpose package.
export const NAME_MAX_LENGTH = 50

export enum UserRole {
  VIEWER = 1,
  OPERATOR = 2,
  SUPERVISOR = 3,
  ADMIN = 4,
}
/** Every role's number. `Object.values` of a numeric enum also holds its names, left out here. */
export const userRoleValues = Object.values(UserRole).filter((value) =>
  typeof value === "number"
) as UserRole[]

/** What each role is called on a page and on the command line. */
export const USER_ROLE_NAMES: Record<UserRole, string> = {
  [UserRole.VIEWER]: "viewer",
  [UserRole.OPERATOR]: "operator",
  [UserRole.SUPERVISOR]: "supervisor",
  [UserRole.ADMIN]: "administrator",
}

/** The role named `name` (`operator`), or `null` for a name no role has. */
export function userRoleNamed(name: string): UserRole | null {
  const wanted = name.trim().toLowerCase()
  return userRoleValues.find((role) => USER_ROLE_NAMES[role] === wanted) ?? null
}

export enum UserMFAStatus {
  NOT_CONFIGURED = 1,
  CONFIGURATION_NOT_FINISHED = 2,
  CONFIGURED = 3,
}
/** Every MFA status's number, without the names `Object.values` of a numeric enum also holds. */
export const userMFAStatusValues = Object.values(UserMFAStatus).filter((value) =>
  typeof value === "number"
) as UserMFAStatus[]

export const userBaseSchema = type({
  firstName: `string <= ${NAME_MAX_LENGTH} = ''`,
  lastName: `string <= ${NAME_MAX_LENGTH} = ''`,
  lastLoginAt: dateSchema.default(() => new Date()),
  mfa: type.enumerated(...userMFAStatusValues).default(
    UserMFAStatus.NOT_CONFIGURED,
  ),
  role: type.enumerated(...userRoleValues).default(UserRole.VIEWER),
  /**
   * When an operator blocked the person, or `null`. Optional because only the row read from
   * Postgres carries it: nothing a client sends sets it.
   */
  "blockedAt?": "Date | null",
  /**
   * When the guest account was made, or `null` for an account with a sign-in method, which
   * includes a guest who kept the account. Optional for the same reason as `blockedAt`.
   */
  "guestSince?": "Date | null",
  /**
   * The person's profile picture (`pictureUrl`), or `null` for none. Optional for the same
   * reason as `blockedAt`: only `picture.confirm` and `picture.remove` set it.
   */
  "pictureId?": "string | null",
  /** Where that picture stands (`PictureState`), or `null` for none. Optional likewise. */
  "pictureState?": "1 | 2 | 3 | null",
})
export type UserBase = typeof userBaseSchema.infer

export const userSchema = BaseModelSchema.and(userBaseSchema)
export type User = typeof userSchema.infer

export const userUpdateSchema = userBaseSchema.pick("firstName", "lastName")
export type UserUpdate = typeof userUpdateSchema.infer

/**
 * One part of a person's name as the profile form sends it: 1 to {@link NAME_MAX_LENGTH}
 * characters on one line. It refuses what a one-line name shown in lists and mails must not hold
 * (`hasUnsafeTextCharacters`: line breaks, tabs, other control and bidi characters, a few
 * invisibles) and what Postgres cannot store (`hasUnstorableTextCharacters`: NUL, half of a
 * surrogate pair, which would answer 500 instead of 400). Names stored before this rule stay as
 * they are.
 */
const profileName = type(`1 <= string <= ${NAME_MAX_LENGTH}`).narrow((value, ctx) =>
  !(hasUnsafeTextCharacters(value) || hasUnstorableTextCharacters(value)) ||
  ctx.mustBe("one line with no hidden characters")
)

/** The body of a profile edit, over REST and the socket: the only request that writes the names. */
export const userProfileBaseSchema = type({
  firstName: profileName,
  lastName: profileName,
})
export type UserProfileBase = typeof userProfileBaseSchema.infer

/** The first steps of a new account, each `true` once the person's own data says it is done. */
export interface OnboardingSteps {
  /** A code proved the address the account signs in with. */
  emailVerified: boolean
  /** The person wrote a note themselves; the welcome note a new account starts with does not count. */
  noteCreated: boolean
  /** The person invited someone to a group. */
  memberInvited: boolean
  /** A browser of the person is registered for push notifications. */
  notificationsOn: boolean
  /** An authenticator app is set up. */
  twoFactorOn: boolean
}

/** What the SPA's first-steps checklist and tour show (`onboarding.get`). Kept per person. */
export interface OnboardingStatus {
  steps: OnboardingSteps
  /** The person closed the checklist; it stays closed on every device. */
  dismissed: boolean
  /** The person finished or skipped the tour; it is not offered again on any device. */
  tourSeen: boolean
}

/** The two answers a person gives once: closing the checklist, and ending the tour. */
export type OnboardingMark = "dismissed" | "tourSeen"

// The longest value, in characters, of each text field of a push device: the library's own
// `PUSH_SUBSCRIPTION_LIMITS`, which its request check (`pushSubscribeRequestSchema`) enforces. The
// row schema below and the columns of `user_push_tokens` must agree with it, or a request that
// passes the check does not fit the column. `push-token-limits.test.ts` holds the row schema
// to these numbers, and `tests/integration/web-push.integration.test.ts` holds the columns to them.
export const userPushTokenSchemaBase = type({
  userId: "number = 0",
  deviceId: `string <= ${PUSH_SUBSCRIPTION_LIMITS.deviceId} = ''`,
  endpoint: `string <= ${PUSH_SUBSCRIPTION_LIMITS.endpoint} = ''`,
  auth: `string <= ${PUSH_SUBSCRIPTION_LIMITS.auth} = ''`,
  p256dh: `string <= ${PUSH_SUBSCRIPTION_LIMITS.p256dh} = ''`,
  /** "Firefox on Linux", from the session that added the device; '' for "Unknown device". */
  deviceName: `string <= 100 = ''`,
})
export type UserPushTokenBase = typeof userPushTokenSchemaBase.infer

export const userPushTokenSchema = BaseModelSchema.and(userPushTokenSchemaBase)
export type UserPushToken = typeof userPushTokenSchema.infer

export const userPushTokenPublicSchema = userPushTokenSchema.omit(
  "endpoint",
  "auth",
  "p256dh",
  "deletedAt",
)
export type UserPushTokenPublic = typeof userPushTokenPublicSchema.infer

/**
 * The id a person's own changes (profile, push devices) are announced under. The socket sends a
 * `change.hint` for it to every socket of that person, so a second tab reads the profile again.
 */
export function userChangeGroupId(userId: number): string {
  return `user:${userId}`
}

export type ProfileResponse = {
  user: User
}

export type PushDevicesResponse = {
  data: UserPushTokenPublic[]
}

export type PushSubscribeResponse = {
  userPushToken: UserPushTokenPublic
}

export type TotpConnectStartResponse = {
  qrcode: string
  secret: string
}

// The three response shapes below have no @spy4x/platform/api counterpart: they name this app's
// own endpoint responses (a boolean success flag, a public key string), not a general envelope.
export type ApiSuccessResponse = {
  success: boolean
}

export type ApiIsSuccessResponse = {
  isSuccess: boolean
}

export type PushPublicKeyResponse = {
  publicKey: string
}

/**
 * Who is acting, in a form no transport owns.
 *
 * REST builds this from the session cookie on each request; a WebSocket transport builds it once
 * at upgrade and reuses it per message. Every user-facing CQRS message carries one, and the session
 * gate on the buses reads it, so one check covers every transport.
 *
 * An actor is a snapshot of the session when it was built. A long-lived transport such as a
 * WebSocket must re-validate the session (sign-out, expiry, a second factor completed or removed)
 * rather than keep trusting an actor it built at upgrade.
 *
 * `sessionSecondFactor` holds a `SecondFactorStatus` from `@spy4x/server/sign-in`. It is typed
 * with a type-only import so this module, which the SPA also imports, pulls in no server code.
 */
export interface Actor {
  userId: number
  userMfa: UserMFAStatus
  sessionSecondFactor: SecondFactorStatus
  /**
   * The session the actor acts through, when a session does. A write that must not outlive the
   * session, such as storing a push subscription, checks it again under a lock.
   */
  sessionId?: number
  /**
   * Set when a personal API token acts instead of a session. The session gate then lets
   * through only the messages a token may send, in the token's group, and only reads when the
   * token cannot write.
   */
  token?: ActorToken
  /**
   * Set when an operator acts through a read-only "view as" session of this person. Every
   * command and every REST write is then refused with `VIEW_ONLY`; reads pass.
   */
  viewAs?: { operatorId: number }
}

/** What an API token may do, carried on the {@link Actor} it builds. */
export interface ActorToken {
  tokenId: string
  /** The one group the token acts in. */
  groupId: string
  /** `false` for a read-only token: every command is refused. */
  canWrite: boolean
}

export type AccessErrorCode = "AUTH_REQUIRED" | "MFA_REQUIRED" | "VIEW_ONLY"

/** Thrown when a dispatch is refused for who is acting; `code` maps to an HTTP status. */
export class AccessError extends Error {
  constructor(
    public readonly code: AccessErrorCode,
    message: string,
  ) {
    super(message)
    this.name = "AccessError"
  }
}

/**
 * The prefix of the WebSocket subprotocol that names the user a page was started for: the page
 * offers `user.<id>` (a browser cannot set a header on a socket), and the API refuses the upgrade
 * unless the session is that user's, and answers with the same subprotocol.
 */
export const SOCKET_USER_PROTOCOL = "user."
