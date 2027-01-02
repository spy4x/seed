import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/zh-CN.ts"
import blogTexts from "./blog/zh-CN.ts"
import compareTexts from "./compare/zh-CN.ts"
import featurePagesTexts from "./feature-pages/zh-CN.ts"
import featuresTexts from "./features/zh-CN.ts"
import homeTexts from "./home/zh-CN.ts"
import launchTexts from "./launch/zh-CN.ts"
import newsletterTexts from "./newsletter/zh-CN.ts"
import pagesTexts from "./pages/zh-CN.ts"
import pricingTexts from "./pricing/zh-CN.ts"
import shellTexts from "./shell/zh-CN.ts"
import overridesTexts from "./overrides/zh-CN.ts"

export default {
  ...adminTourTexts,
  ...blogTexts,
  ...compareTexts,
  ...featurePagesTexts,
  ...featuresTexts,
  ...homeTexts,
  ...launchTexts,
  ...newsletterTexts,
  ...pagesTexts,
  ...pricingTexts,
  ...shellTexts,
  ...overridesTexts,
} satisfies Catalog
