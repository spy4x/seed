import type postgres from "postgres"
import type { BillingProvider } from "@spy4x/billing"
import { createLogger } from "@spy4x/platform/universal/logger"
import { createOutboxProcessor } from "@server/jobs/wiring.ts"
import { type JobDefinition, JOBS } from "@server/jobs/registry.ts"
import type { SubscribersSetup } from "@server/subscribers/subscribers.ts"

/** A logger that keeps its lines, parsed. */
export function capturingLogger() {
  const lines: Record<string, unknown>[] = []
  const log = createLogger({ write: (line) => lines.push(JSON.parse(line)) })
  return { lines, log }
}

/**
 * The worker's processor over `jobs`, writing its job lines to `log`. A job's `mail.log` lines
 * reach `log` too, so a suite that reads those lines reads the logger's, not the mail settings'.
 */
export function loggingProcessor(
  sql: postgres.Sql,
  mail: Parameters<typeof createOutboxProcessor>[1],
  log: ReturnType<typeof capturingLogger>["log"],
  jobs: readonly JobDefinition[] = JOBS,
  setup: { subscribers?: SubscribersSetup; graceDays?: number; provider?: BillingProvider } = {},
) {
  return createOutboxProcessor(
    sql,
    mail,
    setup.provider ?? null,
    setup.subscribers ?? null,
    setup.graceDays ?? 0,
    true,
    null,
    jobs,
    ...[undefined, undefined, undefined, undefined, undefined] as const,
    ...[undefined, undefined, undefined, undefined, undefined] as const,
    null,
    undefined,
    log,
  )
}
