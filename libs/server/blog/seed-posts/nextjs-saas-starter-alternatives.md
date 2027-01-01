---
slug: nextjs-saas-starter-alternatives
language: en
title: "Next.js SaaS Starter alternatives: what to use when you outgrow it"
seoTitle: "Next.js SaaS Starter alternatives, free and paid, compared"
description: "The Next.js SaaS Starter is free and deliberately small: no password reset, no invitation e-mails. What to use when you need those built, free and paid."
tldr:
  - The Next.js SaaS Starter is free under the MIT licence, with simple teams and Stripe Checkout.
  - It sends no e-mail, so invitations and password resets are yours to build.
  - Seed is free and has both, but it isn't Next.js. Makerkit and Supastarter are, and you pay for them.
  - Keep the starter if you want a small codebase to learn from.
topic: Questions
intro: "The Next.js SaaS Starter is a clean, small base, and its own README calls it a learning resource. Here is what it leaves out, and what I would take when those parts have to work."
relatedFeature: sign-in
cover: covers/nextjs-saas-starter-alternatives.svg
coverAlt: "A small wooden frame around a single seedling, in front of a finished glass greenhouse full of violet plants."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

The free alternative to the Next.js SaaS Starter with the missing parts built is Seed, and it isn't
on Next.js. If you want to stay there and get more done for you, the choice is Makerkit or
Supastarter, and both cost money.

I build Seed, so weigh my advice accordingly. The starter's own README sends people who need more to
paid kits, Makerkit among them.

## What is in the Next.js SaaS Starter?

The [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) lives in the Next.js
organization on GitHub. Its README lists:

- a landing page, and a pricing page that opens Stripe Checkout;
- sign-in by e-mail and password;
- a dashboard with teams, where people are owners or members;
- subscription management in Stripe's Customer Portal;
- an activity log.

It is built with Next.js, Postgres with Drizzle, and shadcn/ui. You can read the whole thing in an
afternoon, and that is the point of it.

## What does it leave out?

E-mail, first of all. Invite a colleague and the invitation is saved, but nothing goes out. The code
admits it:
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
There is no password reset either, so a user who forgets theirs has to write to you.

Sign-in stops at e-mail and password. Google, passkeys and a second factor are yours to add.

Billing is one subscription per team, and
[Checkout starts at a quantity of one](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
Add a tenth member and the bill stays the same until somebody changes the number in the Customer
Portal.

It has also stood still for a year. The last commit, in December 2025, was a security fix that moved
it to `15.6.0-canary.59`, a preview build of Next.js. Update that before you build on it.

For a learning resource all of this is fine. Before you charge a team, you have to write the missing
parts.

## The alternatives side by side

| Feature         | Next.js SaaS Starter | Seed                          | Open SaaS                    | Makerkit                                    | Supastarter                                                   |
| --------------- | -------------------- | ----------------------------- | ---------------------------- | ------------------------------------------- | ------------------------------------------------------------- |
| Price           | Free                 | Free                          | Free                         | $349 or $649 once                           | $349, $799 or $1,499 once                                     |
| Licence         | MIT                  | MIT                           | MIT                          | Paid; the Lite kit is MIT                   | Paid                                                          |
| Stack           | Next.js, Drizzle     | Hono, Preact; Postgres        | Wasp (React, Node.js)        | Next.js, React Router or TanStack Start     | Next.js or TanStack Start                                     |
| Teams and roles | Owner and member     | Viewer to owner               | No                           | Yes, with invitations                       | Yes, with invitations                                         |
| Invitation mail | Not sent             | Yes                           | No teams                     | Yes                                         | [Yes](https://supastarter.dev/best-shipfast-alternative-2026) |
| Billing         | Stripe, one per team | Stripe, per member            | Stripe, Polar, Lemon Squeezy | Stripe or Polar; flat, per seat or metered  | Stripe, Polar, Creem, Dodo Payments; per seat                 |
| Hosting         | Vercel               | Docker Compose on your server | Fly.io or Railway            | Vercel recommended; Cloudflare, Docker, VPS | Vercel, Docker, Coolify and others                            |

Lemon Squeezy no longer takes new sign-ups and
[shuts down on 31 March 2027](https://www.lemonsqueezy.com/).

The facts come from the [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) and
[Open SaaS](https://github.com/wasp-lang/open-saas) repositories,
[Makerkit's pricing](https://makerkit.dev/pricing) and
[mail docs](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration),
[Supastarter](https://supastarter.dev/) and its
[payment docs](https://supastarter.dev/docs/nextjs/payments/overview), and
[Seed's README](https://github.com/spy4x/seed). I read them on 28 December 2026, and the prices are
list prices. Something is out of date? [Open an issue](https://github.com/spy4x/seed/issues) and I
will fix it.

The [full comparison table](/compare) has more starters, feature by feature.
[The best open-source SaaS boilerplates](/blog/best-open-source-saas-boilerplates) shows which free
kits are still maintained.

## Which alternative should I pick?

If you stay on Next.js, pay for Makerkit or Supastarter. I would take Makerkit for a product on
Supabase, and Supastarter if you want a choice of payment providers. Makerkit's free kit, Lite, has
no teams and no billing, so you would swap one gap for a bigger one.

If you want it free, take Seed. Every account gets a group, invitations go out by e-mail, and Stripe
bills per member, so your tenth member shows up on the bill. On the free plan an invitation adds a
viewer only; the other roles come with the paid plan.

[Sign-in](/features/sign-in) is done too, with passkeys, Google, GitHub and an authenticator app
next to the password. There is an admin app, and the main app keeps working offline.

What you give up is Next.js. Seed is Hono and Preact, and no enthusiasm of mine will change that.

If your customers use the app on their own and you want a framework to do the setup, look at Open
SaaS. It has no teams. I compared it with [its alternatives](/blog/open-saas-alternatives) too.

## What does hosting cost: Vercel or one server?

The starter's README deploys to Vercel and takes any Postgres URL. Seed runs on one server you rent.
Here is that server next to Vercel Pro with Supabase Pro. Pick a size and your team:

<HostingCost server="cx23" developers={1} />

For one developer, Seed on the smallest server costs €12.48 a month, against $45 for the managed
pair. The server prices are Hetzner's from 3 November 2026.

With the managed pair the servers are somebody else's problem, and Supabase Pro backs up the
database every day. On your own server both jobs are yours.
[Deploying a SaaS to one Hetzner server](/blog/deploy-saas-to-one-hetzner-server) shows what it
takes, with the source of every price.

## When is the Next.js SaaS Starter still the better pick?

- You want to learn the App Router and Server Actions on code you can read whole.
- You will write sign-in and billing your own way, and want little to delete first.
- Your team knows Next.js and React, and you deploy to Vercel.

Seed has risks of its own. It is young, and I am its only maintainer. The API, the worker and the
website also run on Node or Bun with
[one line in the env file](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime), but the
tooling needs Deno.

## How do I try Seed before I decide?

Open the [live demo](https://app.seedsaas.com): one click gives you a guest account with sample
groups that already have people in them. Look at the members and their roles, then open billing. To
invite someone you need an account with an e-mail address; a guest can't.

If it fits, clone [the repository](https://github.com/spy4x/seed). For a wider choice, see
[ShipFast alternatives](/blog/shipfast-alternatives).

Still torn? Run the Next.js starter, invite your second e-mail address to the team and wait for the
message.
