import { type AdminIntegrationSettings, WEBSITE_STATS_SETTINGS } from "@domain/identity"
import { BillingMode } from "@server/billing/setup.ts"
import type { CatalogSetup } from "@server/catalog/setup.ts"
import { type MailSetup, MailTransport, SMTP_KEYS } from "@server/mail/mail.ts"
import type { OAuthCredentials } from "../../services/oauth-providers.ts"
import type { WebsiteStatsContext } from "./stats.ts"

/** Use the same startup readings as the services. Never pass credentials to the routes. */
export function integrationSettings(
  { billing, mail, botCheck, catalog, websiteStats, telegram, oauth }: {
    billing: BillingMode
    mail: MailSetup
    botCheck: boolean
    catalog: Pick<CatalogSetup, `on` | `ai`>
    websiteStats: Omit<WebsiteStatsContext, `itemPath`>
    telegram: boolean
    oauth: Record<`google` | `github`, OAuthCredentials>
  },
): AdminIntegrationSettings {
  const stats = ({ setup, missing }: WebsiteStatsContext[`app`]) =>
    setup ? `umami` : missing.length === WEBSITE_STATS_SETTINGS.length ? `noStats` : `partialStats`
  const signIn = ({ clientId, clientSecret }: OAuthCredentials) => {
    const id = clientId?.trim()
    const secret = clientSecret?.trim()
    return id && secret ? `oauth` : id || secret ? `partialOauth` : `noOauth`
  }
  return {
    billing: billing === BillingMode.Stripe
      ? `stripe`
      : billing === BillingMode.Fake
      ? `fakeBilling`
      : `noBilling`,
    mail: mail.transport === MailTransport.Smtp
      ? `smtp`
      : mail.transport === MailTransport.Console
      ? `consoleMail`
      : mail.missing.length === SMTP_KEYS.length
      ? `noMail`
      : `partialMail`,
    turnstile: botCheck ? `turnstile` : `noTurnstile`,
    webStats: stats(websiteStats),
    appStats: stats(websiteStats.app),
    catalogAi: !catalog.on ? `catalogOff` : catalog.ai ? `ai` : `noAiKey`,
    telegram: telegram ? `telegram` : `noTelegram`,
    google: signIn(oauth.google),
    github: signIn(oauth.github),
  }
}
