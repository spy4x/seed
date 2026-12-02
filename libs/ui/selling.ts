/**
 * Whether the screens may sell: show prices, plan choices and links to the Billing tab. On by
 * default, so the admin panel and any screen rendered without a provider sell as before. The SPA
 * turns it off inside the iOS app (docs/ios.md), which may sell nothing outside Apple's in-app
 * purchase.
 *
 * @module
 */

import { createContext } from "preact"
import { useContext } from "preact/hooks"

/** The SPA's root provides `false` inside the iOS app. */
export const SellingContext = createContext(true)

/** Whether this screen may show prices, plan choices and links to the Billing tab. */
export function useSelling(): boolean {
  return useContext(SellingContext)
}
