import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/ru.ts"
import auditTexts from "./audit/ru.ts"
import billingTexts from "./billing/ru.ts"
import blogTexts from "./blog/ru.ts"
import blogSharingTexts from "./blog-sharing/ru.ts"
import catalogTexts from "./catalog/ru.ts"
import groupsTexts from "./groups/ru.ts"
import newsletterTexts from "./newsletter/ru.ts"
import peopleTexts from "./people/ru.ts"
import shellTexts from "./shell/ru.ts"
import systemTexts from "./system/ru.ts"
import overridesTexts from "./overrides/ru.ts"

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
