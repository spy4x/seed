# The public demo

The template's own server runs a public demo of the product. Anyone opens it with one click as a
guest ([guest accounts](guests.md)), or signs up with their own address, by password or with
Google or GitHub, and starts in a workspace full of sample data: a
group they own, and two groups of made-up people where they are an editor and a viewer. The
database is wiped and seeded again every night at midnight Pacific time, so whatever visitors do
lasts a day at most. Each visitor works in groups nobody else can see. The one shared account is
the admin panel's public administrator, which the API limits ("Visitors try the admin panel too"
below).

It is off unless `DEMO_MODE=true`. A product started from the template never turns it on: its
server holds real people's data. As a second guard, the worker refuses to wipe a database that has
accounts and none of the demo's fake people (a password on an `example.com` address other than
`admin@example.com`), and logs the refusal every minute; a demo starts on an empty database.

## Turning it on

Set `DEMO_MODE=true` in the server's env file (`infra/envs/.env.prod`, which `deno task deploy`
copies). The worker, the SPA, the API and the website read it (`infra/compose/compose.shared.yml`);
the API and the website need it only for the admin panel's public administrator.

For [Seed's own demo](deploy-updates.md#deploy), deploy a clean main commit from the hourly
scheduler workstation after both providers pass. Products remove `AGENTS.seed.md` when they
[start from Seed](products.md), so their own demos need no Seed scheduler.

The worker gets `AUTH_PEPPER` in every product, not only when `DEMO_MODE=true`, because
`operator:create` ([Operator access](operator-access.md)) runs in its container and hashes the new
administrator's password with the API's pepper. On the demo, the reset hashes the demo
administrators' passwords with it too (`readDemoAdmins` in `apps/worker/demo/options.ts`).

## Going from demo to production

Never turn a demo into production by switching `DEMO_MODE` off. Set up a new deployment with an
empty database, and create your administrator with `operator:create`
([Operator access](operator-access.md)). A demo database contains an administrator whose password
is public, and the limits on that account hold only while the demo is on.

## A demo on its own host

A product with real users keeps guests off its production app and runs the demo as a deployment
of its own, with its own database. The website's try links then go to that demo:

| Deployment | Env file lines                                                                         |
| ---------- | -------------------------------------------------------------------------------------- |
| Production | `DEMO_ORIGIN=https://demo.example.com`, `GUEST_MODE=false`, and `DEMO_MODE` left unset |
| The demo   | `DEMO_MODE=true`, `DOMAIN=demo.example.com`, and its own database                      |

`DEMO_ORIGIN` must be an `https://` origin with no path; anything else stops the website at
start. Sign-in and sign-up links stay on the production app.

`DEMO_SIGN_UP_URL` is the full address of the production sign-up page. When set, the demo shows
"Create your real account" in the guest banner and sign-out dialog. The dialog explains that demo
work does not transfer. Unset means no link. Anything but an http(s) address stops the API at start.

The demo's banner also gives a guest one thing to try, "Try it: Open a sample note" (from
`apps/spa/src/guest-task.ts`), once the group's notes are loaded. Opening a note hides that line in
that browser for good.

## What it does

| Part                      | Where                                                                                                                               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Population                | `apps/worker/demo/fake-content.ts` (names, themes, notes), `fake-data.ts` (`fakeDemoData`), `seed.ts` (`seedDemo`), `history.ts`    | 140 fake people with Western names, all on `example.com`, and their history counted back from the moment of the seed: sign-ups mostly in the last two months, on a curve that grows towards now, and about a third earlier, up to eight months back, sign-ins on weekday rhythm from their own browsers (IP addresses from the ranges reserved for documentation), open sessions, a few on Google or GitHub, with a second factor, unverified or blocked. 14 groups of different sizes whose members, tags, notes and invitations arrive over weeks, written by several members, and 16 small groups that recent sign-ups started together. More small groups, named after a city, start in the past weeks, and fewer of them write in each later week, so every row of the dashboard's Retention table falls (`fake-cohorts.ts`); with `NOTES=false` they exist but show no activity after their first week. About half the people keep a few notes in their own first group, and some renamed it. Ten of them pay: active, past due, cancelled, ending and in trial, with a payment a month, under provider ids marked `_fake`; no provider is called. 90 newsletter subscribers on `example.com` joining over four months, five who left (in the sent issues' audiences only), and three sent issues; the newsletter never mails them. Picked by the day, so each day looks a little different. The people sign up through the shared password sign-up with one random password nobody knows. Claire Hartley, whom the admin video follows, is always there, with two namesakes so its search for "hartley" finds three people, with two sessions: Firefox on Windows and Safari on iPhone, a push device on each, named after its browser, and edits in one small shared group. The push devices' addresses are under `push.example.invalid`, which no push service holds: a push to her, such as a visitor making her a group's owner, fails to send and is logged, and her devices stay listed. |
| Sample groups             | `fake-data.ts` (`fakeWorkspace`), `seed.ts` (`seedWorkspace`), started by the starter-data job (`libs/server/jobs/starter-data.ts`) | Every new account gets three themed groups, with the population's people as members, tags, notes, invitations and a few attached images and PDFs (`sample-files.ts`, put in the file store by the worker), and opens the one it owns.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Get-started checklist     | `apps/spa/src/views/OnboardingView.tsx`                                                                                             | The Notes page's "Get started" checklist starts with "Invite someone to your group" already done, because every sample group already has members. A guest's checklist starts collapsed under "First steps" and has no "Keep your account" step. A guest with no steps left (`NOTES=false`, or a plan that refuses notes) sees only the tour offer, while it is offered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Sign-in and sign-up pages | `libs/ui/auth/auth-screen.tsx` (`DemoNotice`), `apps/spa/src/state/demo.ts`                                                         | One short sentence above the form: the demo is public and wiped every day, and other visitors can see your email address. The rest is folded under "More about the demo", so the form stays on a phone's first screen: every new account, guest or not, starts with sample data, and the admin panel is public, so other visitors can see your email address and IP address until the next wipe. These texts say "every day", because midnight Pacific time is daytime for many visitors. A guest's banner gives the wipe's time in the visitor's own time zone. The SPA reads `demo` from its `/config.json` (`SPA_DEMO` in `apps/spa/public-env.allow`, which compose sets from `DEMO_MODE`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Wipe                      | `apps/worker/demo/wipe.ts`                                                                                                          | Empties every table except `KEPT_TABLES` (the migration history, the backup status, the blog's posts, the slugs of deleted mailed posts, the posts' videos, images and where they were shared, the contact links, the website's addresses told to IndexNow, the newsletter's subscribers, unsubscribes, issue content and send log, and the queue of file deletions) in one transaction. It restores pending blog and newsletter jobs. It queues every attached file's object, every profile picture and every image but a post's, which the worker's nightly clean-up then deletes from the file store. Ids are not restarted, so nothing cached under an old id describes a new row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Nightly reset             | `apps/worker/demo/reset.ts`, `run.ts`, started in `apps/worker/+main.ts`                                                            | Checks every minute. When the date in `America/Los_Angeles` changes, it wipes, seeds the population, gives the sample catalog items their photos and the welcome post its video and Short (when files are on) and schedules the nightly cleanup again. After a deploy it seeds at once only when the day's `demo_seeds` row is missing, the public administrator (`demo-admin@example.com`) is missing or no longer an administrator, an operator account other than the public and the private administrator exists, or `DEMO_ADMIN_PASSWORD` is set and the private administrator is missing. A visitor cannot make it fail by taking a seeded address between the wipe and the seed: every way to claim an address (a password sign-up, a sign-in code, an address change, Google or GitHub) waits for a code mailed there, or for the provider to vouch for it, and `example.com` takes no mail. It refuses to wipe a database that has accounts and no fake person (`mayWipeForDemo`). A failed reset is tried again a minute later; a worker that restarts in between seeds again at once, because the reset writes a `demo_seeds` row for the day's seed as its last step and the check looks for it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**Signing up during a reset.** From the wipe until the worker writes the final `demo_seeds` row,
the API refuses new accounts, including guests, with HTTP 503. Try again in a minute. The check
runs in the sign-up transaction, so a failed reset can retry without deleting a new visitor's
account. The worker can still create the fake accounts.

**A product without notes.** With `NOTES=false` ([Start a product](start-a-product.md#settings)),
the population and the sample groups get no notes, tags or attachments: no group's notes, nobody's
own notes, no welcome note for the fake people, no notes import and no sample files. The groups,
members, invitations, billing and newsletter stay, and the nightly wipe runs as before. The tables
stay too. Tags stay on in the product, so a visitor can still make them; the seed writes none,
since its sample tags label its sample notes.

**Why a job, not sign-up itself.** Every sign-up (password, Google, GitHub, a guest) already
queues the starter-data job in its own transaction, and the worker runs it within a second. While
the demo is on, that job writes the sample groups before the welcome note, all in one transaction:
one wait for the disk instead of hundreds, and a failed try leaves nothing behind in the database.
A slow or failing write never fails a sign-up, and a failed job is retried. In the demo, a guest's
start waits up to 10 seconds for this job, so `/try` opens on a sample group, not on an empty first
group; a slower job still lands later, and its commit tells the open page, which then moves to the
sample group. Sign-up and guest start outside the demo never wait for it.
An account that is in any group besides its first one has its sample groups already and gets
nothing more, so a retry or a second sign-in adds nothing. The population's fake people get none.

**Visitors try the admin panel too.** Every reset creates a public administrator,
`demo-admin@example.com` with the password `try-the-admin-panel` (`PUBLIC_DEMO_ADMIN` in
`libs/server/auth/demo-accounts.ts`). The admin app's sign-in page shows both and signs in with
them in one click; the website's `/admin` page publishes them with a link to the admin host. The
API learns of the demo from `DEMO_MODE`, and the admin app asks it through `GET /api/auth/demo`,
which answers the account only while the demo is on. Visitors see everything an administrator
sees, other visitors' names, email addresses, IP addresses, devices, sessions and group names
included, except the files in people's groups and visitors' profile pictures (below). The owner
decided this on 2026-11-04, reversing the decision of 2026-10-20:
"Previously, we thought that people can see what other people do in the app, like IP addresses and
email addresses, but I don't care anymore. Let them see everything."

The account is shared, so the API keeps visitors from taking it over or reaching past the demo:

- It works on the admin host only. The SPA's host refuses its sign-in, and the admin host has no
  route that changes an account. A browser keeps its session cookie to the admin host, but a
  script can send that cookie anywhere, so the API's admin host gate
  (`apps/api/middlewares/admin-host.ts`) answers 401 and `DEMO_ADMIN_ELSEWHERE` to its session on
  every other host. Nobody can change its password, address or second factor, or delete it.
- A wrong password never locks it, so one visitor cannot lock the others out. The sign-in's
  limit per network address still holds: its sign-in never sets or honours a device cookie
  ([several-projects.md](several-projects.md#the-proxy-network)).
- `apps/api/routes/admin/demo-guard.ts` refuses it the actions that outlive the nightly wipe or
  reach real people or services, with 403 and `DEMO_REFUSED`: the blog (posts, sharing channels
  and shares) and contact links (seedsaas.com's own content, which the wipe keeps), the catalog
  (its published items and tracking links show on the website), billing's refund, free time and
  cancel (a production server's provider is Stripe or off, never the fake one) and its gifts of a
  plan, with the rest of the billing area, the newsletter's
  remove and resend, background jobs, role changes, password resets, authenticator resets,
  removing a profile picture and opening a read-only view of a person.
  Blocking people, ending sessions, removing devices and tokens, and the groups' actions other than
  those on files work on the demo's data, which the wipe empties. Visitors' accounts are in that
  data, so removing a member from a group or transferring a group sends that person an in-app
  notification (`libs/server/groups/admin-groups.ts`), and a visitor may be the one who gets it.
- The same guard refuses it every group's files and every person's profile picture, reads included,
  because a visitor may have attached a real document or uploaded a photo: it cannot list, preview,
  open, download or remove a file, in the sample groups either, and reading or removing a profile
  picture returns 403 `DEMO_REFUSED` (`/users/pictures` for all methods and
  `/users/:id/picture/remove`). User list, detail and action responses set `pictureId` and
  `pictureState` to `null`, and group detail and action responses set every member's `pictureId` to
  `null`, so the admin app shows initials with no broken images. The audit log and its CSV export
  hide the names of files an operator opened or downloaded (`forPublicDemo` in
  `apps/api/routes/admin/audit.ts`). It still sees how many files a group has. The private
  administrator can do all of this.
- Reading a group's last payment (`GET /billing/:groupId/payment` in
  `apps/api/routes/admin/billing.ts`) is a read, so the guard lets it through, and it asks the
  server's provider live for the demo group's subscription: on a production server with billing
  on, that is a request to Stripe.
- The newsletter's list and export show it only the subscribers on example domains (RFC 2606),
  so the real subscribers of seedsaas.com stay hidden. The newsletter's remove and resend, which
  only the private administrator below can do, show to it as `news:***` in the audit log, in the
  log's CSV export and in the audit trail on that administrator's own page. The subscriber's
  masked address (`news:j***@e***.com`) stays visible to the private administrator alone, in the
  same three places (`identifierForPublicDemo` in `apps/api/routes/admin/demo-guard.ts`).
- It cannot act on the owner's private administrator below, and the reverse: the admin panel
  refuses an action on an equal or higher role.

The worker treats a missing or demoted public administrator like any other surprise and wipes and
seeds again within a minute.

The owner also keeps a private administrator there: set `DEMO_ADMIN_PASSWORD` (8 to 50 characters)
in the server's env file, which is encrypted, and deploy. Every reset then creates
`admin@example.com` with that password after the public one, both hashed with the API's
`AUTH_PEPPER` (the worker receives it), and it signs in to the admin app with no demo limits. A
changed password takes effect at the next reset. The worker refuses to start when the password
breaks the rule or the pepper is missing. These two administrators are the only operators the
reset tolerates: any other makes the worker wipe and seed again within a minute, and so does the
private one missing while the setting is on. The reset seeds no operator history or backup, so
the admin panel shows the demo as it is.

The admin panel's Stats page says "Stats are off" and names `UMAMI_API_URL` and `UMAMI_API_TOKEN`:
the demo's server sets only the website's tracker (`MPA_UMAMI_ORIGIN`, `MPA_UMAMI_WEBSITE_ID`),
and the demo has no fake Umami to read ([analytics.md](analytics.md#stats-in-the-admin-app)). Above
that, the page's "From sign-up to upgrade" section shows sample numbers and says so. With stats off,
an item's "Share links" card says "Turn on stats to see visits per link." Stats adds no table, so
the wipe and the seed are unchanged.

In development, `deno task db:seed` adds `admin@example.com`, an administrator, so the admin app
can be tried locally, with what an operator did over the weeks (blocks, a reset mail, a refund,
time given, Pro given free to a group whose plan ended, exports) and a finished backup, so the
System page shows a healthy server. The development billing provider answers a customer's last
payment from the seeded subscription (`libs/server/billing/fake-payments.ts`): nothing for a trial,
every seat's price at the start of the period, and refunded once the operator's refund is on record.
The public demo gets neither: it has no operator history, and its server's own backup service
records the backups.

## When the database changes

A change to the database structure (a new, renamed or dropped table or column, a new aggregate)
updates the demo in the same PR:

- **The wipe** empties every table it finds, so a new table needs no change (the guest tables
  `guest_events`, `guest_switches` and `guest_reminders` are wiped like the rest; the seed writes
  no guests, because every visitor who presses "Try it now" makes one). A table that must
  survive the night goes into `KEPT_TABLES`, with the reason, and references no table the wipe
  empties: `TRUNCATE ... CASCADE` would empty it too.
- **Strategy reports** are wiped and rebuilt from the demo's own sign-up and subscription events
  for the last 14 complete days and the weeks ending in that range.
- **Deleted members' activity** (`groups.deleted_actor_active` and `groups.deleted_actors_together`)
  goes with the groups on wipe. The seed leaves both empty because its actors still have accounts.
- **MCP OAuth** records (`mcp_oauth`) and the approvals they belong to (rows of `api_tokens` with an
  `oauth_client_id`) are wiped every night. The seed writes neither, because only a visitor can
  authorize an assistant. App credentials (`app_credentials`) are wiped too, and the seed writes
  none: a secret is shown once, so seeded ones could connect nothing.
- **The sign-in review** (`users.sign_in_review_since`, set by a password reset until the person
  reviews their other ways in) goes with the users. The seed writes none, because no seeded person
  reset a password.
- **Recovery codes** (`user_totp.recovery_code_hashes`) go with the authenticator apps. The seed
  gives each fake person with one ten hashes and keeps no code, so nobody can use them.
- **Replaced subscriptions** (`billing_replaced_subscriptions`) are wiped with their holders.
  The seed gives nobody a previous subscription, so the dashboard counts only current ones.
- **Founding places** (`billing_founding_places`) are wiped like the rest, and the seed writes
  none, because Seed's plans have no founding rate.
- **Personal plans** (`user_subscriptions`, `user_billing_customers`) are wiped like the rest, and
  the seed writes none, because Seed ships no plan a person pays for.
- **Search counts** (`search_counts`, [Search insights](search-insights.md)) are wiped like the
  rest and seeded with sample queries over the last days (`apps/worker/demo/search-counts.ts`).
- **The website's addresses told to IndexNow** (`site_indexnow_pages`,
  [IndexNow](apps.md#indexnow)) are in `KEPT_TABLES`: emptied, the next run would only remember the
  pages again and miss a deploy's changes. The seed writes none.
- **The blog survives the wipe.** `blog_posts` is in `KEPT_TABLES`, because the posts on the
  product's website (seedsaas.com for the template) are real, not demo data. So is
  `blog_slug_redirects`, a moved post's old addresses (#418), which references only `blog_posts`
  and needs no seed rows: "Change URL" on a live post writes them. So is `blog_post_revisions`, a
  post's earlier versions (#418), which references only `blog_posts` and names who saved each one
  without a foreign key to `users`; the seed writes none, as every save in the admin writes
  one. A post keeps its author's name in `author_name`, and the page it links to in `author_url`,
  with no foreign key to `users`, so the wipe never takes them along. The wipe restores pending
  global `blog.*` and `subscribers.send-issue` jobs with their schedules, claims and retry counts.
  `queueDueBlogJobs` fills gaps, an earlier time included.
  The wipe keeps `newsletter_skipped` with the post.
  Seeded posts default to false, and reloading a file preserves the worker's decision. So is
  `blog_mailed_slugs`, the slugs of deleted mailed posts, or a file would be mailed again.
  The wipe clears the audit log, so the operators'
  audit rows about posts last a day. A
  post's `language` and `translation_of` stay with it; a subscriber keeps their `language`
  too, and the seeded subscribers have none, so they count as the main language's. A post's
  `reading_minutes` is a column Postgres computes from its body, so the wipe, the seed and
  Seed's post files never write it and every post has it. A post's `intro`, `related_feature`
  and `cover_file`, and its Dev.to record (`crossposted_at`, `devto_url`), stay with it too
  (#733); a revision keeps its `intro` and `related_feature`. The seed writes none of them:
  Seed's post files set them. Seed's own posts come from files ([below](#seeds-own-blog-posts)).
- **Where the posts were shared survives the wipe** for the same reason: `blog_channels`,
  `blog_post_shares` and `blog_share_results` record where the website's real posts went, and
  reference only `blog_posts`. YouTube's analytics columns on `blog_share_results`
  (`minutes_watched`, `average_view_duration_seconds`, `subscribers_gained`, `traffic_sources`)
  stay with the post and default to `NULL`. A channel keeps its copy delay (`copy_delay_days`).
  Sample channels use the default of zero days. A share's last failed read (`read_error`,
  `read_failed_at`) stays with it; the results job writes it, and the seed writes none. A channel's
  "Post automatically" switch (`auto_post`) and a share's mark for an automatic post that may have
  landed (`post_attempted_at`) stay with them too (#839); the jobs write the mark, and the sample
  channels are manual, so a development seed never posts anywhere. The demo seeds none of them;
  `deno task db:seed` in development adds four sample channels, one post shared on one and
  skipped on another, and plainly fake numbers (`libs/server/blog/sample-sharing.ts`).
- **A post's video and Short survive the wipe** for the same reason: `post_videos` and an upload
  in progress, `post_video_uploads`, reference only `blog_posts`, and name the approver and the
  upload token without a foreign key. The upload tokens themselves (`blog_upload_tokens`) belong
  to operators and are wiped with them, so a script's token stops working after the night. The
  demo seeds no token. It gives one post, "Seed is out: a tour of the free SaaS starter, screen
  by screen" (`welcome-to-the-seed-blog`), a video and a Short (`apps/worker/demo/videos.ts`), as
  drafts, from `demo-video.mp4` and `demo-short.mp4` in `libs/server/blog/seed-posts/videos/` (its
  `README.md` says how they were made). The reset stores both in the file store, so without one
  (`FILES` off) the demo has no video and the screen shows its empty state. A kind that already has
  a cut, such as one an operator sent or approved, is left alone; a missing one is added at the next
  reset.
- **[Blog images](blog.md#images-in-a-post) survive the wipe.**
  `blog_images` and the `images` and `image_variants` rows it names are in `KEPT_TABLES`.
  `blog_images` names its uploader without a foreign key to `users`. Since `images` is kept, the
  wipe deletes every other image row itself, row by row, after it empties the other tables, so
  the images' deletion triggers queue a profile picture's or catalog photo's original and widths
  for the clean-up. The wipe clears image jobs, so the worker gives an image it had not
  finished its processing job back after it (`queueUnfinishedBlogImages`). The demo seeds no blog
  image.
- **The contact links survive the wipe** for the same reason: `contact_links` holds the
  website's real contact channels, and the demo seeds none. `deno task db:seed` in development
  adds three sample links (`libs/server/contact-links/sample-links.ts`).
- **Feedback is wiped and seeded again.** The wipe empties `feedback` and `feedback_replies` like
  every other table, and the seed writes four messages from the fake people
  (`apps/worker/demo/feedback.ts`). Two are new and two are done. One has the sender's consent
  to be quoted by name and operator approval as a testimonial. Another has a reply shown as sent.
  Nobody can reply in a demo: the form opens, and the send is refused to every administrator. The
  public administrator sees only these seeded messages, even when a real sender uses an example
  address. In development a done item names the administrator.
  The public demo creates its public and optional private administrators separately and passes
  `adminPassword: null` to the seed, so `done_by` stays null.
- **The newsletter survives the wipe.** `subscribers`, `subscriber_unsubscribes`,
  `subscriber_sends`, `subscriber_send_recipients`, `subscriber_issue_content` and
  `subscriber_send_failures` are in `KEPT_TABLES`, so a partial send can resume with the same
  issue. A person who
  subscribes on seedsaas.com must still be there the next morning, an address that left must not
  be added again by replaying its old confirm link, and the admin panel keeps the record of real
  sends, including the marks that prevent a retry from mailing anyone twice.
  The seed replaces only its own rows (`writeNewsletter` in
  `apps/worker/demo/history.ts`): it deletes every subscriber on a domain reserved for examples
  (RFC 2606), which no real person can confirm, and the sends of its fake issues, then writes
  the day's 90 again, so a second wipe and seed leaves 90, not 180. It writes no unsubscribes,
  which hold only keyed marks a later seed could not tell from a real person's. The newsletter's
  send skips every address on those domains (`isExampleAddress` from `@spy4x/email/address`),
  so a blog post's mail never goes to a fake subscriber. The pending confirm requests
  (`subscription_requests`) are wiped with the jobs that would mail them.
- **Blog comments are demo data.** `blog_comments` references the kept `blog_posts` and the
  wiped `users`, so the wipe empties it, and the seed writes four again on the website's first
  two live posts (`apps/worker/demo/blog-comments.ts`), all waiting for approval. It approves
  none, because the posts are the real website's and an approved comment shows under them. The
  demo's admin may read the queue but not approve or remove, as the whole blog is refused to it.
  A comment a visitor writes waits the same way, until the next wipe deletes it.
- **The catalog is demo data**: the wipe empties its tables (its photos' files are queued with
  every other image's), and the seed writes the sample catalog again
  (`libs/server/catalog/sample-catalog.ts`): three categories and six items with colours, sizes and
  a size chart, one of them sold out and one a draft, and four sources. With a file store, the reset
  then gives each item one photo, our own drawing, and queues its processing
  (`apps/worker/demo/catalog-photos.ts`); without one (`FILES` off) they have no photos. No
  tracking link is seeded: the first "Copy link" makes one. The template's own site
  keeps the catalog off; a product that turns it on and runs the demo gets the sample items.
- **The seed** writes what a visitor should see. A new feature gets fake rows in
  `apps/worker/demo/fake-data.ts` and `seed.ts`, written through the feature's own repository, so
  the population and every new account's sample groups show it. A renamed or dropped column breaks
  the seed's raw SQL, which writes the past the app's own code cannot (`apps/worker/demo/history.ts`
  and `seed.ts`: `users`, `auth_*`, `group_members`, `audit_events`, `subscriptions`,
  `billing_*`, `subscriber*`, `user_totp`, `backup_status`); fix it there. The seed dates rows after
  writing them. Because feeds sort by id, the population seed orders its own `audit_events` and
  `auth_audits` ids by time (`orderIdsByTime`) before committing. A repeatable-read transaction
  keeps concurrent writes out of both sorts and hides temporary ids from readers.
- **The token API's call counts** (`api_calls_daily`, [token-api.md](token-api.md)) are demo data:
  the wipe empties them, and the seed gives three themed groups calls on the last 30 UTC days, one
  of them thousands a day (`apps/worker/demo/api-calls.ts`).
- **Imports** (`imports`, `import_records`, [imports.md](imports.md)) are demo data: the wipe
  empties both, and the seed writes one saved notes import in the first themed group, whose
  batch is a few of its owner's notes (`fromFile` in `fake-data.ts`, `seedImport` in `seed.ts`).
  The wipe clears `group_import_uploads` and `group_import_upload_parts` for both group restores
  and jobs. The seed leaves both tables empty because it stages no files.
- **Data exports** need no change: the wipe empties `data_exports`, the seed writes none (a ready
  row would have no file behind it), and the nightly clean-up deletes the files the wipe left in
  the file store. A new table that holds a person's data adds a section to the export instead
  ([data-export.md](data-export.md)).
- **Profile pictures** (#228) need no change either: the seed gives nobody a picture, so every
  avatar shows initials, and the wipe queues every picture a visitor uploaded for the clean-up,
  with the original and every processed width in `images` and `image_variants` (#464).
- **The weekly digest** (#210, [weekly-digest.md](weekly-digest.md)) needs no change: the wipe
  empties `weekly_digests` with every account, and the seed turns nobody's digest on, so the demo
  mails no fake address.
- **Referrals** (#741, [billing.md](billing.md#referrals)) are demo data: the wipe empties
  `referral_links`, `referrals` and `referral_credits`, and the seed gives the first paying
  group a link and a referral in every status (`apps/worker/demo/referrals.ts`): a rewarded one, a
  revoked one with a failed credit, one the worker refused and two pending ones. The admin app's
  billing page lists them.
- **Chargebacks** are wiped with the other payments. The seed writes one open dispute in
  `billing_dispute_events` for a subscription with a paid invoice, with that invoice's amount,
  customer and payment date, and queues no operator alert.
- **One-time purchases** ([billing.md](billing.md#one-time-purchases)) are demo data: the wipe
  empties `billing_purchases` and `billing_refunds`, and the seed gives the first paying group
  three purchases and a group without a subscription one (`apps/worker/demo/purchases.ts`), so the
  admin app's billing page and the group's own page both have some to list. They buy the first
  product without `grantsPlan`; a catalog that sells only plans gets no demo purchase.
- **The tests**: `tests/integration/demo-*.integration.test.ts` check that the wipe leaves
  every table but the kept ones empty, that the seed's counts match the fake data, what a new
  account's sample groups hold, what the admin's dashboard, billing and newsletter read from
  the seed, and that a real subscriber survives two nightly resets beside the same 90 fake ones.
  Run it.

## Seed's own blog posts

seedsaas.com's posts are Markdown files in `libs/server/blog/seed-posts/`, one per post and
language, named `<slug>.md`, with YAML front matter; the folder's `README.md` shows every field.
They are reviewed in pull requests like code, and a product built on Seed deletes them
([start-a-product.md](start-a-product.md)).

- **Loaded in demo mode.** The worker loads them at every start when `DEMO_MODE=true`
  (`loadBlogPostFiles` in `libs/server/blog/seed-posts.ts`), so a deploy brings their latest
  version. With demo mode off it reads no file, unless a product
  [keeps its own posts there](blog.md#posts-kept-as-files). `deno task db:seed` loads them too, in
  development and in the demo. A broken file is logged and loads nothing; `deno task check`
  refuses one first (`seed-posts.test.ts`).
- **Matched by slug.** A file matches only a post that a file created: the one at its slug, or
  the one a "Change URL" moved away from that slug; that post keeps its new address, and the old
  one redirects to it. A missing post is created, one that differs from its file is changed to
  match it as a new version, and one that matches is left alone, so loading twice writes nothing.
  A post no file names stays. The file wins: an operator's edit to one of these posts in the
  admin app is undone at the next start. Only a post renamed before it was ever published comes
  back as a copy at the file's slug, since no redirect was kept for it.
- **An operator's own post is never overwritten.** When one holds a file's slug, the file is
  skipped and the worker logs a warning naming it. So is a file whose post moved to the slug of
  another file (that file owns the post), and a translation whose original was skipped or is no
  post from a file.
- **Dated by `publishAt`.** A date in the past publishes the post with that date; one in the
  future schedules it, and the `blog.publish` job publishes it then.
- **Mailed only when asked.** `newsletter: true` stores the `news` list, and the `blog.publish`
  job emails the post once when it is live. `newsletter: false`, the default, stores no list and
  sets `newsletter_sent_at`, so the post is never mailed, also when a list is added later. A
  mailed post deleted in the admin app and loaded again is not mailed a second time.
- **Translations** name their original's slug in `translationOf`, and are linked through
  `translation_of`.
- **Cross-posted only when asked.** `devto: true` copies an original to Dev.to once it is live,
  when the server has `DEVTO_API_KEY` and a Dev.to channel with "Post automatically" on
  ([blog.md](blog.md#the-devto-cross-post)); without them, or with `devto: false`, the post is
  settled as never cross-posted.
