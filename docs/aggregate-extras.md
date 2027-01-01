# Connect a feature to the app

This page connects a feature to the rest of the app: group settings, the activity log, the
overview, the inbox, a new account's first minutes, the search palette and the public demo. Each
section copies what notes or groups already do.

You need:

- The aggregate built ([the aggregate reference](aggregates.md)).

## Add a setting to a group

A setting belongs to the group itself, such as its description, colour and emoji. It is not a new
aggregate: the group already has the table, the repository and the change event. Copy the details
command, `group.updateDetails`.

1. **Migration.** Add the column in a new migration, named as
   [Naming a migration](aggregates.md#2-database-libsserverdb) says, with a default or a nullable
   type so existing rows stay valid.
   Add a `CHECK` for a limit the database can hold. Mirror it in `libs/server/db/schema.sql`.
2. **Domain.** Add the field to `Group` and `GroupSummary` in `libs/domain/groups/group.ts`. Write
   one parser per field that throws `GroupError` with `INVALID_REQUEST`. Settings that change
   together share one command. Send at least one field and leave out any you want to preserve.
   A time zone change gets a separate audit row, even when other details change too.
3. **Repository.** Add the column to the selects, `toGroup` and `toSummary`. The write is
   `updateGroupDetails` in `libs/server/groups/group-lifecycle.ts`. It locks the member's row and
   checks the role. In the same transaction it calls `auditGroupEvent()` and
   `recordTxGroupChange()`. Both come from `libs/server/groups/group-store.ts`, as do `toGroup`
   and `toSummary`.
4. **Command and handler.** The handler judges the role again (`assertCanEditDetails`). Register
   the command in `apps/api/cqrs/+init.ts` and `apps/api/index.ts`, and add its operation to
   `apps/api/features/groups/operations.ts`.
5. **Transports.** Add the route (`PUT /api/groups/:groupId/details`) and the socket command, with
   the same bad-input and role tests as the other group commands.
6. **Screen.** Add the field to `libs/ui/groups/group-editor-screen.tsx` and to the create request.
   A role that may not edit sees the value as text.

A setting that existing groups must have from the start, such as the time zone, has no default
state to show: the migration fills every row (the time zone takes the owner's), then sets
`NOT NULL`. The server keeps the current value of each omitted detail, so older clients can
still save edits without knowing about a new field.

A colour is a lower-case `#rrggbb`, checked with `isHexColor` from
`@spy4x/platform/universal/color`. Draw text on it with `readableTextColor`. New fields on
`GroupRow`, `PickerGroup` and the SPA's `GroupItem` are optional: the device may hold groups saved
before the field existed.

Other members need nothing new. The change `recordTxGroupChange()` records sends a hint to their
sockets, and their pages read the group again. `e2e/groups-details.e2e.ts` tests this with two
pages.

A setting only your product has, such as a finance product's main currency, keeps its own table
and command instead, so taking Seed's later changes never conflicts in the group files. Pass its
section as `settings` to `GroupEditorScreen` in `apps/spa/src/views/GroupEditorView.tsx`: it shows
under the General tab's details, for every role, and the section itself decides who may change it.

## Add a kind to the activity log

A change only your product has, such as a household's main currency, gets a line of its own in the
group's activity panel and the admin audit log. Seed's own files stay untouched.

1. **Write the event.** In the change's transaction, call `writeAuditEvent(tx, …)` from
   `libs/server/groups/audit.ts` with your kind and the facts its sentence needs, as
   `libs/server/groups/admin-group-actions.ts` does. A kind is two lower-case words joined by
   a dot, each of at most 31 letters and underscores, such as `household.base_currency_changed`; the
   admin audit filter accepts no other shape. Details hold names and codes, never a body or an
   address. An event about one of your own things passes its `entityType` and `entityId`, such as
   `"account"` and the account's id.
2. **Register the kind.** Replace `libs/domain/groups/product-activity.ts` with your own list, and
   add that path to `.seed/skip`. `ProductEntityType` names the `entityType` values your events
   use, or stays `never`:

   ```ts
   import type { ProductActivityKind } from "./activity.ts"

   export type ProductEntityType = "account"

   export const PRODUCT_ACTIVITY_KINDS: readonly ProductActivityKind[] = [{
     kind: `household.base_currency_changed`,
     label: `AdminAuditEvent.baseCurrencyChanged`,
     message: (details) => ({
       key: `GroupActivity.baseCurrencyChanged`,
       values: { from: details.from, to: details.to },
     }),
   }]
   ```

3. **Add the words.** Put `label`'s key in `i18n/admin/audit/en.ts` and `message`'s key in
   `i18n/app/groups/en.ts`, as [Translating](../i18n/TRANSLATING.md) says. The panel fills in
   `{who}`. Wrap what members typed in `<value>…</value>`, as Seed's messages do:
   `"<who>{who}</who> changed the main currency from <value>{from}</value> to <value>{to}</value>"`.
   A value that is money is an `ActivityMoney`, `{ money: { amount, currency } }`, the amount an
   integer in the currency's smallest unit: the panel writes it in that currency and the person's
   region format, such as `€6,000.00`. A currency outside ISO 4217, such as a coin, adds its own
   `decimals`. The admin app's group page receives no number of a product kind unless the entry
   lists its key in `adminNumbers`, such as `from` and `to`, so a private amount stays out of it.

The panel, the admin audit log and its event filter then name the event.
A kind Seed already has keeps Seed's sentence, and a kind nobody registered reads "changed something
in the group".

## Add a widget to the overview

The group overview (`/overview/:groupId`) is a page of numbers and charts about the group over a
range of days. Each aggregate offers its own widgets. A widget that shows the group's own content
or figures (its spending, its revenue, an item, who did what) is `operatorView: "never"`: the admin
group page shows only the `"counts"` widgets.

1. **Definition.** Add the widget to the aggregate's list, as `NOTE_WIDGETS` in
   `libs/domain/notes/overview.ts` does. Its fields are in the table below. Choose `operatorView`:
   `"counts"` when it only counts things, `"never"` otherwise. For a `"never"` widget the admin
   group page draws no card and adds the line "Widgets that show this group's own figures are
   visible to its members only.", and its admin route answers 404 without reading anything.
2. **Query and handler.** Write one query class per widget and a handler, as
   `apps/api/features/notes/widgets.ts` does. The handler makes the list's membership check before
   it reads anything, so a stranger is told the group does not exist.
3. **Numbers.** Read them from a read-only repository over one group, as
   `libs/server/notes/note-overview.ts` does. Cut days at midnight in the zone the request names:
   the pages send the group's (`groupTimeZone(group)`), so every member sees the same days.
4. **Register.** Add the handler to `apps/api/cqrs/+init.ts`. Add the operation and its bus dispatch
   to the feature's own files (the notes': `widgets.ts` and `apps/api/features/notes/switch.ts`).
5. **Drawing.** Add a `WidgetView`, as `NOTE_WIDGET_VIEWS` in `libs/ui/notes/note-widgets.tsx` does.
   A number takes `WidgetStat`; a chart takes `LineChart` with a one-sentence summary as its
   caption.
6. **Registry.** Add the list and the drawings to `OVERVIEW_WIDGETS` and `OVERVIEW_VIEWS` in
   `libs/ui/overview/overview-widgets.ts`. The SPA and the admin group page both read it.
7. **Admin.** For a `"counts"` widget, add the list and the readers to `ADMIN_WIDGETS` in
   `apps/api/routes/admin/groups.ts`. A reader receives the database and the request, reads its
   own aggregate's repository, and returns `null` when the group does not exist. Without them the
   admin card shows its error. A `"never"` widget needs nothing there.
8. **Tests.** Copy `widgets.test.ts`, `tests/integration/note-overview.integration.test.ts` and the
   drawing's case in `libs/ui/overview/overview.test.tsx`. Include another group's rows that must
   not count.

| Field          | What it holds                                                                     |
| -------------- | --------------------------------------------------------------------------------- |
| `id`           | A stable name. A saved layout keeps it, so it never changes                       |
| `titleKey`     | The `app` catalog key of its name                                                 |
| `size`         | `stat` for a number, `full` for a chart                                           |
| `canView`      | Which roles see it                                                                |
| `operation`    | The operation that answers it                                                     |
| `operatorView` | `counts`: the admin group page shows it; `never`: only the group's members see it |

A number answers with `CountWidgetResult`, and a chart with `SeriesWidgetResult`, from
`@domain/groups`. Both carry the period before the range, or `null` when the group did not exist
for all of it. A person's saved layout gets the new widget at its end.

## Tell a person in their inbox

A change that a person should hear about, and did not make, writes a notification. Copy
`libs/server/groups/group-notifications.ts`.

1. **Same transaction.** Call `createNotification(tx, …)` from `@server/notifications` after the
   change, inside its transaction. The row then exists exactly when the change does.
2. **A kind.** Add it to `NotificationKind` in `libs/domain/notifications`. Its sentence goes in
   `notificationMessage`, with its key in `i18n/app/account/en.ts`
   ([Translating](../i18n/TRANSLATING.md)).
3. **A payload and a link.** The payload holds only the facts the sentence needs, never a note body
   or an address. The link is an in-app path; anything else is refused.
4. **A test.** Add one per writer to `tests/integration/notifications.integration.test.ts`.

Nothing else is needed. `createNotification` sends `user_notification` in the same transaction,
and the API turns it into a hint on the person's sockets. The inbox and Telegram say the same
sentence. Telegram and push use the saved language. On Automatic, they use the language of
the first device's region format when supported, otherwise English.

To also reach the person's phone or desktop, pass `{ push: true }`:
`createNotification(tx, input, { push: true })`. When the person has a device, it writes a row of
`push_messages` and queues the `push.notification` job (`libs/server/jobs/push-notification.ts`)
that names it, in the same transaction, so a rollback sends nothing; the job deletes the row when
it is done, and the nightly cleanup removes one left by a job given up. The worker then pushes the
same sentence to every device that has notifications on, opening
the notification's link. A sentence longer than a push title's 120 characters is cut there with `…`
and carried whole in the body. Nothing is sent when the person has no device, has been deleted or
blocked, or the notification is gone by then. A device the push service refuses, or does not accept
within 5 seconds, is logged and not retried, since a retry would push again to the devices that
already got it.

At most 3 pushes wait for one person (`MAX_WAITING_PUSHES`). A notification written while 3 wait, or
at the same moment as another transaction queues a push for that person, is not pushed. It is still
in their inbox.

Seed requests a push for invitations to accounts that verified the address and are not members
yet, role changes and ownership transfers (by the owner, a supervisor or account deletion).
Only the first three invitations per recipient in a rolling hour can trigger web push and
Telegram alerts, across all senders. Removing a member does not send a web push.

## Give a new account starter data

A new account should not open onto an empty app. Sign-up queues one worker job per account with
`tx.starterData.queue(user.id, language)`, using the same language as the first group.
The job, `starterDataJob` in `libs/server/jobs/starter-data.ts`,
creates one welcome note. Sign-up never waits for it and never fails because of it. With the notes
off (`NOTES=false`) the job still runs and skips only the welcome note. The note names the group it
is in and is written in the account's saved language, else the sign-up's, else the first device's,
else English.

1. Add your data inside `starterDataJob`, after the welcome note and outside its notes check, so it
   runs with the notes off too. Use your repository's own create, with the person as the actor.
2. Make the write repeatable. Derive each row's id from the request id, or use
   `ON CONFLICT DO NOTHING`. The welcome note's id is the request's id, so a retry adds none.
3. Skip quietly when the group is gone: that means "nothing to seed", not a failure to retry.
4. Test a forced retry in `tests/integration/starter-data.integration.test.ts`: run the job twice,
   and count the rows.

The `starter_data_requests` row marks the job done, so a job that runs again does nothing. Every
list also needs a first-run empty state: `EmptyState`, with one action when there is something to
do ([UI layout](design/ui-layout.md)).

## Add a first step

A new account's home page shows a first-steps checklist and offers a short tour
(`libs/ui/overview/onboarding-card.tsx`). Nothing ticks a step: each one is a fact your feature
already stores.

1. **The fact.** Add one `EXISTS (…)` to `readOnboarding` in `libs/server/auth/onboarding.ts`, and
   its name to `OnboardingSteps` in `libs/domain/identity/user.ts`. Count only what the person did
   themselves, and give the read an index.
2. **The step.** Add it to `onboardingSteps` in the card, with a link to the page that does it.
3. **The tests.** Add a step to `tests/integration/onboarding.integration.test.ts` and its title to
   `libs/ui/overview/onboarding.test.tsx`.

To add a screen to the tour, add it to `tourSteps` with the selector of its control and its text
keys. Dismissing the card and finishing the tour are stored on the person's `users` row, so both
follow the person to every device.

## Find its records in the search palette

Ctrl K (⌘K) finds notes, groups and commands. To find the new aggregate's records there too, add
a `records` source to the `SearchPalette` props in `apps/spa/src/views/AppShell.tsx` (`palette`): a
translated `heading` and a `records()` function that returns what the store holds now, each record
as `{ id, label, detail?, aliases?, href }`. A typed query matches them on the device with the same
forgiving matching as the commands (a typo, word order, the other keyboard layout); the empty query
lists none. Each source is its own section after the commands, at most `limit` rows (five by
default), and a pick opens `href`. A record that cannot open now, such as one whose page needs the
server while the device is offline, sets `disabledReason` ("Needs a connection"): its row is dimmed
with that reason in place of its `detail` line, and a pick does nothing, as for a command that
needs the server. Return the same record objects while they are unchanged: the matcher prepares
each object once and reuses that work.

## Show it in the public demo

A new aggregate adds fake rows to the demo in the same pull request ([demo.md](demo.md), "When the
database changes").

1. Add a few believable items per themed group to `apps/worker/demo/fake-data.ts`.
2. Write them in `apps/worker/demo/seed.ts`, through the aggregate's own repository.
3. Update the counts in `tests/integration/demo-seed.integration.test.ts`.

The nightly wipe empties the new table with no change.

## Next

- [Admin modules](admin-modules.md): the aggregate's admin counterpart.
- [Delete, move and export an aggregate](aggregate-lifecycle.md)
