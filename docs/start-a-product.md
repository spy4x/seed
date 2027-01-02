# Start a product: what belongs to Seed's own website

This page lists what a new product removes or replaces, because it describes Seed, its competitors
or its author's paid work.

You need:

- The product's repository, made as [Building a product on Seed](products.md#start-a-product) says.
- Its own name, domains, licence and privacy policy.

Seed's repository is also the home of seedsaas.com. A product that goes live with that content
would carry someone else's offer and prices, and claims about competitors it never checked.

Keep `.github/workflows/seed-sync.yml`, the browser workflow and `.github/workflows/release.yml`,
which [attaches the downloads to a release](releases.md). Add the product's
[`SEED_SYNC_TOKEN` secret](products.md#take-seeds-changes) for nightly updates.

## Find what is left

Every file that can hold a comment marks such a place with `Seed's own site: see
docs/start-a-product.md`. Images, `LICENSE`, `AGENTS.md` and the env file carry no mark.

```sh
git grep -n "Seed's own site"
```

Each row says what to do: **delete** it, **replace** it with the product's own, or **set** a value.
A file the product deletes or takes over goes into `.seed/skip`, so later syncs leave it out.
Tests follow the code: `apps/mpa/site.test.ts` and `e2e/mpa/` check some of these values.

The paths below are under `apps/mpa/` unless they say otherwise. `[[lang]]/` stands for
`routes/[[lang]]/`.

## The author and his paid work

| Do      | What                                                | Where                                                                                                                                                                                                                                                                                                                   |
| ------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Set     | The author's own site                               | `AUTHOR_URL` in `brand.ts`                                                                                                                                                                                                                                                                                              |
| Delete  | His prices and MVP offer                            | `hire.ts`, and its uses (below)                                                                                                                                                                                                                                                                                         |
| Delete  | The `/mvp` redirect                                 | `routes/mvp.ts`, `e2e/mpa/mvp.mpa.ts`                                                                                                                                                                                                                                                                                   |
| Delete  | The page for founders and its photo                 | `[[lang]]/for-founders.tsx`, `static/anton/`, its entry in `pages.ts` and `lighthouse/lighthouserc.json`, the `founders` card (`OG_IMAGES` in `site.tsx`, `screenshots/og-cards.ts`, `static/og/founders.png`), `ForFounders.*` keys in `i18n/site/`, `e2e/mpa/founders.mpa.ts`                                         |
| Delete  | The "Built with Seed" band and page                 | `built-with.ts`, `components/built-on-seed.tsx`, `[[lang]]/built-with.tsx`, its entry in `pages.ts` and `lighthouse/lighthouserc.json`, the footer link in `footerGroups` (`site.tsx`), `static/shots/pursekin-overview-*`, `BuiltOnSeed.*`, `BuiltWith.*` and `SiteFooter.builtWith` keys, `e2e/mpa/built-with.mpa.ts` |
| Replace | "For founders", "About Anton", "Built in public by" | `NAV_LINKS`, `footerGroups`, `SiteFrame` in `site.tsx`; the `founders-page` line in `static/analytics.js`                                                                                                                                                                                                               |
| Replace | The author and his company in structured data       | `PERSON_JSON_LD` in `site.tsx`                                                                                                                                                                                                                                                                                          |
| Replace | The "Who builds Seed" band and its photo            | The props of `<WhoBuilds>` (`components/who-builds.tsx`) in `routes/index.tsx` (the photo is `static/anton/photo-64.webp`), `HomeWho.*` keys                                                                                                                                                                            |
| Delete  | The home page's founders line and last question     | `HomeHero.founders` in `Hero`, `faq-build` in `FAQ` (`routes/index.tsx`), their keys                                                                                                                                                                                                                                    |
| Delete  | The "Have me build it" card                         | `HaveMeBuildIt` in `components/two-paths.tsx`, `TwoPaths.hire*` keys; the "Build it yourself" card then spans the row                                                                                                                                                                                                   |
| Replace | The "have it built" card                            | `components/pricing-ways.tsx`                                                                                                                                                                                                                                                                                           |
| Delete  | The founders link and its events                    | `error-page.tsx`, `founders-page`, `book-call` and `hire-me` in `docs/analytics.md`                                                                                                                                                                                                                                     |

`hire.ts` is also imported by:

- `[[lang]]/pricing.tsx` and `[[lang]]/for-founders.tsx`;
- `routes/index.tsx`, `components/two-paths.tsx` and `site.test.ts`.

The pricing FAQ on how `HIRE_PRICES.mvpFrom` is worked out goes with it.

## Seed's own pages and copy

| Do      | What                                                                       | Where                                                                                                                                                                  |
| ------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delete  | `/compare` and each `/compare/<slug>`, named competitors' prices           | `[[lang]]/compare.tsx`, `[[lang]]/compare/[slug].tsx`, `compare-data.tsx`, `components/compare-alternatives.tsx`, `compare-pages.test.ts`, `compare-posts.test.ts`     |
| Delete  | `/saas-launch-checklist`, with its footer link and privacy line            | `[[lang]]/saas-launch-checklist.tsx`, `launch-checklist.ts`, `islands/launch-checklist.tsx`, `islands/checklist-actions.tsx`, `LaunchChecklist*` keys in `i18n/site/`  |
| Delete  | Seed's blog posts, except `README.md`                                      | `libs/server/blog/seed-posts/`                                                                                                                                         |
| Delete  | The link cards of Seed's posts                                             | `libs/server/blog/seed-posts/og/`, drawn by `screenshots/blog-og.ts`, `screenshots/blog-og-card.ts` and `screenshots/blog-og.html`, tested by `e2e/mpa/og-card.mpa.ts` |
| Replace | Home, features, admin and pricing copy                                     | `routes/index.tsx`, `[[lang]]/features.tsx`, `[[lang]]/admin.tsx`, `[[lang]]/pricing.tsx`                                                                              |
| Rewrite | Every feature and feature page                                             | `features-data.tsx`, `feature-tiers.tsx`, `[[lang]]/features/[slug].tsx`                                                                                               |
| Replace | The admin page's list of modules                                           | `admin-modules.ts`, checked by `tests/admin-modules.test.ts`                                                                                                           |
| Delete  | The `/features/admin` redirect, with `/admin`                              | `routes/features/admin.ts`                                                                                                                                             |
| Replace | The blog's name and its one line                                           | `BLOG_NAME`, `BLOG_INTRO` in `blog.ts`: `Blog.name`, `Blog.intro` in `i18n/site/`                                                                                      |
| Replace | The `llms.txt` summary                                                     | `HOME_HEAD` in `routes/index.tsx`                                                                                                                                      |
| Replace | The testimonials' heading and lead, which name Seed                        | `Testimonials.title`, `Testimonials.lead` in `i18n/site/`                                                                                                              |
| Set     | The licence line of `llms.txt`                                             | "Source code" in `routes/llms.txt.ts`                                                                                                                                  |
| Replace | The privacy policy and terms                                               | `[[lang]]/privacy.tsx`, `[[lang]]/terms.tsx`                                                                                                                           |
| Set     | Icon and repository (the name is `PRODUCT_NAME` in `libs/domain/brand.ts`) | `SITE_ICON`, `REPOSITORY_URL` in `brand.ts`                                                                                                                            |
| Set     | App Store and Google Play links, once listed                               | `STORE_LINKS` in `brand.ts`; `/app` shows them                                                                                                                         |
| Set     | The product's name in the translators' guide                               | "Seed" in `i18n/TRANSLATING.md`: its opening lines and "Terms kept in English"                                                                                         |
| Replace | The newsletter's voice                                                     | Three keys in `i18n/site/` (below)                                                                                                                                     |
| Replace | Open Graph images                                                          | `static/og/`, drawn by `screenshots/og.html`                                                                                                                           |
| Replace | Browser frames titled `app.seedsaas.com/…`                                 | `routes/index.tsx`, `feature-tiers.tsx`, `components/features-visuals.tsx`                                                                                             |

Edit the website copy under `i18n/site/` at the repository root. Each folder holds English,
translations and their locks. The files directly under `i18n/site/` join them by language.

- Replace the product pitch in `home/` (including testimonials and feature tiers), `features/`
  (cards and overview), `feature-pages/` (individual features) and `pricing/` (with the demo
  catalog).
- Edit `blog/`, `newsletter/` and `shell/` (navigation and footer) for your brand. The founders,
  download, legal, error and search pages share `pages/`.
- Review `compare/`, `launch/` and `admin-tour/` when replacing or removing those pages.

List a folder in `.seed/skip` only when the product owns all its copy and has replaced or removed
every page that uses it. A retained Seed page may need a new English key from a later sync.

**`/compare` has more parts.** Also delete:

- its entries in `pages.ts` (`/compare` and the `COMPARE_PAGES` ones);
- its `OG_IMAGES` key and image `static/og/compare.png`;
- its `SECTION_PAGES` entry and its `SEARCH_ALIASES` in `search.ts`;
- the compare routes and paths in `site.test.ts`, `search.test.ts` and `rtl.test.ts`;
- the `compare-source` event in `docs/analytics.md`;
- `e2e/mpa/compare.mpa.ts`, which also walks `/compare/shipfast`;
- the links to it:
  - "Compare" in `site.tsx`;
  - "How Seed compares" in `[[lang]]/features.tsx` and `[[lang]]/features/[slug].tsx`;
  - "the comparison" in `routes/index.tsx`.

**Your own plans on /pricing.** Seed is free, so its `/pricing` shows no plans: the demo's plans
sit under billing on `/features` (`FeatureDemoPlans`), as an example.

A product sells its own, so it removes `<FeatureDemoPlans />` and its `billing` line from
`[[lang]]/features.tsx`. It puts `<PricingDemoPlans />` after `<PricingWays />` in
`[[lang]]/pricing.tsx`. That component is `components/pricing-demo-plans.tsx`. The table reads the
plans from `libs/domain/billing`. Point the `FeatureBilling.catalog` link in `feature-tiers.tsx`
back at `/pricing`. In every language, change that message to name the pricing page instead of
"the plans table below".

A product that sells a [founding rate](billing.md#sell-a-founding-rate) passes the offers its
`/pricing` handler already reads, `<PricingDemoPlans offers={data?.offers} />`, and removes the
`GET` handler from `features.tsx`, which then shows no price.

**The price on sign-up.** While billing is on, sign-up says "You start on the free plan." above the
email field, with a link to `/pricing`. A product whose accounts start differently, such as with a
trial, replaces that sentence: `AuthScreen.price` in every file of `i18n/app/auth/`, then
`deno task i18n:stamp`. The link's text is a message of its own, `AuthScreen.seePricing`. The line
never shows with billing off, in the demo, to an invited person or in the iOS and Android apps.

**The try buttons.** Every "try" button of the website opens `/try`. The public demo asks a new
visitor to confirm after reading the demo notice. Other sites start the guest account on arrival.
It works while guests are on ([guests](guests.md)) and sign-up is open, or `DEMO_ORIGIN` names a
demo on its own host
([demo](demo.md#a-demo-on-its-own-host)). The band that closes a page is `CtaBand`
(`components/cta-band.tsx`):

- With guests or a demo,
  `<CtaBand ask="account" demoHref={spa.try} signUpHref={spa.signUp} signInHref={spa.signIn} />`
  shows the demo first and the sign-up second.
- With `GUEST_MODE=false` and no `DEMO_ORIGIN`, `spaLinks` leaves `spa.try` undefined. The
  website offers sign-up instead and omits secondary demo links. The same band above then shows
  only the sign-up button.
- With `SIGN_UP=invite`, `spaLinks` leaves `spa.signUp` undefined, so the same band offers
  sign-in in the sign-up's place.

The band's own lead promises nothing about a demo. Seed's pages pass `CtaBand.seedLead`, which
promises a guest account with sample data: drop it, or pass your own `lead`.

**The blog.** Delete Seed's posts, covers and link cards. Keep `README.md` and your own posts.
Whether you publish in the admin app or from files, put `libs/server/blog/seed-posts/` on its
own line in `.seed/skip`. Skipping individual files lets later syncs bring in new Seed posts,
covers and cards. The shared loader `libs/server/blog/seed-posts.ts` still gets updates.

A product writes its posts in the admin app,
and deletes the `og:blog` task in `apps/mpa/deno.json` with the cards' script. Or it
[keeps its posts as files](blog.md#posts-kept-as-files) in the same folder, and keeps the task and
the script that draw their cards.
The Lighthouse run measures fixture posts of its own (`lighthouse/posts/`), so the posts it reads
needs no change.

**The Lighthouse pages.** `lighthouse/lighthouserc.json` measures Seed's own addresses besides the
shared ones. Delete those of pages the product deleted, and point the rest at the product's own:

- `/compare`, `/compare/shipfast` and `/pt-BR/compare`, gone with the compare page;
- `/admin`, if the product drops the admin panel's page;
- `/features/sign-in`, `/features/realtime` and `/features/shortcuts`. Replace them with the
  product's own feature slugs, from `features-data.tsx`;
- `/docs/get-started` and `/docs/capacity`: Seed's own guides. Replace them with guides from the
  product's `docs-list.ts`;
- `/docs/api`: the token API's reference page, not a guide. With `NOTES=false` it answers 404,
  so delete it until the product documents its own token routes
  ([Adding routes for a product](token-api.md#adding-routes-for-a-product)).

A pull request measures only `QUICK_PATHS` in `lighthouse/quick.ts`:

- the home page, `/pricing` and the fixture blog post;
- `/docs` and `/app`.

Each must stay in `lighthouserc.json`, or the check fails.

**Keep `/changelog` and `/docs`.** They read the product's own history and guides. In
`changelog-overrides.ts`, set `CHANGELOG_START` to the full hash of the commit that copied Seed
in, so `/changelog` lists only the changes after it. Empty `CHANGELOG_OVERRIDES`, whose
numbers are Seed's pull requests.

The file is the product's own now:
list `apps/mpa/changelog-overrides.ts` in `.seed/skip`, so Seed's later wording never reaches it.
Replace the "built by one developer" line in `[[lang]]/changelog.tsx`.

**The product's own guides.** `/docs` publishes the guides listed in `docs-list.ts`, which holds
nothing else:

- each guide's import, file, address and line on the index, in groups, and, optionally, the
  `pictures` it draws;
- `DOCS_INDEX`, the index's title, description and intro.

The index puts the list's first guide above the groups. `docs-site.ts`, the index page and the
tests read everything from that list and stay Seed's, so the product keeps taking their fixes.
The home page and the launch checklist link `/docs/get-started` only while the list has a guide
at `get-started`: without one, the home page draws no guide button and the checklist links `/docs`.

1. Write the product's guides. They may live in a folder of their own, such as
   `docs/<product>/install.md`; a relative link resolves from the guide's folder, and a link to
   another listed guide opens its page.
2. Replace `docs-list.ts` with the product's guides and its own `DOCS_INDEX`. List
   `apps/mpa/docs-list.ts` in `.seed/skip`.
3. Replace the `!docs/…` lines in `/.dockerignore` with the product's files. Do the same for the
   `docs/…` lines in `/infra/deploy/include.txt`. Keep `docs/token-api.md` in both. For a
   guide in a folder, `include.txt` also needs a line for the folder, such as `docs/<product>/`,
   since rsync skips a file whose folder it was not told to enter. `tests/deploy-list.test.ts`
   fails when a file `.dockerignore` lets in is missing from `include.txt`. A picture needs the
   same two lines as its guide. A sync that changes these two lists may conflict; keep the
   product's lines.
4. In `/.woodpecker/ci-browser.yml`, add the folder, such as `docs/<product>/*.md`, to the
   Lighthouse step's `path` list. Put it next to `docs/*.md`, so a pull request that changes a guide
   measures the site. A picture must sit directly in `docs/`, not in a subfolder, since the site
   serves it at `/docs/<name>`; `docs/*.svg` is already in that list.

`apps/mpa/docs-site.test.ts` and `tests/dockerignore.test.ts` check each listed guide: its import
and its lines in both deploy lists.

**The newsletter keys** are `NewsletterPage.lead`, `NewsletterPage.subscribeDescription` and
`NewsletterOff.lead`. Replace the Releases on GitHub button too. Their uses in `subscribers.tsx`
are marked.

**A website frame of its own.** A product that replaces `SiteFrame` keeps Seed's newsletter
confirm and unsubscribe pages, the ones a mailed link opens, without copying their token flow.
`apps/mpa/token-pages.tsx` builds their handlers from a frame the product passes. The frame gives
how to draw a page, the screens' `localize`, `onward` and `language`, and its "newsletter off" page.
The flow itself (the API calls, the statuses, `Retry-After`, `Referrer-Policy`, the redirect after a
finished step) stays Seed's, so a sync brings its fixes:

```tsx
const frame: TokenPageFrame = {
  screen: () => ({ localize, onward: { href: `/`, label: `Back to the shop` } }),
  render: (ctx, page, init) =>
    ctx.render(<ShopFrame path={page.path}>{page.screen}</ShopFrame>, init),
  off: (ctx, page, init) =>
    ctx.render(
      <ShopFrame path={page.path}>
        <Off />
      </ShopFrame>,
      init,
    ),
}
export const confirmHandlers = createSubscriptionConfirmHandlers(frame)
export const unsubscribeHandlers = createUnsubscribeHandlers(frame)
```

The screens read their words through `I18nContext`, so `render` can wrap `page.screen` in a
provider with the product's translator.

## Pictures and videos

| What                       | Where                                                     | Recorded by                                              |
| -------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| Website screenshots        | `static/shots/`                                           | `screenshots/capture.ts`                                 |
| The admin video            | `media/video/admin-panel.*`, `static/video/admin-panel-*` | `deno task video:admin`                                  |
| The four feature loops     | `media/video/*-loop-*`, `static/video/*-loop-*`           | `deno task loops` in `apps/mpa` (`screenshots/loops.ts`) |
| The home page's demo video | `media/demo/` at the repository's root, also the README's | `deno task demo-video`                                   |
| README pictures            | `docs/screenshots/`                                       | `docs/screenshots/record.ts`                             |

Replace each of these with the product's own, or delete it with its uses. The website still starts
without `media/demo/`, `media/video/` or the `covers/` and `og/` folders in
`libs/server/blog/seed-posts/`: their files answer 404, and the server logs one warning for each
missing folder. Its Node and Bun images build without any of the four.

`deno task video:admin`, run from the repository's root, records the video with
`docs/screenshots/admin-video.ts`. It prints the files' length and sizes: write them, the date and
the transcript into `admin-video.ts` (this one under `apps/mpa/`), which the website reads for the
line under the player and the structured data.

The feature loops show Seed's own app. `loops.ts` names them and `components/feature-loop.tsx`
draws them on the website: replace both with the product's own clips, or delete them with the
`loops` task and their uses. The GitHub social preview says `seedsaas.com` too; replace it.

## The product's name, icon and colour in the apps

| File                      | What says "Seed"                                                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `libs/domain/brand.ts`    | `PRODUCT_NAME`, the one place: the brand marks, the manifest, both apps' tab titles, the website's `SITE_NAME` and the newsletter's letters |
| `apps/spa/index.html`     | `<title>` and `apple-mobile-web-app-title`                                                                                                  |
| `apps/admin/index.html`   | `<title>`                                                                                                                                   |
| `libs/ui/shell/frame.tsx` | The `Icon` of the `BrandMark`                                                                                                               |
| `apps/android/`           | The Android app's name and app id ([The Android app](android.md#make-it-the-products-app))                                                  |
| `apps/ios/`               | The iOS app's name and bundle id ([The iOS app](ios.md#make-it-the-products-app))                                                           |

The browser specs read `PRODUCT_NAME`, so they pass unchanged after a rename. These unit tests
check the name: `libs/ui/admin/frame.test.tsx` and `libs/ui/profile/account.test.tsx`.

**MCP server names.** Changing `PRODUCT_NAME` leaves `MCP_SERVER_INFO.name` in
`apps/api/routes/token-api.ts` at `seed`. Change it to your product's name, for example
`orchard`. The [operator server](operator-mcp.md) adds `-operator` automatically.
Use an MCP client to connect locally to [`/api/v1/mcp`](mcp.md) with a personal token and
to `/api/admin/mcp` with an operator token. Check `result.serverInfo.name` in the `initialize`
responses. Expect `orchard` for the personal server and `orchard-operator` for the operator.

The pictures carry no mark. Replace each with the product's own, at the same size and name:

| Picture                 | Files                                                                                               |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| The app's favicons      | `apps/spa/public/favicon.svg`, `favicon.ico`, `favicon-96x96.png`                                   |
| The home screen icons   | `apps/spa/public/apple-touch-icon.png`, `img/android/`, `img/pwa/`                                  |
| The admin app's favicon | `apps/admin/public/favicon.svg`                                                                     |
| The website's favicon   | `apps/mpa/static/favicon.svg`                                                                       |
| The Android app's icon  | `apps/android/android/app/src/main/res/mipmap-*/` ([how](android.md#make-it-the-products-app))      |
| The iOS app's icon      | `apps/ios/ios/App/App/Assets.xcassets/AppIcon.appiconset/` ([how](ios.md#make-it-the-products-app)) |

**The brand colour.** Seed's purple, hue 305°, is `--color-primary` and `--color-accent` in
`libs/ui/brand.css`, which the app, the admin app and the website all load. Set the product's own
there, and its hex value as `MAIL_ACCENT` in `libs/server/jobs/subscriber-issue.ts`: mail clients
read no `oklch()`, and the newsletter's buttons take it. The newsletter's header shows
`PRODUCT_NAME` and the app's `favicon-96x96.png`.

## Settings

| Do      | What                                       | Where                                                                                                                                                  |
| ------- | ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Set     | The crawler policy                         | `ROBOTS_POLICY` in `apps/mpa/config.ts`                                                                                                                |
| Set     | The languages the website serves           | `SITE_LANGUAGES` in `libs/domain/identity/preferences.ts`                                                                                              |
| Set     | Analytics ids ([Analytics](analytics.md))  | `MPA_UMAMI_ORIGIN`, `MPA_UMAMI_WEBSITE_ID` in the env file                                                                                             |
| Set     | Domains and the demo ([demo](demo.md))     | `MPA_DOMAIN`, `DOMAIN`, `DEMO_MODE` in the env file                                                                                                    |
| Set     | The address the Android app opens          | `server.url` in `apps/android/capacitor.config.json`: `https://` and `DOMAIN`                                                                          |
| Set     | The address the iOS app opens              | `server.url` in `apps/ios/capacitor.config.json` and `WKAppBoundDomains` in `apps/ios/ios/App/App/Info.plist` ([how](ios.md#make-it-the-products-app)) |
| Set     | A website with no customers                | `SPA=false` ([Without the SPA](apps.md#without-the-spa))                                                                                               |
| Replace | What the demo's banner asks a guest to try | `apps/spa/src/guest-task.ts`, its test and `GuestScreens.demoTask` in `i18n/app/guests/`                                                               |
| Set     | A product without the notes example        | `NOTES=false` and `SPA_NOTES=false` (below)                                                                                                            |
| Set     | Where release images go                    | `IMAGE_PREFIX` in `.woodpecker/release.yml`                                                                                                            |
| Set     | The optional billing guide link            | `ADMIN_BILLING_SETUP_URL` in `apps/admin/src/modules/billing/module.tsx`                                                                               |
| Set     | The Stats guide link                       | `ADMIN_STATS_SETUP_URL` in `libs/ui/admin/stats-screen.tsx`                                                                                            |
| Set     | The app events guide link                  | `ADMIN_APP_EVENTS_SETUP_URL` in `libs/ui/admin/stats-activation.tsx`                                                                                   |

`NOTES=false` turns the notes example off while its files stay as Seed has them, so later syncs
merge cleanly. The API then answers 404 to every note and note attachment route, including the
personal-token API's note routes, and refuses their operations over the socket and `/api/call` as
unknown ones. The personal-token API (`/api/v1`) itself stays on, for the product's own routes
([Adding routes for a product](token-api.md#adding-routes-for-a-product)), and a token may no longer
send a note message. Tags stay on: a product tags its own records without the
notes, so `/api/groups/:groupId/tags` and the `tag.*` operations keep working (a tag's note count is
0). The changes pull and the Telegram bot's `/notes` leave the notes out too, and the admin app's
group page shows no note widgets and no note count, and no Files tab or file count unless the
product serves another attachment kind, but keeps the tag count
([admin-modules.md](admin-modules.md#what-an-operator-may-see)); its dashboard shows no Notes card,
the group list no Notes column, and the audit log's event filter offers no note or file event, but
keeps the tag events. Moving a group's data moves its tags and leaves its notes where they are, and
a new account gets no welcome note. A person's data export, a group's export file and spreadsheets
leave the notes and attachments out but keep the tags, and a group import writes a file's tags and
skips its notes (the worker reads `NOTES` too, for the data export and the welcome note). The
website reads it as well: `/docs/api`, the personal-token API's reference, answers 404 in every
language, and no footer, docs card, guide, sitemap or `llms.txt` links it. The tables and migrations
stay, as the catalog's do. Unset or anything but `false` keeps the notes on.

Set `SPA_NOTES=false` with it, for the app's screens: the rail, the palette and the keyboard
shortcuts then offer no notes, `/notes` shows the not-found page, sign-in and an
accepted invitation open the overview, the overview shows no note widgets, and the API token
screens show no link to the website's API reference, which answers 404 then. The tags stay:
`/tags`, the rail's Tags (in Notes' place, out of the account menu), the palette's Tags and New
tag, `g t`, and the tags' device copy and queue, so a tag made offline is sent later; the tags
page and the tag editor show no note counts, and a tag's delete confirmation names no notes. A
group's empty Activity tab does not mention notes. A new account's
first steps sit on the overview instead, with no note step and no tour stop on the notes, and
"Download my data" names the profile and groups only. The app's billing screen shows no plan lines,
but the plans in `libs/domain/billing/plans.ts` still list notes and files (`features`, `limits`).
The website's plans table shows them. Write your own. The personal API tokens stay, as their API
does: the profile, the palette and `/tokens/new` still offer them. The notes import is hidden:
the notes menu and the palette offer no "Import notes…", and `/imports/new?kind=notes` shows the
not-found page. The demo still names notes.

Create [the first operator](operator-access.md#the-first-operator) from the server checkout
in `PATH_ON_SERVER`. Replace `seller@example.com` with your address. No mail is needed.

```sh
deno task compose exec worker deno task operator:create seller@example.com
```

## The repository's own files

- **Replace** the demo and website links, the CI badges, the author section and the admin video
  link in `README.md`.
- **Set** the licence holder in `LICENSE`. A product under another licence replaces `LICENSE`
  with its own and keeps Seed's MIT notice, which the MIT licence requires for the copied code, in
  a file of its own, such as `LICENSES/MIT-seed.txt`. It also changes "under the MIT licence" in
  the licence line of `routes/llms.txt.ts` (above).
- **Delete** `AGENTS.seed.md`, which holds the rules of Seed's own repository, and the lines in
  `AGENTS.md` and `CLAUDE.md` that name it. List it and `CLAUDE.md` in `.seed/skip`, as
  [step 3](products.md#start-a-product) says.
- **Keep** `AGENTS.md`, and write the product's own rules in a section of their own at its end, so
  each sync still brings Seed's changes to the rest of the file.
- **Edit or delete** `.claude/skills/recapture-shots`, the skill for Seed's own pictures, as
  [Seed's agent skills](products.md#seeds-agent-skills) says. Keep the other skills.
- **Set** the product's own repository in the GitHub links of `CONTRIBUTING.md`, and create the
  `good first agent task` label there: a copy of the repository does not bring labels.
- **Set** the product's own website address and contact in `SECURITY.md`.

## Next

- [Building a product on Seed](products.md): take Seed's later changes.
- [Deploy](deploy.md)
