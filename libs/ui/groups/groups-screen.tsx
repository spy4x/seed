import type { ComponentChildren, JSX } from "preact"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { IconCheck, IconChevronDown, IconPlus } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { HoverCard } from "@spy4x/preact-ui/hover-card"
import { Stack } from "@spy4x/preact-ui/layout"
import { useFocusAfterRemoval } from "@spy4x/preact-ui/use-focus-after-removal"
import { Link } from "@spy4x/preact-ui/link"
import { Rich } from "@spy4x/preact-ui/i18n"
import { GROUP_RESTORE_DAYS, type GroupColor, GroupRole } from "@domain/groups"
import { GroupRowMark } from "./group-appearance.tsx"
import { ListLoading } from "../notes/+lib.ts"
import { MoreMenu, PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { GROUP_PATHS, type Message, messageText, type Navigate, useAppText } from "../shell/+lib.ts"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"

/** The page that creates a group: the same editor as a group's own page, with empty fields. */
export const NEW_GROUP_PATH = GROUP_PATHS.new

/** One group as the screen shows it. */
export interface GroupRow {
  id: string
  name: string
  /** What the group is for; empty or absent when unset. */
  description?: string
  /** The group's colour, or absent for none. */
  color?: GroupColor | null
  /** The group's emoji, or absent for none. */
  emoji?: string | null
  /** The zone the group's days are cut in; absent reads as UTC. */
  timeZone?: string
  role: GroupRole
  /** How many members the group has, when it is known. */
  memberCount?: number
  /** The first few members, oldest first. */
  members?: readonly { name: string }[]
}

/** A group its owner deleted and can still restore. */
export interface DeletedGroupRow {
  id: string
  name: string
  /** When it was deleted, as an ISO string. It can be restored for 30 days from then. */
  deletedAt: string
}

export interface GroupsScreenProps {
  groups: readonly GroupRow[]
  /** The groups the person deleted less than 30 days ago and can restore. */
  deleted?: readonly DeletedGroupRow[]
  /** The group the notes show now, or `null` when it is not known yet. */
  selectedId: string | null
  /** Follows a link without a page load; without it every link is an ordinary one. */
  navigate?: Navigate
  /** Switches the app to the given group from the hover preview or row menu. */
  onSelect?: (groupId: string) => void
  /** Extra product-specific rows rendered inside each group's hover card. */
  previewDetails?: (group: GroupRow) => ComponentChildren
  /** The list is being fetched. */
  loading: boolean
  /** Why the list could not be read, or `null`. */
  error: Message | null
  /**
   * Why the last read of the list failed, or `null`. With no groups to show it takes the place of
   * the list, with "Try again" and no "New group": the person may well have groups.
   */
  loadError?: Message | null
  /** Reads the list again, from "Try again" after a failed read. */
  onRetry?: () => void
  /** Why a restore was refused, shown above the deleted groups, or `null`. */
  restoreError?: Message | null
  /** Restores a deleted group. */
  onRestore?: (groupId: string) => void
  /** The group being restored, or `null`. */
  restoringId?: string | null
  /** The invitations sent to the person, drawn under the header; the app fills the slot. */
  invitations?: ComponentChildren
}

/** Each role's name, by its key in the `app` catalog. */
const ROLE_KEYS: Record<GroupRole, string> = {
  [GroupRole.VIEWER]: `Groups.roleViewer`,
  [GroupRole.EDITOR]: `Groups.roleEditor`,
  [GroupRole.ADMIN]: `Groups.roleAdmin`,
  [GroupRole.OWNER]: `Groups.roleOwner`,
}

/** What a role is called on screen, in the person's language. */
export function roleName(t: Translator<string>, role: GroupRole): string {
  return t.t(ROLE_KEYS[role])
}

/**
 * The groups page: one row per group, each row's name a link to the group's page with a hover
 * preview card and an overflow menu for switching and settings, plus the person's role and
 * "Current" on the group the notes show. "New group" in the header opens the create page; its
 * "More actions" menu opens the import page.
 * Deleted groups the person can still restore sit under a closed disclosure, each with Restore.
 */
export function GroupsScreen(
  {
    groups,
    selectedId,
    navigate,
    onSelect,
    previewDetails,
    loading,
    error: rawError,
    loadError: rawLoadError = null,
    onRetry,
    deleted = [],
    restoreError: rawRestoreError = null,
    onRestore,
    restoringId = null,
    invitations,
  }: GroupsScreenProps,
): JSX.Element {
  const t = useAppText()
  const error = messageText(t, rawError)
  const loadError = messageText(t, rawLoadError)
  const restoreError = messageText(t, rawRestoreError)
  // A refused restore has no field to fix, so focus lands on the message above the list. The
  // disclosure opens for it, or the message would be hidden.
  const restoreMessage = useRef<HTMLDivElement>(null)
  const disclosure = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    if (!restoreError) return
    if (disclosure.current) disclosure.current.open = true
    restoreMessage.current?.focus()
  }, [restoreError])

  // After a restore the row leaves the deleted list, and focus goes to the next deleted row. With
  // none left the whole disclosure goes, so focus goes to the restored group's own row link.
  const groupList = useRef<HTMLUListElement>(null)
  const deletedList = useRef<HTMLUListElement>(null)
  const restored = useRef(restoringId)
  restored.current = restoringId ?? restored.current
  useFocusAfterRemoval(deletedList, deleted.map((group) => group.id), restoringId, {
    fallback: () =>
      groupList.current?.querySelector<HTMLElement>(
        `[data-e2e="group-${restored.current}"] [data-e2e=group-open]`,
      ),
  })

  // A failed read with nothing to show is not "no groups": the page says so and offers a retry,
  // and "New group" waits until the list is known.
  const readFailed = groups.length === 0 && loadError !== null
  const retry = useRef<HTMLButtonElement>(null)
  const retryFocused = useRef(false)
  const newGroup = useRef<HTMLAnchorElement>(null)
  useLayoutEffect(() => {
    // Rows can arrive before loading ends. An empty result can pass through the skeleton first.
    if (!retryFocused.current || (loading && groups.length === 0)) return
    retryFocused.current = false
    const target = groupList.current?.querySelector<HTMLElement>(`[data-e2e=group-open]`) ??
      newGroup.current
    if (target && target.ownerDocument.activeElement === target.ownerDocument.body) target.focus()
  }, [readFailed, groups.length, loading])

  return (
    <Stack gap="xl">
      <PageHeader
        title={t.t(`Groups.title`)}
        action={!readFailed && (
          <PageAction
            label={t.t(`Groups.new`)}
            Icon={IconPlus}
            href={NEW_GROUP_PATH}
            navigate={navigate}
            dataE2E="group-new"
          />
        )}
        // Rare actions go in the menu: "New group" stays the page's one primary action.
        menu={
          <DropdownItem href={GROUP_PATHS.import} navigate={navigate} dataE2E="group-import-open">
            {t.t(`Groups.import`)}
          </DropdownItem>
        }
        menuDataE2E="groups-menu"
      />
      {invitations}
      {groups.length > 0 && <ErrorState message={error} />}
      {readFailed
        ? (
          <div class="flex flex-col items-center gap-3" data-e2e="groups-load-error">
            <ErrorState message={loadError} />
            <Button
              type="button"
              variant="secondary"
              class="min-h-11 sm:min-h-9"
              busy={loading}
              busyLabel={t.t(`Groups.loading`)}
              ref={retry}
              onClick={(event) => {
                const button = event.currentTarget
                retryFocused.current = button.ownerDocument.activeElement === button
                onRetry?.()
              }}
              onBlur={() => {
                // Preact clears the ref before removal, which can itself fire blur.
                if (retry.current) retryFocused.current = false
              }}
              data-e2e="groups-retry"
            >
              {t.t(`Groups.retry`)}
            </Button>
          </div>
        )
        : groups.length === 0 && loading
        ? <ListLoading label={t.t(`Groups.loading`)} />
        : groups.length === 0
        ? (
          <Card>
            <EmptyState
              headingLevel={2}
              inset
              title={t.t(`Groups.empty`)}
              description={error ?? t.t(`Groups.emptyHint`)}
              action={
                <Button
                  ref={newGroup}
                  href={NEW_GROUP_PATH}
                  navigate={navigate}
                  data-e2e="group-new-empty"
                >
                  {t.t(`Groups.new`)}
                </Button>
              }
            />
          </Card>
        )
        : (
          <Card>
            <ul
              ref={groupList}
              class="divide-y divide-subtle"
              data-e2e="group-list"
              aria-label={t.t(`Groups.listLabel`)}
            >
              {groups.map((group) => (
                <GroupItem
                  key={group.id}
                  group={group}
                  current={group.id === selectedId}
                  navigate={navigate}
                  onSelect={onSelect}
                  previewDetails={previewDetails}
                />
              ))}
            </ul>
          </Card>
        )}

      {(deleted.length > 0 || restoreError) && (
        <details ref={disclosure} class="group/deleted" data-e2e="deleted-groups">
          {/* The chevron stands in for the marker a flex summary loses, and turns when it opens. */}
          <summary class="flex min-h-11 cursor-pointer items-center gap-2 rounded-md text-sm font-semibold text-foreground">
            {t.t(`Groups.deleted`, { count: deleted.length })}
            <IconChevronDown
              aria-hidden="true"
              class="size-4 shrink-0 transition-transform group-open/deleted:rotate-180"
            />
          </summary>
          <Stack gap="sm" class="mt-2">
            <p class="text-sm text-muted">
              {t.t(`Groups.deletedHint`, { count: GROUP_RESTORE_DAYS })}
            </p>
            <div ref={restoreMessage} tabIndex={-1} data-e2e="group-restore-error">
              <ErrorState message={restoreError} />
            </div>
            {deleted.length > 0 && (
              <Card>
                <ul ref={deletedList} class="divide-y divide-subtle" data-e2e="deleted-group-list">
                  {deleted.map((group) => (
                    <li
                      key={group.id}
                      class="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-6"
                      data-e2e={`deleted-group-${group.id}`}
                    >
                      <div class="flex min-w-0 flex-1 flex-col gap-1">
                        <span
                          class="line-clamp-2 break-words text-sm font-medium"
                          title={group.name}
                          translate={false}
                          data-e2e="deleted-group-name"
                        >
                          {group.name}
                        </span>
                        <span class="text-sm text-muted">
                          <Rich
                            parts={t.parts(`Groups.restorableUntil`, {
                              date: restorableUntil(group.deletedAt).slice(0, 10),
                            })}
                            tags={{
                              value: (date) => (
                                <time dateTime={restorableUntil(group.deletedAt)}>{date}</time>
                              ),
                            }}
                          />
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        class="min-h-11 sm:min-h-9"
                        aria-label={t.t(`Groups.restoreNamed`, { name: group.name })}
                        data-e2e="group-restore"
                        busy={restoringId === group.id}
                        busyLabel={t.t(`Groups.restoring`)}
                        disabled={restoringId !== null}
                        onClick={() => onRestore?.(group.id)}
                      >
                        {t.t(`Groups.restore`)}
                      </Button>
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </Stack>
        </details>
      )}
    </Stack>
  )
}

/** How many people a group has, for its row: "Only you" for a group of one. */
function membersText(t: Translator<string>, count: number): string {
  return count === 1 ? t.t(`Groups.onlyYou`) : t.t(`Groups.members`, { count })
}

/** Formats the first few member names and an optional remaining count in the user's locale. */
function memberNames(
  t: Translator<string>,
  named: readonly string[],
  rest: number,
): ComponentChildren {
  const parts = rest > 0 ? [...named, t.t(`Groups.moreMembers`, { count: rest })] : [...named]
  const formatted = new Intl.ListFormat(t.language, { type: `conjunction` }).formatToParts(parts)
  let index = 0
  return formatted.map((part) => {
    if (part.type !== `element`) return part.value
    const currentIndex = index++
    const isMore = rest > 0 && currentIndex === named.length
    return isMore ? part.value : <bdi key={currentIndex} translate={false}>{part.value}</bdi>
  })
}

/** Member count and names summary for a group's hover card. */
function MembersSummary(
  { t, group }: { t: Translator<string>; group: GroupRow },
): JSX.Element | null {
  const named = (group.members ?? []).map((member) => member.name.trim()).filter(Boolean)
  if (group.memberCount === 1) return <p>{t.t(`Groups.onlyYou`)}</p>
  if (group.memberCount !== undefined && group.memberCount > 1) {
    const rest = Math.max(0, group.memberCount - named.length)
    return (
      <>
        <p>{t.t(`Groups.members`, { count: group.memberCount })}</p>
        {named.length > 0 && <p class="text-muted">{memberNames(t, named, rest)}</p>}
      </>
    )
  }
  if (named.length > 0) return <p class="text-muted">{memberNames(t, named, 0)}</p>
  return null
}

/**
 * One group's row: its mark, its name link with a hover preview card, its meta line (with
 * "Current" on the current group), and an overflow menu for switching and opening settings.
 */
function GroupItem(
  {
    group,
    current,
    navigate,
    onSelect,
    previewDetails,
  }: {
    group: GroupRow
    current: boolean
    navigate?: Navigate
    onSelect?: (groupId: string) => void
    previewDetails?: (group: GroupRow) => ComponentChildren
  },
): JSX.Element {
  const t = useAppText()
  const rowRef = useRef<HTMLLIElement>(null)
  const returnFocus = useRef(false)
  const focusLink = () =>
    rowRef.current?.querySelector<HTMLElement>(`[data-e2e=group-open]`)?.focus()
  useLayoutEffect(() => {
    if (!returnFocus.current) return
    returnFocus.current = false
    focusLink()
  }, [current])
  const handleSelect = () => {
    returnFocus.current = true
    onSelect?.(group.id)
    queueMicrotask(() => {
      if (returnFocus.current) focusLink()
    })
  }
  const canSwitch = Boolean(onSelect && !current)
  return (
    <li ref={rowRef} data-e2e={`group-${group.id}`}>
      <div class="flex min-h-14 items-center gap-3 px-4 py-3 sm:px-6">
        <GroupRowMark name={group.name} color={group.color} emoji={group.emoji} />
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <span class="flex min-w-0 items-baseline gap-2 text-sm">
            <HoverCard
              key={String(current)}
              label={group.name}
              class="wrap-anywhere"
              dataE2E="group-hover-card"
              trigger={
                <Link
                  href={GROUP_PATHS.settings(group.id)}
                  navigate={navigate}
                  aria-label={current
                    ? t.t(`Groups.currentNamed`, { name: group.name })
                    : undefined}
                  class="inline-flex max-w-full min-h-11 items-center sm:min-h-9 rounded-sm font-medium text-foreground underline-offset-2 hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-focus"
                  data-e2e="group-open"
                >
                  <span
                    class="min-w-0 line-clamp-2 break-words"
                    translate={false}
                    data-e2e="group-item-name"
                  >
                    <bdi>{group.name}</bdi>
                  </span>
                </Link>
              }
            >
              <div class="flex flex-col gap-1">
                <p class="font-semibold break-words">
                  <bdi>{group.name}</bdi>
                </p>
                <MembersSummary t={t} group={group} />
                {group.description?.trim() && (
                  <p
                    class="line-clamp-3 break-words text-muted"
                    dir="auto"
                    translate={false}
                  >
                    {group.description}
                  </p>
                )}
                {previewDetails?.(group)}
                <div class="mt-2 flex flex-wrap gap-1">
                  {canSwitch && (
                    <Button
                      type="button"
                      variant="ghost"
                      class="min-h-11 max-w-full whitespace-normal sm:min-h-9"
                      onClick={handleSelect}
                      data-e2e="group-preview-switch"
                    >
                      {t.t(`GroupEditor.switch`)}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    class="min-h-11 max-w-full whitespace-normal sm:min-h-9"
                    href={GROUP_PATHS.settings(group.id)}
                    navigate={navigate}
                    data-e2e="group-preview-settings"
                  >
                    {t.t(`Groups.settings`)}
                  </Button>
                </div>
              </div>
            </HoverCard>
          </span>
          <span class="line-clamp-2 max-w-full text-sm text-muted">
            {current && (
              <span aria-hidden="true">
                <span
                  class="inline-flex items-center gap-1 align-middle"
                  data-e2e="group-current"
                >
                  <IconCheck class="size-4 shrink-0 text-selected" aria-hidden="true" />
                  {t.t(`Groups.current`)}
                </span>
                {` · `}
              </span>
            )}
            {roleName(t, group.role)}
            {group.memberCount !== undefined && (
              <span data-e2e="group-item-members">{` · ${membersText(t, group.memberCount)}`}</span>
            )}
            {group.description && (
              <span data-e2e="group-item-description">
                {` · `}
                <bdi translate={false}>{group.description}</bdi>
              </span>
            )}
          </span>
        </div>
        <div class="relative -my-2 -me-2 shrink-0">
          <MoreMenu label={t.t(`Groups.actions`, { name: group.name })} dataE2E="group-item-menu">
            {canSwitch && (
              <DropdownItem onClick={handleSelect} dataE2E="group-item-switch">
                {t.t(`GroupEditor.switch`)}
              </DropdownItem>
            )}
            <DropdownItem
              href={GROUP_PATHS.settings(group.id)}
              navigate={navigate}
              dataE2E="group-item-settings"
            >
              {t.t(`Groups.settings`)}
            </DropdownItem>
          </MoreMenu>
        </div>
      </div>
    </li>
  )
}

/** When a group deleted at `deletedAt` stops being restorable, as an ISO string (UTC). */
function restorableUntil(deletedAt: string): string {
  return new Date(new Date(deletedAt).getTime() + GROUP_RESTORE_DAYS * ONE_DAY_IN_MILLISECONDS)
    .toISOString()
}
