# Set up billing

This page takes your product from no billing to paid plans through Stripe, first in test mode,
then live.

Each group has one subscription, paid by the group's owner. A group without a paid subscription is
on the Free plan. A person can also hold one subscription of their own, a
[personal plan](#personal-plans). Stripe owns the money and the subscription. The app keeps only
what Stripe's webhooks report and never decides a plan on its own. For a subscription event, the
webhook reads the subscription again from Stripe for the current plan and status. The event's own
status tells the app whether the subscription was active or past due at the time of the event.
A failed read answers 500, and Stripe sends the event again.

**You need:**

- A Stripe account.
- The [Stripe CLI](https://docs.stripe.com/stripe-cli), to receive webhooks on your machine.
- Seed running locally ([development.md](development.md)).

The billing guides:

- This page: settings, test mode, going live, the development provider.
- [Plans and limits](billing-plans.md): the plans, per-member pricing, and what each plan allows.
- [Trials, failed payments and cancelling](billing-lifecycle.md): what happens to a subscription
  over time, and the mails the owner gets.
- [Billing for operators](billing-operator.md): the admin panel's Billing pages, transfers of
  ownership, and what to fix in the Stripe dashboard.

## Settings

Set these in `infra/envs/.env` (development) or `infra/envs/.env.prod` (the server). Compose passes
them to the API and the worker.

| Variable                           | What it does                                                                                      | Default                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------- |
| `BILLING_PROVIDER`                 | `stripe`, `off` or `fake` (development only).                                                     | `off`; `fake` with `ENV=dev` |
| `STRIPE_SECRET_KEY`                | Stripe's secret key. `sk_test_…` in test mode.                                                    | none                         |
| `STRIPE_WEBHOOK_SECRET`            | The signing secret of the webhook endpoint, `whsec_…`.                                            | none                         |
| `STRIPE_PRICE_PRO`                 | The id of the Pro plan's price in Stripe, `price_…`.                                              | none                         |
| `STRIPE_PRICE_PRO_YEARLY`          | Pro's yearly price id; only when Pro has a `yearlyAmount`.                                        | none                         |
| `STRIPE_PRICE_PRO_FOUNDING`        | Founding monthly price id ([founding rate](#sell-a-founding-rate)).                               | none                         |
| `STRIPE_PRICE_PRO_FOUNDING_YEARLY` | Founding yearly price id; only with a yearly founding amount.                                     | none                         |
| `BILLING_GRACE_DAYS`               | Days a group keeps its plan after a failed payment. 0 to 90.                                      | `7`                          |
| `BILLING_TRIAL_REQUIRES_CARD`      | `true` or `false`: whether a trial's checkout asks for a card.                                    | `true`                       |
| `BILLING_PROMOTION_CODES`          | `true` or `false`: whether checkout takes a [promotion code](#promotion-codes).                   | `false`                      |
| `BILLING_TAX`                      | `true` or `false`: whether checkout collects [tax with Stripe Tax](#tax-eu-and-uk-vat).           | `false`                      |
| `BILLING_REFERRALS`                | `true` or `false`: whether owners get a [referral link](#referrals) and each group gets a credit. | `false`                      |
| `STRIPE_PRICE_CREDITS`             | The price id of the [one-time](#one-time-purchases) `credits` product.                            | none                         |
| `BILLING_MANAGED_PAYMENTS`         | `true` or `false`: whether Stripe sells as [merchant of record](#managed-payments).               | `false`                      |

What each provider does:

| `BILLING_PROVIDER` | What runs                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `off`              | No billing. Every group shows as Free, with no caps. Checkout and the webhook answer 404. |
| `stripe`           | Stripe, with the three `STRIPE_*` keys.                                                   |
| `fake`             | The development provider ([below](#the-development-provider)). Refused in production.     |

The API refuses to start on a bad value, and names what is wrong:

- With `stripe`, the API needs all three Stripe keys. A restricted key must be allowed to read
  charges, or [a dispute](billing-operator.md#chargebacks) is stored without its customer and
  payment date.
- The worker needs `STRIPE_SECRET_KEY` and `STRIPE_PRICE_PRO`, to change seat counts. It verifies no
  webhook, so it never receives `STRIPE_WEBHOOK_SECRET`.
- `BILLING_GRACE_DAYS` must be a whole number from 0 to 90, and `BILLING_TRIAL_REQUIRES_CARD`,
  `BILLING_PROMOTION_CODES`, `BILLING_REFERRALS` and `BILLING_TAX` must be `true` or `false`. Unset
  or empty means the default.

`tests/compose-api-env.test.ts` checks that Compose passes every billing variable to both services,
the webhook secret to the API only.

## Set up Stripe in test mode

Test mode moves no money. Test keys start with `sk_test_`, and test cards such as
`4242 4242 4242 4242` always pay.

1. In the Stripe dashboard, switch to test mode.
2. Create a product "Pro" with a monthly price of €9.00. Copy its price id into `STRIPE_PRICE_PRO`.
3. Copy the test secret key into `STRIPE_SECRET_KEY`.
4. Forward webhooks to the local API:

   ```sh
   stripe login
   stripe listen --forward-to http://app.localhost/api/webhooks/billing \
     --events customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed,charge.refunded,charge.dispute.created,charge.dispute.closed
   ```

   The webhook takes events on the API release `@spy4x/billing` pins as `STRIPE_API_VERSION`,
   `2026-09-30.endive`, or another `.endive` one. It answers an event on another release with 500
   and logs an error naming both, so Stripe sends it again. `stripe listen` sends events on your
   account's default API version, and `--latest` sends them on the latest one instead.

5. Copy the `whsec_…` secret that `stripe listen` prints into `STRIPE_WEBHOOK_SECRET`.
6. Set `BILLING_PROVIDER=stripe`.
7. Start the stack again, so the API and the worker read the new values:

   ```sh
   deno task dev
   ```

8. Set up the customer portal once (Settings, Billing, Customer portal), or Stripe refuses to open
   it. Allow customers to cancel "at the end of the billing period", not immediately. Allow them to
   renew a cancelled subscription: that is how an owner undoes a cancellation.
9. Set failed payments to cancel the subscription: Settings, Billing, Subscriptions and emails,
   "Manage failed payments for subscriptions", then "cancel the subscription" when all retries
   fail.

Step 9 matters. A cancelled subscription lets the owner check out again; one left unpaid blocks a
new checkout with 409 `ALREADY_SUBSCRIBED`. The group drops to Free after the grace period either
way ([failed payments](billing-lifecycle.md#failed-payments)).

To test, open a group's **Billing** tab as its owner and press **Start 14-day free trial**.

## Verify receipts and invoice history

Stripe sends [payment and refund receipts](https://docs.stripe.com/receipts). Seed sends
[trial, failed payment and plan ending notices](billing-lifecycle.md#notices). Leave receipts
to Stripe so customers get only one copy.

1. In the Stripe Dashboard, open **Settings → Business → Customer emails → Payments**. Turn on
   **Successful payments** and **Refunds**. Check the business's public contact details and
   confirm Stripe has the intended recipient's email address for the payment.
2. In the [customer portal settings](https://docs.stripe.com/customer-management/configure-portal),
   check **Invoice history visible**. As a test group owner with a paid subscription invoice,
   open the portal from **Billing** and download that invoice. Stripe creates subscription
   invoices automatically. A one-time Checkout payment needs invoice creation enabled separately
   to produce an invoice.
3. In test mode, make a test payment and refund it. Send both receipts manually from the
   Dashboard to your own test inbox and check the amounts. Test payments never trigger automatic
   receipt emails, so this leaves live delivery unverified.

## Sell a yearly price

A plan sells a year too once its entry in `PLANS` has a `yearlyAmount`, in the currency's smallest
unit: `4000` is $40.00. Seed's own Pro has none, so it is sold monthly only. With a yearly price,
the Billing tab offers a Monthly/Yearly choice, `/pricing` shows both prices and the saving, and
the admin panel names each subscription's period.

1. Set `yearlyAmount` on the plan in `PLANS`.
2. In Stripe, add a yearly price to the same product. Copy its id into `STRIPE_PRICE_PRO_YEARLY`.
   With `stripe`, the API and the worker refuse to start when Pro has a yearly price and the
   variable is empty, or when the variable is set and Pro has none.
3. In the customer portal's settings, list both prices of the product, so an owner can switch
   period there. Let a switch happen at once, with proration: Stripe then charges or credits the
   difference, and the Billing tab's hint ("Stripe shows what you pay today before you confirm")
   stays true.
4. Turn on Stripe's reminder email about upcoming renewals, under Settings, Billing, Subscriptions
   and emails. A year is long enough for an owner to forget the charge.
5. Decide whether the yearly price includes tax before you sell it: a Stripe price's tax behaviour
   cannot change once the price has been used.

The period an owner picks only chooses which price the checkout opens. The plan and its period are
read from the price Stripe reports for the subscription, so a subscription is billed and stored for
what Stripe charges. A checkout for a period the plan does not sell is refused with 400
`PERIOD_NOT_OFFERED`.

A webhook for a price no plan maps to, such as a price added in Stripe but not to the settings,
never gives a group a paid plan. A canceled, incomplete or paused subscription on it applies like
any other, puts the group on Free and is not logged. A trialing, active or past-due one applies its
status like any other, so a failed payment starts the grace period and a payment that succeeds
ends it, but it changes no plan. The subscription a group holds keeps its plan. Any other one gets
none and never replaces a live subscription. A group that holds none, or only a canceled one,
stores it with no plan, shown as Free, so its owner cannot pay twice through a second checkout. For
these three statuses the API logs `billing event bills a price no plan maps to` with the event and
price ids, and keeps no record of the event. Add the price to the settings, then resend the event
from Stripe's dashboard: it applies like any other. The development provider always knows a yearly
Pro price (`price_fake_pro_yearly`, or `STRIPE_PRICE_PRO_YEARLY`), so a signed event for it is read
as yearly there.

## Promise a refund

`refundDays` on a paid plan in `PLANS` is how many days after the first payment you refund it in
full. With `refundDays: 30`, the owner reads "Changed your mind? Ask within 30 days for a full
refund." below the checkout button. Left out, as on Seed's own Pro, or 0, the tab promises nothing.

It is only a sentence: the app checks no date and never refunds an owner who asks. Set it only if
you honour it. When an owner asks, refund the group's last payment in the
[admin panel](billing-operator.md#the-admin-panels-billing-pages). The subscription keeps running,
so cancel it there too.

## Promotion codes

A launch offer, such as a founding price, is a Stripe promotion code:

1. Set `BILLING_PROMOTION_CODES=true`. Stripe's checkout page then shows a field for a code.
2. In Stripe's dashboard, open Products → Coupons and create a coupon: a percentage or an amount
   off, once, for some months or forever.
3. Add a promotion code to it, the text a customer types, with the limits you want: first-time
   customers only, a maximum number of redemptions, an expiry date.

Codes live only in Stripe: the app stores none and has no screen for them. A checkout for a plan
[sold for one payment](#a-plan-for-one-payment) takes no code, since a code for the whole price
would give the plan away for good with no payment to refund. A coupon made for the subscription
could be for any product, so also limit each coupon to its products in Stripe.

## Referrals

With `BILLING_REFERRALS=true` and billing on, the Billing tab shows a group's owner, and anyone who
may manage its billing, an "Invite a friend" link, `<web app>/r/<code>`. A person who opens it
signed out lands on sign-up; the link is kept in the browser for 30 days. Their account's first
group is then recorded as referred by the link's group, as pending, whichever way they sign up. A
code that names no live group, or a person who already has an account, records nothing, and the
sign-up goes on as usual. Guests are never referred. With billing or referrals off the app has no
`/r/<code>` route. Restart the SPA container as well as the API after changing either setting.
With both on, the website's `/pricing`, `/features` and search name the reward too, so restart the
`mpa` container as well.

The worker's hourly `billing.referral-rewards` job gives each group credit on its balance in
Stripe, which its next invoices use up before the card is charged.

- **The friend's group** gets it within about an hour of its first payment.
- **The group whose link it was** gets it 31 days after that payment, once it has paid something
  itself, however long that takes. The referral is then rewarded.

The credit is one member's monthly price of the group's own plan at that moment, capped at that
group's own first payment. A group that pays yearly gets one member's monthly price, capped the same
way. A group on the [founding rate](#sell-a-founding-rate) gets one member's founding monthly price,
also when it pays yearly, capped the same way. A zero first payment, or a payment in a different
currency than the plan, settles that side with amount `0` and no credit at Stripe (a currency
mismatch also logs a warning), and is not retried. A group on no priced plan waits until it has one.
No credit starts for a deleted group until it is restored, or for a customer whose group changed
owner. One that started before the change is still sent to the same customer, as below. The friend's
first payment stays the one that counts after its group changed owner: for the 31 days, and for a
refund, a dispute or a shared card. Deleting the friend's group does not cost the other group its
credit, unless it was deleted within a day of that payment: 30 days after a deletion the group is
removed for good, and its referral with it.

The referral is refused, and gives nothing more, when the friend's first payment was refunded (even
in part) or disputed, or when both groups' first payments came from the same card. The reason is
kept in `referrals.status_reason`: `payment_refunded`, `payment_disputed` or `same_card`. A credit
already given stays.

An operator can refuse a pending referral in the admin panel, and revoke a rewarded one, with a
reason that is kept in the same column. The job then gives neither group a new credit; one it
already sent to Stripe is still confirmed or marked failed. Nothing is taken back from a balance.

**A failed credit.** When Stripe does not confirm a credit, the job sends the same one again every
hour, which never credits twice. After 23 hours it stops: Stripe may forget a request after 24, and
sending it again could then credit twice. The worker logs the error `referral credit unconfirmed for
23 hours` once, with `referralId` and `side` (`friend` or `referrer`), and `referral_credits` holds
the customer, amount and currency with `failed_at` set. The admin panel shows the same under the
referral. To settle it, find that customer in Stripe and look at its balance transactions for
`Referral reward <referral id>`. If it is not there, add the credit by hand with that text. A
referrer's failed credit leaves the referral pending.

The admin panel lists a group's referrals, with the reason and the credits of each, on its
[billing page](billing-operator.md#the-admin-panels-billing-pages) or, if it has no subscription,
on its page in Groups.

## Tax (EU and UK VAT)

A business that sells to consumers in the EU or the UK owes VAT there from the first sale. Stripe
Tax works it out at checkout:

1. Set `BILLING_TAX=true`. Checkout then turns on Stripe Tax and asks for the buyer's billing
   address, which gives their country, and lets a business enter its tax ID. A returning customer's
   address and name are saved to their Stripe customer.
2. In Stripe's dashboard, turn on Stripe Tax and add your head office address.
3. Set the default tax behaviour to inclusive, and each price's tax behaviour to inclusive too, so
   the plan's price is the price paid. A price's tax behaviour cannot change once the price has
   been used.
4. Register for VAT where you sell: the EU's non-Union One Stop Shop scheme for EU consumers and UK
   VAT for UK ones. Add each registration in Stripe Tax. Stripe calculates tax only where a
   registration exists. Registering and filing returns are yours, not Stripe's or Seed's.

Stripe's hosted invoices and receipts then show the tax amount and rate. Stripe Tax charges a fee
of about 0.5% per transaction: see Stripe's pricing page.

The website's `/pricing` says that prices include VAT and sales tax where they apply. With tax on
and inclusive prices that is exact; with tax off nothing is added, so the price shown is still the
price paid.

## One-time purchases

Besides its subscription, a group can buy a product once, such as a pack of credits. The products
are in `PRODUCTS` (`libs/domain/billing/products.ts`), each with its id, amount and currency; Seed
ships one sample, `credits`. A group on a paid plan or a gift may buy too. A product can also
[sell a plan for one payment](#a-plan-for-one-payment).

The group's **Billing** tab shows its owner every product that has a price id, with a **Buy** button
that opens Stripe's checkout for one of it. Every member sees what the group has bought, the newest
20 purchases first. The API takes a quantity from 1 to 100: the owner sends
`POST /api/groups/<id>/billing/purchase` with the product id and the quantity, and gets Stripe's
checkout page. On return, the owner sees how long confirmation can take. Once a purchase newer
than the one in the return address appears, a message points to the group's history. For a return
that names a plan, the tab waits until a newer, unrefunded purchase grants that plan and the
group owns it as its current plan. The address alone cannot confirm a payment.
The admin panel lists the same purchases
([Billing for operators](billing-operator.md#the-admin-panels-billing-pages)). The Android and iOS
apps show no Billing tab.

1. In Stripe's dashboard, create a product with a one-time price. Copy its price id into
   `STRIPE_PRICE_CREDITS`. Without it the product is not shown and cannot be bought.
2. The price must be the amount and currency in `PRODUCTS`, tax included: the Billing tab shows the
   amount from `PRODUCTS`, and Stripe charges its own price.
3. Add the events `checkout.session.completed`, `checkout.session.async_payment_succeeded` and
   `charge.refunded` to `stripe listen --events` and to the webhook endpoint.

Consumer law on withdrawing from a purchase, and your terms of sale, are yours as the seller to
meet: Seed's checkout asks the buyer for no consent.

The webhook records each paid checkout once, in `billing_purchases`, for the group the checkout
named. A second event about the same checkout, such as a delayed payment reported as completed and
then as paid, records nothing more. A purchase that names no group of this app is logged as a
warning and not recorded. With the row, the webhook records `group.purchase.recorded` in the outbox,
so every open page of the group shows the purchase without a reload. The purchase never changes the
group's Stripe customer. Unless its product [sells a plan](#a-plan-for-one-payment), what it gives
the group is the product's to decide: Seed only records it.

A full refund made in Stripe (`charge.refunded`) is stored in `billing_refunds` under the payment's
id, and the purchase shows as refunded. A partial refund changes nothing. Stripe does not order its
deliveries, so a refund may arrive before its purchase: the purchase then lands already refunded.
Every full refund of the account is stored, whether or not a purchase has its payment id.

## A plan for one payment

A product with `grantsPlan` sells a group plan for one payment, with no renewal.

**Who owns the plan.** A group owns it while it has a purchase of such a product that was not
refunded in full. The product is looked up in the whole catalog, not only among those on sale, so
**never remove a product someone bought**: its buyers would lose the plan. A bought product the
catalog no longer names grants nothing, and is logged. A group is on the highest-ranked of the plan
it owns, the plan it is given and the plan it subscribes to; on a tie the owned plan is the reason
shown. The plan belongs to the group, so a transfer of ownership keeps it.

**What ends it.** Only a full refund. A chargeback (a dispute the buyer opens with their bank) does
not end an owned plan. [Handle the dispute in Stripe](billing-operator.md#chargebacks), which also
says how to get an alert.

**Add one.** Add the product to `PRODUCTS`, its price variable to the settings, and its price id
in `productRefs` (`libs/server/billing/setup.ts`), as `credits` does. Name it in the message
catalog and in `PRODUCT_NAMES` (`libs/ui/billing/purchase-list.tsx`); without a name it reads as
the plan it sells.

**Sell it for a time.** `availableFrom` is the first moment the product can be bought and
`availableUntil` the first moment it cannot, both UTC. The server decides with its own clock. A
Stripe checkout page opened before the end can still be paid for up to 24 hours, and that purchase
counts. For a launch price, give the first product an `availableUntil` and a second product with the
same `grantsPlan` that `availableFrom`: the offer then reads "€99 until 10 January 2027 (UTC), then
€149.", with the last day a buyer can buy. Two products that sell one plan at the same moment stop
the API and the worker from starting.

**What happens around it.**

- The offer is shown to the group's owner only, and not for a plan the group owns, is given or
  outranks. It states the plan's [refund](#promise-a-refund) days when it has them. Checkout for
  such a product is refused with 409: `PLAN_OWNED` for an owned plan, `GIFTED_PLAN` for a given
  one and `ALREADY_SUBSCRIBED` for one below the subscription's. A product outside its dates is
  refused with 409 `PRODUCT_NOT_ON_SALE`, and a quantity above one with 400 `SINGLE_PURCHASE`. An
  owner of a plan cannot subscribe to it or a lower one either (`PLAN_OWNED`); a higher one they
  can, and it is billed per member as for anyone.
- A group that subscribes when it buys has its subscription set to cancel at the end of its paid
  period, by the worker's job `billing.owned-plan-cancel`, which retries while Stripe fails. When
  the job has given up after a long outage, the nightly cleanup queues it again. A subscription that
  already ends is left alone. Turned back on in the portal, it is set to cancel again. A refund
  after that leaves the cancellation in place; the owner can subscribe again.
- A new subscription paid for a group that already owns its plan is cancelled and refunded as a
  [duplicate](billing-lifecycle.md#checkout-and-webhooks).
- Two payments for one plan (two tabs, or an old and a new owner) are both recorded. The admin
  purchases list marks the later unrefunded purchase with a note to refund it in Stripe, and clears
  the mark once either payment is refunded in full. The log also says
  `billing plan was bought twice; refund this payment in Stripe`. While one unrefunded purchase
  remains, the group keeps the plan.
- A group that owns its plan gets no renewal, trial or failed-payment mail that no longer applies.

## Personal plans

A plan with `subject: PlanSubject.User` is paid by a person for themselves, not for a group. Seed
ships none, and [some parts are missing](billing-plans.md#who-pays-for-a-plan) before a product
should sell one. To try one, add it to `PLANS` and give it a price variable, as
[Add a plan](billing-plans.md#add-a-plan) says; `planRefs` lists only Pro's prices.

- `POST /api/billing/personal/checkout` takes `planId` and an optional `period`, and answers
  Stripe's checkout page. `POST /api/billing/personal/portal` answers Stripe's portal, where the
  person changes their card or cancels. Both act for the signed-in person only: no field names
  anyone else. A [guest](guests.md) cannot check out.
- Checkout is refused with `UNKNOWN_PLAN` for the free plan or a group's plan, with
  `PERIOD_NOT_OFFERED` for a period without a price, and with `PERSONAL_PLAN_EXISTS` while the
  person holds a subscription that is not cancelled. The portal is refused with
  `PERSONAL_PLAN_MISSING` for a person with no Stripe customer.
- The person's one [trial](billing-lifecycle.md#trials) counts for their groups and their own plan
  together. A person who already is a Stripe customer for a personal plan gets none.
- Stripe returns the browser to `/profile/billing`. That section does not exist yet, so the app
  shows the profile page.

The checkout sends Stripe the reference `user:<user id>`; a group's starts with the group's
id. The webhook reads it on every event and stores the subscription in `user_subscriptions` and the
customer in `user_billing_customers`, never in a group's tables. An event without a usable reference
goes to the group or person whose Stripe customer it names. The
[webhook's rules](billing-lifecycle.md#checkout-and-webhooks) hold for a person as for a group: a
repeated event changes nothing. An older event cannot roll back the same subscription. A new
trial or payment on a known price can take over even if it predates the old subscription's
cancellation or failed payment. A second subscription paid side by side is cancelled and refunded,
recorded in
`billing_duplicate_subscriptions` with `user_id`.

## Managed Payments

With Stripe Managed Payments, Stripe sells as the merchant of record: it calculates, collects and
files the tax. Set `BILLING_MANAGED_PAYMENTS=true` to use it
for every checkout, subscriptions and one-time purchases alike.

- Stripe must approve your account for Managed Payments first. Without approval, Stripe refuses
  every checkout.
- It replaces `BILLING_TAX`: with Managed Payments on, checkout does not turn on Stripe Tax or ask
  for the billing address and tax ID, whatever `BILLING_TAX` says.
- Each price's tax behaviour must be inclusive for the website's price to be the price paid. Stripe
  adds tax on top of a price that is exclusive, and by default of one with no tax behaviour set. Set
  it as step 3 of [Tax](#tax-eu-and-uk-vat) says, before you sell. A used price that is exclusive
  needs a new price in its place.
- `BILLING_MANAGED_PAYMENTS` must be `true` or `false`. Unset or empty means `false`; any other
  value stops the API from starting.

## Go live

1. In the Stripe dashboard, in live mode, create the same product and price, and set up the
   portal and failed payments as in steps 8 and 9 above.
   Recheck the live [receipt and portal settings](#verify-receipts-and-invoice-history).
   Keep payment and refund email delivery marked unverified until you have evidence of each
   from normal live activity. Never make a live charge or refund to test delivery.
2. Add the webhook endpoint `https://<DOMAIN>/api/webhooks/billing` on the API release
   `2026-09-30.endive` (step 4 above says why), with these ten events:
   `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`,
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`,
   `charge.dispute.created` and `charge.dispute.closed`.
   Without the two checkout events, a paid one-time purchase is never recorded; without
   `charge.refunded`, a refunded one still counts. The dashboard creates an endpoint on the latest
   release only; for another one, create the endpoint with the API and set its `api_version`.
3. In `infra/envs/.env.prod`, set `BILLING_PROVIDER=stripe`, the live secret key, the endpoint's
   signing secret and the live price id.
4. Deploy:

   ```sh
   deno task deploy
   ```

Keys live in the environment only. The tracked `infra/envs/.env.example` holds empty placeholders.

## The development provider

With `ENV=dev` and no `BILLING_PROVIDER`, the API runs a provider that calls no network:

- A checkout sends the browser straight back, as if paid. The plan changes, and a one-time purchase
  is listed, only when a webhook arrives.
- The portal sends the browser back to the group's Billing tab.
- Webhooks are verified exactly as Stripe's are, with the public secret
  `whsec_template_development_only`. The Pro price is `price_fake_pro`, unless `STRIPE_PRICE_PRO`
  is set.
- A subscription read answers the subscription of the newest webhook seen for it, as Stripe would,
  and an active Pro one for a subscription no webhook named.

**Never expose such a server to the internet.** Anyone can sign a webhook with that public secret.
Production refuses the development provider, so the secret cannot sign a real event.

The e2e tests drive an upgrade and a one-time purchase this way. They post a recorded
`customer.subscription.created` or `checkout.session.completed`, signed with that secret, to the
webhook (`e2e/fixtures/billing.ts`).

## Next

- [Plans and limits](billing-plans.md): change the price or add a plan.
- [Trials, failed payments and cancelling](billing-lifecycle.md).
- [Billing for operators](billing-operator.md).

## Sell a founding rate

A cheaper price for the first paying groups, with a true count of the places left. Only Pro can
have one.

1. In `libs/domain/billing/plans.ts`, give Pro `founding`: `places`, `amount` below the regular
   one, and `yearlyAmount`, set exactly when Pro has a yearly price:
   `founding: { places: 100, amount: 300, yearlyAmount: 3000 }`.
2. In Stripe, add the two prices to Pro's product, with the same tax behaviour as the regular ones.
   Copy their ids into `STRIPE_PRICE_PRO_FOUNDING` and `STRIPE_PRICE_PRO_FOUNDING_YEARLY`.
3. **Keep the founding prices out of the Stripe customer portal**: anyone who sees them there could
   switch to them. A subscriber who switches period in the portal moves to a regular price and
   loses the rate.

**What a buyer sees.** Setting `founding` and its price settings turns the screens on; there is
no other switch. While a place is left:

- Billing names the plan and shows the group's owner the founding price with the regular one
  labelled and struck, the places left, what is taken today and at each renewal, and that
  cancelling or changing the billing period loses the price for good.
- `/features` shows the same on its plan cards. The website reads the count once while rendering,
  and `/pricing` adds the question "What is the founding price?". Search descriptions and
  structured data keep the regular prices.
- A checkout that finds the last place gone charges nothing. Billing says so, shows the regular
  price and waits for the owner to press again.

**Say it in your terms before you turn it on.** Name the two founding prices and how many groups
get them, that a group keeps its price while it stays subscribed on the same billing period, and
that it loses the price for good when the subscription ends or it switches between monthly and
yearly. If your terms let you raise prices with notice, say whether that covers founding groups.

A founding member sees their own price with the regular one struck. The switch and cancel rows say
that the price is lost for good. Members who do not own the group, the native apps and a deployment
with billing off show nothing of the offer. With no place left, or when the website cannot read the
count within 300 ms, the regular prices show with no mention of it.

A checkout holds a place for 40 minutes. The worker's job `billing.founding-releases` frees a
place nobody paid for. A place whose subscription was ever active stays used for good: **the count
never goes back up for a group that left**, and that group pays the regular price if it returns.
A trial that ends unpaid frees its place.

To stop selling early, lower `places` to the number taken plus the number held by open checkouts,
never below it: pages and terms that name the number then stay true. **Keep the `founding` object
and both price settings while anyone pays the rate**, or their price maps to no plan.

`GET /api/billing/offers` answers each rate's `places` and `remaining` without a session. The
billing figures of the admin API list each rate's taken, reserved and remaining places.
