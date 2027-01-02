import { batch, useSignal } from "@preact/signals"
import { useEffect, useMemo, useRef } from "preact/hooks"
import { useUrlFilters } from "@spy4x/preact-signals/use-url-filters"
import { copyToClipboard } from "@spy4x/platform/browser/clipboard"
import { useLocation, useSearch } from "wouter-preact"
import { canWrite, GroupRole } from "@domain/groups"
import { GROUP_PATHS } from "@ui/shell/progressive.tsx"
import { isGuestSession } from "../state/guest.ts"
import { sellingOn } from "../native-app.ts"
import { type PlanRefusalSources, usePlanRefusals } from "./plan-refusals.ts"
import { moveTargetsOf, NotesScreen } from "@ui/notes/notes-screen.tsx"
import {
  defaultDirection,
  NOTE_SORTS,
  type NoteFilters,
  type NoteSort,
} from "@ui/notes/notes-filter.ts"
import { groupsStore } from "../state/groups.ts"
import { reviewChanges } from "./review-changes.ts"
import { membersStore } from "../state/members.ts"
import { notesStore } from "../state/notes.ts"
import { sessionState } from "../state/session.ts"
import { tagsStore } from "../state/tags.ts"
import { selectionStore } from "../state/selection.ts"
import { toasts } from "../state/toasts.ts"
import { useUndoToast } from "./use-undo-toast.ts"
import { personName, personPicture } from "./note-people.ts"
import { movedToast } from "./note-toasts.ts"
import { copyNoteLink } from "./note-actions.ts"
import { OfflineStatus } from "../modules.ts"
import { OnboardingView } from "./OnboardingView.tsx"
import { useAppText } from "@ui/shell/i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import { singleKeys } from "@platform/shortcuts.ts"

/** The filter parameters "Clear filters" takes out of the address; search and sort stay. */
const FILTER_PARAMS = ["tag", "match", "author", "mine"]

/**
 * Wires the notes list to the notes store for `/notes`. The notes are those of the person's
 * selected group (the selection store); the group's name and the person's role come from the
 * groups store, and the authors' names from the members store. The search, filters and order live
 * in the address: `?q=`, `?tag=` (repeated, one per tag), `?match=all`, `?author=<userId>`,
 * `?mine=1`, `?sort=created|title` and `?dir=asc|desc`, the last only when it is not the order's
 * own direction. Writing happens on a note's own page, see `NoteEditorView`.
 *
 * A plan whose note cap is 0 gets no New note, Import, Restore or Undo of a delete, since each makes
 * a note; its owner gets "Choose a plan" in the empty list instead, unless the app sells nothing (the
 * iOS app) or the person is a guest, as on the overview. `planSources` is where that plan is read,
 * which tests replace.
 */
export function NotesView({ planSources }: { planSources?: PlanRefusalSources } = {}) {
  const [path, navigate] = useLocation()
  const t = useAppText()
  const store = notesStore
  const groupId = selectionStore.groupId.value
  const refused = usePlanRefusals(groupId, planSources)
  useUndoToast(store, !refused.notes)
  const offline = useSignal(navigator.onLine === false)
  useEffect(() => {
    const update = () => {
      offline.value = navigator.onLine === false
      if (store.windowState.value) void store.refresh().catch(() => {})
      if (tagsStore.windowState.value) void tagsStore.refresh().catch(() => {})
    }
    addEventListener("offline", update)
    addEventListener("online", update)
    if (
      groupId === store.groupId.value &&
      store.windowState.value === (offline.value ? "online" : "saved")
    ) update()
    return () => {
      removeEventListener("offline", update)
      removeEventListener("online", update)
    }
  }, [])
  useEffect(() => {
    if (groupId) {
      void store.open(groupId, null)
      void tagsStore.open(groupId)
      void membersStore.open(groupId)
    }
  }, [groupId])

  // The search and the single-value filters go through `useUrlFilters`, which spares the history
  // a step per typed letter. The tags are a repeated `tag=` parameter, which that hook does not
  // read, so they are read and written through the router's own search parameters.
  const q = useSignal<string | number | null>("")
  const author = useSignal<string | number | null>("")
  const mine = useSignal<string | number | null>("")
  const match = useSignal<string | number | null>("any")
  const sort = useSignal<string | number | null>("updated")
  // Empty while the order runs its own way (`defaultDirection`), so the address stays clean.
  const dir = useSignal<string | number | null>("")
  useUrlFilters({
    q: { signal: q, urlParam: "q", initialValue: "" },
    author: { signal: author, urlParam: "author", initialValue: "" },
    mine: { signal: mine, urlParam: "mine", initialValue: "", parser: (v) => v === "1" ? "1" : "" },
    match: {
      signal: match,
      urlParam: "match",
      initialValue: "any",
      parser: (v) => v === "all" ? "all" : "any",
    },
    sort: {
      signal: sort,
      urlParam: "sort",
      initialValue: "updated",
      parser: (v) => NOTE_SORTS.some((option) => option.value === v) ? v : "updated",
    },
    dir: {
      signal: dir,
      urlParam: "dir",
      initialValue: "",
      parser: (v) => v === "asc" || v === "desc" ? v : "",
    },
  })
  const params = new URLSearchParams(useSearch())
  // The router's `setParams` leaves a bare "?" once the last parameter goes (`/notes?`): this
  // writes the address itself, with no "?" when nothing is left.
  const editParams = (edit: (next: URLSearchParams) => void) => {
    const next = new URLSearchParams(params)
    edit(next)
    navigate(next.size > 0 ? `${path}?${next}` : path)
  }
  const filters: NoteFilters = {
    q: String(q.value ?? ""),
    tagIds: params.getAll("tag"),
    match: match.value === "all" ? "all" : "any",
    author: author.value ? String(author.value) : null,
    mine: mine.value === "1",
    sort: (sort.value ?? "updated") as NoteSort,
    direction: dir.value === "asc" || dir.value === "desc"
      ? dir.value
      : defaultDirection((sort.value ?? "updated") as NoteSort),
  }
  const setTags = (ids: readonly string[]) =>
    editParams((next) => {
      next.delete("tag")
      for (const id of ids) next.append("tag", id)
    })

  // An Undo that ends while the list is not on screen must not move focus when it returns.
  useEffect(() => {
    store.listShown.value = true
    return () => {
      store.listShown.value = false
      store.clearUndoOutcome()
    }
  }, [])

  const membership = groupId
    ? groupsStore.groups.value.find((group) => group.id === groupId)
    : undefined
  const end = useRef<HTMLDivElement>(null)
  const active = membership && groupId === store.groupId.value && !store.showDeleted.value
  const saved = active && store.windowState.value === "saved"
  const cursor = active && !offline.value ? store.nextCursor.value : null
  // A filtered list may never fill the screen, so offer a button instead of waiting for a scroll.
  const filtered = filters.q || filters.tagIds.length || filters.author || filters.mine
  const watch = filtered ? null : cursor
  useEffect(() => {
    if (!watch || !end.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void store.loadMore()
    })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [watch, groupId])
  const user = sessionState.value.user
  const youId = user?.id ?? null
  const members = membersStore.groupId.value === groupId ? membersStore.members.value : null
  const source = groupId === store.groupId.value ? store.notes.value : []
  const notes = useMemo(
    () =>
      source.map((note) => ({
        ...note,
        authorId: note.createdByUserId === null ? null : String(note.createdByUserId),
        authorName: personName(t, note.createdByUserId, youId, members),
        authorPictureUrl: personPicture(note.createdByUserId, members, user),
        // "You" would draw a "Y": the person's own avatar takes their name, or their e-mail.
        authorAvatarName: note.createdByUserId === youId
          ? personName(t, youId, null, members)
          : undefined,
      })),
    [source, t, youId, members, user],
  )
  const moveTargets = membership && canWrite(membership.role)
    ? moveTargetsOf(groupsStore.groups.value, membership.id)
    : []
  const choosePlan = refused.notes && membership?.role === GroupRole.OWNER && sellingOn() &&
    !isGuestSession()
  return (
    <NotesScreen
      // Under the page header, which comes first on every page: the offline status, then the
      // first steps, where a new account lands after sign-in.
      intro={
        <>
          {groupId && (
            <OfflineStatus
              groupId={groupId}
              groups={groupsStore.groups.value}
              onResolved={() => void store.refresh().catch(() => {})}
              onReview={(id) => reviewChanges(id, navigate)}
            />
          )}
          {saved && offline.value && <p class="text-sm text-muted">{t.t(`Notes.olderOffline`)}</p>}
          <OnboardingView planSources={planSources} />
        </>
      }
      canCreate={!refused.notes}
      choosePlanHref={choosePlan && groupId ? GROUP_PATHS.billing(groupId) : null}
      group={membership
        ? { id: membership.id, name: membership.name, canWrite: canWrite(membership.role) }
        : null}
      notes={notes}
      endRef={watch ? end : undefined}
      nextPage={saved && !offline.value && !store.loading.value
        ? { cursor: "retry", load: store.loadMore }
        : filtered && cursor
        ? { cursor, load: store.loadMore }
        : undefined}
      tags={tagsStore.tags.value}
      // `n` is bound while the notes are on (`shortcutRows`), and only then is this page routed.
      singleKeys={singleKeys.on.value}
      filters={filters}
      onFiltersChange={(next) => {
        if (next.tagIds.join() !== filters.tagIds.join()) return setTags(next.tagIds)
        batch(() => {
          q.value = next.q
          author.value = next.author ?? ""
          mine.value = next.mine ? "1" : ""
          match.value = next.match
          sort.value = next.sort
          dir.value = next.direction === defaultDirection(next.sort) ? "" : next.direction
        })
      }}
      onClearFilters={() =>
        editParams((next) => {
          for (const name of FILTER_PARAMS) next.delete(name)
        })}
      authors={(members ?? []).map((member) => ({
        id: String(member.userId),
        name: personName(t, member.userId, null, members) ?? member.name,
        isYou: member.userId === youId,
      }))}
      youId={youId === null ? null : String(youId)}
      loading={store.loading.value || groupsStore.loading.value || groupId === null}
      offlineUnavailable={store.offlineUnavailable.value}
      listError={store.listError.value}
      moveTargets={moveTargets}
      onMove={async ({ toGroupId, noteIds }) => {
        if (!await store.move(toGroupId, noteIds)) return
        const target = moveTargets.find((group) => group.id === toGroupId)
        toasts.success({
          ...movedToast(t, noteIds.length, target?.name),
          dataE2E: "note-moved",
        })
      }}
      moving={store.moving.value}
      moveError={store.moveError.value}
      onDelete={(note) => void store.remove(note)}
      onCopyLink={(note) =>
        copyNoteLink(t, { id: note.id, groupName: membership?.name }, {
          base: location.href,
          copy: copyToClipboard,
          toasts,
        })}
      showDeleted={store.showDeleted.value}
      onShowDeletedChange={(on) => void store.setShowDeleted(on)}
      deletedNotes={store.deletedNotes.value}
      deletedLoading={store.deletedLoading.value}
      onRestore={async (note) => {
        const title = store.deletedNotes.value.find((deleted) => deleted.id === note.id)?.title
        if (await store.restore(note.id)) {
          toasts.success({
            title: t.t(`NotesView.restoredTitle`),
            body: title
              ? t.t(`NotesView.restored`, { title: isolate(title) })
              : t.t(`NotesView.restoredUntitled`),
            dataE2E: "note-restored",
          })
        }
      }}
      restoring={store.restoring.value}
      restoreError={store.restoreError.value}
      undoOutcome={store.undoOutcome.value}
      onUndoFocused={() => store.clearUndoOutcome()}
      navigate={navigate}
    />
  )
}
