import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeaturePage.what": "What you get",
  "FeaturePage.how": "How it works",
  "FeaturePage.limits": "Limits",
  "FeaturePage.questions": "Questions",
  "FeaturePage.updated": "Last updated <time>{date}</time>",
  "FeaturePage.sectionLink": "Link to this section",
  "FeaturePage.guide": "Read the guide",
  "FeaturePage.code": "Read the code: <path>{path}</path>",
  "FeaturePage.otherFeatures": "Other features",
  "FeaturePage.readMore": "Read more about {name}",
  "FeaturePage.all": "All features",
  "FeaturePage.runtimeQuestion": "Does Seed run on Node or Bun?",
  "FeaturePage.runtimeAnswer":
    "Yes. The API, the background worker and the website run on Deno, Node or Bun, picked by one setting (APP_RUNTIME). Seed's own tasks run on Deno, which npm or Bun installs for you. See the runtimes section on the features page.",
  "FeaturePageMissing.title": "This feature page isn't here",
  "FeaturePageMissing.description":
    "It may have moved. Every feature Seed ships is on the features page.",
  "FeaturePageMissing.action": "See all features",
  "FeaturePageSignIn.name": "Sign-in",
  "FeaturePageSignIn.title": "Sign-in for your SaaS, without an auth service",
  "FeaturePageSignIn.description":
    "Passkeys, sign-in codes by email, Google, GitHub and two-factor, checked by your own API with no auth service or fee per user. Free and MIT-licensed.",
  "FeaturePageSignIn.h1": "Passkeys and sign-in for your SaaS, without an auth service",
  "FeaturePageSignIn.answer":
    "Seed signs people in with passkeys, sign-in codes by email, Google and GitHub, checked by its own API on your server, with no third-party auth service. Passwords, passkeys and sign-in codes work as soon as you deploy, with no fee per user; Google and GitHub each need two keys in the env file.",
  "FeaturePageSignIn.summary":
    "Passkeys, sign-in codes by email, Google, GitHub and two-factor, with no auth service.",
  "FeaturePageSignIn.how1":
    "The API checks every sign-in itself and answers with a signed session cookie. A passkey uses the browser's own WebAuthn: the server keeps only its public key, and each sign-in challenge works once. A sign-in code by email signs in or signs up, works once, for 10 minutes, only in the browser that asked, and is stored only as a hash.",
  "FeaturePageSignIn.how2":
    "An authenticator app adds two-factor sign-in with single-use recovery codes. The profile lists every way into the account and every signed-in device, and changing a way in asks for proof and sends an email. A visitor can also start in a guest account and add a way to sign in later.",
  "FeaturePageSignIn.authServiceQuestion": "Do I need an auth service?",
  "FeaturePageSignIn.authServiceAnswer":
    "No. Seed's own API checks passwords, passkeys, sign-in codes and the answers from Google and GitHub, on your server, so nothing is billed per user.",
  "FeaturePageSignIn.passkeysQuestion": "Does Seed support passkeys?",
  "FeaturePageSignIn.passkeysAnswer":
    "Yes. People add a passkey on their profile and sign in with it; the server stores only its public key, and each sign-in challenge works once.",
  "FeaturePageSignIn.twoFactorQuestion": "Does Seed have two-factor authentication?",
  "FeaturePageSignIn.twoFactorAnswer":
    "Yes. An authenticator app adds a one-time code at sign-in, also after a sign-in with Google or GitHub. If you lose your device, use one of the ten recovery codes you saved during setup. Each works once.",
  "FeaturePageSignIn.providersOffQuestion": "Can I leave Google or GitHub sign-in out?",
  "FeaturePageSignIn.providersOffAnswer":
    "Yes. Each one is off until both of its variables are set in the env file, so leaving them out turns it off.",
  "FeaturePageGroups.name": "Groups and roles",
  "FeaturePageGroups.title": "Groups and roles for your SaaS, without the plumbing",
  "FeaturePageGroups.description":
    "Groups with roles from viewer to owner, invitations, ownership transfer and an activity log, with one tenancy check for all data. Free and MIT-licensed.",
  "FeaturePageGroups.h1": "Groups and roles for your SaaS, without building multi-tenancy",
  "FeaturePageGroups.answer":
    "Seed gives every account a personal group at sign-up, and people make shared groups, invite others and give them roles from viewer to owner. The group is the one tenancy boundary, so a feature you add passes the same check as soon as it copies the notes aggregate.",
  "FeaturePageGroups.summary":
    "Groups with roles from viewer to owner, invitations and an activity log.",
  "FeaturePageGroups.how1":
    "Every row of shared data belongs to a group, and the API checks the person's role in that group before it reads or writes. A viewer reads, an editor also changes the group's data, and an admin and the owner also manage members and read the activity log.",
  "FeaturePageGroups.how2":
    "The owner hands ownership over in one step, and a deleted group can be restored within 30 days. Only an account whose email address is confirmed can invite.",
  "FeaturePageGroups.personalGroupQuestion": "Does every account get a group?",
  "FeaturePageGroups.personalGroupAnswer":
    "Yes. Each account gets a personal group at sign-up; a personal group and a shared one pass the same check.",
  "FeaturePageGroups.viewerQuestion": "Can a viewer change a group's data?",
  "FeaturePageGroups.viewerAnswer":
    "No. A viewer reads the group's data; an editor, an admin or the owner can change it.",
  "FeaturePageGroups.restoreQuestion": "Can a deleted group come back?",
  "FeaturePageGroups.restoreAnswer":
    "Yes. Its owner can restore it within 30 days; after that the worker removes it for good.",
  "FeaturePageGroups.secondModelQuestion":
    "Do I need a second permission system for my own features?",
  "FeaturePageGroups.secondModelAnswer":
    "No. A new aggregate copies the notes aggregate and its group check, so there is one permission model to keep.",
  "FeaturePageBilling.name": "Billing",
  "FeaturePageBilling.title": "Stripe billing for your SaaS, without webhook work",
  "FeaturePageBilling.description":
    "Per-member Stripe billing with a free plan, a 14-day trial, a grace period and server-side limits, kept in sync by webhooks. Free and MIT-licensed.",
  "FeaturePageBilling.h1": "Per-member Stripe billing for your SaaS, without writing it yourself",
  "FeaturePageBilling.answer":
    "Seed bills each group per member through Stripe Checkout and the customer portal, with a free plan, a 14-day trial and a grace period after a failed payment. You add three Stripe keys to the env file and set the billing provider to Stripe.",
  "FeaturePageBilling.summary":
    "Per-member Stripe billing with a free plan, a trial and a grace period.",
  "FeaturePageBilling.how1":
    "Stripe owns the money and the subscription. The app keeps only what Stripe's webhooks report and never decides a plan on its own; the quantity follows the member count, and plan limits are checked on the server.",
  "FeaturePageBilling.how2":
    "Every member reads the plan on the group's Billing tab, and only the owner gets the checkout and portal buttons. A failed payment keeps the plan for 7 days by default, then the group goes back to Free.",
  "FeaturePageBilling.withoutStripeQuestion": "Does billing work without Stripe?",
  "FeaturePageBilling.withoutStripeAnswer":
    "No. Stripe is the only provider today; without it billing stays off, and every group is on Free with no limits.",
  "FeaturePageBilling.trialQuestion": "Is there a free trial?",
  "FeaturePageBilling.trialAnswer": "Yes. The paid plan starts with a 14-day trial.",
  "FeaturePageBilling.failedPaymentQuestion": "Does a group keep its plan when a card fails?",
  "FeaturePageBilling.failedPaymentAnswer":
    "Yes. It keeps the plan for a grace period, 7 days by default, and the owner sees a notice with the date; then the group goes back to Free.",
  "FeaturePageBilling.cutQuestion": "Does Seed take a cut of payments?",
  "FeaturePageBilling.cutAnswer": "No. Seed is MIT-licensed; you pay only Stripe's own fees.",
  "FeaturePageRealtime.name": "Realtime sync",
  "FeaturePageRealtime.title": "Realtime sync for your SaaS, without a hosted service",
  "FeaturePageRealtime.description":
    "A change saved in one tab shows in every other open tab of the group within a second, over a WebSocket from your own API. Free and MIT-licensed.",
  "FeaturePageRealtime.h1": "Realtime updates for your SaaS, without a hosted realtime service",
  "FeaturePageRealtime.answer":
    "Seed sends each saved change to every open tab of the group over a WebSocket from its own API, so a note saved in one window shows in the others within a second, with no reload. It runs on your server with no realtime service to pay for; a feature you add gets it by copying the notes example.",
  "FeaturePageRealtime.summary":
    "A change saved in one tab shows in every other open tab, with no reload.",
  "FeaturePageRealtime.how1":
    "Each write is committed with the group's next sequence number, and the API pushes it to every member's open socket. A tab applies a change only when its number follows the last one it has; on a gap it asks the server for everything after its cursor, so a dropped message costs one extra request and never a wrong list.",
  "FeaturePageRealtime.how2":
    "A laptop that wakes from sleep reconnects and pulls what it missed. With the socket switched off, the app reads and writes over HTTP and checks for changes every 30 seconds.",
  "FeaturePageRealtime.realtimeQuestion": "Does Seed update in realtime?",
  "FeaturePageRealtime.realtimeAnswer":
    "Yes. A saved change shows in every open tab of the group within a second, with no reload.",
  "FeaturePageRealtime.realtimeServiceQuestion":
    "Do I need Pusher, Ably or another realtime service?",
  "FeaturePageRealtime.realtimeServiceAnswer":
    "No. The WebSocket is served by Seed's own API on your server.",
  "FeaturePageRealtime.realtimeSleepQuestion": "Does a tab catch up after the laptop sleeps?",
  "FeaturePageRealtime.realtimeSleepAnswer":
    "Yes. It reconnects and pulls every change after the last one it had.",
  "FeaturePageRealtime.realtimeOffQuestion": "Can I turn realtime off?",
  "FeaturePageRealtime.realtimeOffAnswer":
    "Yes. Set SPA_REALTIME=false: the app then checks for changes every 30 seconds and works the same.",
  "FeaturePageOffline.name": "Offline app",
  "FeaturePageOffline.title": "Offline app for your SaaS, without building sync",
  "FeaturePageOffline.description":
    "An installable app that opens with no network, keeps every list on the device and queues edits until the connection returns. Free and MIT-licensed.",
  "FeaturePageOffline.h1": "An offline-first app for your SaaS, without a sync engine to build",
  "FeaturePageOffline.answer":
    "Seed's app installs like a native one, opens with no network, shows every list it last saw and lets people add, edit and delete notes and tags offline. Your own feature picks one of three levels, online only, readable offline or writable offline, and follows the written recipe for it.",
  "FeaturePageOffline.summary":
    "An installable app that opens with no network and syncs when it returns.",
  "FeaturePageOffline.how1":
    'The device keeps an IndexedDB copy of each list, and writes wait in a queue with idempotency keys, so a change sent twice is applied once. A change the server cannot take shows as a conflict with "Keep mine" or "Use the server\'s"; nothing is overwritten on its own.',
  "FeaturePageOffline.how2":
    "A service worker keeps the app's page, scripts and styles, so it opens with no network. Sign-in, deleted items and two-factor set-up need the network.",
  "FeaturePageOffline.offlineQuestion": "Does Seed work offline?",
  "FeaturePageOffline.offlineAnswer":
    "Yes. The app opens with no network and shows every list it last saw.",
  "FeaturePageOffline.offlineEditsQuestion": "Can people edit while offline?",
  "FeaturePageOffline.offlineEditsAnswer":
    "Yes. Notes and tags work offline; other changes need the network, and the screen says so.",
  "FeaturePageOffline.conflictQuestion": "Does Seed catch two people changing the same note?",
  "FeaturePageOffline.conflictAnswer":
    'Yes. The later change shows as a conflict, and its author picks "Keep mine" or "Use the server\'s".',
  "FeaturePageOffline.removeOfflineQuestion": "Can I remove offline support?",
  "FeaturePageOffline.removeOfflineAnswer":
    "Yes. Turn it off with one switch, or delete one folder and follow the written checklist; a test fails when a step is missed.",
  "FeaturePageShortcuts.name": "Keyboard shortcuts",
  "FeaturePageShortcuts.title": "Keyboard shortcuts for your SaaS, without a library",
  "FeaturePageShortcuts.description":
    "Ctrl+K search that forgives typos, Cyrillic and the wrong keyboard layout, and a key for each section of the app. Free and MIT-licensed.",
  "FeaturePageShortcuts.h1": "A command palette and keyboard shortcuts for your SaaS, built in",
  "FeaturePageShortcuts.answer":
    "Seed's app and admin area open a search with Ctrl+K (⌘K on a Mac) that finds pages and actions even with a typo, in Cyrillic or in the wrong keyboard layout. Press ? for every shortcut; a feature you add lists its own keys in the same list and gets them in that dialog.",
  "FeaturePageShortcuts.summary":
    "Ctrl+K search that forgives typos and the wrong layout, and a key for each section.",
  "FeaturePageShortcuts.how1":
    "One list per app binds the keys and fills the ? dialog, so the dialog never shows a key that does nothing. G then a letter opens a section, N adds a note from any page, and the single-key shortcuts stay quiet while you type in a field.",
  "FeaturePageShortcuts.how2":
    'The search matches every word in any order, by prefix, with one typo in a longer word, and reads a query typed in the other keyboard layout or the other alphabet, so "зкщашду" finds "Open profile".',
  "FeaturePageShortcuts.shortcutsQuestion": "Does Seed have keyboard shortcuts?",
  "FeaturePageShortcuts.shortcutsAnswer":
    "Yes. Press ? in the app or the admin area to see them all.",
  "FeaturePageShortcuts.paletteQuestion": "Is there a command palette?",
  "FeaturePageShortcuts.paletteAnswer":
    "Yes. Ctrl+K (⌘K on a Mac) or / opens search over pages and actions.",
  "FeaturePageShortcuts.shortcutsTypingQuestion": "Do shortcuts fire while I type?",
  "FeaturePageShortcuts.shortcutsTypingAnswer":
    "No. Single-key shortcuts stay quiet in a field, and each device can turn them off; Ctrl+K and Esc keep working.",
  "FeaturePageDeploy.name": "Deploy",
  "FeaturePageDeploy.title": "Deploy your SaaS, without a cloud platform bill",
  "FeaturePageDeploy.description":
    "Docker Compose on one Linux server you rent: Traefik, Postgres, Valkey, S3 files, monitoring and backups, deployed in one command. Free and MIT-licensed.",
  "FeaturePageDeploy.h1": "Self-host your SaaS on one server, without a cloud platform bill",
  "FeaturePageDeploy.answer":
    "Seed runs on a Linux server you rent, with Docker Compose in development and production alike, and one command ships it. You prepare the server once with the written steps, then every later deploy is that command alone.",
  "FeaturePageDeploy.summary": "One Linux server, Docker Compose and one command to deploy.",
  "FeaturePageDeploy.how1":
    "The deploy copies the project to the server over SSH and starts it with Compose; on every deploy a one-shot service applies the database migrations. Traefik sits in front and asks Let's Encrypt for each host's certificate.",
  "FeaturePageDeploy.how2":
    "Postgres, Valkey, an S3 file store, metrics, logs and dashboards with alerts run beside the apps, and several products can share one server behind the same proxy.",
  "FeaturePageDeploy.kubernetesQuestion": "Do I need Kubernetes?",
  "FeaturePageDeploy.kubernetesAnswer":
    "No. Docker Compose on one server runs the whole product, in development and in production.",
  "FeaturePageDeploy.severalQuestion": "Can several products share one server?",
  "FeaturePageDeploy.severalAnswer":
    "Yes. They share one proxy, and each keeps its own directory, database and data; share a server only between products you trust alike.",
  "FeaturePageDeploy.backupQuestion": "Is there a backup?",
  "FeaturePageDeploy.backupAnswer":
    "Yes. An opt-in daily encrypted restic backup of the database, with a written restore.",
} satisfies Catalog
