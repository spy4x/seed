import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/ja.ts"
import auditTexts from "./audit/ja.ts"
import billingTexts from "./billing/ja.ts"
import blogTexts from "./blog/ja.ts"
import blogSharingTexts from "./blog-sharing/ja.ts"
import catalogTexts from "./catalog/ja.ts"
import groupsTexts from "./groups/ja.ts"
import newsletterTexts from "./newsletter/ja.ts"
import peopleTexts from "./people/ja.ts"
import shellTexts from "./shell/ja.ts"
import systemTexts from "./system/ja.ts"
import overridesTexts from "./overrides/ja.ts"

export default {
  ...accessTexts,
  ...auditTexts,
  ...billingTexts,
  ...blogTexts,
  ...blogSharingTexts,
  ...catalogTexts,
  ...groupsTexts,
  ...newsletterTexts,
  ...peopleTexts,
  ...shellTexts,
  ...systemTexts,
  ...overridesTexts,
} satisfies Catalog
