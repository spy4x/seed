import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/ar.ts"
import blogTexts from "./blog/ar.ts"
import compareTexts from "./compare/ar.ts"
import featurePagesTexts from "./feature-pages/ar.ts"
import featuresTexts from "./features/ar.ts"
import homeTexts from "./home/ar.ts"
import launchTexts from "./launch/ar.ts"
import newsletterTexts from "./newsletter/ar.ts"
import pagesTexts from "./pages/ar.ts"
import pricingTexts from "./pricing/ar.ts"
import shellTexts from "./shell/ar.ts"
import overridesTexts from "./overrides/ar.ts"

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
