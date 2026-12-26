import type { JSX } from "preact"
import { useEffect, useMemo, useState } from "preact/hooks"
import { Button } from "@spy4x/preact-ui/button"
import { ErrorState } from "@spy4x/preact-ui/error-state"
import { Field } from "@spy4x/preact-ui/field"
import { useFormat } from "@spy4x/preact-ui/format"
import { Select } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import { TOUCH_TARGET } from "@spy4x/preact-ui/page-header"
import { ToggleField } from "@spy4x/preact-ui/toggle-field"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"
import { useAppText } from "../shell/i18n.ts"
import { type Message, messageText } from "../shell/message.ts"
import { weekdayTitle } from "./preferences.tsx"
import { ScreenForm } from "../shell/progressive.tsx"
import { TimeZonePicker } from "../shell/time-zone-picker.tsx"

/** What {@link WeeklyDigestSection} takes. */
export interface WeeklyDigestSectionProps {
  /** The saved setting, or `null` while it is read or when it could not be. */
  value: WeeklyDigestState | null
  /** Why reading or saving failed, under the form. */
  error: Message | null
  /** A save is in flight: the form is disabled. */
  pending: boolean
  onSave: (setting: WeeklyDigestSetting) => void
}

/** What the person has chosen and not saved yet. */
interface Draft {
  on: boolean
  weekday: number
  hour: number
  timeZone: string
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]
const HOURS = Array.from({ length: 24 }, (_, hour) => hour)

/**
 * The profile's weekly digest setting, under Notifications: a switch for the e-mail and, while it
 * is on, the weekday, the hour and the time zone it goes out at, with one Save. Turning it on
 * starts at Monday, 09:00 in the person's own zone. Once saved, the next send is shown. Nothing is
 * drawn until the setting is read, and a failed read shows its error alone, so no control stands
 * for a setting nobody knows. A failed save keeps the person's choices and moves focus to its error.
 */
export function WeeklyDigestSection(
  { value, error, pending, onSave }: WeeklyDigestSectionProps,
): JSX.Element {
  const format = useFormat()
  const t = useAppText()
  const now = useMemo(() => new Date(), [])
  const [draft, setDraft] = useState<Draft>(() => draftOf(value, format.timeZone))
  // A saved setting replaces what was chosen; a failed save leaves `value` alone and keeps it.
  useEffect(() => setDraft(draftOf(value, format.timeZone)), [value])
  const change = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }))
  const hourLabel = (hour: number) => format.utc().time(Date.UTC(2000, 0, 1, hour))

  return (
    <div class="flex flex-col gap-4" data-e2e="digest-section">
      {value && (
        <ScreenForm
          pending={pending}
          onSubmit={() =>
            onSave(
              draft.on
                ? {
                  on: true,
                  weekday: draft.weekday,
                  hour: draft.hour,
                  timeZone: draft.timeZone,
                }
                : { on: false },
            )}
        >
          <Stack gap="md" class="max-w-md">
            <div data-e2e="digest-on">
              <ToggleField
                id="digest-on"
                label={t.t(`ProfileWeeklyDigest.on`)}
                description={t.t(`ProfileWeeklyDigest.onHint`)}
                value={draft.on}
                onChange={(on) => change({ on })}
              />
            </div>
            {draft.on && (
              <>
                <Field id="digest-weekday" label={t.t(`ProfileWeeklyDigest.weekday`)}>
                  <Select
                    data-e2e="digest-weekday"
                    value={String(draft.weekday)}
                    options={WEEKDAYS.map((day) => ({
                      value: day,
                      label: weekdayTitle(t.language, day),
                    }))}
                    onChange={(event) => change({ weekday: Number(event.currentTarget.value) })}
                  />
                </Field>
                <Field id="digest-hour" label={t.t(`ProfileWeeklyDigest.hour`)}>
                  <Select
                    data-e2e="digest-hour"
                    value={String(draft.hour)}
                    options={HOURS.map((hour) => ({ value: hour, label: hourLabel(hour) }))}
                    onChange={(event) => change({ hour: Number(event.currentTarget.value) })}
                  />
                </Field>
                <Field id="digest-zone" label={t.t(`Preferences.timeZone`)}>
                  {(wiring) => (
                    <div data-e2e="digest-time-zone">
                      <TimeZonePicker
                        id={wiring.id}
                        aria-describedby={wiring["aria-describedby"]}
                        value={draft.timeZone}
                        now={now}
                        onChange={(timeZone) => timeZone && change({ timeZone })}
                      />
                    </div>
                  )}
                </Field>
              </>
            )}
            {value.on && (
              <p class="text-sm text-muted" data-e2e="digest-next">
                {t.t(`ProfileWeeklyDigest.next`, { date: format.dateTime(value.nextAt) })}
              </p>
            )}
            <div>
              <Button
                type="submit"
                class={TOUCH_TARGET}
                data-e2e="digest-save"
                busy={pending}
                busyLabel={t.t(`ProfileNotifications.working`)}
              >
                {t.t(`ProfileWeeklyDigest.save`)}
              </Button>
            </div>
          </Stack>
        </ScreenForm>
      )}
      <ErrorState message={messageText(t, error)} focusOnAppear />
    </div>
  )
}

/** The setting as the form starts: the saved one, or off with Monday, 09:00 in `timeZone`. */
function draftOf(value: WeeklyDigestState | null, timeZone: string): Draft {
  return value?.on
    ? { on: true, weekday: value.weekday, hour: value.hour, timeZone: value.timeZone }
    : { on: false, weekday: 1, hour: 9, timeZone }
}
