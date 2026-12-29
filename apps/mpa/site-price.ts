import { formatMoney, type MoneyOptions } from "@spy4x/platform/universal/money-core"

/**
 * A price as `language` writes it. A right-to-left price (one `Intl` starts with a right-to-left
 * mark, as Arabic's `8,000 US$`) ends with a left-to-right mark, so the browser keeps a closing
 * symbol beside the Latin letters before it instead of drawing `$US`.
 */
export function sitePrice(
  price: number,
  currency: string,
  language: string,
  options?: MoneyOptions,
): string {
  const text = formatMoney(price, currency, language, options)
  return text.startsWith(`\u200f`) ? `${text}\u200e` : text
}
