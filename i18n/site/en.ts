import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/en.ts"
import blogTexts from "./blog/en.ts"
import compareTexts from "./compare/en.ts"
import featurePagesTexts from "./feature-pages/en.ts"
import featuresTexts from "./features/en.ts"
import homeTexts from "./home/en.ts"
import launchTexts from "./launch/en.ts"
import newsletterTexts from "./newsletter/en.ts"
import pagesTexts from "./pages/en.ts"
import pricingTexts from "./pricing/en.ts"
import shellTexts from "./shell/en.ts"
import overridesTexts from "./overrides/en.ts"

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
