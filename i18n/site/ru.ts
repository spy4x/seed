import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/ru.ts"
import blogTexts from "./blog/ru.ts"
import compareTexts from "./compare/ru.ts"
import featurePagesTexts from "./feature-pages/ru.ts"
import featuresTexts from "./features/ru.ts"
import homeTexts from "./home/ru.ts"
import launchTexts from "./launch/ru.ts"
import newsletterTexts from "./newsletter/ru.ts"
import pagesTexts from "./pages/ru.ts"
import pricingTexts from "./pricing/ru.ts"
import shellTexts from "./shell/ru.ts"
import overridesTexts from "./overrides/ru.ts"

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
