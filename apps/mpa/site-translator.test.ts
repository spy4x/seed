import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { Catalog } from "@spy4x/platform/universal/i18n"
import uiDe from "@spy4x/preact-ui/i18n/de"
import uiEn from "@spy4x/preact-ui/i18n/en"
import { siteTranslator } from "./languages.ts"

describe(`siteTranslator`, () => {
  it(`returns the same cached instance for repeat calls per language`, () => {
    const enFirst = siteTranslator(`en`)
    const enSecond = siteTranslator(`en`)
    const deFirst = siteTranslator(`de`)
    const deSecond = siteTranslator(`de`)

    expect(enSecond).toBe(enFirst)
    expect(deSecond).toBe(deFirst)
    expect(deFirst).not.toBe(enFirst)
  })

  it(`translates keys from the site and ui catalogs`, () => {
    expect(siteTranslator(`en`).t(`SiteNav.features`)).toBe(`Features`)
    expect(siteTranslator(`de`).t(`SiteNav.features`)).toBe(`Funktionen`)

    const enCatalog: Catalog = uiEn
    const deCatalog: Catalog = uiDe
    const uiKey = Object.keys(enCatalog).find((key) =>
      typeof enCatalog[key] === `string` &&
      typeof deCatalog[key] === `string` &&
      enCatalog[key] !== deCatalog[key]
    )
    expect(uiKey).toBeDefined()
    expect(siteTranslator(`en`).t(uiKey!)).toBe(enCatalog[uiKey!])
    expect(siteTranslator(`de`).t(uiKey!)).toBe(deCatalog[uiKey!])
  })
})
