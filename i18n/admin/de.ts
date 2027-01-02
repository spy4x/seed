import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/de.ts"
import auditTexts from "./audit/de.ts"
import billingTexts from "./billing/de.ts"
import blogTexts from "./blog/de.ts"
import blogSharingTexts from "./blog-sharing/de.ts"
import catalogTexts from "./catalog/de.ts"
import groupsTexts from "./groups/de.ts"
import newsletterTexts from "./newsletter/de.ts"
import peopleTexts from "./people/de.ts"
import shellTexts from "./shell/de.ts"
import systemTexts from "./system/de.ts"
import overridesTexts from "./overrides/de.ts"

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
