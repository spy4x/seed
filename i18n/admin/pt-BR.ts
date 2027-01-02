import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/pt-BR.ts"
import auditTexts from "./audit/pt-BR.ts"
import billingTexts from "./billing/pt-BR.ts"
import blogTexts from "./blog/pt-BR.ts"
import blogSharingTexts from "./blog-sharing/pt-BR.ts"
import catalogTexts from "./catalog/pt-BR.ts"
import groupsTexts from "./groups/pt-BR.ts"
import newsletterTexts from "./newsletter/pt-BR.ts"
import peopleTexts from "./people/pt-BR.ts"
import shellTexts from "./shell/pt-BR.ts"
import systemTexts from "./system/pt-BR.ts"
import overridesTexts from "./overrides/pt-BR.ts"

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
