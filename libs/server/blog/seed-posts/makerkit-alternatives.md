---
slug: makerkit-alternatives
language: en
title: "Makerkit alternatives: free SaaS starters, and when to pay"
seoTitle: "Makerkit alternatives: free and open-source SaaS starters"
description: "Makerkit costs $349 or more, once, and its free Lite kit has no billing or teams. The free alternatives that have both, and when Makerkit is worth the money."
tldr:
  - Makerkit costs $349 for one developer or $649 for a team, paid once, with no refunds.
  - Its free kit, Lite, comes without billing, teams or an admin panel.
  - Seed has all three. It is free under the MIT licence and runs on your own server.
  - Pay for Makerkit if you want Supabase, Next.js, React Router or a React Native app.
topic: Questions
intro: "Makerkit's free kit stops where a product for teams begins: billing, team accounts and the admin panel are in the paid one. Here is what you can use for free, and when I would pay."
relatedFeature: deploy
cover: covers/makerkit-alternatives.svg
coverAlt: "A large violet toolbox standing open with trays full of tools, beside a small closed grey toolbox with a padlock."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

The closest free alternative to Makerkit is Seed. It has the three things Makerkit's own free kit,
Lite, leaves out: teams, billing and an admin panel. I build Seed, so weigh my advice accordingly.

If you want a free starter on Next.js, look at the Next.js SaaS Starter. If you are happy to pay,
compare Makerkit with Supastarter. Makerkit starts at $349, paid once.

## What does Makerkit give you, and what does Lite leave out?

The paid [Makerkit](https://makerkit.dev/) is a finished base for a product you sell to teams. You
get sign-in, team accounts with roles and invitations, Stripe billing, and a super admin who can
ban a user or sign in as one. A blog, docs and translations come with it.

You pick the database side first: Supabase, Drizzle or Prisma. The framework is Next.js or TanStack
Start, and the Supabase kit also comes for React Router. A newer
[kit for Cloudflare](https://makerkit.dev/cloudflare) is sold separately and includes a React
Native app.

The [pricing page](https://makerkit.dev/pricing) has two licences, both paid once with lifetime
updates. Pro is for one developer, and Teams is for up to five.

Read the [licence](https://makerkit.dev/license) before you pay. Three of its terms would have
caught me out:

- work for clients needs the Teams licence, and each client who gets the code needs a licence too;
- a product built on a paid kit can't be published as open source;
- there are no refunds.

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) is free and MIT, so you
can read its code before you spend anything. It has Next.js, Supabase, sign-in, a profile page,
translations and marketing pages.

Its README also says what only the paid kit has: billing, team accounts, e-mails, the blog and the
super admin panel. If you sell to teams, that list is your first weeks of work.

## Makerkit and its alternatives side by side

| Starter                                                                   | Price                     | Licence                       | Stack                                   | Teams and billing                 | Hosting                                     |
| ------------------------------------------------------------------------- | ------------------------- | ----------------------------- | --------------------------------------- | --------------------------------- | ------------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | $349 or $649 once         | Paid, no open source          | Next.js, React Router or TanStack Start | Yes, flat, per seat or metered    | Vercel recommended; Cloudflare, Docker, VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | Free                      | MIT                           | Next.js, Supabase                       | No                                | Not checked                                 |
| [Seed](https://github.com/spy4x/seed)                                     | Free                      | MIT                           | Hono, Preact; Postgres                  | Yes, per member                   | Your own server, Docker Compose             |
| [Supastarter](https://supastarter.dev/pricing)                            | $349, $799 or $1,499 once | [Paid, no redistribution][sl] | Next.js or TanStack Start               | Yes, per seat                     | Vercel, Docker, Coolify and others          |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | Free                      | MIT                           | Next.js, Drizzle; Postgres              | Owner and Member; Stripe Checkout | Vercel                                      |

I read every page linked here on 28 December 2026, and the prices are list prices. Makerkit's
hosting comes from its
[production checklist](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist).
Something is out of date? [Open an issue](https://github.com/spy4x/seed/issues) and I will fix it.

The [full comparison table](/compare) puts more starters next to each other, feature by feature.

## Which free alternative has what Makerkit Lite leaves out?

Seed does. Everyone gets a group at sign-up and invites people to it by e-mail, with roles from
viewer to owner. Stripe bills per member, so the bill follows the size of the group. On the free
plan an invitation adds a viewer only; the other roles come with the paid plan.

The admin app has a host of its own. There you find a person, refund a payment and see in the audit
log which operator did it.

I didn't find two of Seed's features on Makerkit's home page. The app opens without a connection and
sends your changes later. Server monitoring and backups are in the Compose file. The backups are off
until you [give them a bucket and its key](https://github.com/spy4x/seed/blob/main/docs/backups.md),
so do that before your first customer.

The MIT licence also saves you the reading above. Publish your product as open source or build ten
products for ten customers, and nobody has to buy a second licence.

Now the weak spots. Seed is young, and I am its only maintainer. The
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) and
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) apps wrap the hosted web app, and the
desktop app is [not built yet](https://github.com/spy4x/seed/issues/203).

The Next.js SaaS Starter is the smaller choice. It has teams with an owner and members, Stripe
Checkout and the Customer Portal. Sign-in is by e-mail and password, and its README lists no admin
panel. Its last commit was a year old when I looked, so plan on updating the packages yourself.

## What does the hosting cost on top?

Makerkit's checklist recommends Vercel, and its main kit runs on Supabase. Both have a free plan; I
compare their Pro plans, and Vercel charges for each developer. Seed runs on one server you rent.
Pick a server and a team size:

<HostingCost server="cx23" developers={1} />

For one developer, Seed on the smallest server costs €12.48 a month, against $45 for Vercel Pro
with Supabase Pro. The server prices are Hetzner's from 3 November 2026.

The managed pair does more for that money: it patches itself and makes the backups. On your own
server somebody has to do the patching, and that somebody is you.

[How I deploy Seed to one Hetzner server](/blog/deploy-saas-to-one-hetzner-server) shows the whole
setup. Makerkit can live on your own server too; its checklist calls that "more setup required".

## When is Makerkit worth paying for?

I would pay for it in these cases:

- You want Supabase. Makerkit's main kit is built around it, while Seed has its own Postgres and its
  own sign-in.
- You want Next.js or React Router. Seed is Preact everywhere, its public website included.
- You want to charge by usage, or through Polar. Seed bills per member, through Stripe only.
- You want support staff to sign in as a user from the admin panel. Seed's API can open a read-only
  view of an account, but its admin app has no button for it yet.
- You want a React Native app. Seed's phone apps show the web app.
- You want your coding agent to learn the kit from an MCP server. Seed gives it
  [written instructions and skills](/docs/ai-agents). Seed has MCP servers too, but those let an
  assistant use the running product.
- You want years of history. Makerkit says it has been maintained full-time since 2022.

## How do I try Seed before I decide?

Open the [live demo](https://app.seedsaas.com): one click gives you a guest account with sample
data. Do what your customer will do on the first day: create a team, write a note, open billing.
Inviting someone takes an account with an e-mail address, so a guest can't do it. The demo is wiped
every night, so you can't break anything I'd miss. The code is in
[the repository](https://github.com/spy4x/seed).

Then clone Makerkit Lite and spend an hour with it. If neither one fits,
[Supastarter alternatives](/blog/supastarter-alternatives) has more to pick from.

[sl]: https://supastarter.dev/legal/license
