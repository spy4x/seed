---
slug: over-engineering-a-saas-boilerplate
language: en
title: "What I got wrong in Seed v1: over-engineering a SaaS boilerplate"
seoTitle: "Over-engineering a SaaS boilerplate: what I got wrong"
description: "Seed v1 ticked half its roadmap and almost none of the parts a person uses. What over-engineering a SaaS boilerplate looked like in its code, and what Seed does now."
tldr:
  - "Seed v1 (2019 to 2022) ticked 33 of its 66 roadmap items, and none of the 17 under the web client, the admin panel, the PWA and file uploads."
  - "It had 31 Nx projects, 23 CQRS message classes and nine cloud services around three database tables."
  - "Over-engineering means building a feature in a more complicated way than it needs. It does not mean building too many features."
  - "Seed today builds each feature end to end in one copied shape, on one server, and has every product feature v1 only planned."
topic: Scars
intro: "Seed had a first version, from 2019 to 2022, and I over-engineered it. Its roadmap, its commits and its folders show it, and Seed is built differently now."
relatedFeature: deploy
cover: covers/over-engineering-a-saas-boilerplate.svg
coverAlt: "A tall violet scaffolding tower built around a tiny seedling in a pot, next to a plain pot where a full plant grows on its own."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-07T09:00:00Z
newsletter: true
devto: false
---

I over-engineered Seed v1, the first version of this SaaS boilerplate. I built the scaffolding of a
big product before the product, and its own roadmap shows it.

Half of its 66 items were ticked, and that half was mostly tooling and backend plumbing: a
monorepo, strict lint rules, a pre-commit hook, CQRS base classes and deploys to Google Cloud. The
other half held almost everything a person would use: groups, payments, realtime updates, offline
work, file uploads and the admin panel.

It is an easy trap when you build a boilerplate or your first SaaS. You polish the workshop and
never get round to the furniture.

Every number below comes from the code. v1 is still in the repository as the tag
[`v1-final`](https://github.com/spy4x/seed/tree/v1-final), and the commands are in the
[pull request](https://github.com/spy4x/seed/pull/823) that added this post. No memories were
harmed in the making of these numbers; I counted.

## What was Seed v1?

A "full-stack startup monorepo template", in its README's words, promising best practices from
day 1. It was Angular on the front, Nest.js and Prisma on PostgreSQL at the back, Firebase for
sign-in, Google Cloud to run it, Nx to hold it together and Yarn to install it.

The first commit is from 16 June 2019 and the last from 23 December 2022, 134 commits apart. It
ended with a burst: 55 of those commits came in its last two months, and then nothing, until Seed
started over as a new history on 26 January 2026.

## What did the roadmap promise, and what got built?

The README's roadmap marked each item done or planned. Its last update was on 25 November 2022:

| Roadmap section                        |   Done | Planned |
| -------------------------------------- | -----: | ------: |
| Environment and code organisation      |      8 |       7 |
| Backend                                |     14 |       5 |
| Database                               |      3 |       1 |
| Frontend, shared (auth, state, tests)  |      6 |       3 |
| Styles                                 |      2 |       0 |
| PWA (offline, push, install)           |      0 |       4 |
| File uploads                           |      0 |       4 |
| Admin panel                            |      0 |       3 |
| Web client (groups, realtime, account) |      0 |       6 |
| **Total**                              | **33** |  **33** |

Stripe subscriptions sat under Backend, planned. A users table for the admin panel did land in
December 2022, after the last roadmap update, so give v1 that one.

Three of the ticks were automatic backups, restoring a backup and read replicas. Each linked to
Google Cloud SQL's documentation, and the infrastructure doc said replication was "not yet used". I
was ticking Google's homework.

## Where did the work go instead?

Into the workshop. Commit messages carry their type, and they tell the story better than I can:

| Commits                                                              | Seed v1, 2019 to 2022 | Seed since the 2026 restart |
| -------------------------------------------------------------------- | --------------------: | --------------------------: |
| All                                                                  |                   134 |                         531 |
| `feat`                                                               |                    31 |                         194 |
| Tooling (`env` or `environment` in v1, `chore`, `ci` or `build` now) |                    52 |                          46 |

Most of today's commits are squash-merged pull requests, so they are not the same size as v1's.
The direction is clear anyway. v1's `environment` commits were config, tooling, CI, upgrades and
renames.

The first commit that lets a person do anything is number 38: a basic user API with sign up, "get
me" and "update me". It landed on 31 May 2021, almost two years after the first commit.
Of the 37 before it, 28 were `environment` commits.

I set up CI three times: GitLab CI in July 2019, GitHub Actions in March 2021 and Google Cloud Build
in June 2021. The last roadmap still listed CI/CD as planned.

In February 2021 I renamed apps and folders four times in two days. A year later came a commit
called "massive refactoring".

## How much structure for how little data?

v1's database schema has three models: `User`, `UserDevice` and `Notification`. This is what I
built around them:

| Part                                     | Count                                                     |
| ---------------------------------------- | --------------------------------------------------------- |
| Nx projects                              | 31: three apps, two end-to-end test apps and 26 libraries |
| `index.ts` files                         | 65, and 63 of them only re-export other files             |
| CQRS message classes                     | 23: 11 commands, 5 queries and 7 events, with 19 handlers |
| Cloud services in the infrastructure doc | 9                                                         |
| npm packages in the root `package.json`  | 104, 50 of them runtime dependencies                      |

Shared sign-in on the front end alone was four libraries: container, guards, state and UI. The CQRS
layer had its own base classes over the command, query and event buses.

The nine services were Cloud Run, Cloud SQL, Cloud Tasks, Cloud Logging, Cloud IAM, Firebase
Authentication, Hosting and Storage, and Sentry. The setup guide for them was marked "WIP" and
started with manual steps.

Seed today has 34 workspace packages around 73 database tables. The structure grows with the data
now. In v1 it sat waiting for the data.

## Was the problem too many features?

No, and this is the part I want to get right. Over-engineering is building a feature in a more
complicated way than it needs: extra layers, guards for rare timing, automation nobody runs.

Whether a feature is needed at all is another question, and v1's wish list was fine. Seed today has
every product feature v1 only planned, and more: passkeys and a second factor, groups with roles
and invitations, Stripe billing per member, realtime updates, an offline app, a file store, an
admin panel on its own host and nine languages ([README](https://github.com/spy4x/seed#readme)).

It even still uses CQRS. Commands, queries and events go through their own buses, and every group
change writes its event to an outbox that a worker drains.

The pattern was never the crime. Building four sign-in libraries before a single group existed was.

## What does Seed do differently now?

Every feature has one shape. A new feature copies the notes feature file by file, in a fixed order:
[every file of the notes aggregate](/docs/aggregates). The guide says it plainly: "Do not invent a
second shape."

Everything runs on one server. Docker Compose runs the app, Postgres, the proxy and the monitoring
on a server you control:
[from git clone to production on one Hetzner server](/blog/deploy-saas-to-one-hetzner-server).

The principles say no. Seed's [principles](https://github.com/spy4x/seed/blob/main/docs/principles.md)
include "Ship small, safe slices", "Avoid speculative complexity" and "Add deps only with clear
ROI".

The servers speak Fetch, Web Crypto and WebSocket, so they lean on no platform's private API:
[why Seed is built on web standards](/blog/why-seed-free-saas-starter-web-standards).

## Is your boilerplate doing the same?

Three quick checks, taken from v1's numbers above:

1. Count your folders and your tables. More libraries than tables is a smell.
2. Read your roadmap's planned half. If it holds everything a user would touch, you're building
   the workshop.
3. Find the commit where a person could first do something. If it's number 38, hello, it's me.

Or skip the scaffolding: [Seed](https://github.com/spy4x/seed) is free and MIT-licensed, and its
groundwork is already built. Clone it and
[ship your first feature](/blog/your-first-feature-copy-the-notes-aggregate) this week.
