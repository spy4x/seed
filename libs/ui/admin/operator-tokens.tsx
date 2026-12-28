import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconKey, IconPlus } from "@spy4x/preact-icons"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { API_TOKEN_NAME_MAX_LENGTH, ApiTokenAccess } from "@domain/api-tokens"
import type { UserRole } from "@domain/identity"
import {
  OPERATOR_TOKEN_EXPIRY_DAYS,
  OPERATOR_TOKEN_ROLES,
  type OperatorToken,
  type OperatorTokenCreateRequest,
  operatorTokenRoleAllowed,
} from "@domain/operator-tokens"
import {
  AccessBadge,
  ADMIN_API_TOKENS_PATH,
  ADMIN_OPERATOR_TOKENS_PATH,
  Ago,
  Day,
  useFocusAfterConfirm,
} from "./api-tokens-screen.tsx"
import {
  CreatedSecret,
  Creator,
  RevokeDialog,
  type UploadTokenConfirmState,
  type UploadTokenFormErrors,
} from "./blog-upload-tokens.tsx"
import { roleLabel, roleTone } from "./users-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** The create page's address. */
export const ADMIN_OPERATOR_TOKEN_NEW_PATH = `${ADMIN_OPERATOR_TOKENS_PATH}/new`

/**
 * The roles an operator whose role is `operatorRole` may give a token, lowest first: never above
 * their own, as the API checks again on create.
 */
export function operatorTokenRoles(operatorRole: UserRole): OperatorTokenFormValues["role"][] {
  return OPERATOR_TOKEN_ROLES.filter((role) => operatorTokenRoleAllowed(operatorRole, role))
}

/** The revoke dialog: the token it names, why the API refused, and whether it is sending. */
export type OperatorTokenConfirmState = Omit<UploadTokenConfirmState, "target"> & {
  target: OperatorToken | null
}

/** The create form: a name, a role, an access, a lifetime and the operator's current password. */
export type OperatorTokenFormValues = OperatorTokenCreateRequest

/** The upload token form's errors, and the role's: a role above the operator's own. */
export interface OperatorTokenFormErrors extends UploadTokenFormErrors {
  role: string | null
}

export interface AdminOperatorTokensScreenProps {
  /** The live tokens, or `null` while they are read. */
  tokens: readonly OperatorToken[] | null
  pending: boolean
  /** Why the list could not be read. */
  error: string | null
  /** The signed-in operator, whose own tokens say "You". */
  operatorId: number
  /**
   * Whether New token and Revoke show. The API refuses both to the public demo's admin, so the app
   * passes `false` there, and while it does not know yet.
   */
  canManage: boolean
  confirm: OperatorTokenConfirmState
  onAsk: (token: OperatorToken) => void
  onCloseConfirm: () => void
  onConfirm: () => void
  /** Reads the list again after a failed read. */
  onRetry: () => void
  navigate?: Navigate
}

/**
 * `/api-tokens/operator`: the live operator tokens (docs/operator-access.md, "Operator tokens"),
 * with each one's role, access, maker, last use and expiry, and Revoke behind a confirm. Below `sm`
 * only the name's cell and Revoke stay; the cell then says the rest.
 */
export function AdminOperatorTokensScreen(props: AdminOperatorTokensScreenProps): JSX.Element {
  const { tokens, pending, error, canManage, navigate } = props
  const t = useAdminText()
  const heading = useRef<HTMLHeadingElement>(null)
  useFocusAfterConfirm(props.confirm, heading)

  const newToken = (
    <PageAction
      label={t.t(`AdminOperatorTokens.new`)}
      Icon={IconPlus}
      href={ADMIN_OPERATOR_TOKEN_NEW_PATH}
      navigate={navigate}
      dataE2E="admin-operator-tokens-new"
    />
  )

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminOperatorTokens.title`)}
        subtitle={t.t(`AdminOperatorTokens.subtitle`)}
        titleDataE2E="admin-operator-tokens-title"
        back={{ href: ADMIN_API_TOKENS_PATH, label: t.t(`AdminOperatorTokens.back`) }}
        navigate={navigate}
        action={canManage ? newToken : undefined}
      />
      {error && (
        <div class="flex flex-col items-center gap-3" data-e2e="admin-operator-tokens-error">
          <ErrorState message={error} />
          <Button
            variant="secondary"
            class="min-h-11 sm:min-h-9"
            onClick={props.onRetry}
            busy={pending}
          >
            {t.t(`AdminBlogUploadTokens.retry`)}
          </Button>
        </div>
      )}
      <h2 ref={heading} tabIndex={-1} class="sr-only">{t.t(`AdminOperatorTokens.title`)}</h2>
      {tokens === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminOperatorTokens.loading`)}>
            <LoadingSkeleton rows={3} />
          </div>
        )
        : tokens.length === 0
        ? (
          <Card data-e2e="admin-operator-tokens-empty">
            <EmptyState
              inset
              headingLevel={2}
              icon={<IconKey class="size-8" aria-hidden="true" />}
              title={t.t(`AdminOperatorTokens.none`)}
              description={t.t(`AdminOperatorTokens.noneHint`)}
              action={canManage && (
                <Button href={ADMIN_OPERATOR_TOKEN_NEW_PATH} navigate={navigate}>
                  {t.t(`AdminOperatorTokens.new`)}
                </Button>
              )}
            />
          </Card>
        )
        : (
          <div data-e2e="admin-operator-tokens-list" aria-busy={pending}>
            <DataTable
              mode="server"
              class={TABLE_CLASS}
              columns={columns({ ...props, t })}
              rows={[...tokens]}
              sort={[]}
              onSortChange={() => {}}
              caption={t.t(`AdminOperatorTokens.title`)}
              captionHidden
              rowKey={(token) => token.id}
              empty={null}
            />
          </div>
        )}
      <RevokeDialog
        confirm={props.confirm}
        onClose={props.onCloseConfirm}
        onConfirm={props.onConfirm}
        title={t.t(`AdminOperatorTokens.revokeTitle`)}
        text="AdminOperatorTokens.revokeText"
        hook="admin-operator-tokens"
      />
    </Stack>
  )
}

/**
 * Below `sm` the columns 2 to 6 (role, access, created by, last used, expires) hide, so nothing
 * scrolls sideways, as on the upload tokens page.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):is(:nth-child(2),:nth-child(3),:nth-child(4),:nth-child(5),:nth-child(6))]:hidden`,
].join(` `)

function columns(
  { operatorId, canManage, onAsk, navigate, t }: AdminOperatorTokensScreenProps & {
    t: Translator<string>
  },
): DataTableColumn<OperatorToken, never>[] {
  const never = <span class="text-sm text-muted">{t.t(`AdminApiTokens.never`)}</span>
  const creator = (token: OperatorToken) => (
    <Creator
      id={token.createdBy}
      operatorId={operatorId}
      navigate={navigate}
      hook="admin-operator-token-creator"
    />
  )
  const role = (token: OperatorToken) => (
    <Badge text={roleLabel(t, token.role)} tone={roleTone(token.role)} variant="outline" />
  )
  return [
    {
      id: `name`,
      header: t.t(`AdminBlogUploadTokens.name`),
      render: (token) => (
        <span class="flex min-w-36 flex-col gap-1">
          <span
            class="font-medium wrap-anywhere"
            translate={false}
            data-e2e="admin-operator-token-name"
          >
            {token.name}
          </span>
          {/* A phone hides the other columns, so the cell says them. */}
          <span class="flex flex-col gap-1 text-sm text-muted sm:hidden">
            <span class="flex flex-wrap gap-1">
              {role(token)}
              <AccessBadge access={token.access} />
            </span>
            <span>
              <Rich
                parts={t.parts(`AdminBlogUploadTokens.byLine`)}
                tags={{ who: () => creator(token) }}
              />
            </span>
            <span>
              {token.lastUsedAt
                ? (
                  <Rich
                    parts={t.parts(`AdminBlogUploadTokens.usedLine`)}
                    tags={{ when: () => <Ago at={token.lastUsedAt!} /> }}
                  />
                )
                : t.t(`AdminBlogUploadTokens.neverUsed`)}
            </span>
            <span>
              <Rich
                parts={t.parts(`AdminBlogUploadTokens.expiresLine`)}
                tags={{ day: () => <Day at={token.expiresAt} /> }}
              />
            </span>
          </span>
        </span>
      ),
    },
    { id: `role`, header: t.t(`AdminOperatorTokens.role`), render: role },
    {
      id: `access`,
      header: t.t(`AdminOperatorTokens.access`),
      render: (token) => <AccessBadge access={token.access} />,
    },
    { id: `createdBy`, header: t.t(`AdminBlogUploadTokens.createdBy`), render: creator },
    {
      id: `lastUsedAt`,
      header: t.t(`AdminApiTokens.lastUsed`),
      render: (token) => token.lastUsedAt ? <Ago at={token.lastUsedAt} /> : never,
    },
    {
      id: `expiresAt`,
      header: t.t(`AdminApiTokens.expires`),
      render: (token) => <Day at={token.expiresAt} />,
    },
    {
      id: `actions`,
      header: t.t(`AdminApiTokens.actions`),
      align: `right`,
      render: (token) =>
        canManage
          ? (
            <Button
              variant="ghost"
              size="sm"
              // At least 44 × 44 px on a phone, the touch target of the house accessibility rules.
              class="max-sm:min-h-11 max-sm:min-w-11"
              data-e2e={`admin-operator-token-revoke-${token.id}`}
              aria-label={t.t(`AdminApiTokens.revokeLabel`, { name: token.name })}
              onClick={() => onAsk(token)}
            >
              {t.t(`AdminApiTokens.revoke`)}
            </Button>
          )
          : null,
    },
  ]
}

export interface AdminOperatorTokenNewScreenProps {
  values: OperatorTokenFormValues
  /** The roles the operator may give, from {@link operatorTokenRoles}. */
  roles: readonly OperatorTokenFormValues["role"][]
  onValueChange: <K extends keyof OperatorTokenFormValues>(
    field: K,
    value: OperatorTokenFormValues[K],
  ) => void
  errors: OperatorTokenFormErrors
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
 * `/api-tokens/operator/new`: makes an operator token. A token is never edited, so this page only
 * creates (docs/design/ui-layout.md, rule 2). First the form (name, role, access, lifetime, the
 * operator's password); once the token exists, the secret, once, with a copy control and Done.
 */
export function AdminOperatorTokenNewScreen(
  props: AdminOperatorTokenNewScreenProps,
): JSX.Element {
  const { secret, navigate } = props
  const t = useAdminText()
  if (secret !== null) {
    return (
      <Stack>
        <PageHeader
          title={t.t(`AdminBlogUploadTokens.copyTitle`)}
          titleDataE2E="admin-operator-token-new-title"
        />
        <CreatedSecret secret={secret} onDone={props.onDone} hook="admin-operator-token" />
      </Stack>
    )
  }
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminOperatorTokens.newTitle`)}
        titleDataE2E="admin-operator-token-new-title"
        back={{ href: ADMIN_OPERATOR_TOKENS_PATH, label: t.t(`AdminOperatorTokens.newBack`) }}
        navigate={navigate}
      />
      <CreateForm {...props} />
    </Stack>
  )
}

function CreateForm(
  { values, roles, onValueChange, errors, pending, onCreate, navigate }:
    AdminOperatorTokenNewScreenProps,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  // A refused submit lands the operator on the first field to fix, or on the message under the form.
  useEffect(() => {
    const first = errors.name
      ? `[name=name]`
      : errors.role
      ? `[name=role]:checked`
      : errors.password
      ? `[name=password]`
      : null
    if (first) box.current?.querySelector<HTMLElement>(first)?.focus()
  }, [errors])

  return (
    <ScreenForm pending={pending} onSubmit={onCreate}>
      <div ref={box} class={FORM_WIDTH}>
        <Stack>
          <Field
            id="operator-token-name"
            label={t.t(`AdminBlogUploadTokens.name`)}
            hint={t.t(`AdminOperatorTokens.nameHint`)}
            error={errors.name}
            required
          >
            <Input
              data-e2e="admin-operator-token-name-input"
              name="name"
              autocomplete="off"
              maxLength={API_TOKEN_NAME_MAX_LENGTH}
              value={values.name}
              onInput={(e) => onValueChange(`name`, e.currentTarget.value)}
              required
            />
          </Field>
          {/* `RadioChips` has no error of its own: the field draws it and each radio points at it. */}
          <Field id="operator-token-role" error={errors.role}>
            {({ errorId }) => (
              <div data-e2e="admin-operator-token-role">
                <RadioChips
                  legend={t.t(`AdminOperatorTokens.role`)}
                  hint={t.t(`AdminOperatorTokens.roleHint`)}
                  name="role"
                  options={roles.map((role) => ({
                    value: String(role),
                    label: roleLabel(t, role),
                    inputAttributes: errorId
                      ? { "aria-describedby": errorId, "aria-invalid": `true` }
                      : undefined,
                  }))}
                  value={String(values.role)}
                  onChange={(value) =>
                    onValueChange(
                      `role`,
                      roles.find((role) => String(role) === value) ?? values.role,
                    )}
                />
              </div>
            )}
          </Field>
          <div data-e2e="admin-operator-token-access">
            <RadioChips
              legend={t.t(`AdminOperatorTokens.access`)}
              name="access"
              options={[
                { value: String(ApiTokenAccess.READ), label: t.t(`AdminApiTokens.readOnly`) },
                { value: String(ApiTokenAccess.WRITE), label: t.t(`AdminApiTokens.readWrite`) },
              ]}
              value={String(values.access)}
              onChange={(value) =>
                onValueChange(
                  `access`,
                  Number(value) === ApiTokenAccess.WRITE
                    ? ApiTokenAccess.WRITE
                    : ApiTokenAccess.READ,
                )}
            />
          </div>
          <div data-e2e="admin-operator-token-expiry">
            <RadioChips
              legend={t.t(`AdminBlogUploadTokens.expiresAfter`)}
              name="expiresInDays"
              options={OPERATOR_TOKEN_EXPIRY_DAYS.map((count) => ({
                value: String(count),
                label: t.t(`AdminBlogUploadTokens.days`, { count }),
              }))}
              value={String(values.expiresInDays)}
              onChange={(value) =>
                onValueChange(
                  `expiresInDays`,
                  OPERATOR_TOKEN_EXPIRY_DAYS.find((days) => String(days) === value) ??
                    values.expiresInDays,
                )}
            />
          </div>
          <Field
            id="operator-token-password"
            label={t.t(`AdminBlogUploadTokens.password`)}
            hint={t.t(`AdminBlogUploadTokens.passwordHint`)}
            error={errors.password}
            required
          >
            <Input
              data-e2e="admin-operator-token-password"
              name="password"
              type="password"
              autocomplete="current-password"
              value={values.password}
              onInput={(e) => onValueChange(`password`, e.currentTarget.value)}
              required
            />
          </Field>
          <ErrorState focusOnAppear message={errors.form} dataE2E="admin-operator-token-error" />
          {
            // On a phone the primary button is on top at full width, Cancel under it; from `sm`
            // up they are a row at the right, the primary button last.
          }
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              href={ADMIN_OPERATOR_TOKENS_PATH}
              navigate={navigate}
              variant="ghost"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-operator-token-cancel"
            >
              {t.t(`AdminBlogUploadTokens.cancel`)}
            </Button>
            <Button
              type="submit"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-operator-token-create"
              busy={pending}
              busyLabel={t.t(`AdminBlogUploadTokens.creating`)}
            >
              {t.t(`AdminBlogUploadTokens.create`)}
            </Button>
          </div>
        </Stack>
      </div>
    </ScreenForm>
  )
}
