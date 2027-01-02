import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/en.ts"
import authTexts from "./auth/en.ts"
import billingTexts from "./billing/en.ts"
import developerTexts from "./developer/en.ts"
import groupsTexts from "./groups/en.ts"
import guestsTexts from "./guests/en.ts"
import importTexts from "./import/en.ts"
import notesTexts from "./notes/en.ts"
import shellTexts from "./shell/en.ts"
import overridesTexts from "./overrides/en.ts"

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
