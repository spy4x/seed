import type { JSX } from "preact"
import {
  BLOG_UPLOAD_TOKEN_EXPIRY_DAYS,
  BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH,
  type BlogUploadToken,
  type BlogUploadTokenCreateRequest,
} from "@domain/blog"
import { ADMIN_BLOG_UPLOAD_TOKENS_PATH } from "./api-tokens-screen.tsx"
import {
  type AdminTokenConfirmState,
  type AdminTokenFormErrors,
  AdminTokenListScreen,
  type AdminTokenListScreenProps,
  AdminTokenNewScreen,
} from "./token-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"
import type { Navigate } from "../shell/progressive.tsx"

export { CreatedSecret, Creator, RevokeDialog } from "./token-screen.tsx"

/** The create page's address. */
export const ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH = `${ADMIN_BLOG_UPLOAD_TOKENS_PATH}/new`

/** The revoke dialog: the token it names, why the API refused, and whether it is sending. */
export type UploadTokenConfirmState = AdminTokenConfirmState<BlogUploadToken>

/** The create form: a name, a lifetime and the operator's current password. */
export type UploadTokenFormValues = BlogUploadTokenCreateRequest

/** Each field's error and the form's, already in the operator's language; `null` for none. */
export type UploadTokenFormErrors = AdminTokenFormErrors

export type AdminBlogUploadTokensScreenProps = AdminTokenListScreenProps<BlogUploadToken>

/**
 * `/api-tokens/upload`: the live blog upload tokens (docs/blog.md, "The upload token"), with who
 * made each, when, when it last uploaded and when it expires, and Revoke behind a confirm. Below
 * `sm` only the name's cell and Revoke stay; the cell then says the rest.
 */
export function AdminBlogUploadTokensScreen(props: AdminBlogUploadTokensScreenProps): JSX.Element {
  const t = useAdminText()
  return (
    <AdminTokenListScreen
      {...props}
      newPath={ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH}
      listHook="admin-upload-tokens"
      rowHook="admin-upload-token"
      showCreatedAt
      texts={{
        title: t.t(`AdminBlogUploadTokens.title`),
        subtitle: t.t(`AdminBlogUploadTokens.subtitle`),
        back: t.t(`AdminBlogUploadTokens.back`),
        new: t.t(`AdminBlogUploadTokens.new`),
        loading: t.t(`AdminBlogUploadTokens.loading`),
        none: t.t(`AdminBlogUploadTokens.none`),
        noneHint: t.t(`AdminBlogUploadTokens.noneHint`),
        revokeTitle: t.t(`AdminBlogUploadTokens.revokeTitle`),
        revokeText: `AdminBlogUploadTokens.revokeText`,
      }}
    />
  )
}

export interface AdminBlogUploadTokenNewScreenProps {
  values: UploadTokenFormValues
  onValueChange: <K extends keyof UploadTokenFormValues>(
    field: K,
    value: UploadTokenFormValues[K],
  ) => void
  errors: UploadTokenFormErrors
  /** A create is in flight. */
  pending: boolean
  /**
   * The secret just made. Given, the page shows it, once, in place of the form; the app forgets
   * it on Done and when the page closes.
   */
  secret: string | null
  onCreate: () => void
  /** Done, after the secret: the app forgets it and goes back to the list. */
  onDone: () => void
  navigate?: Navigate
}

/**
 * `/api-tokens/upload/new`: makes a blog upload token. A token is never edited, so this page only
 * creates (docs/design/ui-layout.md, rule 2), as the product's `/tokens/new` does. First the form
 * (name, lifetime, the operator's password); once the token exists, the secret, once, with a copy
 * control and Done.
 */
export function AdminBlogUploadTokenNewScreen(
  { values, onValueChange, errors, pending, secret, onCreate, onDone, navigate }:
    AdminBlogUploadTokenNewScreenProps,
): JSX.Element {
  const t = useAdminText()
  return (
    <AdminTokenNewScreen
      title={t.t(`AdminBlogUploadTokens.newTitle`)}
      backLabel={t.t(`AdminBlogUploadTokens.newBack`)}
      listPath={ADMIN_BLOG_UPLOAD_TOKENS_PATH}
      nameHint={t.t(`AdminBlogUploadTokens.nameHint`)}
      nameMaxLength={BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH}
      expiryDays={BLOG_UPLOAD_TOKEN_EXPIRY_DAYS}
      idPrefix="upload-token"
      hook="admin-upload-token"
      values={values}
      onNameChange={(value) => onValueChange(`name`, value)}
      onExpiryChange={(value) => onValueChange(`expiresInDays`, value)}
      onPasswordChange={(value) => onValueChange(`password`, value)}
      errors={errors}
      focusOrder={[
        [Boolean(errors.name), `[name=name]`],
        [Boolean(errors.password), `[name=password]`],
      ]}
      pending={pending}
      secret={secret}
      onCreate={onCreate}
      onDone={onDone}
      navigate={navigate}
    />
  )
}
