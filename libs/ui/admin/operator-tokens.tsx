import type { JSX } from "preact"
import { Badge } from "@spy4x/preact-ui/badge"
import { Field } from "@spy4x/preact-ui/field"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import { API_TOKEN_NAME_MAX_LENGTH, ApiTokenAccess } from "@domain/api-tokens"
import type { UserRole } from "@domain/identity"
import {
  OPERATOR_TOKEN_EXPIRY_DAYS,
  OPERATOR_TOKEN_ROLES,
  type OperatorToken,
  type OperatorTokenCreateRequest,
  operatorTokenRoleAllowed,
} from "@domain/operator-tokens"
import { AccessBadge, ADMIN_OPERATOR_TOKENS_PATH } from "./api-tokens-screen.tsx"
import {
  type AdminTokenConfirmState,
  type AdminTokenFormErrors,
  AdminTokenListScreen,
  type AdminTokenListScreenProps,
  AdminTokenNewScreen,
} from "./token-screen.tsx"
import { roleLabel, roleTone } from "./users-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"
import type { Navigate } from "../shell/progressive.tsx"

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
export type OperatorTokenConfirmState = AdminTokenConfirmState<OperatorToken>

/** The create form: a name, a role, an access, a lifetime and the operator's current password. */
export type OperatorTokenFormValues = OperatorTokenCreateRequest

/** The upload token form's errors, and the role's: a role above the operator's own. */
export interface OperatorTokenFormErrors extends AdminTokenFormErrors {
  role: string | null
}

export type AdminOperatorTokensScreenProps = AdminTokenListScreenProps<OperatorToken>

/**
 * `/api-tokens/operator`: the live operator tokens (docs/operator-access.md, "Operator tokens"),
 * with each one's role, access, maker, last use and expiry, and Revoke behind a confirm. Below `sm`
 * only the name's cell and Revoke stay; the cell then says the rest.
 */
export function AdminOperatorTokensScreen(props: AdminOperatorTokensScreenProps): JSX.Element {
  const t = useAdminText()
  const role = (token: OperatorToken) => (
    <Badge text={roleLabel(t, token.role)} tone={roleTone(token.role)} variant="outline" />
  )
  return (
    <AdminTokenListScreen
      {...props}
      newPath={ADMIN_OPERATOR_TOKEN_NEW_PATH}
      listHook="admin-operator-tokens"
      rowHook="admin-operator-token"
      mobileBadges={(token) => (
        <>
          {role(token)}
          <AccessBadge access={token.access} />
        </>
      )}
      extraColumns={[
        { id: `role`, header: t.t(`AdminOperatorTokens.role`), render: role },
        {
          id: `access`,
          header: t.t(`AdminOperatorTokens.access`),
          render: (token) => <AccessBadge access={token.access} />,
        },
      ]}
      texts={{
        title: t.t(`AdminOperatorTokens.title`),
        subtitle: t.t(`AdminOperatorTokens.subtitle`),
        back: t.t(`AdminOperatorTokens.back`),
        new: t.t(`AdminOperatorTokens.new`),
        loading: t.t(`AdminOperatorTokens.loading`),
        none: t.t(`AdminOperatorTokens.none`),
        noneHint: t.t(`AdminOperatorTokens.noneHint`),
        revokeTitle: t.t(`AdminOperatorTokens.revokeTitle`),
        revokeText: `AdminOperatorTokens.revokeText`,
      }}
    />
  )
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
  { values, roles, onValueChange, errors, pending, secret, onCreate, onDone, navigate }:
    AdminOperatorTokenNewScreenProps,
): JSX.Element {
  const t = useAdminText()
  return (
    <AdminTokenNewScreen
      title={t.t(`AdminOperatorTokens.newTitle`)}
      backLabel={t.t(`AdminOperatorTokens.newBack`)}
      listPath={ADMIN_OPERATOR_TOKENS_PATH}
      nameHint={t.t(`AdminOperatorTokens.nameHint`)}
      nameMaxLength={API_TOKEN_NAME_MAX_LENGTH}
      expiryDays={OPERATOR_TOKEN_EXPIRY_DAYS}
      idPrefix="operator-token"
      hook="admin-operator-token"
      values={values}
      onNameChange={(value) => onValueChange(`name`, value)}
      onExpiryChange={(value) => onValueChange(`expiresInDays`, value)}
      onPasswordChange={(value) => onValueChange(`password`, value)}
      errors={errors}
      focusOrder={[
        [Boolean(errors.name), `[name=name]`],
        [Boolean(errors.role), `[name=role]:checked`],
        [Boolean(errors.password), `[name=password]`],
      ]}
      extraFields={
        <>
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
        </>
      }
      pending={pending}
      secret={secret}
      onCreate={onCreate}
      onDone={onDone}
      navigate={navigate}
    />
  )
}
