import type { JSX } from "preact"
import { useEffect, useLayoutEffect, useRef } from "preact/hooks"
import { isApplePlatform, matchesHotkey, parseHotkey } from "@spy4x/platform/browser/hotkeys"
import type { PlanRefusal } from "@domain/billing"
import { IconCheck } from "@spy4x/preact-icons"
import { NOTE_TITLE_MAX_LENGTH } from "@domain/notes"
import { Button } from "@spy4x/preact-ui/button"
import { DialogActions } from "@spy4x/preact-ui/dialog-actions"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { Input, Select } from "@spy4x/preact-ui/input"
import { Kbd } from "@spy4x/preact-ui/kbd"
import { Stack } from "@spy4x/preact-ui/layout"
import { Link } from "@spy4x/preact-ui/link"
import { Modal } from "@spy4x/preact-ui/modal"
import { Rich } from "@spy4x/preact-ui/i18n"
import { PlanRefusalNotice } from "../billing/plan-refusal.tsx"
import { GROUP_PATHS, type Navigate, NOTE_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { userValue } from "./notes-screen.tsx"
import { isolate } from "@spy4x/preact-ui/bdi"

/** A group the person may add notes to. */
export interface NewNoteGroup {
  id: string
  name: string
}

/** What the last add made: the success line names it and links to it. */
export interface NewNoteAdded {
  noteId: string
  groupId: string
  title: string
  groupName: string
  /** Kept on this device only, until it is sent once the server can be reached again. */
  onDevice: boolean
}

/** Why the last add failed, by where it is shown. */
export interface NewNoteErrors {
  title?: Message | null
  group?: Message | null
  /** Shown under the form: the notes store's create error, or the offline message. */
  form?: Message | null
  /** The group's plan refused the note; shown under the form with its link to the plans. */
  plan?: PlanRefusal | null
}

/** The refusal of an add with no group chosen, a key of the `app` catalog. */
export const CHOOSE_GROUP_ERROR = `NewNote.chooseGroupError`

/** Props of {@link NewNoteDialog}. */
export interface NewNoteDialogProps {
  open: boolean
  /** Escape, the close button and a click outside; the app keeps the unsent text. */
  onClose: () => void
  /** The groups the person may add notes to. */
  groups: readonly NewNoteGroup[]
  /** The group the note goes to: the selected one, or the one chosen here; `null` for none yet. */
  groupId: string | null
  onGroupChange: (groupId: string | null) => void
  title: string
  onTitleChange: (title: string) => void
  /** An add is on its way: the form is disabled and a second Enter is ignored. */
  pending: boolean
  errors: NewNoteErrors
  /**
   * The chosen group's plan has no room for one more note, said above the title before anything is
   * added. The form stays usable: the server decides, and another group may have room.
   */
  full?: PlanRefusal | null
  /** The note the last add made, or `null`. */
  added: NewNoteAdded | null
  /** Add the note; with `openAfter` (Ctrl or ⌘ Enter), open it once it is made. */
  onAdd: (openAfter: boolean) => void
  /** Open a note this dialog made. */
  onOpenNote: (noteId: string) => void
  navigate?: Navigate
}

/**
 * The New note dialog, opened with `n` from any page: one Title field and the group the note goes
 * to. Enter adds the note, clears the field and keeps focus there, so a person can add several in
 * a row; Ctrl Enter (⌘ Enter on a Mac) adds and opens it. The dialog stays open after an add and
 * says what was added in a polite live region, with a link to the note.
 *
 * With one group the person may write to, a hint names it; with several, a "Group" select starts
 * on the selected one. With none, the dialog says so and offers "New group" instead of the form.
 *
 * Every error is shown under its field or the form, and the text stays. Focus goes back to the
 * field to fix, or to the plan refusal of an add made while the dialog is open.
 */
export function NewNoteDialog(props: NewNoteDialogProps): JSX.Element {
  const { open, onClose, groups, groupId, pending, errors, added, navigate } = props
  const t = useAppText()
  const title = useRef<HTMLInputElement>(null)
  const group = useRef<HTMLSelectElement>(null)
  const openAfter = useRef(false)
  const chosen = groups.find((candidate) => candidate.id === groupId)

  // Focus goes to the field to fix, or back to the title once an add has finished. A pending form
  // is disabled, which drops focus, so the effect runs when `pending` turns off. It runs again when
  // the groups arrive after the dialog opened, and it waits a microtask: this effect runs before
  // `Modal`'s own, and a field in a dialog that is not shown yet cannot take focus.
  useEffect(() => {
    // The refusal takes focus itself. Clearing it on a group change should leave focus on Group.
    if (!open || pending || errors.plan) return
    let live = true
    queueMicrotask(() => {
      if (!live) return
      const target = errors.group && !errors.title ? group.current : title.current
      target?.focus()
    })
    return () => {
      live = false
    }
  }, [
    open,
    pending,
    groups.length,
    errors.title,
    errors.group,
    errors.form,
    added?.noteId,
  ])

  // An added note may bring up the "Leave without saving?" question at once. It gives focus back to
  // what had it when it opened, so the title takes focus before that, not in the later effect above.
  useLayoutEffect(() => {
    if (open && !pending && added) title.current?.focus()
  }, [pending])

  // The dialog lies over every page, so a link out of it closes it first.
  const leave = (href: string) => {
    onClose()
    navigate?.(href)
  }

  const onKeyDown = (event: JSX.TargetedKeyboardEvent<HTMLInputElement>) => {
    if (!matchesHotkey(parseHotkey("mod+enter"), event, isApplePlatform())) return
    event.preventDefault()
    openAfter.current = true
    event.currentTarget.form?.requestSubmit()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t.t(`NewNote.title`)}
      cancelLabel={t.t(`NewNote.close`)}
      dataE2E="new-note-dialog"
      class="mt-16 sm:mt-auto sm:max-w-120"
    >
      {groups.length === 0
        ? (
          <Stack>
            <p class="text-sm text-muted" data-e2e="new-note-no-group">
              {t.t(`NewNote.noGroup`)}
            </p>
            <DialogActions>
              <Button
                href={GROUP_PATHS.new}
                navigate={leave}
                data-e2e="new-note-new-group"
              >
                {t.t(`NewNote.newGroup`)}
              </Button>
            </DialogActions>
          </Stack>
        )
        : (
          <ScreenForm
            pending={pending}
            onSubmit={() => {
              const andOpen = openAfter.current
              openAfter.current = false
              props.onAdd(andOpen)
            }}
          >
            <Stack>
              {groups.length > 1 && (
                <Field
                  id="new-note-group"
                  label={t.t(`NewNote.groupLabel`)}
                  error={messageText(t, errors.group)}
                >
                  <Select
                    ref={group}
                    name="groupId"
                    data-e2e="new-note-group"
                    placeholder={t.t(`NewNote.chooseGroup`)}
                    options={groups.map((option) => ({ value: option.id, label: option.name }))}
                    value={chosen?.id ?? ""}
                    onChange={(event) => props.onGroupChange(event.currentTarget.value || null)}
                  />
                </Field>
              )}
              {/* Out of the flow while empty, so it adds no gap. */}
              <div role="status" class="empty:absolute" data-e2e="new-note-full">
                {props.full && !errors.plan && !pending && chosen && (
                  <PlanRefusalNotice
                    groupId={chosen.id}
                    groupName={chosen.name}
                    refusal={props.full}
                    advance
                    navigate={leave}
                  />
                )}
              </div>
              <Field
                id="new-note-title"
                label={t.t(`NewNote.titleLabel`)}
                error={messageText(t, errors.title)}
                hint={groups.length === 1
                  ? t.t(`NewNote.inGroup`, { group: isolate(groups[0].name) })
                  : undefined}
              >
                <Input
                  ref={title}
                  name="title"
                  data-e2e="new-note-title"
                  dir="auto"
                  autocomplete="off"
                  autofocus={groups.length === 1 || chosen !== undefined}
                  maxLength={NOTE_TITLE_MAX_LENGTH}
                  value={props.title}
                  onInput={(event) => props.onTitleChange(event.currentTarget.value)}
                  onKeyDown={onKeyDown}
                />
              </Field>
              <p class="hidden text-xs leading-6 text-muted pointer-fine:block">
                <Rich
                  parts={t.parts(`NewNote.keys`)}
                  tags={{
                    add: () => <Kbd keys="enter" />,
                    open: () => <Kbd keys="mod+enter" />,
                  }}
                />
              </p>
            </Stack>
            <div
              role="status"
              class="text-sm text-foreground not-empty:pt-4"
              data-e2e="new-note-added"
            >
              {added && (
                <p class="flex items-start gap-2">
                  <IconCheck
                    class="size-4 shrink-0 translate-y-0.5 text-success"
                    aria-hidden="true"
                  />
                  <span>
                    <Rich
                      parts={t.parts(`NewNote.added`, {
                        title: added.title,
                        group: added.groupName,
                      })}
                      tags={{ title: userValue, group: userValue }}
                    />{" "}
                    {added.onDevice && `${t.t(`NewNote.onDevice`)} `}
                    {/* `onOpenNote` asks about unsaved text itself; a held click would skip it. */}
                    <Link
                      data-unsaved-ok="true"
                      href={NOTE_PATHS.note(added.noteId)}
                      navigate={() => props.onOpenNote(added.noteId)}
                      class="font-medium underline underline-offset-2"
                      data-e2e="new-note-open"
                    >
                      {t.t(`NewNote.open`)}
                    </Link>
                  </span>
                </p>
              )}
            </div>
            <Stack class="pt-4">
              {errors.plan && chosen
                ? (
                  <PlanRefusalNotice
                    groupId={chosen.id}
                    groupName={chosen.name}
                    refusal={errors.plan}
                    navigate={leave}
                  />
                )
                : <ErrorState message={messageText(t, errors.form)} />}
              <DialogActions>
                <Button
                  type="submit"
                  data-e2e="new-note-submit"
                  busy={pending}
                  busyLabel={t.t(`NewNote.adding`)}
                >
                  {t.t(`NewNote.add`)}
                </Button>
              </DialogActions>
            </Stack>
          </ScreenForm>
        )}
    </Modal>
  )
}
