// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight } from "@spy4x/preact-icons"
import { BUILT_WITH, NO_TRANSLATE } from "../built-with.ts"
import { useSite } from "../use-site.tsx"
import { Band, type BandTone } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

export interface BuiltOnSeedProps {
  /** An anchor other pages link to, such as `status` on the home page. */
  id?: string
  /** The band's background, so the band alternates with its neighbours on each page. */
  tone?: BandTone
}

/**
 * The "Built with Seed" band: each product of `BUILT_WITH` with one line and one link, then the
 * links to the page of every product and to the list of what works today and what is not built yet.
 */
export function BuiltOnSeed({ id, tone = "alt" }: BuiltOnSeedProps): JSX.Element {
  const { t, href } = useSite()
  const link = "inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline"
  const arrow = <IconArrowRight class="size-4" aria-hidden="true" />
  return (
    <Band id={id} labelledBy="built-on-seed-title" tone={tone}>
      <div class="flex flex-col gap-8">
        <SectionIntro
          id="built-on-seed-title"
          eyebrow={t.t(`BuiltOnSeed.eyebrow`)}
          title={t.t(`BuiltOnSeed.title`)}
        />
        <ul class="grid gap-4 md:grid-cols-2 md:gap-6" data-e2e="built-on-seed">
          {BUILT_WITH.map((product) => (
            <li
              key={product.id}
              class="flex flex-col gap-3 rounded-card border border-subtle bg-surface p-6"
            >
              <h3 class="text-lg font-semibold" {...NO_TRANSLATE}>
                {/* The name links to the product's site unless the card's own link already does. */}
                {product.band.href === product.site
                  ? product.name
                  : <a href={product.site} class="underline underline-offset-4">{product.name}</a>}
              </h3>
              <p class="text-muted text-pretty">{t.t(product.band.text)}</p>
              <a href={product.band.href} class={`mt-auto ${link}`}>
                {t.t(product.band.link)} {arrow}
              </a>
            </li>
          ))}
        </ul>
        <div class="flex flex-col gap-x-8 sm:flex-row sm:flex-wrap">
          <a href={href(`/built-with`)} class={link} data-e2e="built-on-seed-all">
            {t.t(`BuiltOnSeed.all`)} {arrow}
          </a>
          <a href={href(`/features#status`)} class={link}>
            {t.t(`BuiltOnSeed.status`)} {arrow}
          </a>
        </div>
      </div>
    </Band>
  )
}
