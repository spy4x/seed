import { useSignal } from "@preact/signals"
import { useEffect } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { canWrite } from "@domain/groups"
import { TagsScreen } from "@ui/notes/tags-screen.tsx"
import { groupsStore } from "../state/groups.ts"
import { reviewChanges } from "./review-changes.ts"
import { notesStore } from "../state/notes.ts"
import { selectionStore } from "../state/selection.ts"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { notesOn, OfflineStatus } from "../modules.ts"
import { deleteAndAnnounce } from "./tag-delete.ts"
import { useAppText } from "@ui/shell/i18n.ts"

/**
 * Wires the tags page to the tags store for `/tags`. The tags are those of the person's selected
 * group, as the notes are; whoever may write notes may change tags, on the tag editor's pages.
 */
export function TagsView() {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = tagsStore
  const groupId = selectionStore.groupId.value
  const offline = useSignal(navigator.onLine === false)
  useEffect(() => {
    const update = () => {
      offline.value = navigator.onLine === false
      if (store.windowState.value) void store.refresh().catch(() => {})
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
    if (groupId) void store.open(groupId)
  }, [groupId])
  const membership = groupId
    ? groupsStore.groups.value.find((group) => group.id === groupId)
    : undefined
  const writable = membership ? canWrite(membership.role) : false
  const notes = notesOn()
  const showOfflineCounts = notes && Boolean(membership) && groupId === store.groupId.value &&
    store.windowState.value === "saved" && offline.value &&
    store.tags.value.some((tag) => tag.noteCount !== undefined)
  return (
    <TagsScreen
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
          {showOfflineCounts && (
            <p class="text-sm text-muted text-pretty" data-e2e="tags-offline-counts">
              {t.t(`Tags.offlineCounts`)}
            </p>
          )}
        </>
      }
      group={membership ? { id: membership.id, name: membership.name, canWrite: writable } : null}
      tags={store.tags.value}
      loading={store.loading.value || groupsStore.loading.value || groupId === null}
      listError={store.listError.value}
      onDelete={writable
        ? (id) => void deleteAndAnnounce(t, store, id, notes ? notesStore : null, toasts)
        : undefined}
      deleting={store.deleting.value}
      navigate={navigate}
      notes={notes}
    />
  )
}
