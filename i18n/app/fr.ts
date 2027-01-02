import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/fr.ts"
import authTexts from "./auth/fr.ts"
import billingTexts from "./billing/fr.ts"
import developerTexts from "./developer/fr.ts"
import groupsTexts from "./groups/fr.ts"
import guestsTexts from "./guests/fr.ts"
import importTexts from "./import/fr.ts"
import notesTexts from "./notes/fr.ts"
import shellTexts from "./shell/fr.ts"
import overridesTexts from "./overrides/fr.ts"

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
