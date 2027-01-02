import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/ja.ts"
import blogTexts from "./blog/ja.ts"
import compareTexts from "./compare/ja.ts"
import featurePagesTexts from "./feature-pages/ja.ts"
import featuresTexts from "./features/ja.ts"
import homeTexts from "./home/ja.ts"
import launchTexts from "./launch/ja.ts"
import newsletterTexts from "./newsletter/ja.ts"
import pagesTexts from "./pages/ja.ts"
import pricingTexts from "./pricing/ja.ts"
import shellTexts from "./shell/ja.ts"
import overridesTexts from "./overrides/ja.ts"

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
