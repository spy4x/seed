import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "Try the live demo",
  "CtaBand.title": "See it working in a minute",
  "CtaBand.signInTitle": "Already have an account?",
  "CtaBand.invitation": "You need an invitation to create an account.",
  "CtaBand.lead": "Take a look around and see whether it suits you.",
  "CtaBand.seedLead":
    "The demo is the app you get on day one. Open it without signing up: your guest account starts with sample data.",
  "CtaBand.signUp": "Create an account",
  "Architecture.webApp": "Web app",
  "Architecture.website": "Website",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "Mail, push",
  "Architecture.webAppNote": "Preact, in the browser",
  "Architecture.websiteNote": "Preact, on the server",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "every change",
  "Architecture.workerNote": "the slow work",
  "Architecture.mailNote": "and clean-up",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "events, same transaction",
  "Architecture.caption": "All on one server, behind Traefik, with Valkey and Grafana",
  "Architecture.captionTop": "All on one server, behind Traefik,",
  "Architecture.captionBottom": "with Valkey and Grafana",
  "Architecture.label":
    "How Seed fits together: the web app and the website call the API, the API writes every change and its events to Postgres, and the worker sends mail and push from those events. Everything runs on one server.",
  "Home.title": "Seed: the free SaaS starter built on web standards",
  "Home.description":
    "Seed is a free, MIT-licensed SaaS starter: sign-up, groups, payments, an admin panel and an offline app. Pursekin and Issuemill are built on it.",
  "HomeStatus.signIn":
    "Sign-up, sign-in, email verification, password reset, Google and GitHub sign-in, passkeys, email sign-in codes, 2FA with an authenticator app and recovery codes",
  "HomeStatus.guests":
    "Guest accounts: try the app with one click, keep the account by adding a sign-in method",
  "HomeStatus.groups": "Groups with members, roles, invitations and ownership transfer",
  "HomeStatus.export":
    "Exporting a group to a file, importing one as a new group, and importing notes from a CSV",
  "HomeStatus.attachments": "Images and PDFs attached to notes, up to each plan's storage limit",
  "HomeStatus.billing": "Per-member billing with trials, through Stripe",
  "HomeStatus.account":
    "A profile picture, the list of signed-in devices, a download of your own data, and account deletion with a 7‑day undo",
  "HomeStatus.tokens":
    "Personal API tokens, and a way to connect AI assistants such as Claude or Gemini",
  "HomeStatus.realtime": "Realtime, the offline app and web push",
  "HomeStatus.digest":
    "A weekly e-mail digest of what changed in your groups, off until a person turns it on",
  "HomeStatus.telegram":
    "A Telegram bot: notifications in a chat, and your own commands in one file",
  "HomeStatus.admin": "The admin panel",
  "HomeStatus.website": "The outbox worker, the newsletter and this website",
  "HomeStatus.languages":
    "The app, the admin panel and this website in nine languages: {languages}",
  "HomeStatus.notBuiltAndroid": "An Android app in the Play Store",
  "HomeStatus.notBuiltDesktop": "A desktop app for Windows, macOS and Linux",
  "Testimonials.eyebrow": "In their own words",
  "Testimonials.title": "Feedback from people who tried Seed",
  "Testimonials.lead":
    "Picked from the feedback sent in Seed's app, and shown in full with the writer's permission.",
  "Testimonials.pictureAlt": "Profile picture of the person quoted",
  "HomeFaq.tryQuestion": "Can I try it without an account?",
  "HomeFaq.tryAnswer":
    "Yes. “Try the live demo” opens the app in a guest account with demo data, no email or password needed. You can add a sign-in method, but the demo is still wiped every day. Seed itself needs no account at all: clone it from GitHub.",
  "HomeFaq.fastQuestion": "Why does a Seed app feel fast?",
  "HomeFaq.fastAnswer":
    "Once it is open, it does not wait on the server to show what you have already seen. The app keeps a copy of each list on the device, paints a screen from it at once and replaces it with the server's answer when that arrives. The notes list's search and filters run on the device. Opening the app checks your sign-in with the server first, the first visit downloads the data, and saving a change waits on the server.",
  "HomeFaq.freeQuestion": "Is Seed really free?",
  "HomeFaq.freeAnswer":
    "Yes. It is MIT-licensed: use it for any number of products, commercial or not, publish your fork, no account needed. You pay only for one server you rent and for services you turn on, such as Stripe or an email provider.",
  "HomeFaq.stackQuestion": "Why Hono and Preact instead of Next.js?",
  "HomeFaq.stackAnswer":
    "They run on web standards (<code>fetch</code>, <code>Request</code>, Web Crypto, ES modules), start fast and need few dependencies, so there is less to update and less that breaks. If you work in the Next.js ecosystem, a Next.js starter will suit you better; <compare>the comparison</compare> names good ones.",
  "HomeFaq.clientQuestion": "Can I use it for client work?",
  "HomeFaq.clientAnswer":
    "Yes. MIT allows it, and that is how I use it. Your client needs no licence of their own.",
  "HomeFaq.productionQuestion": "Is it production-ready?",
  "HomeFaq.productionAnswer":
    "Yes. I run two of my own products on it, Pursekin and Issuemill, and every change is tested before and after it goes in. A few parts are not built yet: <status>see the list</status>.",
  "HomeFaq.buildQuestion": "I'm not a developer. Can you build it for me?",
  "HomeFaq.buildAnswer":
    "Yes. I build products on Seed from {price}, with everything in your name. <link>See what you get</link>.",
  "HomeHero.title": "Everything your app needs before its first feature",
  "HomeHero.lead":
    "Seed is the free SaaS starter that real products run on. Sign-up, payments, groups and an admin panel already work, so you build only the part that makes your product yours.",
  "HomeHero.founders":
    "Not a developer? I build products on Seed for founders. <link>See what you get and what it costs</link>.",
  "HomeHero.stack": "MIT licence · Deno, Node or Bun · one server with Docker Compose",
  "HomeHero.github": "View on GitHub",
  "HomeHero.demoTitle": "Seed in one minute, from git clone to the admin panel",
  "HomeHero.demoCaption":
    "1-minute demo with captions and music: clone, run, write a note, open the admin panel.",
  "HomeHero.aiPrompt":
    'Create my new product "Acme" from https://github.com/spy4x/seed and run it locally',
  "HomeFeatures.eyebrow": "What you get",
  "HomeFeatures.title": "What already works",
  "HomeFeatures.lead":
    "Each part below works today and is tested in CI. Google and GitHub sign-in and Stripe billing need your own keys, so they are off in the demo.",
  "HomeFeatures.signInTitle": "Sign-up and sign-in",
  "HomeFeatures.signInLink": "How sign-in works",
  "HomeFeatures.signInAlt":
    "The security page of a profile: the password, an Add a passkey button, two-factor sign-in turned on, and the top of the list of signed-in devices.",
  "HomeFeatures.signInText":
    "People sign in with email, Google, GitHub or a passkey. They can set up an authenticator app, save recovery codes and sign out any device.",
  "HomeFeatures.billingTitle": "Payments",
  "HomeFeatures.billingLink": "How billing works",
  "HomeFeatures.billingText":
    "Each group pays per member through Stripe, with a free plan, trials and extra time when a card fails. The owner sees the new price before inviting anyone.",
  "HomeFeatures.realtimeTitle": "Live, even offline",
  "HomeFeatures.realtimeLink": "How realtime and offline work",
  "HomeFeatures.realtimeText":
    "A change shows up at once on every open screen. The app installs on a phone or computer, opens without internet and sends your changes when the connection is back.",
  "HomeFeatures.groupsTitle": "Groups with roles",
  "HomeFeatures.groupsLink": "How groups work",
  "HomeFeatures.groupsText":
    "Every account starts with a group. Invite people, give each one a role from viewer to owner, and restore a deleted group within 30 days.",
  "HomeFeatures.adminTitle": "Admin panel",
  "HomeFeatures.adminLink": "Tour the admin panel",
  "HomeFeatures.adminText":
    "Find any person, see what happened on their account, refund a payment or block them. Risky actions ask first, and every action is logged.",
  "HomeFeatures.websiteTitle": "Public website",
  "HomeFeatures.websiteLink": "What the website includes",
  "HomeFeatures.websiteText":
    "This site is the example: a home page, pricing, legal pages, a blog with videos and comments you approve first, and a newsletter, in nine languages.",
  "HomeFeatures.all": "All features, with screenshots and status",
  "HomeServer.text":
    "Docker Compose starts the API, the worker, the web app, Postgres, Valkey and Traefik with automatic certificates. Metrics and logs go to VictoriaMetrics and VictoriaLogs with Grafana on top, and a backup container saves an encrypted copy of the database every day. Nothing bills you per request, so a traffic spike costs you nothing extra.",
  "HomeServer.skip":
    "Skip Seed if you want serverless functions or Vercel: it is built for a server you control.",
  "HomeQuickStart.agent": "Or ask your AI agent: <prompt></prompt>.",
  "HomeQuickStart.terminal": "Terminal",
  "HomeQuickStart.guide": "Read the step-by-step guide",
  "HomeStatus.eyebrow": "Honest status",
  "HomeStatus.title": "Where it stands today",
  "HomeStatus.lead":
    "I build Seed alone and run two of my own products on it. Here is what works, all of it tested in CI, and what is not built yet.",
  "HomeStatus.works": "Works today",
  "HomeStatus.notBuilt": "Not built yet",
  "HomeStatus.follow": "Follow progress on GitHub",
  "HomeWho.eyebrow": "Who builds Seed",
  "HomeWho.title": "Built by one engineer, for real client work",
  "HomeWho.text":
    "I'm Anton Shubin, a senior full-stack engineer and tech lead, freelancing since 2013 through my company NeatSoft in Singapore. Seed is the groundwork I kept rebuilding for clients, now in one place. I run my own products on it, so when something breaks, I fix it.",
  "HomeWho.build": "Have me build your product",
  "HomeWho.about": "About me",
  "HomeWho.upwork": "Upwork profile",
  "HomeWho.issues": "GitHub issues",
  "HomeFaq.eyebrow": "Questions",
  "HomeFaq.title": "Before you start",
  "Hire.weeks": {
    "one": "{count} week",
    "other": "{count} weeks",
  },
  "Hire.seedFree": "Seed stays free and MIT-licensed whether or not you hire me.",
  "BuiltOnSeed.eyebrow": "Built with Seed",
  "BuiltOnSeed.title": "Two of my own products are built on it",
  "BuiltOnSeed.pursekin":
    "A finance tracker for a person or a family, in any mix of currencies. The demo opens without an account, and anyone can sign up.",
  "BuiltOnSeed.pursekinDemo": "Open Pursekin's demo",
  "BuiltOnSeed.status": "What works today and what is not built yet",
  "BuiltOnSeed.issuemill":
    "It runs my AI coding agents on GitHub issues, with a review before every change goes in. I use it every day, and it takes no new users yet.",
  "BuiltOnSeed.issuemillLink": "About Issuemill",
  "BuiltOnSeed.all": "Every product built with Seed",
  "BuiltWith.title": "Built with Seed: products running on it",
  "BuiltWith.description":
    "Pursekin and Issuemill, two of my own products, are built on Seed, the free SaaS starter. See what Seed gave each one and what each added.",
  "BuiltWith.crumb": "Built with Seed",
  "BuiltWith.heading": "Products built with Seed",
  "BuiltWith.lead":
    "Both products here are mine. I build them on Seed, so every gap I hit gets fixed in Seed first. Here is what each one took from it and what it added.",
  "BuiltWith.gave": "What Seed gave it",
  "BuiltWith.added": "What it added",
  "BuiltWith.visit": "Visit <name>{site}</name>",
  "BuiltWith.demo": "Open the demo",
  "BuiltWith.code": "Source on GitHub",
  "BuiltWith.end": "Want to build yours? <link>Start a product from Seed</link>",
  "BuiltWith.pursekin": "A finance tracker for a person or a family, in any mix of currencies.",
  "BuiltWith.pursekinStatus":
    "The demo opens without an account. Anyone can sign up for the paid cloud.",
  "BuiltWith.pursekinGave":
    "Sign-in, households as groups with roles, live sync on every device, the offline app, nine languages, the admin panel and deploy to one server.",
  "BuiltWith.pursekinAdded":
    "Accounts in any currency with one total, budgets, transfers, repeating payments, spreadsheet export and a Telegram bot.",
  "BuiltWith.pursekinAlt":
    "Pursekin's overview of a sample household for the last 30 days: €3,800.00 of income, €1,534.20 of spending, and €2,265.80 kept.",
  "BuiltWith.issuemill":
    "It runs my AI coding agents on GitHub issues, with a review before every change goes in.",
  "BuiltWith.issuemillStatus":
    "I use it every day. It takes no new users yet, and its code is private.",
  "BuiltWith.issuemillGave":
    "Sign-in, the admin panel, its website in nine languages and deploy to one server.",
  "BuiltWith.issuemillAdded":
    "Picking up issues, running the agents, the review before each merge, and a dashboard of every run.",
  "TwoPaths.title": "Two ways to start",
  "TwoPaths.selfTitle": "Build it yourself",
  "TwoPaths.selfText": "Free under the MIT licence, with every feature.",
  "TwoPaths.tests": {
    "one": "{count} test file, run in CI",
    "other": "{count} test files, all run in CI",
  },
  "TwoPaths.hireTitle": "Have me build it",
  "TwoPaths.hirePrice": "Your product on Seed, from {price}. A first version from {weeks}.",
  "TwoPaths.hireOwned": "Code, accounts and servers in your name from day one",
  "TwoPaths.hireRefund": "A refund in the first five days if it is not working",
  "TwoPaths.hireFixes": "Bugs fixed free for 30 days",
  "TwoPaths.hireAction": "See what you get",
  "FeatureTierSettled.eyebrow": "Settled for you",
  "FeatureTierSettled.title": "A SaaS starter with groups and billing already wired",
  "FeatureTierSettled.lead":
    "Accounts, groups and money: the parts every product needs before its first feature, and the ones that are easiest to get wrong.",
  "FeatureTierSettled.status":
    "Tested in CI. Google and GitHub sign-in and Stripe need your own keys, so they are off in the demo.",
  "FeatureTierReady.eyebrow": "Ready when you need it",
  "FeatureTierReady.title": "Realtime, offline and background work",
  "FeatureTierReady.lead":
    "The parts most starters leave out, because they are hard: live updates, an app that works with no network, and work that must not get lost.",
  "FeatureTierReady.status":
    "Offline writing covers notes and tags; every other list opens offline with what it last showed.",
  "FeatureTierRuntime.eyebrow": "Runtime",
  "FeatureTierRuntime.nav": "Runtimes",
  "FeatureTierRuntime.title": "Runs on Deno, Node and Bun",
  "FeatureTierRuntime.lead":
    "The API, the worker and the website run unchanged on Deno, Node and Bun, and CI starts them on all three for every change. One line in the env file, APP_RUNTIME, picks the runtime. The code is built on web standards (fetch, Request, Web Crypto, WebSocket, ES modules); Seed's own tasks and tests run on Deno, which npm or Bun installs for you. In October 2026 the makers of Deno <announced>announced</announced> one more year of support with monthly bug-fix and security releases, after which they end its development; Deno stays open source.",
  "FeatureTierRuntime.pick": "How to pick the runtime",
  "FeatureTierOperations.eyebrow": "Operations",
  "FeatureTierOperations.title": "Run it, watch it, support the people on it",
  "FeatureTierOperations.lead":
    "One server you rent, the tools to see what it does, and an area where your operators help the people who use your product.",
  "FeatureTierOperations.status":
    "Every module below ships today. Anything not built yet is listed under it.",
  "FeatureVisuals.deployCaption":
    "Shortened: the rsync and Compose output between the steps is left out.",
  "FeatureVisuals.services": "Services on the server",
  "FeatureVisuals.serviceFiles": "Garage file store",
  "FeatureVisuals.serviceBackups": "restic backups",
  "Loops.realtimeName": "Realtime sync",
  "Loops.realtimeTitle":
    "A note saved in the left window appears in the right window within a second, with no reload.",
  "Loops.realtimeCaption":
    "Two windows, one account. Save in one, and the other updates by itself.",
  "Loops.offlineName": "Offline editing",
  "Loops.offlineTitle":
    "The app goes offline, a note is edited, and on reconnect the conflict chooser asks which version to keep.",
  "Loops.offlineCaption":
    "Offline edits wait in an outbox. If someone changed the same note, you choose which version to keep.",
  "Loops.shortcutsName": "Keyboard shortcuts",
  "Loops.shortcutsTitle":
    "Ctrl+K opens the command palette. A misspelled, a Cyrillic and a wrong-layout search each find the same action, which then runs.",
  "Loops.shortcutsCaption":
    "Press Ctrl+K (⌘K on a Mac). Search forgives typos, Cyrillic and the wrong keyboard layout.",
  "Loops.speedName": "Instant screens",
  "Loops.speedTitle":
    "The same clicks in two windows. On the left, a usual app shows a spinner before each note opens; on the right, Seed opens each note at once.",
  "Loops.speedCaption":
    "The same clicks in both windows. The usual app waits for the server each time; Seed opens notes from the copy on the device.",
  "Loops.speedUsualLabel": "A usual app",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog
