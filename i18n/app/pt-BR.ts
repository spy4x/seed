import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/pt-BR.ts"
import authTexts from "./auth/pt-BR.ts"
import billingTexts from "./billing/pt-BR.ts"
import developerTexts from "./developer/pt-BR.ts"
import groupsTexts from "./groups/pt-BR.ts"
import guestsTexts from "./guests/pt-BR.ts"
import importTexts from "./import/pt-BR.ts"
import notesTexts from "./notes/pt-BR.ts"
import shellTexts from "./shell/pt-BR.ts"
import overridesTexts from "./overrides/pt-BR.ts"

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
