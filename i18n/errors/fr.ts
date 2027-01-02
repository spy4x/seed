import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/fr.ts"
import overridesTexts from "./overrides/fr.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
