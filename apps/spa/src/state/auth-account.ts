import {
  type AccountDeletionBlocker,
  type AccountDeletionStatus,
  type ApiSuccessResponse,
  type SignedInDevice,
  type SignedInDevicesResponse,
  type TotpConnectStartResponse,
  UserMFAStatus,
} from "@domain/identity"
import { languages } from "../i18n.ts"
import { apiFetch } from "./api.ts"
import { clearSession, currentSignIn, sessionState, signOutChosen } from "./session.ts"

/** `apiFetch`, with `null` for a request that never got an answer (the connection dropped). */
async function reach<T>(path: string, init?: RequestInit) {
  try {
    return await apiFetch<T>(path, init)
  } catch (_unreachable) {
    return null
  }
}

/** The failure of a request that got no answer, in the page's language. */
const unreachable = () => languages.translator.peek().t(`GroupInvitations.unreachable`)

/**
 * Changes the password; `signOutOthers` also ends every other session of the person. The change
 * revokes every API token of the person: `revokedTokens` says how many.
 */
export async function changePassword(
  password: string,
  newPassword: string,
  signOutOthers = true,
): Promise<{ ok: boolean; error?: string; revokedTokens?: number }> {
  const result = await reach<
    ApiSuccessResponse & { revokedTokens?: number }
  >(`/api/auth/password/change`, {
    method: `POST`,
    body: JSON.stringify({ password, newPassword, signOutOthers }),
  })
  if (!result) return { ok: false, error: unreachable() }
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
  const result = await reach<ApiSuccessResponse>(`/api/auth/password/set`, {
    method: `POST`,
    // With two-factor on, the authenticator code goes along.
    body: JSON.stringify(otp === undefined ? { newPassword } : { newPassword, otp }),
  })
  if (!result) return { ok: false, error: unreachable() }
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
  const result = await apiFetch<SignedInDevicesResponse>(`/api/auth/sessions`)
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
  const result = await reach<ApiSuccessResponse>(`/api/auth/sessions/${sessionId}`, {
    method: `DELETE`,
  })
  if (!result) return { ok: false, error: unreachable() }
  if (!result.ok) return { ok: false, error: result.error.message }
  return { ok: true }
}

/** Signs out every device but this one. */
export async function endOtherSessions(): Promise<{ ok: boolean; error?: string }> {
  const result = await reach<ApiSuccessResponse>(`/api/auth/sessions/others`, {
    method: `DELETE`,
  })
  if (!result) return { ok: false, error: unreachable() }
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
  const result = await reach<TotpConnectStartResponse>(
    `/api/auth/totp/connect/start`,
    // `JSON.stringify` leaves out the password an account does not have.
    { method: `POST`, body: JSON.stringify({ password }) },
  )
  if (!result) return { ok: false, error: unreachable() }
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  return { ok: true, qrcode: result.data.qrcode, secret: result.data.secret }
}

/** Only the screen that finished enrolment receives the one-time list. */
export async function totpConnectFinish(otp: string): Promise<
  { ok: true; recoveryCodes: string[] } | { ok: false; error?: string }
> {
  const signIn = currentSignIn()
  const result = await reach<{ recoveryCodes: string[] }>(`/api/auth/totp/connect/finish`, {
    method: `POST`,
    body: JSON.stringify({ otp }),
  })
  if (!result) return { ok: false, error: unreachable() }
  if (!result.ok) {
    return { ok: false, error: result.error.message }
  }
  if (currentSignIn() !== signIn) return { ok: false }
  setUserMfa(UserMFAStatus.CONFIGURED)
  return { ok: true, recoveryCodes: result.data.recoveryCodes }
}

/**
 * Turns two-factor off with a password or a current authenticator code. For a passwordless
 * account, send `{}` to let the API verify a passkey sign-in on this session less than five
 * minutes ago.
 */
export async function totpDisconnect(
  proof: { password: string } | { otp: string } | Record<string, never>,
): Promise<{ ok: boolean; error?: string }> {
  const result = await reach<ApiSuccessResponse>(`/api/auth/totp/disconnect`, {
    method: `POST`,
    body: JSON.stringify(proof),
  })
  if (!result) return { ok: false, error: unreachable() }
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
  const result = await reach<AccountDeletionStatus>(`/api/auth/account/deletion`)
  if (!result) return { ok: false, error: unreachable() }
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
  const result = await reach<{ deleteAfter: string }>(`/api/auth/account/delete`, {
    method: `POST`,
    // `JSON.stringify` leaves out an undefined code, and the password an account does not have.
    body: JSON.stringify({ password, otp }),
  })
  if (!result) return { ok: false, blocked: false, error: unreachable() }
  if (!result.ok) {
    return { ok: false, blocked: result.status === 409, error: result.error.message }
  }
  leave?.()
  signOutChosen.value = true
  clearSession()
  return { ok: true, deleteAfter: new Date(result.data.deleteAfter) }
}

/** Records the signed-in user's new MFA status, so the profile page shows the right control. */
function setUserMfa(mfa: UserMFAStatus): void {
  const user = sessionState.value.user
  if (!user) return
  sessionState.value = { ...sessionState.value, user: { ...user, mfa } }
}
