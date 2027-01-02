import { signal, useSignal } from "@preact/signals"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { useLocation } from "wouter-preact"
import { canManageBilling, canWrite } from "@domain/groups"
import { type NoteDialog, NoteEditorScreen } from "@ui/notes/note-editor-screen.tsx"
import { ATTACH_BUTTON_ID } from "@ui/shell/record-attachments.tsx"
import { noteAttachmentsStore } from "../state/attachments.ts"
import { moveTargetsOf } from "@ui/notes/notes-screen.tsx"
import { NOTE_PATHS } from "@ui/shell/progressive.tsx"
import { groupsStore } from "../state/groups.ts"
import { reviewChanges } from "./review-changes.ts"
import { membersStore } from "../state/members.ts"
import { leaveGuard } from "../state/leave.ts"
import { notesStore } from "../state/notes.ts"
import { sessionState } from "../state/session.ts"
import { toasts } from "../state/toasts.ts"
import { tagsStore } from "../state/tags.ts"
import { selectionStore } from "../state/selection.ts"
import { filesOn, OfflineStatus, watchNotesQueue } from "../modules.ts"
import { UnsavedGuard } from "@spy4x/preact-ui/unsaved-guard"
import { pageHeading } from "@spy4x/preact-system/route-announcer"
import { isSpaPath } from "./spa-paths.ts"
import { personName } from "./note-people.ts"
import { movedToast } from "./note-toasts.ts"
import { announceSave } from "./editor-save.ts"
import { afterPalette, clickAfterPalette } from "./palette-attach.ts"
import { copyNoteLink, duplicateNote, offeredNoteActions } from "./note-actions.ts"
import { type PlanRefusalSources, useNoteCapRefusal, usePlanRefusals } from "./plan-refusals.ts"
import type { NotePageActions } from "./shortcuts.ts"
import { copyToClipboard } from "@spy4x/platform/browser/clipboard"
import { uuidV7 } from "@spy4x/platform/universal/uuid"
import { useAppText } from "@ui/shell/i18n.ts"
import { messageText } from "@ui/shell/message.ts"
import { isolate } from "@spy4x/preact-ui/bdi"

/** The palette's commands of the open note page, those it offers now; `null` on any other page. */
export const noteEditorPageActions = signal<NotePageActions | null>(null)

/** Downloads `url`: an image opens in a new tab (it is served inline), any other file saves. */
function openDownload(url: string, type: string): void {
  if (!type.startsWith("image/")) return location.assign(url)
  const link = document.createElement("a")
  link.href = url
  link.target = "_blank"
  link.rel = "noopener"
  link.click()
}

/**
 * The `navigate` of a Duplicate, made as the copy starts: opening the copy asks about what was
 * typed or attached since then, and not again about what "Leave" has just given up.
 */
function copyOpener(navigate: (to: string) => void): (to: string) => void {
  const text = () => {
    const edit = notesStore.editing.peek()
    return JSON.stringify(edit && [edit.id, edit.title, edit.body, edit.tagIds])
  }
  const unsentIds = () =>
    noteAttachmentsStore.rows.peek().filter((row) => row.status !== `ready`).map((row) => row.id)
  const leftBehind = notesStore.unsaved.peek() ||
    (filesOn() && noteAttachmentsStore.unsent.peek())
  const textThen = text()
  const unsentThen = new Set(unsentIds())
  return (to) => {
    if (leftBehind && text() === textThen && unsentIds().every((id) => unsentThen.has(id))) {
      navigate(to)
    } else leaveGuard.navigate(() => navigate(to))
  }
}

/**
 * Wires the note page to the notes store: `/notes/new` (no `noteId`) creates a note in the
 * person's selected group, `/notes/:noteId` edits one of that group's notes. A note that is not in
 * the selected group is never opened by the link itself: a link must not change the selection. A
 * note in another of the person's groups names that group and offers "Switch to <group>", which
 * selects it through the group store's own command, and the note then opens. Any other note is
 * "not found", whether it does not exist or sits in a group the person is not in. Leaving with
 * unsaved text, or with a file not uploaded yet, asks first; so does the palette's Duplicate, before
 * it copies the saved note.
 *
 * A plan whose file or storage cap is 0 gets no "Attach files" and no palette command to attach;
 * files already on the note stay listed. One whose note cap is 0 gets no Duplicate. The create page
 * of a group at its note cap says so before anything is typed. `planSources` is where that plan is
 * read, which tests replace.
 */
export function NoteEditorView(
  { noteId = null, planSources }: { noteId?: string | null; planSources?: PlanRefusalSources },
) {
  const [, navigate] = useLocation()
  const t = useAppText()
  const store = notesStore
  const selected = selectionStore.groupId.value
  const unsent = filesOn() && noteAttachmentsStore.unsent.value
  const dirty = store.unsaved.value || unsent
  // The newly created note mounts a fresh editor. Its uploads still belong to the original group.
  const adopted = useRef(
    unsent && noteId && noteId === noteAttachmentsStore.recordId.peek()
      ? noteAttachmentsStore.groupId.peek()
      : null,
  )
  const opened = useRef(adopted.current)
  const groupId = (dirty || adopted.current) && opened.current ? opened.current : selected
  const membership = groupsStore.groups.value.find((group) => group.id === groupId)
  // A refused upload also empties the queue. Keep its explanation visible until the person leaves.
  const showRefusal = !!membership &&
    (noteAttachmentsStore.plan.value !== null || noteAttachmentsStore.refusals.value.length > 0)
  useLayoutEffect(() => {
    if (dirty || showRefusal || !adopted.current) return
    if (adopted.current !== selected) navigate(NOTE_PATHS.list)
    adopted.current = null
  }, [dirty, showRefusal, selected])
  useLayoutEffect(() => {
    opened.current = groupId
    if (groupId) {
      void store.open(groupId, noteId)
      void tagsStore.open(groupId)
      void membersStore.open(groupId)
      if (filesOn()) void noteAttachmentsStore.open(groupId, noteId)
    }
  }, [groupId, noteId])
  const lostAccess = dirty && !!groupId && !membership
  // Files that waited for the network upload once it is back.
  useEffect(() => {
    if (lostAccess) return
    const reconnect = () => void noteAttachmentsStore.flush(`online`)
    addEventListener("online", reconnect)
    const stop = watchNotesQueue(() => void noteAttachmentsStore.flush())
    return () => {
      stop()
      removeEventListener("online", reconnect)
    }
  }, [lostAccess])

  // Each note has an editor of its own, so an unmounted one is a page the person has left.
  const left = useRef(false)
  const copying = useRef(false)
  useEffect(() => () => void (left.current = true), [])

  const creating = noteId === null
  const editing = store.editing.value
  const missing = store.missing.value
  const listError = store.listError.value
  const elsewhereId = store.elsewhere.value
  const elsewhereGroup = elsewhereId
    ? groupsStore.groups.value.find((group) => group.id === elsewhereId)
    : undefined
  // The open note is read once the list is: until then it is neither found nor missing.
  const readingNote = !creating && editing === null && !missing && listError === null
  const errors = creating ? store.createErrors.value : store.editErrors.value
  // Only the first read of the groups counts: a later one runs after every change to a group (an
  // upload, a removal, another member's edit), and drawing the loading page for it would throw the
  // person's focus and place away.
  const loading = (groupsStore.loading.value && membership === undefined) || groupId === null ||
    readingNote
  const saved = editing ? store.notes.value.find((note) => note.id === editing.id) : undefined
  const youId = sessionState.value.user?.id ?? null
  const members = membersStore.groupId.value === groupId ? membersStore.members.value : null
  const writable = membership !== undefined && canWrite(membership.role)
  // With files off the editor draws no Attachments section: every upload would only fail.
  const attachments = filesOn() && noteAttachmentsStore.groupId.value === groupId
    ? noteAttachmentsStore
    : null
  const moveTargets = membership && canWrite(membership.role)
    ? moveTargetsOf(groupsStore.groups.value, membership.id)
    : []
  // The palette opens the page menu's dialogs through the screen, once the palette has closed.
  const requestDialog = useSignal<NoteDialog | null>(null)
  const openDialog = (dialog: NoteDialog) =>
    afterPalette(document, () => requestDialog.value = dialog)
  // The palette offers what the page offers: a reader of a note can only copy its link.
  const shownId = editing?.id ?? null
  const canMove = moveTargets.length > 0
  const refused = usePlanRefusals(lostAccess ? null : groupId, planSources)
  const canAttach = !refused.attachments
  const newNote = !refused.notes
  const full = useNoteCapRefusal(creating && writable ? groupId : null, undefined, planSources)
  useEffect(() => {
    if (lostAccess) return
    noteEditorPageActions.value = offeredNoteActions({
      canWrite: writable,
      noteOpen: shownId !== null && saved !== undefined,
      creating,
      canMove,
      files: filesOn() && canAttach,
      newNote,
    }, {
      // Focus lands on the button too, so the person is there once the chooser closes.
      attach: () => clickAfterPalette(document, document.getElementById(ATTACH_BUTTON_ID)),
      copyLink: () =>
        saved && void copyNoteLink(t, { id: saved.id, groupName: membership?.name }, {
          base: location.href,
          copy: copyToClipboard,
          toasts,
        }),
      duplicate: () => {
        if (!saved || copying.current) return
        leaveGuard.navigate(() => {
          copying.current = true
          void duplicateNote(t, saved, {
            create: store.quickCreate,
            newId: uuidV7,
            navigate: copyOpener(navigate),
            toasts,
          }).finally(() => {
            copying.current = false
          })
        })
      },
      delete: () => openDialog(`delete`),
      move: () => openDialog(`move`),
    })
    return () => noteEditorPageActions.value = null
  }, [
    lostAccess,
    writable,
    creating,
    canMove,
    canAttach,
    newNote,
    shownId,
    saved,
    membership?.name,
    t,
  ])
  // A route change focuses the loading page's heading, which the note's own heading then replaces,
  // leaving focus on the page body. Once the note shows, lost focus goes to its heading.
  const wasLoading = useRef(loading)
  useEffect(() => {
    if (wasLoading.current && !loading && document.activeElement === document.body) {
      pageHeading()?.focus()
    }
    wasLoading.current = loading
  }, [loading])
  return (
    <>
      <NoteEditorScreen
        lostAccess={lostAccess}
        intro={groupId && (
          <>
            <div role="status" class="empty:absolute">
              {dirty && groupId !== selected && t.t(`NoteEditorView.groupChanged`)}
            </div>
            <OfflineStatus
              groupId={groupId}
              groups={groupsStore.groups.value}
              onResolved={() => void store.refresh().catch(() => {})}
              onReview={(id) => reviewChanges(id, navigate)}
            />
          </>
        )}
        group={membership ? { id: membership.id, name: membership.name, canWrite: writable } : null}
        loading={loading}
        notFound={missing || (!creating && editing === null && listError !== null)}
        elsewhere={missing && elsewhereGroup ? { name: elsewhereGroup.name } : null}
        onSwitchGroup={elsewhereGroup && (() => void selectionStore.select(elsewhereGroup.id))}
        switching={selectionStore.pending.value}
        note={editing && {
          id: editing.id,
          version: editing.version,
          conflict: editing.conflict,
          // The heading names the note as saved, so typing a new title does not rename the page.
          savedTitle: saved?.title ?? editing.base.title,
        }}
        authorship={saved && {
          createdAt: saved.createdAt,
          createdBy: personName(t, saved.createdByUserId, youId, members),
          updatedAt: saved.updatedAt,
          updatedBy: personName(t, saved.updatedByUserId, youId, members),
        }}
        attachments={attachments && {
          loading: attachments.loading.value,
          listError: attachments.error.value ? t.t(`AttachmentMessages.load`) : undefined,
          onRetryList: () => attachments.flush(),
          items: attachments.rows.value.map((row) => ({
            ...row,
            error: messageText(t, row.error) ?? undefined,
            detail: row.status === "ready" && row.createdByUserId !== undefined
              ? personName(t, row.createdByUserId, youId, members)
              : undefined,
          })),
          usage: attachments.usage.value,
          refusals: attachments.refusals.value,
          plan: attachments.plan.value,
          canUpgrade: membership && canManageBilling(membership.role),
          canAttach,
          onAdd: attachments.add,
          onCancel: attachments.cancel,
          onRetry: (id) => void attachments.retry(id),
          onRemove: attachments.remove,
          onDownload: async (id) => {
            const row = attachments.rows.value.find((item) => item.id === id)
            try {
              openDownload(await attachments.link(id), row?.type ?? "")
              return null
            } catch (cause) {
              return cause instanceof Error ? cause.message : `AttachmentMessages.linkExpired`
            }
          },
        }}
        value={editing ?? store.draft.value}
        tags={tagsStore.tags.value}
        onChange={(value) => {
          const next = { ...value, tagIds: [...(value.tagIds ?? [])] }
          if (editing) store.editing.value = { ...editing, ...next }
          else store.draft.value = next
        }}
        errors={{ title: errors.title, form: errors.form ?? listError, plan: errors.plan }}
        full={full}
        saving={creating ? store.creating.value : store.saving.value}
        onSave={async () => {
          if (creating) {
            const note = await store.create()
            if (!note) return
            if (!left.current) void noteAttachmentsStore.created(note.id)
            announceSave(t, `note`, note.groupId, note.id, {
              title: t.t(`NoteEditorView.createdTitle`),
              body: t.t(`NoteEditorView.created`, { title: isolate(note.title) }),
              dataE2E: "note-created",
            })
            if (left.current) return
            if (
              selectionStore.groupId.peek() === groupId ||
              (filesOn() && noteAttachmentsStore.unsent.peek())
            ) {
              return navigate(NOTE_PATHS.note(note.id))
            }
          } else if (editing) {
            const title = editing.title.trim()
            if (!await store.save()) return
            announceSave(t, `note`, groupId, editing.id, {
              title: t.t(`NoteEditorView.savedTitle`),
              body: t.t(`NoteEditorView.saved`, { title: isolate(title) }),
              dataE2E: "note-saved",
            })
          } else return
          if (left.current) return
          const toList = () => navigate(NOTE_PATHS.list)
          if (filesOn() && noteAttachmentsStore.unsent.peek()) leaveGuard.navigate(toList)
          else toList()
        }}
        onReloadLatest={() => void store.reloadLatest()}
        deleting={store.deleting.value !== null}
        onDelete={async () => {
          if (editing && await store.remove(editing)) navigate(NOTE_PATHS.list)
        }}
        moveTargets={moveTargets}
        onMove={async (toGroupId) => {
          if (!editing || !await store.move(toGroupId, [editing.id])) return
          const target = moveTargets.find((group) => group.id === toGroupId)
          toasts.success({
            ...movedToast(t, 1, target?.name),
            dataE2E: "note-moved",
          })
          navigate(NOTE_PATHS.list)
        }}
        moving={store.moving.value}
        moveError={store.moveError.value}
        requestDialog={requestDialog.value}
        onDialogRequested={() => requestDialog.value = null}
        navigate={navigate}
      />
      <UnsavedGuard
        when={dirty}
        owns={(url) => isSpaPath(url.pathname)}
        navigate={navigate}
        leaveGuard={leaveGuard}
        labels={{
          message: t.t(`NoteEditorView.unsaved`),
        }}
        onDiscard={() => {
          if (lostAccess || groupId !== selectionStore.groupId.peek()) {
            if (filesOn()) {
              for (const row of noteAttachmentsStore.rows.peek()) {
                noteAttachmentsStore.cancel(row.id)
              }
            }
            store.reset()
            return
          }
          if (creating) store.discardDraft()
          else if (
            groupId && store.groupId.peek() === groupId && store.editing.peek()?.id === noteId
          ) {
            void store.open(groupId, null)
            // A second prompt can cancel sign-out and leave this page mounted.
            void store.open(groupId, noteId)
          }
        }}
      />
    </>
  )
}
