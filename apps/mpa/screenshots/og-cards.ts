/** The Open Graph card of one website page: its words (marketing brief 4.3) and picture. */
export interface OgCard {
  file: string
  eyebrow: string
  title: string
  sub: string
  /** A dark picture under `static/`, such as `shots/notes-dark-1280.webp`, or "" for words only. */
  shot: string
  /** How far down the screenshot its frame starts, in the card's pixels. */
  top?: number
  /** How wide the screenshot is drawn, in the card's pixels: 860 unless set. */
  width?: number
}

/** The cards `capture.ts` renders into `static/og/`, one per page that has its own. */
export const OG_CARDS: OgCard[] = [
  {
    file: "home",
    eyebrow: "The free SaaS starter",
    title: "Everything your app needs before its first feature",
    sub: "Seed · sign-up, payments, groups and an admin panel that already work",
    shot: "shots/notes-dark-1280.webp",
  },
  {
    file: "features",
    eyebrow: "Features",
    title: "Auth, groups, billing, offline, admin.",
    sub: "Everything Seed ships, and what it does not yet",
    shot: "shots/group-members-dark-1280.webp",
  },
  {
    file: "admin",
    eyebrow: "Admin panel",
    title: "An admin panel for your SaaS.",
    sub: "Users · billing · audit log · roles",
    shot: "video/admin-panel-poster-1920.webp",
  },
  {
    file: "compare",
    eyebrow: "Compare",
    title: "Seed vs ShipFast, Supastarter, Makerkit, Open SaaS",
    sub: "Honest, sourced, checked 16 Oct 2026",
    shot: "",
  },
  {
    file: "pricing",
    eyebrow: "Pricing",
    title: "Seed is free.",
    sub: "MIT licence · you pay for one server",
    shot: "",
  },
  {
    file: "founders",
    eyebrow: "For founders",
    title: "Your product, built on parts that already work.",
    sub: "Sign-up, payments and an admin panel from day one",
    shot: "shots/billing-dark-1280.webp",
  },
  {
    file: "subscribe",
    eyebrow: "Newsletter",
    title: "What shipped in Seed, briefly.",
    sub: "A short email when Seed has news",
    shot: "",
  },
]
