import type { Catalog } from "@spy4x/platform/universal/i18n"
import baseTexts from "./base/zh-CN.ts"
import overridesTexts from "./overrides/zh-CN.ts"

export default {
  ...baseTexts,
  ...overridesTexts,
} satisfies Catalog
