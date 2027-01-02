import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Founding.month": "{price} a month",
  "Founding.year": "{price} a year",
  "Founding.memberMonth": "{price} per member a month",
  "Founding.memberYear": "{price} per member a year",
  "Founding.either": "{month} or {year}",
  "Founding.orYear": "or {price}",
  "Founding.regular": "regular price",
  "Founding.offer": "Founding price: {count} of {places} places left.",
  "Founding.kept": "Keep this price while you stay subscribed on the same billing period",
  "Founding.faqQuestion": "What is the founding price?",
  "Founding.faqAnswer":
    "The first {places} paying groups pay {price}, instead of {regular}. They keep that price while they stay subscribed. It ends for good if the subscription ends or they switch between monthly and yearly. The number of places left is the real count. An open checkout holds a place for {minutes} minutes, so the number can go up again.",
  "Pricing.title": "Seed pricing: a free, MIT-licensed SaaS starter",
  "Pricing.description":
    "Seed is free under MIT, with no paid tier. Running it costs one Linux server at your host's price, plus any services you turn on.",
  "Pricing.crumb": "Pricing",
  "Pricing.savingMember":
    "{plan} costs {monthly} a month or {yearly} a year per member. Each member saves {saving} compared with paying monthly.",
  "Pricing.saving":
    "{plan} costs {monthly} a month or {yearly} a year: {saving} less than paying monthly.",
  "PricingFaq.paidQuestion": "Is there a paid version of Seed?",
  "PricingFaq.paidAnswer":
    "No. There's no pro tier, no licence key and no feature held back. If you want help, hire me: my time is the only thing I sell.",
  "PricingFaq.serverQuestion": "What does a server cost?",
  "PricingFaq.serverAnswer":
    "Whatever your host charges for one Linux machine with Docker. Seed has no per-user or per-request fees of its own.",
  "PricingFaq.oweQuestion": "Do I owe anything if my product makes money?",
  "PricingFaq.oweAnswer":
    "No. MIT asks only that you keep its copyright and licence notice with the code.",
  "PricingFaq.mvpQuestion": "Where does {price} come from?",
  "PricingFaq.mvpAnswer":
    "It is the starting price of a typical MVP: sign-up, payments, an API, an admin panel and deployment. Your quote depends on your features and is fixed before work starts.",
  "PricingFaq.mvpLink": "How an MVP build works",
  "PricingFaq.referralQuestion": "Do I get anything for inviting a friend?",
  "PricingFaq.referralCreditAnswer":
    "Yes, on a paid plan in the app: share your referral link. Once your friend pays, each group gets one member's monthly price on its plan in credit, capped at its first payment. Seed itself stays free.",
  "PricingHero.eyebrow": "Pricing",
  "PricingHero.title": "Seed is free. Here is what it costs to run.",
  "PricingHero.lead":
    "Seed is a free, MIT-licensed SaaS starter, with no paid tier and no account. You pay only for one server you rent and for optional services such as Stripe.",
  "PricingFaq.title": "About the price",
  "PricingWays.eyebrow": "What you pay",
  "PricingWays.title": "Three ways to use Seed, and what each costs",
  "PricingWays.lead":
    "Seed has no paid tier and no licence key. I earn my living building client products on it, so the code stays free.",
  "PricingWays.useTitle": "Use Seed yourself",
  "PricingWays.useUnit": "MIT licence, no account",
  "PricingWays.useText":
    "The full source under MIT, every feature, every update. Any number of products, commercial or not, client work included.",
  "PricingWays.runTitle": "Run it in production",
  "PricingWays.runPrice": "One server",
  "PricingWays.runUnit": "at your host's price",
  "PricingWays.runAction": "Read the deploy guide",
  "PricingWays.runText":
    "Seed runs on one Linux server you rent; several products can share it. Stripe, an email provider and Google or GitHub sign-in are optional, and each bills you directly.",
  "PricingWays.hireTitle": "Have me build your product on it",
  "PricingWays.hirePrice": "From {price}",
  "PricingWays.hireUnit": "from {weeks} to a live product",
  "PricingWays.hireAction": "See how it works",
  "PricingWays.hireText":
    "Your product from idea to live deployment, on servers in your name. A quote for your scope before any work starts.",
  "PricingWays.other":
    'Other help is priced openly too: a 60-minute strategy session is {session}, and ongoing work is {hourly} an hour or from {retainer} a month. A price that says "from" becomes a fixed quote after a free call, before any work starts, and a change of scope gets its own quote first.',
  "DemoPlans.eyebrow": "Billing, working",
  "DemoPlans.title": "The demo's plans: an example of the billing you get",
  "DemoPlans.noticeTitle": "These are not Seed's prices",
  "DemoPlans.notice":
    "These are the demo app's plans, read from its plan catalog, so you can try checkout, trials and per-member billing. The demo starts you in a guest account; checkout asks you to add a sign-in method first. Your product sets its own plans in one file, <code>libs/domain/billing</code>.",
  "DemoPlans.choose": "Try in the demo",
  "DemoPlans.chooseName": "Try in the demo: {name}",
  "DemoPlans.recommended": "Recommended",
  "DemoPlans.member": "member",
  "DemoPlans.trial": {
    "one": "The first {count} day free",
    "other": "The first {count} days free",
  },
  "DemoPlans.start":
    "In the demo you start on Free and change the plan on your group's billing page.",
  "DemoPlans.tax": "Prices include VAT and sales tax where they apply.",
  "DemoPlan.freeDescription": "For trying things out.",
  "DemoPlan.freeNotes": "Up to 10 notes per group",
  "DemoPlan.freeMembers": "Up to 3 members per group",
  "DemoPlan.freeFiles": "100 files, 200 MB per group",
  "DemoPlan.freeGroups": "Up to 3 Free groups per person",
  "DemoPlan.proDescription": "For a group that relies on it.",
  "DemoPlan.proBilled": "Billed per member, the owner included",
  "DemoPlan.proNotes": "Unlimited notes",
  "DemoPlan.proFiles": "Unlimited files, 10 GB in all",
  "DemoPlan.proMembers": "Up to 50 members",
  "DemoPlan.proRoles": "Promote members to editor or admin",
  "Catalog.title": "Catalog",
  "Catalog.intro": "Everything for sale, with prices, sizes and colours.",
  "Catalog.categories": "Categories",
  "Catalog.all": "All",
  "Catalog.empty": "Nothing for sale yet",
  "Catalog.emptyLead": "New items appear here as soon as they are ready.",
  "Catalog.categoryIntro": "{category}: prices, sizes and colours.",
  "CatalogItem.intro": "{item}: price, sizes and colours.",
  "CatalogItem.photos": "Photos",
  "CatalogItem.material": "Material",
  "CatalogItem.fit": "Fit",
  "CatalogItem.care": "Care",
  "CatalogItem.inStock": "{choice}: in stock",
  "CatalogItem.soldOut": "{choice}: sold out",
} satisfies Catalog
