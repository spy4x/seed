import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/ar.ts"
import authTexts from "./auth/ar.ts"
import billingTexts from "./billing/ar.ts"
import developerTexts from "./developer/ar.ts"
import groupsTexts from "./groups/ar.ts"
import guestsTexts from "./guests/ar.ts"
import importTexts from "./import/ar.ts"
import notesTexts from "./notes/ar.ts"
import shellTexts from "./shell/ar.ts"
import overridesTexts from "./overrides/ar.ts"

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
