import { batch, signal } from "@preact/signals"
import {
  ApiTokenError,
  type AppCredentials,
  type AppCredentialsCreateRequest,
  type AppCredentialsCreateResponse,
  type AppCredentialsListResponse,
  parseAppCredentialsCreateRequest,
} from "@domain/api-tokens"
import { APP_CREDENTIALS_MESSAGES } from "@ui/app-credentials.tsx"
import type { AppNewFormErrors, AppNewFormValues } from "@ui/app-new-screen.tsx"
import type { Message } from "@ui/message.ts"
import { ReadRefused } from "@spy4x/realtime/read-cache"
import { apiFetch } from "./api.ts"
import { type ApiTokensResult, call } from "./api-tokens.ts"
import { failureMessage, refusedField } from "../i18n.ts"
import { type LocalReads, noLocalReads } from "../modules.ts"
import { READ_KEYS } from "./read-keys.ts"

/** What the store calls. Injected so tests need no network. */
export interface AppCredentialsDependencies {
  list(): Promise<ApiTokensResult<AppCredentialsListResponse>>
  create(
    request: AppCredentialsCreateRequest,
  ): Promise<ApiTokensResult<AppCredentialsCreateResponse>>
  remove(id: string): Promise<ApiTokensResult<unknown>>
}

/** The calls to `/api/app-credentials`, the session's own routes. */
export const appCredentialsHttp: AppCredentialsDependencies = {
  list: () => call(apiFetch<AppCredentialsListResponse>(`/api/app-credentials`, {})),
  create: (request) =>
    call(
      apiFetch<AppCredentialsCreateResponse>(`/api/app-credentials`, {
        method: `POST`,
        body: JSON.stringify(request),
      }),
    ),
  remove: (id) =>
    call(apiFetch(`/api/app-credentials/${encodeURIComponent(id)}`, { method: `DELETE` })),
}

const EMPTY_FORM: AppNewFormValues = { name: ``, redirectUri: ``, password: `` }

/** What a refused call says: the API's reason in the person's language, else `fallback`. */
function refusalMessage(
  result: Extract<ApiTokensResult<unknown>, { ok: false }>,
  fallback: Message,
): Message {
  if (result.code === `TOO_MANY_CREDENTIALS`) return APP_CREDENTIALS_MESSAGES.limit
  if (result.refusal) return { error: result.refusal }
  return result.error ? { text: result.error } : fallback
}

/** `redirectUri` checked as the API checks it: what to say under the field, or `null`. */
function redirectError(values: AppNewFormValues): Message | null {
  if (values.redirectUri.trim() === ``) return APP_CREDENTIALS_MESSAGES.redirectMissing
  return parsed({ ...values, name: `-`, password: `-` }, `redirectUri`)
}

/** What the API's own check says of `field`, or `null` when `values` pass. */
function parsed(values: AppNewFormValues, field: `name` | `redirectUri`): Message | null {
  try {
    parseAppCredentialsCreateRequest(values)
    return null
  } catch (error) {
    if (!(error instanceof ApiTokenError)) throw error
    return error.fields?.[field]?.code === `httpsUrl`
      ? APP_CREDENTIALS_MESSAGES.redirectInvalid
      : refusedField(error, field)
  }
}

/**
 * The Client IDs a person created for apps: the list and delete for the profile, the form for
 * `/apps/new`, what is in flight and what failed. A new Client secret is only ever returned by
 * `create`: no signal, saved copy or log holds it.
 */
export function createAppCredentialsStore(
  dependencies: AppCredentialsDependencies,
  device: LocalReads = noLocalReads,
) {
  const credentials = signal<readonly AppCredentials[] | null>(null)
  const values = signal<AppNewFormValues>(EMPTY_FORM)
  const errors = signal<AppNewFormErrors & { list: Message | null }>({
    list: null,
    name: null,
    redirectUri: null,
    password: null,
    form: null,
  })
  const creating = signal(false)
  /** The credentials being deleted. */
  const deletingId = signal<string | null>(null)
  /** When the device's copy was taken, while it is what shows; `null` for the server's answer. */
  const savedAt = signal<number | null>(null)
  let reads = 0

  /**
   * Reads the list again; a refusal shows above the list and keeps the old one. When the server
   * is unreachable the device's copy answers, marked with its time.
   */
  async function load(): Promise<void> {
    const read = ++reads
    const show = (list: readonly AppCredentials[], copyTakenAt: number | null) => {
      credentials.value = list
      savedAt.value = copyTakenAt
    }
    try {
      const answer = await device.through(
        READ_KEYS.appCredentials,
        async () => {
          const result = await dependencies.list()
          if (!result.ok) throw new ReadRefused(result.error, result.status ?? 0, result.code)
          return result.data.credentials
        },
        (copy) => {
          if (read !== reads) return false
          if (copy && credentials.value !== null) return false
          if (copy) return show(copy.value, copy.savedAt)
          credentials.value = null
          savedAt.value = null
        },
      )
      if (read !== reads) return
      show(answer.value, answer.fresh ? null : answer.savedAt)
      errors.value = { ...errors.value, list: null }
    } catch (cause) {
      if (read !== reads) return
      errors.value = {
        ...errors.value,
        list: failureMessage(cause, APP_CREDENTIALS_MESSAGES.failed),
      }
    }
  }

  return {
    credentials,
    values,
    errors,
    creating,
    deletingId,
    savedAt,
    load,

    setValue<K extends keyof AppNewFormValues>(field: K, value: AppNewFormValues[K]): void {
      values.value = { ...values.value, [field]: value }
    },

    /**
     * Checks the form, then creates the credentials and returns them with their secret, which the
     * caller alone holds. `null` when nothing came back: the form then says why, without the
     * password. A failed create reads the list again, because an answer lost on the way back may
     * have created a pair.
     */
    async create(): Promise<AppCredentialsCreateResponse | null> {
      if (creating.value) return null
      const form = values.value
      const wrong: AppNewFormErrors = {
        name: form.name.trim() === ``
          ? APP_CREDENTIALS_MESSAGES.nameMissing
          : parsed({ ...form, redirectUri: `https://app.example.com`, password: `-` }, `name`),
        redirectUri: redirectError(form),
        password: form.password === `` ? APP_CREDENTIALS_MESSAGES.passwordMissing : null,
        form: null,
      }
      errors.value = { ...errors.value, ...wrong }
      if (wrong.name || wrong.redirectUri || wrong.password) return null

      creating.value = true
      const failed: AppNewFormErrors = { name: null, redirectUri: null, password: null, form: null }
      try {
        const result = await dependencies.create(parseAppCredentialsCreateRequest(form))
        if (result.ok) {
          values.value = EMPTY_FORM
          return result.data
        }
        // A proxy's own 502 or 504 is no refusal: the API behind it may have answered.
        const message = result.code || (result.status ?? 0) < 502
          ? refusalMessage(result, APP_CREDENTIALS_MESSAGES.createFailed)
          : APP_CREDENTIALS_MESSAGES.answerLost
        failed[result.code === `PASSWORD_INVALID` ? `password` : `form`] = message
      } catch {
        // The connection broke or the time ran out, perhaps after the API created them.
        failed.form = APP_CREDENTIALS_MESSAGES.answerLost
      } finally {
        creating.value = false
      }
      values.value = { ...values.value, password: `` }
      errors.value = { ...errors.value, ...failed }
      await load()
      return null
    },

    /**
     * Deletes one set, then reads the list again. `true` when it was deleted. The row leaves in the
     * update that ends the delete, so the page can move focus to the next one.
     */
    async remove(id: string): Promise<boolean> {
      if (deletingId.value !== null) return false
      errors.value = { ...errors.value, list: null }
      deletingId.value = id
      let failed: Message | null = null
      try {
        const result = await dependencies.remove(id)
        if (!result.ok) failed = refusalMessage(result, APP_CREDENTIALS_MESSAGES.failed)
      } catch (cause) {
        failed = failureMessage(cause, APP_CREDENTIALS_MESSAGES.failed)
      }
      await load()
      batch(() => {
        if (failed) errors.value = { ...errors.value, list: failed }
        else credentials.value = credentials.value?.filter((one) => one.id !== id) ?? null
        deletingId.value = null
      })
      return failed === null
    },
  }
}

export type AppCredentialsStore = ReturnType<typeof createAppCredentialsStore>
