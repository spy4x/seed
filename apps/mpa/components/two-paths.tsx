import { type ComponentChildren, Fragment, type JSX } from "preact"
import { IconArrowRight, IconCheck, IconGitHub } from "@spy4x/preact-icons"
import { Avatar } from "@spy4x/preact-ui/avatar"
import { Button } from "@spy4x/preact-ui/button"
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { HIRE_PRICES, hirePrice } from "../hire.ts"
import { DOCS_PATH, isPublishedDoc } from "../docs-site.ts"
import { REPOSITORY_URL } from "../brand.ts"
import { SITE_AUTHOR } from "../site.tsx"
import { TEST_FILE_COUNT } from "../repo-facts.ts"
import { TerminalText, useSite } from "../use-site.tsx"
import { siteEnglishText } from "@ui/newsletter/site-text.ts"
import { Band } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

/**
 * The quick start, one command per line, as the README runs it. No line carries a `#` comment:
 * interactive zsh, the macOS default, passes a comment's words to the command.
 */
export const QUICK_START = [
  `gh repo create my-product --template spy4x/seed --private --clone`,
  `cd my-product`,
  `deno task init`,
  `deno task dev`,
] as const

/**
 * What a reader can paste into an AI agent instead of typing the quick start: English in every
 * language, since agents read it best and the product's name stays as typed.
 */
export const AI_PROMPT = siteEnglishText().t(`HomeHero.aiPrompt`)

/**
 * The quick start in a terminal, one command per line. A command too long for a phone wraps under
 * its own start, past the `$` (16 px, about two characters), instead of running off the edge. It
 * wraps only between words: a browser may break after a hyphen, which split `--private` after `--`.
 */
function QuickStartLines(): JSX.Element {
  return (
    <TerminalText>
      {QUICK_START.map((line) => (
        <span key={line} class="block whitespace-pre-wrap ps-4 -indent-4">
          {`$ ${line}`.split(` `).map((word, index) => (
            <Fragment key={index}>
              {index > 0 && ` `}
              <span class="whitespace-nowrap">{word}</span>
            </Fragment>
          ))}
        </span>
      ))}
    </TerminalText>
  )
}

/** One of the two cards; alone in the row, it spans it. */
function PathCard(
  { id, titleId, title, children }: {
    id?: string
    titleId: string
    title: string
    children: ComponentChildren
  },
): JSX.Element {
  return (
    <article
      id={id}
      aria-labelledby={titleId}
      class="flex min-w-0 flex-col gap-4 rounded-card border border-subtle bg-surface p-6 lg:only:col-span-2"
    >
      <h3 id={titleId} class="text-xl font-semibold tracking-tight">{title}</h3>
      {children}
    </article>
  )
}

/**
 * The developer's way: the four commands, the AI prompt, the test count and the guide. The guide's
 * button comes last, as in the founder's card, so both buttons sit at their cards' bottom, on one
 * line whatever wraps above them.
 */
function BuildItYourself(): JSX.Element {
  const { t, rich, href } = useSite()
  return (
    <PathCard id="quick-start" titleId="quick-start-title" title={t.t(`TwoPaths.selfTitle`)}>
      <p class="text-muted text-pretty">{t.t(`TwoPaths.selfText`)}</p>
      <WindowFrame variant="terminal" title={t.t(`HomeQuickStart.terminal`)} class="min-w-0">
        <QuickStartLines />
      </WindowFrame>
      <p class="text-muted text-pretty">
        {rich(`HomeQuickStart.agent`, {
          prompt: () => (
            // The mono face runs larger than the sentence's at one size: 0.875em matches them.
            <code lang="en" dir="ltr" class="font-mono text-[0.875em] text-foreground select-all">
              {AI_PROMPT}
            </code>
          ),
        })}
      </p>
      <div class="mt-auto flex flex-col gap-4">
        <p class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
          {TEST_FILE_COUNT !== undefined && (
            <span>{t.t(`TwoPaths.tests`, { count: TEST_FILE_COUNT })}</span>
          )}
          <a
            href={REPOSITORY_URL}
            class="inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
            data-umami-event="github"
            data-umami-event-from="paths"
          >
            <IconGitHub class="size-4" aria-hidden="true" /> {t.t(`HomeHero.github`)}
          </a>
        </p>
        {isPublishedDoc(`get-started`) && (
          <div class="flex flex-col sm:flex-row">
            <Button
              href={href(`${DOCS_PATH}/get-started`)}
              variant="secondary"
              size="lg"
              data-e2e="home-get-started"
            >
              {t.t(`HomeQuickStart.guide`)}
            </Button>
          </div>
        )}
      </div>
    </PathCard>
  )
}

/** The three promises of the founder's card, by their catalog keys. */
const PROMISES = [`TwoPaths.hireOwned`, `TwoPaths.hireRefund`, `TwoPaths.hireFixes`] as const

// Seed's own site: see docs/start-a-product.md
/** The founder's way: the owner builds the product, from the price in `hire.ts`. */
function HaveMeBuildIt(): JSX.Element {
  const { t, href } = useSite()
  return (
    <PathCard titleId="paths-hire-title" title={t.t(`TwoPaths.hireTitle`)}>
      <p class="text-muted text-pretty">
        {t.t(`TwoPaths.hirePrice`, {
          price: hirePrice(HIRE_PRICES.mvpFrom, t.language),
          weeks: t.t(`Hire.weeks`, { count: HIRE_PRICES.mvpWeeks }),
        })}
      </p>
      <ul class="grid gap-3">
        {PROMISES.map((key) => (
          <li key={key} class="flex items-start gap-3">
            <IconCheck class="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
            <span class="text-pretty">{t.t(key)}</span>
          </li>
        ))}
      </ul>
      {/* Who builds it fills the space the shorter card leaves above its button. */}
      <p class="mt-auto flex items-center gap-3 text-sm text-muted" data-e2e="home-founders-byline">
        <Avatar src="/anton/photo-64.webp" name={SITE_AUTHOR.name} alt="" size="lg" />
        <span>{t.t(`ForFounders.byline`)}</span>
      </p>
      <div class="flex flex-col sm:flex-row">
        <Button
          href={href(`/for-founders`)}
          variant="secondary"
          size="lg"
          data-e2e="home-founders"
          data-umami-event="founders-page"
          data-umami-event-from="paths"
        >
          {t.t(`TwoPaths.hireAction`)} <IconArrowRight class="size-5" />
        </Button>
      </div>
    </PathCard>
  )
}

/**
 * "Two ways to start", side by side from 1024 px: build it yourself (`#quick-start`) or have the
 * owner build it. A product deletes the second card, and the first then spans the row. The
 * founder's card holds less, so it gets 2 parts of 5 and its text wraps more; the owner's byline
 * fills the rest of the space above its button.
 */
export function TwoPaths(): JSX.Element {
  const { t } = useSite()
  return (
    <Band labelledBy="paths-title">
      <div class="flex flex-col gap-8">
        <SectionIntro id="paths-title" title={t.t(`TwoPaths.title`)} />
        <div class="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <BuildItYourself />
          {/* Seed's own site: see docs/start-a-product.md */}
          <HaveMeBuildIt />
        </div>
      </div>
    </Band>
  )
}
