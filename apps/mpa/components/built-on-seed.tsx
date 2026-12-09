// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight } from "@spy4x/preact-icons"
import { useSite } from "../use-site.tsx"
import { Band, type BandTone } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

/** Pursekin's name, its own site, and its demo that opens without an account. */
export const PURSEKIN = {
  name: `Pursekin`,
  site: `https://pursekin.com`,
  demo: `https://demo.pursekin.com`,
} as const

/** Ringmaster's name and its page on antonshubin.com, its one link: its repository is private. */
export const RINGMASTER = {
  name: `Ringmaster`,
  page: `https://antonshubin.com/tools/ringmaster`,
} as const

export interface BuiltOnSeedProps {
  /** An anchor other pages link to, such as `status` on the home page. */
  id?: string
  /** The band's background, so the band alternates with its neighbours on each page. */
  tone?: BandTone
}

/**
 * The "Runs on Seed" band: the two products the owner runs on Seed, each with one line and one
 * link, then the link to the list of what works today and what is not built yet.
 */
export function BuiltOnSeed({ id, tone = "alt" }: BuiltOnSeedProps): JSX.Element {
  const { t, href } = useSite()
  const link = "inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
  return (
    <Band id={id} labelledBy="built-on-seed-title" tone={tone}>
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="built-on-seed-title"
          eyebrow={t.t(`BuiltOnSeed.eyebrow`)}
          title={t.t(`BuiltOnSeed.title`)}
        />
        <ul class="grid gap-4 md:grid-cols-2 md:gap-6" data-e2e="built-on-seed">
          <li class="flex flex-col gap-3 rounded-card border border-subtle bg-surface p-6">
            <h3 class="text-lg font-semibold" translate={false}>
              <a href={PURSEKIN.site} class="underline underline-offset-4">{PURSEKIN.name}</a>
            </h3>
            <p class="text-muted text-pretty">{t.t(`BuiltOnSeed.pursekin`)}</p>
            <a href={PURSEKIN.demo} class={`mt-auto ${link}`}>
              {t.t(`BuiltOnSeed.pursekinDemo`)} <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
          </li>
          <li class="flex flex-col gap-3 rounded-card border border-subtle bg-surface p-6">
            <h3 class="text-lg font-semibold" translate={false}>
              <a href={RINGMASTER.page} class="underline underline-offset-4">{RINGMASTER.name}</a>
            </h3>
            <p class="text-muted text-pretty">{t.t(`BuiltOnSeed.ringmaster`)}</p>
            <a href={RINGMASTER.page} class={`mt-auto ${link}`}>
              {t.t(`BuiltOnSeed.ringmasterLink`)}{" "}
              <IconArrowRight class="size-4" aria-hidden="true" />
            </a>
          </li>
        </ul>
        <a href={href(`/features#status`)} class={`self-start ${link}`}>
          {t.t(`BuiltOnSeed.status`)} <IconArrowRight class="size-4" aria-hidden="true" />
        </a>
      </div>
    </Band>
  )
}
