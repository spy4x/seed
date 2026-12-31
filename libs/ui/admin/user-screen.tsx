import type { ComponentChildren, JSX } from "preact"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { Tabs } from "@spy4x/preact-ui/tabs"
import {
  ADMIN_PICTURE_PATH,
  type AdminUserDetail,
  canChangeRoles,
  canOpenAdmin,
  pictureUrl,
  shownPictureId,
  type UserRole,
} from "@domain/identity"
import { ADMIN_PATHS } from "./frame.tsx"
import { adminUserName, adminUserSubtitle, roleLabel, roleTone } from "./users-screen.tsx"
import { type Navigate } from "../shell/progressive.tsx"
import { When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { SCROLLING_TABS } from "../shell/tab-row.ts"
import { type AdminPageCommand, adminPageCommand } from "./palette-commands.ts"
import { Activity, Groups, Methods, Overview, Sessions, telegramOf } from "./user-tabs.tsx"
import { ActionDialog } from "./user-dialog.tsx"
export {
  AUDIT_EVENTS,
  auditDetail,
  auditEventTitle,
  auditTone,
  identifiedAuditTitle,
  telegramOf,
} from "./user-tabs.tsx"

/** What an operator can do to a person; each is confirmed in a dialog first. */
export type AdminAction =
  | "block"
  | "unblock"
  | "end-sessions"
  | "end-session"
  | "change-role"
  | "password-reset"
  | "reset-totp"
  | "delete-guest"
  | "unlink-telegram"
  | "remove-picture"
  | "view-as"

/** What an action needs besides its name: the session to end, or the role to give. */
export interface AdminActionInput {
  sessionId?: number
  role?: UserRole
}

/** The signed-in operator, as far as the page needs them. */
export interface AdminOperator {
  id: number
  role: UserRole
}

/**
 * The address a password-reset email would go to, or `null` when the person has no password with
 * an address. The API answers the same on its own; this only says so before the operator asks.
 */
export function resetAddress(detail: Pick<AdminUserDetail, "methods">): string | null {
  return detail.methods.find((method) => method.method === "password" && method.email)?.email ??
    null
}

/**
 * Whether `operator` may act on the person: never on themselves, and never on a role at or above
 * their own. The API decides the same on its own; this only hides what it would refuse.
 */
export function canActOn(operator: Pick<AdminOperator, "id" | "role">, user: {
  id: number
  role: UserRole
}): boolean {
  return operator.id !== user.id && user.role < operator.role
}

/** What decides "View as this person" besides the two people. */
export interface ViewAsSetup {
  /** Whether the API offers it: `GET /api/admin/modules` lists `view-as`. */
  on: boolean
  /** Whether the operator is the public demo's admin account. */
  demo: boolean
}

/**
 * Why the operator cannot open a read-only view of the person, or `null` when they can. `absent`
 * hides the menu entry; any other answer is the catalog key of the reason under the disabled one.
 * The API decides the same on its own; this only says so before the operator asks.
 */
export function viewAsBlock(
  setup: ViewAsSetup | undefined,
  operator: AdminOperator,
  user: { id: number; role: UserRole; blockedAt: string | null },
): string | null {
  if (!setup?.on || !canActOn(operator, user)) return `absent`
  if (canOpenAdmin(user.role)) return `AdminUser.viewAsOperator`
  if (user.blockedAt) return `AdminUser.viewAsBlocked`
  if (setup.demo) return `AdminUser.viewAsDemo`
  return null
}

/** The person page's own tabs, in order. A module may add more after them. */
export const ADMIN_USER_TABS = ["overview", "methods", "sessions", "groups", "activity"] as const

/** One of {@link ADMIN_USER_TABS}. */
export type AdminUserTab = typeof ADMIN_USER_TABS[number]

/** The catalog key of each of the page's own tabs, as the tab row names it. */
const TAB_KEYS: Record<AdminUserTab, string> = {
  overview: `AdminUser.overview`,
  methods: `AdminUser.methods`,
  sessions: `AdminUser.sessions`,
  groups: `AdminUser.groups`,
  activity: `AdminUser.activity`,
}

/** Extra words for the person page's commands, in English and Russian. */
const USER_COMMAND_ALIASES: Readonly<Record<string, readonly string[]>> = {
  block: [`ban`, `suspend`, `lock`, `заблокировать`, `забанить`],
  unblock: [`unban`, `restore access`, `unlock`, `разблокировать`],
  "end-sessions": [`sign out everywhere`, `log out`, `revoke sessions`, `завершить сеансы`],
  "change-role": [`role`, `promote`, `make admin`, `роль`, `сменить роль`],
  "password-reset": [`reset password`, `forgot password`, `сбросить пароль`],
  "view-as": [`impersonate`, `read-only view`, `support view`, `открыть как`, `просмотр аккаунта`],
}

/**
 * The person page's commands for the admin palette: one per tab, the page's own and then the
 * modules' (`extraTabs`, each named by its catalog key), and the "More actions" menu's View as this
 * person, Block or Unblock, End all sessions, Change role and Send password reset. Each runs what
 * its tab or menu entry runs, so an action only opens its confirmation dialog. The tabs come
 * first, so an empty query preselects a tab and Enter opens no confirmation. The actions follow the
 * menu's own rules: none for the operator themselves or a role at or above theirs, Change role for an
 * administrator only, Send password reset only with an address to send it to, and View as this
 * person only while its entry is enabled. None while the person is not shown.
 */
export function adminUserPageCommands(
  t: Translator<string>,
  page: {
    detail: AdminUserDetail | null
    operator: AdminOperator
    extraTabs: readonly { id: string; key: string }[]
    viewAs?: ViewAsSetup
  },
  ports: { onTab: (tab: string) => void; onOpenDialog: (action: AdminAction) => void },
): AdminPageCommand[] {
  const { detail, operator } = page
  if (!detail) return []
  const tabs = [
    ...ADMIN_USER_TABS.map((id) => ({ id, key: TAB_KEYS[id] })),
    ...page.extraTabs,
  ].map((tab) =>
    adminPageCommand(t, `user-tab-${tab.id}`, tab.key, () => ports.onTab(tab.id), [
      `tab`,
      `вкладка`,
    ])
  )
  const action = (id: AdminAction, key: string) =>
    adminPageCommand(
      t,
      `user-${id}`,
      key,
      () => ports.onOpenDialog(id),
      USER_COMMAND_ALIASES[id],
    )
  const { user } = detail
  const actions = canActOn(operator, user)
    ? [
      ...(viewAsBlock(page.viewAs, operator, user) === null
        ? [action(`view-as`, `AdminUser.viewAs`)]
        : []),
      user.blockedAt ? action(`unblock`, `AdminUser.unblock`) : action(`block`, `AdminUser.block`),
      action(`end-sessions`, `AdminUser.endAllSessions`),
      ...(canChangeRoles(operator.role) ? [action(`change-role`, `AdminUser.changeRole`)] : []),
      ...(resetAddress(detail) === null ? [] : [action(`password-reset`, `AdminUser.sendReset`)]),
    ]
    : []
  return [...tabs, ...actions]
}

/** A tab a module adds to the person page (`apps/admin/src/modules/`): its id, name and content. */
export interface AdminExtraTab {
  id: string
  label: string
  content: ComponentChildren
}

export interface AdminUserScreenProps {
  /** The person, or `null` while it loads or when it could not be read. */
  detail: AdminUserDetail | null
  /** Why the person could not be read, or `null`. */
  error: string | null
  operator: AdminOperator
  /** What decides "View as this person"; left out, the menu has no such entry. */
  viewAs?: ViewAsSetup
  /** The tab shown: one of {@link ADMIN_USER_TABS} or an extra tab's id. */
  tab: string
  onTab: (tab: string) => void
  /** The modules' tabs, after the page's own. */
  extraTabs?: readonly AdminExtraTab[]
  /** The action whose dialog is open, or `null`. */
  dialog: AdminAction | null
  /** The session the open "end-session" dialog ends. */
  dialogSessionId?: number | null
  /** The operator opened an action's dialog; "end-session" names its session. */
  onOpenDialog: (action: AdminAction, sessionId?: number) => void
  /** The operator closed the dialog: the app drops its error. */
  onCloseDialog: () => void
  /** Why the API refused the open dialog's action, shown under its text, or `null`. */
  actionError: string | null
  pending: boolean
  /** The operator confirmed the open dialog's action, with the session or the role it needs. */
  onAction: (action: AdminAction, input?: AdminActionInput) => void
  navigate?: Navigate
  /** The moment the person's local time is shown for; the page's render time by default. */
  now?: Date
}

/**
 * One person in the admin app: a header card with their avatar, name, badges and the one
 * "More actions" menu, then tabs for their account, how they sign in, their sessions, their groups
 * and their activity, plus any tab a module adds. The menu opens a read-only view of the person's
 * app, blocks, unblocks, ends every session, sends a password-reset email, turns off two-factor when
 * it is on and, for an administrator, changes the role; the Sessions tab ends one session or all.
 * Each is confirmed in a dialog. No password is asked: the audit trail records who acted.
 */
export function AdminUserScreen(props: AdminUserScreenProps): JSX.Element {
  const { detail, error, operator, dialog, navigate } = props
  const t = useAdminText()
  const back = { href: ADMIN_PATHS.users, label: t.t(`AdminUser.back`) }

  if (!detail) {
    return (
      <Stack>
        <PageHeader title={t.t(`AdminUser.title`)} back={back} navigate={navigate} />
        {error
          ? <ErrorState message={error} dataE2E="admin-user-error" />
          : (
            <div role="status" aria-label={t.t(`AdminUser.loading`)}>
              <LoadingSkeleton rows={4} />
            </div>
          )}
      </Stack>
    )
  }

  const { user } = detail
  const actOn = canActOn(operator, user)
  const address = resetAddress(detail)
  const viewAsOff = viewAsBlock(props.viewAs, operator, user)
  const menu = actOn && (
    <>
      {viewAsOff !== `absent` && (
        <DropdownItem
          dataE2E="admin-view-as-open"
          disabled={viewAsOff !== null}
          onClick={() => props.onOpenDialog("view-as")}
        >
          <span class="flex flex-col">
            {t.t(`AdminUser.viewAs`)}
            {viewAsOff !== null && <span class="text-xs text-muted">{t.t(viewAsOff)}</span>}
          </span>
        </DropdownItem>
      )}
      {user.blockedAt
        ? (
          <DropdownItem dataE2E="admin-unblock-open" onClick={() => props.onOpenDialog("unblock")}>
            {t.t(`AdminUser.unblock`)}
          </DropdownItem>
        )
        : (
          <DropdownItem dataE2E="admin-block-open" onClick={() => props.onOpenDialog("block")}>
            {t.t(`AdminUser.block`)}
          </DropdownItem>
        )}
      <DropdownItem
        dataE2E="admin-end-sessions-open"
        onClick={() => props.onOpenDialog("end-sessions")}
      >
        {t.t(`AdminUser.endAllSessions`)}
      </DropdownItem>
      <DropdownItem
        dataE2E="admin-password-reset-open"
        disabled={address === null}
        onClick={() => props.onOpenDialog("password-reset")}
      >
        <span class="flex flex-col">
          {t.t(`AdminUser.sendReset`)}
          {address === null && (
            <span class="text-xs text-muted">{t.t(`AdminUser.noResetAddress`)}</span>
          )}
        </span>
      </DropdownItem>
      {detail.twoFactorOn && (
        <DropdownItem
          dataE2E="admin-reset-totp-open"
          onClick={() => props.onOpenDialog("reset-totp")}
        >
          {t.t(`AdminUser.resetTotp`)}
        </DropdownItem>
      )}
      {telegramOf(detail) && (
        <DropdownItem
          dataE2E="admin-unlink-telegram-open"
          onClick={() => props.onOpenDialog("unlink-telegram")}
        >
          {t.t(`AdminUser.unlinkTelegram`)}
        </DropdownItem>
      )}
      {user.pictureId && (
        <DropdownItem
          dataE2E="admin-remove-picture-open"
          onClick={() => props.onOpenDialog("remove-picture")}
        >
          {t.t(`AdminUser.removePicture`)}
        </DropdownItem>
      )}
      {user.guestSince && (
        <DropdownItem
          dataE2E="admin-delete-guest-open"
          onClick={() => props.onOpenDialog("delete-guest")}
        >
          {t.t(`AdminUser.deleteGuest`)}
        </DropdownItem>
      )}
      {canChangeRoles(operator.role) && (
        <DropdownItem
          dataE2E="admin-change-role-open"
          onClick={() => props.onOpenDialog("change-role")}
        >
          {t.t(`AdminUser.changeRole`)}
        </DropdownItem>
      )}
    </>
  )

  const name = adminUserName(user, t)
  const tabs = [
    {
      id: "overview",
      label: t.t(`AdminUser.overview`),
      content: <Overview detail={detail} now={props.now ?? new Date()} />,
    },
    { id: "methods", label: t.t(`AdminUser.methods`), content: <Methods detail={detail} /> },
    {
      id: "sessions",
      label: <TabLabel text={t.t(`AdminUser.sessions`)} count={detail.sessions.length} />,
      content: (
        <Sessions
          detail={detail}
          onEnd={actOn ? (sessionId) => props.onOpenDialog("end-session", sessionId) : undefined}
          onEndAll={actOn ? () => props.onOpenDialog("end-sessions") : undefined}
        />
      ),
    },
    {
      id: "groups",
      label: <TabLabel text={t.t(`AdminUser.groups`)} count={detail.groups.length} />,
      content: <Groups detail={detail} navigate={navigate} />,
    },
    { id: "activity", label: t.t(`AdminUser.activity`), content: <Activity detail={detail} /> },
    ...(props.extraTabs ?? []),
  ]
  const active = tabs.some((tab) => tab.id === props.tab) ? props.tab : "overview"

  return (
    <Stack>
      <PageHeader
        title={name}
        subtitle={adminUserSubtitle(user) ?? undefined}
        mark={
          <Avatar
            name={name}
            src={pictureUrl(shownPictureId(user), ADMIN_PICTURE_PATH)}
            size="md"
          />
        }
        back={back}
        navigate={navigate}
        menu={menu || undefined}
        menuDataE2E="admin-user-menu"
        titleDataE2E="admin-user-title"
      />
      <div
        class="flex flex-col gap-4 rounded-xl border border-subtle bg-surface p-4"
        data-e2e="admin-user-card"
      >
        <div class="flex flex-wrap items-center gap-2">
          <Badge text={roleLabel(t, user.role)} tone={roleTone(user.role)} />
          {user.blockedAt
            ? (
              <span data-e2e="admin-user-status">
                <Badge text={t.t(`AdminUser.blocked`)} tone="danger" />
              </span>
            )
            : (
              <span data-e2e="admin-user-status">
                <Badge text={t.t(`AdminUser.active`)} tone="success" />
              </span>
            )}
          {user.guestSince && (
            <span data-e2e="admin-user-guest">
              <Badge text={t.t(`AdminUser.guest`)} tone="neutral" variant="outline" />
            </span>
          )}
          {operator.id === user.id && (
            <Badge text={t.t(`AdminUser.you`)} tone="neutral" variant="outline" />
          )}
        </div>
        {user.guestSince && (
          <p class="text-sm text-muted" data-e2e="admin-user-guest-note">
            {t.t(`AdminUser.guestNote`)}
          </p>
        )}
        <FactList
          class="-my-3"
          facts={[
            { label: t.t(`AdminUser.created`), value: <When at={user.createdAt} /> },
            {
              label: t.t(`AdminUser.lastSeen`),
              value: user.lastSeenAt ? <When at={user.lastSeenAt} /> : t.t(`AdminUser.never`),
            },
            { label: t.t(`AdminUser.sessions`), value: detail.sessions.length },
            { label: t.t(`AdminUser.groups`), value: detail.groups.length },
          ]}
        />
        {user.blockedAt && (
          <Notice tone="danger" data-e2e="admin-user-blocked-notice">
            <Rich
              parts={t.parts(`AdminUser.blockedNotice`)}
              tags={{ when: () => <When at={user.blockedAt!} /> }}
            />
          </Notice>
        )}
        {/* The operator's own page says nothing about it: the "You" badge already does (rule 3). */}
        {!actOn && operator.id !== user.id && (
          <p class="text-sm text-muted" data-e2e="admin-user-no-actions">
            {t.t(`AdminUser.noActions`)}
          </p>
        )}
      </div>

      {
        /*
        One row that scrolls sideways: eight tabs wrapped onto three rows on a phone. The arrow keys
        still move between them, and focus scrolls the chosen tab into view (`SCROLLING_TABS`).
      */
      }
      <Tabs
        tabs={tabs}
        active={active}
        onChange={props.onTab}
        lazy
        label={t.t(`AdminUser.tabs`)}
        {...SCROLLING_TABS}
        panelClass="pt-4"
        tabDataE2E="admin-user-tab"
      />

      {actOn && dialog && (
        <ActionDialog
          action={dialog}
          detail={detail}
          address={address}
          operator={operator}
          sessionId={props.dialogSessionId ?? null}
          actionError={props.actionError}
          pending={props.pending}
          onAction={props.onAction}
          onCloseDialog={props.onCloseDialog}
          navigate={navigate}
        />
      )}
    </Stack>
  )
}

/** A tab's name with how many rows it holds. */
function TabLabel({ text, count }: { text: string; count: number }): JSX.Element {
  return (
    <span class="inline-flex items-center gap-2">
      {text}
      <span class="rounded-full bg-canvas px-2 text-xs text-muted">{count}</span>
    </span>
  )
}
