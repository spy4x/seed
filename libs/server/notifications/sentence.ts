import { createFormatters } from "@spy4x/time/format"
import { isLanguage } from "@domain/identity"
import { notificationMessage, type NotificationPayload } from "@domain/notifications"
import { translatorFor } from "../telegram/words.ts"

/** A notification as its sentence needs it, with the person's saved settings. */
export interface SentenceRow {
  kind: string
  payload: NotificationPayload
  /** The person's saved interface language, `null` when it follows each device. */
  language: string | null
  /** The person's saved region format, `null` when it follows each device. */
  locale: string | null
}

/**
 * The notification's sentence as the inbox writes it, in the person's saved language, the one the
 * inbox shows on a device that follows it; English when they saved none, since the server knows no
 * device. A date is in their saved region format, else the language's own. The Telegram message
 * and the web push both say it.
 */
export function notificationSentence(row: SentenceRow): string {
  const language = isLanguage(row.language) ? row.language : `en`
  const message = notificationMessage(row)
  const values: Record<string, string> = {}
  if (message.group !== undefined) values.group = message.group
  if (message.until) {
    const locale = row.locale ?? language
    values.date = createFormatters({ locale, timeZone: `UTC` }, {
      device: { locale, timeZone: `UTC` },
    }).date(message.until)
  }
  return translatorFor(language).t(message.key, values)
}
