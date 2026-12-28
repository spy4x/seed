import { negotiateLanguage } from "@spy4x/platform/universal/i18n"
import { createFormatters } from "@spy4x/time/format"
import { REGION_FORMAT_LOCALES } from "@spy4x/time/locale"
import { isLanguage, type Language, LANGUAGES } from "@domain/identity"
import { notificationMessage, type NotificationPayload } from "@domain/notifications"
import { translatorFor } from "../telegram/words.ts"

/** A notification as its sentence needs it, with the person's saved settings. */
export interface SentenceRow {
  kind: string
  payload: NotificationPayload
  /** The person's saved interface language, `null` when it follows each device. */
  language: string | null
  /** The region format reported by the first device. */
  firstLocale: string | null
  /** The person's saved region format, `null` when it follows each device. */
  locale: string | null
}

/**
 * Push and Telegram use the saved language, then the first device's language, then English.
 * A date uses the saved region format or the language's own.
 */
export function notificationSentence(row: SentenceRow): { text: string; language: Language } {
  const language = isLanguage(row.language)
    ? row.language
    : row.firstLocale && REGION_FORMAT_LOCALES.includes(row.firstLocale)
    ? negotiateLanguage(row.firstLocale, LANGUAGES, `en`)
    : `en`
  const message = notificationMessage(row)
  const values: Record<string, string> = {}
  if (message.group !== undefined) values.group = message.group
  if (message.until) {
    const locale = row.locale ?? language
    values.date = createFormatters({ locale, timeZone: `UTC` }, {
      device: { locale, timeZone: `UTC` },
    }).date(message.until)
  }
  return { text: translatorFor(language).t(message.key, values), language }
}
