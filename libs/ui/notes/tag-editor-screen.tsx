import type { ComponentChildren, JSX } from "preact"
import { useEffect, useRef, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ConfirmDialog } from "@spy4x/preact-ui/confirm-dialog"
import { DropdownItem } from "@spy4x/preact-ui/dropdown"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Field } from "@spy4x/preact-ui/field"
import { Input } from "@spy4x/preact-ui/input"
import { LoadingSkeleton } from "@spy4x/preact-ui/loading-skeleton"
import { Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { PageHeader } from "@spy4x/preact-ui/page-header"
import { ColorField } from "@spy4x/preact-ui/color-field"
import { TAG_NAME_MAX_LENGTH, type TagColor } from "@domain/tags"
import { Rich } from "@spy4x/preact-ui/i18n"
import { ListEmpty, NoGroup, type NotesGroup, userValue, useWaited } from "./notes-screen.tsx"
import { colorStyle, TagBadge, tagDeleteMessage, type TagRow } from "./tag-parts.tsx"
import { type Navigate, ScreenForm, TAG_PATHS } from "../shell/progressive.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { Isolated } from "@spy4x/preact-ui/bdi"

/** What the tag's fields show: what the person typed, or the tag as saved. */
export interface TagFormValue {
  name: string
  color: TagColor
}

/** The errors of the tag editor: on the name field, and for the form as a whole. */
export interface TagFormErrors {
  name: Message | null
  form: Message | null
}

export interface TagEditorScreenProps {
  /** `null` while the group is not known yet (loading), or when the person is not a member. */
  group: NotesGroup | null
  /**
   * The group or the tag is still being read. The create page passes it only while its group is
   * not known: an edit page without its tag yet is the only other page that waits.
   */
  loading: boolean
  /** The tag is not in this group: it is gone, it never existed, or it is in another group. */
  notFound: boolean
  /** The tag being edited, as saved, or `null` on the create page. Its name is the page's title. */
  tag: TagRow | null
  value: TagFormValue
  onChange?: (value: TagFormValue) => void
  errors: TagFormErrors
  saving: boolean
  /**
   * The fields differ from the saved tag. An existing tag shows its Save and Cancel only then; the
   * create page always shows them.
   */
  dirty: boolean
  /** Creates or saves. */
  onSave?: () => void
  /** Puts an existing tag's fields back to the saved values: its Cancel. */
  onRevert?: () => void
  deleting?: boolean
  /**
   * Deletes the tag. Given, the page's menu holds "Delete tag", which asks first and runs this when
   * the person confirms. Left out, the page has no menu.
   */
  onDelete?: () => void
  /** The device has no network; the tag is saved on it and sent later, which the page says. */
  offline?: boolean
  navigate?: Navigate
  /** Drawn right under the page header, in every state of the page: the app's offline status. */
  intro?: ComponentChildren
  /**
   * The delete confirmation to open, such as the command palette's "Delete this tag": it opens,
   * with focus first on the "More actions" button so closing it returns there, only while the menu
   * offers Delete and it can be picked ({@link tagMenuActions}); otherwise nothing opens. The page
   * then calls `onDialogRequested`, so the app clears the request and the next one opens it again.
   */
  requestDialog?: TagDialog | null
  onDialogRequested?: () => void
  /** Whether the notes example is on (`SPA_NOTES`); left out, it is. Off, no text names notes. */
  notes?: boolean
}

/** A dialog of the tag page's menu that the app may open: see `requestDialog`. */
export type TagDialog = "delete"

/**
 * The tag page's menu: "Delete tag" shows to someone who may change the group's tags, on a saved
 * tag whose page can delete it; it maps to `null` when it can be picked, or to `"deleting"` while a
 * delete is in flight. Left out, the menu does not show it. The page's menu and the app's palette
 * both read this, so they never disagree.
 *
 * @param page.hasDelete The app passes `onDelete`.
 */
export function tagMenuActions(
  page: { canWrite: boolean; tagShown: boolean; hasDelete: boolean; deleting: boolean },
): { delete?: "deleting" | null } {
  if (!page.canWrite || !page.tagShown || !page.hasDelete) return {}
  return { delete: page.deleting ? "deleting" : null }
}

/** The header's back link: to the list, which `navigate` follows without a page load. */
function useBack(): { href: string; label: string } {
  const t = useAppText()
  return { href: TAG_PATHS.list, label: t.t(`TagEditor.back`) }
}

/**
 * One tag on a page of its own, at `/tags/new` and `/tags/:tagId`: the same form creates and
 * edits it. On the create page Create and Cancel always show; on an existing tag Save and Cancel
 * show once a field changed, and its "More actions" menu holds Delete, behind a confirmation. A
 * viewer gets no form: a line saying who may change the tags, and the saved tag's name and colour.
 */
export function TagEditorScreen(props: TagEditorScreenProps): JSX.Element {
  const { group, navigate } = props
  const t = useAppText()
  const back = useBack()
  const waited = useWaited(props.loading)
  if (!group) {
    return (
      <EditorPage>
        <PageHeader back={back} navigate={navigate} title={t.t(`TagEditor.title`)} />
        {props.intro}
        {props.loading
          ? waited && <Loading label={t.t(`NoGroup.loading`)} />
          : <NoGroup loading={false} navigate={navigate} />}
      </EditorPage>
    )
  }
  if (props.notFound) {
    return (
      <EditorPage>
        <PageHeader back={back} navigate={navigate} title={t.t(`TagEditor.title`)} />
        {props.intro}
        <div data-e2e="tag-not-found">
          <ListEmpty
            title={t.t(`TagEditor.notFound`)}
            description={messageText(t, props.errors.form) ?? t.t(`TagEditor.notFoundHint`)}
            action={
              <Button href={TAG_PATHS.list} navigate={navigate} variant="outline">
                {t.t(`TagEditor.back`)}
              </Button>
            }
          />
        </div>
      </EditorPage>
    )
  }
  // The create page is never given `loading` once its group is known: only an edit waits here.
  if (props.loading && !props.tag) {
    return (
      <EditorPage>
        <PageHeader
          back={back}
          navigate={navigate}
          title={t.t(`TagEditor.title`)}
          subtitle={group.name}
        />
        {props.intro}
        {waited && <Loading label={t.t(`TagEditor.loading`)} />}
      </EditorPage>
    )
  }
  return <Editor {...props} group={group} />
}

/** The form's width: a page with one short form keeps its fields from stretching across the column. */
export const FORM_WIDTH = "max-w-md"

/**
 * A read that took longer than the delay: a placeholder in the form's place, and one polite line
 * for a screen reader, which the placeholder hides itself from.
 */
function Loading({ label }: { label: string }): JSX.Element {
  return (
    <div data-e2e="tag-loading">
      <p role="status" class="sr-only">{label}</p>
      <LoadingSkeleton rows={1} class={FORM_WIDTH} />
    </div>
  )
}

/** The page's content, in the column the app's frame sets: never a width of its own. */
function EditorPage({ children }: { children?: ComponentChildren }): JSX.Element {
  return <Stack gap="xl">{children}</Stack>
}

type WithGroup = TagEditorScreenProps & { group: NotesGroup }

function Editor(props: WithGroup): JSX.Element {
  const { group, tag, value, onChange, errors, saving, navigate } = props
  const t = useAppText()
  const canWrite = group.canWrite
  const [asking, setAsking] = useState(false)
  const actions = tagMenuActions({
    canWrite,
    tagShown: tag !== null,
    hasDelete: props.onDelete !== undefined,
    deleting: props.deleting ?? false,
  })
  const name = useRef<HTMLInputElement>(null)
  // The app keeps "Enter a name." while the person types, so the screen drops it once they have.
  const nameError = errors.name === `TagMessages.nameRequired` && value.name.trim()
    ? null
    : errors.name
  // A refused name lands the person on the field to fix.
  useEffect(() => {
    if (nameError) name.current?.focus()
  }, [nameError])
  const showFooter = canWrite && (tag === null || props.dirty)
  const fields = useRef<HTMLFieldSetElement>(null)
  // When an existing tag's footer goes away (Cancel, or a save that went through), the button that
  // held focus goes with it, and the browser drops focus to the page. Focus moves to the name field
  // instead, once the save has finished and the fields are enabled again. Focus the person put in
  // the fields themselves stays where it is.
  const shown = useRef({ footer: showFooter, tagId: tag?.id })
  const refocus = useRef(false)
  useEffect(() => {
    const before = shown.current
    if (before.footer && !showFooter && tag && before.tagId === tag.id) refocus.current = true
    shown.current = { footer: showFooter, tagId: tag?.id }
    if (!refocus.current || saving) return
    refocus.current = false
    const active = fields.current?.ownerDocument.activeElement
    if (active && fields.current?.contains(active)) return
    name.current?.focus()
  }, [showFooter, saving, tag?.id])
  // The confirmation the app asks for opens as the menu's Delete would, and only while it can be
  // picked. Focus goes to the menu first, so closing the dialog returns it there, not to the page.
  const request = props.requestDialog
  useEffect(() => {
    if (!request) return
    if (request === `delete` && actions.delete === null) {
      fields.current?.ownerDocument.querySelector<HTMLElement>("[data-e2e=tag-editor-menu]")
        ?.focus()
      setAsking(true)
    }
    props.onDialogRequested?.()
  }, [request])
  return (
    <EditorPage>
      <PageHeader
        back={useBack()}
        navigate={navigate}
        title={tag ? tag.name : t.t(`TagEditor.new`)}
        titleDataE2E="tag-title"
        subtitle={group.name}
        subtitleDataE2E="tags-group"
        menuDataE2E="tag-editor-menu"
        menu={actions.delete !== undefined && (
          <DropdownItem
            onClick={() => setAsking(true)}
            disabled={actions.delete !== null}
            danger
            dataE2E="tag-editor-delete"
          >
            {t.t(`Tags.deleteTag`)}
          </DropdownItem>
        )}
      />
      {props.intro}
      {canWrite && props.offline && (
        <div data-e2e="tag-offline">
          <Notice title={t.t(`TagEditor.offlineTitle`)}>
            {t.t(`TagEditor.offline`)}
          </Notice>
        </div>
      )}
      {!canWrite && (
        <p class="text-sm text-muted" data-e2e="tag-read-only">
          {t.t(`TagEditor.readOnly`)}
        </p>
      )}
      {canWrite
        ? (
          <ScreenForm
            pending={saving}
            // Enter in the name field submits even with the footer hidden: an existing tag with
            // nothing changed has nothing to save, so that submit does nothing.
            onSubmit={() => {
              if (tag === null || props.dirty) props.onSave?.()
              // The same refusal twice changes nothing above, so focus moves from here.
              if (!value.name.trim()) name.current?.focus()
            }}
          >
            <Stack class={FORM_WIDTH}>
              <fieldset ref={fields} class="contents">
                <Stack>
                  <Field
                    id="tag-name"
                    label={t.t(`TagEditor.name`)}
                    hint={
                      <Rich
                        parts={t.parts(`TagEditor.nameHint`, { group: group.name })}
                        tags={{ group: userValue }}
                      />
                    }
                    error={messageText(t, nameError)}
                    required
                  >
                    {/* Native required would stop submission before the editor can show its error. */}
                    {(wiring) => (
                      <Input
                        ref={name}
                        data-e2e="tag-name"
                        id={wiring.id}
                        aria-describedby={wiring["aria-describedby"]}
                        aria-invalid={Boolean(nameError)}
                        aria-required="true"
                        name="name"
                        autocomplete="off"
                        maxLength={TAG_NAME_MAX_LENGTH}
                        value={value.name}
                        onInput={(e) => onChange?.({ ...value, name: e.currentTarget.value })}
                      />
                    )}
                  </Field>
                  <div data-e2e="tag-color">
                    <ColorField
                      name="color"
                      value={value.color}
                      onChange={(color) => {
                        if (color) onChange?.({ ...value, color })
                      }}
                      // The chip as the lists will draw it, with the name typed so far.
                      preview={() => (
                        <TagBadge
                          tag={{
                            name: value.name.trim() || t.t(`TagEditor.namePlaceholder`),
                            color: value.color,
                          }}
                        />
                      )}
                    />
                  </div>
                </Stack>
              </fieldset>
              <ErrorState message={messageText(t, errors.form)} />
              {showFooter && (
                <div class="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  {tag
                    ? (
                      <Button
                        type="button"
                        variant="ghost"
                        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                        data-e2e="tag-cancel"
                        onClick={props.onRevert}
                      >
                        {t.t(`Tags.cancel`)}
                      </Button>
                    )
                    : (
                      <Button
                        href={TAG_PATHS.list}
                        navigate={navigate}
                        variant="ghost"
                        class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                        data-e2e="tag-cancel"
                      >
                        {t.t(`Tags.cancel`)}
                      </Button>
                    )}
                  <Button
                    type="submit"
                    class="min-h-11 w-full sm:min-h-9 sm:w-auto"
                    data-e2e="tag-save"
                    busy={saving}
                    busyLabel={tag ? t.t(`TagEditor.saving`) : t.t(`TagEditor.creating`)}
                  >
                    {tag ? t.t(`TagEditor.save`) : t.t(`TagEditor.create`)}
                  </Button>
                </div>
              )}
            </Stack>
          </ScreenForm>
        )
        : (
          <>
            <ErrorState message={messageText(t, errors.form)} />
            {tag && (
              <FactList
                class={FORM_WIDTH}
                facts={[
                  {
                    id: `tag-read-name`,
                    label: t.t(`TagEditor.name`),
                    value: <bdi translate={false}>{tag.name}</bdi>,
                  },
                  {
                    id: `tag-read-color`,
                    label: t.t(`GroupEditor.colour`),
                    value: (
                      <span class="flex flex-wrap items-center gap-2">
                        <span aria-hidden="true" class="min-w-0 max-w-full">
                          <TagBadge tag={tag} />
                        </span>
                        <bdi dir="ltr" class="text-xs font-normal text-muted">
                          {colorStyle(tag.color).backgroundColor}
                        </bdi>
                      </span>
                    ),
                  },
                ]}
              />
            )}
          </>
        )}
      {asking && tag && (
        <ConfirmDialog
          title={
            <Isolated message={(name) => t.t(`Tags.deleteTitle`, { name })} value={tag.name} />
          }
          message={tagDeleteMessage(t, tag.noteCount, props.notes !== false)}
          confirmLabel={t.t(`Tags.deleteTag`)}
          cancelLabel={t.t(`Tags.cancel`)}
          tone="danger"
          dataE2E="tag-delete-dialog"
          onConfirm={() => {
            setAsking(false)
            props.onDelete?.()
          }}
          onCancel={() => setAsking(false)}
        />
      )}
    </EditorPage>
  )
}
