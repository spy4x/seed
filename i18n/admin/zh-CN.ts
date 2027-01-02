import type { Catalog } from "@spy4x/platform/universal/i18n"
import accessTexts from "./access/zh-CN.ts"
import auditTexts from "./audit/zh-CN.ts"
import billingTexts from "./billing/zh-CN.ts"
import blogTexts from "./blog/zh-CN.ts"
import blogSharingTexts from "./blog-sharing/zh-CN.ts"
import catalogTexts from "./catalog/zh-CN.ts"
import groupsTexts from "./groups/zh-CN.ts"
import newsletterTexts from "./newsletter/zh-CN.ts"
import peopleTexts from "./people/zh-CN.ts"
import shellTexts from "./shell/zh-CN.ts"
import systemTexts from "./system/zh-CN.ts"
import overridesTexts from "./overrides/zh-CN.ts"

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
