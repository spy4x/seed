// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { Button } from "@spy4x/preact-ui/button"
import { useSite } from "../use-site.tsx"
import { Band } from "./band.tsx"

/**
 * The one band of a developer page that speaks to the other audience: founders who want their
 * product built on Seed, sent to `/for-founders`.
 */
export function FoundersHandoff(): JSX.Element {
  const { t, href } = useSite()
  return (
    <Band tone="accent" labelledBy="founders-title">
      <div class="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div class="flex max-w-3xl flex-col gap-3">
          <h2 id="founders-title" class="text-2xl font-semibold tracking-tight text-balance">
            {t.t(`Founders.title`)}
          </h2>
          <p class="text-muted text-pretty">{t.t(`Founders.text`)}</p>
        </div>
        <Button
          href={href(`/for-founders`)}
          variant="secondary"
          size="lg"
          class="shrink-0"
          data-e2e="home-founders"
          data-umami-event="founders-page"
          data-umami-event-from="home"
        >
          {t.t(`Founders.cta`)}
        </Button>
      </div>
    </Band>
  )
}
