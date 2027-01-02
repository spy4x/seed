import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/ru.ts"
import authTexts from "./auth/ru.ts"
import billingTexts from "./billing/ru.ts"
import developerTexts from "./developer/ru.ts"
import groupsTexts from "./groups/ru.ts"
import guestsTexts from "./guests/ru.ts"
import importTexts from "./import/ru.ts"
import notesTexts from "./notes/ru.ts"
import shellTexts from "./shell/ru.ts"
import overridesTexts from "./overrides/ru.ts"

export default {
  ...accountTexts,
  ...authTexts,
  ...billingTexts,
  ...developerTexts,
  ...groupsTexts,
  ...guestsTexts,
  ...importTexts,
  ...notesTexts,
  ...shellTexts,
  ...overridesTexts,
} satisfies Catalog
