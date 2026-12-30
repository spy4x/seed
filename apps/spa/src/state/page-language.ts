import { computed } from "@preact/signals"
import { kept, languages } from "../i18n.ts"
import { adoptLinkedLanguage, syncLanguage } from "./language.ts"
import { preferencesState } from "./preferences.ts"

// Before the sync, and before the first frame's language is picked: both read the device's choice.
if (globalThis.location) adoptLinkedLanguage(location.href, history, kept)

/** The page's language, following the person's preferences; `choose` is the language setting. */
export const pageLanguage = syncLanguage({
  preferences: preferencesState,
  use: languages.use,
  kept,
  requested: () => globalThis.navigator?.languages ?? [],
  numberLocale: computed(() => preferencesState.format.value.locale),
  setNumberLocale: languages.setNumberLocale,
})
