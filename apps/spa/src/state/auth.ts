import {
  type AccountDeletionBlocker,
  type AccountDeletionStatus,
  type ApiSuccessResponse,
  type ExistingAccountAnswer,
  type PasswordResetVerified,
  type SignedInDevice,
  type SignedInDevicesResponse,
  type SignInCodeAnswer,
  type SignUpAccountExistsResponse,
  type SignUpGuestTakenResponse,
  type TotpConnectStartResponse,
  type User,
  UserMFAStatus,
  type WaitingCodeResponse,
  type WaitingPasswordSignUp,
  type WaitingPasswordSignUpResponse,
} from "@domain/identity"
import { browserStorage } from "@spy4x/platform/browser/storage"
import {
  getPasskey,
  type PasskeyBrowser,
  signalUnknownPasskey,
} from "@spy4x/platform/browser/passkey"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import type { ErrorAnswer } from "@ui/message.ts"
import { languages } from "../i18n.ts"
import { apiFetch } from "./api.ts"
import { asUser } from "./realtime-call.ts"
import { PendingSecondFactor, sessionState, SessionUser, signOutChosen } from "./session.ts"

const SIGN_OUT_OWED = "auth:sign-out-owed"

/**
 * The browser's storage for the flag. It never throws: while the browser blocks storage, the flag
 * is remembered until the page closes.
 */
const browserFlags = browserStorage()

let flagStorage: KeyValueStore | undefined

/** Where the owed sign-out is kept. Tests pass their own; `undefined` means the browser's. */
export function useFlagStorage(storage: KeyValueStore | undefined): void {
  flagStorage = storage
}

function flags(): KeyValueStore {
  return flagStorage ?? browserFlags
}

/**
 * Records a sign-out the server has not accepted, as `{"userId":5}`: it names the user it signs
 * out, so the server refuses it once the cookie belongs to someone else. With no user (the
 * second-factor step) it is the unnamed `"1"`, the form a page older than this one wrote.
 */
function oweSignOut(userId: number | undefined): void {
  flags().setItem(SIGN_OUT_OWED, userId === undefined ? "1" : JSON.stringify({ userId }))
}

function forgetOwedSignOut(): void {
  flags().removeItem(SIGN_OUT_OWED)
}

/**
 * The sign-out owed to the server: `undefined` when none is, and `userId: undefined` when it names
 * nobody. A stored value of any other shape is still owed, unnamed: dropping it would leave the
 * session of a real offline sign-out alive on the server.
 */
function owedSignOut(): { userId: number | undefined } | undefined {
  const stored = flags().getItem(SIGN_OUT_OWED)
  if (stored === null) return undefined
  try {
    const value: unknown = JSON.parse(stored)
    const userId = typeof value === "object" && value !== null && "userId" in value
      ? value.userId
      : undefined
    return { userId: Number.isSafeInteger(userId) ? userId as number : undefined }
  } catch (_notJson) {
    return { userId: undefined }
  }
}

/**
 * How {@link settleOwedSignOut} ended: nothing was owed; the server ended the session; the server
 * refused it because the session now belongs to another user, so nothing was ended and nothing is
 * owed any more; or it is still owed, the server being unreachable or failing.
 */
export type OwedSignOutOutcome = "none" | "ended" | "refused" | "kept"

/**
 * Ends the server's session if an earlier sign-out could not reach it, naming the user it was made
 * for (`requireBoundUser` refuses it with 401 when the session is someone else's). The flag is
 * cleared when the server ends the session or refuses it that way; while the server is
 * unreachable or failing, the flag stays.
 */
export async function settleOwedSignOut(): Promise<OwedSignOutOutcome> {
  const owed = owedSignOut()
  if (!owed) return "none"
  try {
    // Named explicitly: at a start nobody is signed in on the page, and the `online` event also
    // runs in a tab still showing a user, whose id must not replace this one (`apiAsUser`).
    const headers = owed.userId === undefined ? undefined : asUser(owed.userId)
    const result = await apiFetch<ApiSuccessResponse>("/api/auth/sign-out", {
      method: "POST",
      headers,
    })
    if (!result.ok && result.status !== 401) return "kept"
    forgetOwedSignOut()
    return result.ok ? "ended" : "refused"
  } catch (_unreachable) {
    return "kept"
  }
}

/**
 * Asks the server who is signed in. When the server cannot be reached at all, `recall` may name
 * the user this browser last saw signed in, so the app opens offline; without it, or with none
 * remembered, the person is signed out. An error answer other than 401 is read the same way: a
 * proxy's 502 during a deploy, a 500 or a 429 says nothing about the session.
 */
export async function bootstrapSession(
  recall?: () => SessionUser | null,
): Promise<void> {
  // A sign-out made offline is finished first, and the person stays signed out, even while the
  // server is still out of reach (`recall` is not used then). When the server refused it because
  // another user signed in since (a provider sign-in's redirect), that user's start goes on.
  const owed = await settleOwedSignOut()
  if (owed !== "none" && owed !== "refused") {
    signOutChosen.value = true
    sessionState.value = {
      ...sessionState.value,
      isReady: true,
      user: null,
      isMfaRequired: false,
    }
    return
  }
  let me: Awaited<ReturnType<typeof apiFetch<User | PendingSecondFactor>>>
  try {
    me = await apiFetch<User | PendingSecondFactor>("/api/auth/me")
  } catch (_unreachable) {
    sessionState.value = {
      ...sessionState.value,
      isReady: true,
      user: recall?.() ?? null,
      isMfaRequired: false,
    }
    return
  }
  if (!me.ok) {
    sessionState.value = {
      ...sessionState.value,
      isReady: true,
      // Only a 401 is the server saying that nobody is signed in.
      user: me.status === 401 ? null : recall?.() ?? null,
      isMfaRequired: false,
    }
    return
  }
  // 202 carries no profile: the session owes its one-time code, so there is no user yet.
  const isMfaRequired = me.status === 202
  // A 2xx without a profile (a maintenance page, a captive portal, an empty body) is not the API's
  // answer and says nothing about the session either.
  const profile = me.data as Partial<User> | null
  const user = typeof profile?.id === "number" ? profile as User : recall?.() ?? null
  sessionState.value = {
    ...sessionState.value,
    user: isMfaRequired ? null : user,
    isMfaRequired,
    isReady: true,
  }
}

async function handleAuthResponse(
  result: Awaited<ReturnType<typeof apiFetch<SessionUser | PendingSecondFactor>>>,
): Promise<{ ok: boolean; mfaRequired: boolean; error?: string; refusal?: ErrorAnswer }> {
  if (!result.ok) {
    return {
      ok: false,
      mfaRequired: false,
      error: result.error.message,
      refusal: result.error,
    }
  }
  const mfaRequired = result.status === 202
  forgetOwedSignOut()
  sessionState.value = {
    ...sessionState.value,
    user: mfaRequired ? null : result.data as User,
    isMfaRequired: mfaRequired,
    isReady: true,
  }
  return { ok: true, mfaRequired }
}

/** Signs in with an e-mail address, or the username of an account made before addresses. */
export async function signIn(login: string, password: string): Promise<{
  ok: boolean
  mfaRequired: boolean
  error?: string
  refusal?: ErrorAnswer
}> {
  const result = await apiFetch<SessionUser | PendingSecondFactor>("/api/auth/password/check", {
    method: "POST",
    body: JSON.stringify({ login, password }),
  })
  return handleAuthResponse(result)
}

/** How a passkey sign-in ended, as the sign-in page and the proof dialogs tell it. */
export type PasskeySignInAnswer =
  | { ok: true; mfaRequired: boolean }
  /** The person closed the device's dialog, or the request was aborted: nothing to say. */
  | { ok: false; cancelled: true }
  /**
   * It failed. `picked` says whether the device gave a passkey and the server refused it; before
   * that, the server's options or the device itself failed.
   */
  | { ok: false; cancelled: false; picked: boolean; error: string; refusal?: ErrorAnswer }

/**
 * Signs in with a passkey. Signed out, any passkey of the site will do, and `autofill`
 * waits for the person to pick one in the e-mail field. Signed in (`confirm`), only the person's
 * own passkeys count, and the new session confirms the steps an account without a password
 * confirms with a fresh sign-in. A passkey the server no longer knows is signalled to the device,
 * so it stops offering it.
 */
export async function signInWithPasskey(
  { autofill = false, confirm = false, signal, browser }: {
    autofill?: boolean
    confirm?: boolean
    signal?: AbortSignal
    browser?: PasskeyBrowser
  } = {},
): Promise<PasskeySignInAnswer> {
  const base = confirm ? "/api/auth/passkeys/confirm" : "/api/auth/passkeys/sign-in"
  const options = await apiFetch<Parameters<typeof getPasskey>[0]>(`${base}/options`, {
    method: "POST",
    signal,
  })
  if (!options.ok) {
    return {
      ok: false,
      cancelled: false,
      picked: false,
      error: options.error.message,
      refusal: options.error,
    }
  }
  let credential
  try {
    credential = await getPasskey(options.data, { autofill, signal, browser })
  } catch (_failed) {
    // A device that refused for its own reason is told as "that did not work".
    return { ok: false, cancelled: false, picked: false, error: "" }
  }
  if (!credential) return { ok: false, cancelled: true }
  const result = await apiFetch<SessionUser | PendingSecondFactor>(base, {
    method: "POST",
    body: JSON.stringify(credential),
  })
  if (!result.ok && result.status === 404 && options.data.rpId) {
    await signalUnknownPasskey(options.data.rpId, credential.id, browser)
  }
  const answer = await handleAuthResponse(result)
  if (!answer.ok) {
    return {
      ok: false,
      cancelled: false,
      picked: true,
      error: answer.error ?? "",
      refusal: answer.refusal,
    }
  }
  return { ok: true, mfaRequired: answer.mfaRequired }
}

/**
 * Answers "Create a new account" after a provider sign-in nobody here was known by: the server
 * creates the account the provider vouched for and signs it in. `invitation` is the token of the
 * invitation link the person came from (`invitationTokenOf`): the account joins its group.
 */
export async function confirmProviderSignUp(invitation: string | null = null): Promise<{
  ok: boolean
  mfaRequired: boolean
  error?: string
}> {
  const result = await apiFetch<SessionUser | PendingSecondFactor>("/api/auth/sign-up/confirm", {
    method: "POST",
    ...(invitation === null ? {} : { body: JSON.stringify({ invitation }) }),
  })
  return handleAuthResponse(result)
}

/** What a request of the sign-up's code step answered. */
export type SignUpStepAnswer =
  /** Done: a code is on its way, or the waiting sign-up was answered. */
  | { ok: true }
  /** No sign-up waits any more: the page shows "This sign-up expired". */
  | { ok: false; expired: true }
  /** Refused with a message to show; `offline` when the request never left the browser. */
  | { ok: false; expired?: false; error?: string; refusal?: ErrorAnswer; offline?: boolean }

/**
 * The `invitation` field of a sign-up's body, or none without a token: an `invite` server needs it
 * to make the account, an `open` one ignores it.
 */
function invitationField(invitation: string | null): { invitation?: string } {
  return invitation === null ? {} : { invitation }
}

/** The answer of a call that never reached the API, such as with the network off. */
const UNREACHED: SignUpStepAnswer = { ok: false, offline: true }

/**
 * Starts a sign-up with an address and a password. The API answers the same for every address and
 * mails a code to it; nobody is signed in yet. The code step (`verifySignUp`) comes next.
 * `invitation` is the token of the invitation link the person came from, as on every sign-up.
 */
export async function signUp(
  email: string,
  password: string,
  honeypot: string,
  invitation: string | null = null,
): Promise<SignUpStepAnswer> {
  try {
    const result = await apiFetch<ApiSuccessResponse>("/api/auth/password/sign-up", {
      method: "POST",
      // The code mail is written in the language the page shows now.
      body: JSON.stringify({
        email,
        password,
        language: languages.translator.peek().language,
        [HONEYPOT_FIELD_NAME]: honeypot,
        ...invitationField(invitation),
      }),
    })
    return result.ok
      ? { ok: true }
      : { ok: false, error: result.error.message, refusal: result.error }
  } catch (_unreachable) {
    return UNREACHED
  }
}

/**
 * The sign-up that waits for its code, `null` when none does, or `undefined` when the API could not
 * be reached and the page should keep asking.
 */
export async function readWaitingSignUp(): Promise<WaitingPasswordSignUp | null | undefined> {
  try {
    const result = await apiFetch<WaitingPasswordSignUpResponse>("/api/auth/password/sign-up")
    return result.ok ? result.data.pending : undefined
  } catch (_unreachable) {
    return undefined
  }
}

/** What the right code, or a wrong one, did to the waiting sign-up. */
export type SignUpVerifyAnswer =
  | SignUpStepAnswer
  /** An account already uses the address. Nothing was created; the sign-up is gone. */
  | { ok: false; accountExists: ExistingAccountAnswer }
  /** A guest's address belongs to another account: the choice waits on `/keep/taken`. */
  | { ok: false; guestTaken: true }

/**
 * Enters the code of the waiting sign-up. The right one for a free address creates the account and
 * signs it in, as sign-in does; for an address an account uses it creates nothing and says so.
 * `invitation` is the token of the invitation link the person came from, as on every sign-up.
 */
export async function verifySignUp(
  code: string,
  invitation: string | null = null,
): Promise<SignUpVerifyAnswer> {
  let result
  try {
    result = await apiFetch<SessionUser | SignUpAccountExistsResponse | SignUpGuestTakenResponse>(
      "/api/auth/password/sign-up/verify",
      { method: "POST", body: JSON.stringify({ code, ...invitationField(invitation) }) },
    )
  } catch (_unreachable) {
    return UNREACHED
  }
  if (result.ok && "accountExists" in result.data) {
    return { ok: false, accountExists: result.data.accountExists }
  }
  if (result.ok && "guestTaken" in result.data) return { ok: false, guestTaken: true }
  if (!result.ok && result.status === 410) return { ok: false, expired: true }
  const signedIn = await handleAuthResponse(
    result as Awaited<ReturnType<typeof apiFetch<SessionUser | PendingSecondFactor>>>,
  )
  return signedIn.ok ? { ok: true } : { ok: false, error: signedIn.error }
}

/** Asks for a new code for the waiting sign-up. */
export async function resendSignUpCode(): Promise<SignUpStepAnswer> {
  try {
    const result = await apiFetch<ApiSuccessResponse>("/api/auth/password/sign-up/resend", {
      method: "POST",
    })
    if (result.ok) return { ok: true }
    return result.status === 410
      ? { ok: false, expired: true }
      : { ok: false, error: result.error.message }
  } catch (_unreachable) {
    return UNREACHED
  }
}

/** "Use a different address": forgets the waiting sign-up. Nothing was created. */
export async function cancelPasswordSignUp(): Promise<void> {
  // Best effort: a sign-up whose cancel never arrives expires by itself.
  await apiFetch<ApiSuccessResponse>("/api/auth/password/sign-up/cancel", { method: "POST" })
    .catch(() => {})
}

/**
 * The message of a refused request, or `undefined` when the server failed: a 5xx answer, such as a
 * proxy's page during a deploy, carries no message worth showing, so the screen says its own.
 */
function ownMessage(result: { status: number; error: { message: string } }): string | undefined {
  return result.status >= 500 ? undefined : result.error.message
}

/** How asking for a mailed code ended. */
export type CodeRequestAnswer =
  | { ok: true }
  /** Refused: `field` when the address itself was, `offline` when the request never left. */
  | { ok: false; error?: string; refusal?: ErrorAnswer; field?: boolean; offline?: boolean }

/** What a step of a mailed code answered: a new code, or a code typed. */
export type CodeStepAnswer =
  | { ok: true }
  /** The code expired, was used or took too many tries: only a new request goes on. */
  | { ok: false; dead: true }
  /** Refused with a message to show; `offline` when the request never left the browser. */
  | { ok: false; dead?: false; error?: string; refusal?: ErrorAnswer; offline?: boolean }

/** The answer of a code step's call that never reached the API. */
const CODE_UNREACHED: CodeStepAnswer = { ok: false, offline: true }

/** Sends `body` to `path` and answers how asking for a code ended. */
async function requestCode(path: string, body: object): Promise<CodeRequestAnswer> {
  try {
    const result = await apiFetch<ApiSuccessResponse>(path, {
      method: `POST`,
      body: JSON.stringify(body),
    })
    if (result.ok) return { ok: true }
    return {
      ok: false,
      error: ownMessage(result),
      refusal: result.status >= 500 ? undefined : result.error,
      field: result.status === 400,
    }
  } catch (_unreachable) {
    return { ok: false, offline: true }
  }
}

/**
 * The address of the request this browser waits on at `path`, `null` when none waits, or
 * `undefined` when the API could not be reached.
 */
async function readWaitingCode(path: string): Promise<string | null | undefined> {
  try {
    const result = await apiFetch<WaitingCodeResponse>(path)
    return result.ok ? result.data.email : undefined
  } catch (_unreachable) {
    return undefined
  }
}

/** Asks for a new code of the waiting request at `path`. */
async function resendCode(path: string): Promise<CodeStepAnswer> {
  try {
    const result = await apiFetch<ApiSuccessResponse>(path, { method: `POST` })
    if (result.ok) return { ok: true }
    return result.status === 410 ? { ok: false, dead: true } : {
      ok: false,
      error: ownMessage(result),
      refusal: result.status >= 500 ? undefined : result.error,
    }
  } catch (_unreachable) {
    return CODE_UNREACHED
  }
}

/** Forgets the waiting request at `path`. Best effort: one whose cancel never arrives expires. */
async function cancelCode(path: string): Promise<void> {
  await apiFetch<ApiSuccessResponse>(path, { method: `POST` }).catch(() => {})
}

/**
 * Mails a sign-in code to `email`, opening `next` once used. The answer is the same whether or not
 * an account uses the address; the code signs in, or signs up when none does.
 */
export function requestSignInCode(
  email: string,
  next: string | null,
  honeypot: string,
): Promise<CodeRequestAnswer> {
  // The code's mail is written in the language the page shows now.
  return requestCode(`/api/auth/code`, {
    email,
    ...(next === null ? {} : { next }),
    language: languages.translator.peek().language,
    [HONEYPOT_FIELD_NAME]: honeypot,
  })
}

/** The address this browser's sign-in code went to, so the code step survives a reload. */
export function readWaitingSignInCode(): Promise<string | null | undefined> {
  return readWaitingCode(`/api/auth/code`)
}

/** How typing a sign-in code ended. */
export type SignInCodeVerifyAnswer =
  | { ok: true; answer: SignInCodeAnswer }
  /** A guest's code reached an address another account uses: the choice waits on `/keep/taken`. */
  | { ok: false; guestTaken: true }
  | Exclude<CodeStepAnswer, { ok: true }>

/**
 * Spends the sign-in code: signs in, or signs up when no account uses its address. `invitation` is
 * the token of the invitation link the person came from, which such a sign-up joins.
 */
export async function verifySignInCode(
  code: string,
  invitation: string | null = null,
): Promise<SignInCodeVerifyAnswer> {
  let result
  try {
    result = await apiFetch<SignInCodeAnswer | SignUpGuestTakenResponse>(
      `/api/auth/code/verify`,
      { method: `POST`, body: JSON.stringify({ code, ...invitationField(invitation) }) },
    )
  } catch (_unreachable) {
    return { ok: false, offline: true }
  }
  if (!result.ok) {
    return result.status === 410 ? { ok: false, dead: true } : {
      ok: false,
      error: ownMessage(result),
      refusal: result.status >= 500 ? undefined : result.error,
    }
  }
  if (`guestTaken` in result.data) return { ok: false, guestTaken: true }
  forgetOwedSignOut()
  return { ok: true, answer: result.data }
}

/** Mails a new sign-in code; the earlier one stops working. */
export function resendSignInCode(): Promise<CodeStepAnswer> {
  return resendCode(`/api/auth/code/resend`)
}

/** "Use a different one": forgets the waiting sign-in code. */
export function cancelSignInCode(): Promise<void> {
  return cancelCode(`/api/auth/code/cancel`)
}

/**
 * Mails a password-reset code to `email`. The answer is the same whether or not an account uses
 * it; for an address with no account every code is wrong.
 */
export function requestPasswordReset(email: string, honeypot: string): Promise<CodeRequestAnswer> {
  return requestCode(`/api/auth/password/forgot`, { email, [HONEYPOT_FIELD_NAME]: honeypot })
}

/** The address this browser's reset code went to, so the code step survives a reload. */
export function readWaitingReset(): Promise<string | null | undefined> {
  return readWaitingCode(`/api/auth/password/reset`)
}

/** How typing a reset code ended: the right one gives the token that sets the new password. */
export type ResetCodeVerifyAnswer =
  | { ok: true; token: string }
  | Exclude<CodeStepAnswer, { ok: true }>

/** Checks the reset code. The token it answers stays in the page's memory, never in its address. */
export async function verifyResetCode(code: string): Promise<ResetCodeVerifyAnswer> {
  let result
  try {
    result = await apiFetch<PasswordResetVerified>(`/api/auth/password/reset/verify`, {
      method: `POST`,
      body: JSON.stringify({ code }),
    })
  } catch (_unreachable) {
    return { ok: false, offline: true }
  }
  if (result.ok) return { ok: true, token: result.data.token }
  return result.status === 410
    ? { ok: false, dead: true }
    : { ok: false, error: ownMessage(result) }
}

/** Mails a new reset code; the earlier one stops working. */
export function resendResetCode(): Promise<CodeStepAnswer> {
  return resendCode(`/api/auth/password/reset/resend`)
}

/** "Use a different one": forgets the waiting reset. */
export function cancelReset(): Promise<void> {
  return cancelCode(`/api/auth/password/reset/cancel`)
}

/** How saving the new password ended. */
export type ResetPasswordAnswer =
  | { ok: true }
  /** The token ran out or was used: the reset starts again from the address. */
  | { ok: false; refused: true }
  /** Refused with a message, such as a password too short; `offline` when it never left. */
  | { ok: false; refused?: false; error?: string; offline?: boolean }

/** Sets a new password with the token a right reset code gave. Signs nobody in. */
export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<ResetPasswordAnswer> {
  let result
  try {
    result = await apiFetch<ApiSuccessResponse>(`/api/auth/password/reset`, {
      method: `POST`,
      body: JSON.stringify({ token, newPassword }),
    })
  } catch (_unreachable) {
    return { ok: false, offline: true }
  }
  if (result.ok) return { ok: true }
  // A check of the fields is the person's to fix; any other refusal means the token is gone.
  if (result.status === 400 && result.error.reason !== `validation`) {
    return { ok: false, refused: true }
  }
  return { ok: false, error: ownMessage(result) }
}

/**
 * Ends this browser's push subscription, so the account's notifications stop reaching it once
 * nobody is signed in here. Never throws, and sign-out never waits for it: the browser
 * drops the subscription at once, also offline, and the server deletes its stored row the next
 * time the push service answers that the subscription is gone. `getRegistration` rather than
 * `ready`, which never settles in a browser without the service worker.
 */
async function dropPushSubscription(): Promise<void> {
  try {
    const registration = await globalThis.navigator?.serviceWorker?.getRegistration()
    const subscription = await registration?.pushManager?.getSubscription()
    await subscription?.unsubscribe()
  } catch (_error) {
    // A browser that refuses has nothing this page can do about it; the profile page's device
    // list still removes the stored subscription.
  }
}

export async function signOut(): Promise<void> {
  void dropPushSubscription()
  // Read before the page forgets its user: the owed sign-out names it.
  const userId = sessionState.value.user?.id
  try {
    const result = await apiFetch<ApiSuccessResponse>("/api/auth/sign-out", { method: "POST" })
    // An error answer (a proxy's 502 during a deploy) has not ended the session either. A 401 is
    // different: the cookie is now another user's (or nobody's), so this page has no session to
    // end, and owing the sign-out would end the other user's session at the next start.
    if (!result.ok && result.status !== 401) oweSignOut(userId)
    else forgetOwedSignOut()
  } catch (_unreachable) {
    // Offline: the page still signs out, and the sign-out is owed to the server. It is sent at
    // the next start and when the browser comes back online; until then the server's session
    // stays valid, so nobody else may be shown as this person.
    oweSignOut(userId)
  }
  signOutChosen.value = true
  sessionState.value = {
    ...sessionState.value,
    user: null,
    isMfaRequired: false,
  }
}

export async function checkTotp(
  otp: string,
): Promise<{ ok: boolean; error?: string; refusal?: ErrorAnswer }> {
  const result = await apiFetch<SessionUser>("/api/auth/totp/check", {
    method: "POST",
    body: JSON.stringify({ otp }),
  })
  if (!result.ok) {
    return { ok: false, error: result.error.message, refusal: result.error }
  }
  forgetOwedSignOut()
  sessionState.value = {
    ...sessionState.value,
    user: result.data,
    isMfaRequired: false,
  }
  return { ok: true }
}

/**
 * Changes the password; `signOutOthers` also ends every other session of the person. The change
 * revokes every API token of the person: `revokedTokens` says how many.
 */
export async function changePassword(
  password: string,
  newPassword: string,
  signOutOthers = true,
): Promise<{ ok: boolean; error?: string; revokedTokens?: number }> {
  const result = await apiFetch<
    ApiSuccessResponse & { revokedTokens?: number }
  >("/api/auth/password/change", {
    method: "POST",
    body: JSON.stringify({ password, newPassword, signOutOthers }),
  })
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  return { ok: true, revokedTokens: result.data.revokedTokens ?? 0 }
}

/**
 * Sets the first password of an account that has none. The server takes it only after a sign-in
 * with a provider a moment ago.
 */
export async function setPassword(
  newPassword: string,
  otp?: string,
): Promise<{ ok: boolean; error?: string }> {
  const result = await apiFetch<ApiSuccessResponse>("/api/auth/password/set", {
    method: "POST",
    // With two-factor on, the authenticator code goes along.
    body: JSON.stringify(otp === undefined ? { newPassword } : { newPassword, otp }),
  })
  return result.ok ? { ok: true } : { ok: false, error: result.error.message }
}

/** The devices the person is signed in on, this one first. */
export async function listSessions(): Promise<
  { ok: true; sessions: SignedInDevice[] } | {
    ok: false
    error: string
    status?: number
    code?: string
  }
> {
  const result = await apiFetch<SignedInDevicesResponse>("/api/auth/sessions")
  if (!result.ok) {
    return {
      ok: false,
      error: result.error.message,
      status: result.status,
      code: result.error.reason,
    }
  }
  return { ok: true, sessions: result.data.sessions }
}

/** Signs one other device out. */
export async function endSession(sessionId: number): Promise<{ ok: boolean; error?: string }> {
  const result = await apiFetch<ApiSuccessResponse>(`/api/auth/sessions/${sessionId}`, {
    method: "DELETE",
  })
  if (!result.ok) return { ok: false, error: result.error.message }
  return { ok: true }
}

/** Signs out every device but this one. */
export async function endOtherSessions(): Promise<{ ok: boolean; error?: string }> {
  const result = await apiFetch<ApiSuccessResponse>("/api/auth/sessions/others", {
    method: "DELETE",
  })
  if (!result.ok) return { ok: false, error: result.error.message }
  return { ok: true }
}

/**
 * Starts turning two-factor on. The API asks for proof that it is the account's owner: the
 * password, or for an account without one, which sends none, a provider sign-in a moment ago.
 */
export async function totpConnectStart(password: string | undefined): Promise<
  | { ok: true; qrcode: string; secret: string }
  | { ok: false; error: string }
> {
  const result = await apiFetch<TotpConnectStartResponse>(
    "/api/auth/totp/connect/start",
    // `JSON.stringify` leaves out the password an account does not have.
    { method: "POST", body: JSON.stringify({ password }) },
  )
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  return { ok: true, qrcode: result.data.qrcode, secret: result.data.secret }
}

export async function totpConnectFinish(otp: string): Promise<{ ok: boolean; error?: string }> {
  const result = await apiFetch<ApiSuccessResponse>("/api/auth/totp/connect/finish", {
    method: "POST",
    body: JSON.stringify({ otp }),
  })
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  setUserMfa(UserMFAStatus.CONFIGURED)
  return { ok: true }
}

/**
 * Turns two-factor off. The API asks for proof that it is the account's owner: the password, or a
 * current authenticator code for an account that has no password.
 */
export async function totpDisconnect(
  proof: { password: string } | { otp: string },
): Promise<{ ok: boolean; error?: string }> {
  const result = await apiFetch<ApiSuccessResponse>("/api/auth/totp/disconnect", {
    method: "POST",
    body: JSON.stringify(proof),
  })
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  setUserMfa(UserMFAStatus.NOT_CONFIGURED)
  return { ok: true }
}

/** The groups that stop the signed-in person from deleting their account. */
export async function readAccountDeletionBlockers(): Promise<
  | { ok: true; blockers: AccountDeletionBlocker[] }
  | { ok: false; error: string }
> {
  const result = await apiFetch<AccountDeletionStatus>("/api/auth/account/deletion")
  if (!result.ok) return { ok: false, error: result.error.message }
  return { ok: true, blockers: result.data.blockers }
}

/**
 * Asks the server to delete the account, with the password and, when two-factor is on, a code.
 * On success the server has ended every session of this person, so the page is signed out too,
 * after `leave` has moved it to a page open to anyone: signed out on a page for signed-in people,
 * the app would send it to sign-in with that page as next.
 * `blocked` means groups stop it: {@link readAccountDeletionBlockers} names them.
 */
export async function deleteAccount(
  password: string | undefined,
  otp?: string,
  leave?: () => void,
): Promise<
  | { ok: true; deleteAfter: Date }
  | { ok: false; blocked: boolean; error: string }
> {
  const result = await apiFetch<{ deleteAfter: string }>("/api/auth/account/delete", {
    method: "POST",
    // `JSON.stringify` leaves out an undefined code, and the password an account does not have.
    body: JSON.stringify({ password, otp }),
  })
  if (!result.ok) {
    return { ok: false, blocked: result.status === 409, error: result.error.message }
  }
  leave?.()
  signOutChosen.value = true
  sessionState.value = { ...sessionState.value, user: null, isMfaRequired: false }
  return { ok: true, deleteAfter: new Date(result.data.deleteAfter) }
}

/** Records the signed-in user's new MFA status, so the profile page shows the right control. */
function setUserMfa(mfa: UserMFAStatus): void {
  const user = sessionState.value.user
  if (!user) return
  sessionState.value = { ...sessionState.value, user: { ...user, mfa } }
}
