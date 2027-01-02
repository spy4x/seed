import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/fr.ts"
import blogTexts from "./blog/fr.ts"
import compareTexts from "./compare/fr.ts"
import featurePagesTexts from "./feature-pages/fr.ts"
import featuresTexts from "./features/fr.ts"
import homeTexts from "./home/fr.ts"
import launchTexts from "./launch/fr.ts"
import newsletterTexts from "./newsletter/fr.ts"
import pagesTexts from "./pages/fr.ts"
import pricingTexts from "./pricing/fr.ts"
import shellTexts from "./shell/fr.ts"
import overridesTexts from "./overrides/fr.ts"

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
