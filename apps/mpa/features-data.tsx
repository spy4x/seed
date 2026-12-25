// Seed's own site: see docs/start-a-product.md
/**
 * Every feature page the website serves: each (`/features/<slug>`) draws one feature of
 * `feature-tiers.tsx`, with the facts and "Not built yet" items from the same object. Every word of
 * both is a key of the `site` catalog (`i18n/site/`), so each page exists in every language the
 * site serves: `/de/features/<slug>` is the German one. A product built on Seed rewrites this file
 * and those keys to describe its own features.
 *
 * @module
 */
import type { Translator } from "@spy4x/platform/universal/i18n"
import type { Language } from "@domain/identity"
import { type Feature, source } from "./feature-tiers.tsx"
import { DEFAULT_LANGUAGE, localePath } from "./languages.ts"

/** A question on a feature page, its answer starting with "Yes.", "No." or "Not yet.". */
export interface FeatureQuestion {
  /** The answer's anchor in the FAQ list. */
  id: string
  question: string
  answer: string
}

declare const translated: unique symbol

/**
 * One feature page. Its facts, "Not built yet" items, picture and code link come from the feature
 * of the same id in `tiers` (`feature-tiers.tsx`), so `/features` and the page never disagree. In
 * {@link FEATURE_PAGES} every text field (`name` to `how`, and each question and answer) is a key
 * of the `site` catalog; {@link featurePageIn} turns them into a {@link FeaturePage}.
 */
export interface FeaturePageKeys {
  /** The page's address: `/features/<slug>`. Never renamed. */
  slug: string
  /** The feature's id in `tiers` (`feature-tiers.tsx`), when it is not the slug. */
  feature?: string
  /** The page's last crumb and its card's title under "Other features". */
  name: string
  /** The `<title>`, under 60 characters: "{Feature} for your SaaS, without {the usual cost}". */
  title: string
  /** The meta description, under 155 characters, ending "Free and MIT-licensed." */
  description: string
  /** The searcher's phrase, as a statement. */
  h1: string
  /** Two or three sentences: yes and how, then what it takes to adopt. */
  answer: string
  /** One sentence for this page's card on the other feature pages. */
  summary: string
  /** "How it works", one or two short paragraphs. Empty, the section is not drawn. */
  how: readonly string[]
  /** The written guide: a site path, such as `/docs/billing`, when published; else its GitHub file. */
  guide?: string
  /** The code "Read the code" opens, when the feature's own code link is a guide. */
  code?: string
  /** 3 to 5 questions people type. Empty, the section is not drawn. */
  questions: readonly FeatureQuestion[]
  /** The app's screen the demo opens on, as `/try`'s `next`. Left out, the demo's start page. */
  demo?: string
  /** The day this page's words last changed: its "Last updated" line and the sitemap's `lastmod`. */
  updated: string
}

/**
 * A {@link FeaturePageKeys} in the words of one language. The type-only brand keeps a page of
 * catalog keys, which has the same fields, from passing for it.
 */
export interface FeaturePage extends FeaturePageKeys {
  readonly [translated]: true
}

/** The runtime question, the same on every page that asks it. */
const RUNTIME_QUESTION: Omit<FeatureQuestion, "id"> = {
  question: `FeaturePage.runtimeQuestion`,
  answer: `FeaturePage.runtimeAnswer`,
}

/**
 * The feature pages, in the order "Other features" lists them, with their words as catalog keys.
 * Every claim was checked against the code and docs on `main` on 2026-11-01, the realtime and
 * shortcuts pages on 2026-11-02.
 */
export const FEATURE_PAGES: readonly FeaturePageKeys[] = [
  {
    slug: `sign-in`,
    name: `FeaturePageSignIn.name`,
    title: `FeaturePageSignIn.title`,
    description: `FeaturePageSignIn.description`,
    h1: `FeaturePageSignIn.h1`,
    answer: `FeaturePageSignIn.answer`,
    summary: `FeaturePageSignIn.summary`,
    how: [`FeaturePageSignIn.how1`, `FeaturePageSignIn.how2`],
    guide: source(`docs/sign-in-providers.md`),
    questions: [
      {
        id: `faq-auth-service`,
        question: `FeaturePageSignIn.authServiceQuestion`,
        answer: `FeaturePageSignIn.authServiceAnswer`,
      },
      {
        id: `faq-passkeys`,
        question: `FeaturePageSignIn.passkeysQuestion`,
        answer: `FeaturePageSignIn.passkeysAnswer`,
      },
      {
        id: `faq-two-factor`,
        question: `FeaturePageSignIn.twoFactorQuestion`,
        answer: `FeaturePageSignIn.twoFactorAnswer`,
      },
      {
        id: `faq-providers-off`,
        question: `FeaturePageSignIn.providersOffQuestion`,
        answer: `FeaturePageSignIn.providersOffAnswer`,
      },
      { id: `faq-runtime`, ...RUNTIME_QUESTION },
    ],
    demo: `/profile/security`,
    updated: `2026-11-02`,
  },
  {
    slug: `groups`,
    feature: `teams`,
    name: `FeaturePageGroups.name`,
    title: `FeaturePageGroups.title`,
    description: `FeaturePageGroups.description`,
    h1: `FeaturePageGroups.h1`,
    answer: `FeaturePageGroups.answer`,
    summary: `FeaturePageGroups.summary`,
    how: [`FeaturePageGroups.how1`, `FeaturePageGroups.how2`],
    guide: source(`docs/aggregates.md`),
    questions: [
      {
        id: `faq-personal-group`,
        question: `FeaturePageGroups.personalGroupQuestion`,
        answer: `FeaturePageGroups.personalGroupAnswer`,
      },
      {
        id: `faq-viewer`,
        question: `FeaturePageGroups.viewerQuestion`,
        answer: `FeaturePageGroups.viewerAnswer`,
      },
      {
        id: `faq-restore`,
        question: `FeaturePageGroups.restoreQuestion`,
        answer: `FeaturePageGroups.restoreAnswer`,
      },
      {
        id: `faq-second-model`,
        question: `FeaturePageGroups.secondModelQuestion`,
        answer: `FeaturePageGroups.secondModelAnswer`,
      },
    ],
    demo: `/groups`,
    updated: `2026-11-01`,
  },
  {
    slug: `billing`,
    name: `FeaturePageBilling.name`,
    title: `FeaturePageBilling.title`,
    description: `FeaturePageBilling.description`,
    h1: `FeaturePageBilling.h1`,
    answer: `FeaturePageBilling.answer`,
    summary: `FeaturePageBilling.summary`,
    how: [`FeaturePageBilling.how1`, `FeaturePageBilling.how2`],
    guide: `/docs/billing`,
    code: source(`apps/api/features/billing/`),
    questions: [
      {
        id: `faq-without-stripe`,
        question: `FeaturePageBilling.withoutStripeQuestion`,
        answer: `FeaturePageBilling.withoutStripeAnswer`,
      },
      {
        id: `faq-trial`,
        question: `FeaturePageBilling.trialQuestion`,
        answer: `FeaturePageBilling.trialAnswer`,
      },
      {
        id: `faq-failed-payment`,
        question: `FeaturePageBilling.failedPaymentQuestion`,
        answer: `FeaturePageBilling.failedPaymentAnswer`,
      },
      {
        id: `faq-cut`,
        question: `FeaturePageBilling.cutQuestion`,
        answer: `FeaturePageBilling.cutAnswer`,
      },
    ],
    demo: `/groups`,
    updated: `2026-11-01`,
  },
  {
    slug: `realtime`,
    name: `FeaturePageRealtime.name`,
    title: `FeaturePageRealtime.title`,
    description: `FeaturePageRealtime.description`,
    h1: `FeaturePageRealtime.h1`,
    answer: `FeaturePageRealtime.answer`,
    summary: `FeaturePageRealtime.summary`,
    how: [`FeaturePageRealtime.how1`, `FeaturePageRealtime.how2`],
    guide: source(`docs/decisions/002-realtime-transport-and-sync.md`),
    code: source(`apps/spa/src/realtime/`),
    questions: [
      {
        id: `faq-realtime`,
        question: `FeaturePageRealtime.realtimeQuestion`,
        answer: `FeaturePageRealtime.realtimeAnswer`,
      },
      {
        id: `faq-realtime-service`,
        question: `FeaturePageRealtime.realtimeServiceQuestion`,
        answer: `FeaturePageRealtime.realtimeServiceAnswer`,
      },
      {
        id: `faq-realtime-sleep`,
        question: `FeaturePageRealtime.realtimeSleepQuestion`,
        answer: `FeaturePageRealtime.realtimeSleepAnswer`,
      },
      {
        id: `faq-realtime-off`,
        question: `FeaturePageRealtime.realtimeOffQuestion`,
        answer: `FeaturePageRealtime.realtimeOffAnswer`,
      },
    ],
    demo: `/notes`,
    updated: `2026-11-02`,
  },
  {
    slug: `offline`,
    name: `FeaturePageOffline.name`,
    title: `FeaturePageOffline.title`,
    description: `FeaturePageOffline.description`,
    h1: `FeaturePageOffline.h1`,
    answer: `FeaturePageOffline.answer`,
    summary: `FeaturePageOffline.summary`,
    how: [`FeaturePageOffline.how1`, `FeaturePageOffline.how2`],
    guide: `/docs/offline`,
    code: source(`apps/spa/src/offline/`),
    questions: [
      {
        id: `faq-offline`,
        question: `FeaturePageOffline.offlineQuestion`,
        answer: `FeaturePageOffline.offlineAnswer`,
      },
      {
        id: `faq-offline-edits`,
        question: `FeaturePageOffline.offlineEditsQuestion`,
        answer: `FeaturePageOffline.offlineEditsAnswer`,
      },
      {
        id: `faq-conflict`,
        question: `FeaturePageOffline.conflictQuestion`,
        answer: `FeaturePageOffline.conflictAnswer`,
      },
      {
        id: `faq-remove-offline`,
        question: `FeaturePageOffline.removeOfflineQuestion`,
        answer: `FeaturePageOffline.removeOfflineAnswer`,
      },
    ],
    demo: `/notes`,
    updated: `2026-11-01`,
  },
  {
    slug: `shortcuts`,
    name: `FeaturePageShortcuts.name`,
    title: `FeaturePageShortcuts.title`,
    description: `FeaturePageShortcuts.description`,
    h1: `FeaturePageShortcuts.h1`,
    answer: `FeaturePageShortcuts.answer`,
    summary: `FeaturePageShortcuts.summary`,
    how: [`FeaturePageShortcuts.how1`, `FeaturePageShortcuts.how2`],
    questions: [
      {
        id: `faq-shortcuts`,
        question: `FeaturePageShortcuts.shortcutsQuestion`,
        answer: `FeaturePageShortcuts.shortcutsAnswer`,
      },
      {
        id: `faq-palette`,
        question: `FeaturePageShortcuts.paletteQuestion`,
        answer: `FeaturePageShortcuts.paletteAnswer`,
      },
      {
        id: `faq-shortcuts-typing`,
        question: `FeaturePageShortcuts.shortcutsTypingQuestion`,
        answer: `FeaturePageShortcuts.shortcutsTypingAnswer`,
      },
    ],
    demo: `/notes`,
    updated: `2026-11-02`,
  },
  {
    slug: `deploy`,
    name: `FeaturePageDeploy.name`,
    title: `FeaturePageDeploy.title`,
    description: `FeaturePageDeploy.description`,
    h1: `FeaturePageDeploy.h1`,
    answer: `FeaturePageDeploy.answer`,
    summary: `FeaturePageDeploy.summary`,
    how: [`FeaturePageDeploy.how1`, `FeaturePageDeploy.how2`],
    guide: source(`docs/deploy.md`),
    questions: [
      {
        id: `faq-kubernetes`,
        question: `FeaturePageDeploy.kubernetesQuestion`,
        answer: `FeaturePageDeploy.kubernetesAnswer`,
      },
      {
        id: `faq-several`,
        question: `FeaturePageDeploy.severalQuestion`,
        answer: `FeaturePageDeploy.severalAnswer`,
      },
      {
        id: `faq-backup`,
        question: `FeaturePageDeploy.backupQuestion`,
        answer: `FeaturePageDeploy.backupAnswer`,
      },
      { id: `faq-runtime`, ...RUNTIME_QUESTION },
    ],
    updated: `2026-11-02`,
  },
]

/** One of {@link FEATURE_PAGES} in the language of `t`: every key replaced by its words. */
export function featurePageIn(t: Translator<string>, page: FeaturePageKeys): FeaturePage {
  const words: FeaturePageKeys = {
    ...page,
    name: t.t(page.name),
    title: t.t(page.title),
    description: t.t(page.description),
    h1: t.t(page.h1),
    answer: t.t(page.answer),
    summary: t.t(page.summary),
    how: page.how.map((key) => t.t(key)),
    questions: page.questions.map(({ id, question, answer }) => ({
      id,
      question: t.t(question),
      answer: t.t(answer),
    })),
  }
  return words as FeaturePage
}

/** The address of the feature page `slug` in `language`: `/features/<slug>`, `/de/features/<slug>`. */
export function featurePath(slug: string, language: Language = DEFAULT_LANGUAGE): string {
  return localePath(language, `/features/${slug}`)
}

/** The page about the feature with this id in `tiers` (`feature-tiers.tsx`), if it has one. */
export function pageOfFeature(id: string): FeaturePageKeys | undefined {
  return FEATURE_PAGES.find((page) => (page.feature ?? page.slug) === id)
}

/** The feature page at `/features/<slug>`, or `undefined` for an address that has none. */
export function featurePage(slug: string): FeaturePageKeys | undefined {
  return FEATURE_PAGES.find((page) => page.slug === slug)
}

/** A section of a feature page, in its fixed order. */
export interface FeaturePageSection {
  id: `what` | `how` | `limits` | `questions`
  label: string
}

/**
 * The sections a feature page draws, in order, labelled in the language of `t`: a section with
 * nothing to say is left out, and so is its "On this page" entry, because both read this list.
 */
export function featurePageSections(
  t: Translator<string>,
  page: FeaturePage,
  feature: Feature,
): FeaturePageSection[] {
  const sections: (FeaturePageSection | false)[] = [
    feature.facts.length > 0 && { id: `what`, label: t.t(`FeaturePage.what`) },
    (page.how.length > 0 || Boolean(feature.visual)) &&
    { id: `how`, label: t.t(`FeaturePage.how`) },
    (feature.notYet?.length ?? 0) > 0 && { id: `limits`, label: t.t(`FeaturePage.limits`) },
    page.questions.length > 0 && { id: `questions`, label: t.t(`FeaturePage.questions`) },
  ]
  return sections.filter((section): section is FeaturePageSection => section !== false)
}
