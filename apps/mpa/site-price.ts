import { formatMoney, type MoneyOptions } from "@spy4x/platform/universal/money-core"

/**
 * A price as `language` writes it: `formatMoney`'s text, unchanged unless `Intl` starts it with a
 * right-to-left mark (U+200F), as it does for Arabic. Such a price reads `US$ 6,200.00` and
 * `US$ -100.00` on the page, which takes up to two more invisible marks:
 *
 * - A left-to-right mark (U+200E) at the end holds a closing symbol beside the Latin letters before
 *   it; without it the browser draws `$US`.
 * - `Intl` puts a left-to-right mark before a signed number, which keeps the sign on the number's
 *   left. That mark would also pull the currency to the number's other side, so a right-to-left
 *   mark after the number ends its reach.
 */
export function sitePrice(
  price: number,
  currency: string,
  language: string,
  options?: MoneyOptions,
): string {
  const text = formatMoney(price, currency, language, options)
  if (!text.startsWith(`\u200f`)) return text
  return `${text.replace(/^\u200f\u200e\S+/, `$&\u200f`)}\u200e`
}
