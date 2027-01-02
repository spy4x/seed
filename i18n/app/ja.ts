import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/ja.ts"
import authTexts from "./auth/ja.ts"
import billingTexts from "./billing/ja.ts"
import developerTexts from "./developer/ja.ts"
import groupsTexts from "./groups/ja.ts"
import guestsTexts from "./guests/ja.ts"
import importTexts from "./import/ja.ts"
import notesTexts from "./notes/ja.ts"
import shellTexts from "./shell/ja.ts"
import overridesTexts from "./overrides/ja.ts"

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
