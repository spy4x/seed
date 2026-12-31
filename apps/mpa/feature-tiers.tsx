// Seed's own site: see docs/start-a-product.md
/**
 * The groups of features the website describes: `/features` draws all of them. Every word is a key
 * of the `site` catalog (`i18n/site/`). A product built on Seed rewrites this file and those keys
 * to describe its own features; `features-data.tsx` builds the feature pages from it.
 *
 * @module
 */
import { WindowFrame } from "@spy4x/preact-ui/window-frame"
import { appAddress } from "./brand.ts"
import type { FeatureSectionProps, FeatureTierProps } from "./components/features-section.tsx"
import {
  AggregateFiles,
  CatalogEnv,
  DeployVisual,
  OneServer,
  OutboxDiagram,
} from "./components/features-visuals.tsx"
import { FeatureLoop } from "./components/feature-loop.tsx"
import { shortcutKeys } from "./components/shortcut-keys.tsx"
import { AdminVideoStill } from "./components/admin-video.tsx"
import { ADMIN_TOUR_MODULES } from "./admin-modules.ts"
import { ADMIN_VIDEO } from "./admin-video.ts"
import { Shot } from "./components/shot.tsx"
import { languageList } from "./languages.ts"
import { qualityLead } from "./repo-facts.ts"
import { REPOSITORY_URL } from "./site.tsx"
import type { Site } from "./use-site.tsx"

/** A file or folder of the repository on GitHub, for the "where in the code" links. */
export function source(path: string): string {
  const kind = path.endsWith(`/`) ? `tree` : `blob`
  return `${REPOSITORY_URL}/${kind}/main/${path.replace(/\/$/, ``)}`
}

/** A feature as the page lists it, without the side its picture goes on: the tier decides that. */
export type Feature =
  & Omit<FeatureSectionProps, "flip">
  & Required<
    Pick<FeatureSectionProps, "facts" | "code">
  >
  & {
    nav: string
    /** Its visual holds a product screenshot (`picture img`), which the lightbox opens. */
    shots?: true
  }

/** One group of features with its heading, status line and features, in page order. */
export interface Tier extends Omit<FeatureTierProps, "children"> {
  features: readonly Feature[]
}

/**
 * Every claim below was checked against the code on 2026-10-16; the "where in the code" link of each
 * section points at it. Issue numbers are the open issues that track what is missing.
 */
export function tiers(
  { t, href, rich, language }: Site,
  referrals: boolean,
  showPlans = true,
): readonly Tier[] {
  return [
    {
      id: `settled`,
      eyebrow: t.t(`FeatureTierSettled.eyebrow`),
      title: t.t(`FeatureTierSettled.title`),
      lead: t.t(`FeatureTierSettled.lead`),
      status: t.t(`FeatureTierSettled.status`),
      features: [
        {
          id: `sign-in`,
          nav: t.t(`FeatureSignIn.nav`),
          title: t.t(`FeatureSignIn.title`),
          lead: t.t(`FeatureSignIn.lead`),
          facts: [
            t.t(`FeatureSignIn.fact1`),
            t.t(`FeatureSignIn.fact2`),
            t.t(`FeatureSignIn.fact3`),
            <span key="mcp">
              {rich(`FeatureSignIn.mcp`, {
                code: (text) => <code>{text}</code>,
                guide: (text) => (
                  <a href={source(`docs/mcp.md`)} class="text-primary underline">{text}</a>
                ),
              })}
            </span>,
            t.t(`FeatureSignIn.fact4`),
            t.t(`FeatureSignIn.fact5`),
            t.t(`FeatureSignIn.fact6`),
            t.t(`FeatureSignIn.fact7`),
          ],
          code: { label: t.t(`FeatureSignIn.code`), href: source(`apps/api/services/sign-in.ts`) },
          shots: true,
          visual: (
            <WindowFrame variant="browser" title={appAddress(`/profile/security`)}>
              <Shot
                name="profile-security"
                alt={t.t(`HomeFeatures.signInAlt`)}
                sizes="(min-width: 1280px) 440px, (min-width: 768px) 672px, 100vw"
              />
            </WindowFrame>
          ),
        },
        {
          id: `teams`,
          nav: t.t(`FeatureTeams.nav`),
          title: t.t(`FeatureTeams.title`),
          lead: t.t(`FeatureTeams.lead`),
          facts: [
            t.t(`FeatureTeams.fact1`),
            t.t(`FeatureTeams.fact2`),
            t.t(`FeatureTeams.fact3`),
            t.t(`FeatureTeams.fact4`),
          ],
          code: { label: t.t(`FeatureTeams.code`), href: source(`libs/domain/groups/`) },
          shots: true,
          visual: (
            <WindowFrame variant="browser" title={appAddress(`/groups/…/activity`)}>
              <Shot
                name="activity"
                alt={t.t(`FeatureTeams.alt`)}
                sizes="(min-width: 1280px) 440px, (min-width: 768px) 672px, 100vw"
              />
            </WindowFrame>
          ),
        },
        {
          id: `overview`,
          nav: t.t(`FeatureOverview.nav`),
          title: t.t(`FeatureOverview.title`),
          lead: t.t(`FeatureOverview.lead`),
          facts: [
            t.t(`FeatureOverview.fact1`),
            t.t(`FeatureOverview.fact2`),
            t.t(`FeatureOverview.fact3`),
            t.t(`FeatureOverview.fact4`),
          ],
          code: {
            label: t.t(`FeatureOverview.code`),
            href: source(`libs/domain/notes/overview.ts`),
          },
        },
        {
          id: `billing`,
          nav: t.t(`FeatureBilling.nav`),
          title: t.t(`FeatureBilling.title`),
          lead: t.t(`FeatureBilling.lead`),
          facts: [
            t.t(`FeatureBilling.fact1`),
            t.t(`FeatureBilling.fact2`),
            t.t(`FeatureBilling.fact3`),
            t.t(`FeatureBilling.fact4`),
            t.t(`FeatureBilling.fact5`),
            t.t(`FeatureBilling.fact6`),
            ...(referrals ? [t.t(`FeatureBilling.referral`)] : []),
            ...(showPlans
              ? [
                <span key="catalog">
                  {rich(`FeatureBilling.catalog`, {
                    pricing: (text) => (
                      <a href={href(`/features#demo-plans`)} class="text-primary underline">
                        {text}
                      </a>
                    ),
                  })}
                </span>,
              ]
              : []),
          ],
          notYet: [{ label: t.t(`FeatureBilling.notYet1`) }],
          code: { label: t.t(`FeatureBilling.code`), href: href(`/docs/billing`) },
          shots: true,
          visual: (
            <WindowFrame variant="browser" title={appAddress(`/groups`)}>
              <Shot
                name="billing"
                alt={t.t(`FeatureBilling.alt`)}
                sizes="(min-width: 1280px) 440px, (min-width: 768px) 672px, 100vw"
              />
            </WindowFrame>
          ),
        },
        {
          id: `privacy`,
          nav: t.t(`FeaturePrivacy.nav`),
          title: t.t(`FeaturePrivacy.title`),
          lead: t.t(`FeaturePrivacy.lead`),
          facts: [
            t.t(`FeaturePrivacy.fact1`),
            t.t(`FeaturePrivacy.fact2`),
            t.t(`FeaturePrivacy.fact3`),
          ],
          code: {
            label: t.t(`FeaturePrivacy.code`),
            href: source(`libs/server/auth/account-deletion.ts`),
          },
        },
        {
          id: `export`,
          nav: t.t(`FeatureExport.nav`),
          title: t.t(`FeatureExport.title`),
          lead: t.t(`FeatureExport.lead`),
          facts: [
            t.t(`FeatureExport.fact1`),
            t.t(`FeatureExport.fact2`),
            t.t(`FeatureExport.fact3`),
            t.t(`FeatureExport.fact4`),
            t.t(`FeatureExport.fact5`),
          ],
          code: {
            label: t.t(`FeatureExport.code`),
            href: source(`libs/server/groups/portable.ts`),
          },
        },
        {
          id: `languages`,
          nav: t.t(`FeatureLanguages.nav`),
          title: t.t(`FeatureLanguages.title`),
          lead: t.t(`FeatureLanguages.lead`, { languages: languageList(language) }),
          facts: [
            t.t(`FeatureLanguages.fact1`),
            t.t(`FeatureLanguages.fact2`),
            t.t(`FeatureLanguages.fact3`),
            t.t(`FeatureLanguages.fact4`),
            t.t(`FeatureLanguages.fact5`),
          ],
          code: { label: t.t(`FeatureLanguages.code`), href: source(`i18n/TRANSLATING.md`) },
        },
      ],
    },
    {
      id: `ready`,
      eyebrow: t.t(`FeatureTierReady.eyebrow`),
      title: t.t(`FeatureTierReady.title`),
      lead: t.t(`FeatureTierReady.lead`),
      status: t.t(`FeatureTierReady.status`),
      features: [
        {
          id: `realtime`,
          nav: t.t(`FeatureRealtime.nav`),
          title: t.t(`FeatureRealtime.title`),
          lead: t.t(`FeatureRealtime.lead`),
          facts: [
            t.t(`FeatureRealtime.fact1`),
            t.t(`FeatureRealtime.fact2`),
            t.t(`FeatureRealtime.fact3`),
          ],
          code: {
            label: t.t(`FeatureRealtime.code`),
            href: source(`docs/decisions/002-realtime-transport-and-sync.md`),
          },
          visual: <FeatureLoop loop="realtime" />,
        },
        {
          id: `fast`,
          nav: t.t(`FeatureFast.nav`),
          title: t.t(`FeatureFast.title`),
          lead: t.t(`FeatureFast.lead`),
          facts: [
            t.t(`FeatureFast.fact1`),
            t.t(`FeatureFast.fact2`),
            t.t(`FeatureFast.fact3`),
            t.t(`FeatureFast.fact4`),
          ],
          code: { label: t.t(`FeatureFast.code`), href: source(`docs/offline-data.md`) },
          visual: <FeatureLoop loop="speed" />,
        },
        {
          id: `offline`,
          nav: t.t(`FeatureOffline.nav`),
          title: t.t(`FeatureOffline.title`),
          lead: t.t(`FeatureOffline.lead`),
          facts: [
            t.t(`FeatureOffline.fact1`),
            t.t(`FeatureOffline.fact2`),
            t.t(`FeatureOffline.fact3`),
          ],
          code: { label: t.t(`FeatureOffline.code`), href: href(`/docs/offline`) },
          visual: <FeatureLoop loop="offline" />,
        },
        {
          id: `shortcuts`,
          nav: t.t(`FeatureShortcuts.nav`),
          title: t.t(`FeatureShortcuts.title`),
          lead: t.t(`FeatureShortcuts.lead`),
          facts: [
            shortcutKeys(t.t(`FeatureShortcuts.fact1`)),
            t.t(`FeatureShortcuts.fact2`),
            t.t(`FeatureShortcuts.fact3`),
            t.t(`FeatureShortcuts.fact4`),
          ],
          code: {
            label: t.t(`FeatureShortcuts.code`),
            href: source(`libs/ui/shell/shortcuts.tsx`),
          },
          visual: <FeatureLoop loop="shortcuts" />,
        },
        {
          id: `push`,
          nav: t.t(`FeaturePush.nav`),
          title: t.t(`FeaturePush.title`),
          lead: t.t(`FeaturePush.lead`),
          facts: [
            t.t(`FeaturePush.fact1`),
            t.t(`FeaturePush.fact2`),
            t.t(`FeaturePush.fact3`),
            t.t(`FeaturePush.fact4`),
            t.t(`FeaturePush.fact5`),
          ],
          code: {
            label: t.t(`FeaturePush.code`),
            href: source(`libs/server/push/web-push-service.ts`),
          },
          shots: true,
          visual: (
            <WindowFrame variant="browser" title={appAddress(`/notifications`)}>
              <Shot
                name="notifications"
                alt={t.t(`FeaturePush.alt`)}
                sizes="(min-width: 1280px) 440px, (min-width: 768px) 672px, 100vw"
              />
            </WindowFrame>
          ),
        },
        {
          id: `worker`,
          nav: t.t(`FeatureWorker.nav`),
          title: t.t(`FeatureWorker.title`),
          lead: t.t(`FeatureWorker.lead`),
          facts: [
            t.t(`FeatureWorker.fact1`),
            t.t(`FeatureWorker.fact2`),
            t.t(`FeatureWorker.fact3`),
            t.t(`FeatureWorker.fact4`),
          ],
          code: { label: t.t(`FeatureWorker.code`), href: source(`docs/jobs.md`) },
          visual: <OutboxDiagram />,
        },
        {
          id: `catalog`,
          nav: t.t(`FeatureCatalog.nav`),
          title: t.t(`FeatureCatalog.title`),
          lead: t.t(`FeatureCatalog.lead`),
          facts: [
            t.t(`FeatureCatalog.fact1`),
            t.t(`FeatureCatalog.fact2`),
            t.t(`FeatureCatalog.fact3`),
            <span key="guide">
              {rich(`FeatureCatalog.fact4`, {
                guide: (text) => (
                  <a href={href(`/docs/catalog`)} class="text-primary underline">{text}</a>
                ),
              })}
            </span>,
          ],
          code: { label: t.t(`FeatureCatalog.code`), href: source(`libs/server/catalog/`) },
          visual: <CatalogEnv />,
        },
        {
          id: `your-feature`,
          nav: t.t(`FeatureYourFeature.nav`),
          title: t.t(`FeatureYourFeature.title`),
          lead: t.t(`FeatureYourFeature.lead`),
          facts: [
            t.t(`FeatureYourFeature.fact1`),
            t.t(`FeatureYourFeature.fact2`),
            t.t(`FeatureYourFeature.fact3`),
          ],
          code: { label: t.t(`FeatureYourFeature.code`), href: source(`docs/aggregates.md`) },
          visual: <AggregateFiles />,
        },
      ],
    },
    {
      id: `operations`,
      eyebrow: t.t(`FeatureTierOperations.eyebrow`),
      title: t.t(`FeatureTierOperations.title`),
      lead: t.t(`FeatureTierOperations.lead`),
      status: t.t(`FeatureTierOperations.status`),
      features: [
        {
          id: `admin`,
          nav: t.t(`FeatureAdmin.nav`),
          title: t.t(`FeatureAdmin.title`),
          lead: (
            <>
              {t.t(`FeatureAdmin.lead`)}{" "}
              <a
                href={href(`/admin`)}
                class="font-medium text-primary underline"
                data-e2e="features-admin-watch"
                data-umami-event="features-admin-video"
                data-umami-event-from="lead"
              >
                {t.t(`FeatureAdmin.watch`, { seconds: ADMIN_VIDEO.seconds })}
              </a>.
            </>
          ),
          facts: [
            t.t(`FeatureAdmin.fact1`),
            t.t(`FeatureAdmin.fact2`, { count: ADMIN_TOUR_MODULES.length }),
            t.t(`FeatureAdmin.fact3`),
            t.t(`FeatureAdmin.fact4`),
          ],
          notYet: [
            { label: t.t(`FeatureAdmin.notYet1`) },
          ],
          code: { label: t.t(`FeatureAdmin.code`), href: source(`apps/admin/`) },
          visual: <AdminVideoStill />,
        },
        {
          id: `deploy`,
          nav: t.t(`FeatureDeploy.nav`),
          title: t.t(`FeatureDeploy.title`),
          lead: t.t(`FeatureDeploy.lead`),
          facts: [
            t.t(`FeatureDeploy.fact1`),
            t.t(`FeatureDeploy.fact2`),
            t.t(`FeatureDeploy.fact3`),
            t.t(`FeatureDeploy.fact4`),
            t.t(`FeatureDeploy.fact5`),
            t.t(`FeatureDeploy.fact6`),
          ],
          code: { label: t.t(`FeatureDeploy.code`), href: source(`infra/compose/`) },
          visual: <DeployVisual />,
          below: <OneServer />,
        },
        {
          id: `website`,
          nav: t.t(`FeatureWebsite.nav`),
          title: t.t(`FeatureWebsite.title`),
          lead: t.t(`FeatureWebsite.lead`),
          facts: [
            t.t(`FeatureWebsite.fact1`),
            t.t(`FeatureWebsite.fact2`),
            t.t(`FeatureWebsite.fact3`),
            t.t(`FeatureWebsite.fact4`),
            t.t(`FeatureWebsite.fact5`),
            t.t(`FeatureWebsite.fact6`),
            t.t(`FeatureWebsite.fact7`),
            t.t(`FeatureWebsite.fact8`),
            t.t(`FeatureWebsite.fact9`),
          ],
          code: { label: t.t(`FeatureWebsite.code`), href: source(`apps/mpa/`) },
        },
        {
          id: `quality`,
          nav: t.t(`FeatureQuality.nav`),
          title: t.t(`FeatureQuality.title`),
          lead: qualityLead(t),
          facts: [
            t.t(`FeatureQuality.fact1`),
            t.t(`FeatureQuality.fact2`),
            t.t(`FeatureQuality.fact3`),
          ],
          code: { label: t.t(`FeatureQuality.code`), href: source(`e2e/`) },
        },
      ],
    },
  ]
}
