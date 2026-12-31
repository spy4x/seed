import type { ComponentChildren, JSX } from "preact"
import { useMemo } from "preact/hooks"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Button, buttonClasses } from "@spy4x/preact-ui/button"
import { Checkbox } from "@spy4x/preact-ui/checkbox"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { Dropdown, DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { FilterBar, type FilterBarMenu } from "@spy4x/preact-ui/filter-bar"
import { OnDay, useFormat, When } from "@spy4x/preact-ui/format"
import { Rich } from "@spy4x/preact-ui/i18n"
import { Select } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Modal } from "@spy4x/preact-ui/modal"
import { IconEllipsisVertical } from "@spy4x/preact-icons"
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { PlanRefusal } from "@domain/billing"
import { canWrite, type GroupRole } from "@domain/groups"
import { useAppText } from "../shell/i18n.ts"
import type { Message } from "../shell/message.ts"
import { defaultDirection, NOTE_SORTS, type NoteFilters, type NoteSort } from "./notes-filter.ts"
import { type Navigate, NOTE_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { NoteTags, type TagRow } from "./tag-parts.tsx"
import type { ListPlace } from "./notes-list.tsx"

/** One note as the screen shows it. */
export interface NoteRow {
  id: string
  title: string
  body: string
  version: number
  /** When the note last changed, as an ISO timestamp; the row shows it as "3 hours ago". */
  updatedAt?: string
  /** When the note was created, as an ISO timestamp. */
  createdAt?: string
  /** The ids of the tags on the note. */
  tagIds?: readonly string[]
  /** The id of the member who created the note; `null` when that account is gone. */
  authorId?: string | null
  /**
   * The creator as the row names them: "You", their name, or "Former member". Left out while the
   * members are not read yet, and the row shows no author.
   */
  authorName?: string
  /** The author's own name for the avatar's initials, when `authorName` is "You". */
  authorAvatarName?: string
  /** The author's profile picture, in place of the initials. */
  authorPictureUrl?: string
}

/** A member the "Author" menu offers. */
export interface NoteAuthor {
  id: string
  name: string
  /** The person themselves: listed first, as "You". */
  isYou?: boolean
}

/** What the person has typed into a note form. */
export interface NoteDraft {
  title: string
  body: string
  /** The ids of the tags on the note. */
  tagIds?: readonly string[]
}

/** The errors of one note form: on the title field, and for the form as a whole. */
export interface NoteFormErrors {
  title: Message | null
  form: Message | null
  /** The group's plan refused the write: shown as an upgrade prompt in place of `form`. */
  plan?: PlanRefusal | null
}

/** The group whose notes are shown. */
export interface NotesGroup {
  id: string
  name: string
  /** The person is an editor or above; a viewer sees the notes without any form. */
  canWrite: boolean
}

/** A group the person may move notes to: one where they are an editor or above. */
export interface MoveTarget {
  id: string
  name: string
}

/**
 * The groups, other than `currentGroupId`, where a person with these memberships may write notes:
 * the places a note can move to.
 */
export function moveTargetsOf(
  groups: readonly { id: string; name: string; role: GroupRole }[],
  currentGroupId: string,
): MoveTarget[] {
  return groups
    .filter((group) => group.id !== currentGroupId && canWrite(group.role))
    .map((group) => ({ id: group.id, name: group.name }))
}

/** The overflow trigger: 44 px on a phone, where it is a touch target, 36 px from `sm` up. */
export const MENU_TRIGGER_CLASSES = buttonClasses("icon", "none", "size-11 sm:size-9")

/** A list row's title: up to two lines, so a phone shows a long title instead of cutting it. */
export const ROW_TITLE = "line-clamp-2 break-words text-sm font-medium"

/** How many tags a row shows before it folds the rest into "+N". */
const ROW_TAGS = 3

/** A user value inside a sentence: kept apart from the text around it, and never translated. */
export function userValue(text: string): JSX.Element {
  return <bdi translate={false}>{text}</bdi>
}

/** The orders the sort menu offers, in the translator's language. */
function noteSorts(t: Translator<string>) {
  return NOTE_SORTS.map((sort) => ({
    value: sort.value,
    label: t.t(sort.label),
    directions: { asc: t.t(sort.directions.asc), desc: t.t(sort.directions.desc) },
  }))
}

/**
 * The bar over the list: search, the "Tags" and "Author" menus, "Created by me", the order, the
 * active filters as chips and how many notes show.
 */
export function NotesFilterBar(
  { filters, onChange, onClear, notes, tags, authors, youId, count }: {
    filters: NoteFilters
    onChange: (next: Partial<NoteFilters>) => void
    onClear?: () => void
    notes: readonly NoteRow[]
    tags: readonly TagRow[]
    authors: readonly NoteAuthor[]
    youId: string | null
    count: string
  },
): JSX.Element {
  const t = useAppText()
  const counts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const note of notes) {
      for (const id of new Set(note.tagIds)) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    return counts
  }, [notes])
  const menus: FilterBarMenu[] = []
  if (tags.length > 0) {
    menus.push({
      id: "tags",
      label: t.t(`NotesFilter.tags`),
      chipLabel: t.t(`NotesFilter.tag`),
      multiple: true,
      options: tags.map((tag) => ({
        value: tag.id,
        label: tag.name,
        count: counts.get(tag.id) ?? 0,
      })),
      value: filters.tagIds.filter((id) => tags.some((tag) => tag.id === id)),
      onChange: (tagIds) => onChange({ tagIds }),
      headerLabel: t.t(`NotesFilter.showWith`),
      header: (
        <>
          <DropdownItem
            checked={filters.match === "any"}
            keepOpen
            onClick={() => onChange({ match: "any" })}
            dataE2E="notes-tags-any"
          >
            {t.t(`NotesFilter.anyTag`)}
          </DropdownItem>
          <DropdownItem
            checked={filters.match === "all"}
            keepOpen
            onClick={() => onChange({ match: "all" })}
            dataE2E="notes-tags-all"
          >
            {t.t(`NotesFilter.allTags`)}
          </DropdownItem>
        </>
      ),
    })
  }
  // The person's own notes are "Created by me" alone (`withOneAuthor`): the menu lists the others.
  const others = authors.filter((author) => !author.isYou)
  // Keep a bookmarked author removable while members load or after they leave.
  if (filters.author !== null && !others.some((author) => author.id === filters.author)) {
    others.push({ id: filters.author, name: t.t(`NotePeople.unnamed`) })
  }
  others.sort((a, b) => a.name.localeCompare(b.name))
  if (others.length > 0) {
    menus.push({
      id: "author",
      label: t.t(`NotesFilter.author`),
      anyLabel: t.t(`NotesFilter.anyone`),
      options: others.map((author) => ({ value: author.id, label: author.name })),
      value: filters.author,
      onChange: (author) => onChange({ author, mine: false }),
    })
  }
  return (
    <div data-e2e="notes-filter-bar">
      <FilterBar
        search={{
          value: filters.q,
          onChange: (q) => onChange({ q }),
          label: t.t(`NotesFilter.search`),
        }}
        filters={menus}
        toggles={youId === null ? [] : [{
          id: "mine",
          label: t.t(`NotesFilter.mine`),
          pressed: filters.mine,
          onChange: (mine) => onChange({ mine, author: null }),
        }]}
        sort={{
          options: noteSorts(t),
          value: filters.sort,
          // A new order starts in its own direction, so Title after a date is not Z–A.
          onChange: (sort) =>
            onChange({ sort: sort as NoteSort, direction: defaultDirection(sort as NoteSort) }),
          direction: filters.direction,
          onDirectionChange: (direction) => onChange({ direction }),
        }}
        onClear={onClear}
        count={<span data-e2e="notes-count">{count}</span>}
      />
    </div>
  )
}

/**
 * The bar under the list while notes are being ticked: how many are ticked, and once any are, the
 * group to move them to and the button that does. From `md` up it is sticky, so it stays in reach on
 * a long list. Below `md` it stays in the flow: the phone tab bar is pinned to the same bottom edge
 * and would cover a sticky bar.
 */
export function SelectionBar(
  { count, moveTargets, moving, moveError, onCancel }: {
    count: number
    moveTargets: readonly MoveTarget[]
    moving?: boolean
    moveError: string | null
    onCancel: () => void
  },
): JSX.Element {
  const t = useAppText()
  return (
    <div
      class="flex flex-col gap-3 md:sticky md:bottom-0 rounded-lg border border-subtle bg-surface p-3 shadow-sm"
      data-e2e="notes-move"
    >
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p class="min-w-0 flex-1 text-sm font-medium" aria-live="polite">
          {count === 0 ? t.t(`Notes.tickToMove`) : t.t(`Notes.selected`, { count })}
        </p>
        <Button
          type="button"
          variant="ghost"
          class="sm:order-last"
          onClick={onCancel}
          data-e2e="notes-select-cancel"
        >
          {t.t(`Notes.cancelSelect`)}
        </Button>
        {count > 0 && (
          <div class="flex w-full items-center gap-3 sm:w-auto">
            <label class="sr-only" for="notes-move-to">{t.t(`Notes.moveTo`)}</label>
            <Select
              id="notes-move-to"
              name="toGroupId"
              data-e2e="notes-move-to"
              translate={false}
              class="min-w-0 flex-1 sm:w-auto sm:flex-none"
              options={moveTargets.map((target) => ({ value: target.id, label: target.name }))}
            />
            <Button
              type="submit"
              data-e2e="notes-move-submit"
              busy={moving}
              busyLabel={t.t(`Notes.moving`)}
            >
              {t.t(`Notes.move`)}
            </Button>
          </div>
        )}
      </div>
      <ErrorState message={moveError} />
    </div>
  )
}

/** The sentences of a {@link Stamp}, by what happened to the note. */
const STAMP_KEYS = { updated: `Notes.updated`, created: `Notes.created` } as const

/**
 * A moment as "Updated 3 hours ago" or "Created 12 Mar 2026". Its hover text is the exact moment,
 * and a screen reader hears the exact moment too, not only the rough distance.
 */
function Stamp(
  { kind, at, day, class: className }: {
    kind: keyof typeof STAMP_KEYS
    at: string
    /** Shows the calendar day instead of the distance from now. */
    day?: boolean
    class?: string
  },
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  return (
    <span class={className}>
      <span aria-hidden="true">
        <Rich
          parts={t.parts(STAMP_KEYS[kind], { date: `` })}
          tags={{ date: () => day ? <OnDay at={at} /> : <When at={at} /> }}
        />
      </span>
      <span class="sr-only">{t.t(STAMP_KEYS[kind], { date: format.exact(at) })}</span>
    </span>
  )
}

/**
 * One note's row: its title (two lines at most), then who created it, when it changed and its
 * tags; from `sm` up the dates sit at the right, "Updated" over "Created". A note that never
 * changed after it was made says "Created" on a phone.
 */
export function NoteItem(
  { note, place, tags, navigate, selecting, ticked, onTick, menu }: {
    note: NoteRow
    place: ListPlace
    tags: readonly TagRow[]
    navigate?: Navigate
    selecting: boolean
    ticked: boolean
    onTick: (on: boolean) => void
    menu: ComponentChildren
  },
): JSX.Element {
  const t = useAppText()
  const edited = note.updatedAt !== undefined && note.updatedAt !== note.createdAt
  const phoneStamp = edited
    ? { kind: "updated" as const, at: note.updatedAt }
    : { kind: "created" as const, at: note.createdAt ?? note.updatedAt }
  const summary = (
    <div class="flex min-w-0 flex-1 gap-4">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <h2 class={ROW_TITLE} data-e2e="note-item-title" dir="auto" translate={false}>
          {selecting ? note.title : (
            <Link
              href={NOTE_PATHS.note(note.id)}
              navigate={navigate}
              class="block min-h-6 text-foreground after:absolute after:inset-0 focus-visible:outline-hidden focus-visible:after:ring-2 focus-visible:after:ring-focus focus-visible:after:ring-inset"
            >
              {note.title}
            </Link>
          )}
        </h2>
        {
          // The meta line: the author, when it changed (on a phone), then its tags.
        }
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          {
            // The author and, on a phone, the time stay on one line: a long name truncates rather
            // than leave the separator hanging at the end of a line.
          }
          <span class="flex min-w-0 max-w-full items-center gap-2 whitespace-nowrap">
            {note.authorName && (
              <span class="flex min-w-0 items-center gap-2">
                <Avatar
                  name={note.authorAvatarName ?? note.authorName}
                  src={note.authorPictureUrl}
                  alt=""
                  size="xs"
                  class="size-5 text-[10px]"
                />
                <span class="truncate" data-e2e="note-author" translate={false}>
                  {note.authorName}
                </span>
              </span>
            )}
            {note.authorName && phoneStamp.at && (
              <span aria-hidden="true" class="sm:hidden">
                ·
              </span>
            )}
            {phoneStamp.at && (
              <Stamp kind={phoneStamp.kind} at={phoneStamp.at} class="shrink-0 sm:hidden" />
            )}
          </span>
          <NoteTags tagIds={note.tagIds} tags={tags} max={ROW_TAGS} />
        </div>
      </div>
      <div class="hidden shrink-0 flex-col items-end gap-1 text-end text-sm text-muted sm:flex">
        {
          // "Updated" only once the note changed, as on a phone: an untouched note shows "Created".
        }
        {edited && <Stamp kind="updated" at={note.updatedAt!} />}
        {note.createdAt && <Stamp kind="created" at={note.createdAt} day />}
      </div>
    </div>
  )
  return (
    <div
      {...place}
      class={`flex min-h-14 items-stretch transition-colors hover:bg-hover ${place.class}`}
    >
      {selecting
        // While selecting, the whole row is the tick box's label: a tap anywhere on it ticks.
        ? (
          <Checkbox
            checked={ticked}
            onChange={(event) => onTick(event.currentTarget.checked)}
            aria-label={t.t(`Notes.tick`, { title: note.title })}
            labelClass="flex min-h-14 w-full cursor-pointer px-4 py-3 sm:px-6"
            data-e2e="note-select"
          >
            {summary}
          </Checkbox>
        )
        : (
          // Two areas side by side that never overlap: the title's link covers the summary (its
          // `after:` box stops at the summary's edge) and the menu has a column of its own, 8 px
          // clear of it.
          <>
            <div
              class={`relative flex min-w-0 flex-1 py-3 ps-4 sm:ps-6 ${
                menu ? "pe-2" : "pe-4 sm:pe-6"
              }`}
            >
              {summary}
            </div>
            {menu && <div class="flex shrink-0 items-center px-2 sm:pe-4">{menu}</div>}
          </>
        )}
    </div>
  )
}

/** A quiet line between a menu's everyday items and its destructive one. */
const MENU_DIVIDER = <div role="separator" class="my-1 border-t border-subtle" />

/**
 * A row's menu: open the note, move it to another group (which asks where), copy its link, and,
 * after a divider, delete it.
 */
export function NoteRowMenu(
  { note, navigate, onMove, onCopyLink, onDelete, disabled }: {
    note: NoteRow
    navigate?: Navigate
    onMove?: () => void
    onCopyLink?: () => void
    onDelete?: () => void
    disabled?: boolean
  },
): JSX.Element {
  const t = useAppText()
  return (
    <Dropdown
      trigger={<IconEllipsisVertical class="size-5" />}
      triggerLabel={t.t(`Notes.actions`, { title: note.title })}
      triggerClasses={MENU_TRIGGER_CLASSES}
      triggerDataE2E="note-menu"
    >
      <DropdownItem href={NOTE_PATHS.note(note.id)} navigate={navigate} dataE2E="note-open">
        {t.t(`Notes.open`)}
      </DropdownItem>
      {onMove && (
        <DropdownItem onClick={onMove} disabled={disabled} dataE2E="note-move">
          {t.t(`Notes.moveToGroup`)}
        </DropdownItem>
      )}
      {onCopyLink && (
        <DropdownItem onClick={onCopyLink} dataE2E="note-copy-link">
          {t.t(`Notes.copyLink`)}
        </DropdownItem>
      )}
      {onDelete && MENU_DIVIDER}
      {onDelete && (
        <DropdownItem onClick={onDelete} danger dataE2E="note-delete">
          {t.t(`Notes.delete`)}
        </DropdownItem>
      )}
    </Dropdown>
  )
}

/**
 * Asks which group a note moves to, as bulk move does: the note's title on its own line, a select
 * of the groups the person may write in and a Move button. Move moves the note at once; Cancel,
 * Escape or the backdrop keeps it where it is.
 */
export function MoveNoteDialog(
  { note, moveTargets, onMove, onCancel }: {
    note: { title: string }
    moveTargets: readonly MoveTarget[]
    onMove: (toGroupId: string) => void
    onCancel: () => void
  },
): JSX.Element {
  const t = useAppText()
  return (
    <Modal
      open
      title={t.t(`MoveNote.title`)}
      cancelLabel={t.t(`MoveNote.cancel`)}
      onClose={onCancel}
      ariaDescribedBy="note-move-hint"
      dataE2E="note-move-dialog"
    >
      <ScreenForm onSubmit={(data) => onMove(String(data.get("toGroupId") ?? ""))}>
        <Stack>
          <div>
            <p class="font-medium break-words text-foreground" data-e2e="note-move-note">
              {userValue(note.title)}
            </p>
            <p id="note-move-hint" class="text-sm text-muted">{t.t(`MoveNote.hint`)}</p>
          </div>
          <Field id="note-move-to" label={t.t(`Notes.moveTo`)}>
            <Select
              name="toGroupId"
              data-e2e="note-move-to"
              translate={false}
              autofocus
              options={moveTargets.map((target) => ({ value: target.id, label: target.name }))}
            />
          </Field>
          <DialogActions>
            <Button type="button" variant="ghost" onClick={onCancel} data-e2e="note-move-cancel">
              {t.t(`MoveNote.cancel`)}
            </Button>
            <Button type="submit" data-e2e="note-move-submit">{t.t(`MoveNote.move`)}</Button>
          </DialogActions>
        </Stack>
      </ScreenForm>
    </Modal>
  )
}
