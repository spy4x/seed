import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/pt-BR.ts"
import overridesTexts from "./overrides/pt-BR.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
