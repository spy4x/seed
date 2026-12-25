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
import {
  BLOG_UPLOAD_TOKEN_EXPIRY_DAYS,
  BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH,
  type BlogUploadToken,
  type BlogUploadTokenCreateRequest,
} from "@domain/blog"
import {
  ADMIN_API_TOKENS_PATH,
  ADMIN_BLOG_UPLOAD_TOKENS_PATH,
  Ago,
  Day,
  useFocusAfterConfirm,
} from "./api-tokens-screen.tsx"
import { ADMIN_PATHS } from "./frame.tsx"
import { useAdminText } from "../shell/i18n.ts"
import { type Navigate, ScreenForm } from "../shell/progressive.tsx"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"

/** The create page's address. */
export const ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH = `${ADMIN_BLOG_UPLOAD_TOKENS_PATH}/new`

/** The revoke dialog: the token it names, why the API refused, and whether it is sending. */
export interface UploadTokenConfirmState {
  target: BlogUploadToken | null
  error: string | null
  pending: boolean
}

/** The create form: a name, a lifetime and the operator's current password. */
export type UploadTokenFormValues = BlogUploadTokenCreateRequest

/** Each field's error and the form's, already in the operator's language; `null` for none. */
export interface UploadTokenFormErrors {
  name: string | null
  password: string | null
  /** Why the create failed when no field owns it: too many wrong passwords, the demo, the network. */
  form: string | null
}

export interface AdminBlogUploadTokensScreenProps {
  /** The live tokens, or `null` while they are read. */
  tokens: readonly BlogUploadToken[] | null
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
  confirm: UploadTokenConfirmState
  onAsk: (token: BlogUploadToken) => void
  onCloseConfirm: () => void
  onConfirm: () => void
  /** Reads the list again after a failed read. */
  onRetry: () => void
  navigate?: Navigate
}

/**
 * `/api-tokens/upload`: the live blog upload tokens (docs/blog.md, "The upload token"), with who
 * made each, when, when it last uploaded and when it expires, and Revoke behind a confirm. Below
 * `sm` only the name's cell and Revoke stay; the cell then says the rest.
 */
export function AdminBlogUploadTokensScreen(props: AdminBlogUploadTokensScreenProps): JSX.Element {
  const { tokens, pending, error, canManage, navigate } = props
  const t = useAdminText()
  const heading = useRef<HTMLHeadingElement>(null)
  useFocusAfterConfirm(props.confirm, heading)

  const newToken = (
    <PageAction
      label={t.t(`AdminBlogUploadTokens.new`)}
      Icon={IconPlus}
      href={ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH}
      navigate={navigate}
      dataE2E="admin-upload-tokens-new"
    />
  )

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminBlogUploadTokens.title`)}
        subtitle={t.t(`AdminBlogUploadTokens.subtitle`)}
        titleDataE2E="admin-upload-tokens-title"
        back={{ href: ADMIN_API_TOKENS_PATH, label: t.t(`AdminBlogUploadTokens.back`) }}
        navigate={navigate}
        action={canManage ? newToken : undefined}
      />
      {error && (
        <div class="flex flex-col items-center gap-3" data-e2e="admin-upload-tokens-error">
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
      <h2 ref={heading} tabIndex={-1} class="sr-only">{t.t(`AdminBlogUploadTokens.title`)}</h2>
      {tokens === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminBlogUploadTokens.loading`)}>
            <LoadingSkeleton rows={3} />
          </div>
        )
        : tokens.length === 0
        ? (
          <Card data-e2e="admin-upload-tokens-empty">
            <EmptyState
              inset
              headingLevel={2}
              icon={<IconKey class="size-8" aria-hidden="true" />}
              title={t.t(`AdminBlogUploadTokens.none`)}
              description={t.t(`AdminBlogUploadTokens.noneHint`)}
              action={canManage && (
                <Button href={ADMIN_BLOG_UPLOAD_TOKEN_NEW_PATH} navigate={navigate}>
                  {t.t(`AdminBlogUploadTokens.new`)}
                </Button>
              )}
            />
          </Card>
        )
        : (
          <div data-e2e="admin-upload-tokens-list" aria-busy={pending}>
            <DataTable
              mode="server"
              class={TABLE_CLASS}
              columns={columns({ ...props, t })}
              rows={[...tokens]}
              sort={[]}
              onSortChange={() => {}}
              caption={t.t(`AdminBlogUploadTokens.title`)}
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
        title={t.t(`AdminBlogUploadTokens.revokeTitle`)}
        text="AdminBlogUploadTokens.revokeText"
        hook="admin-upload-tokens"
      />
    </Stack>
  )
}

/**
 * Below `sm` the columns 2 to 5 (created by, created, last used, expires) hide, so nothing scrolls
 * sideways, as on the API tokens page.
 */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):is(:nth-child(2),:nth-child(3),:nth-child(4),:nth-child(5))]:hidden`,
].join(` `)

function columns(
  { operatorId, canManage, onAsk, navigate, t }: AdminBlogUploadTokensScreenProps & {
    t: Translator<string>
  },
): DataTableColumn<BlogUploadToken, never>[] {
  const never = <span class="text-sm text-muted">{t.t(`AdminApiTokens.never`)}</span>
  const creator = (token: BlogUploadToken) => (
    <Creator
      id={token.createdBy}
      operatorId={operatorId}
      navigate={navigate}
      hook="admin-upload-token-creator"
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
            data-e2e="admin-upload-token-name"
          >
            {token.name}
          </span>
          {/* A phone hides the other columns, so the cell says them. */}
          <span class="flex flex-col gap-1 text-sm text-muted sm:hidden">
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
    { id: `createdBy`, header: t.t(`AdminBlogUploadTokens.createdBy`), render: creator },
    {
      id: `createdAt`,
      header: t.t(`AdminBlogUploadTokens.created`),
      render: (token) => <Day at={token.createdAt} />,
    },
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
              data-e2e={`admin-upload-token-revoke-${token.id}`}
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
 * which ends in the id. The operator tokens page shows its makers the same way.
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
 * `-dialog-error`. The operator tokens page asks the same way.
 */
export function RevokeDialog(
  { confirm, onClose, onConfirm, title, text, hook }: {
    confirm: Omit<UploadTokenConfirmState, "target"> & { target: { name: string } | null }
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
  props: AdminBlogUploadTokenNewScreenProps,
): JSX.Element {
  const { secret, navigate } = props
  const t = useAdminText()
  if (secret !== null) {
    return (
      <Stack>
        <PageHeader
          title={t.t(`AdminBlogUploadTokens.copyTitle`)}
          titleDataE2E="admin-upload-token-new-title"
        />
        <CreatedSecret secret={secret} onDone={props.onDone} hook="admin-upload-token" />
      </Stack>
    )
  }
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminBlogUploadTokens.newTitle`)}
        titleDataE2E="admin-upload-token-new-title"
        back={{ href: ADMIN_BLOG_UPLOAD_TOKENS_PATH, label: t.t(`AdminBlogUploadTokens.newBack`) }}
        navigate={navigate}
      />
      <CreateForm {...props} />
    </Stack>
  )
}

function CreateForm(
  { values, onValueChange, errors, pending, onCreate, navigate }:
    AdminBlogUploadTokenNewScreenProps,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const t = useAdminText()
  // A refused submit lands the operator on the first field to fix, or on the message under the form.
  useEffect(() => {
    const first = errors.name ? `name` : errors.password ? `password` : null
    if (first) box.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus()
  }, [errors])

  return (
    <ScreenForm pending={pending} onSubmit={onCreate}>
      <div ref={box} class={FORM_WIDTH}>
        <Stack>
          <Field
            id="upload-token-name"
            label={t.t(`AdminBlogUploadTokens.name`)}
            hint={t.t(`AdminBlogUploadTokens.nameHint`)}
            error={errors.name}
            required
          >
            <Input
              data-e2e="admin-upload-token-name-input"
              name="name"
              autocomplete="off"
              maxLength={BLOG_UPLOAD_TOKEN_NAME_MAX_LENGTH}
              value={values.name}
              onInput={(e) => onValueChange(`name`, e.currentTarget.value)}
              required
            />
          </Field>
          {/* `RadioChips` takes no attributes of its own, so its hook sits on a wrapper. */}
          <div data-e2e="admin-upload-token-expiry">
            <RadioChips
              legend={t.t(`AdminBlogUploadTokens.expiresAfter`)}
              name="expiresInDays"
              options={BLOG_UPLOAD_TOKEN_EXPIRY_DAYS.map((count) => ({
                value: String(count),
                label: t.t(`AdminBlogUploadTokens.days`, { count }),
              }))}
              value={String(values.expiresInDays)}
              onChange={(value) =>
                onValueChange(
                  `expiresInDays`,
                  BLOG_UPLOAD_TOKEN_EXPIRY_DAYS.find((days) => String(days) === value) ??
                    values.expiresInDays,
                )}
            />
          </div>
          <Field
            id="upload-token-password"
            label={t.t(`AdminBlogUploadTokens.password`)}
            hint={t.t(`AdminBlogUploadTokens.passwordHint`)}
            error={errors.password}
            required
          >
            <Input
              data-e2e="admin-upload-token-password"
              name="password"
              type="password"
              autocomplete="current-password"
              value={values.password}
              onInput={(e) => onValueChange(`password`, e.currentTarget.value)}
              required
            />
          </Field>
          <ErrorState focusOnAppear message={errors.form} dataE2E="admin-upload-token-error" />
          {
            // On a phone the primary button is on top at full width, Cancel under it; from `sm`
            // up they are a row at the right, the primary button last.
          }
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              href={ADMIN_BLOG_UPLOAD_TOKENS_PATH}
              navigate={navigate}
              variant="ghost"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-upload-token-cancel"
            >
              {t.t(`AdminBlogUploadTokens.cancel`)}
            </Button>
            <Button
              type="submit"
              class="min-h-11 w-full sm:min-h-9 sm:w-auto"
              data-e2e="admin-upload-token-create"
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
 * `-secret` and `-done`. The operator tokens page shows its secret the same way.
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
