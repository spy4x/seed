import type { ComponentChildren, JSX, Ref } from "preact"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { Card } from "@spy4x/preact-ui/card"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { EmptyState } from "@spy4x/preact-ui/empty-state"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { When } from "@spy4x/preact-ui/format"
import { Stack } from "@spy4x/preact-ui/layout"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { IconPlus } from "@spy4x/preact-icons"
import { NOTE_IMPORT_KIND, NOTE_RESTORE_DAYS } from "@domain/notes"
import { PageAction, PageHeader } from "@spy4x/preact-ui/page-header"
import { Rich } from "@spy4x/preact-ui/i18n"
import { isolate } from "@spy4x/preact-ui/bdi"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import type { TagRow } from "./tag-parts.tsx"
import { NotesList } from "./notes-list.tsx"
import type { VirtualListHandle } from "@spy4x/preact-ui/virtual-list"
import {
  IMPORT_PATHS,
  type Navigate,
  NOTE_PATHS,
  SCREEN_PATHS,
  ScreenForm,
  TAG_PATHS,
} from "../shell/progressive.tsx"
import {
  filterNotes,
  NO_NOTE_FILTERS,
  type NoteFilters,
  noteSearch,
  withOneAuthor,
} from "./notes-filter.ts"
import {
  MENU_TRIGGER_CLASSES,
  MoveNoteDialog,
  type MoveTarget,
  moveTargetsOf,
  type NoteAuthor,
  type NoteDraft,
  type NoteFormErrors,
  NoteItem,
  type NoteRow,
  NoteRowMenu,
  NotesFilterBar,
  type NotesGroup,
  ROW_TITLE,
  SelectionBar,
  userValue,
} from "./notes-parts.tsx"

export {
  MENU_TRIGGER_CLASSES,
  MoveNoteDialog,
  type MoveTarget,
  moveTargetsOf,
  type NoteAuthor,
  type NoteDraft,
  type NoteFormErrors,
  type NoteRow,
  type NotesGroup,
  userValue,
}

/**
 * Where focus goes once the list changes: after the row of note `id` (at `index`) leaves, the row
 * now in its place; with no `id`, the header's "More actions".
 */
interface FocusAfter {
  id: string | null
  index: number
}

/** One empty list for every render, so the rows built from it stay the same. */
const NO_NOTES: readonly NoteRow[] = []

export interface NotesScreenProps {
  /** `null` while the group is not known yet (loading), or when the person is not a member. */
  group: NotesGroup | null
  notes: readonly NoteRow[]
  loading: boolean
  offlineUnavailable?: boolean
  /** The app observes this marker to request another page as the list ends. */
  endRef?: Ref<HTMLDivElement>
  /** Request another page even when the filtered results do not fill the screen. */
  nextPage?: { cursor: string; load: () => void }
  /** The error of the list itself, such as a failed read. */
  listError: Message | null
  /**
   * The other groups the person may move notes to. Empty (or left out) hides every move, so a
   * person with nowhere to move to sees a plain list.
   */
  moveTargets?: readonly MoveTarget[]
  /** Moves notes to another group: one from its row's menu, or the ticked ones. */
  onMove?: (input: { toGroupId: string; noteIds: string[] }) => void
  moving?: boolean
  /** The refusal of the last move. */
  moveError?: Message | null
  /**
   * Deletes a note from its row's menu at once: the app offers Undo in a toast, so there is no
   * confirmation. Left out, rows offer no delete.
   */
  onDelete?: (note: { id: string; version: number }) => void
  /** Copies the link to a note, from its row's menu. Left out, the menu offers no "Copy link". */
  onCopyLink?: (note: { id: string; title: string }) => void
  /**
   * The "Show deleted" filter is on: the list shows `deletedNotes`, each with a Restore button for
   * an editor. Left out, `onShowDeletedChange` hides the filter's menu entry.
   */
  showDeleted?: boolean
  onShowDeletedChange?: (on: boolean) => void
  deletedNotes?: readonly NoteRow[]
  deletedLoading?: boolean
  /** Restores a deleted note from its row. Left out, or for a viewer, rows offer no restore. */
  onRestore?: (note: { id: string }) => void
  /** The id of the note being restored: its button is busy and the others wait. */
  restoring?: string | null
  /** Why the last restore failed; a plan refusal shows as an upgrade prompt. */
  restoreError?: NoteFormErrors | null
  /**
   * How an Undo of a delete ended. The toast that offers it lives outside the screen and vanishes
   * at once, so the screen moves focus: to the restored note's row, or, when the restore failed,
   * to "More actions".
   */
  undoOutcome?: { id: string; restored: boolean } | null
  /** Called once focus has moved after an Undo, so the app forgets the outcome. */
  onUndoFocused?: () => void
  /** The group's tags: shown on the rows and offered as a filter. Left out, notes show no tags. */
  tags?: readonly TagRow[]
  /**
   * The search, the filters and the order. The app keeps them in the address; the screen filters
   * the list it was given, so they work on the device's copy offline. Left out with
   * `onFiltersChange`, there is no filter bar.
   */
  filters?: NoteFilters
  /** Called with the whole new set when the person changes the search, a filter or the order. */
  onFiltersChange?: (filters: NoteFilters) => void
  /** Clears the tags, author and "Created by me" filters at once, as one change of the address. */
  onClearFilters?: () => void
  /** The "Author" menu also includes the selected author when absent from these members. */
  authors?: readonly NoteAuthor[]
  /** The person's own id, for "Created by me". Left out, there is no such toggle. */
  youId?: string | null
  navigate?: Navigate
  /**
   * Whether the app binds `n` to a new note: it passes its single-keys setting. Only then does New
   * note show `n`. Left out, no key is shown.
   */
  singleKeys?: boolean
  /**
   * Whether the group's plan lets a note be made; left out, it does. `false` (its note cap is 0)
   * leaves out New note, in the header and the empty list, Import, and Restore of a deleted note.
   */
  canCreate?: boolean
  /**
   * Where the owner chooses a plan, offered by the empty list in place of New note while the plan
   * refuses notes (`canCreate` false). `null` or left out, the empty list offers nothing.
   */
  choosePlanHref?: string | null
  /** Drawn right under the page header, above the list: the app's offline status and first steps. */
  intro?: ComponentChildren
}

/**
 * What the page shows while it has no group: the group still loading, or a group that does not
 * exist, with the way back to the groups. The notes, note, tags and tag pages share it.
 */
export function NoGroup(
  { loading, navigate }: { loading: boolean; navigate?: Navigate },
): JSX.Element {
  const t = useAppText()
  if (loading) return <ListLoading label={t.t(`NoGroup.loading`)} />
  return (
    <ListEmpty
      title={t.t(`NoGroup.title`)}
      action={
        <Button href={SCREEN_PATHS.groups} navigate={navigate} variant="outline">
          {t.t(`NoGroup.back`)}
        </Button>
      }
    />
  )
}

/**
 * The notes of one group, as a list of rows under a bar to search, filter and sort them. Writing
 * happens on the note's own page (`NoteEditorScreen`): "New note" and each note's title open it.
 * Each row names its author, when it changed and was created, and its tags, and has a menu to open
 * it, move it to another group, copy its link or delete it (Undo comes from the app's toast).
 * "Select notes" in the header's menu ticks several notes at once and moves them together, all or
 * none. "Show deleted notes" in the same menu swaps the list for the deleted notes, which an editor
 * can restore.
 */
export function NotesScreen(props: NotesScreenProps): JSX.Element {
  const { group, loading, navigate, nextPage } = props
  const t = useAppText()
  const allNotes = props.notes
  const tags = props.tags ?? []
  const filters = withOneAuthor(props.filters ?? NO_NOTE_FILTERS, props.youId ?? null)
  const search = useMemo(() => noteSearch(allNotes), [allNotes])
  const known = { youId: props.youId ?? null, knownTagIds: tags.map((tag) => tag.id) }
  // By value: the app passes new objects each render, and a tick must not sort the list again.
  const notes = useMemo(
    () => filterNotes(allNotes, filters, { ...known, search }),
    [search, JSON.stringify([filters, known])],
  )
  const moveTargets = group?.canWrite && props.onMove ? props.moveTargets ?? [] : []
  const onDelete = group?.canWrite ? props.onDelete : undefined
  const deletedMode = Boolean(props.showDeleted && props.onShowDeletedChange)
  const deletedNotes = props.deletedNotes ?? NO_NOTES
  const canCreate = Boolean(group?.canWrite) && props.canCreate !== false
  const onRestore = canCreate ? props.onRestore : undefined
  const rows = deletedMode ? deletedNotes : notes
  const [selecting, setSelecting] = useState(false)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [moving, setMoving] = useState<NoteRow | null>(null)
  const page = useRef<HTMLDivElement>(null)
  const [focusAfter, setFocusAfter] = useState<FocusAfter | null>(null)
  const positions = useMemo(() => new Map(rows.map((note, index) => [note.id, index])), [rows])
  const virtual = useRef<VirtualListHandle>(null)

  /**
   * Focuses `target` in the row of note `id`, scrolling to the row first when the list has not
   * drawn it; without one, the header's "More actions".
   */
  function focusRow(id: string | null, target: string) {
    const find = () =>
      id ? page.current?.querySelector<HTMLElement>(`[data-e2e="note-${id}"] ${target}`) : null
    const focus = () =>
      (find() ?? page.current?.querySelector<HTMLElement>("[data-e2e=notes-menu]"))?.focus()
    if (!id || find()) return focus()
    virtual.current?.scrollToKey(id)
    // The list draws the row in a microtask, so this runs after it, once.
    setTimeout(focus)
  }

  // A page can insert matches anywhere in the chosen order. Only move focus if the person
  // stayed on Load more, which disappears on the last page.
  const paging = useRef<{ button: HTMLElement; before: typeof positions } | null>(null)
  useLayoutEffect(() => {
    const request = paging.current
    paging.current = null
    if (!request) return
    const { button, before } = request
    const { activeElement, body } = button.ownerDocument
    if (activeElement !== button && (button.isConnected || activeElement !== body)) return
    const first = rows.find((note) => !before.has(note.id))
    if (first) focusRow(first.id, "a")
    else if (!nextPage) {
      page.current?.querySelector<HTMLElement>("[data-e2e=filter-search]")?.focus()
    }
  }, [nextPage?.cursor])

  // A finished move with no refusal ends the selection: the ticked notes have left the list.
  const wasMoving = useRef(props.moving)
  useEffect(() => {
    if (wasMoving.current && !props.moving && !props.moveError) {
      if (selecting) setFocusAfter({ id: null, index: 0 })
      setSelecting(false)
      setTicked(new Set())
    }
    wasMoving.current = props.moving
  }, [props.moving, props.moveError])

  // A row that left the list, or a selection that ended, would leave focus on the page's body.
  // Focus goes to the next row's menu, else the previous row's, else the header's "More actions".
  useEffect(() => {
    if (!focusAfter) return
    // A refused delete or move keeps the note; a later live change must not pull focus to it.
    if (props.moveError || props.listError || props.restoreError?.form) return setFocusAfter(null)
    if (focusAfter.id && positions.has(focusAfter.id)) return
    const next = focusAfter.id ? rows[focusAfter.index] ?? rows[focusAfter.index - 1] : undefined
    focusRow(next?.id ?? null, deletedMode ? "[data-e2e=note-restore]" : "[data-e2e=note-menu]")
    setFocusAfter(null)
  }, [focusAfter, rows, props.moveError, props.listError, props.restoreError])

  // Undo's toast is gone by now and focus would fall to the page's body.
  const { undoOutcome, onUndoFocused } = props
  useEffect(() => {
    if (!undoOutcome) return
    const shown = undoOutcome.restored && positions.has(undoOutcome.id)
    focusRow(shown ? undoOutcome.id : null, "a")
    onUndoFocused?.()
  }, [undoOutcome])

  if (!group) {
    return (
      <ListPage>
        <PageHeader title={t.t(`Notes.title`)} />
        {props.intro}
        <NoGroup loading={loading} navigate={navigate} />
      </ListPage>
    )
  }

  const canSelect = moveTargets.length > 0 && notes.length > 0
  // A ticked note the filters have since hidden is not moved.
  const shown = [...ticked].filter((id) => positions.has(id))
    .sort((a, b) => positions.get(a)! - positions.get(b)!)
  const stopSelecting = () => {
    setSelecting(false)
    setTicked(new Set())
    setFocusAfter({ id: null, index: 0 })
  }
  const tick = (id: string, on: boolean) =>
    setTicked((ids) => {
      const next = new Set(ids)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const leaving = (note: NoteRow) =>
    setFocusAfter({ id: note.id, index: positions.get(note.id) ?? -1 })
  const change = (next: Partial<NoteFilters>) => props.onFiltersChange?.({ ...filters, ...next })
  const showBar = !deletedMode && !selecting && props.onFiltersChange !== undefined &&
    (allNotes.length > 0 || filters.author !== null)

  const list = (
    <NotesList
      notes={notes}
      dataE2E="note-list"
      listRef={virtual}
      renderNote={(note, place) => (
        <NoteItem
          key={note.id}
          place={place}
          note={note}
          tags={tags}
          navigate={navigate}
          selecting={selecting}
          ticked={ticked.has(note.id)}
          onTick={(on) => tick(note.id, on)}
          menu={!selecting && (
            <NoteRowMenu
              note={note}
              navigate={navigate}
              onMove={moveTargets.length > 0 ? () => setMoving(note) : undefined}
              onCopyLink={props.onCopyLink && (() => props.onCopyLink?.(note))}
              onDelete={onDelete &&
                (() => {
                  leaving(note)
                  onDelete({ id: note.id, version: note.version })
                })}
              disabled={props.moving}
            />
          )}
        />
      )}
    />
  )

  const deletedList = (
    <NotesList
      notes={deletedNotes}
      dataE2E="deleted-note-list"
      listRef={virtual}
      renderNote={(note, place) => (
        <div
          {...place}
          key={note.id}
          class={`flex min-h-14 items-center gap-3 px-4 py-3 sm:px-6 ${place.class}`}
        >
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <h2 class={ROW_TITLE} data-e2e="note-item-title" dir="auto" translate={false}>
              {note.title}
            </h2>
            {note.updatedAt && (
              <p class="text-sm text-muted">
                <Rich
                  parts={t.parts(`Notes.deleted`, { date: `` })}
                  tags={{ date: () => <When at={note.updatedAt!} /> }}
                />
              </p>
            )}
          </div>
          {onRestore && (
            <Button
              type="button"
              variant="outline"
              class="min-h-11 shrink-0"
              aria-label={t.t(`Notes.restoreNote`, { title: note.title })}
              busy={props.restoring === note.id}
              busyLabel={t.t(`Notes.restoring`)}
              disabled={Boolean(props.restoring)}
              data-e2e="note-restore"
              onClick={() => {
                leaving(note)
                onRestore({ id: note.id })
              }}
            >
              {t.t(`Notes.restore`)}
            </Button>
          )}
        </div>
      )}
    />
  )

  const query = filters.q.trim()
  const emptyList = query !== ""
    ? (
      <ListEmpty
        title={t.t(`Notes.noMatch`, { query })}
        description={t.t(`Notes.noMatchHint`)}
        action={
          <Button
            type="button"
            variant="outline"
            onClick={() => change({ q: "" })}
            data-e2e="notes-search-clear"
          >
            {t.t(`Notes.clearSearch`)}
          </Button>
        }
      />
    )
    : (
      <ListEmpty
        title={t.t(`Notes.noFilterMatch`)}
        description={t.t(`Notes.noFilterMatchHint`)}
        action={
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              props.onClearFilters
                ? props.onClearFilters()
                : change({ tagIds: [], match: "any", author: null, mine: false })}
            data-e2e="notes-filters-clear"
          >
            {t.t(`Notes.clearFilters`)}
          </Button>
        }
      />
    )

  return (
    <ListPage pageRef={page}>
      <PageHeader
        title={t.t(`Notes.title`)}
        subtitle={group.name}
        subtitleDataE2E="notes-group"
        action={canCreate && (
          <PageAction
            label={t.t(`Notes.new`)}
            Icon={IconPlus}
            href={NOTE_PATHS.new}
            navigate={navigate}
            keyshortcuts={props.singleKeys ? [`n`] : undefined}
            dataE2E="note-new"
          />
        )}
        menuDataE2E="notes-menu"
        menu={
          <>
            {props.onShowDeletedChange && !selecting && (
              <DropdownItem
                onClick={() => props.onShowDeletedChange?.(!deletedMode)}
                dataE2E="notes-show-deleted"
              >
                {deletedMode ? t.t(`Notes.showLive`) : t.t(`Notes.showDeleted`)}
              </DropdownItem>
            )}
            {canSelect && !selecting && !deletedMode && (
              <DropdownItem onClick={() => setSelecting(true)} dataE2E="notes-select">
                {t.t(`Notes.select`)}
              </DropdownItem>
            )}
            {canCreate && !selecting && (
              <DropdownItem
                href={IMPORT_PATHS.new(NOTE_IMPORT_KIND.id)}
                navigate={navigate}
                dataE2E="notes-import"
              >
                {t.t(`Notes.import`)}
              </DropdownItem>
            )}
            <DropdownItem href={TAG_PATHS.list} navigate={navigate} dataE2E="notes-tags">
              {t.t(`Notes.manageTags`)}
            </DropdownItem>
          </>
        }
      />
      {props.intro}
      <Stack>
        {!group.canWrite && (
          <p class="text-sm text-muted" data-e2e="notes-read-only">
            {t.t(`Notes.readOnly`)}
          </p>
        )}
        {showBar && (
          <NotesFilterBar
            filters={filters}
            onChange={change}
            onClear={props.onClearFilters}
            notes={allNotes}
            tags={tags}
            authors={props.authors ?? []}
            youId={props.youId ?? null}
            count={t.t(`Notes.count`, { count: notes.length })}
          />
        )}
        <ErrorState message={messageText(t, props.listError)} />
        {!selecting && !deletedMode && <ErrorState message={messageText(t, props.moveError)} />}
        {deletedMode && (
          <div
            class="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-subtle bg-surface p-3"
            data-e2e="notes-deleted-banner"
          >
            <p class="min-w-0 flex-1 text-sm">
              {t.t(`Notes.deletedBanner`, { count: NOTE_RESTORE_DAYS })}
            </p>
            <Button
              type="button"
              variant="ghost"
              class="min-h-11"
              onClick={() => props.onShowDeletedChange?.(false)}
              data-e2e="notes-show-live"
            >
              {t.t(`Notes.backToNotes`)}
            </Button>
          </div>
        )}
        {props.restoreError?.plan
          ? (
            <PlanRefusalNotice
              groupId={group.id}
              refusal={props.restoreError.plan}
              navigate={navigate}
            />
          )
          : <ErrorState message={messageText(t, props.restoreError?.form)} />}
        {deletedMode
          ? deletedNotes.length === 0
            ? props.deletedLoading
              ? <ListLoading label={t.t(`Notes.deletedLoading`)} />
              : <ListEmpty title={t.t(`Notes.deletedEmpty`)} />
            : deletedList
          : allNotes.length > 0 && notes.length === 0
          ? emptyList
          : notes.length === 0 && loading
          ? <ListLoading label={t.t(`Notes.loading`)} />
          : notes.length === 0 && props.offlineUnavailable
          ? (
            <ListEmpty
              title={t.t(`Notes.offlineUnavailable`)}
              description={t.t(`Notes.offlineHint`)}
            />
          )
          : notes.length === 0
          ? (
            <ListEmpty
              title={t.t(`Notes.empty`)}
              description={canCreate
                ? t.t(`Notes.emptyHint`, { group: isolate(group.name) })
                : props.choosePlanHref
                ? t.t(`OverviewScreen.choosePlanText`)
                : undefined}
              action={canCreate
                ? (
                  <Button
                    href={NOTE_PATHS.new}
                    navigate={navigate}
                    variant="secondary"
                    data-e2e="note-new-empty"
                  >
                    {t.t(`Notes.new`)}
                  </Button>
                )
                : props.choosePlanHref && (
                  <Button
                    href={props.choosePlanHref}
                    navigate={navigate}
                    variant="secondary"
                    class="min-h-11 sm:min-h-9"
                    data-e2e="notes-choose-plan"
                  >
                    {t.t(`OverviewScreen.choosePlan`)}
                  </Button>
                )}
            />
          )
          : selecting
          ? (
            <ScreenForm
              pending={props.moving}
              onSubmit={(data) =>
                props.onMove?.({
                  toGroupId: String(data.get("toGroupId") ?? ""),
                  noteIds: shown,
                })}
            >
              <Stack>
                {list}
                <SelectionBar
                  count={shown.length}
                  moveTargets={moveTargets}
                  moving={props.moving}
                  moveError={messageText(t, props.moveError)}
                  onCancel={stopSelecting}
                />
              </Stack>
            </ScreenForm>
          )
          : list}
        {!deletedMode && props.endRef && <div ref={props.endRef} aria-hidden="true" />}
        {!deletedMode && nextPage && (
          <div class="flex justify-center">
            <Button
              variant="secondary"
              class="min-h-11 sm:min-h-9"
              onClick={(event) => {
                paging.current = { button: event.currentTarget, before: positions }
                nextPage.load()
              }}
              data-e2e="notes-more"
            >
              {t.t(`Notes.loadMore`)}
            </Button>
          </div>
        )}
      </Stack>
      {moving && (
        <MoveNoteDialog
          note={moving}
          moveTargets={moveTargets}
          onMove={(toGroupId) => {
            setMoving(null)
            leaving(moving)
            props.onMove?.({ toGroupId, noteIds: [moving.id] })
          }}
          // The dialog gives focus back to the row's menu it was opened from.
          onCancel={() => setMoving(null)}
        />
      )}
    </ListPage>
  )
}

/**
 * The page's content, in the column the app's frame sets: never a width of its own. The header and
 * the content under it sit the page's gap apart.
 */
function ListPage(
  { children, pageRef }: { children?: ComponentChildren; pageRef?: Ref<HTMLDivElement> },
): JSX.Element {
  return <div class="flex flex-col gap-8" ref={pageRef}>{children}</div>
}

/**
 * A list: one card, its rows split by a quiet line. The card never clips (`overflow-hidden`), so a
 * row's menu opens over the rows below it instead of being cut off; the first and last rows round
 * their own corners so a hover background still follows the card's.
 */
export function ListCard(
  { children, dataE2E }: { children?: ComponentChildren; dataE2E: string },
): JSX.Element {
  return (
    <Card>
      <ul
        class="divide-y divide-subtle *:first:rounded-t-[var(--radius-primary,0.5rem)] *:last:rounded-b-[var(--radius-primary,0.5rem)]"
        data-e2e={dataE2E}
      >
        {children}
      </ul>
    </Card>
  )
}

/** How long a read may take before the page says it is loading, so a fast one never flickers. */
const LOADING_DELAY_MS = 300

/** `true` once `active` has held for `LOADING_DELAY_MS`; `false` again as soon as it ends. */
export function useWaited(active: boolean): boolean {
  const [waited, setWaited] = useState(false)
  useEffect(() => {
    if (!active) return setWaited(false)
    const timer = setTimeout(() => setWaited(true), LOADING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [active])
  return waited
}

/**
 * What a list shows while its rows are read: nothing for the first 300 ms, so a fast read never
 * flashes, then a skeleton and one polite status line for a screen reader, which the skeleton hides
 * itself from. The status element is there from the start, empty, and filled later: a screen reader
 * announces text put into a live region that was already mounted, not one that appears with its
 * text. A card that says "Loading…" reads as an empty list.
 */
export function ListLoading(
  { label, rows }: { label: string; rows?: number },
): JSX.Element {
  const waited = useWaited(true)
  return (
    <div data-e2e="list-loading">
      <p role="status" class="sr-only">{waited ? label : ``}</p>
      {waited && <LoadingSkeleton rows={rows} />}
    </div>
  )
}

/**
 * What a list shows while it has no rows (empty, or filtered to nothing): `EmptyState`
 * inside the list's own card, without its dashed border, so it reads as part of the page.
 */
export function ListEmpty(
  { icon, title, description, action }: {
    /** A decorative icon tile above the title. */
    icon?: ComponentChildren
    title: string
    description?: string
    action?: ComponentChildren
  },
): JSX.Element {
  return (
    <Card>
      <EmptyState
        headingLevel={2}
        icon={icon}
        title={title}
        description={description}
        action={action}
        inset
      />
    </Card>
  )
}
