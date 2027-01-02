import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "AdminTour.title": "Admin panel for your SaaS: users, billing, audit log",
  "AdminTour.description":
    "Seed's admin panel: find a person, end their sessions, refund a payment, run a failed job again. Risky actions ask first; all are logged. Free, MIT.",
  "AdminTour.heroTitle": "An admin panel for the people who run your product",
  "AdminTour.heroLead":
    "Seed ships an operator area on its own host. Your operators find a person, see their sign-in methods, sessions and groups, and help them: end a session, send a password-reset email, refund a payment. Risky actions ask first, and every action lands in the audit log.",
  "AdminTour.code": "Read the admin app's code",
  "AdminTour.dashboard": "Dashboard",
  "AdminTour.dashboardText": "People, sign-ups, who is active, groups and notes over 30 days.",
  "AdminTour.stats": "Stats",
  "AdminTour.statsText": "Website visits and order clicks from your Umami. Totals only.",
  "AdminTour.users": "Users",
  "AdminTour.usersText": "Find a person, block them, end a session or send a reset email.",
  "AdminTour.groups": "Groups",
  "AdminTour.groupsText": "Members, invitations and files. Remove a file or change the owner.",
  "AdminTour.billing": "Billing",
  "AdminTour.billingText": "Who pays and what you earn. Refund, give free time or cancel.",
  "AdminTour.newsletter": "Newsletter",
  "AdminTour.newsletterText": "Who subscribed and what was sent. Export the list as CSV.",
  "AdminTour.blog": "Blog",
  "AdminTour.blogText":
    "Posts for the site in each language, from draft to published, posted to your channels automatically. Readers' comments wait for your approval.",
  "AdminTour.contactLinks": "Contact links",
  "AdminTour.contactLinksText": "Where people reach you, in the site's footer, with no deploy.",
  "AdminTour.feedback": "Feedback",
  "AdminTour.feedbackText":
    "What people send from the app, with its page and rating, to answer by email and mark done.",
  "AdminTour.search": "Search insights",
  "AdminTour.searchText":
    "What signed-in users search for, what found nothing and which result they picked.",
  "AdminTour.catalog": "Catalog",
  "AdminTour.catalogText": "An optional shop: items, prices, sizes, photos and share links.",
  "AdminTour.audit": "Audit log",
  "AdminTour.auditText": "Every sign-in, change and operator action. Export it as CSV.",
  "AdminTour.jobs": "Jobs",
  "AdminTour.jobsText": "Every background job. Run a failed one again or cancel it.",
  "AdminTour.imports": "Imports",
  "AdminTour.importsText":
    "Every group's file imports: counts, timing and why one failed. Never the file's content.",
  "AdminTour.system": "System",
  "AdminTour.systemText": "The health of the database, the cache, the job queue and the backup.",
  "AdminTour.tokens": "API tokens",
  "AdminTour.tokensText":
    "Every API token and approved app, whose it is and when it was last used.",
  "AdminTour.operator": "Operator",
  "AdminTour.operatorText":
    "Day-to-day support: find people, end sessions, send password-reset emails, manage groups.",
  "AdminTour.supervisor": "Supervisor",
  "AdminTour.supervisorText":
    "Also refunds payments, cancels a subscription at once and hands a group to another member.",
  "AdminTour.administrator": "Administrator",
  "AdminTour.administratorText": "Also assigns roles, up to one below their own.",
  "AdminTour.guarantee2fa":
    "Signing in to the admin asks for a 2FA code from every operator who has turned 2FA on.",
  "AdminTour.guaranteeHidden":
    'Anyone below operator gets "page not found", as if the admin didn\'t exist.',
  "AdminTour.guaranteeLogged":
    "Risky actions ask first, and every action is written to the audit log.",
  "AdminTour.guaranteeView":
    "An operator can open the app as a person sees it, read-only, for 30 minutes. The start and end are logged.",
  "AdminTour.guaranteePrivate":
    "The admin panel shows counts and account facts, never the text of a person's notes. An operator sees that text in the read-only view.",
  "AdminTour.crumb": "Admin panel",
  "AdminTour.meta": "{seconds} seconds · {sound} · Sample data",
  "AdminTour.transcriptJump": "Read what the video shows",
  "AdminTour.modulesEyebrow": "Modules",
  "AdminTour.modulesTitle": {
    "one": "{count} module, one per job",
    "other": "{count} modules, one per job",
  },
  "AdminTour.modulesLead":
    "Each module is one entry in the admin's icon rail. Add your own by copying one: the steps are in <doc>docs/admin-modules.md</doc>.",
  "AdminTour.rolesEyebrow": "Roles",
  "AdminTour.rolesTitle": "Nobody acts on an equal or higher role",
  "AdminTour.rolesLead":
    "Operators work in tiers. A higher role can do everything a lower one can, and no one can act on a person whose role is equal to or higher than their own.",
  "AdminTour.transcriptTitle": "What the video shows",
  "AdminTour.transcriptEnglish":
    "The video and its captions are in English, so the list below is too.",
  "AdminTour.sampleData": "The people and groups in the video are made-up sample data.",
  "AdminTour.download": "Download the video (MP4, {size})",
  "AdminTour.ctaTitle": "Read the code, then make it yours",
  "AdminTour.ctaLead":
    "The admin app lives in the same repository as the product, runs on its own host, and is free under the MIT licence.",
  "AdminTour.tryTitle": "Try the admin panel yourself",
  "AdminTour.tryLead":
    "Sign in to the live demo's admin panel with this account. You will see the made-up people and everyone who signed up to the demo, with their addresses and IP addresses. Everything is wiped every day. Changes to the website and emails to real subscribers are switched off.",
  "AdminTour.tryEmail": "Email",
  "AdminTour.tryPassword": "Password",
  "AdminTour.tryOpen": "Open the admin panel",
  "AdminVideo.soundLine": "Music, no speech",
  "AdminVideo.soundLabel": "with music and no speech",
  "AdminVideo.soundTranscript": "Music plays under the video. There is no speech.",
  "AdminVideo.label": "The Seed admin panel, a video of {seconds} seconds {sound}",
  "AdminVideo.stillAlt":
    "Watch the admin panel video: the Users page, listing made-up people with their role, status and when they were last seen.",
} satisfies Catalog
