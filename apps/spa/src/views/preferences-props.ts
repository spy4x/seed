import { useRef, useState } from "preact/hooks"
import type { PreferencesFailure, PreferencesProps } from "@ui/profile/preferences.tsx"
import { preferencesState } from "../state/preferences.ts"
import { themeStore } from "../state/theme.ts"
import { languageChoice } from "./language-choice.ts"
import { refusedInView } from "./view-only.ts"

/**
 * The props of the profile's "Language and region" and "Appearance" sections, wired to the
 * preferences store and the theme store. A theme choice writes the theme store, which saves to the
 * server and paints at once, offline too; a region change is saved as it is made, on the version
 * its values were made on, and is refused at once without a connection.
 */
export function usePreferencesProps(): PreferencesProps {
  const [pending, setPending] = useState(false)
  const [, redraw] = useState({})
  const [error, setError] = useState<PreferencesFailure | null>(null)
  const calls = useRef({ latest: 0, open: 0 })
  const state = preferencesState

  return {
    value: state.value.value,
    // "Automatic" names the region format really used: the device's in the person's language.
    device: { ...state.device.value, locale: state.automatic.value },
    systemTheme: themeStore.system.value,
    otherZone: state.otherZone.value,
    conflict: state.conflict.value,
    version: state.version.value,
    pending,
    error,
    announcement: state.announcement.value,
    now: new Date(),
    language: languageChoice(),
    onTheme: (theme) => {
      // Drawn again, so the radio the browser just checked goes back to the theme in use.
      if (refusedInView()) return redraw({})
      themeStore.set(theme as Parameters<typeof themeStore.set>[0])
    },
    onSave: async (next, baseVersion) => {
      // Saves overlap: pending lasts until the last one answers, and only the newest one's failure
      // shows, so an earlier save's late answer never overwrites what a later one made of the screen.
      const call = ++calls.current.latest
      calls.current.open++
      setError(null)
      state.dismissConflict()
      setPending(true)
      const outcome = await state.saveDraft(baseVersion, next)
      if (--calls.current.open === 0) setPending(false)
      if (call !== calls.current.latest || outcome.ok || outcome.reason === `conflict`) return
      setError(outcome.reason === `failed` ? `network` : outcome.reason)
    },
    onUseDeviceZone: () => void (refusedInView() || state.useDeviceZone()),
    onKeepZone: () => void (refusedInView() || state.keepZone()),
  }
}
