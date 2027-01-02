import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/es.ts"
import auditTexts from "./audit/es.ts"
import billingTexts from "./billing/es.ts"
import blogTexts from "./blog/es.ts"
import blogSharingTexts from "./blog-sharing/es.ts"
import catalogTexts from "./catalog/es.ts"
import groupsTexts from "./groups/es.ts"
import newsletterTexts from "./newsletter/es.ts"
import peopleTexts from "./people/es.ts"
import shellTexts from "./shell/es.ts"
import systemTexts from "./system/es.ts"
import overridesTexts from "./overrides/es.ts"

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
