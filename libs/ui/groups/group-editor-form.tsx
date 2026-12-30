import type { JSX } from "preact"
import { useEffect, useMemo, useRef } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ColorField } from "@spy4x/preact-ui/color-field"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { FactList } from "@spy4x/preact-ui/fact-list"
import { Field } from "@spy4x/preact-ui/field"
import { Input, Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { Notice } from "@spy4x/preact-ui/notice"
import { isolate } from "@spy4x/preact-ui/bdi"
import type { Translator } from "@spy4x/platform/universal/i18n"
import { zoneLabel } from "@spy4x/time/tz"
import type { PersonTrial } from "@domain/billing"
import {
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_DESCRIPTION_MAX,
  type GroupColor,
  groupTimeZone,
} from "@domain/groups"
import type { GroupRow } from "./groups-screen.tsx"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { type Navigate, SCREEN_PATHS, ScreenForm } from "../shell/progressive.tsx"
import { useSelling } from "../billing/selling.ts"
import { FORM_WIDTH } from "../notes/tag-editor-screen.tsx"
import { TimeZonePicker } from "../shell/time-zone-picker.tsx"

/** What the editor's fields hold. The emoji is the text typed, an empty string for none. */
export interface GroupDraft {
  name: string
  description: string
  color: GroupColor | null
  emoji: string
  /** The IANA zone the group's days are cut in. */
  timeZone: string
}

/** The id of the time zone field, which a refused zone focuses. */
const TIME_ZONE_ID = "group-time-zone"

/** The fields of a new group: all empty, in UTC until the person's own zone is known. */
export const EMPTY_GROUP_DRAFT: GroupDraft = {
  name: "",
  description: "",
  color: null,
  emoji: "",
  timeZone: GROUP_DEFAULT_TIME_ZONE,
}

/** Why the last create or save was refused: under the field it is about, or under the form. */
export interface GroupEditorErrors {
  name?: Message | null
  description?: Message | null
  emoji?: Message | null
  timeZone?: Message | null
  form?: Message | null
}

/** Props for the group create/edit form (`GroupForm`). */
export interface GroupFormProps {
  creating?: boolean
  value: GroupDraft
  onChange?: (value: GroupDraft) => void
  errors?: GroupEditorErrors
  dirty?: boolean
  saving?: boolean
  onSave?: () => void
  onDiscard?: () => void
  navigate?: Navigate
  group: GroupRow | null
  offline?: boolean
  trial?: PersonTrial | null
  zoneChangedElsewhere?: string | null
  now?: Date
}

/**
 * The form of a new or an existing group: name, description, emoji, colour, and a preview of the
 * group's mark as it will look. A new group's footer is always there; an existing group's only
 * while a field differs from what is saved. When a create or a save is refused, focus moves to the
 * first field it names, or to the message under the form.
 */
export function GroupForm(
  {
    creating = false,
    value,
    onChange,
    errors = {},
    dirty = false,
    saving = false,
    onSave,
    onDiscard,
    navigate,
    group,
    offline = false,
    trial = null,
    zoneChangedElsewhere = null,
    now,
  }: GroupFormProps,
): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const nameError = errors.name && typeof errors.name === `object` && `key` in errors.name &&
      errors.name.key === `GroupEditor.nameRequired` && value.name.trim()
    ? null
    : errors.name
  useEffect(() => {
    const first = nameError
      ? "[name=name]"
      : errors.description
      ? "[name=description]"
      : errors.emoji
      ? "[name=emoji]"
      : errors.timeZone
      ? `#${TIME_ZONE_ID}`
      : null
    if (first) box.current?.querySelector<HTMLElement>(first)?.focus()
  }, [errors])
  const at = useMemo(() => now ?? new Date(), [now])
  const selling = useSelling()
  // When an existing group's footer goes away (Discard, or a save that went through), the button
  // that held focus goes with it, and the browser drops focus to the page. Focus moves to the name
  // field once the fields are enabled again, unless the person has focused another control.
  const showFooter = creating || dirty
  const shown = useRef({ footer: showFooter, groupId: group?.id })
  const refocus = useRef(false)
  useEffect(() => {
    const before = shown.current
    if (before.footer && !showFooter && group && before.groupId === group.id) {
      refocus.current = true
    }
    shown.current = { footer: showFooter, groupId: group?.id }
    if (!refocus.current || saving) return
    refocus.current = false
    if (!box.current) return
    const { activeElement, body } = box.current.ownerDocument
    if (activeElement && activeElement !== body) return
    box.current.querySelector<HTMLElement>("[name=name]")?.focus()
  }, [showFooter, saving, group?.id])
  const t = useAppText()
  const change = (patch: Partial<GroupDraft>) => onChange?.({ ...value, ...patch })
  const optional = <span class="ms-2 font-normal text-muted">{t.t(`GroupEditor.optional`)}</span>
  return (
    <>
      {offline && (
        <div data-e2e="group-offline" class={FORM_WIDTH}>
          <Notice title={t.t(`GroupEditor.offline`)}>
            {creating ? t.t(`GroupEditor.offlineCreate`) : t.t(`GroupEditor.offlineSave`)}
          </Notice>
        </div>
      )}
      <ScreenForm pending={saving} onSubmit={onSave}>
        <div
          ref={box}
          class={FORM_WIDTH}
          // Tab does not scroll a field the sticky phone footer covers while the field is in the
          // window, and no scroll margin on the scale is as tall as the footer, so focus measures
          // the overlap and scrolls it away, with 8 px for the focus ring. From `sm` up the footer
          // sits after the fields in the flow, so it never overlaps one.
          onFocusIn={(e) => {
            const field = e.target as HTMLElement
            const footer = box.current?.querySelector(`[data-e2e=group-footer]`)
            if (!footer || footer.contains(field)) return
            const overlap = field.getBoundingClientRect().bottom + 8 -
              footer.getBoundingClientRect().top
            if (overlap > 0) field.ownerDocument.defaultView?.scrollBy({ top: overlap })
          }}
        >
          <Stack>
            <Field
              id="group-name"
              label={t.t(`GroupEditor.name`)}
              error={messageText(t, nameError)}
              required
            >
              {/* Native required would stop submission before the editor can show its error. */}
              {(wiring) => (
                <Input
                  data-e2e="group-name"
                  id={wiring.id}
                  aria-describedby={wiring["aria-describedby"]}
                  aria-invalid={Boolean(nameError)}
                  aria-required="true"
                  name="name"
                  autocomplete="off"
                  // The server counts code points (100); a code point is at most two UTF-16 units.
                  maxLength={200}
                  value={value.name}
                  onInput={(e) => change({ name: e.currentTarget.value })}
                />
              )}
            </Field>
            <Field
              id="group-description"
              label={<>{t.t(`GroupEditor.description`)} {optional}</>}
              error={messageText(t, errors.description)}
              hint={t.t(`GroupEditor.descriptionCount`, {
                used: Array.from(value.description).length,
                count: GROUP_DESCRIPTION_MAX,
              })}
            >
              <Textarea
                data-e2e="group-description"
                dir="auto"
                name="description"
                rows={3}
                placeholder={t.t(`GroupEditor.descriptionPlaceholder`)}
                value={value.description}
                onInput={(e) => change({ description: e.currentTarget.value })}
              />
            </Field>
            <Field
              id="group-emoji"
              label={<>{t.t(`GroupEditor.emoji`)} {optional}</>}
              error={messageText(t, errors.emoji)}
              hint={t.t(`GroupEditor.emojiHint`)}
            >
              <Input
                data-e2e="group-emoji"
                name="emoji"
                autocomplete="off"
                class="w-24"
                value={value.emoji}
                onInput={(e) => change({ emoji: e.currentTarget.value })}
              />
            </Field>
            <div data-e2e="group-color">
              <ColorField
                legend={<>{t.t(`GroupEditor.colour`)} {optional}</>}
                name="color"
                allowNone
                hint={t.t(`GroupEditor.colourHint`)}
                value={value.color}
                onChange={(color) => change({ color })}
              />
            </div>
            <Field
              id={TIME_ZONE_ID}
              label={t.t(`Preferences.timeZone`)}
              hint={t.t(`GroupEditor.timeZoneHint`)}
              error={messageText(t, errors.timeZone)}
            >
              {(wiring) => (
                <div data-e2e="group-time-zone">
                  <TimeZonePicker
                    id={wiring.id}
                    aria-describedby={wiring["aria-describedby"]}
                    aria-invalid={Boolean(errors.timeZone)}
                    value={value.timeZone}
                    now={at}
                    onChange={(timeZone) => timeZone && change({ timeZone })}
                  />
                </div>
              )}
            </Field>
            {zoneChangedElsewhere && (
              <Notice tone="info" data-e2e="group-time-zone-elsewhere">
                {t.t(`GroupEditor.timeZoneChangedElsewhere`, {
                  zone: isolate(zoneLabel(zoneChangedElsewhere, at)),
                })}
              </Notice>
            )}
            {creating && selling && trialText(t, trial) && (
              <p class="text-sm text-muted" data-e2e="group-trial">{trialText(t, trial)}</p>
            )}
            <ErrorState
              focusOnAppear
              message={messageText(t, errors.form)}
              dataE2E="group-form-error"
            />
            {showFooter && (
              // A row with the primary last: on a phone the two share the width and the row sticks
              // on the tab bar (the room variable adds a 2rem band above the bar, taken off so no
              // form shows between); one row covers less of the screen than two. From `sm` up the
              // row sits at the right, in the flow.
              <div
                data-e2e="group-footer"
                class="flex flex-wrap gap-2 max-sm:sticky max-sm:bottom-[calc(var(--pc-tab-bar-room,2rem)-2rem)] max-sm:border-t max-sm:border-subtle max-sm:bg-canvas max-sm:py-3 sm:justify-end"
              >
                {creating
                  ? (
                    <Button
                      href={SCREEN_PATHS.groups}
                      navigate={navigate}
                      variant="ghost"
                      class="min-h-11 flex-auto sm:min-h-9 sm:flex-none"
                      data-e2e="group-cancel"
                    >
                      {t.t(`GroupEditor.cancel`)}
                    </Button>
                  )
                  : (
                    <Button
                      type="button"
                      variant="ghost"
                      class="min-h-11 flex-auto sm:min-h-9 sm:flex-none"
                      data-e2e="group-discard"
                      disabled={saving}
                      onClick={onDiscard}
                    >
                      {t.t(`GroupEditor.discard`)}
                    </Button>
                  )}
                <Button
                  type="submit"
                  class="min-h-11 flex-auto sm:min-h-9 sm:flex-none"
                  data-e2e={creating ? "group-create" : "group-save"}
                  busy={saving}
                  busyLabel={creating ? t.t(`GroupEditor.creating`) : t.t(`GroupEditor.saving`)}
                >
                  {creating ? t.t(`GroupEditor.create`) : t.t(`GroupEditor.save`)}
                </Button>
              </div>
            )}
          </Stack>
        </div>
      </ScreenForm>
    </>
  )
}

/**
 * What the create page says about the trial, or `null` to say nothing: billing is off, or no plan
 * has a trial and the person never used one. One trial per person, so it names the rule.
 */
export function trialText(t: Translator<string>, trial: PersonTrial | null): string | null {
  if (!trial?.enabled) return null
  if (trial.used) return t.t(`GroupEditor.trialUsed`)
  if (trial.days <= 0) return null
  return t.t(`GroupEditor.trial`, { count: trial.days })
}

/** The details as text, for a member who may not change them, with who may. */
export function GroupDetailsText({ group, now }: { group: GroupRow; now?: Date }): JSX.Element {
  const t = useAppText()
  const zone = groupTimeZone(group)
  return (
    <Stack gap="sm">
      {group.description && (
        <p
          class="whitespace-pre-line break-words text-sm"
          dir="auto"
          translate={false}
          data-e2e="group-general-description"
        >
          {group.description}
        </p>
      )}
      <div data-e2e="group-general-time-zone">
        <FactList
          facts={[{
            label: t.t(`Preferences.timeZone`),
            value: <bdi>{zoneLabel(zone, now ?? new Date())}</bdi>,
            hint: t.t(`GroupEditor.timeZoneHint`),
          }]}
        />
      </div>
      <p class="text-sm text-muted" data-e2e="group-read-only">
        {t.t(`GroupEditor.readOnly`)}
      </p>
    </Stack>
  )
}
