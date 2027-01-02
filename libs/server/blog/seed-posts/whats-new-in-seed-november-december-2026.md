---
slug: whats-new-in-seed-november-december-2026
language: en
title: "What's new in Seed: November and December 2026"
description: "What changed in Seed in November and December 2026: Node and Bun, mobile apps, MCP, yearly billing, 2FA recovery, offline reads, and staged deploys."
tldr:
  - "November and December brought 1,623 commits to main: 268 in November and 1,355 in December."
  - "Seed runs unchanged on Deno, Node and Bun, and ships Android and iOS apps that open the hosted web app."
  - "AI assistants connect over MCP, operators get read-only view-as sessions, and billing adds yearly plans, one-time purchases and referrals."
  - "File imports gain a review step and undo, Ctrl+K works offline, and staged deploys avoid 404s when no migrations wait."
topic: Changelog
intro: "November and December brought 1,623 commits to Seed's main branch, more than four times October's pace. The starter now runs on Deno, Node and Bun, wraps into Android and iOS apps, connects to AI assistants over MCP, and grows across billing, recovery, imports, publishing and deploys."
cover: covers/whats-new-in-seed-november-december-2026.svg
coverAlt: "A glass greenhouse holding a violet tree with buds shaped like a key, a coin, a spark, a shield and a phone, with pale snowflakes drifting outside."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2027-01-05T13:00:00Z
newsletter: false
devto: true
---

What changed in Seed in November and December 2026: the API, worker, image processing and public
website now run unchanged on Deno, Node and Bun; Android and iOS apps wrap the hosted web app; AI
assistants connect over MCP; billing adds yearly plans, one-time purchases, personal plans, EU and
UK VAT, promotion codes, referrals, gifts and founding rates; sign-in adds recovery codes and
read-only support view-as sessions; file imports add a review step and undo; and deploys stage
replacements to avoid 404s when no migrations wait.

I tried to keep this one monthly, then December happened and broke the habit. November alone felt
busy enough, until the repo quietly passed four times [October's commit count](/blog/whats-new-in-seed-october-2026):

| Commits on `main`                   | Count |
| ----------------------------------- | ----- |
| November, in total                  | 268   |
| December, in total                  | 1,355 |
| November and December, in total     | 1,623 |
| November and December, new features | 327   |
| November and December, fixes        | 726   |
| October, in total                   | 356   |

Every commit sits in order on [the changelog page](/changelog). Here is what actually changed for
the people building on Seed and running it.

## Deno, Node and Bun

Seed moved off runtime-specific calls so the API, the worker, image processing and the public
website run unchanged on Deno, Node and Bun. One env setting switches runtimes while leaving Deno
as the default, so an existing product keeps starting the way it always did.

The public website also left Fresh for a smaller server layer with the same routes, pages and
islands, which cut the JavaScript shipped to visitors. The full walkthrough and trade-offs sit in
[Seed now runs on Deno, Node and Bun](/blog/seed-runs-on-deno-node-and-bun).

## Mobile apps on Android and iOS

Two Capacitor wrapper apps arrived for Android and iOS, opening the hosted SPA directly instead of
bundling a separate copy of the frontend. Cookie sign-in, API calls and deploys stay in one place,
and every push reaches mobile users as soon as it goes live.

Android gained native passkeys alongside Google and GitHub sign-in handed cleanly back to the app.
The iOS wrapper intentionally sells nothing inside the app. I wrote down the setup and the iOS
offline trap in [how to turn your web app into Android and iOS apps](/blog/turn-web-app-into-android-and-ios-apps).

## AI assistants and MCP

Seed gained a personal MCP endpoint so assistants can read and edit notes through your existing API,
permission checks and rate limits. OAuth app approvals let people connect an external assistant,
see what it has access to in their token list, and end or replace its grant at any time
([connect an assistant over MCP](/blog/add-mcp-server-to-your-app)).

Operators got an MCP server of their own with scoped operator tokens for read-only lookups, retrying
failed background jobs and sending password reset emails to lower-role accounts
([operator access](/docs/operator-access)). The starter now also ships agent skills for common
tasks, plus a benchmark harness to measure whether coding agents can actually finish work inside the
repo ([using AI agents](/docs/ai-agents)).

## Billing

Billing stopped assuming every product sells a single monthly team subscription. You can now offer
a yearly price beside the monthly one, sell one-time purchases through checkout, and price personal
plans beside group plans ([billing](/docs/billing), [plans and limits](/docs/billing-plans)).

Checkout collects EU and UK VAT and accepts promotion codes. Growth tools arrived too: referral
links with rewards you can refuse or revoke, gifted plans with expiry warnings, limited founding
rates, and operator alerts when a customer disputes a payment. Even the solo-plan deletion edge case
now explains what blocks deleting a personal plan before someone runs into a dead end.

## Sign-in, recovery and support

People who lose a phone or passkey now have real ways back in that avoid editing Postgres by hand:

- Single-use 2FA recovery codes you can view and redeem.
- Operator authenticator resets paired with a sign-in review step afterwards, so the person checks
  every other way into their account.
- Passkey proof for removing an authenticator, plus emailed sign-in codes.
- Invite-only sign-up mode when you want closed beta access.
- Read-only "view as" support sessions with a clear banner inside the app, keeping support storage
  and live sockets isolated from the operator's own account.

Setup details live in [sign-in providers](/docs/sign-in-providers) and
[operator access](/docs/operator-access).

## Imports, exports and offline

Bringing existing data into a SaaS usually breaks in boring, expensive ways. Seed gained CSV and
file imports with upload options, a database review step that flags duplicates or missing references,
explicit choices to override skips, a way to cancel an unsaved import before it touches live
records, and a one-step undo that removes a saved batch cleanly in one transaction.

Groups can also export their data as spreadsheets, and you can attach files to any record kind
([files](/docs/files)). Offline-first apps grew past the local cache: devices keep every group
copy current, surface conflicts across groups, and read older records beyond what fits on the
device ([offline](/docs/offline)). If you want to verify that flow in a browser,
[testing offline sync conflicts with Playwright](/blog/test-offline-sync-conflicts-playwright) walks
through the trickiest race.

Two optional flags let a product switch Notes or Files off cleanly when it needs neither, hiding
the matching screens, onboarding steps and API docs.

## Command palette and notifications

Ctrl+K became a single command palette across the SPA, the admin panel and the public website.
It searches notes offline, dims commands that need a connection, creates items straight from what
you typed, shows keyboard aliases in the shortcuts dialog, and forgives typos or the wrong keyboard
layout ([how Seed builds Ctrl+K](/blog/ctrl-k-command-palette-offline)).

On the notification side, people can name their web-push devices so they know which laptop or phone
is subscribed, and turn on a weekly digest email with one-click unsubscribe.

## Blog, admin panel and public website

The blog picked up the parts a real publication needs once the first post goes out:

- Moderated comments under posts and a review queue in the admin panel.
- Video and Short uploads with captions, thumbnails and transcript review.
- Automatic cross-posting to Dev.to, Telegram, Mastodon, Bluesky, Hashnode and LinkedIn, with
  configurable delays for full-copy channels and sharing results read back into the panel.
- IndexNow pings for new posts and catalog updates, plus hand-written SVG covers and link-preview
  cards generated straight into the repo.

The admin panel gained filter bars across lists, an activation funnel, retention cohorts, approved
testimonials with photo consent, and email replies to in-app feedback
([admin modules](/docs/admin-modules)). Behind the scenes, nightly Seed sync jobs and daily product
signals help keep derived products up to date ([products](/docs/products)).

The public website added a browsable [docs site](/docs) that also serves guides as Markdown and
`llms-full.txt` for AI readers. It also gained [for founders](/for-founders),
[built with Seed](/built-with), a [SaaS launch checklist](/saas-launch-checklist), updated
[features](/features) pages, and dedicated [starter comparisons](/compare).

## Deploying and operations

Deploys on Docker with the Deno runtime now stage and probe a replacement container before moving
public reads over, avoiding 404s when no database migrations are pending. When migrations wait, the
deploy still plans for downtime and serves a temporary 503 response after backing up the database
([deploying updates](/docs/deploy-updates)).

Backups added a weekly read-back check that runs `restic check --read-data-subset=1/20` and alerts
separately from daily backup health ([backups](/docs/backups)). An optional GlitchTip profile joins
the stack for error tracking, alongside alerts for failed payment webhooks, stalled job queues and
website failures.

## What comes next

The next guides on the calendar go deep on the pieces shipped here: read-only support sessions,
CSV imports with review and undo, staged Docker Compose deploys, and 2FA recovery. You can browse
the upcoming work on [the open issues](https://github.com/spy4x/seed/issues). If you already built
a product on Seed, [sync these updates](/blog/start-a-product-from-seed-and-keep-its-updates). If
you want to poke around first, open [the live demo](https://app.seedsaas.com) and try breaking it
before I have to.
