import type { Catalog } from "@spy4x/platform/universal/i18n"
import adminTourTexts from "./admin-tour/pt-BR.ts"
import blogTexts from "./blog/pt-BR.ts"
import compareTexts from "./compare/pt-BR.ts"
import featurePagesTexts from "./feature-pages/pt-BR.ts"
import featuresTexts from "./features/pt-BR.ts"
import homeTexts from "./home/pt-BR.ts"
import launchTexts from "./launch/pt-BR.ts"
import newsletterTexts from "./newsletter/pt-BR.ts"
import pagesTexts from "./pages/pt-BR.ts"
import pricingTexts from "./pricing/pt-BR.ts"
import shellTexts from "./shell/pt-BR.ts"
import overridesTexts from "./overrides/pt-BR.ts"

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
