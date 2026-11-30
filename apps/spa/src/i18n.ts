/**
 * The SPA's languages: its English catalogs, bundled, and one loader per other language.
 * Each loader is a fixed `import()`, so the build makes one chunk per language and loads only the
 * one shown. Only a member of `LANGUAGES` reaches a loader (`createLanguages`).
 *
 * @module
 */
import ui from "@spy4x/preact-ui/i18n/en"
import system from "@spy4x/preact-system/i18n/en"
import signals from "@spy4x/preact-signals/i18n/en"
import charts from "@spy4x/preact-charts/i18n/en"
import own from "@i18n/app/en.ts"
import errors from "@i18n/errors/en.ts"
import { LANGUAGES } from "@domain/identity"
import { type CatalogList, createLanguages, keptLanguage } from "@platform/i18n.ts"
import type { MessageValues } from "@spy4x/platform/universal/i18n"
import { type ErrorAnswer, errorText, fieldText } from "@ui/message.ts"
import { isUnreachable, ReadRefused } from "@spy4x/realtime/read-cache"

/** The English catalogs, in the order every language module lists its own. */
export const ENGLISH: CatalogList = [ui, system, signals, charts, own, errors]

/** The page's languages: the translator every screen reads, and the switch. */
export const languages = createLanguages({
  languages: LANGUAGES,
  english: ENGLISH,
  loaders: {
    ru: () => import("./i18n/ru.ts"),
    es: () => import("./i18n/es.ts"),
    de: () => import("./i18n/de.ts"),
    "pt-BR": () => import("./i18n/pt-BR.ts"),
    ar: () => import("./i18n/ar.ts"),
    fr: () => import("./i18n/fr.ts"),
    ja: () => import("./i18n/ja.ts"),
    "zh-CN": () => import("./i18n/zh-CN.ts"),
  },
  root: () => globalThis.document?.documentElement,
})

/** The language chosen on this device, kept for the next start and the sign-in page. */
export const kept = keptLanguage(() => globalThis.localStorage)

/**
 * The message of `key` in the `app` catalog, in the language the page shows now: for a state
 * module, which has no hook to read the translator with. A later language switch shows it in the
 * new language once the state sets it again.
 */
export function appText(key: string, values?: MessageValues): string {
  return languages.translator.peek().t(key, values)
}

/**
 * What a refused call says about `field`, in the language the page shows now, or `null` when the
 * refusal names no failure of that field. A form shows it under the field.
 */
export function refusedField(cause: unknown, field: string): string | null {
  const fields = cause instanceof Error ? (cause as Partial<ErrorAnswer>).fields : undefined
  const failed = fields && Object.hasOwn(fields, field) ? fields[field] : undefined
  return failed ? fieldText(languages.translator.peek(), failed) : null
}

/** A refusal of the API in the language the page shows now ({@link errorText}). */
export function apiErrorText(error: ErrorAnswer): string {
  return errorText(languages.translator.peek(), error)
}

/**
 * What a failed REST call shows: the server's own refusal (a {@link ReadRefused}), "Can't reach
 * the server" when it could not be reached, else `fallback`. Never the browser's own words, such
 * as "Failed to fetch".
 */
export function failureText(cause: unknown, fallback: string): string {
  if (cause instanceof ReadRefused) return String(cause.failure) || fallback
  // The same words the invitation, transfer and guest screens use for an unreachable server.
  return isUnreachable(cause) ? appText(`GroupInvitations.unreachable`) : fallback
}
