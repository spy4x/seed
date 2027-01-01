import type {
  ApiSuccessResponse,
  AuthRecoveryCode,
  ExistingAccountAnswer,
  InvitationMark,
  SignUpAccountExistsResponse,
  SignUpGuestTakenResponse,
  User,
  WaitingPasswordSignUp,
  WaitingPasswordSignUpResponse,
} from "@domain/identity"
import {
  getPasskey,
  type PasskeyBrowser,
  signalUnknownPasskey,
} from "@spy4x/platform/browser/passkey"
import { HONEYPOT_FIELD_NAME } from "@spy4x/platform/universal/honeypot"
import type { ErrorAnswer } from "@ui/shell/message.ts"
import { languages } from "../i18n.ts"
import { track } from "../analytics.ts"
import { apiFetch } from "./api.ts"
import { asUser } from "./realtime-call.ts"
import { spendBotCheck } from "./bot-check.ts"
import {
  forgetOwedSignOut,
  type OwedSignOutOutcome,
  oweSignOut,
  settleOwedSignOut,
  useFlagStorage,
  watchOwedSignOut,
} from "./auth-owed-sign-out.ts"
import {
  clearSession,
  type PendingSecondFactor,
  replaceSignIn,
  type SessionState,
  sessionState,
  type SessionUser,
  signOutChosen,
} from "./session.ts"
import { referralField } from "./referral.ts"

export { type OwedSignOutOutcome, settleOwedSignOut, useFlagStorage, watchOwedSignOut }
export {
  cancelReset,
  cancelSignInCode,
  type CodeRequestAnswer,
  type CodeStepAnswer,
  readWaitingReset,
  readWaitingSignInCode,
  requestPasswordReset,
  requestSignInCode,
  resendResetCode,
  resendSignInCode,
  type ResetCodeVerifyAnswer,
  resetPassword,
  type ResetPasswordAnswer,
  type SignInCodeVerifyAnswer,
  verifyResetCode,
  verifySignInCode,
} from "./auth-codes.ts"
export {
  changePassword,
  deleteAccount,
  endOtherSessions,
  endSession,
  listSessions,
  readAccountDeletionBlockers,
  setPassword,
  totpConnectFinish,
  totpConnectStart,
  totpDisconnect,
} from "./auth-account.ts"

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
  if (owed !== `none` && owed !== `refused`) {
    signOutChosen.value = true
    replaceSignIn({
      ...sessionState.value,
      isReady: true,
      user: null,
      viewAs: undefined,
      isMfaRequired: false,
    })
    return
  }
  type Profile = User & Pick<SessionState, "viewAs">
  const me = await apiFetch<Profile | PendingSecondFactor>(`/api/auth/me`).catch(() => null)
  const isMfaRequired = me?.status === 202
  // A 401 or pending second factor rules out recall. An unreachable server, a proxy error
  // or a 2xx without a profile says nothing about the session.
  const profile = me?.ok && me.status === 200 ? me.data as Profile | null : null
  const confirmed = typeof profile?.id === "number"
  let person: Profile | null = confirmed ? profile : null
  if (!person && !isMfaRequired && me?.status !== 401) person = recall?.() ?? null
  // Earlier versions may have remembered the whole response, including the operator.
  const user = person && { ...person }
  if (user) delete user.viewAs
  replaceSignIn({
    ...sessionState.value,
    user,
    viewAs: confirmed ? profile.viewAs : undefined,
    isMfaRequired,
    isReady: true,
  })
}

async function handleAuthResponse(
  result: Awaited<ReturnType<typeof apiFetch<SessionUser | PendingSecondFactor>>>,
): Promise<
  { ok: boolean; mfaRequired: boolean; error?: string; refusal?: ErrorAnswer } & InvitationMark
> {
  if (!result.ok) {
    return {
      ok: false,
      mfaRequired: false,
      error: result.error.message,
      refusal: result.error,
    }
  }
  const mfaRequired = result.status === 202
  // The mark is about this sign-up, not the person, so the kept profile leaves it out.
  const { invitationAccepted, ...user } = (result.data ?? {}) as User & InvitationMark
  forgetOwedSignOut()
  replaceSignIn({
    ...sessionState.value,
    viewAs: undefined,
    user: mfaRequired || !result.data ? null : user,
    isMfaRequired: mfaRequired,
    isReady: true,
  })
  return { ok: true, mfaRequired, invitationAccepted }
}

/** Signs in with an e-mail address, or the username of an account made before addresses. */
export async function signIn(login: string, password: string): Promise<{
  ok: boolean
  mfaRequired: boolean
  error?: string
  refusal?: ErrorAnswer
  /** The request never reached the API, such as with the network off. */
  offline?: boolean
}> {
  let result
  try {
    result = await apiFetch<SessionUser | PendingSecondFactor>(`/api/auth/password/check`, {
      method: `POST`,
      body: JSON.stringify({ login, password }),
    })
  } catch (_unreachable) {
    return { ok: false, mfaRequired: false, offline: true }
  }
  return handleAuthResponse(result)
}

/** How a passkey sign-in ended, as the sign-in page and the proof dialogs tell it. */
export type PasskeySignInAnswer =
  | { ok: true; mfaRequired: boolean }
  /** The person closed the device's dialog, or the request was aborted: nothing to say. */
  | { ok: false; cancelled: true }
  /**
   * It failed. `picked` says whether the device gave a passkey and the server refused it; before
   * that, the server's options or the device itself failed. `offline` when a request never
   * reached the API.
   */
  | {
    ok: false
    cancelled: false
    picked: boolean
    error: string
    refusal?: ErrorAnswer
    offline?: boolean
  }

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
  const base = confirm ? `/api/auth/passkeys/confirm` : `/api/auth/passkeys/sign-in`
  let options
  try {
    options = await apiFetch<Parameters<typeof getPasskey>[0]>(`${base}/options`, {
      method: `POST`,
      signal,
    })
  } catch (_unreachable) {
    // An aborted request was given up on purpose: nothing to say.
    return signal?.aborted
      ? { ok: false, cancelled: true }
      : { ok: false, cancelled: false, picked: false, error: ``, offline: true }
  }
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
    return { ok: false, cancelled: false, picked: false, error: `` }
  }
  if (!credential) return { ok: false, cancelled: true }
  let result
  try {
    result = await apiFetch<SessionUser | PendingSecondFactor>(base, {
      method: `POST`,
      body: JSON.stringify(credential),
    })
  } catch (_unreachable) {
    return { ok: false, cancelled: false, picked: true, error: ``, offline: true }
  }
  if (!result.ok && result.status === 404 && options.data.rpId) {
    await signalUnknownPasskey(options.data.rpId, credential.id, browser)
  }
  const answer = await handleAuthResponse(result)
  if (!answer.ok) {
    return {
      ok: false,
      cancelled: false,
      picked: true,
      error: answer.error ?? ``,
      refusal: answer.refusal,
    }
  }
  return { ok: true, mfaRequired: answer.mfaRequired }
}

/**
 * Answers "Create a new account" after a provider sign-in nobody here was known by: the server
 * creates the account the provider vouched for and signs it in. `invitation` is the token of the
 * invitation link the person came from (`invitationTokenOf`); `invitationAccepted` says that the
 * account joined its group.
 */
export async function confirmProviderSignUp(
  invitation: string | null = null,
): Promise<{ ok: boolean; mfaRequired: boolean; error?: string } & InvitationMark> {
  const fields = invitationField(invitation)
  const result = await apiFetch<SessionUser | PendingSecondFactor>(`/api/auth/sign-up/confirm`, {
    method: `POST`,
    ...(Object.keys(fields).length === 0 ? {} : { body: JSON.stringify(fields) }),
  })
  const signedUp = await handleAuthResponse(result)
  if (signedUp.ok) track(`signed-up`)
  return signedUp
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
 * to make the account, and an `open` one accepts it while its free plan allows nothing, else
 * ignores it. With it goes the kept `referral` code, if any.
 */
function invitationField(invitation: string | null): { invitation?: string; referral?: string } {
  return { ...(invitation === null ? {} : { invitation }), ...referralField() }
}

/** The answer of a call that never reached the API, such as with the network off. */
const UNREACHED: Extract<SignUpStepAnswer, { ok: false }> = { ok: false, offline: true }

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
    const result = await apiFetch<ApiSuccessResponse>(`/api/auth/password/sign-up`, {
      method: `POST`,
      // The code mail is written in the language the page shows now.
      body: JSON.stringify({
        email,
        password,
        language: languages.translator.peek().language,
        [HONEYPOT_FIELD_NAME]: honeypot,
        ...spendBotCheck(),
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
 * Reads the sign-up that waits for its code: `pending` is `null` when none does. A failed read says
 * nothing about the sign-up, so the page offers to read it again.
 */
export async function readWaitingSignUp(): Promise<
  { ok: true; pending: WaitingPasswordSignUp | null } | Extract<SignUpStepAnswer, { ok: false }>
> {
  try {
    const result = await apiFetch<WaitingPasswordSignUpResponse>(`/api/auth/password/sign-up`)
    return result.ok
      ? { ok: true, pending: result.data.pending }
      : { ok: false, error: result.error.message, refusal: result.error }
  } catch (_unreachable) {
    return UNREACHED
  }
}

/** What the right code, or a wrong one, did to the waiting sign-up. */
export type SignUpVerifyAnswer =
  | Extract<SignUpStepAnswer, { ok: false }>
  /** Signed in; `invitationAccepted` when the new account joined its invitation's group. */
  | ({ ok: true } & InvitationMark)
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
      `/api/auth/password/sign-up/verify`,
      { method: `POST`, body: JSON.stringify({ code, ...invitationField(invitation) }) },
    )
  } catch (_unreachable) {
    return UNREACHED
  }
  if (result.ok && `accountExists` in result.data) {
    return { ok: false, accountExists: result.data.accountExists }
  }
  if (result.ok && `guestTaken` in result.data) return { ok: false, guestTaken: true }
  if (!result.ok && result.status === 410) return { ok: false, expired: true }
  const signedIn = await handleAuthResponse(
    result as Awaited<ReturnType<typeof apiFetch<SessionUser | PendingSecondFactor>>>,
  )
  if (signedIn.ok) track(`signed-up`)
  return signedIn.ok
    ? { ok: true, invitationAccepted: signedIn.invitationAccepted }
    : { ok: false, error: signedIn.error }
}

/** Asks for a new code for the waiting sign-up. */
export async function resendSignUpCode(): Promise<SignUpStepAnswer> {
  try {
    const result = await apiFetch<ApiSuccessResponse>(`/api/auth/password/sign-up/resend`, {
      method: `POST`,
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
  await apiFetch<ApiSuccessResponse>(`/api/auth/password/sign-up/cancel`, { method: `POST` })
    .catch(() => {})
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

const leaving = new WeakSet<NonNullable<SessionState["viewAs"]>>()

/**
 * Only end the current support view once the server confirms it is gone. `onLeft` runs just before
 * the session is cleared, so a page can move away while the sign-in gate still sees a session.
 */
export async function leaveSupportView(onLeft?: () => void): Promise<boolean> {
  const { user, viewAs } = sessionState.value
  if (!user || !viewAs || leaving.has(viewAs)) return false
  leaving.add(viewAs)
  try {
    // Bind explicitly so a late 401 cannot sign out a replacement before we check the view.
    const result = await apiFetch<ApiSuccessResponse>(`/api/auth/sign-out`, {
      method: `POST`,
      headers: asUser(user.id),
    })
    if (result.ok ? result.data?.success !== true : result.status !== 401) return false
  } catch (_unreachable) {
    return false
  } finally {
    leaving.delete(viewAs)
  }
  const current = sessionState.value
  if (current.user?.id !== user.id || current.viewAs !== viewAs) return false
  signOutChosen.value = true
  onLeft?.()
  clearSession()
  return true
}

export async function signOut(): Promise<void> {
  void dropPushSubscription()
  // Read before the page forgets its user: the owed sign-out names it.
  const userId = sessionState.value.user?.id
  try {
    const result = await apiFetch<ApiSuccessResponse>(`/api/auth/sign-out`, { method: `POST` })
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
  clearSession()
}

/** Both proofs complete the same pending sign-in. Only the request shape differs. */
export async function checkTotp(
  proof: string | AuthRecoveryCode,
): Promise<{ ok: boolean; error?: string; refusal?: ErrorAnswer; offline?: boolean }> {
  let result
  try {
    const otp = typeof proof === `string`
    result = await apiFetch<SessionUser>(otp ? `/api/auth/totp/check` : `/api/auth/totp/recover`, {
      method: `POST`,
      body: JSON.stringify(otp ? { otp: proof } : proof),
    })
  } catch (_unreachable) {
    return { ok: false, offline: true }
  }
  if (!result.ok) {
    return { ok: false, error: result.error.message, refusal: result.error }
  }
  forgetOwedSignOut()
  replaceSignIn({
    ...sessionState.value,
    user: result.data,
    viewAs: undefined,
    isMfaRequired: false,
  })
  return { ok: true }
}
