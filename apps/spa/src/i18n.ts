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
import { RealtimeRequestError } from "@spy4x/realtime"
import {
  type ErrorAnswer,
  errorText,
  fieldMessage,
  type KeyedMessage,
  known,
  type Message,
} from "@ui/shell/message.ts"
import { isProxyAnswer, isUnreachable, ReadRefused } from "@spy4x/realtime/read-cache"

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
 * What a refused call says about `field`, as a catalog key the screen translates in the person's
 * current language, or `null` when the refusal names no failure of that field.
 */
export function refusedField(cause: unknown, field: string): KeyedMessage | null {
  const fields = cause instanceof Error ? (cause as Partial<ErrorAnswer>).fields : undefined
  const failed = fields && Object.hasOwn(fields, field) ? fields[field] : undefined
  return failed ? fieldMessage(failed) : null
}

/** A refusal of the API in the language the page shows now ({@link errorText}). */
export function apiErrorText(error: ErrorAnswer): string {
  return errorText(languages.translator.peek(), error)
}

/**
 * The read-only message when a support view refused the write, else `null`: for a store whose own
 * failure sentence would hide why.
 */
export function viewOnlyRefusal(cause: unknown): KeyedMessage | null {
  const reason = (cause as { reason?: unknown } | null | undefined)?.reason
  return reason === `VIEW_ONLY` ? { key: `Reason.VIEW_ONLY` } : null
}

/**
 * What a failed call keeps for a screen: a refusal with a known reason or field errors as a
 * refusal message (re-translated on language switch), any other server sentence as literal text
 * (never looked up as a catalog key), else `fallback`.
 */
export function describeMessage(cause: unknown, fallback: Message): Message {
  if (!(cause instanceof RealtimeRequestError)) return fallback
  const hasFields = cause.fields !== undefined && Object.keys(cause.fields).length > 0
  if (hasFields || (cause.reason !== undefined && known(`Reason.${cause.reason}`))) {
    return { error: cause }
  }
  return cause.message ? { text: cause.message } : fallback
}

/**
 * What a failed REST call keeps: the unreachable key when the server could not be reached or a
 * proxy answered for it, the server's own refusal (a {@link ReadRefused}), else `fallback`. Never
 * the browser's own words, such as "Failed to fetch", and never looks server text up as a catalog
 * key.
 */
export function failureMessage(cause: unknown, fallback: Message): Message {
  // The same words the invitation, transfer and guest screens use for an unreachable server. A
  // proxy's answer, such as a 502 during a deploy, means the server is not reachable either.
  if (isUnreachable(cause) || isProxyAnswer(cause)) return { key: `GroupInvitations.unreachable` }
  if (cause instanceof ReadRefused) {
    if (typeof cause.code === `string` && known(`Reason.${cause.code}`)) {
      return { key: `Reason.${cause.code}` }
    }
    const text = String(cause.failure)
    return text ? { text } : fallback
  }
  return fallback
}
