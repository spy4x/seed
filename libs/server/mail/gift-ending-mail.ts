import type { EmailMessage } from "@spy4x/email/message"
import { findPlan, type Plan, PLANS } from "@domain/billing"
import { compose, isolate, type MailBrand, type MailReader, writerFor } from "./mail.ts"

/** What the mail that a gift ends soon names. */
export interface GiftEndingMailInput {
  to: string
  groupName: string
  /** The gifted plan's id; its name is the one the app's billing screen shows. */
  planId: string
  endsAt: Date
  /** The group's Billing tab. */
  link: string
  reader: MailReader
  /** The plan catalog that names `planId`: `PLANS` unless a test passes its own. */
  plans?: readonly Plan[]
}

/**
 * The mail that tells a group's owner its free plan, given by an operator, ends soon: the plan, the
 * end day, and that the group then goes back to its own plan, the free one unless it subscribes.
 * The day is a UTC day in the reader's region format, as the billing notice mails write it.
 */
export function giftEndingMail(
  brand: MailBrand,
  { to, groupName, planId, endsAt, link, reader, plans = PLANS }: GiftEndingMailInput,
): EmailMessage {
  const w = writerFor(reader)
  const plan = findPlan(planId, plans)?.name ?? w.t.t(`BillingNoticeMail.paidPlan`)
  const values = { plan, group: isolate(groupName), date: w.format.utc().date(endsAt, `long`) }
  return compose(brand, w.t, to, w.t.t(`GiftEndingMail.subject`, values), [
    { key: `GiftEndingMail.what`, values },
    { key: `GiftEndingMail.next`, values },
    { link, label: w.t.t(`Mail.openGroup`) },
  ])
}
