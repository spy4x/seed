import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/fr.ts"
import auditTexts from "./audit/fr.ts"
import billingTexts from "./billing/fr.ts"
import blogTexts from "./blog/fr.ts"
import blogSharingTexts from "./blog-sharing/fr.ts"
import catalogTexts from "./catalog/fr.ts"
import groupsTexts from "./groups/fr.ts"
import newsletterTexts from "./newsletter/fr.ts"
import peopleTexts from "./people/fr.ts"
import shellTexts from "./shell/fr.ts"
import systemTexts from "./system/fr.ts"
import overridesTexts from "./overrides/fr.ts"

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
