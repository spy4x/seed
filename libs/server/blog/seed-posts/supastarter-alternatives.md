---
slug: supastarter-alternatives
language: en
title: "Supastarter alternatives: free and paid SaaS starters for teams"
seoTitle: "Supastarter alternatives: free and paid SaaS starters"
description: "Supastarter costs $349 to $1,499 once. Free and paid alternatives with organizations and seat billing, each fact sourced, and when Supastarter still wins."
tldr:
  - Supastarter is a paid kit for Next.js, Nuxt or TanStack Start, $349, $799 or $1,499, paid once.
  - Seed is a free, MIT-licensed alternative with groups, roles and per-member Stripe billing.
  - Makerkit is the closest paid rival; the Next.js SaaS Starter is the smallest free one.
  - Keep Supastarter if you want Vue, a payment provider other than Stripe, or AI examples.
topic: Questions
intro: "Supastarter is one of the most complete paid SaaS kits, with organizations, seat billing and four payment providers. It also costs $349 to $1,499. I compared it with the free and paid alternatives that do teams too, with a source for every fact."
relatedFeature: groups
cover: covers/supastarter-alternatives.svg
coverAlt: "A long violet rowing boat with many oars and empty seats, tied to a pier where a grey yacht with a blank price tag is moored."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

For a team that pays by the seat, I'd try Seed as a free Supastarter alternative. It includes
groups, roles and per-member billing through Stripe. Makerkit is the closest paid option.

Suppose you build the app alone and sell it to an agency. You need a licence for one developer.
When another designer joins the team, the agency needs an extra seat. Your licence stays the same.

I build Seed. I checked prices and GitHub stars on 4 November 2026, including the prices
in the summary. If anything has changed,
[open an issue](https://github.com/spy4x/seed/issues) and I'll fix it.

## Which Supastarter licence would I need?

[Supastarter](https://supastarter.dev/) listed these one-time prices on 4 November 2026.
Each included lifetime updates.

| Licence | Price  | Developers | Unlimited projects | Extras                                                    |
| ------- | ------ | ---------- | ------------------ | --------------------------------------------------------- |
| Solo    | $349   | 1          | Personal           | Commercial use                                            |
| Startup | $799   | Up to 5    | Team               | 60-minute consultation, priority email support            |
| Agency  | $1,499 | Up to 10   | Client             | White labelling, private Discord channel with the founder |

The [licence](https://supastarter.dev/legal/license) lets you build and sell any number of
products for yourself or clients. You can't redistribute the code or share your licence.
Ask the author before making a repository public.

I'd ask about refunds before paying, too. I couldn't find a policy on the pages I read.

## What happens when the agency hires someone?

Supastarter lets the agency invite the designer to its organization, assign a role and pay by
the seat. It supports four payment providers: Stripe, Polar, Creem and Dodo Payments.

Better Auth handles passwords, passkeys, magic links, OAuth and a second factor. A super admin
can sign in as a user to see what they see.

For the rest of the app you get translations, an MDX blog and docs, and an AI chatbot example.
Background jobs run through trigger.dev or QStash. There's S3 for files and Sentry for errors.

Prisma or Drizzle uses PostgreSQL by default. The
[deployment guides](https://supastarter.dev/docs/nextjs) cover Vercel, Render, Fly.io,
Netlify, Docker, Coolify and Railway.

## Which starters include seat billing?

These are the prices and features I found on 4 November 2026. “Not listed” means I couldn't
find it on the linked pages. You can add it yourself.

| Starter                                                        | Price                          | Licence                 | Stack                                     | Teams and roles         | Hosting                                     |
| -------------------------------------------------------------- | ------------------------------ | ----------------------- | ----------------------------------------- | ----------------------- | ------------------------------------------- |
| [Supastarter](https://supastarter.dev/)                        | $349, $799 or $1,499           | Paid, no redistribution | Next.js, Nuxt or TanStack Start; Postgres | Yes, seat-based billing | Vercel, Docker, Coolify and others          |
| [Seed](https://github.com/spy4x/seed)                          | Free                           | MIT                     | Hono, Preact; Postgres                    | Yes, per-member billing | Your own server, Docker Compose             |
| [Makerkit](https://makerkit.dev/pricing)                       | $299 or $599 (list $349, $649) | Paid; Lite kit is MIT   | Next.js, React Router or TanStack Start   | Yes, per-seat billing   | Vercel recommended; Cloudflare, Docker, VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | Free                           | MIT                     | Next.js, Drizzle; Postgres                | Owner and Member        | Vercel                                      |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | Free                           | MIT                     | Wasp (React, Node.js, Prisma); Postgres   | Not listed              | Railway or Fly.io, or any host              |

Makerkit's pricing page showed a discount. Its FAQ still quoted the crossed-out list prices.
My [comparison table](/compare) covers 20 features across six starters.

## How far can I get for free?

Seed's code is free. The agency owner gets a group at sign-up.

If you turn on billing and keep the default plans, the agency can invite only viewers on
Free. To invite the designer as an editor, it needs Pro. The 14-day trial counts.

On Pro, sending an invitation adds no seat. Once the designer accepts, Stripe counts one
more seat, even if the designer only has viewer access. A failed payment starts a grace
period.

You can sign in with a password, passkey, email code, Google or GitHub and add an authenticator
app as a second factor. To issue a refund, look up the customer in the admin app. It runs on
its own host and logs every action.

The designer can open the app offline and queue changes. WebSocket delivers live updates.
Seed comes in nine languages, including Arabic with a right-to-left layout.

I include backups and server monitoring with VictoriaMetrics and Grafana in Docker Compose.

If all I needed was email and password, Stripe Checkout and teams with Owner and Member roles,
I'd start with the Next.js SaaS Starter. You can read it in an afternoon and add seat billing
yourself.

Open SaaS comes with an admin dashboard, S3 uploads and background jobs. You can charge through
Stripe, Polar or Lemon Squeezy. Lemon Squeezy no longer takes new sign-ups and
[shuts down on 31 March 2027](https://www.lemonsqueezy.com/). I couldn't find teams in the README
of Open SaaS.

Both free projects had about 16,300 GitHub stars apiece when I checked.

## What would I pay each month for hosting?

Supastarter's guides start with Vercel and include Supabase for managed Postgres. You can
also run Supastarter in Docker on your own server. How much is it worth to you to have
someone else run the infrastructure?

Here's my estimate for a solo developer on 4 November 2026. Move the slider to change the
size of your development team.

<HostingCost server="cx23" developers={1} />

| Setup                         | Monthly cost at the time |
| ----------------------------- | ------------------------ |
| Seed on a rented Hetzner CX23 | €12.48                   |
| Vercel Pro and Supabase Pro   | $45                      |

I break down the bill and what the managed services take off your hands in
[how I deploy Seed to one Hetzner server](/blog/deploy-saas-to-one-hetzner-server).

## When would I buy Supastarter?

I'd buy it for Vue. Supastarter has a Nuxt edition, Makerkit uses React and Seed uses Preact.
I'd also pick Supastarter for Vercel or serverless hosting. Seed needs a server you control.

If you want someone to handle sales tax, you can stay with Seed. With
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
Stripe sells on your behalf as the merchant of record and files the tax, once it approves your
account. [Polar](https://polar.sh/) describes itself as a merchant of record too. For Polar I'd pick
Supastarter, since Seed takes Stripe only.

Supastarter also has usage-based billing and the chatbot example. You'd build those yourself in
Seed. Where Supastarter lets support sign in as a user, Seed opens a read-only view of that person's
app.

For a call with the seller, I'd look at Startup or Agency. With Seed you get GitHub issues
and me. It's a young project and I'm the only maintainer.

Seed's [API and worker](https://github.com/spy4x/seed/blob/main/docs/apps.md) run on Deno,
Node.js or Bun. You'll still need Deno for tasks and tests.

## What can I try as a guest?

If you sell individual accounts, the [ShipFast alternatives](/blog/shipfast-alternatives)
comparison covers seven options. For the agency, here's the two-minute test I'd run before
cloning [Seed](https://github.com/spy4x/seed).

On [Seed's sign-in page](https://app.seedsaas.com), choose the guest demo. Open the member
list in the group you own. Who can edit the team's work and who can only read it?
