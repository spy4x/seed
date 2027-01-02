# Trials, failed payments and cancelling

This page explains what happens to a group's plan from checkout to cancellation, and which mails the
owner gets on the way.

**You need:** billing set up ([Set up billing](billing.md)).

## Checkout and webhooks

1. The owner opens the group's **Billing** tab and presses **Start 14-day free trial**, or
   **Upgrade to Pro** once their trial is used. In a product whose free plan allows nothing, the
   second button is **Continue to payment**, and the tab never names the free plan: a new owner
   reads "Start with Pro", a group whose plan has ended "No plan".
2. The API opens a Stripe checkout with the reference `<group id>:<user id>`: the group, and the
   owner who pays.
3. Stripe takes the card and returns the browser to `/groups/:groupId/billing?checkout=done`. The
   tab says Stripe is confirming the plan.
4. Stripe posts `customer.subscription.created` to `POST /api/webhooks/billing`.
5. The API checks the signature. In one transaction it stores the event id, the subscription and
   its customer. It records `group.plan.changed` in the outbox for the first subscription and when
   the plan, status or billing period changes or the owner schedules or undoes cancellation.
   A renewal that only moves the end date sends no notification.
6. The worker announces the change. Every open page of the group reads the plan again, and the
   owner sees "Your 14-day Pro trial has started" or "You're on Pro".

Later changes, such as a renewal, a failed payment or a cancellation, arrive the same way.

### Invoice history

The migration history row for `2027_02_10_0012_billing_invoices` records when storage became
available in `migrations.created_at`. Only the updated API writes receipts. Older deliveries,
including any handled by an older API during deployment or rollback, have unknown amounts.
There is no backfill.

For each successful invoice, `billing_invoices` keeps the first accepted event's provider time,
actual amount in minor units, currency and decimals. A free or trial invoice can have a known
zero amount. Failed attempts create no receipt. The event guard and receipt commit together.
Several event ids can describe one invoice, so count receipts by invoice id.

The operator's paying groups, revenue and "Never paid" list, and the dashboard's paying numbers,
read these receipts ([billing-operator.md](billing-operator.md)), and so do the daily report's
[billing measures](self-improving.md#billing-measures). A subscription with no receipt
from its first day has an unknown history and counts as paid if it was ever active.

Customer and subscription references stay inside billing and can be absent. A receipt alone
never links a customer to a person or group, grants access or changes a plan. One-time purchases
and refunds keep their own records. The demo seeds synthetic receipts and wipes them nightly.

The webhook keeps these rules:

- A repeated event id changes nothing, so Stripe's retries are safe.
- A subscription event reads the current subscription from Stripe. A failed read gets 500, so
  Stripe retries. After a missed event the plan can stay stale until another event for that
  subscription arrives, the nightly refresh job (`billing.subscription-refresh`,
  [billing-operator.md](billing-operator.md#nightly-subscription-refresh)) runs, or
  [an operator resends the event](billing-operator.md#rejected-signatures).
- Events of one subscription are ordered by Stripe's `created` second, then by kind (created,
  updated, deleted). An older event cannot roll that subscription back.
- When the held subscription no longer pays, a new trial or active subscription on a known price
  takes over even if its event predates the held subscription's cancellation or failed payment.
  Other subscriptions can replace a cancelled one only with a newer or equally ranked event,
  and a cancellation never replaces another id.
  When a group or person replaces a cancelled subscription, the webhook records its Stripe id in
  `billing_replaced_subscriptions`, with the dates it first became active and was cancelled, so the
  dashboard's new paying and cancelled groups still count it. A late payment for that id stays stale
  and queues no refund even after the replacement ends. An earlier
  payment time alone cannot rule out a second checkout. The history starts at deployment because
  previous replacements left no subscription id in `billing_events`.
- A new subscription that pays while the held one pays too is a duplicate, such as two checkouts
  paid side by side. The group keeps the held subscription and its Stripe customer. The duplicate
  is recorded in `billing_duplicate_subscriptions`, and the worker's job
  `billing.duplicate-subscription` cancels it at once and refunds its newest payment in full (a
  trial with no payment is only cancelled). The row shows when each step was done and the refund's
  id. Both steps retry with backoff while Stripe fails, each call with a new idempotency key, since
  Stripe answers a repeated key with its first answer, an error included. A refund Stripe could not
  pay out is not recorded: the job logs an error and tries again. A job the worker gave up on is
  failed on the admin's Jobs page and leaves its step's column empty: cancel or refund that
  subscription in Stripe by hand. After a transfer of ownership the old owner's subscription is no
  longer held for good, so the new owner's takes over as usual.
- A subscription the old owner pays for after a transfer of ownership, from a checkout they left
  open, never becomes the group's. It is recorded, cancelled and refunded like a duplicate
  ([Transfer of ownership](billing-operator.md#transfer-of-ownership)).
- A paying subscription the webhook refuses is logged as an error. The message says whether the
  worker cancels and refunds it, or an operator has to
  [cancel it in Stripe](billing-operator.md#fix-it-in-the-stripe-dashboard).
- A transfer of ownership of a group whose subscription has not ended queues the worker's job
  `billing.handover-cancel`, which sets that subscription to cancel at the end of its paid period.
  It retries with backoff and a new key while Stripe fails, and leaves alone a subscription that has
  ended or belongs to the new owner's customer. The cancel's own event updates the row.
- A bad signature gets 400. An event the app does not handle gets 200, so Stripe stops sending it.
  A failure while storing gets 500, so Stripe retries.

`invoice.paid` records receipts in `billing_invoices` for reporting and past-due grace
eligibility; `invoice.payment_failed` is stored to skip repeats.

## Trials

A person gets one trial, not one per group. Otherwise anyone could keep the paid plan for ever by
creating new groups. A checkout of a plan with `trialDays` asks Stripe for a trial only when both
hold:

- The group has no Stripe customer yet: it never paid or trialed.
- The owner's trial is unused, or already went to this group.

The checkout claims the trial in one conditional update of the owner's row (`users.trial_group_id`).
Two checkouts of two groups opened at once never both get it. A second checkout of the same group
still gets it, but not a new group made with its id after the purge removed it: a group counts
only when it was made before the trial was claimed.

The server decides; the client cannot ask for a trial. Only the owner checks out, so joining
someone else's group never uses a person's trial.

A [personal plan](billing.md#personal-plans) shares that one trial: a person who used it on a group
gets none for their own plan, and the reverse. `users.trial_used_at` says the trial is used;
`trial_group_id` stays empty when the person's own plan got it.

`GET /api/billing/trial` answers the signed-in person's
`{ enabled, used, groupId, groupName, days }`. `groupId` and `groupName` name the group that got
the trial, and are `null` once the purge removed it or when a personal plan got it.
`groupName` is also `null` once the person is no longer a member of that group. The page that
creates a group uses the answer to say whether a trial comes with the new group, and a group's
**Billing** tab names the group that got it. The admin panel shows the day a person used their
trial, on the person's Overview tab.

`BILLING_TRIAL_REQUIRES_CARD=false` starts the trial without a card. If none is added by the trial's
end, Stripe cancels the subscription and the group goes back to Free. The default, `true`, asks for
a card, so the trial converts on its own.

The group has the plan while the subscription is trialing and the trial's end is still ahead. It
gets Free from that instant, even before Stripe's next event. When the trial converts, the plan
stays.

## Failed payments

When a renewal charge fails, Stripe marks the subscription `past_due` and retries the card on its
own schedule. The group keeps its plan for `BILLING_GRACE_DAYS` days (default 7), counted from the
first past-due event. After that it gets the Free plan's limits. Nothing is deleted.

- If the webhook first sees the failure while checking an older update, grace starts when it
  sees the failure. The failure event can then move the start back to the actual failure date,
  even if a retry arrived first. A failure before the last recovery belongs to an earlier period.
- Later past-due events keep the start. Stripe's `unpaid` counts as past due too, so giving up on
  retries does not restart the clock.
- A payment that makes the subscription active again brings the plan back at once.
- The same holds when the subscription now bills a price that is not in the settings, such as an
  old price an operator replaced: the past-due event starts the grace period, the group keeps the
  plan it had until the grace ends, and a payment that makes the subscription active again keeps
  that plan.
- **Only a subscription that has paid gets the grace period.** Stripe moves a trialing subscription
  to `active` before attempting the first charge, so grace reads payment receipts in
  `billing_invoices` for that subscription (`hasPaid`), not `ever_active` alone. A trial whose first
  charge fails has only its `$0` creation invoice and gets no grace, so the group is on Free from
  the failure. A subscription with no receipt covering its start (within 24 hours of
  `active_since`) falls back to `ever_active`. Reading an active status on a trial event does not
  grant grace.

Verified on 2027-01-02 with a Stripe test clock (`Stripe-Version: 2026-09-30.endive`,
`billing_mode: flexible`, 14-day trial):

- **Failed first trial charge** (`pm_card_chargeCustomerFail`):
  - Invoices: `subscription_create` (`status: "paid"`, `amount_due: 0`, `amount_paid: 0`,
    `attempt_count: 0`); `subscription_cycle` (`status: "open"`, `amount_due: 1000`,
    `amount_paid: 0`, `attempt_count: 1`).
  - Observed order: `invoice.paid` and `invoice.payment_succeeded` (`subscription_create`, 0/0,
    `paid: true`), `customer.subscription.created` (`trialing`),
    `customer.subscription.trial_will_end` (`trialing`), `invoice.created` (`draft`,
    `subscription_cycle`, 1000/0), `customer.subscription.updated` (`active` from `trialing`,
    before the charge attempt), `charge.failed` (`amount: 1000`, `paid: false`,
    `failure_code: "card_declined"`), `payment_intent.payment_failed` (`amount: 1000`),
    `customer.subscription.updated` (`past_due` from `active`), `invoice.payment_failed` (`open`,
    `subscription_cycle`, 1000/0, `attempt_count: 1`).
  - Final subscription status: `past_due`.
- **Paid trial conversion, then failed renewal** (`pm_card_visa`, switched to
  `pm_card_chargeCustomerFail` after conversion):
  - Invoices: `subscription_create` (`paid`, 0/0, `attempt_count: 0`); first `subscription_cycle`
    (`paid`, 1000/1000, `attempt_count: 1`); renewal `subscription_cycle` (`open`, 1000/0,
    `attempt_count: 1`).
  - Observed order: `invoice.paid` (`subscription_create`, 0/0), `customer.subscription.created`
    (`trialing`); at trial end `customer.subscription.updated` (`active` from `trialing`),
    `charge.succeeded` (1000), `payment_intent.succeeded`, `invoice.paid` (`subscription_cycle`,
    1000/1000, `paid: true`); at renewal `customer.subscription.updated` (`active`),
    `charge.failed` (1000, `card_declined`), `payment_intent.payment_failed`,
    `customer.subscription.updated` (`past_due` from `active`), `invoice.payment_failed` (1000/0).
  - Final subscription status: `past_due`.

Stripe's retry window, up to about two months, is a separate clock. The grace period bounds free
use however long Stripe retries. When the retries end, the setting from step 9 of
[the setup](billing.md#set-up-stripe-in-test-mode) cancels the subscription, so the owner can check
out again.

## Cancelling and undoing

1. The owner cancels in the Stripe customer portal. The portal cancels at the end of the paid
   period.
2. The group keeps its plan until the period ends, then gets Free.
3. Until then, the owner can renew in the same portal. The plan simply continues.

The portal must allow both ([setup step 8](billing.md#set-up-stripe-in-test-mode)).

What the portal sends depends on the subscription's billing mode:

| Billing mode | `cancel_at_period_end` | `cancel_at`                |
| ------------ | ---------------------- | -------------------------- |
| Flexible     | stays `false`          | the end of the paid period |
| Classic      | `true`                 | the end of the paid period |

[Flexible is the default](https://docs.stripe.com/billing/subscriptions/billing-mode) from Stripe's
API version `2025-09-30.clover`. Verified on 2027-01-01 in Stripe test mode
(`Stripe-Version: 2026-09-30.endive`, matching `@spy4x/billing@1.186.0`): a subscription created
with default parameters received `billing_mode.type = "flexible"`
(`proration_discounts: "included"`), `status: "active"`, `cancel_at_period_end: false`,
`cancel_at: null`, and `item_current_period_end: 1801521071` (2027-02-02). Cancelling it in Stripe's
hosted Customer Portal (`features[subscription_cancel][mode]=at_period_end`) left
`cancel_at_period_end: false` and set `cancel_at` to `1801521071`, matching the period end. Calling
`POST /v1/subscriptions/{id}` with `cancel_at_period_end=false` afterward cleared `cancel_at` to
`null`. The Classic row comes from Stripe's documentation
([cancellations in the portal](https://docs.stripe.com/billing/subscriptions/billing-mode/compare)).
The app stores both fields and reads them as one rule: a subscription ends when either is set, on
the earlier of the two dates. A later event without them clears them. Seed's admin panel still
refuses to undo a date-only cancellation with 409.

An operator can also set `cancel_at` to a custom date in Stripe. A date after the current period
still renews, and charges, before the plan ends. The Billing tab shows that date as the end, but a
transfer of ownership treats the subscription as renewing.

## Notices

The owner gets three mails. Other members get none.

| Notice         | Sent                                                          |
| -------------- | ------------------------------------------------------------- |
| Trial ending   | 3 days before the trial ends, unless the plan is set to end   |
| Payment failed | On the first past-due event                                   |
| Plan ending    | Once, when a cancellation arrives, whichever field carries it |

While a payment has failed, the Billing tab also shows the owner a warning with the grace period's
end. A failed trial has no grace, so its warning and mail say the group is already on Free and that
updating the card brings the plan back. In a product whose free plan allows nothing, the warning
says the group no longer has a plan.

The webhook queues each mail in the outbox, in the transaction that stores the event. A repeated or
reordered event queues nothing twice. When a mail's job runs, the worker sends it only if it still
holds: a payment that went through, an undone cancellation or a converted trial sends nothing.

While payment is past due, the payment failure takes priority. If the plan is still set to end
when the subscription becomes active or returns to a trial, the owner gets a plan-ending mail.
Each new recovery can trigger that reminder.

If the owner cancels a trial, the plan-ending mail replaces the charge warning. Undoing the
cancellation restores the warning on its original date, or on the next worker run if it is already
due. An owner who already got the warning for that trial end gets no second copy.

The mail goes to the owner's first proven address. An owner with none gets no mail. With mail off,
nothing is sent.

## Known limits

- The end of a grace period, a trial or a cancelled period sends no event. Every check reads the
  plan with the current time, so the cut-off holds. An open page shows the old plan until it reads
  the billing again.
- The trial is claimed when the owner opens Stripe's checkout. An owner who opens one group's
  checkout, closes it, and checks out another group gets no trial there. The first group keeps it,
  even when it is deleted later.
- A person who deletes their account and signs up again gets a new trial.

## Next

- [Billing for operators](billing-operator.md): refunds, time at no charge, transfers.
- [Plans and limits](billing-plans.md).
