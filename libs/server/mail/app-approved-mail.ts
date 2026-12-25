/**
 * The mail about an app a person approved to use their account.
 *
 * @module
 */

import type { EmailMessage } from "@spy4x/email/message"
import { compose, hostOf, isolate, type MailBrand, type MailReader, writerFor } from "./mail.ts"

/** What the mail about an approved app names. */
export interface AppApprovedMailInput {
  to: string
  /** The app's host, or the name the person gave it. Never the name an app gives itself. */
  app: string
  groupName: string
  canWrite: boolean
  /** When the person approved it. */
  at: Date
  expiresAt: Date
  reader: MailReader
}

/**
 * The mail sent when a person approves an app, so an approval someone else gave in a stolen session
 * does not go unnoticed. It says which app, what it can do, where the data goes and how to end it.
 */
export function appApprovedMail(
  brand: MailBrand,
  { to, app, groupName, canWrite, at, expiresAt, reader }: AppApprovedMailInput,
): EmailMessage {
  const w = writerFor(reader)
  return compose(brand, w.t, to, w.t.t(`AppApprovedMail.subject`), [
    {
      key: `AppApprovedMail.approved`,
      values: { app: isolate(app), host: hostOf(brand), when: w.moment(at) },
    },
    {
      key: canWrite ? `AppApprovedMail.write` : `AppApprovedMail.read`,
      values: { group: isolate(groupName), date: w.day(expiresAt) },
    },
    { key: `AppApprovedMail.data` },
    { key: `AppApprovedMail.notYou` },
    // The profile is the web app's first page.
    { link: new URL(`/`, brand.webAppUrl).href, label: w.t.t(`Mail.openProfile`) },
  ])
}
