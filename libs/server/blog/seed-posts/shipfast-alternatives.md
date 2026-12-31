---
slug: shipfast-alternatives
language: en
title: "ShipFast alternatives: 7 SaaS boilerplates compared, free and paid"
seoTitle: "ShipFast alternatives: 7 free and paid SaaS boilerplates"
description: The best ShipFast alternative depends on who pays. Seven SaaS boilerplates compared on price, licence, stack, teams and hosting, each fact sourced.
tldr:
  - ShipFast costs $199 to $299 once and is a good Next.js kit for one-person products.
  - For free and MIT-licensed, look at Seed, Open SaaS, ShipFree or the Next.js SaaS Starter.
  - If your customers are teams, pick a kit with groups, roles and per-member billing built in.
  - Stay with ShipFast if you want Next.js, its community and a launch this weekend.
topic: Questions
intro: "ShipFast is a good kit, but it isn't the only one, and it isn't free. I compared seven boilerplates on price, licence, stack, teams and hosting, with a source for every fact."
cover: covers/shipfast-alternatives.svg
coverAlt: "Seven sailboats of different shapes lined up on calm water, one of them violet."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

If each customer pays for their own account, ShipFree is the free ShipFast alternative I'd try
first. If a company pays for everyone on the team, I'd try Seed for per-member billing.

Say your customer invites an accountant to read the books. Can she look without changing a
thing? Does the customer pay for another seat? A Stripe checkout answers neither question.

I build Seed. I checked the linked pages on 3 November 2026. That's the date of the prices and
community counts here, including the prices at the top. If something has changed,
[open an issue](https://github.com/spy4x/seed/issues) and I'll fix it.

## What did a ShipFast licence cover?

Marc Lou's [ShipFast page](https://shipfa.st/) showed these one-time prices on 3 November 2026.

| Edition                            | Price |
| ---------------------------------- | ----- |
| Starter                            | $199  |
| All-in                             | $249  |
| Bundle with Marc's CodeFast course | $299  |

The [licence](https://shipfa.st/license) lets you build as many commercial projects as you like.
ShipFast keeps the rights to the boilerplate. You can't resell it or pass it on.

I'd ask before publishing the source of my app. The licence doesn't address that case.

For a Next.js app, you get Google sign-in and magic links through NextAuth. Pick MongoDB or
Supabase for data, Stripe or Lemon Squeezy for payments and Mailgun or Resend for email.
Lemon Squeezy no longer takes new sign-ups and
[shuts down on 31 March 2027](https://www.lemonsqueezy.com/). There's a blog and help with SEO.

I couldn't find groups, organizations or roles on the page. I didn't see a second sign-in
factor, passkeys, an admin panel or translations either. On a B2B app I could easily spend my
first month building those.

## Which kits handle teams?

I took these prices and features from the linked pages on 3 November 2026. “Not listed” means
I couldn't find it there. You can still build it.

| Starter                                                               | Price               | Licence                 | Stack                                   | Teams and roles              | Hosting                             |
| --------------------------------------------------------------------- | ------------------- | ----------------------- | --------------------------------------- | ---------------------------- | ----------------------------------- |
| [ShipFast](https://shipfa.st/)                                        | $199 or $249 once   | Paid, no redistribution | Next.js; MongoDB or Supabase            | Not listed                   | Vercel named as the free option     |
| [Seed](https://github.com/spy4x/seed)                                 | Free                | MIT                     | Deno, Hono, Preact; Postgres            | Yes, with per-member billing | One Linux server, Docker Compose    |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | Free                | MIT                     | Wasp (React, Node.js, Prisma); Postgres | Not listed                   | Railway or Fly.io in one command    |
| [ShipFree](https://github.com/revokslab/shipfree)                     | Free                | MIT                     | Next.js, Bun, Drizzle; Postgres         | Not listed                   | Vercel or Docker                    |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | Free                | MIT                     | Next.js, Drizzle; Postgres              | Owner and Member             | Vercel                              |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | Free; paid editions | MIT (free edition)      | Next.js, Clerk, Drizzle                 | Yes                          | Not named; Node.js 24+              |
| [Makerkit](https://makerkit.dev/pricing)                              | $299 or $599 once   | Paid; Lite kit is MIT   | Next.js, React Router or TanStack Start | Yes                          | Vercel, Cloudflare, Docker or a VPS |
| [Supastarter](https://supastarter.dev/)                               | $349 to $1,499 once | Paid                    | Next.js, Nuxt or TanStack Start         | Yes, seat-based billing      | Vercel, serverless or Docker        |

Makerkit showed these discounts on 3 November 2026. With Ixartz, you need Pro or Max for Stripe
payments.

| Makerkit list price | Discounted price |
| ------------------- | ---------------- |
| $349                | $299             |
| $649                | $599             |

## Which free kit comes closest to ShipFast?

ShipFree pitches itself as a ShipFast alternative. You stay on Next.js and get Better Auth
alongside Bun and Drizzle. It supports Stripe and five other payment providers, and comes in
English, French and Spanish.

I'd pick Open SaaS for an admin dashboard and S3 uploads on Wasp. It includes a docs site and
takes payments through Stripe, Polar or Lemon Squeezy.

I'd pick the Next.js SaaS Starter if I wanted to read the whole thing in an afternoon.
It covers email sign-in, Stripe Checkout and teams with Owner and Member roles.

Here's how big those communities were on 3 November 2026. Open SaaS and the Next.js starter
were neck and neck on GitHub.

| Project              | Community                                 |
| -------------------- | ----------------------------------------- |
| ShipFast             | About 8,400 makers, over 5,000 on Discord |
| ShipFree             | About 1,700 GitHub stars                  |
| Open SaaS            | About 16,200 GitHub stars                 |
| Next.js SaaS Starter | About 16,200 GitHub stars                 |

## What happens when the accountant joins?

In Seed I'd give her the viewer role so she can read the books without editing them. On Pro,
sending the invitation adds no seat. Once she accepts, the company pays for one more seat,
even for read-only access.

Everyone gets a group at sign-up, and roles go up to owner. If I wanted a paid kit with
organizations, I'd compare Makerkit with Supastarter, which supports four payment providers:
Stripe, Polar, Creem and Dodo Payments.

For sign-in, Seed offers passwords, passkeys, email codes, Google and GitHub. You can add an
authenticator app as a second factor.

If you need to refund a payment, look up the customer in the admin panel on its own host.
Every action goes into the audit log. The app works offline, updates in real time and comes
in nine languages.

I run the whole thing on one rented Linux server. Docker Compose includes Postgres and
monitoring, so the monthly rent stays the same when traffic jumps. Here's
[what running it costs](/pricing).

The MIT licence lets you fork Seed, sell your product or publish its source. The
[comparison table](/compare) covers 20 features across six starters.

## When would I stick with ShipFast?

If I already knew Next.js and React and wanted to sell to individuals this weekend, I'd
use ShipFast for the landing page, payments and blog. Its Discord gives you somewhere to ask for
help, and you can buy the course with the kit.

I'd also take ShipFast for a deployment to Vercel or serverless functions.
Seed needs a server you control and bills through Stripe alone. Stripe can be your merchant of
record there: with
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
it sells on your behalf and files the sales tax, once it approves your account.

Seed is young and I'm its only maintainer. You do have a choice of runtime. The API, worker,
migration and website run unchanged on Deno, Node.js and Bun.

## What would I check in ten minutes?

Write down who pays. If it's a team with an admin, drop any kit where you still have to
build groups and roles. Pick hosting you're willing to pay for and a stack you can debug at
2 a.m.

Before buying, try the demo or run the repository locally. On
[Seed's sign-in page](https://app.seedsaas.com), choose the guest demo. Open the member list
in the group you own. Who has the role you'd give the accountant?
