/**
 * Authentication schemas and types: sign-up, sign-in, passwords, TOTP and recovery codes, mailed
 * sign-in and reset codes, e-mail verification status, signed-in devices, and account deletion.
 *
 * This module imports nothing from `+lib.ts` at run time: `+lib.ts` re-exports it.
 *
 * @module
 */

import { type } from "arktype"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import { honeypotField } from "@spy4x/platform/validation/predicates"
import type { OAuthProviderId } from "./oauth.ts"
import { botCheckSchema } from "./bot-check.ts"

// A plain ASCII-digit regex, not `string.numeric`: arktype's `numeric` keyword accepts only a
// well-formed number string, and a well-formed number has no leading zero, so any code starting
// with `0` (about one TOTP code in ten) would be refused with a 400 before verification.
export const authOTPSchema = type({
  otp: "/^[0-9]{6}$/",
})
export type AuthOTP = typeof authOTPSchema.infer

/** A recovery code as typed: the server ignores its case, spaces and dashes. */
export const authRecoveryCodeSchema = type({ code: "string <= 64" })
export type AuthRecoveryCode = typeof authRecoveryCodeSchema.infer

/**
 * Longest address a form accepts before the server normalises it: the 254 characters
 * `normalizeEmail` (`@spy4x/server/auth`) allows, with room for the spaces it trims.
 */
export const EMAIL_INPUT_MAX_LENGTH = 320

/** An e-mail address as typed. The server normalises it with `normalizeEmail` and refuses junk. */
export const authEmailSchema = type({
  email: `string <= ${EMAIL_INPUT_MAX_LENGTH}`,
})
export type AuthEmail = typeof authEmailSchema.infer

/**
 * What a person signs in with: an e-mail address, or the username of an account made before
 * sign-up took addresses.
 */
export const authLoginSchema = type({
  login: `string <= ${EMAIL_INPUT_MAX_LENGTH}`,
})
export type AuthLogin = typeof authLoginSchema.infer

export const authPasswordSchema = type({
  password: "8 <= string <= 50",
})
export type AuthPassword = typeof authPasswordSchema.infer

/**
 * The language of the page that asks for a mail: a sign-up code or a sign-in code, sent
 * before the server knows whose account the address is. Any short tag is accepted, so an app
 * that offers a language the server does not yet know still signs up; the server keeps only one
 * of `LANGUAGES`, and English otherwise.
 */
const mailLanguageSchema = type({ "language?": "string <= 35" })

/**
 * The refusal of a step that would make an account on a server where sign-up is by invitation
 * (`SIGN_UP=invite`) when the request carries no invitation that admits its address.
 */
export const SIGN_UP_CLOSED = "SIGN_UP_CLOSED"

/** `SIGN_UP`: `open`, anyone may make an account; `invite`, only a person a member invited. */
export type SignUpMode = `open` | `invite`

/** The English sentence of {@link SIGN_UP_CLOSED}. */
export const SIGN_UP_CLOSED_MESSAGE = "Sign-up is by invitation on this server."

/**
 * The invitation a step that may make an account carries: the token of its link. Optional; it
 * matters only where sign-up is by invitation, or while billing is on and the free plan allows
 * nothing. Any short string, since it is looked up by its hash.
 */
export const signUpInvitationSchema = type({
  "invitation?": "string <= 64",
  // A malformed referral is ignored by referralCodeFrom.
  "referral?": "unknown",
})
export type SignUpInvitation = typeof signUpInvitationSchema.infer

/**
 * Beside the profile in a sign-up's answer when the new account already joined its invitation's
 * group, so there is nothing left to accept.
 */
export interface InvitationMark {
  invitationAccepted?: true
}

/**
 * The honeypot field every public form that mails an address nobody has confirmed yet sends:
 * present and empty. A bot that posts only the fields it knows, without loading the page, leaves
 * it out; one that fills every field fills it. Either is refused before any mail is queued.
 */
export const honeypotSchema = type({ [HONEYPOT_FIELD_NAME]: honeypotField })
export type Honeypot = typeof honeypotSchema.infer

/**
 * What every public form that mails an unconfirmed address adds to its body: the honeypot field
 * and, while the bot check is on, the widget's token (`./bot-check.ts`).
 */
export const publicMailFormSchema = honeypotSchema.and(botCheckSchema)

/** The body of sign-up. */
export const authSignUpSchema = authEmailSchema
  .and(authPasswordSchema)
  .and(mailLanguageSchema)
  .and(signUpInvitationSchema)
  .and(publicMailFormSchema)
export type AuthSignUp = typeof authSignUpSchema.infer

/** The body of sign-in. */
export const authSignInSchema = authLoginSchema.and(authPasswordSchema)
export type AuthSignIn = typeof authSignInSchema.infer

/** The body of "forgot password": the address the reset code goes to. */
export const authPasswordForgotSchema = authEmailSchema.and(publicMailFormSchema)
export type AuthPasswordForgot = typeof authPasswordForgotSchema.infer

/**
 * The body of a password reset: the token the right code gave, and the new password. The
 * address comes from the reset request the browser's cookie names.
 */
export const authPasswordResetSchema = type({
  token: "string <= 128",
  newPassword: "8 <= string <= 50",
})
export type AuthPasswordReset = typeof authPasswordResetSchema.infer

/** The body that proves an address: the code from the mail, as typed. */
export const authEmailCodeSchema = type({
  code: "string <= 64",
})
export type AuthEmailCode = typeof authEmailCodeSchema.infer

/** The body of a code that may make an account: the code, and the invitation that admits it. */
export const authSignUpCodeSchema = authEmailCodeSchema.and(signUpInvitationSchema)
export type AuthSignUpCode = typeof authSignUpCodeSchema.infer

/**
 * The body of an address change: the new address and the current password. An account with no
 * password sends none: a sign-in with its provider a moment ago confirms the change instead
 * ({@link PROVIDER_PROOF_MINUTES}).
 */
export const authEmailChangeSchema = authEmailSchema.and({
  "password?": authPasswordSchema.get("password"),
})
export type AuthEmailChange = typeof authEmailChangeSchema.infer

/** Where the signed-in person's e-mail address stands (`GET /api/auth/email`). */
export interface EmailStatus {
  /** The address the account signs in with; `null` for an account made with a username. */
  email: string | null
  /** Whether a code proved `email`. */
  proven: boolean
  /** A new address waiting for its code; the account keeps `email` until it is proven. */
  pending: string | null
}

/**
 * Whether an account with this address status can take a first password: a password signs in with
 * the account's proven address, so an account with none, or with one still waiting for its code,
 * cannot. The API refuses such a password before it spends an authenticator code, and the profile
 * says an address comes first instead of asking for one.
 */
export function hasPasswordAddress(
  status: EmailStatus,
): status is EmailStatus & { email: string } {
  return status.email !== null
}

/**
 * The address a code proves now: the pending new one, else the current one while it is unproven.
 * `null` when there is nothing to prove.
 */
export function emailToVerify(status: EmailStatus): string | null {
  if (status.pending !== null) return status.pending
  return status.email !== null && !status.proven ? status.email : null
}

export const authPasswordChangeSchema = authPasswordSchema.and({
  newPassword: "8 <= string <= 50",
  /** Ends every other session of the person once the password changed. Left out means `true`. */
  "signOutOthers?": "boolean",
})
export type AuthPasswordChange = typeof authPasswordChangeSchema.infer

/**
 * Minutes after a sign-in with Google or GitHub during which that session confirms a step that
 * otherwise asks for the password. It proves the browser is signed in to the provider, not who sits
 * at it. Deleting the account, setting a first password and changing the address each ask
 * for it when the account has no password.
 */
export const PROVIDER_PROOF_MINUTES = 5

/**
 * The body of "set a password" for an account that has none: the first password. `otp` is the
 * authenticator code, which an account with two-factor on must send too: the password could
 * otherwise turn two-factor off.
 */
export const authPasswordSetSchema = type({
  newPassword: "8 <= string <= 50",
  "otp?": "/^[0-9]{6}$/",
})
export type AuthPasswordSet = typeof authPasswordSetSchema.infer

/**
 * The body of "link a provider", of "unlink a sign-in method" and of "turn two-factor on". An
 * account with a password sends it; one without has signed in with a provider it already has a
 * moment ago instead ({@link PROVIDER_PROOF_MINUTES}).
 */
export const signInMethodProofSchema = type({
  "password?": authPasswordSchema.get("password"),
})
export type SignInMethodProof = typeof signInMethodProofSchema.infer

/**
 * The body of `POST /api/auth/methods/review`: what the person decided about their other ways in
 * after a password reset. The password is always asked for, whatever this session signed in with.
 */
export const signInReviewAnswerSchema = type({
  answer: "'keep' | 'remove'",
  password: authPasswordSchema.get("password"),
})
export type SignInReviewAnswer = typeof signInReviewAnswerSchema.infer

/** Days a deleted account waits before it is removed for good. Signing in before then restores it. */
export const ACCOUNT_DELETION_GRACE_DAYS = 7

/**
 * Turning two-factor off takes a password or a current authenticator code. An account without
 * a password can also send an empty object after a recent passkey sign-in.
 */
export const authTotpDisconnectSchema = type({
  "+": "reject",
  "password?": authPasswordSchema.get("password"),
  "otp?": authOTPSchema.get("otp"),
}).narrow((body) => !Array.isArray(body))
export type AuthTotpDisconnect = typeof authTotpDisconnectSchema.infer

/**
 * The body of "delete my account": the password, and an authenticator code when two-factor is on.
 * An account with no password sends none: a sign-in with its provider a moment ago confirms the
 * deletion instead ({@link PROVIDER_PROOF_MINUTES}).
 */
export const accountDeleteSchema = type({
  "password?": authPasswordSchema.get("password"),
  "otp?": "/^[0-9]{6}$/",
})
export type AccountDelete = typeof accountDeleteSchema.infer

/** Why a group or personal plan stops someone from deleting their account. */
export enum AccountDeletionBlockReason {
  /** Other people are still members: hand the group over or remove them first. */
  Members = 1,
  /** Its subscription is not cancelled: cancel it first, or the provider keeps charging. */
  Subscription = 2,
  /** Its subscription is cancelled but runs until the end of the paid period: wait for that. */
  PlanEnding = 3,
}

/** A group the person owns, or their personal plan when both group fields are null. */
export interface AccountDeletionBlocker {
  groupId: string | null
  name: string | null
  reason: AccountDeletionBlockReason
  /** When its plan ends, as an ISO timestamp, for {@link AccountDeletionBlockReason.PlanEnding}. */
  endsAt: string | null
}

/** `GET /api/auth/account/deletion`: what stops the account from being deleted now. */
export interface AccountDeletionStatus {
  blockers: AccountDeletionBlocker[]
}

/** One device the person is signed in on, as `GET /api/auth/sessions` lists it. */
export interface SignedInDevice {
  id: number
  /** "Firefox on Linux", worked out once at sign-in; "Unknown device" when nothing was recognised. */
  deviceName: string
  /** The sign-in address with its last part hidden (`203.0.113.*`), or `null` when unknown. */
  ipHint: string | null
  /** ISO 8601. When the device signed in. */
  createdAt: string
  /** ISO 8601. The last time the device used the session, to within a few minutes. */
  lastUsedAt: string
  /** The session of the request that asked: this device. */
  current: boolean
}

/** The answer of `GET /api/auth/sessions`: this device first, then the rest, last used first. */
export interface SignedInDevicesResponse {
  sessions: SignedInDevice[]
}

/** How long a sign-up and its mailed code work, in minutes. A new code starts it again. */
export const SIGN_UP_CODE_MINUTES = 10

/**
 * A sign-up with an address and a password that waits for the code mailed to the address,
 * as `GET /api/auth/password/sign-up` answers it.
 */
export interface WaitingPasswordSignUp {
  /** The address the person typed and the code went to. */
  email: string
  /** ISO 8601. After this the sign-up no longer works. */
  expiresAt: string
  /** Three emoji that its code mail shows too, so the person can tell that mail from others. */
  label: string
}

/** What `GET /api/auth/password/sign-up` answers: the sign-up that waits, or `null`. */
export interface WaitingPasswordSignUpResponse {
  pending: WaitingPasswordSignUp | null
}

/**
 * How an account that already uses the address signs in, as `POST /api/auth/password/sign-up/verify`
 * answers the right code for such an address. Told only to the person who proved the mailbox.
 */
export interface ExistingAccountAnswer {
  email: string
  /** The account has a password, so "Sign in instead" works. */
  password: boolean
  /** The providers it signs in with, in the order they were linked. */
  providers: OAuthProviderId[]
}

/** The answer of the verify route when an account already uses the address: nothing was created. */
export interface SignUpAccountExistsResponse {
  accountExists: ExistingAccountAnswer
}

/**
 * What the sign-up code answers for a guest whose address belongs to an account with a password:
 * nothing changed, and `/keep/taken` asks what to do.
 */
export interface SignUpGuestTakenResponse {
  guestTaken: true
}

/**
 * How long a mailed sign-in code works, in minutes: the sign-up code's lifetime. A new
 * code of the same request starts it again; each code works once.
 */
export const SIGN_IN_CODE_MINUTES = SIGN_UP_CODE_MINUTES

/** How long a mailed password-reset code works, in minutes: the sign-up code's lifetime. */
export const PASSWORD_RESET_CODE_MINUTES = SIGN_UP_CODE_MINUTES

/** Characters in a mailed code: 6 random bytes as base64url (`EMAIL_CODE_BYTES`). */
export const MAILED_CODE_LENGTH = 8

/**
 * What a whole mailed code looks like once whitespace is gone: {@link MAILED_CODE_LENGTH}
 * base64url characters. The code step submits a pasted code by itself when it matches.
 */
export const MAILED_CODE_PATTERN = /^[A-Za-z0-9_-]{8}$/

/**
 * A mailed code as typed or pasted, cleaned: every whitespace character removed (a mail app often
 * adds some), never `-` or `_`, which belong to the base64url alphabet. `null` when what is left
 * is not {@link MAILED_CODE_LENGTH} base64url characters: such a value is refused before any
 * guess is counted.
 */
export function mailedCodeOf(raw: string): string | null {
  const code = raw.replace(/\s+/g, "")
  return MAILED_CODE_PATTERN.test(code) ? code : null
}

/**
 * The `auth_keys.method` of the key a mailed sign-in code signs in through, and the
 * `identifier` of the audit rows a code writes. It holds no secret: an account gets one such key,
 * and a code proves the mailbox each time. It is no sign-in method a person links or unlinks. The
 * stored value predates codes (sign-in once mailed a link) and stays, so older rows keep
 * their meaning.
 */
export const SIGN_IN_LINK_METHOD = "email-link"

/**
 * The body of `POST /api/auth/code`: the address the code goes to, and the page to open after
 * sign-in, which the API checks again.
 */
export const authSignInCodeSchema = authEmailSchema.and({
  "next?": "string <= 2048",
}).and(mailLanguageSchema).and(publicMailFormSchema)
export type AuthSignInCode = typeof authSignInCodeSchema.infer

/** What `POST /api/auth/code/verify` answers when the code signed someone in. */
export interface SignInCodeAnswer {
  /** The address the code proved, for the sign-in page's "last time" hint. */
  email: string
  /** The page to open: the one asked for when the code was requested, already checked. */
  next: string | null
  /** The code made a new account, or kept a guest's (`false` for an existing account). */
  created: boolean
  /** The account has an authenticator app: its code comes next. */
  secondFactorPending: boolean
  /** The code made a new account that already joined its invitation's group. */
  invitationAccepted: boolean
}

/**
 * What `GET /api/auth/code` and `GET /api/auth/password/reset` answer: the address of the request
 * this browser waits on, or `null` when none waits, so the code step survives a reload.
 */
export interface WaitingCodeResponse {
  email: string | null
}

/** What `POST /api/auth/password/reset/verify` answers for the right code. */
export interface PasswordResetVerified {
  /**
   * The proof that sets the new password, valid for {@link PASSWORD_RESET_CODE_MINUTES} minutes.
   * The page holds it in memory only, never in its address.
   */
  token: string
}
