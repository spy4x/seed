import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import type { BlogUploadToken, BlogUploadTokenCreateResponse } from "@domain/blog"
import type {
  UploadTokenConfirmState,
  UploadTokenFormErrors,
  UploadTokenFormValues,
} from "@ui/admin/blog-upload-tokens.tsx"
import { fieldTexts } from "@ui/shell/message.ts"
import { type AdminFetch, attempt, post, readDemoAdmin, readOperatorEmail } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const PATH = `/api/admin/blog/upload-tokens`

/** The list page: the live tokens, or `null` before the first answer. */
export interface UploadTokenListState {
  tokens: BlogUploadToken[] | null
  pending: boolean
  error: string | null
}

const NO_CONFIRM: UploadTokenConfirmState = { target: null, error: null, pending: false }
const NO_ERRORS: UploadTokenFormErrors = { name: null, password: null, form: null }
const EMPTY_FORM: UploadTokenFormValues = { name: ``, expiresInDays: 90, password: `` }

/**
 * The state of the blog upload tokens pages (docs/blog.md, "The upload token"): the list, the
 * revoke dialog, the create form and the secret it answers once. The secret lives only here, is
 * dropped on Done and when the create page opens again, and never reaches the address or a toast.
 */
export function createUploadTokensState(request: AdminFetch, toasts: ToastStore) {
  const list = signal<UploadTokenListState>({ tokens: null, pending: false, error: null })
  /** Whether the operator is the public demo's admin, whom the API refuses both actions; `null` until known. */
  const demo = signal<boolean | null>(null)
  const confirm = signal<UploadTokenConfirmState>(NO_CONFIRM)
  const values = signal<UploadTokenFormValues>(EMPTY_FORM)
  const errors = signal<UploadTokenFormErrors>(NO_ERRORS)
  const creating = signal(false)
  const created = signal<BlogUploadTokenCreateResponse | null>(null)

  const state = {
    list,
    demo,
    confirm,
    values,
    errors,
    creating,
    created,

    async load(): Promise<void> {
      list.value = { ...list.value, pending: true, error: null }
      const result = await attempt(() => request<{ tokens: BlogUploadToken[] }>(PATH))
      list.value = result.ok
        ? { tokens: result.data.tokens, pending: false, error: null }
        : { ...list.value, pending: false, error: result.error.message }
    },

    /**
     * Learns once whether the operator is the public demo's admin: the demo publishes its
     * address (`GET /api/auth/demo`), compared with the operator's own. Outside the demo, or when
     * either read fails, the actions show and the API's refusal says the rest.
     */
    async readDemo(): Promise<void> {
      if (demo.value !== null) return
      const admin = await readDemoAdmin(request)
      if (!admin) {
        demo.value = false
        return
      }
      const email = await readOperatorEmail(request)
      demo.value = email !== null && email.toLowerCase() === admin.email.toLowerCase()
    },

    ask(target: BlogUploadToken): void {
      confirm.value = { target, error: null, pending: false }
    },

    closeConfirm(): void {
      if (confirm.value.pending) return
      confirm.value = NO_CONFIRM
    },

    /**
     * Revokes the confirmed token. On success the dialog closes, a toast names the token and the
     * list is read again. A token another operator revoked, or that expired, answers
     * `TOKEN_NOT_FOUND`: the dialog says so and the list is read again behind it.
     */
    async confirmRevoke(): Promise<void> {
      const { target, pending } = confirm.value
      if (!target || pending) return
      confirm.value = { target, error: null, pending: true }
      const result = await attempt(() =>
        request<null>(`${PATH}/${target.id}`, { method: `DELETE` })
      )
      if (!result.ok) {
        confirm.value = { target, error: result.error.message, pending: false }
        if (result.error.reason === `TOKEN_NOT_FOUND`) await state.load()
        return
      }
      confirm.value = NO_CONFIRM
      toasts.success({
        body: adminText().t(`AdminApiTokens.tokenRevoked`, { token: target.name }),
        dataE2E: `admin-upload-tokens-toast`,
      })
      await state.load()
    },

    /** Opens the create page empty, forgetting any secret shown before. */
    startCreate(): void {
      values.value = EMPTY_FORM
      errors.value = NO_ERRORS
      created.value = null
    },

    setValue<K extends keyof UploadTokenFormValues>(field: K, value: UploadTokenFormValues[K]) {
      values.value = { ...values.value, [field]: value }
    },

    /**
     * Sends the create. An empty name or password is named before anything is sent. A refused
     * field shows under that field; a wrong password under the password; anything else (too many
     * wrong passwords, the demo, the network) under the form.
     */
    async create(): Promise<void> {
      if (creating.value) return
      const t = adminText()
      const { name, expiresInDays, password } = values.value
      const required = t.t(`Field.required`)
      const missing = {
        name: name.trim() === `` ? required : null,
        password: password === `` ? required : null,
        form: null,
      }
      if (missing.name || missing.password) {
        errors.value = missing
        return
      }
      errors.value = NO_ERRORS
      creating.value = true
      const result = await attempt(() =>
        request<BlogUploadTokenCreateResponse>(PATH, post({ name, expiresInDays, password }))
      )
      creating.value = false
      if (result.ok) {
        values.value = EMPTY_FORM
        created.value = result.data
        return
      }
      const fields = fieldTexts(t, result.error.fields)
      const wrongPassword = result.error.reason === `PASSWORD_INVALID`
      const nameError = fields.name ?? null
      const passwordError = fields.password ?? (wrongPassword ? result.error.message : null)
      errors.value = {
        name: nameError,
        password: passwordError,
        form: nameError || passwordError ? null : result.error.message,
      }
      // A wrong password is typed again from empty.
      if (wrongPassword) values.value = { ...values.value, password: `` }
    },

    /** Done after the secret: it is forgotten for good. */
    dismissSecret(): void {
      created.value = null
    },
  }
  return state
}

export type UploadTokensState = ReturnType<typeof createUploadTokensState>
