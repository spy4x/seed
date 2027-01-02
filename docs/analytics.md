# Website analytics

The public website (`apps/mpa`) can count visits and clicks in a self-hosted
[Umami](https://umami.is). It is off until you turn it on. Umami sets no cookies and stores no
personal data, and the tracker honours Do Not Track. The app (the SPA) sends five events of its
own, and only when you set its own website id ([The app's events](#the-apps-events)).

## Turn it on

1. Add the website in your Umami and copy its id.
2. Set both values in the env file and deploy (`deno task deploy`):

   ```
   MPA_UMAMI_ORIGIN=https://stats.example.com
   MPA_UMAMI_WEBSITE_ID=<the website id>
   ```

   Set both or neither: the website refuses to start with one alone. The id is written into every
   page, so it is not a secret.
3. [Preview the website goal and funnel](#configure-website-reports). Add any other reports
   you need in Umami.
4. Update the privacy page (`apps/mpa/routes/[[lang]]/privacy.tsx`) if your setup differs: it
   describes this one.

With both values set, every page has one deferred script, the website's own `/analytics.js`. Half
a second after the page has finished loading (its `load` event), that script adds Umami's
`/script.js` from `MPA_UMAMI_ORIGIN`, so the tracker does not delay the largest paint. The
content security policy allows that origin in `script-src` and `connect-src`, and nowhere else
([security-headers.md](security-headers.md)). The tracker counts only on `MPA_DOMAIN`
(`data-domains`), so a local copy run with production values sends nothing. Umami drops known bots
on its server. Pages work the same without either script. The build serves `/analytics.js` without
its comments.

The cost: a visit that ends before the tracker has loaded is not counted. A click on a
`data-umami-event` link or button and a header search made before the tracker has loaded are not
counted either. The events `/analytics.js` sends itself wait for the tracker, and are lost only
when the visitor leaves first or the tracker fails to load.

The tracker omits URL fragments from new visits (`data-exclude-hash`), so Umami counts
`/for-founders#main` and `/for-founders` as the same page. Past records stay unchanged.

A page whose address carries a `token` (a newsletter mail's confirm or unsubscribe link) loads
neither script, so the token never reaches Umami. The page it redirects to after the click has no
token, and is counted.

## How events are sent

- **Clicks on links and buttons the website draws**: Umami's own `data-umami-event` attribute,
  with properties as `data-umami-event-<name>`. Umami sends them; no code of ours runs.
- **Links the shared header and footer draw**, which take no attributes: `/analytics.js` names a
  click on a link without `data-umami-event` from where it goes (the list below).
- **Forms, a page shown, and the video**: `/analytics.js`, from the markers
  `data-analytics-submit` (with `data-analytics-field`), `data-analytics-view` and
  `data-analytics-video`. A page shown counts once, on the visit that arrived there, not on a
  reload or a back/forward visit.
- **The header's search** (Ctrl/⌘+K): the island itself (`apps/mpa/islands/site-search.tsx`),
  through `SiteSearch`'s `onSearched`, once per palette session: when a result is chosen or the
  palette closes. It calls the tracker, `window.umami`, so it sends nothing while analytics is off
  (no tracker is loaded), before the tracker has loaded, when it was blocked, or for a palette
  closed with nothing typed, and a tracker that throws never breaks the search. The `/search` page,
  which works without JavaScript, counts no search.

Event names are kebab-case. Umami stores the page of every event, so a name never repeats the page.

## Events

<!-- Seed's own site: see docs/start-a-product.md (hire-me, founders-page, book-call,
compare-source) -->

| Event                     | Properties                                                                  | When                                                                                                                                                                                                           |
| ------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `try-demo`                | `from`                                                                      | A link to the demo's sign-up: header, hero, closing band, 404 page, footer                                                                                                                                     |
| `sign-in`                 | `from`                                                                      | The footer's sign-in link; with `SIGN_UP=invite`, also the buttons that ask to sign in                                                                                                                         |
| `sign-up`                 | `from`                                                                      | "Create an account" in a closing band; with guests off and no demo, also the header, hero and 404 page buttons. None with `SIGN_UP=invite`                                                                     |
| `github`                  | `from`                                                                      | A link into the GitHub repository that names no other event                                                                                                                                                    |
| `read-code`               | `from`                                                                      | A link to a part of the code or its docs ("Read the code", the deploy guide)                                                                                                                                   |
| `hire-me`                 | `from`                                                                      | A button or link to antonshubin.com's MVP page ("The full offer" on `/for-founders`)                                                                                                                           |
| `founders-page`           | `from` (`nav`, `footer`, `error`, `pricing`, `hero`, `paths`, `who`, `faq`) | A link to `/for-founders`; the header's and footer's are named by `/analytics.js`, the home page's four by where they sit (the hero's line, the "Have me build it" card, "Who builds Seed", the last question) |
| `book-call`               | `from` (`top`, `end`)                                                       | A "Book a free 30-minute call" button on `/for-founders`                                                                                                                                                       |
| `compare-source`          | `product`                                                                   | A source link of a compared product on `/compare` and `/compare/<slug>`                                                                                                                                        |
| `on-this-page`            | `section`                                                                   | A link of the "On this page" list (`/features`, `/privacy`, `/terms`)                                                                                                                                          |
| `outbound-link`           | `url`, `from`                                                               | Any other link to another site                                                                                                                                                                                 |
| `internal-link`           | `to`, `from`                                                                | A link within the website that names no event (header, footer, cards, text links)                                                                                                                              |
| `pricing-plan`            | `planId`                                                                    | A demo plan's "Try in the demo" form on `/pricing`                                                                                                                                                             |
| `newsletter-subscribe`    |                                                                             | A newsletter form submitted (home page, footer, `/subscribe`). The bot check's second step is not counted again                                                                                                |
| `newsletter-sent`         | `path`                                                                      | The page that says the confirm mail is on its way                                                                                                                                                              |
| `newsletter-confirmed`    | `path`                                                                      | The page after the confirm link worked                                                                                                                                                                         |
| `newsletter-unsubscribed` | `path`                                                                      | The page after an unsubscribe                                                                                                                                                                                  |
| `not-found`               | `path`                                                                      | The 404 page                                                                                                                                                                                                   |
| `error-page`              | `path`                                                                      | The 500 page                                                                                                                                                                                                   |
| `admin-video-play`        |                                                                             | The first play of the admin panel video in a page view                                                                                                                                                         |
| `admin-video-progress`    | `percent` (25, 50, 75, 100)                                                 | Each quarter of the video watched, once per page view                                                                                                                                                          |
| `admin-video-ended`       |                                                                             | The video played to its end                                                                                                                                                                                    |
| `admin-video-download`    | `from` (`player`, `transcript`)                                             | A link to the MP4                                                                                                                                                                                              |
| `admin-transcript-jump`   |                                                                             | "Read what the video shows" on `/admin`                                                                                                                                                                        |
| `features-admin-video`    | `from` (`lead`, `still`)                                                    | A link from `/features` to the video on `/admin`                                                                                                                                                               |
| `home-admin-card`         |                                                                             | The admin card on the home page                                                                                                                                                                                |
| `search`                  | `query`, `count`                                                            | A header search that listed something: the trimmed query (at most 64 characters) and how many rows it listed                                                                                                   |
| `search-no-results`       | `query`, `count` (0)                                                        | A header search that found nothing and offered the fallback commands                                                                                                                                           |

`from` names the place on the page: `header`, `footer`, `hero`, `cta` (the closing band), or a
section's own name. For a link `/analytics.js` names, it is `header`, `footer`, or the `id` of the
nearest element that has one.

## Configure website reports

1. In the operator's ignored `infra/envs/.env.signals`, set `UMAMI_API_URL` to your trusted
   Umami origin, `MPA_UMAMI_WEBSITE_ID` to the public site's id, `UMAMI_API_TOKEN` to a token
   with permission to list its reports, and `SIGNALS_GOAL_EVENT` to `try-demo`. Environment
   values take precedence. Keep the token out of the browser and command line.
2. For a product, edit `websiteLinks` in `libs/server/signals/reports.ts` to match the header,
   hero and closing banner. Use public destination labels or paths and the exact
   `data-umami-event` names. Omit origins, queries, personal data and secrets. This list
   describes the links and never changes tracking. Set the goal to one listed event.
3. Run `deno task signals:reports`. It reads saved reports and previews changes. Check which
   clicks count. If three links lead to sign-up but only the banner sends `sign-up`, that
   goal misses the other two. Every occurrence of the selected event on the website counts,
   including links outside the list. A click shows intent. Account creation (`signed-up`), trial
   starts (`trial-started`) and upgrades (`upgraded`) belong to the separate app id. Verify
   payments in billing.
4. Reserve the distinct names `Signals website goal` and `Signals website funnel`. An existing
   match will be edited, even if created by hand. Resolve collisions first. Keep the names
   stable when changing events. The funnel starts on any page and allows 60 minutes for the
   goal. Other names stay untouched and nothing is deleted.
5. Only to save, use a token allowed to edit this site's reports for this run and run
   `deno task signals:reports --apply`. Run one operator at a time. A failure can leave earlier
   writes in place. Preview again before retrying. After success both should be unchanged.
   The daily review never applies reports.

To verify tracking, use a consenting test visit with Do Not Track off. Open the home page,
click the header demo link once and check for `try-demo` in Umami's website events for that
period. Check the goal and funnel after processing. With Do Not Track on, expect no event.
Missing credentials skip web collection. An unset goal leaves the count unknown. A successful
read with no matching events gives zero. A quiet period alone cannot validate the setup.

## Goals and funnels

These exist in the Umami of seedsaas.com. A product built on Seed creates its own.

| Report                                                                  | What it counts                                                   |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Goal: `try-demo`                                                        | Clicks on "Try the live demo", from every place                  |
| Goal: `github`                                                          | Clicks through to the repository                                 |
| Goal: `newsletter-sent`                                                 | Newsletter sign-ups the API accepted                             |
| Goal: `newsletter-confirmed`                                            | Newsletter sign-ups confirmed from the mail                      |
| Goal: `admin-video-ended`                                               | The admin panel video watched to the end                         |
| Funnel: any page (`/*`) → `try-demo`, 60 minutes                        | Of all visitors, how many try the demo                           |
| Funnel: `/admin` → `admin-video-play` → `admin-video-ended`, 60 minutes | Of the visitors to `/admin`, how many start and finish the video |

The demo's sign-up page is not a funnel step: the SPA loads no tracker script and sends no page
views, so the website's Umami never sees the visit. `try-demo` is the last step the website can
see. The app's own events are separate ([below](#the-apps-events)).

## Stats in the admin app

The admin app's Stats page (`/stats`, `g t`) reads the website's numbers back from the same Umami,
so the operator never has to open Umami for the everyday questions: where visits come from, which
items people order or only look at, and which order button they press. It also counts the app's
steps from sign-up to upgrade. The website's numbers are on once the server has these settings,
and the page says which are missing while they are not:

```
UMAMI_API_URL=https://stats.example.com
UMAMI_API_TOKEN=<a token of an Umami user who may read the website>
MPA_UMAMI_WEBSITE_ID=<the website id, the same as above>
```

`UMAMI_API_URL` and `UMAMI_API_TOKEN` are the ones tracking links use, with an optional
`UMAMI_PUBLIC_URL` for the address visitors are sent to ([catalog.md](catalog.md)); the token is a
secret, never sent to the browser. The page also names a refused token and
an unknown website id.

The app's steps need `SPA_UMAMI_WEBSITE_ID` ([The app's events](#the-apps-events)) in place of
`MPA_UMAMI_WEBSITE_ID`, and each half works without the other.

- **From sign-up to upgrade**: a card with how often `signed-up`, `first-note`, `invited-member`,
  `trial-started` and `upgraded` fired in the period, and each as a share of `signed-up`. These are
  event counts, not the same people followed from step to step, so a share can pass 100%. With no
  sign-ups there is no share. In the demo, while a setting is missing, the card shows sample
  numbers and says so.

- **What it shows**: visits, order clicks and the order rate over 7, 30 or 90 days, including today.
  The comparison starts 7, 30 or 90 days earlier at midnight UTC and ends at the same UTC time
  of day as the current period. At noon, the 7-day view compares six full days and twelve hours
  with the same hours a week earlier.
  The report also shows daily visits for all sources or one, visits and order clicks per source
  (including "No source"), the most-ordered items, items viewed but never ordered and order clicks
  per channel. Totals only: no visitor, session, place or address.
- **Names**: a visit is an Umami session; an item's views are the visitors who opened its page; an
  order click is an `order-<channel>` event, and the channel's name comes from the event's.
- **Small samples**: a source with fewer than 20 visits, or an item with fewer than 10 views, shows
  its counts with "–" for its rate (`MIN_SOURCE_VISITS`, `MIN_ITEM_VIEWS` in
  `apps/api/services/website-stats.ts`).
- **A source's order clicks** count only the clicks on the page its share link opened, because
  Umami ties an event to the address it happened on. A visitor who came from a share link and
  ordered from another page counts as "No source" there. The page says so.
- **On an item's page**: the catalog item's **Share links** card reads the last 30 days from
  `GET /api/admin/website-stats/items/:id`: the item's views, the order clicks on its page, and per
  source the visits to its page through that source's links and the order clicks during them. A
  source Umami has no numbers for reads "No visits yet". The card names no `utm_source`; the
  source's name says which place it is.
- **Freshness**: the API keeps each answer for 5 minutes, one copy for every operator, and shows the
  last one with a warning while Umami does not answer. "Refresh numbers" reads past it.

## Completed sign-ups

The weekly report and the operator dashboard count a sign-up when someone registers directly
(`SIGNED_UP`) or keeps a guest account (`GUEST_KEPT`). They use the time of the event in
`auth_audits`. Starting a guest session and signing in again add nothing to this count.
The dashboard tracks guest starts separately.

These counts cover only retained audit events. Periods before recording began or with missing
events can show too few sign-ups. The account creation date cannot fill those gaps because a
guest may register weeks later.

## The app's events

The app (the SPA) sends five events, so a founder can see whether people who sign up reach a first
useful action. `signed-up`, `first-note` and `invited-member` each fire once per person (see the
known limit below); `trial-started` and `upgraded` each fire once per group checkout, so a person
who starts a trial or upgrades two groups sends the matching event twice. They are off until you
turn them on, and they send nothing when the browser sends Do Not Track (`navigator.doNotTrack` is
`1`), as the website's tracker does.

1. In the same Umami, add a second website for the app and copy its id.
2. Set `SPA_UMAMI_WEBSITE_ID=<the app's website id>` in the env file and deploy. The app posts to
   `MPA_UMAMI_ORIGIN`, the website's Umami, so that value must be set too. With either one empty the
   app sends nothing and makes no request. The content security policy then allows that origin in
   `connect-src` ([security-headers.md](security-headers.md)). An address with a path works: only
   its origin is used, as on the website.
3. Update the privacy page (`apps/mpa/routes/[[lang]]/privacy.tsx`): it says the demo counts
   nothing, which is no longer true once the app sends these events.
4. To see them in the admin app, set `UMAMI_API_URL` and `UMAMI_API_TOKEN` too
   ([Stats in the admin app](#stats-in-the-admin-app)). The token's user must be able to view the
   app's website.

| Event            | Fires                                                                                                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `signed-up`      | A sign-in code creates an account or keeps a guest account, a password sign-up succeeds, a provider creates or keeps an account, or a first passkey keeps a guest account. Guest starts and sign-ins do not count.                         |
| `first-note`     | This tab reads the onboarding answer and the "note created" step (the welcome note does not count) is done now, and the tab's last answer for the same person had it open.                                                                 |
| `invited-member` | The same for the "member invited" step.                                                                                                                                                                                                    |
| `trial-started`  | The Billing tab shows the trial-started toast after `?checkout=done` with a trialing subscription. A reload does not send it again, because the query is gone.                                                                             |
| `upgraded`       | The Billing tab shows the paid toast after `?checkout=done` for a non-trial subscription. Trial-to-paid conversions via webhook and one-time purchases do not fire `upgraded`. A reload does not send it again, because the query is gone. |

Transition note: earlier `upgraded` counts included trial starts before `trial-started` was split
out. Neither `trial-started` nor `upgraded` proves cash collection; verify collected cash and first
payers in billing and the daily signals report
([self-improving.md](self-improving.md#billing-measures)).

Sent: the event's name, the host name, the browser's language and the address `/`. The address is
always `/`, never the real one, because a real address can hold an invitation token or a group's id.
Never sent: properties, the page's title, the referrer, the screen size, a name or an address.
The app sets no cookie and stores nothing. A blocked or failed request is ignored.

A guest sends neither onboarding event, because a guest may never sign up and the shares of
`signed-up` would pass 100%. A guest who keeps the account with a sign-in code or a password
sends `signed-up` then, and so does one who keeps it through Google or GitHub: the keep page
(`/keep`) reads the server's notice `kept` on arrival and removes it from the address, so a reload
sends nothing. When a first passkey keeps a guest account, the app sends `signed-up` as soon as
`POST /api/auth/passkeys` returns `kept: true`, even if the profile refresh fails. Adding a passkey
to an existing permanent account sends nothing.

Known limit: the two onboarding events compare the answers of one tab. Two tabs of the same person
that both saw the step open each send the event once, so `first-note` and `invited-member` can count
a person twice. A step that was already done when the tab first read it sends nothing, and so does
a person who dismissed the checklist, because the app stops reading it.

The admin Stats page shows each event's count and its share of `signed-up`
([Stats in the admin app](#stats-in-the-admin-app)).

## Where the code is

| What                                         | File                                                                                                                                                                             |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The two env values, read and checked         | `apps/mpa/config.ts`                                                                                                                                                             |
| The policy's extra origin                    | `apps/mpa/middleware.ts`                                                                                                                                                         |
| The two script tags                          | `apps/mpa/routes/_app.tsx`                                                                                                                                                       |
| Forms, pages shown, the video, unnamed links | `apps/mpa/static/analytics.js`                                                                                                                                                   |
| The header search's events                   | `apps/mpa/islands/site-search.tsx`                                                                                                                                               |
| The app's events: the sender                 | `apps/spa/src/analytics.ts`                                                                                                                                                      |
| The app's events: where they fire            | `apps/spa/src/state/auth.ts`, `apps/spa/src/state/auth-codes.ts`, `apps/spa/src/state/onboarding.ts`, `apps/spa/src/views/BillingViews.tsx`, `apps/spa/src/views/GuestViews.tsx` |
| The app's policy origin                      | `apps/spa/csp-connect.sh`                                                                                                                                                        |
| The admin Stats page: reads and cache        | `apps/api/services/website-stats.ts`, `apps/api/routes/admin/stats.ts`                                                                                                           |
| The admin Stats page: the screen             | `libs/ui/admin/stats-screen.tsx`, `libs/ui/admin/stats-activation.tsx`, `apps/admin/src/modules/stats/`                                                                          |
| Tests                                        | `apps/mpa/config.test.ts`, `apps/mpa/app.test.ts`, `apps/mpa/site.test.ts`, `apps/mpa/islands/site-search.test.ts`, `e2e/mpa/analytics.mpa.ts`                                   |
