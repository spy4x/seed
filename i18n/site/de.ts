import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/de.ts"
import blogTexts from "./blog/de.ts"
import compareTexts from "./compare/de.ts"
import featurePagesTexts from "./feature-pages/de.ts"
import featuresTexts from "./features/de.ts"
import homeTexts from "./home/de.ts"
import launchTexts from "./launch/de.ts"
import newsletterTexts from "./newsletter/de.ts"
import pagesTexts from "./pages/de.ts"
import pricingTexts from "./pricing/de.ts"
import shellTexts from "./shell/de.ts"
import overridesTexts from "./overrides/de.ts"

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
