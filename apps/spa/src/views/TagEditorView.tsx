import { signal, useSignal } from "@preact/signals"
import { useEffect, useLayoutEffect } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { createOnlineStatus } from "@spy4x/preact-signals/online"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { canWrite } from "@domain/groups"
import { DEFAULT_TAG_COLOR } from "@domain/tags"
import { TagEditorScreen, tagMenuActions } from "@ui/notes/tag-editor-screen.tsx"
import { TAG_PATHS } from "@ui/shell/progressive.tsx"
import { groupsStore } from "../state/groups.ts"
import { leaveGuard } from "../state/leave.ts"
import { reviewChanges } from "./review-changes.ts"
import { notesStore } from "../state/notes.ts"
import { selectionStore } from "../state/selection.ts"
import { tagsStore } from "../state/tags.ts"
import { toasts } from "../state/toasts.ts"
import { currentLayer, notesOn, OfflineStatus } from "../modules.ts"
import { isSpaPath } from "./spa-paths.ts"
import { deleteAndAnnounce } from "./tag-delete.ts"
import { announceSave } from "./editor-save.ts"
import { useAppText } from "@ui/shell/i18n.ts"
import { isolate } from "@spy4x/preact-ui/bdi"
import { afterPalette } from "./palette-attach.ts"
import { readyActions, type TagPageActions } from "./shortcuts.ts"

const network = createOnlineStatus()

/**
 * What the open tag page lets the command palette do: Delete while the page's menu offers it and it
 * can be picked; `null` while no tag page is open.
 */
export const tagEditorPageActions = signal<TagPageActions | null>(null)

/**
 * Wires the tag editor to the tags store: `/tags/new` (no `tagId`) creates a tag in the person's
 * selected group, `/tags/:tagId` edits one of that group's tags. A created tag takes the place of
 * the create page in the history, at its own address, so Back returns to the list. Leaving with
 * unsaved changes asks first.
 */
export function TagEditorView({ tagId = null }: { tagId?: string | null }) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = tagsStore
  const groupId = selectionStore.groupId.value
  useEffect(() => network.watch(), [])
  useEffect(() => {
    if (groupId) void store.open(groupId)
  }, [groupId])

  const membership = groupId
    ? groupsStore.groups.value.find((group) => group.id === groupId)
    : undefined
  const writable = membership ? canWrite(membership.role) : false
  const tag = tagId === null ? undefined : store.byId.value.get(tagId)
  const form = store.form.value
  // The editor follows the tag as the list holds it until the person changes a field, and is
  // built again whenever the store has none (after a group change or a discard), so the page
  // never shows fields that ignore typing. A layout effect runs before the browser delivers input,
  // so a name typed as the page opens is not replaced by the new form.
  useLayoutEffect(() => {
    if (tagId === null) store.startCreate()
    else if (tag) store.startEdit(tag.id)
  }, [tagId, tag, form === null])

  const editing = tagId !== null && form?.id === tagId ? form : null
  const savedName = tag?.name ?? editing?.base.name
  const creating = tagId === null && form?.id === null ? form : null
  const value = editing ?? creating ?? tag ?? { name: "", color: DEFAULT_TAG_COLOR }
  const listLoading = store.loading.value || store.groupId.value !== groupId
  // Once the group is known, a fresh read of the groups (after a reconnect, say) must not take
  // the form away: only the first read of the group, or of an edited tag, is loading.
  const groupLoading = !membership && (groupsStore.loading.value || groupId === null)
  const saved = tag
    ? { id: tag.id, name: tag.name, color: tag.color, noteCount: tag.noteCount }
    : null
  const deleting = store.deleting.value !== null
  // The palette's Delete opens the menu's confirmation through the screen, once the palette has
  // closed, and only while the menu could open it too.
  const requestDialog = useSignal<"delete" | null>(null)
  const ready = readyActions(tagMenuActions({
    canWrite: writable,
    tagShown: saved !== null,
    hasDelete: writable && saved !== null,
    deleting,
  }))
  useEffect(() => {
    tagEditorPageActions.value = Object.fromEntries(ready.map((action) => [
      action,
      () => afterPalette(document, () => requestDialog.value = action),
    ]))
    return () => tagEditorPageActions.value = null
  }, [ready.join()])
  return (
    <>
      <TagEditorScreen
        intro={groupId && (
          <OfflineStatus
            groupId={groupId}
            groups={groupsStore.groups.value}
            onResolved={() => void store.refresh().catch(() => {})}
            onReview={(id) => reviewChanges(id, navigate)}
          />
        )}
        group={membership ? { id: membership.id, name: membership.name, canWrite: writable } : null}
        loading={groupLoading || (tagId !== null && !tag && listLoading)}
        notFound={tagId !== null && !tag && !listLoading && !groupLoading}
        tag={saved}
        value={{ name: value.name, color: value.color }}
        onChange={(next) => {
          if (form) store.change({ ...form, name: next.name, color: next.color })
        }}
        errors={{
          name: store.formErrors.value.name,
          form: store.formErrors.value.form ?? (tag ? store.listError.value : null),
        }}
        saving={store.saving.value}
        dirty={store.unsaved.value}
        onSave={async () => {
          const created = tagId === null
          const result = await store.save()
          if (!result) return
          const name = result.name
          announceSave(t, `tag`, result.groupId, result.id, {
            title: created ? t.t(`TagEditorView.createdTitle`) : t.t(`TagEditorView.savedTitle`),
            body: created
              ? t.t(`TagEditorView.created`, { name: isolate(name) })
              : t.t(`TagEditorView.saved`, { name: isolate(name) }),
            dataE2E: created ? "tag-created" : "tag-saved",
          })
          if (created) navigate(TAG_PATHS.tag(result.id), { replace: true })
        }}
        onRevert={() => store.revert()}
        deleting={deleting}
        onDelete={writable && tag
          ? async () => {
            const notes = notesOn() ? notesStore : null
            if (await deleteAndAnnounce(t, store, tag.id, notes, toasts)) {
              navigate(TAG_PATHS.list)
            }
          }
          : undefined}
        offline={!network.online.value && currentLayer() !== null}
        navigate={navigate}
        requestDialog={requestDialog.value}
        onDialogRequested={() => requestDialog.value = null}
        notes={notesOn()}
      />
      <UnsavedGuard
        when={writable && store.unsaved.value}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={{
          title: t.t(`TagEditorView.discardTitle`),
          message: savedName !== undefined
            ? t.t(`TagEditorView.discard`, { name: isolate(savedName) })
            : t.t(`TagEditorView.discardNew`),
          leave: t.t(`TagEditorView.discardLeave`),
          stay: t.t(`TagEditorView.discardStay`),
        }}
        onDiscard={() => store.closeForm()}
      />
    </>
  )
}
