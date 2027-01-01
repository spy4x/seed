import type { JSX } from "preact"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Badge } from "@spy4x/preact-ui/badge"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { Cluster, Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { SettingGroup, SettingList, SettingRow } from "@spy4x/preact-ui/setting-row"
import { Timeline, type TimelineTone } from "@spy4x/preact-ui/timeline"
import type { BillingAuditEvent } from "@domain/billing"
import {
  ADMIN_PICTURE_PATH,
  type AdminUserDetail,
  type AdminUserRow,
  AuthAuditEventType,
  PICTURE_AUDIT,
  PictureState,
  pictureUrl,
  shownPictureId,
  SIGN_IN_LINK_METHOD,
  TELEGRAM_METHOD,
} from "@domain/identity"
import { groupRoleLabel } from "./groups-list.tsx"
import { BILLING_AUDIT_LABELS } from "./billing-list.tsx"
import { adminUserName, roleLabel } from "./users-screen.tsx"
import { type Navigate } from "../shell/progressive.tsx"
import { OnDay, When } from "@spy4x/preact-ui/format"
import { AdminPreferencesGroup } from "../profile/preferences.tsx"
import { Rich } from "@spy4x/preact-ui/i18n"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { useAdminText } from "../shell/i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"

/**
 * Each audit event's dot on the Activity timeline. Routine events stay neutral; a new or restored
 * account is good news; anything that takes access away or may be an attack is a warning; a block
 * is the one danger. The title still says what happened, so the colour is never the only sign.
 */
const AUDIT_TONES: Record<AuthAuditEventType, TimelineTone> = {
  [AuthAuditEventType.SIGNED_UP]: "success",
  [AuthAuditEventType.SIGNED_IN]: "neutral",
  [AuthAuditEventType.SIGNED_OUT]: "neutral",
  [AuthAuditEventType.PROFILE_UPDATED]: "neutral",
  [AuthAuditEventType.ACCOUNT_DELETION_REQUESTED]: "warning",
  [AuthAuditEventType.ACCOUNT_RESTORED]: "success",
  [AuthAuditEventType.SESSIONS_ENDED]: "warning",
  [AuthAuditEventType.API_TOKEN_CREATED]: "neutral",
  [AuthAuditEventType.API_TOKEN_USED]: "neutral",
  [AuthAuditEventType.API_TOKEN_REVOKED]: "warning",
  [AuthAuditEventType.API_TOKENS_PURGED]: "neutral",
  [AuthAuditEventType.API_TOKEN_REFUSED]: "warning",
  [AuthAuditEventType.APP_APPROVED]: "neutral",
  [AuthAuditEventType.APP_REVOKED]: "warning",
  [AuthAuditEventType.APP_CREDENTIALS_CREATED]: "neutral",
  [AuthAuditEventType.APP_CREDENTIALS_DELETED]: "warning",
  [AuthAuditEventType.SIGN_IN_METHOD_LINKED]: "neutral",
  [AuthAuditEventType.SIGN_IN_METHOD_UNLINKED]: "warning",
  [AuthAuditEventType.SIGN_IN_METHODS_KEPT]: "neutral",
  [AuthAuditEventType.EMAIL_CHANGED]: "warning",
  [AuthAuditEventType.UNCONFIRMED_ADDRESS_TAKEN]: "warning",
  [AuthAuditEventType.USER_BLOCKED]: "danger",
  [AuthAuditEventType.USER_UNBLOCKED]: "success",
  [AuthAuditEventType.PUSH_DEVICE_REMOVED]: "warning",
  [AuthAuditEventType.NEWSLETTER_SUBSCRIBER_REMOVED]: "warning",
  [AuthAuditEventType.NEWSLETTER_CONFIRMATION_RESENT]: "neutral",
  [AuthAuditEventType.NEWSLETTER_SUBSCRIBERS_EXPORTED]: "neutral",
  [AuthAuditEventType.USER_ROLE_CHANGED]: "warning",
  [AuthAuditEventType.PASSWORD_RESET_SENT]: "neutral",
  [AuthAuditEventType.USERS_EXPORTED]: "neutral",
  [AuthAuditEventType.SIGN_IN_METHOD_RENAMED]: "neutral",
  [AuthAuditEventType.GUEST_STARTED]: "neutral",
  [AuthAuditEventType.GUEST_KEPT]: "success",
  [AuthAuditEventType.GUEST_DELETED_BY_OPERATOR]: "warning",
  [AuthAuditEventType.TELEGRAM_LINKED]: "neutral",
  [AuthAuditEventType.TELEGRAM_UNLINKED]: "warning",
  [AuthAuditEventType.PICTURE_REMOVED_BY_OPERATOR]: "warning",
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED]: "neutral",
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED]: "neutral",
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED]: "warning",
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_REFUSED]: "warning",
  [AuthAuditEventType.OPERATOR_TOKEN_CREATED]: "neutral",
  [AuthAuditEventType.OPERATOR_TOKEN_REVOKED]: "warning",
  [AuthAuditEventType.OPERATOR_TOKEN_REFUSED]: "warning",
  [AuthAuditEventType.OPERATOR_TOKEN_MCP_CALL]: "neutral",
  [AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR]: "warning",
  [AuthAuditEventType.VIEW_AS_STARTED]: "warning",
  [AuthAuditEventType.VIEW_AS_ENDED]: "neutral",
}

/** An audit event's tone on the Activity timeline; an event this page does not know is neutral. */
export function auditTone(eventType: AuthAuditEventType): TimelineTone {
  return AUDIT_TONES[eventType] ?? "neutral"
}

/**
 * What each audit row says happened, as a catalog key per event code: the audit log uses the
 * same words. Each title is one whole message, never built from parts.
 */
export const AUDIT_EVENTS: Record<AuthAuditEventType, string> = {
  [AuthAuditEventType.SIGNED_UP]: `AdminAuditEvent.signedUp`,
  [AuthAuditEventType.SIGNED_IN]: `AdminAuditEvent.signedIn`,
  [AuthAuditEventType.SIGNED_OUT]: `AdminAuditEvent.signedOut`,
  [AuthAuditEventType.PROFILE_UPDATED]: `AdminAuditEvent.profileUpdated`,
  [AuthAuditEventType.ACCOUNT_DELETION_REQUESTED]: `AdminAuditEvent.deletionRequested`,
  [AuthAuditEventType.ACCOUNT_RESTORED]: `AdminAuditEvent.accountRestored`,
  [AuthAuditEventType.SESSIONS_ENDED]: `AdminAuditEvent.sessionsEnded`,
  [AuthAuditEventType.API_TOKEN_CREATED]: `AdminAuditEvent.apiTokenCreated`,
  [AuthAuditEventType.API_TOKEN_USED]: `AdminAuditEvent.apiTokenUsed`,
  [AuthAuditEventType.API_TOKEN_REVOKED]: `AdminAuditEvent.apiTokenRevoked`,
  [AuthAuditEventType.API_TOKENS_PURGED]: `AdminAuditEvent.apiTokensPurged`,
  [AuthAuditEventType.API_TOKEN_REFUSED]: `AdminAuditEvent.apiTokenRefused`,
  [AuthAuditEventType.APP_APPROVED]: `AdminAuditEvent.appApproved`,
  [AuthAuditEventType.APP_REVOKED]: `AdminAuditEvent.appRevoked`,
  [AuthAuditEventType.APP_CREDENTIALS_CREATED]: `AdminAuditEvent.appCredentialsCreated`,
  [AuthAuditEventType.APP_CREDENTIALS_DELETED]: `AdminAuditEvent.appCredentialsDeleted`,
  [AuthAuditEventType.SIGN_IN_METHOD_LINKED]: `AdminAuditEvent.methodLinked`,
  [AuthAuditEventType.SIGN_IN_METHOD_UNLINKED]: `AdminAuditEvent.methodUnlinked`,
  [AuthAuditEventType.SIGN_IN_METHODS_KEPT]: `AdminAuditEvent.methodsKept`,
  [AuthAuditEventType.EMAIL_CHANGED]: `AdminAuditEvent.emailChanged`,
  [AuthAuditEventType.UNCONFIRMED_ADDRESS_TAKEN]: `AdminAuditEvent.addressTaken`,
  [AuthAuditEventType.USER_BLOCKED]: `AdminAuditEvent.userBlocked`,
  [AuthAuditEventType.USER_UNBLOCKED]: `AdminAuditEvent.userUnblocked`,
  [AuthAuditEventType.PUSH_DEVICE_REMOVED]: `AdminAuditEvent.pushDeviceRemoved`,
  [AuthAuditEventType.NEWSLETTER_SUBSCRIBER_REMOVED]: `AdminAuditEvent.subscriberRemoved`,
  [AuthAuditEventType.NEWSLETTER_CONFIRMATION_RESENT]: `AdminAuditEvent.confirmationResent`,
  [AuthAuditEventType.NEWSLETTER_SUBSCRIBERS_EXPORTED]: `AdminAuditEvent.subscribersExported`,
  [AuthAuditEventType.USER_ROLE_CHANGED]: `AdminAuditEvent.roleChanged`,
  [AuthAuditEventType.PASSWORD_RESET_SENT]: `AdminAuditEvent.resetSent`,
  [AuthAuditEventType.USERS_EXPORTED]: `AdminAuditEvent.usersExported`,
  [AuthAuditEventType.SIGN_IN_METHOD_RENAMED]: `AdminAuditEvent.passkeyRenamed`,
  [AuthAuditEventType.GUEST_STARTED]: `AdminAuditEvent.guestStarted`,
  [AuthAuditEventType.GUEST_KEPT]: `AdminAuditEvent.guestKept`,
  [AuthAuditEventType.GUEST_DELETED_BY_OPERATOR]: `AdminAuditEvent.guestDeleted`,
  [AuthAuditEventType.TELEGRAM_LINKED]: `AdminAuditEvent.telegramLinked`,
  [AuthAuditEventType.TELEGRAM_UNLINKED]: `AdminAuditEvent.telegramUnlinked`,
  [AuthAuditEventType.PICTURE_REMOVED_BY_OPERATOR]: `AdminAuditEvent.pictureRemoved`,
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_CREATED]: `AdminAuditEvent.uploadTokenCreated`,
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_USED]: `AdminAuditEvent.uploadTokenUsed`,
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_REVOKED]: `AdminAuditEvent.uploadTokenRevoked`,
  [AuthAuditEventType.BLOG_UPLOAD_TOKEN_REFUSED]: `AdminAuditEvent.uploadTokenRefused`,
  [AuthAuditEventType.OPERATOR_TOKEN_CREATED]: `AdminAuditEvent.operatorTokenCreated`,
  [AuthAuditEventType.OPERATOR_TOKEN_REVOKED]: `AdminAuditEvent.operatorTokenRevoked`,
  [AuthAuditEventType.OPERATOR_TOKEN_REFUSED]: `AdminAuditEvent.operatorTokenRefused`,
  [AuthAuditEventType.OPERATOR_TOKEN_MCP_CALL]: `AdminAuditEvent.operatorTokenMcpCall`,
  [AuthAuditEventType.WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR]: `AdminAuditEvent.weeklyDigestOff`,
  [AuthAuditEventType.VIEW_AS_STARTED]: `AdminAuditEvent.viewAsStarted`,
  [AuthAuditEventType.VIEW_AS_ENDED]: `AdminAuditEvent.viewAsEnded`,
}

/**
 * The "Profile picture" row's value: the picture once it is ready, else the initials, with a line
 * saying it is still being prepared or could not be used. No picture is asked for until it is ready.
 */
function PictureValue({ user }: { user: AdminUserRow }): JSX.Element {
  const t = useAdminText()
  const state = user.pictureState
  return (
    <span class="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
      <Avatar
        name={adminUserName(user, t)}
        src={pictureUrl(shownPictureId(user), ADMIN_PICTURE_PATH)}
        size="lg"
        alt=""
        class="shrink-0"
      />
      {state === PictureState.Preparing && (
        <span class="text-sm font-medium" data-e2e="admin-user-picture-state">
          {t.t(`AdminUser.picturePreparing`)}
        </span>
      )}
      {state === PictureState.Refused && (
        <span class="text-sm font-medium text-danger" data-e2e="admin-user-picture-state">
          {t.t(`AdminUser.pictureRefused`)}
        </span>
      )}
    </span>
  )
}

export function Overview({ detail, now }: { detail: AdminUserDetail; now: Date }): JSX.Element {
  const { user } = detail
  const t = useAdminText()
  const telegram = telegramOf(detail)
  return (
    <Stack>
      <SettingGroup title={t.t(`AdminUser.account`)}>
        <SettingList>
          <SettingRow
            label={t.t(`AdminUser.picture`)}
            dataE2E="admin-user-picture"
            value={user.pictureId ? <PictureValue user={user} /> : t.t(`AdminUser.none`)}
          />
          <SettingRow
            label={t.t(`AdminUser.address`)}
            value={user.email ? <span translate={false}>{user.email}</span> : t.t(`AdminUser.none`)}
          />
          <SettingRow label={t.t(`AdminUser.role`)} value={roleLabel(t, user.role)} />
          <SettingRow
            label={t.t(`AdminUser.status`)}
            value={t.t(user.blockedAt ? `AdminUser.blocked` : `AdminUser.active`)}
          />
          <SettingRow
            label={t.t(`AdminUser.twoFactor`)}
            dataE2E="admin-user-two-factor"
            value={t.t(detail.twoFactorOn ? `AdminUser.twoFactorOn` : `AdminUser.twoFactorOff`)}
          />
          <SettingRow label={t.t(`AdminUser.created`)} value={<When at={user.createdAt} />} />
          <SettingRow
            label={t.t(`AdminUser.lastSeen`)}
            value={user.lastSeenAt ? <When at={user.lastSeenAt} /> : t.t(`AdminUser.never`)}
          />
          <SettingRow
            label={t.t(`AdminUser.telegram`)}
            dataE2E="admin-user-telegram"
            value={telegram
              ? (
                <Rich
                  parts={t.parts(`AdminUser.telegramLinked`)}
                  tags={{ when: () => <When at={telegram.createdAt} /> }}
                />
              )
              : t.t(`AdminUser.notLinked`)}
          />
          <SettingRow
            label={t.t(`AdminUser.trial`)}
            value={detail.trialUsedAt
              ? (
                <Rich
                  parts={t.parts(`AdminUser.trialUsed`)}
                  tags={{ when: () => <OnDay at={detail.trialUsedAt!} /> }}
                />
              )
              : t.t(`AdminUser.trialNotUsed`)}
          />
        </SettingList>
      </SettingGroup>
      <AdminPreferencesGroup preferences={detail.preferences} now={now} />
    </Stack>
  )
}

/**
 * The person's linked Telegram account, or `undefined`. It is no way in, so the Sign-in
 * methods tab leaves it out and the Overview shows it.
 */
export function telegramOf(
  detail: Pick<AdminUserDetail, "methods">,
): AdminUserDetail["methods"][number] | undefined {
  return detail.methods.find((method) => method.method === TELEGRAM_METHOD)
}

export function Methods({ detail }: { detail: AdminUserDetail }): JSX.Element {
  const t = useAdminText()
  const lastUsed = (at: string | null | undefined) =>
    at
      ? <Rich parts={t.parts(`AdminUser.lastUsed`)} tags={{ when: () => <When at={at} /> }} />
      : t.t(`AdminUser.notUsedYet`)
  return (
    <Rows empty={t.t(`AdminUser.noMethods`)} dataE2E="admin-user-methods">
      {detail.methods.filter((method) => method.method !== TELEGRAM_METHOD).map((method) => (
        <li key={`${method.method}-${method.createdAt}`} class={ROW}>
          <span class="font-medium">{methodName(t, method.method)}</span>
          {method.email && (
            <span class="text-sm text-muted wrap-anywhere" translate={false}>{method.email}</span>
          )}
          {method.method === SIGN_IN_LINK_METHOD
            ? (
              // A sign-in code is no stored method: when one was last used, read-only.
              <span class="text-sm text-muted" data-e2e="admin-user-email-link">
                {lastUsed(method.lastUsedAt)}
              </span>
            )
            : method.passkey
            ? (
              // A passkey proves no address: its name and dates, read-only.
              <span class="text-sm text-muted wrap-anywhere" data-e2e="admin-user-passkey">
                <Rich
                  parts={t.parts(`AdminUser.passkeyAdded`, { name: method.passkey.name })}
                  tags={{
                    name: (text) => <bdi translate={false}>{text}</bdi>,
                    day: () => <OnDay at={method.createdAt} />,
                  }}
                />{" "}
                · {lastUsed(method.passkey.lastUsedAt)}
              </span>
            )
            : (
              <span class="ms-auto">
                {method.provenAt
                  ? <Badge text={t.t(`AdminUser.proven`)} tone="success" variant="outline" />
                  : <Badge text={t.t(`AdminUser.notProven`)} tone="warning" variant="outline" />}
              </span>
            )}
        </li>
      ))}
    </Rows>
  )
}

/**
 * The person's open sessions. With `onEnd` and `onEndAll` (an operator who may act on them), each
 * row has its own "End" button and "End all" sits above the list.
 */
export function Sessions(
  { detail, onEnd, onEndAll }: {
    detail: AdminUserDetail
    onEnd?: (sessionId: number) => void
    onEndAll?: () => void
  },
): JSX.Element {
  const t = useAdminText()
  const list = (
    <Rows empty={t.t(`AdminUser.noSessions`)} dataE2E="admin-user-sessions">
      {detail.sessions.map((session) => (
        <li key={session.id} class={ROW} data-e2e={`admin-session-${session.id}`}>
          <span class="font-medium" translate={session.deviceName ? false : undefined}>
            {sessionName(t, session.deviceName)}
          </span>
          {session.ipHint && <span class="text-sm text-muted">{session.ipHint}</span>}
          <span class="ms-auto text-xs text-muted">
            <Rich
              parts={t.parts(`AdminUser.lastActive`)}
              tags={{ when: () => <When at={session.lastUsedAt} /> }}
            />
          </span>
          {onEnd && (
            <Button
              variant="ghost"
              size="sm"
              data-e2e="admin-session-end-open"
              aria-label={t.t(`AdminUser.endSessionLabel`, {
                device: sessionName(t, session.deviceName),
              })}
              onClick={() => onEnd(session.id)}
            >
              {t.t(`AdminUser.end`)}
            </Button>
          )}
        </li>
      ))}
    </Rows>
  )
  if (!onEndAll || detail.sessions.length === 0) return list
  return (
    <Stack>
      <Cluster justify="end">
        <Button
          variant="secondary"
          size="sm"
          data-e2e="admin-sessions-end-all-open"
          onClick={onEndAll}
        >
          {t.t(`AdminUser.endAll`)}
        </Button>
      </Cluster>
      {list}
    </Stack>
  )
}

/** A session's device as a person reads it; a session that named none is "Unknown device". */
export function sessionName(t: Translator<string>, deviceName: string): string {
  return deviceName || t.t(`AdminUser.unknownDevice`)
}

/** The person's groups; each name opens the group's page in the groups module. */
export function Groups(
  { detail, navigate }: { detail: AdminUserDetail; navigate?: Navigate },
): JSX.Element {
  const t = useAdminText()
  return (
    <Rows empty={t.t(`AdminUser.noGroups`)} dataE2E="admin-user-groups">
      {detail.groups.map((group) => (
        <li key={group.id} class={ROW}>
          <Link
            href={`/groups/${encodeURIComponent(group.id)}`}
            navigate={navigate}
            class="pc-link font-medium wrap-anywhere"
            translate={false}
            data-e2e={`admin-user-group-${group.id}`}
          >
            {group.name}
          </Link>
          <span class="ms-auto">
            <Badge text={groupRoleLabel(t, group.role)} tone="neutral" variant="outline" />
          </span>
        </li>
      ))}
    </Rows>
  )
}

const PASSKEY_RENAMED = /^passkey name=(.*) from=(.*)$/
const PASSKEY_NAMED = /^passkey name=(.*)$/

/**
 * An audit row's stored identifier as an operator reads it, in their language: a passkey rename as
 * `From "Old" to "New"`, any other passkey row as `Passkey "Name"`. Anything else stays as stored,
 * since the server's format is also what the audit search matches.
 */
export function auditDetail(
  t: Translator<string>,
  eventType: number | null,
  identifier: string,
): string {
  const renamed = eventType === AuthAuditEventType.SIGN_IN_METHOD_RENAMED &&
    PASSKEY_RENAMED.exec(identifier)
  if (renamed) {
    return t.t(`AdminUser.passkeyRenamed`, { from: isolate(renamed[2]), to: isolate(renamed[1]) })
  }
  const named = PASSKEY_NAMED.exec(identifier)
  return named ? t.t(`AdminUser.passkeyNamed`, { name: isolate(named[1]) }) : identifier
}

/**
 * The title key of a row whose `identifier` says what happened, so the title names it and the
 * identifier is not repeated under it: a sign-in or sign-up by e-mail link, "Signed in with
 * an e-mail link", and the person's own change of profile picture, "Profile picture
 * changed". `null` for every other row.
 */
export function identifiedAuditTitle(
  eventType: number | null,
  identifier: string | null,
): string | null {
  if (identifier === SIGN_IN_LINK_METHOD) {
    if (eventType === AuthAuditEventType.SIGNED_IN) return `AdminAuditEvent.signedInWithLink`
    if (eventType === AuthAuditEventType.SIGNED_UP) return `AdminAuditEvent.signedUpWithLink`
  }
  if (eventType === AuthAuditEventType.PROFILE_UPDATED) {
    if (identifier === PICTURE_AUDIT.changed) return `AdminAuditEvent.pictureChanged`
    if (identifier === PICTURE_AUDIT.removed) return `AdminAuditEvent.pictureRemovedByPerson`
  }
  return null
}

/**
 * What an audit row says happened, in the operator's language: one whole message per event code
 * (an account event, a billing event, or a sign-in code's own title), or `null` for a code this
 * page does not know.
 */
export function auditEventTitle(
  t: Translator<string>,
  eventType: number | null,
  identifier: string | null,
): string | null {
  const key = identifiedAuditTitle(eventType, identifier) ??
    AUDIT_EVENTS[eventType as AuthAuditEventType] ??
    BILLING_AUDIT_LABELS[eventType as BillingAuditEvent]
  return key ? t.t(key) : null
}

/** The newest rows of the person's audit trail, newest first, on a timeline. */
export function Activity({ detail }: { detail: AdminUserDetail }): JSX.Element {
  const t = useAdminText()
  return (
    <Timeline
      label={t.t(`AdminUser.activity`)}
      empty={t.t(`AdminUser.nothingRecorded`)}
      dataE2E="admin-user-audits"
      items={detail.audits.map((audit) => {
        const ownTitle = identifiedAuditTitle(audit.eventType, audit.identifier)
        const parts = [
          !ownTitle && audit.identifier && auditDetail(t, audit.eventType, audit.identifier),
          audit.ip && t.t(`AdminUser.fromIp`, { ip: audit.ip }),
        ].filter(Boolean)
        return {
          id: audit.id,
          title: auditEventTitle(t, audit.eventType, audit.identifier) ??
            t.t(`AdminUser.otherEvent`),
          at: audit.createdAt,
          when: <When at={audit.createdAt} />,
          description: parts.length > 0 ? parts.join(" · ") : undefined,
          tone: auditTone(audit.eventType),
          dataE2E: `admin-audit-${audit.eventType}`,
        }
      })}
    />
  )
}

const ROW = "flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"

/** A list in the page's bordered style, or a card with one quiet line when it is empty. */
function Rows(
  { empty, dataE2E, children }: { empty: string; dataE2E: string; children: JSX.Element[] },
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

/** A sign-in method's key name as a person reads it, in the operator's language. */
function methodName(t: Translator<string>, method: string): string {
  if (method === "password") return t.t(`AdminUser.methodPassword`)
  if (method === "oauth:google") return "Google"
  if (method === "oauth:github") return "GitHub"
  if (method === "email-code") return t.t(`AdminUser.methodEmailCode`)
  if (method === "passkey") return t.t(`AdminUser.methodPasskey`)
  if (method === SIGN_IN_LINK_METHOD) return t.t(`AdminUser.methodEmailLink`)
  return method
}
