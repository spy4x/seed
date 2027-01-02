import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/ar.ts"
import overridesTexts from "./overrides/ar.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
