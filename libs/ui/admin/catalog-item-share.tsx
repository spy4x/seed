import type { JSX } from "preact"
import { IconCopy, IconSparkle } from "@spy4x/preact-icons"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody, CardHeader } from "@spy4x/preact-ui/card"
import { Textarea } from "@spy4x/preact-ui/input"
import { Stack } from "@spy4x/preact-ui/layout"
import type { WebsiteItemStatsResponse } from "@domain/identity"
import { ADMIN_CATALOG_PATHS } from "./catalog.tsx"
import type { CatalogShareLinksState } from "./catalog-item-draft.ts"
import { ADMIN_STATS_PATH } from "./stats-screen.tsx"
import type { Navigate } from "../shell/progressive.tsx"
import { useAdminText } from "../shell/i18n.ts"

/**
 * One short link per source: the first "Copy link" makes it, later presses copy the same
 * one. A source's row shows its link once it has one, so it can also be selected by hand.
 */
export function ShareLinks(
  { state, published, navigate }: {
    state: CatalogShareLinksState
    published: boolean
    navigate?: Navigate
  },
): JSX.Element {
  const t = useAdminText()
  return (
    <Card>
      <CardHeader
        title={t.t(`AdminCatalogItem.shareLinks`)}
        headingLevel={2}
        action={state.sources.length > 0 && (
          <Button
            href={ADMIN_CATALOG_PATHS.sources}
            navigate={navigate}
            variant="ghost"
            class="min-h-11 sm:min-h-9"
            data-e2e="catalog-item-sources"
          >
            {t.t(`AdminCatalogItem.editSources`)}
          </Button>
        )}
      />
      <CardBody>
        <Stack>
          {state.stats !== undefined && (
            <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p
                class="text-sm text-muted"
                role="status"
                data-e2e="catalog-item-stats"
              >
                {statsSummary(state.stats, t)}
              </p>
              <Button
                href={ADMIN_STATS_PATH}
                navigate={navigate}
                variant="ghost"
                class="ms-auto min-h-11 sm:min-h-9"
                data-e2e="catalog-item-see-stats"
              >
                {t.t(`AdminCatalogItem.seeInStats`)}
              </Button>
            </div>
          )}
          <p class="text-sm text-muted">
            {state.sources.length === 0
              ? t.t(`AdminCatalogItem.sourcesEmpty`)
              : t.t(`AdminCatalogItem.sourcesText`)}
            {!published && ` ${t.t(`AdminCatalogItem.linksOpenLater`)}`}
          </p>
          {state.sources.length === 0
            ? (
              <div>
                <Button
                  href={ADMIN_CATALOG_PATHS.sourceCreate}
                  navigate={navigate}
                  variant="outline"
                  class="min-h-11 sm:min-h-9"
                  data-e2e="catalog-item-source-new"
                >
                  {t.t(`AdminCatalogItem.addSource`)}
                </Button>
              </div>
            )
            : (
              <ul
                class="-mx-4 divide-y divide-subtle border-y border-subtle sm:-mx-6"
                data-e2e="catalog-item-links"
              >
                {state.sources.map((source) => {
                  const link = state.links[source.id]
                  const copying = state.copying === source.id
                  const numbers = typeof state.stats === `object` && state.stats.state === `ready`
                    ? state.stats.sources.find(({ slug }) => slug === source.slug) ??
                      { visits: 0, orderClicks: 0 }
                    : null
                  const writing = state.writing === source.id
                  const ready = state.postReady === source.id
                  const text = state.posts ? state.texts[source.id] : undefined
                  return (
                    <li
                      key={source.id}
                      class="flex min-h-14 flex-wrap items-center gap-3 px-4 py-3 sm:px-6"
                      data-e2e="catalog-item-link"
                    >
                      <div class="flex min-w-48 flex-1 flex-col gap-1">
                        <bdi class="font-medium wrap-anywhere" translate={false}>{source.name}</bdi>
                        <span
                          class={`text-sm text-muted ${
                            link ? `break-all select-all` : `wrap-anywhere`
                          }`}
                          data-e2e="catalog-item-link-url"
                        >
                          {link ?? t.t(`AdminCatalogItem.noLinkYet`)}
                        </span>
                        {numbers && (
                          <span class="text-sm text-muted" data-e2e="catalog-item-link-stats">
                            {numbers.visits === 0 && numbers.orderClicks === 0
                              ? t.t(`AdminCatalogItem.noVisitsYet`)
                              : `${t.t(`AdminCatalogItem.visits`, { count: numbers.visits })} · ${
                                t.t(`AdminCatalogItem.orderClicks`, { count: numbers.orderClicks })
                              }`}
                          </span>
                        )}
                      </div>
                      <div class="flex min-w-0 flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          class="min-h-11 shrink-0 sm:min-h-9"
                          aria-label={t.t(`AdminCatalogItem.copyLinkFor`, { name: source.name })}
                          busy={copying}
                          busyLabel={t.t(`AdminCatalogItem.copying`)}
                          disabled={state.copying !== null && !copying}
                          onClick={() => state.onCopy(source.id)}
                          data-e2e="catalog-item-link-copy"
                        >
                          <IconCopy class="size-4" aria-hidden="true" />
                          {t.t(`AdminCatalogItem.copyLink`)}
                        </Button>
                        {state.posts && (
                          <Button
                            type="button"
                            variant="secondary"
                            class="min-h-11 max-w-full whitespace-normal"
                            aria-label={text === undefined
                              ? t.t(`AdminCatalogItem.writePostFor`, { name: source.name })
                              : t.t(`AdminCatalogItem.writeAgainFor`, { name: source.name })}
                            busy={writing}
                            busyLabel={t.t(`AdminCatalogItem.writing`)}
                            disabled={state.writing !== null && !writing}
                            onClick={() => state.onWrite(source.id)}
                            data-e2e="catalog-item-link-write"
                          >
                            <IconSparkle class="size-4" aria-hidden="true" />
                            {text === undefined
                              ? t.t(`AdminCatalogItem.writePost`)
                              : t.t(`AdminCatalogItem.writeAgain`)}
                          </Button>
                        )}
                      </div>
                      {state.posts && (
                        <span
                          class={ready ? "w-full text-sm text-muted wrap-anywhere" : "sr-only"}
                          role="status"
                          aria-live="polite"
                          aria-atomic="true"
                        >
                          {writing
                            ? t.t(`AdminCatalogItem.writingFor`, { name: source.name })
                            : ready
                            ? t.t(`AdminCatalogItem.postReadyFor`, { name: source.name })
                            : null}
                        </span>
                      )}
                      {text !== undefined && (
                        <div class="flex w-full flex-col items-start gap-2">
                          <Textarea
                            readOnly
                            dir="auto"
                            rows={10}
                            class="w-full"
                            aria-label={t.t(`AdminCatalogItem.postFor`, { name: source.name })}
                            value={text}
                            data-e2e="catalog-item-post"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            class="min-h-11 max-w-full whitespace-normal"
                            aria-label={t.t(`AdminCatalogItem.copyTextFor`, { name: source.name })}
                            onClick={() => state.onCopyText(source.id)}
                            data-e2e="catalog-item-post-copy"
                          >
                            <IconCopy class="size-4" aria-hidden="true" />
                            {t.t(`AdminCatalogItem.copyText`)}
                          </Button>
                        </div>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
        </Stack>
      </CardBody>
    </Card>
  )
}

/** The "Share links" card's summary line for the item's numbers, in every state. */
function statsSummary(
  stats: WebsiteItemStatsResponse | `loading`,
  t: ReturnType<typeof useAdminText>,
): string {
  if (stats === `loading`) return t.t(`AdminCatalogItem.statsLoading`)
  if (stats.state === `off`) return t.t(`AdminCatalogItem.statsOff`)
  if (stats.state === `failed`) return t.t(`AdminCatalogItem.statsFailed`)
  return t.t(`AdminCatalogItem.statsSummary`, {
    views: t.t(`AdminCatalogItem.views`, { count: stats.views }),
    clicks: t.t(`AdminCatalogItem.orderClicks`, { count: stats.orderClicks }),
  })
}
