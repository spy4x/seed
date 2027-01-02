import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/ja.ts"
import overridesTexts from "./overrides/ja.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
