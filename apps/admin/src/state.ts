import { signal } from "@preact/signals"
import { apiFetch } from "@spy4x/platform/api"
import { canOpenAdmin, type EmailStatus, type User } from "@domain/identity"
import type { AuthCredentials } from "@spy4x/preact-system/auth-form"
import type { AdminOperator } from "@ui/admin/user-screen.tsx"
import { type ErrorAnswer, errorText, translatedError } from "@ui/shell/message.ts"
import { adminText } from "./i18n.ts"
import type { BlogEditorState } from "./modules/blog/state.ts"
import type {
  CatalogCategoryEditorState,
  CatalogItemEditorState,
  CatalogSourceEditorState,
} from "./modules/catalog/state.ts"
import { type PaletteRecent, paletteRecent } from "@platform/palette-recent.ts"
import { browserStorage } from "@spy4x/platform/browser/storage"
import type { KeyValueStore } from "@spy4x/platform/universal/key-value-store"
import { REALTIME_USER_HEADER } from "@spy4x/realtime/operations"

/** Where a sign-out the server has not accepted yet is kept; the SPA keeps its own. */
const SIGN_OUT_OWED = `admin:sign-out-owed`

/** One answer of the API: the data, or its status and message. */
export type AdminApiResult<T> = Awaited<ReturnType<typeof apiFetch<T>>>

/** What the API answers (202) while the session still owes its one-time code. */
type PendingSecondFactor = { secondFactor: "Pending" }

/** One call to the API: a path on the app's own origin and its request. */
export type AdminFetch = <T>(path: string, init?: RequestInit) => Promise<AdminApiResult<T>>

/**
 * The session calls the admin app makes, plus {@link AdminApi.fetch} for every module's own. Injected,
 * so the store's tests need no network.
 */
export interface AdminApi {
  me(): Promise<AdminApiResult<User | PendingSecondFactor>>
  signIn(credentials: AuthCredentials): Promise<AdminApiResult<User | PendingSecondFactor>>
  oneTimeCode(otp: string): Promise<AdminApiResult<User>>
  /**
   * Ends the session. Naming `userId` makes the server refuse it with 401 when the cookie holds
   * another user's session.
   */
  signOut(userId?: number): Promise<AdminApiResult<unknown>>
  fetch: AdminFetch
}

/** A `POST` with `body` as JSON, or with no body. */
export const post = (body?: unknown): RequestInit => ({
  method: "POST",
  body: body === undefined ? undefined : JSON.stringify(body),
})

/**
 * One call to the API whose refusal says its `message` in the operator's language, translated by
 * its code through the `errors` catalog, so every module shows it as it is.
 */
export async function adminFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<AdminApiResult<T>> {
  const result = await apiFetch<T>(path, init)
  return result.ok ? result : { ...result, error: translatedError(adminText(), result.error) }
}

/** The calls to the API on the admin app's own origin, where the proxy sends `/api`. */
export const adminHttp: AdminApi = {
  me: () => adminFetch("/api/auth/me"),
  signIn: (credentials) => adminFetch("/api/auth/password/check", post(credentials)),
  oneTimeCode: (otp) => adminFetch("/api/auth/totp/check", post({ otp })),
  signOut: (userId) =>
    adminFetch("/api/auth/sign-out", {
      ...post(),
      headers: userId === undefined ? undefined : { [REALTIME_USER_HEADER]: String(userId) },
    }),
  fetch: adminFetch,
}

/**
 * What a refusal `readApiError` read says, in the operator's language; {@link adminFailure} for a
 * body that is not the API's.
 */
export function refusalText(refusal: ErrorAnswer | null): string {
  return refusal ? errorText(adminText(), refusal) : adminFailure()
}

/** The message when a call failed without one of its own, as when the network is down. */
export function adminFailure(): string {
  return adminText().t(`AdminApp.failure`)
}

/** Where the session stands: being read, signed out, owing its code, or signed in. */
export type AdminSessionStep = "loading" | "credentials" | "one-time-code" | "signed-in"

export interface AdminSessionState {
  step: AdminSessionStep
  /** The signed-in person, below operator too: the app then says they have no access. */
  user: User | null
  busy: boolean
  error: string | null
}

type AdminDraft =
  | { path: string; kind: `blog`; editor: BlogEditorState }
  | {
    path: string
    kind: `item`
    editor: Pick<CatalogItemEditorState, `id` | `createId` | `item` | `value` | `links`>
  }
  | { path: string; kind: `category`; editor: CatalogCategoryEditorState }
  | { path: string; kind: `source`; editor: CatalogSourceEditorState }

/** Only the mounted editor can supply an unsaved draft when the session expires. */
export interface AdminDraftRecovery {
  capture?: () => AdminDraft | undefined
  resume?: AdminDraft
}

/** The operator the person page needs: who they are and their role. */
export function operatorOf(user: User): AdminOperator {
  return { id: user.id, role: user.role }
}

/** Whether the signed-in person may use the app. The API decides on its own; this only says it. */
export function hasAdminAccess(user: User | null): boolean {
  return user !== null && canOpenAdmin(user.role)
}

/**
 * The display name of the signed-in operator: their name, else their address, as the product's
 * app shows a person with no name. "Operator" only for an account with neither.
 */
export function operatorName(user: User, email: string | null = null): string {
  return `${user.firstName} ${user.lastName}`.trim() || email || "Operator"
}

/** The signed-in operator's address, or `null` for an account without one or a failed read. */
export async function readOperatorEmail(request: AdminFetch): Promise<string | null> {
  const answer = await attempt(() => request<EmailStatus>(`/api/auth/email`))
  return answer.ok ? answer.data.email : null
}

/** The public demo's admin account (docs/demo.md): published on the sign-in page. */
export interface DemoAdminCredentials {
  email: string
  password: string
}

/** A private installation answers null. A failed read leaves the demo status unknown. */
export async function readDemoAdmin(
  request: AdminFetch,
): Promise<DemoAdminCredentials | null | undefined> {
  const answer = await attempt(() =>
    request<{ admin: DemoAdminCredentials | null }>(`/api/auth/demo`)
  )
  return answer.ok ? answer.data.admin : undefined
}

/** Only a demo installation needs the operator's email to identify its public account. */
export function isDemoAdmin(
  admin: DemoAdminCredentials | null | undefined,
  email: string | null,
): boolean | undefined {
  if (admin === null) return false
  if (!admin || !email) return undefined
  return email.toLowerCase() === admin.email.toLowerCase()
}

/** Runs `call`, turning a thrown error (the network is down) into a failed answer. */
export async function attempt<T>(
  call: () => Promise<AdminApiResult<T>>,
): Promise<AdminApiResult<T>> {
  try {
    return await call()
  } catch {
    return { ok: false, status: 0, error: { message: adminFailure() } } as AdminApiResult<T>
  }
}

/**
 * The admin app's session: being read, signed out, owing its code, or signed in. Every module
 * calls the API through {@link request}: a 401 from any call means the session is gone (it ended
 * or the operator was blocked), and the app goes back to the sign-in.
 *
 * @param api The session calls and every module's own.
 * @param recent The palette's recent picks and opened records on this device, forgotten whenever
 *   the page signs out, by choice or after a 401.
 * @param flags Where a sign-out the server has not accepted is kept until the next start sends
 *   it. The browser's storage, which never throws; tests pass their own.
 */
export function createAdminStore(
  api: AdminApi,
  recent: Pick<PaletteRecent, "forget"> = paletteRecent,
  flags: KeyValueStore = browserStorage(),
) {
  const session = signal<AdminSessionState>({
    step: "loading",
    user: null,
    busy: false,
    error: null,
  })

  let drafts: AdminDraftRecovery = {}
  let expired: { owner: number; draft: AdminDraft } | undefined

  function signedOut(error: string | null = null): void {
    drafts = {}
    recent.forget()
    session.value = { step: "credentials", user: null, busy: false, error }
  }

  function expire(started: AdminSessionState): void {
    if (started !== session.peek() || started.busy || !started.user) return
    const draft = drafts.capture?.()
    expired = draft && { owner: started.user.id, draft }
    signedOut(adminText().t(`AdminApp.signInExpired`))
  }

  /**
   * The owed sign-out: `undefined` when none is, `userId: undefined` when it names nobody (the
   * code step). A stored value of any other shape is still owed, unnamed, as in the SPA.
   */
  function owedSignOut(): { userId: number | undefined } | undefined {
    const stored = flags.getItem(SIGN_OUT_OWED)
    if (stored === null) return undefined
    try {
      const value: unknown = JSON.parse(stored)
      const userId = typeof value === `object` && value !== null && `userId` in value
        ? value.userId
        : undefined
      return { userId: Number.isSafeInteger(userId) ? userId as number : undefined }
    } catch (_notJson) {
      return { userId: undefined }
    }
  }

  /**
   * Sends the owed sign-out, if any, naming its user. Answers whether the page must stay signed
   * out: yes when the server ended the session or could not be reached (the flag stays then); no
   * when nothing was owed or the server refused it with 401 because the cookie is now another's.
   */
  async function settleOwedSignOut(): Promise<boolean> {
    const owed = owedSignOut()
    if (!owed) return false
    const result = await attempt(() => api.signOut(owed.userId))
    if (!result.ok && result.status !== 401) return true
    flags.removeItem(SIGN_OUT_OWED)
    return result.ok
  }

  /** Applies a sign-in answer: a user signs in, a 202 asks for the code. */
  function applySignIn(result: AdminApiResult<User | PendingSecondFactor>): void {
    if (!result.ok) {
      session.value = { ...session.value, busy: false, error: result.error.message }
      return
    }
    flags.removeItem(SIGN_OUT_OWED)
    if (result.status === 202) {
      session.value = { step: "one-time-code", user: null, busy: false, error: null }
      return
    }
    const user = result.data as User
    drafts = expired?.owner === user.id && hasAdminAccess(user) ? { resume: expired.draft } : {}
    expired = undefined
    session.value = { step: "signed-in", user, busy: false, error: null }
  }

  /** One call to the API for a module. A failed call answers its message; a 401 signs out. */
  const request: AdminFetch = async <T>(path: string, init?: RequestInit) => {
    const started = session.peek()
    const result = await attempt(() => api.fetch<T>(path, init))
    if (!result.ok && result.status === 401) expire(started)
    return result
  }

  return {
    session,
    request,
    /** Signs the app out after a 401 to a call that did not go through `request`. */
    get signedOut() {
      const started = session.peek()
      return () => expire(started)
    },
    get drafts() {
      return drafts
    },

    /** Sends an owed sign-out first, then reads the session the cookie holds, if any. */
    async start(): Promise<void> {
      if (await settleOwedSignOut()) return signedOut()
      const result = await attempt(() => api.me())
      if (result.ok) return applySignIn(result)
      if (result.status === 401) return signedOut()
      session.value = { step: "credentials", user: null, busy: false, error: result.error.message }
    },

    async signIn(credentials: AuthCredentials): Promise<void> {
      if (session.value.busy) return
      session.value = { ...session.value, busy: true, error: null }
      applySignIn(await attempt(() => api.signIn(credentials)))
    },

    async oneTimeCode(otp: string): Promise<void> {
      if (session.value.busy) return
      session.value = { ...session.value, busy: true, error: null }
      const result = await attempt(() => api.oneTimeCode(otp))
      if (result.ok) {
        applySignIn(result)
      } else if (result.status === 401) {
        signedOut(adminText().t(`AdminApp.signInExpired`))
      } else {
        session.value = { ...session.value, busy: false, error: result.error.message }
      }
    },

    /**
     * Ends the session. The page signs out even when the server cannot be reached or fails; the
     * sign-out is then owed, naming the operator, and the next start sends it before reading the
     * session, so a reload does not sign them back in. A 401 owes nothing: the cookie has no
     * session of theirs left to end. The palette forgets its recent picks and the users and
     * groups opened, so the next operator on the device sees none.
     */
    async signOut(): Promise<void> {
      session.value = { ...session.value, busy: true }
      expired = undefined
      // Forgotten before the call too, so a page closed while it runs keeps no picks.
      recent.forget()
      const userId = session.value.user?.id
      // Owed before the call, so a page closed while it runs still owes it.
      flags.setItem(SIGN_OUT_OWED, userId === undefined ? `1` : JSON.stringify({ userId }))
      const result = await attempt(() => api.signOut(userId))
      if (result.ok || result.status === 401) flags.removeItem(SIGN_OUT_OWED)
      signedOut()
    },
  }
}

export type AdminStore = ReturnType<typeof createAdminStore>
