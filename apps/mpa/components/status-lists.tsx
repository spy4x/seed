// Seed's own site: see docs/start-a-product.md
import type { JSX } from "preact"
import { IconArrowRight, IconCheck, IconMinus } from "@spy4x/preact-icons"
import { Card } from "@spy4x/preact-ui/card"
import { StatusMark } from "@spy4x/preact-ui/status-mark"
import { languageList } from "../languages.ts"
import { REPOSITORY_URL } from "../site.tsx"
import { useSite } from "../use-site.tsx"

/** What works today, by catalog key; `HomeStatus.languages` names the languages. */
export const WORKS_TODAY = [
  `HomeStatus.signIn`,
  `HomeStatus.guests`,
  `HomeStatus.groups`,
  `HomeStatus.export`,
  `HomeStatus.attachments`,
  `HomeStatus.billing`,
  `HomeStatus.account`,
  `HomeStatus.tokens`,
  `HomeStatus.realtime`,
  `HomeStatus.digest`,
  `HomeStatus.telegram`,
  `HomeStatus.admin`,
  `HomeStatus.website`,
  `HomeStatus.languages`,
] as const

/** What is not built yet, by catalog key. */
export const NOT_BUILT = [`HomeStatus.notBuiltAndroid`, `HomeStatus.notBuiltDesktop`] as const

/**
 * The honest status: a "Works today" card and a "Not built yet" card, side by side from `md`
 * (the long one wider from `lg`, in two columns from `xl`: at 1024 px a column was 187 px), and the
 * link to follow progress on GitHub. `/features#status` draws it.
 */
export function StatusLists(): JSX.Element {
  const { t, language } = useSite()
  const languages = languageList(language)
  return (
    <div class="flex flex-col gap-8">
      <div class="grid gap-6 md:grid-cols-2 md:items-start lg:grid-cols-[2fr_1fr]">
        <Card role="region" aria-labelledby="works-title" class="rounded-card p-6">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id="works-title" class="text-lg font-semibold">{t.t(`HomeStatus.works`)}</h3>
            <StatusMark status="ready" />
          </div>
          <ul class="mt-4 grid gap-3 xl:grid-cols-2 xl:gap-x-8">
            {WORKS_TODAY.map((item) => (
              <li key={item} class="flex items-start gap-2">
                <IconCheck class="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
                <span class="text-pretty">{t.t(item, { languages })}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card role="region" aria-labelledby="not-built-title" class="rounded-card p-6">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 id="not-built-title" class="text-lg font-semibold">
              {t.t(`HomeStatus.notBuilt`)}
            </h3>
            <StatusMark status="wip" />
          </div>
          <ul class="mt-4 flex flex-col gap-3">
            {NOT_BUILT.map((item) => (
              <li key={item} class="flex items-start gap-2">
                <IconMinus class="mt-1 size-4 shrink-0 text-muted" aria-hidden="true" />
                <span class="text-pretty">{t.t(item)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <a
        href={`${REPOSITORY_URL}/issues`}
        class="inline-flex min-h-11 items-center gap-1 self-start sm:min-h-9 font-medium text-primary hover:underline"
        data-e2e="status-follow"
      >
        {t.t(`HomeStatus.follow`)} <IconArrowRight class="size-4" aria-hidden="true" />
      </a>
    </div>
  )
}
