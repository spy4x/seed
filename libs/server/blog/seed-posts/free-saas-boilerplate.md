---
slug: free-saas-boilerplate
language: en
title: Is there a free, open-source SaaS boilerplate? Seven, compared honestly
seoTitle: "Free SaaS boilerplate: 7 open-source starters compared"
description: Yes. Seed, Open SaaS, Next.js SaaS Starter, ixartz, Apptension, BoxyHQ and Makerkit Lite are free and open source. What each includes and when to pick it.
tldr:
  - Yes, there are several. Seed, Open SaaS, the Next.js SaaS Starter, ixartz SaaS Boilerplate, Apptension SaaS Boilerplate, BoxyHQ and Makerkit Lite all cost nothing.
  - They differ in what "free" leaves out. Some free tiers skip billing or teams, which the paid version sells.
  - Pick by your stack and by who pays you, a single user or a team.
  - Seed combines teams, per-member Stripe billing, an admin panel and nine languages, on a server you run.
topic: Questions
intro: "I looked for a free SaaS boilerplate the way you would, and found seven that cost nothing. Each one leaves out something different, so I compared what you actually get before you spend your time on one."
cover: covers/free-saas-boilerplate.svg
coverAlt: "Seven young plants in starter pots on a wooden shelf behind an open garden gate."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-03T09:00:00Z
newsletter: false
---

Yes: there are several free, open-source SaaS boilerplates, and the good ones cover sign-in,
payments and a dashboard. As of 3 November 2026, Seed, Open SaaS, Vercel's Next.js SaaS Starter,
ixartz SaaS Boilerplate, Apptension SaaS Boilerplate, BoxyHQ SaaS Starter Kit and Makerkit Lite are
all under MIT or Apache-2.0. The catch is what each free edition leaves out.

## Seven free starters side by side

I build Seed, so read this table knowing I am biased. Every line about another project links to the
page I read it on, on 3 November 2026, and where another starter suits you better, I say so.

| Starter                            | Licence    | Stack                        | Teams and roles                      | Payments                       | Where it runs                                 |
| ---------------------------------- | ---------- | ---------------------------- | ------------------------------------ | ------------------------------ | --------------------------------------------- |
| [Seed][seed]                       | MIT        | Deno, Hono, Preact, Postgres | Groups: viewer, editor, admin, owner | Stripe, billed per member      | Docker Compose on any Linux server you run    |
| [Open SaaS][opensaas]              | MIT        | Wasp: React, Node.js, Prisma | Not listed                           | Stripe, Polar or Lemon Squeezy | Fly.io or Railway in one command, or any host |
| [Next.js SaaS Starter][next]       | MIT        | Next.js, Postgres, Drizzle   | Owner and Member                     | Stripe                         | Vercel, in its guide                          |
| [ixartz SaaS Boilerplate][ix]      | MIT        | Next.js, Drizzle, Clerk      | Organisations with roles, via Clerk  | Not in the free edition        | Not stated                                    |
| [Apptension SaaS Boilerplate][app] | MIT        | React, Django, Postgres      | Tenants: Owner, Admin, Member        | Stripe                         | AWS, set up with AWS CDK                      |
| [BoxyHQ SaaS Starter Kit][boxy]    | Apache-2.0 | Next.js, Prisma, Postgres    | Teams with roles                     | Stripe subscriptions per team  | Vercel, Heroku or DigitalOcean buttons        |
| [Makerkit Lite][mk]                | MIT        | Next.js, Supabase            | Not in Lite                          | Not in Lite                    | Any host that runs Next.js                    |

Lemon Squeezy no longer takes new sign-ups and [shuts down on 31 March 2027][lemon].

"Not listed" means the project's own page does not mention it. It may still be somewhere in the
code, but you will not find it advertised.

## "Free" hides three different deals

The first deal is free, all of it. Seed, Open SaaS, the Next.js SaaS Starter, Apptension and BoxyHQ
put their whole kit under an open licence, and nothing waits behind a paywall.

The second is a free edition of a paid kit. ixartz's free edition has teams, roles and translations
but no Stripe; billing comes in its paid Plus, Pro and Max editions.

Makerkit Lite has sign-in, a profile and translations, and its README lists teams, billing and the
admin panel as what the paid kit adds. Lite also says plainly that no support is given.

The third is free code that leans on paid services. ixartz signs people in through Clerk, a hosted
service, so your users' accounts live with a third party. Apptension's infrastructure is written
for AWS, and it wires in Contentful and Sentry.

None of this is a trick. It is the business model, and a free edition is a fair way to try a paid
kit. Just know which deal you are taking before you build a month on it.

## When another starter suits you better

- Open SaaS, if you sell to single users and want a choice of payment providers. It is the only
  free kit here with Polar besides Stripe, and it deploys to Fly.io or Railway in one command. You
  also adopt the Wasp framework, so make sure you like it first.
- The Next.js SaaS Starter, if you want something small enough to read in an afternoon. It is
  Next.js, Postgres, Stripe and two roles. The rest is yours to build.
- ixartz, if you are happy with Clerk and want teams and translations for free. Billing you add
  yourself, or you buy the paid edition.
- Apptension, if your team writes Python. For Django it is the strongest free kit here, with
  two-factor sign-in, passkeys, single sign-on, tenants with three roles, Stripe and an admin.
- BoxyHQ, if you sell to companies that ask for SAML single sign-on and directory sync (SCIM) on
  day one. It also has webhooks, audit logs and Stripe subscriptions per team. Its README still
  calls billing "coming soon", yet its code already has checkout, a customer portal and a billing
  page.
- None of them, if your sign-in, tenancy or billing model is odd enough that you would fight any
  starter. Building it yourself is fine. It just costs weeks.

## Seed is for teams that pay, on a server you control

On `main` today, people sign in with a password, a passkey, Google, GitHub or an e-mail link, and
an authenticator app gives them a second factor. They work in groups with four roles and invite
each other in.

Stripe bills each group per member, with a free plan and a 14-day trial.

You run the business from an admin panel on its own host. The app also has a file store, works
offline first, and sends notifications in the app, by web push and in Telegram.

Every screen comes in nine languages, with Arabic right to left. The
[live demo](https://app.seedsaas.com) runs all of it with made-up people.

Here is what Seed does not do:

- Stripe is the only payment provider. No Paddle or Polar yet.
- The servers run on Deno, Node or Bun, but the tooling and tests still need Deno
  ([why](/blog/seed-runs-on-deno-node-and-bun)).
- It needs a server. If you want Vercel and functions, pick a Next.js kit above.
- It has one maintainer, building in public. That's me, with a smaller community than a
  16,000-star repo.

The [comparison page](/compare) puts Seed next to paid kits like ShipFast and Supastarter too,
feature by feature.

## Who pays you picks the starter

Write down who pays you, one person or a team, and which stack you already know. With those two
answers, the table above picks for you in a minute.

If the answer is "teams, and my own server", try the [demo](https://app.seedsaas.com), then start
from the [repository][seed]: one `deno task init`, one `deno task dev`, and the groundwork is
running.

[seed]: https://github.com/spy4x/seed
[opensaas]: https://github.com/wasp-lang/open-saas
[lemon]: https://www.lemonsqueezy.com/
[next]: https://github.com/nextjs/saas-starter
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[app]: https://github.com/apptension/saas-boilerplate
[boxy]: https://github.com/boxyhq/saas-starter-kit
[mk]: https://github.com/makerkit/nextjs-saas-starter-kit-lite
