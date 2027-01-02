# Billing for operators

This page covers billing from the support side: the admin panel's Billing pages, who may do what,
transfers of ownership, and the cases you fix in the Stripe dashboard.

**You need:** billing set up ([Set up billing](billing.md)), and an operator account in the admin
panel.

## The admin panel's Billing pages

**Billing** in the admin panel lists every group with a subscription. With billing off, it shows
the guide's path in the product repository, `docs/billing.md`. To link to a hosted guide, set
`ADMIN_BILLING_SETUP_URL` in `apps/admin/src/modules/billing/module.tsx` to its trusted HTTPS URL.

The list shows:

- Figures: monthly revenue at list price per currency, paying groups and the past-due ones among
  them, trials, trials ending within 7 days, and subscriptions set to end.
- A status filter: paying (the default), all, trial, past due, ending, cancelled. Past due also
  holds a group whose first charge failed, which is not a paying group.
- A search, and 25 groups per page.

**Paying** means active or past due, and paid at least once. A trial whose first charge failed and
a subscription that is free through a full discount show "No payment yet" and add nothing to
revenue. A subscription from before
[receipts were kept](billing-lifecycle.md#invoice-history) counts as paid once Stripe reported it
active.

**Never paid** lists the groups, outside the trash, with no payment at all: no paid subscription,
now or earlier, and no one-time purchase above zero. A refund does not put a group back on it.

A group's page shows its plan, seats, dates and last payment, and offers five actions:

| Action               | What it does                                         | Who                  |
| -------------------- | ---------------------------------------------------- | -------------------- |
| Refund               | Refunds the group's last payment in full.            | Supervisor and above |
| Give time            | Moves the trial's end, from 7 days to 12 months.     | Any operator         |
| Cancel at period end | Ends the subscription when the paid period ends.     | Any operator         |
| Cancel now           | Ends the subscription at once.                       | Supervisor and above |
| Undo cancellation    | Takes back a cancellation that waits for period end. | Any operator         |

A subscription counts as ending, in the figure and the filter, when it is cancelled at its period's
end or has an end date in Stripe (`cancel_at`), which is what a cancellation in the portal
[normally sets](billing-lifecycle.md#cancelling-and-undoing). **Undo cancellation** cannot remove
such a date: the panel does not offer it, and a request gets 409. Remove the date in the Stripe
dashboard, or let the owner renew in the portal.

Access to the plan can end sooner if the trial or payment grace period expires first. If the group
is already on Free, either cancellation leaves it there.

Every action takes an optional note of up to 200 characters, and writes it to the audit log. A
retried action acts once. The same action sent again while its first try is still running is
refused with 409 and does nothing, so it never skips the checks or the audit log. A try that ended
without a clear answer from Stripe can be retried at once, and a try that stopped answering more
than 5 minutes ago (`ADMIN_BILLING_CLAIM_LEASE_MS`) is retried too. An operator who owns or belongs
to the group is refused: another operator handles it. The operator's role, block and membership are
read again from the database before Stripe is called, a retry included, so an operator demoted,
blocked, deleted or added to the group since signing in is refused with 403 and nothing is done.

A refund Stripe could not pay out shows an error and writes no audit row, since no money went back:
check the payment in Stripe and return the money another way.

Time at no charge counts from the later of now and the time already covered. Only a trialing,
active or past-due subscription can get it.

Below its history, a group's page lists its newest 20
[one-time purchases](billing.md#one-time-purchases), each with its product, quantity, amount and
day. Refund one in Stripe: a full refund shows in the list, and takes away a plan the purchase
[sold](billing.md#a-plan-for-one-payment). A partial refund does not. A refund can still fail in
Stripe afterwards (`refund.failed`), which the app does not hear of: return the money another way,
since the purchase stays refunded. For a group without a subscription, its page in Groups lists
them.

A group that bought its plan shows "Bought with one payment" on its page in Groups and takes no
gift (409). When a plan is bought twice, the purchases list marks the later unrefunded purchase
with "Already owned" and a note to refund it in Stripe; the mark clears once either payment is
refunded in full. The log line `billing plan was bought twice; refund this payment in Stripe` asks
for the same refund.

Below purchases, the page lists [referrals](billing.md#referrals): the group whose link
brought it, if any, under "Referred by", and the groups it brought, oldest first, each with the day
it signed up, its status and its credits. A referral is pending until the group whose link it was is
credited, then rewarded; it is refused when the friend's payment was refunded, disputed or made with
the same card. A refused or revoked one shows its reason, and a failed credit says which Stripe
customer to look at. For a group without a subscription, open its page in Groups to see the same
referral details and actions.

Any operator can act on a referral:

- **Refuse** a pending one: neither group gets a credit that has not started yet.
- **Revoke** a rewarded one: it no longer counts as rewarded, and the credits already given stay.

Both ask for a reason of up to 200 characters and write it to the audit log. An operator who owns
or belongs to either of the two groups is refused. When the referral changed since the page opened,
nothing is done and the panel says to reload the page.

## Chargebacks

Submit evidence in Stripe before the deadline. Seed changes nobody's plan when a dispute opens or
closes, but it can tell you: set `SIGNALS_NOTIFY=ntfy` and the `ALERT_NTFY_*` values
([settings](settings.md)), and the worker sends one alert when a dispute opens, with the response
deadline in UTC when Stripe gives one, and one when it closes, with the outcome. An alert names
the dispute's id and nothing about the customer or the payment.

- A dispute whose closing arrives first gets only the closing alert.
- With `SIGNALS_NOTIFY` empty nothing is sent, and the worker logs a warning for each alert.
- A failed send is retried for about two and a half hours. After that, retry the "Chargeback alert"
  job on the admin app's Jobs page. A wrong setting is named in a warning when the worker starts;
  fix it, restart the worker and the waiting alerts go out.
- An alert can arrive twice when a send is cut off after ntfy accepted it.

Enable `charge.dispute.created` and `charge.dispute.closed` on the
[billing webhook](billing.md). Seed keeps one row per dispute and phase in
`billing_dispute_events`. The `billing_disputes` view shows the final outcome even if the
opening arrives last. It includes the charge id, the payment intent id when available and the
response deadline when Stripe gives one for an open dispute.

The view also shows how much is disputed, which can differ from the payment, the Stripe customer and
the payment date. Seed reads the customer and the date from Stripe after it stores the dispute:

- When Stripe is unreachable, limits requests or fails, the webhook answers 500 and Stripe's retry
  fills them in.
- When Stripe refuses the read, for example because a
  [restricted key](billing.md#settings) may not read charges, the dispute stays without
  them and the API logs `error: billing disputed charge could not be read` with the dispute id. Fix
  the cause, then resend the event from Stripe.
- A payment made without a Stripe customer has a date and no customer.

A dispute stored before Seed kept these details has none of them. Resending its event from Stripe
fills in the customer and the date only; look up the amount in Stripe.

## Give a paid plan free

A gift gives a group a paid plan with no subscription and no charge: for a partner, a school or a
support case. While it lasts, every plan check (limits, features, the Billing tab) reads the gift's
plan.

In the admin panel, open the group's page: it shows the active gift (its plan, reason, the operator
who gave it and its end date). The badge shows the gift's plan while it remains a group plan in
the catalog. Otherwise it shows the group's underlying plan. The "More actions" menu
offers:

- **Give the paid plan free**, to a supervisor or above, when the group has no gift and no
  subscription Stripe may still charge. Pick the plan (preselected when the catalog has one paid
  plan), say why, and optionally choose an end date: the gift stops when that day starts in your
  time zone.
- **End the gift**, to any operator, after a confirmation, with an optional note.

Neither is offered on a group in the trash, to an operator who owns or belongs to the group, or
when billing is off. The public demo account can see gifts but cannot give or end them. The panel
keeps both actions hidden until it can rule out that account. The panel calls the routes below.

| Route                                   | What it does                                      | Who                  |
| --------------------------------------- | ------------------------------------------------- | -------------------- |
| `GET /admin/billing/:groupId/gift`      | Reads the group's active gift, or `null`.         | Any operator         |
| `POST /admin/billing/:groupId/gift`     | Gives a paid plan, with a reason and an end date. | Supervisor and above |
| `POST /admin/billing/:groupId/end-gift` | Ends the active gift now, with an optional note.  | Any operator         |

- A gift needs a paid group plan from the catalog
  ([who pays for a plan](billing-plans.md#who-pays-for-a-plan)) and a reason of up to 200
  characters. The end date is optional, in the future, and at most 10 years away. Without one, the
  gift lasts until an operator ends it.
- A group with a subscription that is not cancelled gets no gift (409): Stripe may still charge it.
  Cancel the group's subscription first. A group that bought a plan gets no gift (409), since it
  would change nothing. A group with an active gift gets no second one (409): end
  the first.
- At its end date the gift stops giving the plan at once: the plan check compares the date with
  the clock.
- A daily job, `billing.gift-endings` at 03:30 UTC, does two things. It mails the group's owner
  once, at their first proven address, when the gift ends within 7 days: the plan, the end date,
  and that the group then goes back to its own plan. A gift given with less than a week left is
  warned on the next run, and a gift with no end date never is. The mail is not sent when the gift
  was ended before it ran, or while the group is in the trash. Then the job closes every gift past
  its end date and writes one "Gift reached its end date" row on the owner's trail, which the
  customer page lists as "Gift expired". A new gift given before the job ran closes the old one
  and writes the same row, so each gift gets exactly one.
- A gift whose plan leaves the catalog gives nothing, and the group's own subscription decides.
- No billing notice mail is sent while a gift is active, since the plan does not end.
- While it lasts, the group's Billing tab tells every member the plan is a gift, and until when,
  and offers no checkout, period choice or price. An owner whose group has a Stripe customer keeps
  the rows that open Stripe (card, invoices). Once the gift ends, the tab offers checkout again.
  A checkout asked for anyway, from a stale page or over the API, is refused with 409
  `GIFTED_PLAN`, and the owner's trial stays unused.
- A gift does not stop a checkout the owner already opened: the gift is checked only when the
  checkout is opened. If they then pay, the group has the gift and a subscription Stripe charges.
  The operator cancels the subscription or ends the gift. This is a known rare case, accepted.
- Both actions write the audit log, a retry with the same key acts once, a duplicate sent while the
  first try is still running is refused, and an operator who owns or belongs to the group is
  refused, as for the actions above. The write itself reads the operator's role, block and
  membership again in its transaction, so a change since the request began refuses it too.
- Giving a gift, ending one and closing one past its end date each record `group.plan.changed` in
  the outbox, by the group's owner, so every open page of the group reads the plan again. A gift
  whose end date passed reloads open pages only once the daily job or a new gift closes it.

## Who may do what in the product

- Every member sees the group's plan and its one-time purchases on the Billing tab.
- Only the owner can read the subscription status, dates, billing period, cancellation,
  founding rate and customer flags. Owners and admins also get the seat price, including its
  period and seat count, to confirm the cost of inviting a member.
- Only the owner may open a checkout, for the plan or a one-time purchase, or the Stripe customer
  portal. Another member gets 403
  `ROLE_INSUFFICIENT`, and a person outside the group gets 404.
- A group whose subscription is not cancelled cannot open a second checkout: 409
  `ALREADY_SUBSCRIBED`. That holds even when the subscription shows as Free (paused or incomplete).
  The owner changes or cancels it in the portal. So does a new subscription on a price not in the
  catalog, for a group that had none or only a cancelled one: it is stored with no plan and shows
  as Free to the group and as "Unknown plan" in the admin panel, until the price is added and its
  event resent.
- A group with a live subscription cannot be deleted: 409 `GROUP_SUBSCRIBED`. The owner cancels in
  the portal first, and the settings page says so.

## Block an owner who pays

Blocking a person leaves their subscriptions running, and a blocked owner cannot sign in to open
the Stripe customer portal. The block dialog lists the groups they own with a trial, active or
past-due subscription that is not set to cancel, so they can be charged again.

1. Open a group's billing page from the dialog. After the block, follow the billing link on the
   group's page (from the person's Groups tab), or find it in **Billing** with the status filter
   set to **All**: the default, paying, leaves out trials and groups with no payment yet.
2. Review its plan, dates and last payment.
3. Choose **Cancel subscription**, then **At the end of the period** (any operator) or **Now**
   (supervisor and above). An operator who owns or belongs to the group is refused.

Unblocking does not undo a cancellation. **Undo the cancellation** takes back one that still waits
for the period's end.

## Transfer of ownership

A Stripe customer holds the card, name, address and invoices of the owner who checked out. Stripe
cannot move a subscription to another customer. So a transfer never gives the new owner the old
owner's customer, and never charges the old owner's card again without their say:

1. **The subscription is cancelled at the end of its paid period.** The transfer goes through and
   queues the worker's job `billing.handover-cancel` for every subscription that has not ended,
   which asks Stripe for the cancel and retries with backoff while Stripe fails; Stripe's webhook
   then records it. One the app has as ending already is asked for too, in case the owner turned its
   renewal back on in the portal just before the transfer. A subscription with an end date after its
   current period still renews before that date, so the new owner can check out only once it is
   cancelled at its period's end. If the worker gives up or logs an error
   saying the subscription was not cancelled, check the payer in Stripe. If the old owner still
   pays, cancel that subscription by hand at its period's end. The Jobs module refuses to cancel a
   waiting run of this job.
2. **The old customer is handed over for good.** The app opens no portal for it, for the new owner
   or the old one. No later event of that customer takes the group back.
3. **The group keeps its plan until the paid period ends.** Nothing is charged, and no seats change.
   Its mails, such as "plan ending", go to the old owner who pays for it. The group's page says the
   old owner pays, naming them by name and email (or saying their account is deleted), and, once
   the subscription is cancelled, says whose it was. It refuses to undo the cancellation, which
   would charge their card again.
4. **The new owner checks out with a customer of their own.** Their trial lasts until the old plan
   ends, rounded up to whole days, and always asks for a card. The two subscriptions never bill the
   same days. Once the old plan has ended, the new owner's checkout has no trial.
5. **A checkout the old owner left open and paid after the transfer is cancelled and refunded.** The
   checkout's reference names who opened it, so the webhook refuses the subscription, hands its
   customer over like the old one, and queues the job that
   [cancels and refunds a duplicate](billing-lifecycle.md#checkout-and-webhooks). The log says
   `billing refused a paying subscription; the worker cancels and refunds it`. The same happens to a
   checkout paid with a customer already handed over, even if the group came back to its payer
   since. A trial the refunded checkout used is not given back.

For a subscribed group, the transfer dialog tells the owner when their subscription ends and
that the new owner chooses a plan.

## Rejected signatures

The API logs `billing webhook signature rejected` at error level and returns 400 without
applying the event.
Check Stripe's delivery history for `/api/webhooks/billing`. If Stripe shows a matching failure,
check that `STRIPE_WEBHOOK_SECRET` matches that endpoint's signing secret in the right mode.
Before replaying a payment, check for a change of owner or a second subscription. Seed can
[cancel and refund a duplicate](billing-lifecycle.md#checkout-and-webhooks).
After correcting the configuration,
[resend the missed events](https://docs.stripe.com/webhooks#manual-retries) oldest first.
Use the Stripe Dashboard for events up to 15 days old or the Stripe CLI for up to
30 days. A repeated event id changes nothing. Confirm a 200 response and verify the customer's
plan in the admin panel.

## Nightly subscription refresh

The worker runs `billing.subscription-refresh` every day at 04:15 UTC on the bulk lane
([jobs.md](jobs.md#lanes)). It reads every stored group and personal subscription whose status is
not cancelled from the provider in batches, without writing to `billing_events` or rewriting rows
that already match the provider. Billing off, a provider without `readSubscription`, and cancelled
rows cause no reads.

- **What it recovers:** missed cancellations (putting the group or person back on Free and
  unblocking checkout) and missed status, plan, period, seat-count, trial, customer or
  cancellation-flag updates for stored subscriptions, including handed-over group subscriptions
  running out their period. Changes run through the same transaction rules as a webhook, so
  ordering, ownership checks, notices, `group.plan.changed` and duplicate protections still hold.
  A read timestamp is taken before calling the provider, so a newer webhook arriving during the read
  still wins. One failed read logs a warning with the subscription id, leaves that plan intact, and
  continues with the rest.
- **What it cannot recover:** a subscription whose initial creation event was never stored, or
  non-subscription events such as invoice receipts (`billing_invoices`), one-time purchases and
  disputes. [Resend those events](https://docs.stripe.com/webhooks#manual-retries) from Stripe as
  described above.

## Fix it in the Stripe dashboard

The app cannot reach these cases. Fix each one in the Stripe dashboard:

- **A paying subscription nothing cancels.** The log says
  `billing refused a paying subscription that nothing cancels; cancel it in Stripe`, with the
  subscription's id. Someone pays for a subscription their group or account does not use. Usually an
  old owner turned the renewal back on after the new owner's subscription replaced theirs, or a
  replaced subscription is past due. Compare it with the one the customer page shows, then cancel it
  in Stripe, and refund its last payment if it paid for nothing.
- **A refund job the worker gave up on.** Two checkouts opened side by side can both be paid, and an
  old owner's can be paid after a transfer. The app cancels and refunds the extra one itself; when
  its job `billing.duplicate-subscription` failed for good, cancel and refund it by hand.
- **A checkout opened before the reference named its payer.** Checkouts opened before this version
  was deployed carry the group's id only. If the group was transferred before one was paid, the app
  cannot tell whose it is: a group with no subscription takes it, and its new owner can open the old
  owner's portal. Stripe closes an open checkout after 24 hours, so after the deploy look at the
  groups transferred that day.
- **A subscription for a deleted group.** The worker cancels a new subscription reported after
  deletion and refunds its latest payment if there is one. A subscription already on the group
  still receives updates. If it renews or an older installation stored a late subscription,
  the purge keeps the group and the worker logs it. Cancel that subscription in Stripe so the
  next purge can remove the group.
- **A renewal after a transfer.** The old owner renewed outside the app. The group keeps the
  subscription, and the new owner's checkout answers 409 `ALREADY_SUBSCRIBED`. Cancel it.

## Known limits

- The handover trial carries over the old plan's remaining days whatever plan the new owner picks.
- Until the old subscription ends, the new owner cannot delete the group (409 `GROUP_SUBSCRIBED`).
  The refusal tells them to cancel in the portal, which they cannot open.
- After a transfer, the new owner's trial notice says the trial ends three days before the old
  plan would have.
- The old owner can no longer see past invoices through the app. Rely on emailed receipts only
  if you have [verified delivery](billing.md#verify-receipts-and-invoice-history) and Stripe
  has that owner's email address for the payment.
- One worker drains the outbox, so a group's seat syncs run one after another. With two workers, an
  older count could reach Stripe last, and only a later webhook would correct it.

## Next

- [Trials, failed payments and cancelling](billing-lifecycle.md).
- [Set up billing](billing.md).
