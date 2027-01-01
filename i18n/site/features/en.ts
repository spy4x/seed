import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "Accounts and sign-in",
  "FeatureSignIn.title": "Sign-in, done",
  "FeatureSignIn.lead":
    "People sign up with an email and password and confirm the email with a code. They can reset a forgotten password, continue with Google or GitHub, sign in with a passkey, or get a sign-in code by email that also signs them up. Or they try the app first in a guest account and add a sign-in method later. An authenticator app adds two-factor authentication (2FA) with single-use recovery codes. People see every device they're signed in on and can sign the others out. Changing a sign-in method asks for proof and sends an email.",
  "FeatureSignIn.fact1":
    "Passwords hashed with PBKDF2-SHA-256 through Web Crypto, 600,000 rounds by default",
  "FeatureSignIn.fact2": "Signed session cookies, and an audit trail of every sign-in event",
  "FeatureSignIn.fact3": "Personal API tokens, stored only as keyed hashes",
  "FeatureSignIn.mcp":
    "An MCP endpoint, <code>/api/v1/mcp</code>: a person approves Claude or Gemini for one group and can revoke it at any time. <guide>Set it up</guide>",
  "FeatureSignIn.fact4":
    "Passkeys: only the public key is stored, and each sign-in challenge works once",
  "FeatureSignIn.fact5":
    "Email sign-in codes: an 8-character code signs in or signs up, works once, for 10 minutes, only in the browser that asked, and is stored only as a hash",
  "FeatureSignIn.fact6":
    "Guest accounts (anonymous sign-in): a visitor starts with one click and no sign-in method, then adds an email and password, Google, GitHub or a passkey to the same account",
  "FeatureSignIn.fact7":
    "Wrong passwords counted per sign-in name across every network address, then a short lock",
  "FeatureSignIn.code": "Read the sign-in code",
  "FeatureTeams.nav": "Groups and roles",
  "FeatureTeams.title": "Groups with roles, from the first minute",
  "FeatureTeams.lead":
    "Every account gets a personal group at sign-up. People make shared groups, invite others, give them roles from viewer to owner and hand ownership over in one step. A deleted group can be restored within 30 days, and each group keeps an activity log.",
  "FeatureTeams.fact1":
    "The group is the one tenancy boundary: personal and shared data pass the same check",
  "FeatureTeams.fact2": "The app, its code and this site all call it a group",
  "FeatureTeams.fact3": "No second permission model to keep in sync with the first",
  "FeatureTeams.fact4": "Invitations, role changes and ownership transfer, each with its own tests",
  "FeatureTeams.code": "Read the groups domain",
  "FeatureOverview.nav": "Group overview",
  "FeatureOverview.title": "Overview for each group",
  "FeatureOverview.lead":
    "Key numbers and a chart for any date range. Each person can hide and reorder the widgets, and their layout follows them to their other devices.",
  "FeatureOverview.fact1":
    "Each number compared with the previous period, without a red or green verdict",
  "FeatureOverview.fact2": "Counts only: no note's text and no ranking of people",
  "FeatureOverview.fact3": "Each widget loads, fails and retries on its own",
  "FeatureOverview.fact4":
    "A new aggregate adds its own widgets, and the admin area shows them too",
  "FeatureOverview.code": "Read the overview widgets",
  "FeatureBilling.nav": "Per-member billing",
  "FeatureBilling.title": "Per-member billing, through Stripe",
  "FeatureBilling.lead":
    "People see a pricing table, a free plan with limits and a 14-day trial of the paid plan. The owner sees what one more member costs before inviting them, and a clear notice with a date when a card fails.",
  "FeatureBilling.fact1":
    "Stripe Checkout and the customer portal; the webhook is the only source of the plan",
  "FeatureBilling.fact2": "Quantities that follow the member count",
  "FeatureBilling.fact3": "A grace period after a failed payment, 7 days by default",
  "FeatureBilling.fact4": "Plan limits checked on the server, not only in the app",
  "FeatureBilling.fact5":
    "One-time purchases, such as a credit pack, through the same Stripe Checkout",
  "FeatureBilling.fact6":
    "Optional Stripe Managed Payments: Stripe sells as the merchant of record and files the tax, once it approves your account",
  "FeatureBilling.referralCredit":
    "Referral credit: each group gets one member's monthly price on its plan once a friend pays, capped at its first payment",
  "FeatureBilling.notYet1": "Payment providers other than Stripe",
  "FeatureBilling.code": "Read the billing guide",
  "FeaturePrivacy.nav": "Privacy",
  "FeaturePrivacy.title": "Accounts people can leave",
  "FeaturePrivacy.lead":
    "People download a copy of their data and delete their account from the profile, with 7 days to change their mind. Read notifications are deleted after 90 days.",
  "FeaturePrivacy.fact1":
    "Download my data: a ZIP of JSON and CSV files, prepared in the background, kept 7 days",
  "FeaturePrivacy.fact2": "Deletion waits 7 days; signing in again cancels it",
  "FeaturePrivacy.fact3":
    "Nightly clean-up of read notifications, dead invitations and old audit events",
  "FeaturePrivacy.code": "Read the account deletion code",
  "FeatureExport.nav": "Export and import",
  "FeatureExport.title": "Your data leaves with you",
  "FeatureExport.lead":
    "Export any group to an open JSON file and import it later as a new group, or download it as spreadsheets. The original group is never overwritten.",
  "FeatureExport.fact1": "The owner exports; anyone who can create a group can import",
  "FeatureExport.fact2":
    "The whole file is checked before anything is written, then imported in one step",
  "FeatureExport.fact3":
    "Every note and tag gets a new id, so an import never collides with what is there",
  "FeatureExport.fact4": "Each aggregate registers its own part of the file",
  "FeatureExport.fact5":
    "Notes come in from a CSV too: match its columns, see every refused row, save them as one batch and undo it in one step",
  "FeatureExport.code": "Read the export code",
  "FeatureLanguages.nav": "Languages",
  "FeatureLanguages.title": "In nine languages from the start",
  "FeatureLanguages.lead":
    "The app, the admin area and this website speak {languages}. People choose their language in the app, and it is saved with their account. Each page of this website has its own address in every language.",
  "FeatureLanguages.fact1":
    "One TypeScript catalog per language, checked by a test that names every missing or outdated message",
  "FeatureLanguages.fact2":
    "Plurals, numbers and dates through the platform's own Intl, with no i18n library",
  "FeatureLanguages.fact3":
    "hreflang links on every page of the website, and a sitemap that lists each language",
  "FeatureLanguages.fact4": "Arabic pages read right to left",
  "FeatureLanguages.fact5": "Emails arrive in the reader's language",
  "FeatureLanguages.code": "Read the translation guide",
  "FeatureRealtime.nav": "Realtime",
  "FeatureRealtime.title": "Changes show up without a reload",
  "FeatureRealtime.lead":
    "A member's change appears in every open tab of the group, and a laptop that wakes from sleep catches up on what it missed.",
  "FeatureRealtime.fact1": "A standard WebSocket, with a sequence on every change",
  "FeatureRealtime.fact2": "A tab that wakes from sleep reconnects and pulls what it missed",
  "FeatureRealtime.fact3":
    "Realtime can be switched off: the app then polls on a timer and works the same",
  "FeatureRealtime.code": "Read the realtime design",
  "FeatureFast.nav": "Fast by default",
  "FeatureFast.title": "Screens open from the device, then catch up",
  "FeatureFast.lead":
    "Every list the app has shown, except the deleted notes and groups, is kept on the device. A screen paints that copy at once and swaps in the server's answer when it arrives, so moving around the open app does not wait on a round trip. Opening the app checks the sign-in with the server first, the first visit downloads the data, and a few screens always ask the server.",
  "FeatureFast.fact1":
    "The device copy paints first, then the server's answer replaces it (cachedRead over IndexedDB)",
  "FeatureFast.fact2":
    "The notes list's search and filters run over the list on the device, with no request per keystroke",
  "FeatureFast.fact3":
    "Still waits on the server: the sign-in check when the app opens, the deleted notes and groups, and every save, such as changing the plan or sending an invitation",
  "FeatureFast.fact4":
    "With no network, a note or tag change waits in a queue until the network returns",
  "FeatureFast.code": "Read how the device copy works",
  "FeatureOffline.nav": "Offline app",
  "FeatureOffline.title": "An app that opens with no network",
  "FeatureOffline.lead":
    "The app installs like a native one, opens with no network and sends queued changes when the network returns. A stale change shows as a conflict to settle, never as a silent overwrite.",
  "FeatureOffline.fact1": "An IndexedDB copy of each list and a write queue with idempotency keys",
  "FeatureOffline.fact2": "“Keep mine” or “Use the server's” for each conflict",
  "FeatureOffline.fact3":
    "Turn it off with one setting, or remove it: delete one folder and follow a written checklist",
  "FeatureOffline.code": "Read the offline guide",
  "FeatureShortcuts.nav": "Keyboard shortcuts",
  "FeatureShortcuts.title": "Keyboard shortcuts in the app and the admin area",
  "FeatureShortcuts.lead":
    "Press ? to see every shortcut. N adds a note from any page without leaving it, and G then a letter opens a section. Shortcuts stay out of the way while you type in a field.",
  "FeatureShortcuts.fact1": "Ctrl K (⌘K on a Mac) or / opens search",
  "FeatureShortcuts.fact2":
    "One list per app binds the keys and fills the ? dialog, so it never shows a key that does nothing",
  "FeatureShortcuts.fact3":
    "Single-key shortcuts can be turned off on a device; Ctrl K and Esc keep working",
  "FeatureShortcuts.fact4": "In the admin area, G then a letter opens each module",
  "FeatureShortcuts.code": "Read the shortcuts code",
  "FeaturePush.nav": "Notifications",
  "FeaturePush.title":
    "Notifications in the app, on the phone, the desktop and Telegram, plus a weekly digest",
  "FeaturePush.lead":
    "People are notified when they're invited, given a new role or handed a group: in the app, by web push on their phone or desktop, and in Telegram once they link it.",
  "FeaturePush.fact1": "Web push with your own keys, made by one task: deno task vapid-key:create",
  "FeaturePush.fact2": 'An unread count in the app, and "Mark all as read"',
  "FeaturePush.fact3": "Each device's push subscription listed on the profile",
  "FeaturePush.fact4":
    "A Telegram bot, off until you set its token: linked with a one-time code, and your product's own commands added in one file",
  "FeaturePush.fact5":
    "A weekly e-mail digest of what changed in your groups, off until a person turns it on: they pick the weekday, the hour and the time zone in their profile",
  "FeaturePush.code": "Read the web push service",
  "FeatureWorker.nav": "Background work",
  "FeatureWorker.title": "Work that survives a crash",
  "FeatureWorker.lead":
    "Mail and notifications go out even when the server restarts halfway, because the work is saved before it is done. Your own jobs run now, later or on a schedule.",
  "FeatureWorker.fact1":
    "Each command writes its event in the same database transaction as the change",
  "FeatureWorker.fact2": "A worker drains that outbox and sends mail, push and live updates",
  "FeatureWorker.fact3":
    "A job is one definition: a name, a handler and, if it repeats, its schedule",
  "FeatureWorker.fact4":
    "A failed attempt is retried with growing waits; operators see every run in the admin",
  "FeatureWorker.code": "Read docs/jobs.md",
  "FeatureCatalog.nav": "Catalog",
  "FeatureCatalog.title": "A catalog for a shop, a menu or rentals",
  "FeatureCatalog.lead":
    "Your operators add items with photos, colours and sizes in the admin area, and the website shows them on pages search engines understand, with what is sold out marked.",
  "FeatureCatalog.fact1":
    "Off until you set CATALOG=true; the currency and the languages are two more settings",
  "FeatureCatalog.fact2":
    "Prices in the smallest unit, texts in each language you keep, sold out per colour and size",
  "FeatureCatalog.fact3":
    "The worker turns photos into AVIF and WebP, and every change in the admin area goes to the audit log",
  "FeatureCatalog.fact4":
    "One tracking link per place you share an item, counted in Umami: <guide>read the catalog guide</guide>",
  "FeatureCatalog.code": "Read the catalog code",
  "FeatureYourFeature.nav": "Your own features",
  "FeatureYourFeature.title": "Add a feature by copying one",
  "FeatureYourFeature.lead":
    "Notes is a complete feature in every layer: database, API, screen, offline and tests. A new feature copies it, file by file, from a list that names each file in order.",
  "FeatureYourFeature.fact1": "One shape for every feature, so the code stays easy to find",
  "FeatureYourFeature.fact2": "Each layer has its own tests to copy with it",
  "FeatureYourFeature.fact3": "Every id is a time-ordered UUID (version 7)",
  "FeatureYourFeature.code": "Read docs/aggregates.md",
  "FeatureAdmin.nav": "Admin area",
  "FeatureAdmin.title": "An admin area for your operators",
  "FeatureAdmin.lead":
    "Your operators find a person by name or address and see their sign-in methods, sessions, groups and history. From the same place they manage groups, refund a payment, look after the newsletter's subscribers, see every background job, run a failed one again and check the system's health.",
  "FeatureAdmin.watch": "Watch it in {seconds} seconds",
  "FeatureAdmin.fact1": "A separate app on its own host, with its own session cookie",
  "FeatureAdmin.fact2": {
    "one": "{count} module, from the dashboard to API tokens",
    "other": "{count} modules, from the dashboard to API tokens",
  },
  "FeatureAdmin.fact3": "Risky actions ask first, and every action is written to the audit log",
  "FeatureAdmin.fact4":
    "In-app feedback: people press F in the app, and you answer by email from the admin app",
  "FeatureAdmin.fact5":
    "Support can open the app as a person sees it, read-only, so nothing in their account changes",
  "FeatureAdmin.code": "Read the admin app",
  "FeatureDeploy.nav": "Deploy and monitoring",
  "FeatureDeploy.title": "One server, one command",
  "FeatureDeploy.lead":
    "Seed runs on any Linux server you rent, with Docker Compose for development and production alike. Several products can share one server.",
  "FeatureDeploy.fact1": "Traefik in front, with automatic certificates",
  "FeatureDeploy.fact2": "Postgres and Valkey beside the apps",
  "FeatureDeploy.fact3":
    "Garage, an S3 file store, for images and PDFs on notes and for profile pictures. Uploads go through signed links and are checked by their contents. Photos, HEIC included, become small AVIF and WebP versions with location and other metadata removed",
  "FeatureDeploy.fact4": "VictoriaMetrics, VictoriaLogs and Grafana, with alerts",
  "FeatureDeploy.fact5":
    "An opt-in daily encrypted restic backup of the database, and a written restore",
  "FeatureDeploy.fact6": "Release images published from CI when you push a version tag",
  "FeatureDeploy.code": "Read the Compose files",
  "FeatureWebsite.nav": "Public website",
  "FeatureWebsite.title": "A public website to adapt",
  "FeatureWebsite.lead":
    "This site: fast, server-rendered and usable with JavaScript turned off, with pricing, legal pages, a blog and a newsletter.",
  "FeatureWebsite.fact1":
    "Preact rendered on the server, built with Vite; every action a real link or form",
  "FeatureWebsite.fact2":
    "A plans table read from the app's plan catalog, ready for your pricing page",
  "FeatureWebsite.fact3":
    "A newsletter with double opt-in, one-click unsubscribe and mails in the reader's language",
  "FeatureWebsite.fact4":
    "A blog written in the admin panel, with posts in each language and their translations, topics, interactive figures readers can try, comments that an operator approves before they show under a post, a published video on the post page with a click-to-load poster and a transcript, an RSS feed, article and VideoObject structured data, old links that redirect when a post's URL changes, covers in the post lists, images uploaded from the editor, an optional Dev.to cross-post that names the post as the original, automatic posts to Telegram, Mastodon, Bluesky, Hashnode and LinkedIn, and an IndexNow ping, off until you set its key, so Bing and other search engines hear of a new or changed post at once",
  "FeatureWebsite.fact5":
    "Contact links set in the admin panel, shown in the footer and the structured data",
  "FeatureWebsite.fact6":
    "An optional catalog for a shop, edited in the admin panel: items with photos, colours, sizes, a size chart and sold-out sizes, in every language you sell in, with a short tracking link per item and place you share it",
  "FeatureWebsite.fact7": "sitemap.xml, robots.txt, canonical links and Open Graph images",
  "FeatureWebsite.fact8":
    "Optional cookieless analytics in your own Umami, with an event on every call to action and a Stats page in the admin panel: visits and order clicks per source and per item, and the app's steps from sign-up to upgrade",
  "FeatureWebsite.code": "Read the website's code",
  "FeatureQuality.nav": "Tests",
  "FeatureQuality.title": "Tested where it matters",
  "FeatureQuality.lead": {
    "one":
      "{count} browser test suite for the app, plus unit and screen tests, all run in CI. Every change goes through a pull request and a review before it merges.",
    "other":
      "{count} browser test suites for the app, plus unit and screen tests, all run in CI. Every change goes through a pull request and a review before it merges.",
  },
  "FeatureQuality.leadUncounted":
    "Browser test suites for the app, plus unit and screen tests, all run in CI. Every change goes through a pull request and a review before it merges.",
  "FeatureQuality.fact1": "Browser tests with Playwright, against the real API and database",
  "FeatureQuality.fact2": "Unit and screen tests next to the code they test",
  "FeatureQuality.fact3": "Integration tests against Postgres",
  "FeatureQuality.code": "Read the browser tests",
  "FeaturesFaq.serverlessQuestion": "Can Seed run on Vercel or serverless functions?",
  "FeaturesFaq.serverlessAnswer":
    "No. Seed runs as long-lived containers with Docker Compose on one Linux server you rent, because the API keeps WebSocket connections open and a worker drains a queue.",
  "FeaturesFaq.runtimeQuestion": "Can Seed run on Node.js or Bun?",
  "FeaturesFaq.runtimeAnswer":
    "Yes. The API, the background worker and the website run on Deno, Node or Bun: one setting in the env file, APP_RUNTIME, picks the runtime. Seed's own tasks and tests run on Deno, which npm or Bun installs for you, so you need no separate Deno install.",
  "FeaturesFaq.databaseQuestion": "Can Seed use a database other than Postgres?",
  "FeaturesFaq.databaseAnswer":
    "No. Seed is built on Postgres: its migrations, queries and integration tests assume it.",
  "FeaturesFaq.nativeQuestion": "Can Seed ship as a mobile or desktop app?",
  "FeaturesFaq.nativeAnswer":
    "Yes, on phones. Seed comes with Android and iOS apps that open your hosted web app: you build them from the repository and publish them on Google Play and the App Store under your own name. The web app also installs from the browser on phones and desktops and opens with no network. A desktop app is planned.",
  "FeatureWebsite.fact9":
    "Every page in nine languages, each at its own address with hreflang links; the legal pages stay in English",
  "FeatureTeams.alt":
    "A group's activity log: who added which note or tag, and when, with a link to open each note.",
  "FeatureBilling.alt":
    "A sample group's Billing tab, at the demo's example prices: Pro plan with its renewal date, €36.00 a month, for 4 members at €9.00 each, the owner included, with buttons to change the card, view invoices and cancel the plan.",
  "FeaturePush.alt":
    "The notifications page: three unread notices about a new group owner, a role change and an invitation, each row opening what it is about.",
  "FeatureBilling.catalog":
    "Plans live in one catalog file; <pricing>the plans table below</pricing> is drawn from it",
  "Features.title": "Seed features: auth, groups, billing, offline, admin",
  "Features.description":
    "What Seed ships: 2FA and social sign-in, groups with roles, per-member Stripe billing, realtime, an offline app, an admin area, monitoring and backups.",
  "FeaturesHero.title": "Everything Seed ships, and what it doesn't yet",
  "FeaturesHero.lead":
    "Seed is a free, MIT-licensed SaaS starter with email, Google and GitHub sign-in, passkeys, email sign-in codes, guest accounts, 2FA, groups with roles, per-member Stripe billing, realtime updates, an offline app, an admin area, monitoring and optional daily encrypted backups. Each section below links to its code.",
  "FeaturesHero.note":
    'Seed is usable today, built in public. Anything missing is marked "Not built yet" next to the feature it affects, with a link to its issue when one is open.',
  "Features.compare": "How Seed compares",
  "FeaturesFaq.title": "Can Seed do that?",
  "FeatureSection.issue": "issue #{number}",
  "FeatureSection.forDevelopers": "For developers",
} satisfies Catalog
