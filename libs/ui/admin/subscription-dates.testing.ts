import { BillingStatus } from "@domain/billing"

const past = `2026-10-10T12:00:00.000Z`
const end = `2026-11-12T12:00:00.000Z`
const trialEnd = `2026-10-30T12:00:00.000Z`
const canceled = { status: BillingStatus.Canceled, currentPeriodEnd: past }
const trial = { status: BillingStatus.Trialing, currentPeriodEnd: end, trialEnd }
const active = { status: BillingStatus.Active, currentPeriodEnd: end }

/** The same subscriptions as seen from Groups and the Billing list. */
export const subscriptionDates = [
  {
    name: `canceled with a retained period`,
    billing: { ...canceled, cancelAtPeriodEnd: false },
    groupLabel: null,
    status: `Cancelled`,
    date: null,
    charge: null,
  },
  {
    name: `canceled with the cancellation flag still set`,
    billing: { ...canceled, cancelAtPeriodEnd: true },
    groupLabel: null,
    status: `Cancelled`,
    date: null,
    charge: null,
  },
  {
    name: `trial ending at the period boundary`,
    billing: { ...trial, cancelAtPeriodEnd: true },
    groupLabel: `Ends`,
    status: `TrialEnds`,
    date: end,
    charge: null,
  },
  {
    name: `ending trial without a period boundary`,
    billing: { ...trial, currentPeriodEnd: null, cancelAtPeriodEnd: true },
    groupLabel: null,
    status: `TrialEnds`,
    date: trialEnd,
    charge: null,
  },
  {
    name: `trial converting to paid`,
    billing: { ...trial, cancelAtPeriodEnd: false },
    groupLabel: `Renews`,
    status: `TrialEnds`,
    date: trialEnd,
    charge: trialEnd,
  },
  {
    name: `active and ending`,
    billing: { ...active, cancelAtPeriodEnd: true },
    groupLabel: `Ends`,
    status: `ActiveEnds`,
    date: end,
    charge: null,
  },
  {
    name: `an ending subscription beside a bought plan`,
    billing: { ...active, cancelAtPeriodEnd: true },
    planOwned: true,
    groupLabel: `Subscription ends`,
    status: `ActiveEnds`,
    date: end,
    charge: null,
  },
  {
    name: `active and renewing`,
    billing: { ...active, cancelAtPeriodEnd: false },
    groupLabel: `Renews`,
    status: `ActiveRenews`,
    date: end,
    charge: end,
  },
]
