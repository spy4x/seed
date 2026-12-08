// Seed's own site: see docs/start-a-product.md
import type { ComponentChildren, JSX } from "preact"
import { IconGitHub } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { REPOSITORY_URL } from "../brand.ts"
import { HIRE_PRICES, hirePrice } from "../hire.ts"
import { useSite } from "../use-site.tsx"
import { Band } from "./band.tsx"
import { SectionIntro } from "./section-intro.tsx"

interface WayCardProps {
  id: string
  title: string
  /** The price, set large. */
  price: string
  /** What the price is per, or what sets it, under the price. */
  unit: string
  /** The card of the offer a founder is sent to, drawn in the accent colour. */
  highlighted?: boolean
  /** The card's one button. */
  action: ComponentChildren
  children: ComponentChildren
}

function WayCard(
  { id, title, price, unit, highlighted = false, action, children }: WayCardProps,
): JSX.Element {
  return (
    <article
      aria-labelledby={id}
      class={`flex flex-col gap-4 rounded-card border bg-surface p-6 ${
        highlighted ? "border-primary" : "border-subtle"
      }`}
      data-e2e={id}
    >
      <h3 id={id} class="text-lg font-semibold">{title}</h3>
      <p class="flex flex-col gap-1">
        <span class="font-mono text-3xl font-semibold tracking-tight">{price}</span>
        <span class="text-sm text-muted">{unit}</span>
      </p>
      <p class="text-muted text-pretty">{children}</p>
      <div class="mt-auto pt-2">{action}</div>
    </article>
  )
}

/**
 * The three ways to use Seed and what each costs: the code (nothing), running it (one server) and
 * having it built (Anton's starting price). The last card sends a founder to `/for-founders`.
 */
export function PricingWays(): JSX.Element {
  const { t, language, href } = useSite()
  return (
    <Band id="costs" labelledBy="costs-title">
      <div class="flex flex-col gap-12">
        <SectionIntro
          id="costs-title"
          eyebrow={t.t(`PricingWays.eyebrow`)}
          title={t.t(`PricingWays.title`)}
          lead={t.t(`PricingWays.lead`)}
        />
        <div class="grid gap-4 md:gap-6 lg:grid-cols-3">
          <WayCard
            id="way-use"
            title={t.t(`PricingWays.useTitle`)}
            price={hirePrice(0, language)}
            unit={t.t(`PricingWays.useUnit`)}
            action={
              <Button
                href={REPOSITORY_URL}
                variant="outline"
                class="w-full"
                data-umami-event="github"
                data-umami-event-from="ways"
              >
                <IconGitHub class="size-5" aria-hidden="true" /> {t.t(`HomeHero.github`)}
              </Button>
            }
          >
            {t.t(`PricingWays.useText`)}
          </WayCard>
          <WayCard
            id="way-run"
            title={t.t(`PricingWays.runTitle`)}
            price={t.t(`PricingWays.runPrice`)}
            unit={t.t(`PricingWays.runUnit`)}
            action={
              <Button
                href={`${REPOSITORY_URL}/blob/main/docs/deploy.md`}
                variant="outline"
                class="w-full"
                data-umami-event="read-code"
                data-umami-event-from="deploy-guide"
              >
                {t.t(`PricingWays.runAction`)}
              </Button>
            }
          >
            {t.t(`PricingWays.runText`)}
          </WayCard>
          <WayCard
            id="way-hire"
            title={t.t(`PricingWays.hireTitle`)}
            price={t.t(`PricingWays.hirePrice`, {
              price: hirePrice(HIRE_PRICES.mvpFrom, language),
            })}
            unit={t.t(`PricingWays.hireUnit`, {
              weeks: t.t(`Hire.weeks`, { count: HIRE_PRICES.mvpWeeks }),
            })}
            highlighted
            action={
              <Button
                href={href(`/for-founders`)}
                variant="primary"
                class="w-full"
                data-e2e="pricing-mvp"
                data-umami-event="founders-page"
                data-umami-event-from="pricing"
              >
                {t.t(`PricingWays.hireAction`)}
              </Button>
            }
          >
            {t.t(`PricingWays.hireText`)}
          </WayCard>
        </div>
        {/* Under the cards as one block: two loose lines 48 px apart read as two sections. */}
        <div class="flex max-w-3xl flex-col gap-2">
          <p class="font-medium text-pretty" data-e2e="pricing-seed-free">
            {t.t(`Hire.seedFree`)}
          </p>
          <p class="text-sm text-muted text-pretty">
            {t.t(`PricingWays.other`, {
              session: hirePrice(HIRE_PRICES.strategySession, language),
              hourly: hirePrice(HIRE_PRICES.hourly, language),
              retainer: hirePrice(HIRE_PRICES.retainerFrom, language),
            })}
          </p>
        </div>
      </div>
    </Band>
  )
}
