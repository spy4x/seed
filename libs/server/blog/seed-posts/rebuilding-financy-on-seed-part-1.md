---
slug: rebuilding-financy-on-seed-part-1
language: en
title: "Rebuilding Pursekin on Seed, part 1: a real product on a SaaS starter"
seoTitle: "Rebuilding Pursekin on Seed: a real product on a SaaS starter"
description: "Can a real product start from a SaaS starter and keep taking its updates? I'm trying it with Pursekin, my open-source finance tracker."
tldr:
  - "Yes, a product can start as a copy of Seed and keep taking its updates. Pursekin, my open-source finance tracker, does."
  - "The first sync applied without a conflict, though Seed had changed 616 files by then and Pursekin had its own name and colour."
  - "What any product would need is built in Seed first. Pursekin keeps the money parts."
  - "On 9 November there was nowhere to enter an expense. Now it runs, and the demo is open."
topic: Building in public
intro: "I threw away the code of Pursekin, my open-source finance tracker, and started again from a copy of Seed. A day later Seed had already changed 616 files. I synced, and nothing conflicted. Here is how the copy began, what went to Seed instead, and the two holes I found in my own recipe."
cover: covers/rebuilding-financy-on-seed-part-1.svg
coverAlt: "A young violet plant moved from a cracked grey pot into a new violet pot, watered by a big violet plant."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

You can build a real product on a SaaS starter and keep taking the starter's updates. I am doing it
with [Pursekin](https://github.com/spy4x/pursekin), my free, open-source (AGPL-3.0) finance tracker
for a person or a family. Until 1 December 2026 it was called Financy.

Pursekin started over as a copy of Seed on 3 November 2026. By the next day Seed had changed 616
files. The first sync applied without a single conflict.

Both repositories are public, so you can check my counting with git.

## Why rebuild Pursekin instead of fixing it?

The first Pursekin began in April 2025 and grew to 157 commits. It kept accounts in several
currencies, converted between them and had end-to-end tests.

It also had a lot of code I no longer trust. Much of it was written in a hurry with the AI models of
the day, and it shows. The structure, the state handling and the sync would all have had to change.

And a lot was missing. A finance tracker for a household needs two-factor sign-in, groups with
roles, live updates, an offline mode and an admin panel before anyone enters a single expense. I had
just spent October building most of that [into Seed](/blog/whats-new-in-seed-october-2026). Writing
it again inside Pursekin would be the exact mistake Seed exists to prevent.

So the old code sits frozen on the [`legacy`](https://github.com/spy4x/pursekin/tree/legacy) branch.
I go there to see what Pursekin did, and I port none of it, down to the last helper. A money rule I
find there becomes a test first, and then new code.

## How did Pursekin start from Seed?

With one pull request, [pursekin#83](https://github.com/spy4x/pursekin/pull/83). It holds Seed's
files, and 19 of them differ to make the copy Pursekin's. This lists them:

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

Most are what you would guess: the AGPL-3.0 licence with Seed's MIT notice kept beside it, a README
that admits the app isn't ready, the product docs, the rules for agents. One is easy to forget. The
release pipeline got its own image name, so a Pursekin release can never overwrite Seed's images.

Two small files make the syncing work. `.seed/commit` holds the Seed commit the copy matches.
`.seed/skip` lists the paths Pursekin never takes from Seed, such as the README.

A sync is then a `git diff` from that commit to Seed's current `main`, applied with a three-way
merge. Every step is in
[Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates).

## Did the first sync actually work?

Yes, and Pursekin was no longer an untouched copy by then.
[pursekin#123](https://github.com/spy4x/pursekin/pull/123) had given it a name, a wallet icon and
blue in place of Seed's violet, across 32 files. A sync that only works before you change anything
proves nothing.

Then [pursekin#127](https://github.com/spy4x/pursekin/pull/127) took what Seed had merged since the
copy, and `git apply --3way` had no complaints. Pursekin got:

- signing in with a code sent by e-mail;
- the option to offer a yearly price next to the monthly one;
- a time zone for the whole group;
- the API and the worker running on Node and Bun as well as Deno;
- a setting for where a product's changelog starts.

One step was left to do by hand. Seed had just added `AGENTS.seed.md`, the rules of its own
repository. Pursekin deleted it and listed it in `.seed/skip`, so no later sync brings it back.

Not every sync since has been that smooth.
[The one from 28 December](https://github.com/spy4x/pursekin/pull/1109) hit a conflict in one
browser test, where Pursekin kept its own version.

## What goes to Seed instead of Pursekin?

Anything another SaaS would need. Code that any project could use goes to the shared `@spy4x/*`
libraries, and code that any product on Seed would need goes to Seed. Pursekin keeps what is about
money: accounts, transactions, budgets, rates.

I don't allow a local stand-in "to move later". Later is how a fork drifts away.

Three things in the list above came about this way. Pursekin needed yearly billing. A household
needs one time zone, so that its month ends at the same moment for everyone. And a changelog
shouldn't open with the commits of an app I had just thrown away.

The rebuild also found two holes in my own recipe. It told you to record Seed's newest commit, which
can be newer than your copy, and the first sync would then skip the commits in between without a
word. My checklist of what to remove from Seed's website had missed several files too.

Both are [fixed](https://github.com/spy4x/seed/pull/811), and the [guide](/docs/products) now says
how to find the commit your copy really matches.

## What is not done yet?

On 9 November, most of it. Pursekin had accounts and a total for the household, but nowhere to enter
a transaction. That came on 13 November, in
[pursekin#214](https://github.com/spy4x/pursekin/pull/214).

The name had to go too. [pursekin#126](https://github.com/spy4x/pursekin/issues/126) asked whether
to keep Financy. I said no on 8 November, and it became Pursekin on 1 December.

By 28 December it works, and you can click through [the demo](https://demo.pursekin.com). The launch
release is still ahead of me, and [the open issues](https://github.com/spy4x/pursekin/issues) show
what is in the way.

## Follow along

[Watch the repository](https://github.com/spy4x/pursekin) to see each pull request land. Part 2 will
come by e-mail if you subscribe to the blog.

Starting a product of your own? [The guide](/docs/products) is the one Pursekin follows. If a step
fails for you, [open an issue](https://github.com/spy4x/seed/issues). I fell into two holes in that
guide. Let's spare the next person.
