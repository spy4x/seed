import type { Catalog } from "@spy4x/platform/universal/i18n"
import accountTexts from "./account/zh-CN.ts"
import authTexts from "./auth/zh-CN.ts"
import billingTexts from "./billing/zh-CN.ts"
import developerTexts from "./developer/zh-CN.ts"
import groupsTexts from "./groups/zh-CN.ts"
import guestsTexts from "./guests/zh-CN.ts"
import importTexts from "./import/zh-CN.ts"
import notesTexts from "./notes/zh-CN.ts"
import shellTexts from "./shell/zh-CN.ts"
import overridesTexts from "./overrides/zh-CN.ts"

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
