import type { ComponentChildren, JSX, RefObject } from "preact"
import { useEffect, useRef } from "preact/hooks"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FilterBar } from "@spy4x/preact-ui/filter-bar"
import { Link } from "@spy4x/preact-ui/link"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import {
  ADMIN_API_TOKEN_KINDS,
  ADMIN_API_TOKEN_STATES,
  type AdminApiToken,
  type AdminApiTokenFilter,
  type AdminApiTokenKind,
  type AdminApiTokenListResponse,
  type AdminApiTokenOwner,
  type AdminApiTokenState,
  ApiTokenAccess,
} from "@domain/api-tokens"
import { ADMIN_PATHS } from "./frame.tsx"
import { adminUserName } from "./users-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { OnDay, When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"

/** The page's address in the admin app. */
export const ADMIN_API_TOKENS_PATH = "/api-tokens"

/** The blog upload tokens page (`admin/blog-upload-tokens.tsx`), reached from this page's menu. */
export const ADMIN_BLOG_UPLOAD_TOKENS_PATH = "/api-tokens/upload"

/** The operator tokens page (`admin/operator-tokens.tsx`), reached from this page's menu. */
export const ADMIN_OPERATOR_TOKENS_PATH = "/api-tokens/operator"

/** The app credentials page (`admin/app-credentials.tsx`), reached from this page's menu. */
export const ADMIN_APP_CREDENTIALS_PATH = `/api-tokens/apps`

/** What each state is called, in the state menu and on its badge. */
const STATE_LABELS: Record<AdminApiTokenState, string> = {
  live: `AdminApiTokens.live`,
  expired: `AdminApiTokens.expired`,
  revoked: `AdminApiTokens.revoked`,
}

/** What each kind is called, in the kind menu. */
const KIND_LABELS: Record<AdminApiTokenKind, string> = {
  token: `AdminApiTokens.kindToken`,
  app: `AdminApiTokens.kindApp`,
}

/** The empty list's title, per state picked. */
const NONE_LABELS: Record<AdminApiTokenState, string> = {
  live: `AdminApiTokens.noneLive`,
  expired: `AdminApiTokens.noneExpired`,
  revoked: `AdminApiTokens.noneRevoked`,
}

/**
 * What the operator is about to do and to what: revoke a token, or remove one of a person's push
 * devices. The dialog names the thing so the operator sees what they confirm.
 */
export type AdminTokensConfirm =
  | { kind: "revoke"; token: AdminApiToken }
  | { kind: "remove-device"; userId: number; deviceId: number; label: string }

/** The open confirm dialog, or `null`. */
export interface AdminTokensConfirmState {
  target: AdminTokensConfirm | null
  /** Why the API refused, shown in the dialog; `null` before an answer. */
  error: string | null
  pending: boolean
}

export interface AdminApiTokensScreenProps {
  /** What the address asked for; the kind and state menus start from it. */
  filter: AdminApiTokenFilter
  /** The page of tokens, or `null` while it loads. */
  list: AdminApiTokenListResponse | null
  pending: boolean
  /** Why the list could not be read, or `null`. */
  error: string | null
  /** The signed-in operator's id: their own tokens offer no revoke here. */
  operatorId: number
  /** The operator picked a kind or a state: the app reads page 1 of it. */
  onFilter: (filter: AdminApiTokenFilter) => void
  onPage: (page: number) => void
  confirm: AdminTokensConfirmState
  onAsk: (target: AdminTokensConfirm) => void
  onCloseConfirm: () => void
  onConfirm: () => void
  navigate?: Navigate
}

/**
 * The API tokens page: every token and approved app of everyone, newest first, with its owner,
 * group and access, its state and dates. A kind and a state menu filter them; each state shows how
 * many it holds. A live token can be revoked after a confirm; the API writes the audit row on its
 * owner.
 */
export function AdminApiTokensScreen(props: AdminApiTokensScreenProps): JSX.Element {
  const { filter, list, pending, error, onFilter, onPage } = props
  const heading = useRef<HTMLDivElement>(null)
  const t = useAdminText()

  useFocusAfterPage(list?.page, heading)
  useFocusAfterConfirm(props.confirm, heading)

  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminApiTokens.title`)}
        subtitle={t.t(`AdminApiTokens.subtitle`)}
        titleDataE2E="admin-api-tokens-title"
        menuDataE2E="admin-api-tokens-menu"
        menu={
          <>
            <DropdownItem
              href={ADMIN_APP_CREDENTIALS_PATH}
              navigate={props.navigate}
              dataE2E="admin-api-tokens-apps"
            >
              {t.t(`AdminAppCredentials.title`)}
            </DropdownItem>
            <DropdownItem
              href={ADMIN_BLOG_UPLOAD_TOKENS_PATH}
              navigate={props.navigate}
              dataE2E="admin-api-tokens-upload"
            >
              {t.t(`AdminBlogUploadTokens.title`)}
            </DropdownItem>
            <DropdownItem
              href={ADMIN_OPERATOR_TOKENS_PATH}
              navigate={props.navigate}
              dataE2E="admin-api-tokens-operator"
            >
              {t.t(`AdminOperatorTokens.title`)}
            </DropdownItem>
          </>
        }
      />
      <div data-e2e="admin-api-tokens-filters">
        <FilterBar
          filters={[
            {
              id: `kind`,
              label: t.t(`AdminApiTokens.kind`),
              anyLabel: t.t(`AdminApiTokens.anyKind`),
              options: ADMIN_API_TOKEN_KINDS.map((kind) => ({
                value: kind,
                label: t.t(KIND_LABELS[kind]),
              })),
              value: filter.kind,
              onChange: (value) =>
                onFilter({ ...filter, kind: (value as AdminApiTokenKind | null) ?? null, page: 1 }),
            },
            {
              id: `state`,
              label: t.t(`AdminApiTokens.state`),
              anyLabel: t.t(`AdminApiTokens.anyState`),
              options: ADMIN_API_TOKEN_STATES.map((state) => ({
                value: state,
                label: t.t(STATE_LABELS[state]),
                ...(list ? { count: list.counts[state] } : {}),
              })),
              value: filter.state,
              onChange: (value) =>
                onFilter({
                  ...filter,
                  state: (value as AdminApiTokenState | null) ?? null,
                  page: 1,
                }),
            },
          ]}
          count={list
            ? (
              <span data-e2e="admin-api-tokens-count">
                {t.t(`AdminApiTokens.count`, { count: list.total })}
              </span>
            )
            : undefined}
        />
      </div>

      <ErrorState message={error} />

      {list === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminApiTokens.loading`)}>
            <LoadingSkeleton rows={5} />
          </div>
        )
        : (
          <div
            ref={heading}
            tabIndex={-1}
            aria-label={t.t(`AdminApiTokens.title`)}
            aria-busy={pending}
            class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="admin-api-tokens-list"
          >
            <DataTable
              mode="server"
              // The filter bar announces the count already.
              announce={false}
              class={tokenTableClass(true)}
              columns={tokenColumns({ ...props, withOwner: true, t })}
              rows={list.tokens}
              sort={[]}
              onSortChange={() => {}}
              caption={t.t(`AdminApiTokens.title`)}
              captionHidden
              rowKey={(token) => token.id}
              empty={
                <EmptyState
                  inset
                  headingLevel={2}
                  title={t.t(
                    filter.kind
                      ? `AdminApiTokens.noneMatch`
                      : filter.state
                      ? NONE_LABELS[filter.state]
                      : `AdminApiTokens.noneYet`,
                  )}
                  description={t.t(
                    filter.state || filter.kind
                      ? `AdminApiTokens.otherFilter`
                      : `AdminApiTokens.noneHint`,
                  )}
                />
              }
              paging={{
                page: list.page,
                pageSize: list.pageSize,
                total: list.total,
                onChange: onPage,
                label: t.t(`AdminApiTokens.pages`),
              }}
            />
          </div>
        )}
      <AdminTokensConfirmDialog
        confirm={props.confirm}
        onClose={props.onCloseConfirm}
        onConfirm={props.onConfirm}
      />
    </Stack>
  )
}

/**
 * The classes of a token table, the groups list's phone pattern: below `sm` only the token's cell
 * and its Revoke button stay, so nothing scrolls sideways; the cell then names the owner and the
 * state itself. Positions follow {@link tokenColumns}: with the owner, 1 owner, 3 state, 4 last
 * used and 5 expires; without it, 2 state, 3 last used and 4 expires.
 */
export function tokenTableClass(withOwner: boolean): string {
  return [
    `[&>div:first-child]:min-h-0`,
    `max-sm:[&_:is(th,td)]:px-3`,
    withOwner
      ? `max-sm:[&_:is(th,td):is(:nth-child(1),:nth-child(3),:nth-child(4),:nth-child(5))]:hidden`
      : `max-sm:[&_:is(th,td):is(:nth-child(2),:nth-child(3),:nth-child(4))]:hidden`,
  ].join(` `)
}

/**
 * The columns of a token table: the owner (on the page, not on a person's tab), the name with its
 * group, access and creation day, the state, when it was last used and expires, and the revoke
 * button. An app's name also carries a badge, its host and the unchecked name it gives itself. On a
 * phone the name's cell also names the owner and the state ({@link tokenTableClass}).
 */
export function tokenColumns(
  { operatorId, onAsk, navigate, withOwner, t }: {
    operatorId: number
    onAsk: (target: AdminTokensConfirm) => void
    navigate?: Navigate
    withOwner: boolean
    /** The operator's language. */
    t: Translator<string>
  },
): DataTableColumn<AdminApiToken, never>[] {
  const never = <span class="text-sm text-muted">{t.t(`AdminApiTokens.never`)}</span>
  const columns: DataTableColumn<AdminApiToken, never>[] = [
    {
      id: "name",
      header: t.t(`AdminApiTokens.token`),
      render: (token) => (
        <span class="flex min-w-36 flex-col gap-1" data-e2e="admin-api-token-cell">
          <span class="font-medium wrap-anywhere" translate={false} data-e2e="admin-api-token-name">
            {token.name}
          </span>
          <span class="flex flex-wrap items-center gap-2 text-sm text-muted">
            {token.app && (
              <span data-e2e="admin-api-token-app">
                <Badge text={t.t(`AdminApiTokens.kindApp`)} tone="primary" variant="outline" />
              </span>
            )}
            {token.groupName === null
              ? <span>{t.t(`AdminApiTokens.deletedGroup`)}</span>
              : <span class="wrap-anywhere" translate={false}>{token.groupName}</span>}
            <AccessBadge access={token.access} />
          </span>
          {token.app?.host && token.app.host !== token.name && (
            <span class="text-sm text-muted wrap-anywhere" translate={false}>{token.app.host}</span>
          )}
          {token.app?.selfName && (
            <span class="text-sm text-muted wrap-anywhere">
              <Rich
                parts={t.parts(`AdminApiTokens.selfNamed`, { selfName: token.app.selfName })}
                tags={{ name: (text) => <bdi translate={false}>{text}</bdi> }}
              />
            </span>
          )}
          <span class="text-sm text-muted">
            <Rich
              parts={t.parts(`AdminApiTokens.created`)}
              tags={{ day: () => <Day at={token.createdAt} /> }}
            />
          </span>
          {/* A phone hides the owner and state columns, so the cell says both. */}
          <span
            class="flex flex-col gap-1 text-sm text-muted sm:hidden"
            data-e2e="admin-api-token-phone"
          >
            {withOwner && <OwnerLine owner={token.owner} />}
            <span>
              <Badge
                text={t.t(STATE_LABELS[token.state])}
                tone={stateTone(token.state)}
                variant="outline"
              />
            </span>
          </span>
        </span>
      ),
    },
    {
      id: "state",
      header: t.t(`AdminApiTokens.state`),
      render: (token) => <StateBadge state={token.state} />,
    },
    {
      id: "lastUsedAt",
      header: t.t(`AdminApiTokens.lastUsed`),
      render: (token) => token.lastUsedAt ? <Ago at={token.lastUsedAt} /> : never,
    },
    {
      id: "expiresAt",
      header: t.t(`AdminApiTokens.expires`),
      render: (token) =>
        token.revokedAt
          ? (
            <span class="text-sm text-muted">
              <Rich
                parts={t.parts(`AdminApiTokens.revokedOn`)}
                tags={{ day: () => <Day at={token.revokedAt!} /> }}
              />
            </span>
          )
          : token.expiresAt
          ? <Day at={token.expiresAt} />
          : never,
    },
    {
      id: "actions",
      header: t.t(`AdminApiTokens.actions`),
      align: "right",
      render: (token) =>
        token.state !== `live`
          ? null
          : token.owner.id === operatorId
          ? (
            <span class="block max-w-40 text-sm whitespace-normal text-muted wrap-anywhere">
              {t.t(`AdminApiTokens.manageInProfile`)}
            </span>
          )
          : (
            <Button
              variant="ghost"
              size="sm"
              // 44 px tall on a phone, the touch target of the house accessibility rules.
              class="max-sm:min-h-11"
              data-e2e={`admin-api-token-revoke-${token.id}`}
              aria-label={t.t(`AdminApiTokens.revokeLabel`, { name: token.name })}
              onClick={() => onAsk({ kind: "revoke", token })}
            >
              {t.t(`AdminApiTokens.revoke`)}
            </Button>
          ),
    },
  ]
  if (!withOwner) return columns
  return [
    {
      id: "owner",
      header: t.t(`AdminApiTokens.owner`),
      render: (token) => <OwnerCell owner={token.owner} navigate={navigate} />,
    },
    ...columns,
  ]
}

/** After a page change the list is new: moves focus to `target`, so the reader starts at the list. */
export function useFocusAfterPage(page: number | undefined, target: RefObject<HTMLElement>): void {
  const shown = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (page === undefined) return
    if (shown.current !== undefined && shown.current !== page) target.current?.focus()
    shown.current = page
  }, [page])
}

/**
 * Moves focus to `target` once a confirmed revoke or removal succeeded: the dialog closes after a
 * pending request, with no error. The row's button that opened the dialog is gone then (a revoked
 * token has no Revoke), so the dialog's own focus restore would leave focus on the page's body. A
 * cancel, or a refusal that keeps the dialog open, leaves focus where the dialog puts it.
 */
export function useFocusAfterConfirm(
  confirm: Pick<AdminTokensConfirmState, "error" | "pending"> & { target: unknown },
  target: RefObject<HTMLElement>,
): void {
  const wasPending = useRef(false)
  useEffect(() => {
    if (wasPending.current && confirm.target === null && confirm.error === null) {
      target.current?.focus()
    }
    wasPending.current = confirm.pending
  }, [confirm])
}

/** The confirm dialog of a revoke or a device removal: what it does, and why the API refused. */
export function AdminTokensConfirmDialog(
  { confirm, onClose, onConfirm }: {
    confirm: AdminTokensConfirmState
    onClose: () => void
    onConfirm: () => void
  },
): JSX.Element | null {
  const { target, error, pending } = confirm
  const t = useAdminText()
  if (!target) return null
  const strong = (text: string) => (
    <strong class="wrap-anywhere">
      <bdi translate={false}>{text}</bdi>
    </strong>
  )
  const copy = target.kind === "revoke"
    ? {
      title: t.t(
        target.token.app ? `AdminApiTokens.revokeAppTitle` : `AdminApiTokens.revokeTitle`,
      ),
      text: (
        <Rich
          parts={t.parts(
            target.token.app ? `AdminApiTokens.revokeAppText` : `AdminApiTokens.revokeText`,
            {
              token: target.token.name,
              owner: adminUserName({ ...target.token.owner }, t),
            },
          )}
          tags={{
            token: strong,
            owner: (text) => <bdi translate={false}>{text}</bdi>,
          }}
        />
      ),
      submit: t.t(`AdminApiTokens.revoke`),
      busy: t.t(`AdminApiTokens.revoking`),
    }
    : {
      title: t.t(`AdminApiTokens.removeDeviceTitle`),
      text: (
        <Rich
          parts={t.parts(`AdminApiTokens.removeDeviceText`, { device: target.label })}
          tags={{ device: strong }}
        />
      ),
      submit: t.t(`AdminApiTokens.remove`),
      busy: t.t(`AdminApiTokens.removing`),
    }
  return (
    <ConfirmDialog
      title={copy.title}
      tone="danger"
      confirmLabel={copy.submit}
      busy={pending}
      busyLabel={copy.busy}
      onConfirm={() => {
        onConfirm()
        return false
      }}
      onCancel={onClose}
      dataE2E="admin-api-tokens-dialog"
      confirmDataE2E="admin-api-tokens-confirm"
    >
      <Stack>
        <p class="text-sm text-muted">{copy.text}</p>
        <ErrorState message={error} />
      </Stack>
    </ConfirmDialog>
  )
}

/** A token's access, worded and coloured as the person's own token list shows it. */
export function AccessBadge({ access }: { access: ApiTokenAccess }): JSX.Element {
  const write = access === ApiTokenAccess.WRITE
  const t = useAdminText()
  return (
    <Badge
      text={t.t(write ? `AdminApiTokens.readWrite` : `AdminApiTokens.readOnly`)}
      tone={write ? "warning" : "neutral"}
      variant="outline"
    />
  )
}

/** A token's state: a live one is good news, a revoked one stands out, an expired one stays quiet. */
export function StateBadge({ state }: { state: AdminApiTokenState }): JSX.Element {
  const t = useAdminText()
  return (
    <span data-e2e={`admin-api-token-state-${state}`}>
      <Badge text={t.t(STATE_LABELS[state])} tone={stateTone(state)} variant="outline" />
    </span>
  )
}

function stateTone(state: AdminApiTokenState): "success" | "danger" | "neutral" {
  return state === "live" ? "success" : state === "revoked" ? "danger" : "neutral"
}

/**
 * The owner inside a token's cell on a phone, as the groups list names a group's owner there: the
 * name, then the address when the name is not already it. The link to their page is the owner
 * column's, which a phone hides.
 */
export function OwnerLine({ owner }: { owner: AdminApiTokenOwner }): JSX.Element {
  const t = useAdminText()
  const name = adminUserName({ ...owner }, t)
  return (
    <span class="flex flex-col">
      <span class="wrap-anywhere">
        <Rich
          parts={t.parts(`AdminApiTokens.ownerLine`, { name })}
          tags={{
            name: (text) => <bdi class="font-medium text-foreground" translate={false}>{text}</bdi>,
          }}
        />
      </span>
      {owner.email && owner.email !== name && (
        <span class="wrap-anywhere" translate={false}>{owner.email}</span>
      )}
    </span>
  )
}

/** A day, with the exact moment for a machine and on hover. */
export function Day({ at }: { at: string }): JSX.Element {
  return <OnDay class="whitespace-nowrap text-sm" at={at} />
}

/** A moment as "3 days ago", with the exact time for a machine and on hover. */
export function Ago({ at }: { at: string }): JSX.Element {
  return <When class="whitespace-nowrap text-sm" at={at} />
}

/** The owner column: their avatar, their name as the link to their page, and their address. */
export function OwnerCell(
  { owner, navigate }: { owner: AdminApiTokenOwner; navigate?: Navigate },
): JSX.Element {
  const name = adminUserName({ ...owner }, useAdminText())
  return (
    // At least 12rem wide: on a phone the table scrolls sideways instead of squeezing the name.
    <div class="flex min-w-48 items-center gap-3">
      <Avatar name={name} size="sm" />
      <div class="flex min-w-0 flex-col">
        <Link
          href={`${ADMIN_PATHS.user(owner.id)}?tab=api-tokens`}
          navigate={navigate}
          class="pc-link font-medium wrap-anywhere"
          translate={false}
          data-e2e={`admin-api-token-owner-${owner.id}`}
        >
          {name}
        </Link>
        {/* A person with no name is shown by their address already. */}
        {owner.email && owner.email !== name && (
          <span class="text-sm text-muted wrap-anywhere" translate={false}>
            {owner.email}
          </span>
        )}
      </div>
    </div>
  )
}

/** A list in the person page's bordered style, or a card with one quiet line when it is empty. */
export function PanelRows(
  { empty, dataE2E, children }: { empty: string; dataE2E: string; children: ComponentChildren[] },
): JSX.Element {
  if (children.length === 0) {
    return (
      // The list's card with one quiet line in its body's place: no dashed box inside the page.
      <Card data-e2e={dataE2E}>
        <EmptyState inset description={empty} />
      </Card>
    )
  }
  return (
    <ul
      class="divide-y divide-subtle overflow-hidden rounded-lg border border-subtle bg-surface"
      data-e2e={dataE2E}
    >
      {children}
    </ul>
  )
}

/** One row of {@link PanelRows}. */
export const PANEL_ROW = "flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
