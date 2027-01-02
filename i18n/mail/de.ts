import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/de.ts"
import overridesTexts from "./overrides/de.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
