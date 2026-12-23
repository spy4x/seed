import {
  CATALOG_DEFAULT_SETTINGS,
  type CatalogSettings,
  parseCatalogCurrency,
  parseCatalogLanguages,
} from "@domain/catalog"
import { LLM_PRESETS, type LlmEndpoint } from "@spy4x/integrations/llm"
import type { TrackingSetup } from "./tracking.ts"

/** Whether the catalog is on, and how it is set up. */
export interface CatalogSetup {
  /** `CATALOG=true`. Off, no catalog route answers and the admin app shows no Catalog entry. */
  on: boolean
  settings: CatalogSettings
  /**
   * How tracking links are made (`readTrackingSetup`), or `null` while the website's address
   * is unset. The API reads it beside the catalog's switch.
   */
  tracking?: TrackingSetup | null
  /**
   * The model that writes post texts (`readCatalogAiSetup`), or `null` while its key is unset. The
   * API reads it beside the catalog's switch.
   */
  ai?: CatalogAiSetup | null
}

/** The OpenAI-compatible model that writes an item's post text for a source (docs/catalog.md). */
export interface CatalogAiSetup {
  /** `CATALOG_AI_BASE_URL`, or its preset from `LLM_PRESETS` when it is one of theirs. */
  baseUrl: string | LlmEndpoint
  /** `CATALOG_AI_MODEL`. */
  model: string
  /** `CATALOG_AI_API_KEY`. Never logged. */
  apiKey: string
  /** `CATALOG_AI_MONTHLY_TOKENS`: the most tokens, prompt and reply, spent in 30 days. */
  monthlyTokens: number
}

/** The token cap when `CATALOG_AI_MONTHLY_TOKENS` is unset. */
export const CATALOG_AI_DEFAULT_MONTHLY_TOKENS = 1_000_000

/**
 * Reads the model that writes post texts: `null` while `CATALOG_AI_API_KEY` is unset, which turns
 * the feature off. With a key, `CATALOG_AI_BASE_URL` and `CATALOG_AI_MODEL` are required and
 * `CATALOG_AI_MONTHLY_TOKENS` must be a positive whole number; a bad one stops the process, naming
 * the variable but never a value.
 */
export function readCatalogAiSetup(
  env: { get(name: string): string | undefined },
): CatalogAiSetup | null {
  const apiKey = env.get(`CATALOG_AI_API_KEY`)?.trim() ?? ``
  if (apiKey === ``) return null
  const baseUrl = env.get(`CATALOG_AI_BASE_URL`)?.trim() ?? ``
  const model = env.get(`CATALOG_AI_MODEL`)?.trim() ?? ``
  for (const [name, value] of [[`CATALOG_AI_BASE_URL`, baseUrl], [`CATALOG_AI_MODEL`, model]]) {
    if (value === ``) throw new Error(`CATALOG_AI_API_KEY is set, so set ${name} too`)
  }
  const tokens = env.get(`CATALOG_AI_MONTHLY_TOKENS`)?.trim() ?? ``
  const monthlyTokens = tokens === `` ? CATALOG_AI_DEFAULT_MONTHLY_TOKENS : Number(tokens)
  if (!Number.isSafeInteger(monthlyTokens) || monthlyTokens < 1) {
    throw new Error(`CATALOG_AI_MONTHLY_TOKENS must be a whole number of tokens above 0`)
  }
  const preset = Object.values(LLM_PRESETS).find((endpoint) => endpoint.baseUrl === baseUrl)
  return { baseUrl: preset ?? baseUrl, model, apiKey, monthlyTokens }
}

/** The catalog of a product that does not turn it on. */
export const CATALOG_OFF: CatalogSetup = { on: false, settings: CATALOG_DEFAULT_SETTINGS }

/**
 * Reads the catalog's switch and settings (docs/catalog.md): `CATALOG=true` turns it on,
 * `CATALOG_CURRENCY` (default `USD`) is the currency of every price, and `CATALOG_LANGUAGES`
 * (default `en`) the languages its texts are kept in, the default first. Off, the two settings are
 * not read. On, a bad one stops the process, naming it.
 */
export function readCatalogSetup(env: { get(name: string): string | undefined }): CatalogSetup {
  if (env.get(`CATALOG`)?.trim() !== `true`) return CATALOG_OFF
  const currency = env.get(`CATALOG_CURRENCY`)?.trim() || CATALOG_DEFAULT_SETTINGS.currency
  const languages = env.get(`CATALOG_LANGUAGES`)?.trim() || CATALOG_DEFAULT_SETTINGS.languages[0]
  return {
    on: true,
    settings: {
      currency: parseCatalogCurrency(currency),
      languages: parseCatalogLanguages(languages),
    },
  }
}
