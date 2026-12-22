/**
 * The shape of a signals bundle (docs/self-improving.md): what `deno task signals` writes to
 * `signals.json` for an agent to read. Every collector is optional and fills its own section.
 *
 * @module
 */
import { ONE_DAY_IN_MILLISECONDS } from "@spy4x/platform/universal/time-constants"
import type { WebSignals } from "./web.ts"
import type { ProductSignals } from "./product.ts"

/** The collectors a bundle can hold, in the order they run. */
export const COLLECTORS = [`web`, `product`, `ops`] as const

/** A collector's name, such as `web`. */
export type CollectorName = typeof COLLECTORS[number]

/** A stretch of time, ISO 8601 at both ends. */
export interface SignalsPeriod {
  from: string
  to: string
  days: number
}

/** A collector that ran and failed, or a read inside it that did, with a short reason. */
export interface CollectorFailure {
  collector: CollectorName
  reason: string
}

/**
 * A collector's failure whose message this code wrote, so it is safe to keep. Any other error is
 * recorded by its name only, because a driver's message can quote a setting, such as a database
 * URL with its password.
 */
export class CollectorError extends Error {
  override name = `CollectorError`
}

/**
 * The operations collector's section (logs, alerts, errors, uptime, CI). No collector fills it
 * yet; it is here so a bundle's shape does not change when one does.
 */
export type OpsSignals = Record<string, unknown>

/** Each collector's section, by its name. */
export interface SignalsSections {
  web: WebSignals
  product: ProductSignals
  ops: OpsSignals
}

/** Everything one run of `deno task signals` gathered, scrubbed before it was written. */
export interface SignalsBundle extends Partial<SignalsSections> {
  /** The product's name, from `PROJECT`. */
  project: string
  /** The period asked for. */
  period: SignalsPeriod
  /** The period of the same length just before, every count's comparison. */
  previous: SignalsPeriod
  /** The collectors whose settings are set, in the order they ran. */
  collectors: CollectorName[]
  failed: CollectorFailure[]
}

/** The `days` ending at `now`, and the same length just before. */
export function periodsEnding(
  now: Date,
  days: number,
): { period: SignalsPeriod; previous: SignalsPeriod } {
  const to = now.getTime()
  const from = to - days * ONE_DAY_IN_MILLISECONDS
  const iso = (ms: number) => new Date(ms).toISOString()
  return {
    period: { from: iso(from), to: iso(to), days },
    previous: { from: iso(from - days * ONE_DAY_IN_MILLISECONDS), to: iso(from), days },
  }
}
