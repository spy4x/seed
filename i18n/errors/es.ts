import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/es.ts"
import overridesTexts from "./overrides/es.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
