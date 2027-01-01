---
slug: admin-panel-for-every-feature
language: en
title: "Every feature gets an admin screen: how Seed's admin panel stays in sync"
seoTitle: "SaaS admin panel: an admin screen for every feature"
description: "Seed's admin panel has its own host and a module for every product feature. How a module is built, who may open it, and the rule that keeps both in step."
tldr:
  - Seed's admin panel is a separate app on its own host, with 13 modules, from users and billing to jobs and the audit log.
  - A feature and its admin counterpart ship in the same change. That rule sits in the repo's agent instructions, and two tests keep the panel's two halves listing the same modules.
  - Only a signed-in operator gets in, with their second factor when they have one. A signed-in person below operator gets a plain 404, and every operator action is audited.
  - Operators see account facts and counts. The panel never shows the text of people's notes. A 30-minute read-only view of the app does.
topic: Deep dive
intro: "Every feature I add to Seed gets its admin screen in the same change, on a host of its own. Only operators get in, and two tests keep the panel from drifting behind the product."
cover: covers/admin-panel-for-every-feature.svg
coverAlt: "A row of potted violet plants on a shelf, each with its own round gauge on the control desk in front of it."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T18:00:00Z
newsletter: false
---

A SaaS needs an admin panel from day one. Seed ships one as its own app, on its own host, with a
screen for every feature the product has. A feature and its admin screen ship together, so the
panel never drifts behind.

In my experience the first support email arrives before the first invoice. Without a panel, you fix
that customer's account with a raw SQL query at midnight.

## Why an admin screen for every feature?

Because the alternative is the database console. A person cannot sign in, a payment looks wrong, a
nightly job failed. An operator must answer each of those in a minute, without writing SQL against
production.

So every feature that can go wrong for a person needs a place where someone can see it and act on
it. The panel you plan to build "later" never catches up, which is why Seed builds it now.

## What is in the panel?

Thirteen modules, each one entry in the icon rail:

| Module        | What an operator does there                                          |
| ------------- | -------------------------------------------------------------------- |
| Dashboard     | Sees the main counts and their 30-day trends                         |
| Stats         | Reads the public website's visits                                    |
| Users         | Finds a person; blocks, unblocks, ends sessions, sends a reset email |
| Groups        | Sees a group, its members and its plan                               |
| Billing       | Follows a group's subscription and payments                          |
| Newsletter    | Sees subscribers and the issues sent                                 |
| Blog          | Writes and schedules posts like this one                             |
| Contact links | Edits the contact channels the website lists                         |
| Catalog       | Edits the product catalog, only when the product turns it on         |
| Audit log     | Reads who did what, and when                                         |
| Jobs          | Sees background jobs, their failures, and retries them               |
| System        | Checks the queue, the backups and the running version                |
| API tokens    | Sees a person's tokens, devices and notification subscriptions       |

A person's page has tabs of its own: overview, sign-in methods, sessions, groups and activity.
Other modules can add tabs there, as the API tokens module does.

## Where do a module's files live?

A module is a handful of files with fixed homes:

1. `apps/admin/src/modules/<id>/module.tsx`: its rail entry, its pages and any tabs it adds to a
   person's page.
2. `libs/ui/admin/<id>-screen.tsx`: the screens. They take data in and hand clicks back, and know
   nothing about the network.
3. `apps/api/routes/admin/<id>.ts`: the API routes under `/api/admin`.
4. `libs/server/<area>/admin-<id>.ts`: the SQL, when the module reads anything.

The app and the API each keep a registry of modules. A test on each side checks that both list the
same ids in the same order. Forget one half and the check fails before anyone sees a rail entry
that leads nowhere.

The steps for adding a module are in [the admin modules docs](/docs/admin-modules).

## Who makes sure a new feature gets its screen?

No machine can check that, because "is this a feature?" is a judgement call. So the rule lives where
every contributor, human or agent, reads it. Seed's `AGENTS.md` says that a change adding or
modifying a feature in one of the product's apps adds or modifies its admin counterpart in the same
pull request. Review holds it there.

Here is what that looks like. When the app got a way to link a Telegram account, the same change
gave operators a way to unlink one from a person's page. A person locked out of Telegram can write
to support and get unstuck the same day.

It works because each step is small: one more tab or one more button. Nobody ever has to start a
quarter-long "admin panel project", which is good, because nobody would.

## Who can get in?

The panel is served on `ADMIN_DOMAIN`, a host separate from the product's address.

The session must be signed in and, if the operator has a second factor, must have passed it.
Otherwise the API answers 401, as every signed-in route does.

A signed-in person without the operator role gets a 404 from every admin route. The panel does not
even admit it exists.

Every action is audited. Blocking a person, ending their sessions, changing a role: each one goes
into the audit log with who did it. Blocking a person or ending their sessions also closes their
open WebSocket connections, so the change bites at once instead of at their next page load.

## Can an operator read my notes?

Yes, but only in a read-only view of your app. The panel itself shows account facts and counts: when
someone signed up, how they sign in, how many notes a group holds. It never shows the text of those
notes.

Sometimes support has to see what you see. An operator can then open the app as you, notes included,
for at most 30 minutes. They cannot change anything there, and the audit log records when the view
starts and ends.

A group's Files tab in the panel also lists its attachments. Opening or downloading one there is
written to the audit log with the operator's name.

## Where can I see it?

The [admin panel page](/admin) has a short video of the panel in use. The
[code](https://github.com/spy4x/seed) holds every module, MIT-licensed. If you build a SaaS on
Seed, add your feature, then add its tab. Your future self, answering that midnight email, will
thank you.
