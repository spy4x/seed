/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import {
  DEFAULT_LANGUAGE,
  DEFAULT_PREFERENCES,
  intlLanguageTag,
  isSiteLanguage,
  LANGUAGES,
  type Preferences,
  preferencesDefinition,
  SITE_LANGUAGES,
  siteLanguage,
} from "@domain/identity"

Deno.test(`site languages: the main one first, each once, all of them languages the apps ship`, () => {
  expect(SITE_LANGUAGES[0]).toBe(DEFAULT_LANGUAGE)
  expect(new Set(SITE_LANGUAGES).size).toBe(SITE_LANGUAGES.length)
  for (const language of SITE_LANGUAGES) expect(LANGUAGES).toContain(language)
})

Deno.test(`site languages: a served language stays, any other becomes the main one`, () => {
  expect(siteLanguage(`de`, [`en`])).toBe(`en`)
  expect(siteLanguage(`en`, [`en`])).toBe(`en`)
  expect(siteLanguage(`de`, [`en`, `de`])).toBe(`de`)
  // By default the website's own list decides.
  for (const language of LANGUAGES) {
    expect(siteLanguage(language)).toBe(
      SITE_LANGUAGES.includes(language) ? language : DEFAULT_LANGUAGE,
    )
  }
})

Deno.test(`site languages: junk is not one`, () => {
  expect(isSiteLanguage(DEFAULT_LANGUAGE)).toBe(true)
  for (const value of [`nds`, `EN`, `de-DE`, `__proto__`, ``, 7, null, undefined]) {
    expect(isSiteLanguage(value)).toBe(false)
  }
})

const valid: Preferences = {
  theme: `dark`,
  language: null,
  locale: `de-DE`,
  timeZone: `Europe/Berlin`,
  hourCycle: `h23`,
  firstDay: 7,
  overview: [],
}

Deno.test(`preferences: accepts a listed region format, a known zone and a clock`, () => {
  const result = preferencesDefinition.parse(valid)
  expect(result).toEqual({ ok: true, value: valid })
})

Deno.test(`preferences: accepts automatic (null) for the format, the zone and the clock`, () => {
  const result = preferencesDefinition.parse(DEFAULT_PREFERENCES)
  expect(result).toEqual({ ok: true, value: DEFAULT_PREFERENCES })
})

Deno.test(`preferences: refuses a zone the runtime does not know`, () => {
  const result = preferencesDefinition.parse({ ...valid, timeZone: `Mars/Olympus_Mons` })
  expect(result.ok).toBe(false)
  if (result.ok || result.reason !== `invalid`) throw new Error(`expected an invalid result`)
  expect(Object.keys(result.error.errors)).toEqual([`timeZone`])
})

Deno.test(`preferences: refuses a region format that is not in the picker's list`, () => {
  for (const locale of [`xx-YY`, `de`, `en-US-u-ca-buddhist`, ``]) {
    const result = preferencesDefinition.parse({ ...valid, locale })
    expect(result.ok).toBe(false)
  }
})

Deno.test(`preferences: refuses an unknown theme or clock`, () => {
  expect(preferencesDefinition.parse({ ...valid, theme: `sepia` }).ok).toBe(false)
  expect(preferencesDefinition.parse({ ...valid, hourCycle: `h24` }).ok).toBe(false)
})

Deno.test(`preferences: a record saved before a key existed reads with that key's default`, () => {
  const stored = { version: 4, value: { theme: `light` } }
  expect(preferencesDefinition.resolve(stored)).toEqual({
    version: 4,
    value: { ...DEFAULT_PREFERENCES, theme: `light` },
  })
})

Deno.test(`preferences: a record saved before the first day existed follows the region format`, () => {
  const stored = { version: 2, value: { theme: `light`, hourCycle: `h12` } }
  expect(preferencesDefinition.resolve(stored).value.firstDay).toBe(null)
})

Deno.test(`preferences: accepts a first day of 1 (Monday) to 7 (Sunday), or null`, () => {
  for (const firstDay of [1, 4, 7, null]) {
    expect(preferencesDefinition.parse({ ...valid, firstDay })).toEqual({
      ok: true,
      value: { ...valid, firstDay },
    })
  }
})

Deno.test(`preferences: refuses a first day outside 1 to 7, a fraction or a string`, () => {
  for (const firstDay of [0, 8, -1, 1.5, `1`, `monday`]) {
    const result = preferencesDefinition.parse({ ...valid, firstDay })
    if (result.ok || result.reason !== `invalid`) throw new Error(`accepted ${firstDay}`)
    expect(Object.keys(result.error.errors)).toEqual([`firstDay`])
  }
})

Deno.test(`preferences: keeps an overview layout of widget ids and hidden flags`, () => {
  const overview = [{ id: `notes.total`, hidden: true }, { id: `notes.added`, hidden: false }]
  expect(preferencesDefinition.parse({ ...valid, overview })).toEqual({
    ok: true,
    value: { ...valid, overview },
  })
})

Deno.test(`preferences: refuses an overview layout past 32 entries or with a malformed entry`, () => {
  const entries = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `widget.${i}`, hidden: false }))
  expect(preferencesDefinition.parse({ ...valid, overview: entries(32) }).ok).toBe(true)
  expect(preferencesDefinition.parse({ ...valid, overview: entries(33) }).ok).toBe(false)
  expect(preferencesDefinition.parse({ ...valid, overview: [{ id: `a`, hidden: `no` }] }).ok)
    .toBe(false)
  expect(
    preferencesDefinition.parse({ ...valid, overview: [{ id: `a`.repeat(65), hidden: true }] }).ok,
  )
    .toBe(false)
})

Deno.test(`preferences: refuses a value over 2,048 bytes of JSON and keeps one just under`, () => {
  const bytes = (value: Preferences) => new TextEncoder().encode(JSON.stringify(value)).length
  // Twenty-one full-length ids stay under the cap; the last id's length then sets the size by the
  // byte.
  const sized = (lastId: number): Preferences => ({
    ...valid,
    overview: [...Array(21).fill(`a`.repeat(64)), `b`.repeat(lastId)].map((id) => ({
      id,
      hidden: false,
    })),
  })
  const room = 2048 - bytes(sized(1)) + 1
  expect(room).toBeGreaterThan(1)
  expect(room).toBeLessThan(64)
  expect(bytes(sized(room))).toBe(2048)
  expect(preferencesDefinition.parse(sized(room)).ok).toBe(true)
  expect(bytes(sized(room + 1))).toBe(2049)
  expect(preferencesDefinition.parse(sized(room + 1)).ok).toBe(false)
})

Deno.test(`preferences: accepts every listed language, and automatic (null)`, () => {
  for (const language of [...LANGUAGES, null]) {
    expect(preferencesDefinition.parse({ ...valid, language })).toEqual({
      ok: true,
      value: { ...valid, language },
    })
  }
})

Deno.test(`preferences: refuses a language off the list, so it can never pick a catalog file`, () => {
  for (const language of [`it`, `pt`, `DE`, `de-DE`, `../en`, `__proto__`, ``, 7]) {
    const result = preferencesDefinition.parse({ ...valid, language })
    expect(result.ok).toBe(false)
    if (result.ok || result.reason !== `invalid`) throw new Error(`expected an invalid result`)
    expect(Object.keys(result.error.errors)).toEqual([`language`])
  }
})

for (
  const [language, tag] of [[`zh-CN`, `zh-Hans`], [`de`, `de`], [`pt-BR`, `pt-BR`]] as const
) {
  Deno.test(`intlLanguageTag: reads ${language} as ${tag}`, () => {
    expect(intlLanguageTag(language)).toBe(tag)
  })
}
