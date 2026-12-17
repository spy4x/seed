---
slug: account-deletion-and-data-export-gdpr
language: en
title: "Account deletion and data export in a SaaS, done right"
seoTitle: "GDPR account deletion and data export in a SaaS: how to build them"
description: "How to let people delete their SaaS account and download their data under GDPR, without losing other people's work or leaving a card charged."
tldr:
  - Confirm with the password, sign the person out everywhere, and wait 7 days before the delete for good. A sign-in during the wait restores the account.
  - Refuse the deletion while the person owns a group others still use or a plan that still bills, and name each group so they know what to fix.
  - Content in shared groups stays, credited to "Deleted user". Everything else about the person goes in one transaction.
  - The export is a ZIP of JSON and CSV built in the background, holding only the person's own data, one request a day.
topic: Guides
intro: "Every SaaS has to let people leave and take their data with them. The easy version deletes a row and dumps a table. Here is the version that does not destroy a team's shared work or keep charging a card, with Seed's tested code as the worked example."
relatedFeature: sign-in
cover: covers/account-deletion-and-data-export-gdpr.webp
coverAlt: "A raised bed of violet plants with one patch of fresh soil where a plant was lifted out, and a sealed violet crate with a leaf on its lid beside it."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-09T09:00:00Z
newsletter: true
devto: false
---

To do account deletion and data export right in a SaaS, ask for the password again, sign the
person out on every device, and delete for good only after a short wait that a sign-in can undo.
Refuse the deletion while it would take other people's shared data with it or leave a
subscription billing a card nobody can reach. For the export, build a file of everything about the
person in the background, never another person's data or a secret, and hand it over through a
short-lived link. That covers the GDPR's rights of access, erasure and portability without the two
classic disasters: a team losing its shared workspace, and a ghost still paying you.

Seed, my free SaaS starter, ships both. This post walks through how they work and why, with links
to the code and the tests, and ends with the parts Seed does not do yet.

## What does the GDPR actually ask for?

Three rights, plus a deadline. I am not a lawyer, so here is the
[regulation's text](https://eur-lex.europa.eu/eli/reg/2016/679/oj) itself:

- **Access (article 15).** A person may get a copy of the personal data you hold about them.
- **Erasure (article 17).** A person may have their data erased "without undue delay", with
  exceptions such as legal obligations and legal claims.
- **Portability (article 20).** A person may get the data they gave you "in a structured, commonly
  used and machine-readable format", to take elsewhere.
- **The deadline (article 12).** You answer within one month, for free. When requests are
  "manifestly unfounded or excessive, in particular because of their repetitive character", you
  may refuse or charge.

A button the person presses themselves answers all of this in seconds and saves you from doing it
by hand over email. It is also on the [launch checklist](/saas-launch-checklist) for a reason.

## How should account deletion work?

In Seed it starts on the Profile's "Delete account" page and goes like this
([libs/server/auth/account-deletion.ts](https://github.com/spy4x/seed/blob/main/libs/server/auth/account-deletion.ts)):

1. **Ask for proof again.** The dialog wants the password, and the authenticator code when
   two-factor is on. A person who signs in only with Google or GitHub signs in with it again. A
   stolen session alone cannot delete anyone
   ([apps/api/routes/auth-account-deletion.ts](https://github.com/spy4x/seed/blob/main/apps/api/routes/auth-account-deletion.ts)).
2. **Check what stops it**, before the password is even read, so nobody types it in vain (next
   section).
3. **Soft-delete and sign out everywhere.** The account is hidden at once, every session ends, and
   pending invitations into the person's groups are revoked.
4. **Wait 7 days** (`ACCOUNT_DELETION_GRACE_DAYS`). A mail names the day the account goes, sent
   only to an address the person proved, so whoever squats an unproven one learns nothing.
5. **A sign-in during the wait restores the account**, and another mail says so. The sessions on
   other devices stay ended.
6. **Delete for good** when the wait is over, as a job, with a nightly run as the backstop.

Why the wait? Because "I deleted my account by accident" and "someone on my laptop deleted it"
are both real support tickets, and a week costs you nothing. The GDPR asks for erasure without
undue delay; a week inside the one-month answer window is not undue. Guests are the exception:
they have no password to come back with, so theirs goes at once.

## What should stop a deletion?

Two things, and Seed names every group involved so the person knows what to fix:

| The person owns a group that…                    | What Seed says                        | Why it stops                                        |
| ------------------------------------------------ | ------------------------------------- | --------------------------------------------------- |
| other people still use                           | Hand it over or remove them.          | Deleting it would delete their notes too.           |
| has a paid plan still renewing                   | Cancel the plan first.                | The provider would keep charging a card.            |
| has a plan cancelled but running until a set day | Wait for it to end, and on which day. | The group, and its paid period, would vanish early. |

The check runs three times: before the request, again under row locks inside it, and once more
just before the delete for good. The last one catches a subscription that arrived during the wait;
that account stays soft-deleted, and the nightly run tries again. Ownership and roles work as the
[groups and roles post](/blog/multi-tenant-saas-groups-roles-postgres) explains, and the
[per-seat billing post](/blog/per-seat-billing-stripe-webhooks-retries) shows why the seat count
of the other groups corrects itself after a member leaves this way.

## What gets deleted, and what stays?

The delete for good is one transaction. Its last four lines:

```ts
await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
await handOverBinnedGroups(tx, userId)
await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
await tx`DELETE FROM auth_users WHERE id = ${userId}`
```

Everything else follows from the foreign keys:

| What                                                                         | After the delete for good                     |
| ---------------------------------------------------------------------------- | --------------------------------------------- |
| Sign-in keys, sessions, profile, settings, push devices, own audit rows      | Deleted with the account.                     |
| Groups only the person used, with their notes, members, billing, invitations | Deleted.                                      |
| Notes, activity and member changes in other people's groups                  | Kept, credited to "Deleted user".             |
| A group of theirs in the bin that has another admin                          | Handed to its longest-standing admin.         |
| Their profile picture and their files in deleted groups                      | Queued and deleted from the store that night. |

The "Deleted user" row is the part people get wrong. A note you wrote in your team's workspace is
the team's work too. Deleting it would punch holes in their history, so Seed keeps the text and
forgets the author (`ON DELETE SET NULL`).

The handover of binned groups is the subtle one: a person who moved a shared group to the bin
just before deleting their account should not take it from the admins who could still restore it.

## How do you build the data export?

In Seed a person asks on Profile, under "Your data", or by searching "Download my data". Then
([docs/data-export.md](/docs/data-export)):

1. The API records the request and queues a job.
2. The worker reads the person's data in one consistent snapshot and writes a ZIP to the file
   store: `data.json`, one CSV per section (UTF-8 with a byte order mark, so spreadsheets read
   accents) and a `README.txt` that explains the files.
3. The person gets an inbox notice, and a mail at a proven address.
4. The download link works for five minutes. The file is deleted after 7 days.

The hard part is what goes in. The rule: only what is about the person or made by them, never
another person's data and never a secret. So the profile, preferences, sessions, groups by name
and role, the notes and tags they wrote, the files they attached (name, type and size, not the
bytes), notifications, API tokens without the token, and so on. Never the other members of a
group, a password hash, a push key or an unsubscribe key. An integration test plants other
people's rows and known secrets and checks that none reach the file.

One request a day per person; a second gets 429 with `Retry-After`. That is article 12's
"repetitive character" turned into a rule, and it stops someone from turning your worker into a
ZIP factory. With file storage off (`FILES=false`), the export answers 409 `FILES_OFF` and the app
hides the button.

A group's owner also gets the group itself as spreadsheets, one CSV per kind of record, from the
group's "More actions" menu ([Make it exportable](/docs/aggregate-lifecycle#make-it-exportable)).
That is the team's data, which a personal export deliberately leaves out.

## How do you know it works?

Tests, the boring kind that catch the expensive bugs:

- [account-deletion.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/account-deletion.integration.test.ts)
  checks that the delete for good leaves no row in any table that references the person, that a
  sign-in during the wait restores the account, that a shared group or a live subscription stops
  it, and that a password reset and the delete running at the same moment both finish without a
  deadlock.
- [data-export.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/data-export.integration.test.ts)
  checks that the file holds the person's rows and no secret or other person's data, one request a
  day, and that nobody downloads another person's file.
- Two browser tests click through it: [account-delete.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/account-delete.e2e.ts)
  and [data-export.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/data-export.e2e.ts).

## What about backups of a deleted person?

They are still in the backups, for a while. Seed's daily backup keeps one snapshot a month for
half a year ([docs/backups.md](/docs/backups)), so a deleted person's rows live on in encrypted
snapshots for up to six months. Seed does not edit old snapshots, and restoring one brings back
every account deleted since; the [restore guide](/docs/restore) has no step that deletes them
again.

What I would do: say in your privacy policy how long backups keep data, and after a restore, check
who asked to be deleted since that snapshot. The [backup post](/blog/self-hosted-saas-backup-and-restore)
covers the rest of the backup.

## What does Seed not do yet?

- **The export misses a few small things.** Each import's column mapping, options, choices and
  skipped rows ([#1046](https://github.com/spy4x/seed/issues/1046)), and a group's gifted plan
  ([#1437](https://github.com/spy4x/seed/issues/1437)).
- **No group export with an API token.** A script cannot download a group for its own backup yet
  ([#1426](https://github.com/spy4x/seed/issues/1426)).
- **An operator cannot delete someone's account.** The admin panel deletes guests only. A person
  who lost access gets a password reset link and deletes it themselves.
- **No file bytes in the personal export.** It lists the files a person attached; the files
  themselves stay downloadable from their records in the app.
- **No purge from backups**, as above.

None of these lose anyone's data. They are the difference between "done right" and "done", and
each has its issue, so you can watch it close or send the pull request yourself. The
[data export guide](/docs/data-export) also shows how a new table joins the export, which is the
step most teams forget three features later.
