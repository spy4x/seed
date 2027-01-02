import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/es.ts"
import blogTexts from "./blog/es.ts"
import compareTexts from "./compare/es.ts"
import featurePagesTexts from "./feature-pages/es.ts"
import featuresTexts from "./features/es.ts"
import homeTexts from "./home/es.ts"
import launchTexts from "./launch/es.ts"
import newsletterTexts from "./newsletter/es.ts"
import pagesTexts from "./pages/es.ts"
import pricingTexts from "./pricing/es.ts"
import shellTexts from "./shell/es.ts"
import overridesTexts from "./overrides/es.ts"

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
