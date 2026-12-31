---
slug: shipfast-vs-supastarter-vs-makerkit
language: en
title: "ShipFast vs Supastarter vs MakerKit, and a free alternative"
seoTitle: "ShipFast vs Supastarter vs MakerKit: prices, licences, stack"
description: "ShipFast, Supastarter and MakerKit side by side: price, licence, stack, auth, billing, teams and hosting, with sources. When each wins, and a free option."
tldr:
  - ShipFast costs $199 to $299 once and suits a Next.js product that single people pay for.
  - Supastarter ($249 to $1,499) and MakerKit ($349 or $649) are built for teams, with organizations, roles and seat billing.
  - All three are paid and closed source. Seed is free and MIT-licensed, with teams and per-member Stripe billing, on your own server.
  - Two of the three showed discounts on 18 December 2026, so check the price on the day you buy.
topic: Questions
intro: "Three paid SaaS kits, one question: which one is worth the money? I put ShipFast, Supastarter and MakerKit in one table, with a source and a date for every fact, and added the free one I build."
cover: covers/shipfast-vs-supastarter-vs-makerkit.svg
coverAlt: "Three toolboxes of different sizes on a wooden shelf, each with a blank price tag, beside an open violet seed packet and a sprouting seedling."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

ShipFast vs Supastarter vs MakerKit comes down to who pays you. ShipFast ($199 to $299, paid
once) is a Next.js kit for products that single people pay for, and it lists no teams.
Supastarter ($249 to $1,499 once) and MakerKit ($349 or $649 once at list price) are built for
products sold to teams, with organizations, roles and seat-based billing. All three are paid and
closed: you get access to a private GitHub repository. The free alternative with teams and
billing is Seed, an MIT-licensed starter on Hono, Preact and Postgres.

I build Seed, so I am not neutral. That is why every fact about the three kits links to the
vendor's own page, and why each of them gets a section on when it is the better pick. I read
every page on 18 December 2026. Something changed since?
[Open an issue](https://github.com/spy4x/seed/issues) and I will fix it.

## ShipFast, Supastarter, MakerKit and Seed side by side

| Feature          | [ShipFast](https://shipfa.st/)               | [Supastarter](https://supastarter.dev/pricing)                | [MakerKit](https://makerkit.dev/pricing)                 | [Seed](https://github.com/spy4x/seed)                          |
| ---------------- | -------------------------------------------- | ------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------- |
| Price            | $199, $249 or $299 once                      | $249 (sale), $799 or $1,499 once                              | $349 or $649 once (shown at $226.85 or $421.85)          | Free                                                           |
| Licence          | Paid; no reselling or redistributing the kit | Paid; no redistribution; a public repository needs permission | Paid; no open-sourcing; one licence per freelance client | MIT                                                            |
| Framework        | Next.js                                      | Next.js or TanStack Start, sold separately                    | Next.js 16, TanStack Start or React Router 8             | Hono API, Preact apps; Deno, Node.js or Bun                    |
| Database         | MongoDB or Supabase                          | PostgreSQL with Prisma or Drizzle                             | Supabase, or any Postgres with Drizzle or Prisma         | Postgres                                                       |
| Sign-in          | Google and magic links                       | Password, passkeys, magic links, OAuth, 2FA                   | Password, magic links, passkeys, OAuth, MFA              | Password, passkeys, Google, GitHub, email codes, second factor |
| Billing          | Stripe or Lemon Squeezy                      | Stripe, Polar, Creem or Dodo Payments                         | Stripe, Lemon Squeezy or Paddle; flat, per seat, metered | Stripe, per member                                             |
| Teams and roles  | Not listed                                   | Organizations, roles, seat-based billing                      | Teams, roles, invitations                                | Groups, roles, invitations                                     |
| Languages (i18n) | Not listed                                   | Yes                                                           | Yes                                                      | Nine, Arabic right to left                                     |
| Hosting          | Vercel named as a free option                | Vercel and serverless, or Docker                              | Vercel, Cloudflare, Docker, a VPS or Railway, by kit     | One Linux server, Docker Compose                               |
| Source code      | Private repository                           | Private repository                                            | Private repository; the free Lite kit is public          | Public repository                                              |
| GitHub stars     | Private repository                           | Private repository                                            | Private repository (Lite: 469)                           | 33                                                             |

Lemon Squeezy no longer takes new sign-ups and
[shuts down on 31 March 2027](https://www.lemonsqueezy.com/).

Checked on 18 December 2026. "Not listed" means the vendor's pages do not mention it, not that
nobody could add it. The licence rows quote the
[ShipFast licence](https://shipfa.st/license), the
[Supastarter licence](https://supastarter.dev/legal/license) and the
[MakerKit pricing FAQ](https://makerkit.dev/pricing). MakerKit's billing row comes from its
[billing docs](https://makerkit.dev/docs/next-supabase-turbo/billing/overview); its home page
shows Polar too. The star counts come from GitHub's API:
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) and
[Seed](https://github.com/spy4x/seed).

## What does each kit cost, exactly?

Prices on all three pages move, and two of them were on sale when I checked. The details:

- **ShipFast**: Starter $199, All-in $249, and $299 with Marc Lou's CodeFast course, each next to
  a crossed-out price ($299, $349, $648). "Pay once. Build unlimited projects!"
- **Supastarter**: Solo is $249, "reduced from $349, through December 31, 2026", for one
  developer. Startup is $799 for up to five developers, Agency $1,499 for up to ten, with white
  label and client projects. "One-time purchase. Lifetime access."
- **MakerKit**: Pro (one developer) lists $349 and Teams (up to five) $649, but on 18 December the
  page showed $226.85 and $421.85, without saying why or until when. A separate Cloudflare kit
  launches at $199 and $399. "No subscription, no per-app fees."

So the cheapest way in is ShipFast Starter, and the most expensive is Supastarter Agency. The gap
between them is $1,300, which buys a lot of coffee, or one very confident logo.

## What do the licences let you do?

None of the three lets you publish what you build as open source without asking. ShipFast's
licence forbids you to "resell or redistribute the ShipFast boilerplate as a standalone product".
Supastarter lets you "sell any number of end products", but a public repository needs "the
permission of the original author". MakerKit is the strictest: its paid kits "use a commercial
license that does not allow publishing the codebase", freelancers need "each client to hold their
own license", and "MakerKit does not offer refunds for source-code purchases".

Seed is MIT: sell it, fork it, open-source it, give it to a client. That is the whole licence
section, which is the nice thing about MIT.

## Which one should you pick?

My verdict, as fair as someone with a horse in the race can be:

- Selling to single people, on Next.js, and want to launch this weekend: **ShipFast**. It is the
  cheapest and the smallest, and it does not pretend to be more.
- Building products for clients, or paid through Creem or Dodo Payments: **Supastarter**.
- Selling to companies on Supabase, or want the most framework choice: **MakerKit**.
- Selling to companies and want no licence fee, no closed code and a fixed hosting bill:
  **Seed**.

If you want a longer list for one kit, I compared each with its alternatives:
[ShipFast alternatives](/blog/shipfast-alternatives),
[Supastarter alternatives](/blog/supastarter-alternatives) and
[MakerKit alternatives](/blog/makerkit-alternatives). And Seed against each, feature by feature:
[ShipFast](/compare/shipfast), [Supastarter](/compare/supastarter),
[MakerKit](/compare/makerkit).

## When is each paid kit the better pick?

**ShipFast** wins when you want Next.js and its ecosystem, a landing page, payments and a blog
live fast, and a big crowd to ask: the page counts 8,456 makers and a Discord of 5,000+. It is
also the only one of the four that runs on MongoDB.

**Supastarter** wins when you get paid through Creem or Dodo Payments. It takes both, plus Stripe
and Polar, while Seed takes only Stripe and MakerKit's
[billing docs](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) name Stripe, Lemon
Squeezy and Paddle. It wins for an agency, since the Agency licence covers client projects and
white label for up to ten developers. And it deploys to Vercel or serverless, which Seed does not.

**MakerKit** wins when you want Supabase, with permissions enforced in the database policies as
well as in the app, or metered billing, which Seed does not have. It also has the widest choice
of frameworks (Next.js, TanStack Start, React Router), a Cloudflare kit with an Expo mobile app,
and rules, skills and an MCP server for coding agents.

## Where does Seed fall short?

Seed is free, but it is not free of trade-offs:

- It is young, and mostly built by one person: me. 33 stars is a small crowd next to ShipFast's
  thousands of buyers.
- Billing is Stripe only. No Polar or Paddle, and no metered plans.
- It needs a server you control. No Vercel, no serverless functions.
- It is Hono and Preact, not Next.js. If your team lives in Next.js, every other column of the
  table is closer to home.

What you get in return: groups with roles, per-member billing, passkeys and a second factor,
nine languages, an admin panel and an offline app, all MIT, on one server at a fixed monthly
price. The fastest way to judge it is to click through it:
[the demo at app.seedsaas.com](https://app.seedsaas.com) is the app you get on day one, with
made-up people in it.

None of these four kits will find your customers. I checked every page twice, it is not in
there.
