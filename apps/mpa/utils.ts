import { createDefine } from "@spy4x/preact-server"
import type { PublicContactLink } from "@domain/contact-links"
import type { Language } from "@domain/identity"
import type { Api } from "./api.ts"
import type { AnalyticsConfig } from "./config.ts"

/** What the middleware hands every route. */
export interface State {
  /**
   * The page's language, from its address (`pathLanguage` in `languages.ts`): the default one
   * unless the address starts with another served language's prefix.
   */
  language: Language
  /** The API, called on behalf of this request. */
  api: Api
  /** The origin the browser sees this app at, as `MpaConfig.webAppOrigin`: links start with it. */
  webAppOrigin: string
  /** The origin of the SPA, the product itself, as `MpaConfig.apiOrigin`: links to the app use it. */
  spaOrigin: string
  /** The admin app's origin while the public demo is on, as `MpaConfig.demoAdminOrigin`. */
  demoAdminOrigin?: string
  /** The origin of a demo on its own host, as `MpaConfig.demoOrigin`: the try links go there. */
  demoOrigin?: string
  /** Whether a demo or guest account is available. */
  canTry: boolean
  /** Whether sign-up is by invitation only, as `MpaConfig.inviteOnly`: no link to sign-up. */
  inviteOnly?: boolean
  /** Whether the API takes newsletter subscriptions; `false` hides every newsletter form. */
  newsletter: boolean
  /** The bot check's public site key, as `MpaConfig.botCheckSiteKey`; `undefined` while off. */
  botCheckSiteKey?: string
  /**
   * The signed ticket a page view's newsletter forms post (`pageMiddleware`): the API mails only
   * for a form opened at least a moment before. Missing when the API gave none.
   */
  formTicket?: string
  /**
   * Whether the notes example is on, as `MpaConfig.notes`; `false` takes the API reference, which
   * documents the notes endpoints, off the site and out of every link, list and guide.
   */
  notes: boolean
  /** Whether the pages and the search name the referral reward, as `MpaConfig.referrals`. */
  referrals: boolean
  /**
   * Whether the blog has a live post (`blogLinkMiddleware`); `false` hides the Blog link and the
   * RSS link from every page.
   */
  blog?: boolean
  /**
   * The languages with a live post (`blogLinkMiddleware`): the language links never send a reader
   * to the blog of a language outside it, which would be empty. Missing counts as none.
   */
  blogLanguages?: ReadonlySet<Language>
  /**
   * Where people reach the product (`contactLinksMiddleware`), in the operator's order; the footer
   * lists them and the home page's structured data names them. Missing or empty shows none.
   */
  contactLinks?: readonly PublicContactLink[]
  /** Where page views and events go; `undefined` leaves the tracker out of every page. */
  analytics?: AnalyticsConfig
}

export const define = createDefine<State>()

/** A browser opening a page, the only request whose newsletter forms need a ticket. */
export function isPageView(request: Request): boolean {
  return request.method === `GET` && (request.headers.get(`accept`) ?? ``).includes(`text/html`)
}
