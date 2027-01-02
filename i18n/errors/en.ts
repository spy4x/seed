import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/en.ts"
import overridesTexts from "./overrides/en.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
