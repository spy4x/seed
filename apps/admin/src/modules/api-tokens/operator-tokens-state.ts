import { signal } from "@preact/signals"
import type { ToastStore } from "@spy4x/preact-signals/toast"
import { ApiTokenAccess } from "@domain/api-tokens"
import { UserRole } from "@domain/identity"
import type { OperatorToken, OperatorTokenCreateResponse } from "@domain/operator-tokens"
import type {
  OperatorTokenConfirmState,
  OperatorTokenFormErrors,
  OperatorTokenFormValues,
} from "@ui/admin/operator-tokens.tsx"
import { fieldTexts } from "@ui/shell/message.ts"
import { type AdminFetch, attempt, post, readDemoAdmin, readOperatorEmail } from "../../state.ts"
import { adminText } from "../../i18n.ts"

const PATH = `/api/admin/operator-tokens`

/** The list page: the live tokens, or `null` before the first answer. */
export interface OperatorTokenListState {
  tokens: OperatorToken[] | null
  pending: boolean
  error: string | null
}

const NO_CONFIRM: OperatorTokenConfirmState = { target: null, error: null, pending: false }
const NO_ERRORS: OperatorTokenFormErrors = { name: null, role: null, password: null, form: null }
/** Read-only, the lowest role and the upload tokens' 90 days: the least a new token can do. */
const EMPTY_FORM: OperatorTokenFormValues = {
  name: ``,
  role: UserRole.OPERATOR,
  access: ApiTokenAccess.READ,
  expiresInDays: 90,
  password: ``,
}

/**
 * The state of the operator tokens pages (docs/operator-access.md, "Operator tokens"): the list,
 * the revoke dialog, the create form and the secret it answers once. The secret lives only here,
 * is dropped on Done and when the create page opens again, and never reaches the address or a
 * toast.
 */
export function createOperatorTokensState(request: AdminFetch, toasts: ToastStore) {
  const list = signal<OperatorTokenListState>({ tokens: null, pending: false, error: null })
  /** Whether the operator is the public demo's admin, whom the API refuses both actions; `null` until known. */
  const demo = signal<boolean | null>(null)
  const confirm = signal<OperatorTokenConfirmState>(NO_CONFIRM)
  const values = signal<OperatorTokenFormValues>(EMPTY_FORM)
  const errors = signal<OperatorTokenFormErrors>(NO_ERRORS)
  const creating = signal(false)
  const created = signal<OperatorTokenCreateResponse | null>(null)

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
      const result = await attempt(() => request<{ tokens: OperatorToken[] }>(PATH))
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

    ask(target: OperatorToken): void {
      confirm.value = { target, error: null, pending: false }
    },

    closeConfirm(): void {
      if (confirm.value.pending) return
      confirm.value = NO_CONFIRM
    },

    /**
     * Revokes the confirmed token. On success the dialog closes, a toast names the token and the
     * list is read again. A token that expired or another operator revoked answers
     * `TOKEN_NOT_FOUND` or `TOKEN_ALREADY_REVOKED`: the dialog says so and the list is read again
     * behind it.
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
        const gone = result.error.reason === `TOKEN_NOT_FOUND` ||
          result.error.reason === `TOKEN_ALREADY_REVOKED`
        if (gone) await state.load()
        return
      }
      confirm.value = NO_CONFIRM
      toasts.success({
        body: adminText().t(`AdminApiTokens.tokenRevoked`, { token: target.name }),
        dataE2E: `admin-operator-tokens-toast`,
      })
      await state.load()
    },

    /** Opens the create page empty, forgetting any secret shown before. */
    startCreate(): void {
      values.value = EMPTY_FORM
      errors.value = NO_ERRORS
      created.value = null
    },

    setValue<K extends keyof OperatorTokenFormValues>(field: K, value: OperatorTokenFormValues[K]) {
      values.value = { ...values.value, [field]: value }
    },

    /**
     * Sends the create. An empty name or password is named before anything is sent. A refused
     * field shows under that field; a wrong password under the password; a role above the
     * operator's own (it dropped since the page opened) under the role; anything else (too many
     * wrong passwords, the demo, the network) under the form.
     */
    async create(): Promise<void> {
      if (creating.value) return
      const t = adminText()
      const { name, password } = values.value
      const required = t.t(`Field.required`)
      const missing = {
        name: name.trim() === `` ? required : null,
        role: null,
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
        request<OperatorTokenCreateResponse>(PATH, post(values.value))
      )
      creating.value = false
      if (result.ok) {
        values.value = EMPTY_FORM
        created.value = result.data
        return
      }
      const fields = fieldTexts(t, result.error.fields)
      const { reason, message } = result.error
      const wrongPassword = reason === `PASSWORD_INVALID`
      const field = {
        name: fields.name ?? null,
        role: fields.role ?? (reason === `ROLE_TOO_HIGH` ? message : null),
        password: fields.password ?? (wrongPassword ? message : null),
      }
      errors.value = {
        ...field,
        form: field.name || field.role || field.password ? null : message,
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

export type OperatorTokensState = ReturnType<typeof createOperatorTokensState>
