# Documentation

Pick the guide that fits. New here? Start with [Get started](get-started.md). The
[README](../README.md) has the pitch.

## Get started

- [Get started](get-started.md): run Seed on your machine in four commands.
- [Building a product on Seed](products.md): start a product, take Seed's later changes, give
  back to Seed.
- [Start a product: what belongs to Seed's own website](start-a-product.md): what a new product
  deletes, replaces or sets.
- [Run the local stack](local-stack.md): run Seed on your machine with demo data, and reset it.
- [Add your first feature](first-feature.md): a new kind of record, from the database to the screen.
- [Work with an AI agent](ai-agents.md): have an AI agent create a product from Seed, add features
  and check its work.

## Guides

- [Deploy to a server](deploy.md): from a fresh server to a healthy deployment with HTTPS.
- [Deploy an update](deploy-updates.md): every deploy after the first, and rolling back.
- [HTTPS certificates](certificates.md): how each host gets its certificate, and retrying one.
- [Give operators access](operator-access.md): the first administrator, roles, and opening
  Grafana.
- [Operate the product with an agent](operator-mcp.md): an operator token, the MCP tools, and what
  to check when something breaks.
- [Run several projects on one server](several-projects.md): products that share one server and
  one Traefik, which services they share and which each keeps.
- [Publish a release](releases.md): a version tag publishes the images to Docker Hub.
- [Backups](backups.md): turn on the daily backup, and fix it when it is unhealthy.
- [Restore from a backup](restore.md): bring back the database, the files and the push keys, and
  rehearse it.
- [Sign in with Google and GitHub](sign-in-providers.md): registering the providers and what a
  person gets.
- [Bot check](bot-check.md): Cloudflare Turnstile on the forms that mail a typed address, off
  until its two keys are set.
- [Guest accounts](guests.md): "Try it now" without signing up, keeping the account, the limits
  and the clean-up.
- [Set up billing](billing.md): paid plans through Stripe, test mode first, then live.
- [Plans and limits](billing-plans.md): change a plan, add one, or add a limit a plan sells.
- [Billing for operators](billing-operator.md): the admin panel's Billing pages, transfers, and
  Stripe's dashboard.
- [The file store](files.md): Garage or another S3 store, its settings and the upload budget.
- [Add file uploads to a feature](file-uploads.md): upload and download files from a feature, and
  have photos made safe and small.
- [A person's data export](data-export.md): Download my data, what the ZIP holds and how it expires.
- [Imports](imports.md): bring records into a group from a file, and add a kind of file.
- [The catalog](catalog.md): a shop's items with photos, colours and sizes, edited in the admin
  panel; off unless a product turns it on.
- [Website analytics](analytics.md): count the public website's visits and clicks in a
  self-hosted Umami.
- [The blog](blog.md): write, schedule and publish posts in the admin app.
- [Seed's own blog posts](../libs/server/blog/seed-posts/README.md): the Markdown format of the
  posts the demo loads; a product deletes the posts and keeps the file.
- [The public demo](demo.md): the demo server, its sample data and nightly wipe, and what a
  database change updates.
- [Search insights](search-insights.md): the daily counts of what people search for in the palette,
  what is never stored, the `SEARCH_INSIGHTS` switch and the 90-day retention.
- [Background jobs](jobs.md): add a job, queue a run, repeat it, and what happens when it fails.
- [Find a failing request](find-a-failing-request.md): every log line of a request, from its id.
- [The self-improving review](self-improving.md): a daily agent reads the product's scrubbed
  signals and files issues that would improve it.
- [The review agent's brief](../infra/agents/self-improve.md): the rules the daily review follows.
- [Telegram bot](telegram.md): BotFather, the webhook, linking a chat, and adding a product's
  commands.
- [The weekly digest](weekly-digest.md): the opt-in weekly e-mail of what others changed in a
  person's groups, its schedule and its one-click unsubscribe.
- [Offline in the SPA](offline.md): turn the offline layer or the WebSocket module off, or remove
  them.
- [The Android app](android.md): build it, make it the product's own and publish it on Google
  Play.
- [The iOS app](ios.md): build it, make it the product's own and publish it on the App Store.
- [Adding a feature](aggregates.md): every file of the notes aggregate, in order.
- [Make an aggregate work offline](aggregate-offline.md): read, and write, an aggregate with no
  network.
- [Link two aggregates](aggregate-relations.md): one aggregate naming another, with tags and notes
  as the example.
- [Delete, move and export an aggregate](aggregate-lifecycle.md): restore after delete, a move to
  another group, and the data export.
- [Connect a feature to the app](aggregate-extras.md): group settings, the overview, the inbox and
  the rest of the app.
- [Admin modules](admin-modules.md)
- [Translating](../i18n/TRANSLATING.md): the message catalogs, adding a string and adding a
  language.
- [Run the load tests](load-tests.md): run the k6 scenarios and build a large test group.
- [Measure how well agents work in Seed](../bench/README.md): the agent benchmark, its three
  tasks and how to read its results.
- [Run the browser tests](browser-tests.md): the Playwright specs in e2e/, and which of them CI
  runs.
- [Postgres upgrade](postgres-upgrade.md): once per server that ran an older Postgres major.

## Concepts

- [Architecture](architecture.md): how the apps, services and libraries fit together, and what each
  owns.
- [The three apps](apps.md): the SPA, the admin app and the public website, and how to deploy each.
- [Ids](ids.md): every id is a UUID version 7.
- [Capacity](capacity.md): how many users one server carries.
- [Trials, failed payments and cancelling](billing-lifecycle.md): a group's plan from checkout to
  cancellation, and its mails.
- [How offline reads work](offline-data.md): what the SPA keeps on the device and how it reads
  offline.
- [How offline writes sync](offline-writes.md): how a change made offline reaches the server, or is
  refused.
- [Sign-out and the device's data](offline-sign-out.md): what the SPA deletes, and keeps, when a
  person signs out.
- [The website's server](website-server.md): the small server layer the public website runs on,
  `@spy4x/preact-server`, which replaced Fresh.
- [The app shell](offline-app-shell.md): how the service worker starts the app with no network.
- [Attachments and profile pictures](attachments-and-pictures.md): files kept on a note or any
  record, and a person's picture in place of their initials.
- [One large group](large-group.md): how one group behaves from a thousand notes to a million.

## Reference

- [Every task](development.md): every `deno task`, what it does and where it is explained.
- [Settings](settings.md): every variable of the env file.
- [Writing the docs](writing-docs.md): how a guide here is written and published.
- [API errors](api-errors.md): the one error body every API answer that is not a success has.
- [API reference](token-api.md): personal API tokens and the group, notes, files and tags API they
  reach.
- [Connect an AI assistant](mcp.md): the MCP endpoint, its notes tools, claude.ai connected by your
  approval, and Claude Code, Claude Desktop or another MCP client set up with a personal token.
- [Security headers](security-headers.md)
- [Files and identity reference](files-reference.md): profile picture state, routes, audit codes and
  the upload ledger.
- [Data export reference](data-export-reference.md): the export's routes, answers and idempotency.
- [Telegram reference](telegram-reference.md): the link code format and the row a link is.
- [The catalog reference](catalog-reference.md): every admin route of the catalog.
- [Deploy reference](deploy-reference.md): the Podman Compose fallback and the unpinned nginx base.
- [Woodpecker CI setup](woodpecker-ci-setup.md)
- [Handoff](handoff.md): the map of the repository, decisions made, traps.
- [Domain libraries](../libs/domain/README.md): what belongs in `libs/domain` and what it may
  import.
- [Platform libraries](../libs/platform/README.md): what the SPA and the admin app share.
- [How calls travel](how-calls-travel.md): a note write, a group call and a profile call, file by
  file, from the SPA to Postgres and back to other tabs.
- [Contributing](../CONTRIBUTING.md)
- [Reporting a security problem](../SECURITY.md)

## Design

- [Stack](stack.md)
- [Principles](principles.md)
- [Built for agents, readable by people](ai-first.md): what makes a product easy for an AI agent
  to read, change, debug and run, how Seed measures up, and the rules and checks that keep it.
- [Runtime policy](runtime-policy.md)
- [Decisions](decisions/): [ADR 001](decisions/001-deno-platform-template.md),
  [ADR 002](decisions/002-realtime-transport-and-sync.md),
  [ADR 003](decisions/003-swappable-transport-and-local-data.md)
- [Design brief](design/brief.md): what every screen of Seed is for and how it should feel.
- [Laying out a screen](design/ui-layout.md): how the SPA's screens place preact-components'
  primitives.
- [Screenshots](screenshots/): `record.ts` re-records the README's pictures, and `admin-video.ts`
  (`deno task video:admin`) the website's admin panel video, under [its
  music](screenshots/MUSIC.md).
- [Website screenshots and social images](../apps/mpa/screenshots/README.md): how the website's
  product pictures and link cards are made.
- [Cutting a recording](video.md): `deno task video:cut` turns a talking-head recording into the
  long cut, one Short, captions, a Kdenlive project and the packaging drafts.

## Archive

Superseded designs, kept for their reasoning. Each says on its first line what replaced it.

- [Group sync design](archive/group-sync.md)
- [Group sync product requirements](archive/group-sync-platform.md)
- [Realtime transport analysis](archive/realtime-websockets.md)
- [Pursekin extraction inventory](archive/pursekin-extraction-inventory.md)
