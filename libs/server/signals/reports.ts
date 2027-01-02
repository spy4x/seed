import { ACTIVATION_STEPS } from "@domain/identity"
import { syncUmamiReports, type UmamiStep } from "@spy4x/integrations/umami"
import type { WebSetup } from "./web.ts"

interface WebsiteLink {
  label: string
  destination: string
  event: string
}

// Keep these public labels and events in sync with the website's links. Never paste a full URL.
const websiteLinks: WebsiteLink[] = [
  { label: `Header`, destination: `/try`, event: `try-demo` },
  { label: `Hero`, destination: `/try`, event: `try-demo` },
  { label: `Closing banner`, destination: `/try`, event: `try-demo` },
]

/** Preview the website reports by default. Only a declared website event can reach Umami. */
export async function runReports(
  args: readonly string[],
  setup: WebSetup | null,
  links = websiteLinks,
) {
  const refuse = (output: string) => ({ success: false, output })
  if (args.length > 1 || (args.length === 1 && args[0] !== `--apply`)) {
    return refuse(`Usage: deno task signals:reports [--apply]`)
  }
  if (!setup) return refuse(`Set UMAMI_API_URL, UMAMI_API_TOKEN and MPA_UMAMI_WEBSITE_ID.`)
  const { goal, ...connection } = setup
  if (!goal) return refuse(`Set SIGNALS_GOAL_EVENT to a website event.`)
  if ((ACTIVATION_STEPS as readonly string[]).includes(goal)) {
    return refuse(`That event belongs to the app. Choose a website event instead.`)
  }
  if (!links.some((link) => link.event === goal)) {
    return refuse(`Choose a website event declared in websiteLinks in reports.ts.`)
  }

  const dryRun = args.length === 0
  const target: UmamiStep = { type: `event`, value: goal }
  const result = await syncUmamiReports({
    ...connection,
    dryRun,
    reports: [
      { type: `goal`, name: `Signals website goal`, parameters: target },
      {
        type: `funnel`,
        name: `Signals website funnel`,
        parameters: { window: 60, steps: [{ type: `path`, value: `/*` }, target] },
      },
    ],
  })
  if (!result.success) {
    return refuse(`Check Umami settings and report permissions. Preview again before retrying.`)
  }
  const output = [
    `${
      dryRun ? `Preview` : `Applied`
    } · Website goal ${goal} · Any page → ${goal} within 60 minutes`,
    ...links.map(({ label, destination, event }) =>
      `${label} → ${destination} → ${event} (${event === goal ? `counts` : `excluded`})`
    ),
    ...result.output.map(({ action, name }) => `${action} ${name}`),
    `A quiet site is inconclusive. Verify a known click in Umami.`,
  ]
  return { success: true, output: output.join(`\n`) }
}
