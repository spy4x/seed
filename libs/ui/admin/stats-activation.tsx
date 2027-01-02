import type { JSX } from "preact"
import { seriesColor } from "@spy4x/preact-charts/colors"
import { RankedBars } from "@spy4x/preact-charts/ranked-bars"
import { Button } from "@spy4x/preact-ui/button"
import { Card, CardBody } from "@spy4x/preact-ui/card"
import { Notice } from "@spy4x/preact-ui/notice"
import { useFormat } from "@spy4x/preact-ui/format"
import type { ActivationStatsResponse, AdminStatsResponse } from "@domain/identity"
import { useAdminText } from "../shell/+lib.ts"
import { ExternalButton, listOf, percent, StaleNotice } from "./stats-shared.tsx"

/** Where sending the app's events to Umami is described, for the card's off state. */
// Seed's own site: see docs/start-a-product.md
export const ADMIN_APP_EVENTS_SETUP_URL =
  `https://github.com/spy4x/seed/blob/main/docs/analytics.md#the-apps-events`

/** Each step's name. */
const STEP_NAME = {
  "signed-up": `AdminStats.activationSignedUp`,
  "first-note": `AdminStats.activationFirstNote`,
  "invited-member": `AdminStats.activationInvited`,
  "trial-started": `AdminStats.activationTrialStarted`,
  upgraded: `AdminStats.activationUpgraded`,
} as const

export interface StatsActivationProps {
  response: AdminStatsResponse
  pending: boolean
  onRefresh: (fresh: boolean) => void
  /** The current time in epoch milliseconds. */
  now: number
}

/**
 * "From sign-up to upgrade": the app's five steps, each with its count and its share of sign-ups.
 * Without numbers it says why in one paragraph, with at most one button.
 */
export function StatsActivation(props: StatsActivationProps): JSX.Element {
  const { activation } = props.response
  const t = useAdminText()
  return (
    <section
      aria-labelledby="admin-stats-activation-title"
      data-e2e="admin-stats-activation"
    >
      <h2 id="admin-stats-activation-title" class="text-lg font-semibold">
        {t.t(`AdminStats.activationTitle`)}
      </h2>
      {activation.state === `ready`
        ? <ActivationNumbers {...props} activation={activation} />
        : <ActivationProblem {...props} activation={activation} />}
    </section>
  )
}

function ActivationNumbers(
  { response, activation, onRefresh, now }: StatsActivationProps & {
    activation: Extract<ActivationStatsResponse, { state: `ready` }>
  },
): JSX.Element {
  const t = useAdminText()
  const format = useFormat()
  // The page warns about the website's old numbers; one warning is enough.
  const warned = response.state === `ready` && response.stale
  return (
    <>
      <p class="mb-3 text-sm text-muted">{t.t(`AdminStats.activationIntro`)}</p>
      {activation.sample && (
        <Notice live={false} class="mb-3">{t.t(`AdminStats.activationSample`)}</Notice>
      )}
      {activation.stale && !warned && (
        <StaleNotice
          class="mb-3"
          data-e2e="admin-stats-activation-stale"
          updatedAt={activation.updatedAt}
          now={now}
          onRetry={() => onRefresh(true)}
        />
      )}
      <Card>
        <CardBody>
          {activation.steps.every((step) => step.count === 0) && (
            <p class="mb-3 text-sm text-muted">{t.t(`AdminStats.activationNone`)}</p>
          )}
          <RankedBars
            ariaLabel={t.t(`AdminStats.activationTitle`)}
            columns={{
              label: t.t(`AdminStats.activationStep`),
              value: t.t(`AdminStats.activationCount`),
              extra: [{ label: t.t(`AdminStats.activationShare`), format: percent }],
            }}
            valueFormat={(value) => format.number(value)}
            colors={[seriesColor(0)]}
            data={activation.steps.map(({ step, count, share }) => ({
              label: t.t(STEP_NAME[step]),
              value: count,
              values: [share],
            }))}
          />
          <p class="mt-3 text-sm text-muted">{t.t(`AdminStats.activationEventsHint`)}</p>
        </CardBody>
      </Card>
    </>
  )
}

function ActivationProblem(
  { response, activation, pending, onRefresh }: StatsActivationProps & {
    activation: Exclude<ActivationStatsResponse, { state: `ready` }>
  },
): JSX.Element {
  const t = useAdminText()
  const { state } = activation
  // A refused token or an Umami that is down stops both halves, and the page says so above.
  const same = state === response.state &&
    (state === `token-refused` || state === `unreachable`)
  return (
    <Card class="mt-3">
      <CardBody class="flex flex-col items-start gap-3">
        <p class="text-sm">
          {same
            ? t.t(`AdminStats.activationSameProblem`)
            : activation.state === `off`
            ? t.t(`AdminStats.activationOff`, {
              missing: listOf(t, activation.missing, `conjunction`),
            })
            : state === `token-refused`
            ? t.t(`AdminStats.tokenRefused`)
            : state === `unknown-website`
            ? t.t(`AdminStats.activationUnknownWebsite`)
            : t.t(`AdminStats.unreachable`)}
        </p>
        {state === `off` && (
          <ExternalButton href={ADMIN_APP_EVENTS_SETUP_URL}>
            {t.t(`AdminStats.activationSetup`)}
          </ExternalButton>
        )}
        {state === `unreachable` && !same && (
          <Button
            variant="secondary"
            onClick={() => onRefresh(true)}
            disabled={pending}
          >
            {t.t(`AdminStats.tryAgain`)}
          </Button>
        )}
      </CardBody>
    </Card>
  )
}
