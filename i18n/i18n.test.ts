/// <reference lib="deno.ns" />
/**
 * Holds every catalog to its English source (#216): a missing, extra, empty, stale or malformed
 * translation fails with a message that ends in the command that fixes it, and an English key no
 * code names fails too. The failure list is the translator's work list (`TRANSLATING.md`).
 */
import { expect } from "@std/expect"
import { walk } from "@std/fs/walk"
import { type Catalog, checkCatalogs, findUnusedKeys } from "@spy4x/platform/universal/i18n"
import { LANGUAGES } from "@domain/identity"
import {
  importCatalog,
  joinNamespaceCatalogs,
  type NamespaceFolder,
  NAMESPACES,
  readCatalogs,
  readFolder,
} from "./stamp.ts"
import { blockingProblems, collectCatalogProblems } from "./pending.ts"
import { SKIPPED_PATHS } from "../infra/scripts/skipped-paths.ts"

const root = new URL(`../`, import.meta.url)

/** Every non-test source file of the apps and the libraries, where a key is named. */
async function sourceTexts(): Promise<string[]> {
  const texts: string[] = []
  for (const folder of [`apps`, `libs`]) {
    for await (
      const entry of walk(new URL(folder, root), {
        exts: [`.ts`, `.tsx`],
        includeDirs: false,
        skip: [...SKIPPED_PATHS, /\.test\.tsx?$/],
      })
    ) texts.push(await Deno.readTextFile(entry.path))
  }
  // An empty walk would find every key unused, and a wrong root would pass nothing: require both.
  if (texts.length < 100) throw new Error(`The walk of apps and libs found ${texts.length} files.`)
  return texts
}

Deno.test(`i18n: translations match their own feature's English and lock except pending work`, async () => {
  const entries = await collectCatalogProblems()
  const errors = entries.flatMap(({ namespace, problem }) =>
    blockingProblems([problem]).map((issue) => `${namespace}: ${issue.message}`)
  )
  expect(errors).toEqual([])
})

for (const namespace of NAMESPACES) {
  Deno.test(`i18n ${namespace}: every language joins every feature without duplicate keys`, async () => {
    const dir = new URL(`${namespace}/`, import.meta.url)
    const folders = await readCatalogs(dir)
    const joined = await allCatalogs(namespace)
    expect(Object.keys(joined).sort()).toEqual([...LANGUAGES].sort())
    for (const folder of folders) {
      expect([`en`, ...Object.keys(folder.languages)].sort()).toEqual([...LANGUAGES].sort())
    }
    if (!folders[0]?.feature) return
    for (const language of LANGUAGES) {
      const file = `${language}.ts`
      const module = await Deno.readTextFile(new URL(file, dir))
      const expected = joinNamespaceCatalogs(namespace, language, folders, module)
      expect(joined[language]).toEqual(expected)
    }
  })
}

Deno.test(`joinNamespaceCatalogs allows overrides last and lets overrides win`, () => {
  const folders: NamespaceFolder[] = [
    {
      feature: `base`,
      namespace: `app/base`,
      source: { "Group.name": `Group`, "App.save": `Save` },
      languages: { de: { "Group.name": `Gruppe`, "App.save": `Speichern` } },
    },
    {
      feature: `overrides`,
      namespace: `app/overrides`,
      source: { "Group.name": `Household` },
      languages: { de: { "Group.name": `Haushalt` } },
    },
  ]
  const enBarrel = [
    `import baseTexts from "./base/en.ts"`,
    `import overridesTexts from "./overrides/en.ts"`,
    `export default {`,
    `  ...baseTexts,`,
    `  ...overridesTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  const deBarrel = [
    `import baseTexts from "./base/de.ts"`,
    `import overridesTexts from "./overrides/de.ts"`,
    `export default {`,
    `  ...baseTexts,`,
    `  ...overridesTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(joinNamespaceCatalogs(`app`, `en`, folders, enBarrel)).toEqual({
    "Group.name": `Household`,
    "App.save": `Save`,
  })
  expect(joinNamespaceCatalogs(`app`, `de`, folders, deBarrel)).toEqual({
    "Group.name": `Haushalt`,
    "App.save": `Speichern`,
  })
})

Deno.test(`joinNamespaceCatalogs rejects duplicate keys across non-override folders`, () => {
  const folders = [
    {
      feature: `alpha`,
      namespace: `app/alpha`,
      source: { "Shared.key": `One` },
      languages: {},
    },
    {
      feature: `beta`,
      namespace: `app/beta`,
      source: { "Shared.key": `Two` },
      languages: {},
    },
    {
      feature: `overrides`,
      namespace: `app/overrides`,
      source: { "Shared.key": `Override` },
      languages: {},
    },
  ]
  const barrel = [
    `import alphaTexts from "./alpha/en.ts"`,
    `import betaTexts from "./beta/en.ts"`,
    `import overridesTexts from "./overrides/en.ts"`,
    `export default {`,
    `  ...alphaTexts,`,
    `  ...betaTexts,`,
    `  ...overridesTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(() => joinNamespaceCatalogs(`app`, `en`, folders, barrel)).toThrow(
    /i18n\/app\/beta\/en\.ts: keep Shared\.key in just one feature\./,
  )
})

Deno.test(`joinNamespaceCatalogs rejects unknown keys in overrides/en.ts`, () => {
  const folders: NamespaceFolder[] = [
    {
      feature: `base`,
      namespace: `errors/base`,
      source: { "Error.known": `Known` },
      languages: {},
    },
    {
      feature: `overrides`,
      namespace: `errors/overrides`,
      source: { "Error.typo": `Typo` },
      languages: {},
    },
  ]
  const barrel = [
    `import baseTexts from "./base/en.ts"`,
    `import overridesTexts from "./overrides/en.ts"`,
    `export default {`,
    `  ...baseTexts,`,
    `  ...overridesTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(() => joinNamespaceCatalogs(`errors`, `en`, folders, barrel)).toThrow(
    /i18n\/errors\/overrides\/en\.ts: unknown override key "Error\.typo"/,
  )
})

Deno.test(`joinNamespaceCatalogs rejects overrides spread before a feature folder or omitted`, () => {
  const folders = [
    {
      feature: `base`,
      namespace: `mail/base`,
      source: { "Mail.hello": `Hello` },
      languages: {},
    },
    {
      feature: `overrides`,
      namespace: `mail/overrides`,
      source: { "Mail.hello": `Hi` },
      languages: {},
    },
  ]
  const wrongOrder = [
    `import overridesTexts from "./overrides/en.ts"`,
    `import baseTexts from "./base/en.ts"`,
    `export default {`,
    `  ...overridesTexts,`,
    `  ...baseTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(() => joinNamespaceCatalogs(`mail`, `en`, folders, wrongOrder)).toThrow(
    /i18n\/mail\/en\.ts: spread \.\/overrides\/en\.ts last so overrides win\./,
  )
  const missingSpread = [
    `import baseTexts from "./base/en.ts"`,
    `import overridesTexts from "./overrides/en.ts"`,
    `export default {`,
    `  ...baseTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(() => joinNamespaceCatalogs(`mail`, `en`, folders, missingSpread)).toThrow(
    /i18n\/mail\/en\.ts: import and spread \.\/overrides\/en\.ts, even when empty\./,
  )
})

Deno.test(`joinNamespaceCatalogs accepts empty overrides`, () => {
  const folders: NamespaceFolder[] = [
    {
      feature: `base`,
      namespace: `site/base`,
      source: { "Site.title": `Title` },
      languages: { fr: { "Site.title": `Titre` } },
    },
    {
      feature: `overrides`,
      namespace: `site/overrides`,
      source: {},
      languages: { fr: {} },
    },
  ]
  const barrel = [
    `import baseTexts from "./base/en.ts"`,
    `import overridesTexts from "./overrides/en.ts"`,
    `export default {`,
    `  ...baseTexts,`,
    `  ...overridesTexts,`,
    `} satisfies Catalog`,
  ].join(`\n`)
  expect(joinNamespaceCatalogs(`site`, `en`, folders, barrel)).toEqual({ "Site.title": `Title` })
})

Deno.test(`checkCatalogs and blockingProblems catch placeholder mismatch in overrides`, async () => {
  const source: Catalog = { "Group.count": `{count} groups` }
  const languages: Record<string, Catalog> = {
    de: { "Group.count": `{anzahl} Haushalte` },
  }
  const problems = await checkCatalogs({ source, languages, locks: { de: `` } })
  const blocking = blockingProblems(problems)
  expect(blocking.length).toBe(1)
  expect(blocking[0].kind).toBe(`placeholder`)
  expect(blocking[0].key).toBe(`Group.count`)
  expect(blocking[0].language).toBe(`de`)
})

// A Russian date ends with «г.» ("13 ноября 2026 г."), so a full stop after it shows "г..". The
// mails drop the second stop in code (`oneStop`, libs/server/mail); the screens cannot, so their
// Russian never puts one after a date.
Deno.test(`i18n ru: no screen puts a full stop right after a date`, async () => {
  const doubled: string[] = []
  for (const namespace of NAMESPACES.filter((name) => name !== `mail`)) {
    const { languages } = await readFolder(new URL(`${namespace}/`, import.meta.url))
    const catalog = languages.ru
    if (!catalog) throw new Error(`i18n/${namespace} has no ru catalog.`)
    for (const [key, message] of Object.entries(catalog)) {
      const text = typeof message === `string` ? message : Object.values(message).join(`\n`)
      if (/\{(date|day|updated)\}(<\/\w+>)?\./.test(text)) doubled.push(`${namespace}: ${key}`)
    }
  }
  expect(doubled).toEqual([])
})

// German keyboards print Ctrl as "Strg" (TRANSLATING.md), so a German shortcut hint says that.
Deno.test(`i18n de: every Ctrl key is written Strg`, async () => {
  const english: string[] = []
  for (const namespace of NAMESPACES) {
    const { languages } = await readFolder(new URL(`${namespace}/`, import.meta.url))
    const catalog = languages.de
    if (!catalog) throw new Error(`i18n/${namespace} has no de catalog.`)
    for (const [key, message] of Object.entries(catalog)) {
      const text = typeof message === `string` ? message : Object.values(message).join(`\n`)
      if (/\bCtrl\b/.test(text)) english.push(`${namespace}: ${key}`)
    }
  }
  expect(english).toEqual([])
})

// French puts a non-breaking space before `: ; ! ?` (TRANSLATING.md), so the mark never wraps onto
// a line of its own.
Deno.test(`i18n fr: every space before : ; ! ? is a non-breaking one`, async () => {
  const breaking: string[] = []
  for (const namespace of NAMESPACES) {
    const { languages } = await readFolder(new URL(`${namespace}/`, import.meta.url))
    const catalog = languages.fr
    if (!catalog) throw new Error(`i18n/${namespace} has no fr catalog.`)
    for (const [key, message] of Object.entries(catalog)) {
      const text = typeof message === `string` ? message : Object.values(message).join(`\n`)
      if (/ [:;!?]/.test(text)) breaking.push(`${namespace}: ${key}`)
    }
  }
  expect(breaking).toEqual([])
})

/** A namespace's catalog for every shipped language, English included. */
async function allCatalogs(
  namespace: (typeof NAMESPACES)[number],
): Promise<Record<string, Catalog>> {
  const dir = new URL(`${namespace}/`, import.meta.url)
  const { source, languages } = await readFolder(dir)
  return { en: source, ...languages }
}

// The operator and the person it is about read the same billing state.
Deno.test(`i18n: the admin says a trial in the product's own word`, async () => {
  const app = await allCatalogs(`app`)
  const admin = await allCatalogs(`admin`)
  const differing: string[] = []
  for (const language of LANGUAGES) {
    const word = app[language]?.[`GroupBillingPanel.statusTrial`]
    if (word === undefined) {
      if (language === `en`) {
        throw new Error(`i18n/app/billing/en.ts has no GroupBillingPanel.statusTrial.`)
      }
      continue
    }
    for (const key of [`AdminGroup.statusTrialing`, `AdminBilling.trial`]) {
      const label = admin[language]?.[key]
      if (label === undefined && language !== `en`) continue
      if (label !== word) {
        const folder = key.startsWith(`AdminGroup.`) ? `groups` : `billing`
        differing.push(
          `${language}: set ${key} to "${word}" in i18n/admin/${folder}/${language}.ts`,
        )
      }
    }
  }
  expect(differing).toEqual([])
})

// A dialog that only confirms asks a question. A dialog holding a choice (change role, transfer,
// give a plan) has a plain title and is not listed.
const CONFIRM_TITLES = [
  `AdminUser.blockTitle`,
  `AdminUser.unblockTitle`,
  `AdminUser.endSessionsTitle`,
  `AdminUser.endSessionTitle`,
  `AdminUser.resetTitle`,
  `AdminUser.resetTotpTitle`,
  `AdminUser.deleteGuestTitle`,
  `AdminUser.unlinkTelegramTitle`,
  `AdminUser.removePictureTitle`,
  `AdminPersonDigest.turnOffTitle`,
  `AdminGroup.removeTitle`,
  `AdminGroup.removeTitleUnknown`,
  `AdminGroup.revokeTitle`,
  `AdminGroup.removeFileTitle`,
  `AdminGroup.removeFileTitleUnknown`,
]

Deno.test(`i18n admin: every confirm-only dialog's title is a question`, async () => {
  const admin = await allCatalogs(`admin`)
  const marks: Record<string, string> = { ar: `؟`, ja: `？`, "zh-CN": `？` }
  const statements: string[] = []
  for (const language of LANGUAGES) {
    const mark = marks[language] ?? `?`
    for (const key of CONFIRM_TITLES) {
      if (!(key in (admin[language] ?? {})) && language !== `en`) continue
      const title = admin[language]?.[key]
      if (typeof title !== `string` || !title.endsWith(mark)) {
        const folder = key.startsWith(`AdminGroup.`) ? `groups` : `people`
        statements.push(
          `${language}: end ${key} with "${mark}" in i18n/admin/${folder}/${language}.ts`,
        )
      }
    }
  }
  expect(statements).toEqual([])
})

Deno.test(`i18n: invitation Revoke and Cancel have distinct labels (#2719)`, async () => {
  for (const [language, catalog] of Object.entries(await allCatalogs(`app`))) {
    if (
      language !== `en` &&
      (!(`GroupInvitations.revoke` in catalog) || !(`GroupInvitations.cancel` in catalog))
    ) continue
    const revoke = String(catalog[`GroupInvitations.revoke`]).trim()
    const cancel = String(catalog[`GroupInvitations.cancel`]).trim()
    expect({ language, revoke }).not.toEqual({ language, revoke: cancel })
  }
})

Deno.test(`i18n: a token row's visible Revoke never reads like Cancel, nor starts mid-sentence`, async () => {
  const { source, languages } = await readFolder(new URL(`app/`, import.meta.url))
  const shown = (text: string) => text.replace(/<name>.*<\/name>/, ``).trim()
  for (const [language, catalog] of [[`en`, source], ...Object.entries(languages)] as const) {
    if (language !== `en` && !(`ApiTokens.revokeNamed` in catalog)) continue
    const revoke = shown(String(catalog[`ApiTokens.revokeNamed`]))
    if (language === `en` || `ApiTokens.cancel` in catalog) {
      expect({ language, revoke }).not.toEqual({ language, revoke: catalog[`ApiTokens.cancel`] })
    }
    // Japanese ties a name to its verb with a particle, which stays behind when the name is hidden.
    expect({ language, particle: revoke.startsWith(`を`) }).toEqual({ language, particle: false })
  }
})

// A demo guest's folded row (`firstSteps`) sits right above the card's heading (`title`).
Deno.test(`i18n: the first-steps row and the card's heading under it read differently`, async () => {
  const app = await allCatalogs(`app`)
  const same = LANGUAGES.filter((language) => {
    const catalog = app[language]
    if (
      language !== `en` &&
      (!catalog || !(`OnboardingCard.title` in catalog) ||
        !(`OnboardingCard.firstSteps` in catalog))
    ) return false
    return catalog?.[`OnboardingCard.title`] === catalog?.[`OnboardingCard.firstSteps`]
  }).map((language) =>
    `${language}: give OnboardingCard.title other words than OnboardingCard.firstSteps in ` +
    `i18n/app/shell/${language}.ts`
  )
  expect(same).toEqual([])
})

Deno.test(`i18n: every English key is named somewhere in the code`, async () => {
  const texts = await sourceTexts()
  const unused: string[] = []
  // `errors` is keyed by the API's error codes, which a screen reads at run time.
  for (const namespace of NAMESPACES.filter((name) => name !== `errors`)) {
    const { source } = await readFolder(new URL(`${namespace}/`, import.meta.url))
    unused.push(...findUnusedKeys(source, texts).map((key) => `${namespace}: ${key}`))
  }
  expect(unused).toEqual([])
})

Deno.test(`i18n: a catalog that does not load, or exports no catalog, is named, with the fix`, async () => {
  const module = (code: string) => `data:application/typescript,${encodeURIComponent(code)}`
  expect(
    await importCatalog(module(`export default { "Frame.notes": "Notizen" }`), `i18n/app/de.ts`),
  )
    .toEqual({ "Frame.notes": `Notizen` })
  await expect(
    importCatalog(module(`export default { "Frame.notes": "Notizen" "x": "y" }`), `i18n/app/de.ts`),
  )
    .rejects.toThrow(
      /^i18n\/app\/de\.ts does not load \(.+\)\. Fix the file.+`deno task test` again\.$/s,
    )
  await expect(importCatalog(module(`export const notes = "Notizen"`), `i18n/app/de.ts`))
    .rejects.toThrow(
      /^i18n\/app\/de\.ts exports no catalog\. Start it with `export default \{`.+`deno task test` again\.$/,
    )
})
