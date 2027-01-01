import { expect } from "@std/expect"
import { it } from "@std/testing/bdd"
import { LLM_PRESETS } from "@spy4x/integrations/llm"
import { CATALOG_OFF, readCatalogAiSetup, readCatalogSetup } from "./setup.ts"

/** An environment holding `values` only. */
const env = (values: Record<string, string>) => ({ get: (name: string) => values[name] })

it(`keeps the catalog off unless CATALOG is true, whatever the other settings hold`, () => {
  expect(readCatalogSetup(env({}))).toEqual(CATALOG_OFF)
  expect(readCatalogSetup(env({ CATALOG: `1`, CATALOG_CURRENCY: `nope` }))).toEqual(CATALOG_OFF)
})

it(`turns the catalog on in US dollars and English when nothing else is set`, () => {
  expect(readCatalogSetup(env({ CATALOG: `true`, CATALOG_CURRENCY: ``, CATALOG_LANGUAGES: `` })))
    .toEqual({ on: true, settings: { currency: `USD`, languages: [`en`] } })
})

it(`reads the currency and the languages, the default first`, () => {
  const setup = readCatalogSetup(
    env({ CATALOG: `true`, CATALOG_CURRENCY: `vnd`, CATALOG_LANGUAGES: `vi,en` }),
  )
  expect(setup.settings).toEqual({ currency: `VND`, languages: [`vi`, `en`] })
})

it(`stops on a bad setting, naming it`, () => {
  expect(() => readCatalogSetup(env({ CATALOG: `true`, CATALOG_CURRENCY: `dong` }))).toThrow(
    `CATALOG_CURRENCY`,
  )
  expect(() => readCatalogSetup(env({ CATALOG: `true`, CATALOG_LANGUAGES: `vi,vi` }))).toThrow(
    `CATALOG_LANGUAGES`,
  )
})

const KEY = `sentinel-key`
const AI = {
  CATALOG_AI_BASE_URL: `https://llm.example.com/v1`,
  CATALOG_AI_MODEL: `small-model`,
  CATALOG_AI_API_KEY: KEY,
}

it(`keeps the posts off without a model key, whatever else is set`, () => {
  expect(readCatalogAiSetup(env({}))).toBeNull()
  expect(readCatalogAiSetup(env({ ...AI, CATALOG_AI_API_KEY: ` ` }))).toBeNull()
})

it(`reads the model's address, name and key, with a million tokens a month by default`, () => {
  expect(readCatalogAiSetup(env(AI))).toEqual({
    baseUrl: `https://llm.example.com/v1`,
    model: `small-model`,
    apiKey: KEY,
    monthlyTokens: 1_000_000,
  })
  expect(readCatalogAiSetup(env({ ...AI, CATALOG_AI_MONTHLY_TOKENS: ` 50000 ` }))?.monthlyTokens)
    .toBe(50_000)
})

it(`uses a preset for its address, so OpenAI gets its own token cap field`, () => {
  const setup = readCatalogAiSetup(env({ ...AI, CATALOG_AI_BASE_URL: LLM_PRESETS.openai.baseUrl }))
  expect(setup?.baseUrl).toBe(LLM_PRESETS.openai)
})

it(`stops on a key without an address or a model, naming the variable but not the key`, () => {
  for (const name of [`CATALOG_AI_BASE_URL`, `CATALOG_AI_MODEL`]) {
    expect(() => readCatalogAiSetup(env({ ...AI, [name]: `` }))).toThrow(name)
  }
  try {
    readCatalogAiSetup(env({ ...AI, CATALOG_AI_MODEL: `` }))
  } catch (error) {
    expect(String(error)).not.toContain(KEY)
  }
})

it(`stops on a token cap that is no positive whole number, without quoting it`, () => {
  for (const tokens of [`0`, `-1`, `abc`, `1.5`]) {
    let message = ``
    try {
      readCatalogAiSetup(env({ ...AI, CATALOG_AI_MONTHLY_TOKENS: tokens }))
    } catch (error) {
      message = String(error)
    }
    expect(message).toContain(`CATALOG_AI_MONTHLY_TOKENS`)
    expect(message).not.toContain(KEY)
  }
})
