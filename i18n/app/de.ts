import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/de.ts"
import authTexts from "./auth/de.ts"
import billingTexts from "./billing/de.ts"
import developerTexts from "./developer/de.ts"
import groupsTexts from "./groups/de.ts"
import guestsTexts from "./guests/de.ts"
import importTexts from "./import/de.ts"
import notesTexts from "./notes/de.ts"
import shellTexts from "./shell/de.ts"
import overridesTexts from "./overrides/de.ts"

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
