import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/en.ts"
import auditTexts from "./audit/en.ts"
import billingTexts from "./billing/en.ts"
import blogTexts from "./blog/en.ts"
import blogSharingTexts from "./blog-sharing/en.ts"
import catalogTexts from "./catalog/en.ts"
import groupsTexts from "./groups/en.ts"
import newsletterTexts from "./newsletter/en.ts"
import peopleTexts from "./people/en.ts"
import shellTexts from "./shell/en.ts"
import systemTexts from "./system/en.ts"
import overridesTexts from "./overrides/en.ts"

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
