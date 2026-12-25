/**
 * The mail about credentials a person created for an app.
 *
 * @module
 */

import type { EmailMessage } from "@spy4x/email/message"
import { compose, hostOf, isolate, type MailBrand, type MailReader, writerFor } from "./mail.ts"

/** What the mail about new app credentials names. Never the Client ID or the secret. */
export interface AppCredentialsMailInput {
  to: string
  name: string
  /** The host the app sends the person back to. */
  redirectHost: string
  at: Date
  reader: MailReader
}

/**
 * The mail sent when a person creates app credentials, so credentials someone else made in a stolen
 * session do not go unnoticed.
 */
export function appCredentialsMail(
  brand: MailBrand,
  { to, name, redirectHost, at, reader }: AppCredentialsMailInput,
): EmailMessage {
  const w = writerFor(reader)
  return compose(brand, w.t, to, w.t.t(`AppCredentialsMail.subject`, { host: hostOf(brand) }), [
    {
      key: `AppCredentialsMail.created`,
      values: { name: isolate(name), date: w.day(at) },
    },
    { key: `AppCredentialsMail.sendsBackTo`, values: { host: isolate(redirectHost) } },
    { key: `AppCredentialsMail.notYou` },
    // The profile is the web app's first page.
    { link: new URL(`/`, brand.webAppUrl).href, label: w.t.t(`Mail.openProfile`) },
  ])
}
