/** How the billing screens write money and dates. */
import { formatMoney } from "@spy4x/platform/universal/money-core"
import type { Formatters } from "@spy4x/time/format"

/** A price as the tab writes it: a whole amount without its zero cents ("€4"), any other with them. */
export function price(amount: number, currency: string, locale: string): string {
  return formatMoney(amount, currency, locale, { trailingZeroDisplay: `stripIfInteger` })
}

/** A billing date as the person's format writes it: in UTC, the same on the server and here. */
export function day(format: Formatters, date: Date): string {
  return format.utc().date(date, `long`)
}
