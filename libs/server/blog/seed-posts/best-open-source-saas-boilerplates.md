---
slug: best-open-source-saas-boilerplates
language: en
title: "The best open-source SaaS boilerplates in 2026"
seoTitle: "Best open-source SaaS boilerplates in 2026, compared"
description: "Ten open-source SaaS boilerplates checked on 19 December 2026: licence, stack, stars, last commit, and which fits a Next.js, Rails, Laravel or Django team."
tldr:
  - There is no single best open-source SaaS boilerplate. The best one is maintained and written in the stack you already know.
  - Rails, take Bullet Train. Laravel, Wave. Django, Apptension. React Router, Epic Stack. Wasp, Open SaaS. SAML single sign-on in Next.js, BoxyHQ.
  - The Next.js SaaS Starter and create-t3-app have had no commit on their default branch for a year.
  - Seed, which I build, suits teams that pay per member, on a server you run. It has 33 stars and one maintainer.
topic: Questions
intro: "Ten open-source SaaS boilerplates, one question: which is the best? Your stack decides more than the stars do, so here is each one with its licence, its last commit and who it suits."
cover: covers/best-open-source-saas-boilerplates.svg
coverAlt: "Ten young plants of different kinds, each in its own plain pot, on a curved wooden shelf, with a violet seedling in a violet pot in the middle."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

The best open-source SaaS boilerplate is the one that is still maintained and written in the stack
you already know. As of 19 December 2026 that means Bullet Train for Rails, Wave for Laravel,
Apptension SaaS Boilerplate for Django, the Epic Stack for React Router, Open SaaS for Wasp, and
BoxyHQ when a JavaScript team's customers ask for SAML single sign-on. For Next.js no free kit passes all my
checks; ixartz SaaS Boilerplate comes closest. Seed is the pick for teams that pay per member, on a
server you run.

I build Seed, so I am not neutral. Every fact about another project links to its source, and I
checked each one on 19 December 2026. Something is out of date?
[Open an issue](https://github.com/spy4x/seed/issues) and I will fix it.

## How did I judge "best"?

I asked four questions, in this order:

1. **Is the whole kit open?** An MIT or Apache-2.0 licence, and sign-in, teams and billing not
   locked behind a paid edition.
2. **Does it ship the SaaS parts?** Sign-in, teams or organisations, billing, an admin area.
3. **Is it alive?** A commit on the default branch in the last six months, ideally from a person
   and not only from a bot bumping dependencies.
4. **How many people use it?** GitHub stars, as a rough sign of how many people hit your bug
   before you.

Stars come last on purpose. A star costs one click, a commit costs an evening.

The ten below are the open-source starters people name when this question comes up. Paid kits
such as ShipFast and Makerkit are on [the comparison page](/compare). What each free kit leaves
out, and which free editions are a trial of a paid one, is in
[the free SaaS boilerplate guide](/blog/free-saas-boilerplate), so I will not repeat it here.

## The ten, side by side

Checked on 19 December 2026, sorted by stars.

| Starter                            | Stack                                    | Licence    | Stars  | Last commit           |
| ---------------------------------- | ---------------------------------------- | ---------- | ------ | --------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma or Drizzle][t3-r] | MIT        | 29,264 | [13 Dec 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp: React, Node.js, Prisma][os-r]     | MIT        | 16,616 | [17 Dec 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]     | MIT        | 16,302 | [11 Dec 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]          | MIT        | 7,506  | [21 Aug 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]              | MIT        | 6,543  | [14 Dec 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]   | MIT        | 5,550  | [18 Dec 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]      | Apache-2.0 | 4,973  | [8 May 2026][boxy-c]  |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]     | MIT        | 3,036  | [18 Dec 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                    | MIT        | 1,894  | [25 Nov 2026][bt-c]   |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]         | MIT        | 33     | [19 Dec 2026][seed-c] |

The licence and the stars come from each repository's GitHub page (the name's link), the stack from
its README or docs (the stack's link), and the last commit from the commit list of its default
branch (the date's link). I used the last commit, not GitHub's "last pushed" date, because a push
to any side branch moves the latter.

## Which ones are still maintained?

Seven of the ten had a commit on their default branch in the last six months. Two have been quiet
for a year:

- **Next.js SaaS Starter.** Its last commit, on 11 December 2025, upgraded Next.js for a security
  fix ([CVE-2025-55182][next-c]).
- **create-t3-app.** Its last commit, on 13 December 2025, was a security bump of React and Next.js.

The tenth, BoxyHQ, last had a commit on 8 May 2026, a Dependabot bump, just past my six-month
line. Wave's latest commit is a Dependabot bump too, so its fresh date flatters it a little.

That leaves Next.js, the most popular stack here, without a clear winner. Its two quiet kits are
above, BoxyHQ is past the line, and ixartz keeps billing for its paid editions.

A quiet repository is not a dead one. A small starter you copy once can simply be finished. But
Next.js moves every few months, and a Next.js starter that stands still is a starter you will
upgrade yourself on day one.

## Which one is best for your stack?

**Ruby on Rails: Bullet Train.** It calls itself an MIT-licensed Rails framework, and it has teams
with invitations, roles, outgoing webhooks and a REST API ([site][bt-site]). Billing lives in
separate gems that it recently open-sourced and that you install from Git for now
([billing docs][bt-bill]). If you write Rails, nothing else here comes close.
[Seed vs Bullet Train](/compare/bullet-train).

**Laravel: Wave.** A Laravel app with subscription plans, roles and permissions, an admin, a blog
and an API ([README][wave-r]); the admin is built on Filament ([composer.json][wave-comp]). Billing
runs on Stripe or Paddle, picked in its config ([config][wave-conf]).

**Django: Apptension SaaS Boilerplate.** A React front end on a Django and GraphQL API, with
tenants, Stripe, SAML and OIDC single sign-on and a Django admin, deployed to AWS
([README][app-r]). For a Python team it is the
strongest free kit I know.

**React Router or Remix: the Epic Stack.** Kent C. Dodds' opinionated starter: SQLite with LiteFS,
deployed to Fly.io, with role-based permissions ([features][epic-r]). Its docs still say Remix,
and its `package.json` is on React Router 7, which [Remix became][remix]. It has no billing: its
feature list names Stripe among the things that will likely come later.

**Wasp: Open SaaS.** React, Node.js and Prisma under the Wasp framework, with Stripe, Polar or
Lemon Squeezy, an admin dashboard and a one-command deploy to Railway or Fly.io ([README][os-r]).
The pick if you sell to single users and like Wasp. Lemon Squeezy no longer takes new sign-ups and
[shuts down on 31 March 2027][lemon].
[Seed vs Open SaaS](/compare/open-saas), and [alternatives to Open SaaS](/blog/open-saas-alternatives).

**Enterprise customers who ask for SSO: BoxyHQ SaaS Starter Kit.** Next.js, Prisma and Postgres,
with SAML single sign-on and directory sync, webhooks, audit logs and Stripe ([README][boxy-r]).
The only kit here under Apache-2.0. Apptension has SAML single sign-on too, but in Django; for a
JavaScript team that has to pass a big customer's security review, BoxyHQ is worth its quiet
months.

**Next.js with teams and translations: ixartz SaaS Boilerplate.** Clerk sign-in, organisations
with roles, translations and Drizzle on PostgreSQL, SQLite or MySQL ([README][ix-r]). Stripe comes
only in its paid editions. [Seed vs ixartz](/compare/ixartz-saas-boilerplate).

**Next.js, small and readable: the Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout and
two roles, Owner and Member ([README][next-r]). Small enough to read in an afternoon, but mind the
quiet year above. [Seed vs Next.js SaaS Starter](/compare/nextjs-saas-starter), and
[alternatives to it](/blog/nextjs-saas-starter-alternatives).

**tRPC fans: create-t3-app.** A command line tool that starts a typesafe Next.js app, with tRPC,
Prisma or Drizzle and NextAuth.js to pick from ([README][t3-r]). It is a foundation, not a SaaS
kit: teams and billing are yours to build. [Seed vs create-t3-app](/compare/create-t3-app).

## Where does Seed fit?

Seed is for a product that teams pay for, per member, running on a server you rent. The API is
Hono, the app and the website are Preact, and the data is in Postgres, all in Docker Compose on one
machine. The same code runs on Deno, Node or Bun, picked by one line in the env file
([README][seed-r]).

Built in: groups with roles from viewer to owner, Stripe billing per member with a free plan and a
14-day trial, an admin panel on its own host, and nine languages with Arabic right to left. If you
have already picked Hono, [the Hono SaaS starter page](/blog/hono-saas-starter) compares Seed with
the other Hono kits.

Its weak spots: 33 stars, one maintainer (me), and a short history. Stripe is its only payment
provider, and it needs a server, so a team that deploys to Vercel is better off with a Next.js kit
above.

You can click through all of it in the [live demo](https://app.seedsaas.com) without signing up,
or pick whichever of the other nine speaks your language. Rails people, I know you were going to
anyway.

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main
