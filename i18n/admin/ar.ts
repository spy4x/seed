import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/ar.ts"
import auditTexts from "./audit/ar.ts"
import billingTexts from "./billing/ar.ts"
import blogTexts from "./blog/ar.ts"
import blogSharingTexts from "./blog-sharing/ar.ts"
import catalogTexts from "./catalog/ar.ts"
import groupsTexts from "./groups/ar.ts"
import newsletterTexts from "./newsletter/ar.ts"
import peopleTexts from "./people/ar.ts"
import shellTexts from "./shell/ar.ts"
import systemTexts from "./system/ar.ts"
import overridesTexts from "./overrides/ar.ts"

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
