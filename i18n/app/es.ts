import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/es.ts"
import authTexts from "./auth/es.ts"
import billingTexts from "./billing/es.ts"
import developerTexts from "./developer/es.ts"
import groupsTexts from "./groups/es.ts"
import guestsTexts from "./guests/es.ts"
import importTexts from "./import/es.ts"
import notesTexts from "./notes/es.ts"
import shellTexts from "./shell/es.ts"
import overridesTexts from "./overrides/es.ts"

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
