# Plans and limits

This page shows how to change a plan, add one, or add a new limit that a plan sells.

**You need:** billing set up ([Set up billing](billing.md)).

## The plans

The catalog is `PLANS` in `libs/domain/billing/plans.ts`:

| Plan id | Name | Price                    | Yearly price | Trial   | Stripe price       |
| ------- | ---- | ------------------------ | ------------ | ------- | ------------------ |
| `free`  | Free | 0                        | none         | none    | none               |
| `pro`   | Pro  | €9.00 per member a month | none         | 14 days | `STRIPE_PRICE_PRO` |

A plan with a `yearlyAmount` is sold a year at a time too
([yearly price](billing.md#sell-a-yearly-price)).

A group is on a paid plan while its subscription is trialing or active. It also keeps the plan for
a grace period after a failed payment ([failed payments](billing-lifecycle.md#failed-payments)).
A canceled, incomplete or paused subscription puts the group back on Free, whatever price it bills.
A subscription on a price not in the catalog never gets a paid plan
([unknown prices](billing.md#sell-a-yearly-price)). A group that already has the plan keeps it, and
its failed and recovered payments count as on any other price. When you replace a plan's Stripe
price, keep the old one in the settings while subscriptions still bill it, so their events apply in
full.

## Add a plan

1. Add the plan to `PLANS`: its `amount` in cents, its `yearlyAmount` (or `null` for monthly only),
   `trialDays`, `perSeat` and `entitlements`.
2. Map it to its Stripe price in `planRefs` and `readBillingSetup`
   (`libs/server/billing/setup.ts`), with a new price variable.
3. Add the variable to `infra/envs/.env.example`.
4. Pass it to the `api` and `worker` services in `infra/compose/compose.shared.yml`.
5. Create the price in Stripe and set the variable.

## Who pays for a plan

A plan's `subject` says who pays for it, and so whom it lifts:

- `PlanSubject.Group`, the default when `subject` is left out: the group pays, through its owner,
  and the plan lifts that group. Free and Pro are group plans, and the free plan must stay one.
- `PlanSubject.User`: a person pays, and the plan is theirs. It has a
  [checkout of its own](billing.md#personal-plans), and a group cannot buy it. A group
  checkout for it is refused with `UNKNOWN_PLAN`, an operator cannot give it to a group, the pricing
  page does not list it, and a group whose subscription or gift names it is on Free. A plan a person
  pays for is never per member: a test fails for any plan in `PLANS` that is both.

A personal plan blocks both the request to delete an account and permanent deletion after the
waiting period. Cancel the plan first. If it runs until the end of the period, the API shows the
end date when known. Deletion can proceed once the provider reports the plan as cancelled.

Do not sell a plan a person pays for yet. The API takes the payment and stores the plan, but these
parts are missing:

- API checks (commands, invitations, attachments and admin file caps) and background writes
  (imports and starter data) read the group's own plan and its current owner's live personal plan
  through `groupPlans`, and the group billing read, usage counts, warnings and the invitation role
  picker combine both through `toGroupBilling` and `livePersonalPlanId`, while group payment
  identity (Free group caps, stored Free import caps, restoring a Free group and per-member billing)
  keeps using only the group's own plan. The billing read returns `ownerPlanId` only when the
  owner's live personal plan raises at least one allowance, and exposes no personal payment details.
- No screen offers it or shows it ([#2247](https://github.com/spy4x/seed/issues/2247)).
- The person gets no mail about their trial, a failed payment or a cancellation
  ([#3117](https://github.com/spy4x/seed/issues/3117)).

A household plan, one price for the whole family, stays a group plan: set `perSeat: false` and cap
the family with `maxMembers`, such as 6. It needs no `subject`.

## Replace the catalog in a product

A product sells its own plans: edit `PLANS` and its price variables, as above, and Seed's tests keep
passing. Most of them use a fixed catalog instead of `PLANS`:

- Unit and integration tests run on a fixed catalog of their own, `TEST_PLANS` in
  `libs/domain/billing/test-plans.ts`, a copy of Seed's Free and Pro. A function that reads the
  catalog takes it as its last parameter, `PLANS` by default, and the tests pass `TEST_PLANS`.
  Production code never imports that file; `tests/test-catalog-boundary.test.ts` fails if it does.
  A test of code that takes no catalog, such as a toast that names the plan, reads the expected name
  from `PLANS` with `findPlan`.
  The worker's billing jobs take the catalog as `JobDeps.plans`.
- A test spells out only the caps it is about: `testLimits` in the same file fills in every other
  limit key, and `testUsage` gives the entitlement gate a count for every key that fails the test if
  read. A limit key the product adds needs no edit in Seed's tests, and the test plans give it no
  cap.
- The website's tests and the demo seed's test read `PLANS` itself: they check what the site and the
  demo show.
- The browser tests read what the running stack answers: the trial from `GET /api/billing/trial`,
  the note cap from the API's refusal and the seat price from the group's billing. When the free
  plan allows nothing (the development route `GET /api/test/free-plan` says so), the fixtures put
  every new group on the paid plan through the development provider's webhook, so the specs run on
  any catalog: the sign-up fixture (`e2e/fixtures/sign-up.ts`) pays for the group sign-up made,
  `createGroup` (`e2e/fixtures/groups.ts`) for a group made on its page, and a spec that creates a
  group through the API calls `payForGroup` after it. A spec about the free plan itself opts out
  with `{ keepFree: true }`, as `e2e/plan-limits.e2e.ts` and `e2e/billing.e2e.ts` do. In that mode:
  - sign-up waits for the worker to finish the starter data first (`POST /api/test/starter-data`),
    so a new account has no welcome note, every run the same;
  - a paid group bills per seat, so a spec that invites through the API sends
    `acceptSeatPrice: true`;
  - an imported group starts on the free plan: it opens and reads, and a spec pays for it before
    adding to it.

Keep the ids `free` and `pro` (`FREE_PLAN_ID` and `PRO_PLAN_ID`): the code names the free plan and
the development provider maps its prices to `pro`. To rename the paid plan, change its `name`.

Sign-up tells people they start on the free plan. A product that starts them otherwise
[replaces that sentence](start-a-product.md#seeds-own-pages-and-copy).

A plan can also be sold for one payment, through a product:
[A plan for one payment](billing.md#a-plan-for-one-payment).

## Per-member pricing

Pro is billed per member (`perSeat` on the plan). The subscription's quantity is the group's member
count, the owner included. That is the same count `maxMembers` caps. A pending invitation reserves
no seat; accepting it does.

- **Checkout** asks Stripe for one seat per member at that moment.
- **A member joins, leaves or is removed.** The change is saved first. The worker then queues a seat
  sync in the outbox, which asks Stripe for the new quantity when it differs from the stored one.
- **Stripe prorates.** By its default, the rest of the period is added to, or credited on, the next
  invoice. Nothing is charged at once, and the app computes no money.
- **Stripe is down.** The member is added all the same. The outbox retries the sync with backoff
  and a fresh idempotency key each time so Stripe won’t replay a cached 500. Each attempt sets
  the total to the current member count, so a repeated update adds no extra seats.
- **The webhook** stores the quantity Stripe reports. When it differs from the member count, it
  queues a seat sync in the same transaction.
- **The nightly cleanup** queues a seat sync for every group whose stored quantity differs from its
  count. That catches a sync the outbox gave up on, and a count that moved without a group change,
  such as a deleted account.

**The inviter confirms the price.** In a group billed per member, the invitation form shows what one
more member adds to the bill, with a box to accept it. A create without `acceptSeatPrice: true` is
refused with `SEAT_PRICE_NOT_ACCEPTED`, so the rule holds without JavaScript too. Only the owner and
admins create invitations, so nobody else learns about the bill.

An invitation created before its group moved to per-member billing carries no price confirmation.
Accepting it still adds a seat.

## What each plan allows

A plan's `entitlements` hold feature flags and numeric limits. No handler names a plan: a command
says what it needs, and the plan answers.

| Key              | Free    | Pro    | Checked when                                                                                           |
| ---------------- | ------- | ------ | ------------------------------------------------------------------------------------------------------ |
| `memberRoles`    | no      | yes    | A member is promoted (`GroupMemberRoleCommand`)                                                        |
| `maxNotes`       | 10      | no cap | A note is created, or notes move into the group                                                        |
| `maxMembers`     | 3       | 50     | An invitation is created or accepted                                                                   |
| `maxAttachments` | 100     | no cap | An attachment is signed or confirmed, or notes carrying files move into the group: files of every kind |
| `storageBytes`   | 200 MiB | 10 GiB | The same: the bytes of those files                                                                     |

When the caller supplies the owner's live personal plan id as the fourth argument to
`entitlementsOf` and `attachmentRulesOf`, the group gets each feature either plan includes and the
higher of each limit, file size and file count per record. An uncapped limit on either plan wins.
An unknown or group plan id for the owner adds nothing. The group's own plan stays the same.
With billing off both ids are ignored, all features are available and only Free's file rules apply.

A limit of `null` means no cap. Each plan also has `attachments` rules for one file and one record
(`maxFileBytes` 2 MiB, `maxPerRecord` 10 on both plans). They are not sold by a plan, so they hold
with billing off too ([Limits](attachments-and-pictures.md#limits)).

**Only a promotion is a paid feature.** Any plan may give a member a lower role or remove them. A
group back on Free can still demote an admin it made on Pro.

**Downgrade deletes nothing.** Everything over a cap stays readable, editable and deletable. Only a
write that adds to the count is refused, until the group is under the cap or upgrades.

**The group page shows the member cap.** Its header counts members against `maxMembers` ("49 of 50
members", or "5 of 3 members" after a downgrade). Without a cap, with billing off or while the plan
cannot be read, it shows the count alone.

**A cap of 0 leaves the action out.** In the SPA, a group whose plan has `maxNotes` 0 gets no New
note (no header button, no `n`, no button in the empty list, no first step to write a note, no row
in the palette), no Import notes in the page menu or the palette, no Duplicate for an open note, and
no Restore or Undo for a deleted one; its tags stay. The owner gets "Choose a plan" in the empty
list instead, unless the app sells nothing or the owner is a guest. `maxMembers` 1 drops the first
step to invite someone, and `maxAttachments` or `storageBytes` 0 drops Attach files, Retry on a
failed upload and the palette's Attach; files already on a note stay listed and removable
(`planRefusalsOf`, `usePlanRefusals`). The group's billing is read only when the catalog has such a
cap; until it is read, or when the read fails, every action shows and the server still refuses. A
lifting `ownerPlanId` removes the corresponding refusal. The overview decides on its own: it leaves
New note out of an empty group only for an owner who has yet to choose a first plan
(`needsFirstPlan`, which is also `false` when `ownerPlanId` is set).

**A free plan that allows nothing.** When every cap of the free plan is 0, a product's own caps
included, except `maxMembers`, which may be 1 (`freePlanAllowsNothing`), a person's own group is of
no use until they pay. So while billing is on, someone who signs up from an invitation link joins
its group and gets no "Personal" group; no referral is recorded either, since a referral belongs to
that group. Anyone else who signs up still gets one. On an open server so does a person whose
invitation is refused; with `SIGN_UP=invite` a refused invitation makes no account
([who may sign up](deploy.md#who-may-sign-up)).

An import from a file always makes a new group on Free, so there the caps would refuse every file,
a paying owner's own export included. Instead the import skips the plan's caps on the file's rows
(`importLimitsOf` in `libs/domain/billing/plans.ts`), and the group arrives like one that stopped
paying: it can be read, edited and exported, and adding anything asks for the plan. Unlike a
lapsed group, it never had a subscription, so `needsFirstPlan` holds for its owner. The caps on
uploaded files (`maxAttachments`, `storageBytes`) still hold, as do the file's size limit
and the limits on free groups and stored imports per person. A free plan with any cap above 0
refuses a file over its caps, and the import page names the cap.

The file's size limit is `GROUP_IMPORT_MAX_BYTES` (5 MiB) where large imports are off. They are on
when `LARGE_IMPORTS=true`, off when `false`, and by default on only with billing and the demo off. A
large file arrives in 1 MiB parts (`/api/groups/import/uploads`). Postgres keeps the parts until
import and saves the preview and result for retries. Nightly cleanup removes uploads and results
after a day of inactivity. The server reads the file as a stream. One value, such as a note, takes
at most 5 MiB. One person stages one file, and each API process reads one at a time. The same
setting lets an import into a group take a file in parts
([imports.md](imports.md#staging-files-in-parts)).

**Billing off.** With `BILLING_PROVIDER=off` nobody can pay to lift a cap, so every group gets every
feature with no cap (`UNLIMITED`). The settings page still shows the group as Free.

**Free groups per person.** The caps above count per group, so one person may own at most
`FREE_GROUPS_PER_OWNER` (3, in `libs/domain/billing/plans.ts`) groups on Free that are not deleted.
Creating a group, importing one from a file and restoring a deleted group on Free are refused past
it with **402** `FREE_GROUP_LIMIT_REACHED`; the person upgrades or deletes one of their Free
groups first. The refusal carries no `details` (the socket answers `forbidden`). Paid and gifted
groups do not count, and restoring one skips this check. A person's first group, an ownership
transfer and an accepted invitation are not checked. With billing off there is no such cap. The
count runs outside the write's transaction, so two requests at the same moment can both take the
last place.

**Stored imports per person.** A deleted group leaves that count at once, but its rows stay until it
is purged after 30 days, so importing, deleting and importing again would fill the disk. An import
is therefore also refused with **402** `FREE_IMPORT_LIMIT_REACHED` when the person already has
`FREE_IMPORTS_STORED_MAX` (10, in the same file) imported groups on Free still stored. A deleted
group counts until its purge, and so does one the person transferred away. Paid and gifted groups
and groups made by hand do not count. Only an import checks this, after the free groups per person,
and it shares that check's rules on billing off and on requests at the same moment.

## The refusal

A plan refusal is **402 Payment Required**, so a client can tell it from a role refusal (403):

```json
{
  "error": {
    "code": "forbidden",
    "message": "The group has reached its plan's limit",
    "reason": "PLAN_LIMIT_REACHED",
    "details": {
      "code": "PLAN_LIMIT_REACHED",
      "entitlement": "maxNotes",
      "limit": 10,
      "canUpgrade": true
    }
  }
}
```

`reason` is `PLAN_FEATURE_MISSING` or `PLAN_LIMIT_REACHED`. `canUpgrade` is true only for the owner,
who alone can change the plan. The socket answers the same ([api-errors.md](api-errors.md)). In the
SPA, `PlanRefusalNotice` gives the owner a link to the Billing tab and tells anyone else to ask the
owner. At a cap of 0 it says the group's plan does not include the thing, never that the group has
no paid plan, since a paid plan may set that cap too.

The billing read includes `membersUsed` for every member when the combined plan (the group's own
plan and any lifting `ownerPlanId`) caps members. It counts the owner and excludes pending
invitations. With no cap or billing off it is `null`.

**A full note cap shows before typing.** The New note dialog and `/notes/new` show the same notice
as they open, once the group holds as many notes as its combined plan allows. The billing read of a
group whose combined plan caps notes carries `notesUsed`, its note count (`null` with no cap or with
billing off), and `noteCapRefusalOf` makes the refusal of it using `ownerPlanId`. The SPA reads it
at each opening, never from the device's copy (`useNoteCapRefusal`). The notice takes no focus and
the form stays usable, because only the server decides: another member may delete a note meanwhile,
and the person can pick another group. When the read fails, no notice shows and the server still
refuses.

## Add a limit or a feature

1. Add the key to `FeatureKey` or `LimitKey` in `libs/domain/billing/plans.ts`. TypeScript then asks
   for it in every plan and in `UNLIMITED`.
2. Give it a refusal message: its wording in `REFUSAL_KEYS` (`libs/ui/billing/plan-refusal.tsx`),
   for a limit also the wording at a cap of 0 in `NONE_KEYS`, and those keys in the app's catalogs
   in `i18n/app/billing/`. TypeScript asks for the entries so the app can explain the refusal.
3. List each command that needs it in `ENTITLEMENT_NEEDS` (`apps/api/cqrs/entitlement-needs.ts`),
   with `needsFeature` or `needsRoom`.
4. For a limit, add a usage count to `LIMIT_USAGE` in `libs/server/billing/limit-usage.ts`. The
   gate refuses to start without one, and so does the API's import setup when a kind counts
   against the limit (`planLimits`, [Imports](imports.md#plan-limits)).
5. For a limit, count again inside the write's transaction, as the note repository does.
6. For a limit on an aggregate that "move all of a group's data" moves, its `MovableAggregate`
   counts what it moves against `context.allowances.<key>`, every cap of the target's plan, which
   the gate fills in (`docs/aggregate-lifecycle.md`).

Step 5 closes a race: the gate counts before the handler runs, so two requests can both pass it for
the last free slot. The gate passes the cap to the handler (`allowance` on the command). The
repository counts again after its insert, under the group's row lock, and refuses the second write.

`tests/integration/plan-limits.integration.test.ts` races two creates to prove it. A handler that
gets no `allowance` throws, so a bus without the gate fails closed.

The gate runs on the command bus, after the idempotency middleware, so a retry still gets its stored
answer. It judges a command only when the handler would allow it on some plan. A stranger still
gets 404, and a viewer who tries to write gets 403, on every plan.

## Next

- [Trials, failed payments and cancelling](billing-lifecycle.md).
- [Billing for operators](billing-operator.md).
- [Set up billing](billing.md).
