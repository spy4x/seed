import type { JSX } from "preact"
import { useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DataTable, type DataTableColumn } from "@spy4x/preact-ui/data-table"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { AdminAppCredentials, AdminAppCredentialsListResponse } from "@domain/api-tokens"
import {
  ADMIN_API_TOKENS_PATH,
  Day,
  OwnerCell,
  OwnerLine,
  useFocusAfterConfirm,
  useFocusAfterPage,
} from "./api-tokens-screen.tsx"
import { adminUserName } from "./users-screen.tsx"
import { useAdminText } from "../shell/i18n.ts"
import type { Navigate } from "../shell/progressive.tsx"

/** The delete dialog: the credentials it names, why the API refused, and whether it is sending. */
export interface AdminAppCredentialsConfirmState {
  target: AdminAppCredentials | null
  error: string | null
  pending: boolean
}

export interface AdminAppCredentialsScreenProps {
  /** The page of credentials, or `null` while it loads. */
  list: AdminAppCredentialsListResponse | null
  pending: boolean
  /** Why the list could not be read, or `null`. */
  error: string | null
  /** The signed-in operator's id: their own credentials offer no Delete here, as the API refuses. */
  operatorId: number
  onPage: (page: number) => void
  confirm: AdminAppCredentialsConfirmState
  onAsk: (target: AdminAppCredentials) => void
  onCloseConfirm: () => void
  onConfirm: () => void
  navigate?: Navigate
}

/**
 * `/api-tokens/apps`: every Client ID people created for an app, newest first, with its owner and
 * the address the app sends them back to, and Delete behind a confirm. The secret is never here:
 * the API stores only its hash. Below `sm` only the name's cell and Delete stay; the cell then says
 * the rest.
 */
export function AdminAppCredentialsScreen(props: AdminAppCredentialsScreenProps): JSX.Element {
  const { list, pending, error, onPage } = props
  const t = useAdminText()
  const heading = useRef<HTMLDivElement>(null)
  useFocusAfterPage(list?.page, heading)
  useFocusAfterConfirm(props.confirm, heading)
  return (
    <Stack>
      <PageHeader
        title={t.t(`AdminAppCredentials.title`)}
        subtitle={t.t(`AdminAppCredentials.subtitle`)}
        titleDataE2E="admin-app-credentials-title"
        back={{ href: ADMIN_API_TOKENS_PATH, label: t.t(`AdminOperatorTokens.back`) }}
        navigate={props.navigate}
      />
      <ErrorState message={error} />
      {list === null
        ? !error && (
          <div role="status" aria-label={t.t(`AdminAppCredentials.loading`)}>
            <LoadingSkeleton rows={5} />
          </div>
        )
        : (
          <div
            ref={heading}
            tabIndex={-1}
            // Not a region: the table is one of the same name while it scrolls sideways.
            role="group"
            aria-label={t.t(`AdminAppCredentials.title`)}
            aria-busy={pending}
            class="rounded-xl focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
            data-e2e="admin-app-credentials-list"
          >
            <DataTable
              mode="server"
              class={TABLE_CLASS}
              columns={columns({ ...props, t })}
              rows={list.credentials}
              sort={[]}
              onSortChange={() => {}}
              caption={t.t(`AdminAppCredentials.title`)}
              captionHidden
              rowKey={(row) => row.id}
              empty={
                <EmptyState
                  inset
                  headingLevel={2}
                  title={t.t(`AdminAppCredentials.none`)}
                  description={t.t(`AdminAppCredentials.noneHint`)}
                />
              }
              paging={{
                page: list.page,
                pageSize: list.pageSize,
                total: list.total,
                onChange: onPage,
                label: t.t(`AdminAppCredentials.pages`),
              }}
            />
          </div>
        )}
      <DeleteDialog
        confirm={props.confirm}
        onClose={props.onCloseConfirm}
        onConfirm={props.onConfirm}
      />
    </Stack>
  )
}

/** Below `sm` the columns 2 to 4 hide, so nothing scrolls sideways, as on the tokens page. */
const TABLE_CLASS = [
  `[&>div:first-child]:min-h-0`,
  `max-sm:[&_:is(th,td)]:px-3`,
  `max-sm:[&_:is(th,td):is(:nth-child(2),:nth-child(3),:nth-child(4))]:hidden`,
].join(` `)

function columns(
  { operatorId, onAsk, navigate, t }: AdminAppCredentialsScreenProps & { t: Translator<string> },
): DataTableColumn<AdminAppCredentials, never>[] {
  return [
    {
      id: `name`,
      header: t.t(`AdminAppCredentials.name`),
      render: (row) => (
        <span class="flex min-w-36 flex-col gap-1">
          <span
            class="font-medium wrap-anywhere"
            translate={false}
            data-e2e="admin-app-credentials-name"
          >
            {row.name}
          </span>
          <span class="text-xs text-muted wrap-anywhere">
            {t.t(`AdminAppCredentials.clientId`)}:{" "}
            <span class="font-mono" dir="ltr" translate={false}>{row.id}</span>
          </span>
          {/* A phone hides the other columns, so the cell says them. */}
          <span class="flex flex-col gap-1 text-sm text-muted sm:hidden">
            <OwnerLine owner={row.owner} />
            <span class="wrap-anywhere" dir="ltr" translate={false}>{row.redirectUri}</span>
            <span>
              <Rich
                parts={t.parts(`AdminApiTokens.created`)}
                tags={{ day: () => <Day at={row.createdAt} /> }}
              />
            </span>
          </span>
        </span>
      ),
    },
    {
      id: `owner`,
      header: t.t(`AdminApiTokens.owner`),
      render: (row) => <OwnerCell owner={row.owner} navigate={navigate} />,
    },
    {
      id: `redirectUri`,
      header: t.t(`AdminAppCredentials.redirect`),
      render: (row) => (
        <span class="block min-w-48 text-sm wrap-anywhere" dir="ltr" translate={false}>
          {row.redirectUri}
        </span>
      ),
    },
    {
      id: `createdAt`,
      header: t.t(`AdminAppCredentials.created`),
      render: (row) => <Day at={row.createdAt} />,
    },
    {
      id: `actions`,
      header: t.t(`AdminApiTokens.actions`),
      align: `right`,
      render: (row) =>
        row.owner.id === operatorId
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
              data-e2e={`admin-app-credentials-delete-${row.id}`}
              aria-label={t.t(`AdminAppCredentials.deleteLabel`, { name: row.name })}
              onClick={() => onAsk(row)}
            >
              {t.t(`AdminAppCredentials.delete`)}
            </Button>
          ),
    },
  ]
}

function DeleteDialog(
  { confirm, onClose, onConfirm }: {
    confirm: AdminAppCredentialsConfirmState
    onClose: () => void
    onConfirm: () => void
  },
): JSX.Element | null {
  const { target, error, pending } = confirm
  const t = useAdminText()
  if (!target) return null
  return (
    <ConfirmDialog
      title={t.t(`AdminAppCredentials.deleteTitle`)}
      tone="danger"
      confirmLabel={t.t(`AdminAppCredentials.delete`)}
      busy={pending}
      busyLabel={t.t(`AdminAppCredentials.deleting`)}
      onConfirm={() => {
        onConfirm()
        return false
      }}
      onCancel={onClose}
      dataE2E="admin-app-credentials-dialog"
      confirmDataE2E="admin-app-credentials-confirm"
    >
      <Stack>
        <p class="text-sm text-muted">
          <Rich
            parts={t.parts(`AdminAppCredentials.deleteText`, {
              name: target.name,
              owner: adminUserName({ ...target.owner }, t),
            })}
            tags={{
              name: (text) => (
                <strong class="wrap-anywhere">
                  <bdi translate={false}>{text}</bdi>
                </strong>
              ),
              owner: (text) => <bdi translate={false}>{text}</bdi>,
            }}
          />
        </p>
        <ErrorState message={error} />
      </Stack>
    </ConfirmDialog>
  )
}
