import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/ru.ts"
import overridesTexts from "./overrides/ru.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
