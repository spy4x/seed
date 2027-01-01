import type { JSX } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { IconKey, IconPlus } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { CopyBlock } from "@spy4x/preact-ui/copy-block"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Input } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { RadioChips } from "@spy4x/preact-ui/radio-chips"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { ADMIN_API_TOKENS_PATH, Ago, Day, useFocusAfterConfirm } from "./api-tokens-screen.tsx"
import { ADMIN_PATHS } from "./frame.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** Common fields shared by admin token list rows (upload and operator tokens). */
export interface AdminTokenRow {
  id: string
  name: string
  createdBy: number
  createdAt: string
  lastUsedAt: string | null
  expiresAt: string
}

/** The revoke dialog: the token it names, why the API refused, and whether it is sending. */
export interface AdminTokenConfirmState<T extends AdminTokenRow = AdminTokenRow> {
  target: T | null
  error: string | null
  pending: boolean
}

/** Each field's error and the form's, already in the operator's language; `null` for none. */
export interface AdminTokenFormErrors {
  name: string | null
  password: string | null
  /** Why the create failed when no field owns it: too many wrong passwords, the demo, the network. */
  form: string | null
}

/** Texts unique to one token list screen. */
export interface AdminTokenListTexts {
  title: string
  subtitle: string
  back: string
  new: string
  loading: string
  none: string
  noneHint: string
  revokeTitle: string
  /** Catalog key whose `<token>` tag the token's name fills. */
  revokeText: string
}

/** Props passed from the app into either admin token list screen. */
export interface AdminTokenListScreenProps<T extends AdminTokenRow> {
  /** The live tokens, or `null` while they are read. */
  tokens: readonly T[] | null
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
  confirm: AdminTokenConfirmState<T>
  onAsk: (token: T) => void
  onCloseConfirm: () => void
  onConfirm: () => void
  /** Reads the list again after a failed read. */
  onRetry: () => void
  navigate?: Navigate
}

/** Configuration a specific token list screen supplies to {@link AdminTokenListScreen}. */
export interface AdminTokenListConfig<T extends AdminTokenRow> {
  newPath: string
  /** Starts the page's `data-e2e` hooks (`-new`, `-title`, `-error`, `-empty`, `-list`, dialog). */
  listHook: string
  /** Starts each row's `data-e2e` hooks (`-name`, `-creator-<id>`, `-revoke-<id>`). */
  rowHook: string
  texts: AdminTokenListTexts
  /** Columns inserted between name and maker. */
  extraColumns?: DataTableColumn<T, never>[]
  /** Badges shown at the top of the phone's name cell, where extra columns hide. */
  mobileBadges?: (token: T) => JSX.Element
  /** Shows the creation date column between maker and last use. */
  showCreatedAt?: boolean
}

/**
 * Shared admin token list screen: header, error/retry, loading skeleton, empty state, responsive
 * table and revoke confirmation dialog. Below `sm` only the name's cell and Revoke stay; the cell
 * then says the rest.
 */
export function AdminTokenListScreen<T extends AdminTokenRow>(
  props: AdminTokenListScreenProps<T> & AdminTokenListConfig<T>,
): JSX.Element {
  const { tokens, pending, error, canManage, navigate, newPath, listHook, texts } = props
  const t = useAdminText()
  const heading = useRef<HTMLHeadingElement>(null)
  useFocusAfterConfirm(props.confirm, heading)

  const newToken = (
    <PageAction
      label={texts.new}
      Icon={IconPlus}
      href={newPath}
      navigate={navigate}
      dataE2E={`${listHook}-new`}
    />
  )

  return (
    <Stack>
      <PageHeader
        title={texts.title}
        subtitle={texts.subtitle}
        titleDataE2E={`${listHook}-title`}
        back={{ href: ADMIN_API_TOKENS_PATH, label: texts.back }}
        navigate={navigate}
        action={canManage ? newToken : undefined}
      />
      {error && (
        <div class="flex flex-col items-center gap-3" data-e2e={`${listHook}-error`}>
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
      <h2 ref={heading} tabIndex={-1} class="sr-only">{texts.title}</h2>
      {tokens === null
        ? !error && (
          <div role="status" aria-label={texts.loading}>
            <LoadingSkeleton rows={3} />
          </div>
        )
        : tokens.length === 0
        ? (
          <Card data-e2e={`${listHook}-empty`}>
            <EmptyState
              inset
              headingLevel={2}
              icon={<IconKey class="size-8" aria-hidden="true" />}
              title={texts.none}
              description={texts.noneHint}
              action={canManage && (
                <Button href={newPath} navigate={navigate}>
                  {texts.new}
                </Button>
              )}
            />
          </Card>
        )
        : (
          <div data-e2e={`${listHook}-list`} aria-busy={pending}>
            <DataTable
              mode="server"
              class={TABLE_CLASS}
              columns={buildColumns({ ...props, t })}
              rows={[...tokens]}
              sort={[]}
              onSortChange={() => {}}
              caption={texts.title}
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
        title={texts.revokeTitle}
        text={texts.revokeText}
        hook={listHook}
      />
    </Stack>
  )
}

/**
 * Below `sm` every column between the name and Revoke hides, so nothing scrolls sideways, as on
 * the API tokens page.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):not(:first-child):not(:last-child)]:hidden`,
].join(` `)

function buildColumns<T extends AdminTokenRow>(
  {
    operatorId,
    canManage,
    onAsk,
    navigate,
    rowHook,
    extraColumns,
    mobileBadges,
    showCreatedAt,
    t,
  }: AdminTokenListScreenProps<T> & AdminTokenListConfig<T> & { t: Translator<string> },
): DataTableColumn<T, never>[] {
  const never = <span class="text-sm text-muted">{t.t(`AdminApiTokens.never`)}</span>
  const creator = (token: T) => (
    <Creator
      id={token.createdBy}
      operatorId={operatorId}
      navigate={navigate}
      hook={`${rowHook}-creator`}
    />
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
            data-e2e={`${rowHook}-name`}
          >
            {token.name}
          </span>
          {/* A phone hides the other columns, so the cell says them. */}
          <span class="flex flex-col gap-1 text-sm text-muted sm:hidden">
            {mobileBadges && <span class="flex flex-wrap gap-1">{mobileBadges(token)}</span>}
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
    ...(extraColumns ?? []),
    { id: `createdBy`, header: t.t(`AdminBlogUploadTokens.createdBy`), render: creator },
    ...(showCreatedAt
      ? [{
        id: `createdAt`,
        header: t.t(`AdminBlogUploadTokens.created`),
        render: (token: T) => <Day at={token.createdAt} />,
      }]
      : []),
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
              // At least 44 × 44 px on a phone, the touch target of the house accessibility rules,
              // even when the label is one short word (Arabic "إلغاء").
              class="max-sm:min-h-11 max-sm:min-w-11"
              data-e2e={`${rowHook}-revoke-${token.id}`}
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

/**
 * Who made a token: "You" for the signed-in operator, else a link to that operator's page. The
 * list answers only their id, so the link names them by it. `hook` starts the link's `data-e2e`,
 * which ends in the id.
 */
export function Creator(
  { id, operatorId, navigate, hook }: {
    id: number
    operatorId: number
    navigate?: Navigate
    hook: string
  },
): JSX.Element {
  const t = useAdminText()
  if (id === operatorId) return <span>{t.t(`AdminBlogUploadTokens.you`)}</span>
  return (
    <Link
      href={ADMIN_PATHS.user(id)}
      navigate={navigate}
      class="pc-link whitespace-nowrap"
      data-e2e={`${hook}-${id}`}
    >
      {t.t(`AdminBlogUploadTokens.operator`, { id })}
    </Link>
  )
}

/**
 * The revoke confirm of a token page: `title`, and the catalog key `text` whose `<token>` tag the
 * token's name fills. `hook` starts the dialog's `data-e2e` hooks: `-dialog`, `-confirm` and
 * `-dialog-error`.
 */
export function RevokeDialog(
  { confirm, onClose, onConfirm, title, text, hook }: {
    confirm: Omit<AdminTokenConfirmState, "target"> & { target: { name: string } | null }
    onClose: () => void
    onConfirm: () => void
    title: string
    text: string
    hook: string
  },
): JSX.Element | null {
  const t = useAdminText()
  const { target, error, pending } = confirm
  if (!target) return null
  return (
    <ConfirmDialog
      title={title}
      tone="danger"
      confirmLabel={t.t(`AdminApiTokens.revoke`)}
      busy={pending}
      busyLabel={t.t(`AdminApiTokens.revoking`)}
      onConfirm={() => {
        onConfirm()
        return false
      }}
      onCancel={onClose}
      dataE2E={`${hook}-dialog`}
      confirmDataE2E={`${hook}-confirm`}
    >
      <Stack>
        <p class="text-sm text-muted">
          <Rich
            parts={t.parts(text, { token: target.name })}
            tags={{
              token: (text) => (
                <strong class="wrap-anywhere">
                  <bdi translate={false}>{text}</bdi>
                </strong>
              ),
            }}
          />
        </p>
        <ErrorState message={error} dataE2E={`${hook}-dialog-error`} />
      </Stack>
    </ConfirmDialog>
  )
}

/** Shared fields for creating a token. */
export interface AdminTokenNewValues<D extends number = number> {
  name: string
  expiresInDays: D
  password: string
}

/** Props for {@link AdminTokenNewScreen}. */
export interface AdminTokenNewScreenProps<D extends number = number> {
  title: string
  backLabel: string
  listPath: string
  nameHint: string
  nameMaxLength: number
  expiryDays: readonly D[]
  /** Prefix for field `id` attributes (`<idPrefix>-name`, `<idPrefix>-password`). */
  idPrefix: string
  /** Starts the page's `data-e2e` hooks. */
  hook: string
  values: AdminTokenNewValues<D>
  onNameChange: (value: string) => void
  onExpiryChange: (value: D) => void
  onPasswordChange: (value: string) => void
  errors: AdminTokenFormErrors
  /** Ordered `[hasError, cssSelector]` entries; the first with `hasError` takes focus on submit. */
  focusOrder: readonly (readonly [boolean, string])[]
  /** Extra fields rendered between the name input and the lifetime selector. */
  extraFields?: JSX.Element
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
 * Shared token create screen: first the form (name, optional extra fields, lifetime, the
 * operator's password); once the token exists, the secret, once, with a copy control and Done.
 */
export function AdminTokenNewScreen<D extends number>(
  props: AdminTokenNewScreenProps<D>,
): JSX.Element {
  const { secret, navigate, title, backLabel, listPath, hook } = props
  const t = useAdminText()
  if (secret !== null) {
    return (
      <Stack>
        <PageHeader
          title={t.t(`AdminBlogUploadTokens.copyTitle`)}
          titleDataE2E={`${hook}-new-title`}
        />
        <CreatedSecret secret={secret} onDone={props.onDone} hook={hook} />
      </Stack>
    )
  }
  return (
    <Stack>
      <PageHeader
        title={title}
        titleDataE2E={`${hook}-new-title`}
        back={{ href: listPath, label: backLabel }}
        navigate={navigate}
      />
      <CreateForm {...props} />
    </Stack>
  )
}

function CreateForm<D extends number>(
  {
    values,
    onNameChange,
    onExpiryChange,
    onPasswordChange,
    errors,
    focusOrder,
    extraFields,
    pending,
    onCreate,
    navigate,
    listPath,
    nameHint,
    nameMaxLength,
    expiryDays,
    idPrefix,
    hook,
  }: AdminTokenNewScreenProps<D>,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  // A refused submit lands the operator on the first field to fix, or on the message under the form.
  useEffect(() => {
    const first = focusOrder.find(([invalid]) => invalid)?.[1]
    if (first) box.current?.querySelector<HTMLElement>(first)?.focus()
  }, [errors])

  return (
    <ScreenForm pending={pending} onSubmit={onCreate}>
      <div ref={box} class={FORM_WIDTH}>
        <Stack>
          <Field
            id={`${idPrefix}-name`}
            label={t.t(`AdminBlogUploadTokens.name`)}
            hint={nameHint}
            error={errors.name}
            required
          >
            <Input
              data-e2e={`${hook}-name-input`}
              name="name"
              autocomplete="off"
              maxLength={nameMaxLength}
              value={values.name}
              onInput={(e) => onNameChange(e.currentTarget.value)}
              required
            />
          </Field>
          {extraFields}
          {/* `RadioChips` takes no attributes of its own, so its hook sits on a wrapper. */}
          <div data-e2e={`${hook}-expiry`}>
            <RadioChips
              legend={t.t(`AdminBlogUploadTokens.expiresAfter`)}
              name="expiresInDays"
              options={expiryDays.map((count) => ({
                value: String(count),
                label: t.t(`AdminBlogUploadTokens.days`, { count }),
              }))}
              value={String(values.expiresInDays)}
              onChange={(value) =>
                onExpiryChange(
                  expiryDays.find((days) => String(days) === value) ?? values.expiresInDays,
                )}
            />
          </div>
          <Field
            id={`${idPrefix}-password`}
            label={t.t(`AdminBlogUploadTokens.password`)}
            hint={t.t(`AdminBlogUploadTokens.passwordHint`)}
            error={errors.password}
            required
          >
            <Input
              data-e2e={`${hook}-password`}
              name="password"
              type="password"
              autocomplete="current-password"
              value={values.password}
              onInput={(e) => onPasswordChange(e.currentTarget.value)}
              required
            />
          </Field>
          <ErrorState focusOnAppear message={errors.form} dataE2E={`${hook}-error`} />
          <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button
              href={listPath}
              navigate={navigate}
              variant="ghost"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e={`${hook}-cancel`}
            >
              {t.t(`AdminBlogUploadTokens.cancel`)}
            </Button>
            <Button
              type="submit"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e={`${hook}-create`}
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

/**
 * The secret, once: a warning that it will not be shown again, a copy control and Done. Focus
 * moves to the copy control, the one thing to do next. `hook` starts the `data-e2e` hooks
 * `-secret` and `-done`.
 */
export function CreatedSecret(
  { secret, onDone, hook }: { secret: string; onDone: () => void; hook: string },
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  useEffect(() => {
    box.current?.querySelector<HTMLButtonElement>(`button`)?.focus()
  }, [])
  return (
    <Stack class={FORM_WIDTH}>
      <p class="text-sm">{t.t(`AdminBlogUploadTokens.copyNow`)}</p>
      <div ref={box} data-e2e={`${hook}-secret`}>
        <CopyBlock
          text={secret}
          copyLabel={t.t(`AdminBlogUploadTokens.copy`)}
          copiedLabel={t.t(`AdminBlogUploadTokens.copied`)}
        />
      </div>
      <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          class="min-h-11 w-full sm:min-h-9 sm:w-auto"
          data-e2e={`${hook}-done`}
          onClick={onDone}
        >
          {t.t(`AdminBlogUploadTokens.done`)}
        </Button>
      </div>
    </Stack>
  )
}
