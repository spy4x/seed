import {
  BENCHMARK_STEPS,
  type BenchmarkDevice,
  type BenchmarkFailReason,
  type BenchmarkStep,
  type BenchmarkStepId,
  type BenchmarkStoppedRun,
  withinBudget,
} from "@ui/groups/benchmark-screen.tsx"
import { isProxyAnswer, isRefusal, isUnreachable } from "@spy4x/realtime/read-cache"
import { type } from "arktype"

/**
 * The benchmark's run, apart from the browser: the steps in order, what a failure or a stop
 * leaves, the record a crash leaves behind, and the results line. `BenchmarkView` passes the real
 * measures; a test passes its own.
 *
 * @module
 */

export const SCROLL_MS = 2_000

/** Cover the whole list in the stress test and at most 3,000 px/s in the steady run. */
export function scrollPosition(id: `steadyScroll` | `scroll`, available: number, elapsed: number) {
  const distance = Math.max(0, available)
  const end = id === `steadyScroll` ? Math.min(distance, 6_000) : distance
  return end * Math.min(1, elapsed / SCROLL_MS)
}

/** What one measure gave: its raw value, or that the browser does not report it. */
export type Measured = { value?: number; quota?: number; kept?: boolean } | "unavailable"

/** What a measure may use while it runs. */
export interface MeasureContext {
  /** Aborts when the person presses Stop. */
  signal: AbortSignal
  /** Reports the download's progress in notes. */
  progress(done: number, total: number): void
}

/** Every measure of a run, by step. */
export type Measures = Record<BenchmarkStepId, (context: MeasureContext) => Promise<Measured>>

/** A failure whose reason the measure knows, such as a tab that left the screen. */
export class StepFailure extends Error {
  constructor(readonly reason: BenchmarkFailReason, message: string) {
    super(message)
    this.name = "StepFailure"
  }
}

/** The steps the rest need: when one fails, the run ends there. */
const NEEDED: ReadonlySet<BenchmarkStepId> = new Set(["download", "save", "startOffline"])

/** The plain-words reason of a step's failure. */
export function failReason(error: unknown, online: boolean): BenchmarkFailReason {
  if (error instanceof StepFailure) return error.reason
  if (!online) return "offline"
  if ((error as { name?: string } | null)?.name === "QuotaExceededError") return "storage"
  if (isUnreachable(error) || isProxyAnswer(error) || isRefusal(error)) return "server"
  return "browser"
}

/** The group a run measures, as the results line names it. */
export interface BenchmarkTarget {
  id: string
  name: string
  notes: number | null
}

/**
 * What the page keeps on this device while a run goes on, written before each step: a tab that
 * runs out of memory leaves it behind, and the next load shows where it stopped.
 */
export interface BenchmarkRecord {
  v: 1
  runId: string
  /** The kind of build the run measured. */
  build: "production" | "development"
  group: BenchmarkTarget
  startedAt: string
  /** The step that was about to run, or `null` once the run ended. */
  step: BenchmarkStepId | null
  steps: BenchmarkStep[]
  errors: { step: BenchmarkStepId; message: string }[]
  device: BenchmarkDevice
}

/** What `resultsLine` reads of a record a closed tab left behind, with its run unfinished. */
const stoppedRecord = type({
  v: `1`,
  runId: `string`,
  // Older v1 records did not capture the build.
  "build?": `'production' | 'development'`,
  startedAt: `string`,
  group: { id: `string`, name: `string`, notes: `number | null` },
  step: type.enumerated(...BENCHMARK_STEPS),
  steps: type({
    id: type.enumerated(...BENCHMARK_STEPS),
    state: `'pending' | 'running' | 'done' | 'failed' | 'unavailable' | 'stopped'`,
    "value?": `number`,
    "quota?": `number`,
    "kept?": `boolean`,
  }).array(),
  errors: type({ step: type.enumerated(...BENCHMARK_STEPS), message: `string` }).array(),
  device: {
    browser: `string`,
    cores: `number | null`,
    memory: `number | null`,
    connection: `string | null`,
  },
})

/** Where the record lives; the browser's is `localStorage`, which may refuse. */
export interface RecordStore {
  read(): string | null
  write(value: string): void
  remove(): void
}

const RECORD_KEY = `benchmark:run`

/** The record in `localStorage`; a browser that refuses storage keeps none, silently. */
export const browserRecord: RecordStore = {
  read() {
    try {
      return localStorage.getItem(RECORD_KEY)
    } catch {
      return null
    }
  },
  write(value) {
    try {
      localStorage.setItem(RECORD_KEY, value)
    } catch {
      // A private window or a full disk: the run goes on without its crash record.
    }
  },
  remove() {
    try {
      localStorage.removeItem(RECORD_KEY)
    } catch {
      // Nothing was kept.
    }
  },
}

/** `L` of "Load test L: 100,000 notes", the generator's name for a tier's group. */
export function tierOf(name: string): string | null {
  return /^Load test (S|M|L|XL):/.exec(name)?.[1] ?? null
}

/** The unit each measure's raw value is in, as the results line names it. */
const UNITS: Partial<Record<BenchmarkStepId, string>> = {
  steadyScroll: `droppedPercent`,
  scroll: `droppedPercent`,
  memory: `bytes`,
  storage: `bytes`,
}

/**
 * The results as one line of JSON: English keys and raw units (milliseconds, bytes), so lines from
 * different devices and languages compare. It holds the group's name and size, the measures, the
 * device's facts and the build when known. Each error includes its message and stack with
 * ids replaced by `<id>`. The line contains nothing about the person.
 */
export function resultsLine(
  record: BenchmarkRecord | typeof stoppedRecord.infer,
  end: { durationMs?: number; stoppedAt?: BenchmarkStepId },
): string {
  const measures: Record<string, unknown> = {}
  for (const step of record.steps) {
    const entry: Record<string, unknown> = { state: step.state }
    if (step.value !== undefined) {
      entry[UNITS[step.id] ?? `ms`] = Math.round(step.value * 10) / 10
      const within = withinBudget(step.id, step.value)
      if (within !== null) entry.withinBudget = within
    }
    if (step.quota !== undefined) entry.quotaBytes = step.quota
    if (step.kept !== undefined) entry.kept = step.kept
    measures[step.id] = entry
  }
  return JSON.stringify({
    v: 1,
    runId: record.runId,
    build: record.build,
    startedAt: record.startedAt,
    ...(end.durationMs === undefined ? {} : { durationMs: Math.round(end.durationMs) }),
    ...(end.stoppedAt === undefined ? {} : { stoppedAt: end.stoppedAt }),
    group: { name: record.group.name, notes: record.group.notes, tier: tierOf(record.group.name) },
    measures,
    device: {
      userAgent: record.device.browser,
      cores: record.device.cores,
      memoryGb: record.device.memory,
      connection: record.device.connection,
    },
    errors: record.errors.map(({ step, message }) => ({
      step,
      message: message.replace(UUID, `<id>`),
    })),
  })
}

/** An id of any UUID version: the results line is shared, so no error carries one. */
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi

/** Every step not started yet. */
export function pendingSteps(): BenchmarkStep[] {
  return BENCHMARK_STEPS.map((id) => ({ id, state: "pending" }))
}

/**
 * The run a closed tab left behind, or `null`: a record that is unreadable, or of a run that ended,
 * is removed.
 */
export function stoppedRun(store: RecordStore): BenchmarkStoppedRun | null {
  const text = store.read()
  if (text === null) return null
  try {
    const record = stoppedRecord(JSON.parse(text))
    if (record instanceof type.errors) throw new Error(record.summary)
    return {
      step: record.step,
      group: record.group.name,
      startedAt: record.startedAt,
      json: resultsLine(record, { stoppedAt: record.step }),
    }
  } catch {
    store.remove()
    return null
  }
}

/** How a run ended. */
export interface BenchmarkOutcome {
  state: "done" | "stopped" | "failed"
  steps: BenchmarkStep[]
  failure: { step: BenchmarkStepId; reason: BenchmarkFailReason } | null
  durationMs: number
  json: string
}

/** What {@link runBenchmark} takes. */
export interface RunOptions {
  runId: string
  build: BenchmarkRecord["build"]
  group: BenchmarkTarget
  device: BenchmarkDevice
  measures: Measures
  signal: AbortSignal
  online(): boolean
  /** Called with the steps after every change. */
  onChange(steps: readonly BenchmarkStep[]): void
  store: RecordStore
  now?: () => number
  startedAt?: Date
}

/**
 * Runs every measure in order. Before each one the record is written, so a tab that dies mid-step
 * leaves it. A stop marks the running step stopped and leaves the rest not measured. A failed step
 * keeps the others' results; when the download, the save or the offline start fails, the steps
 * after it have nothing to measure and stay not measured.
 */
export async function runBenchmark(options: RunOptions): Promise<BenchmarkOutcome> {
  const now = options.now ?? (() => performance.now())
  const started = now()
  const record: BenchmarkRecord = {
    v: 1,
    runId: options.runId,
    build: options.build,
    group: options.group,
    startedAt: (options.startedAt ?? new Date()).toISOString(),
    step: null,
    steps: pendingSteps(),
    errors: [],
    device: options.device,
  }
  const set = (index: number, step: BenchmarkStep) => {
    record.steps = record.steps.map((old, at) => at === index ? step : old)
    options.onChange(record.steps)
  }
  let failure: BenchmarkOutcome["failure"] = null
  let ended: BenchmarkOutcome["state"] = "done"
  for (const [index, id] of BENCHMARK_STEPS.entries()) {
    if (options.signal.aborted) {
      ended = "stopped"
      break
    }
    record.step = id
    options.store.write(JSON.stringify(record))
    set(index, { id, state: "running" })
    try {
      const measured = await options.measures[id]({
        signal: options.signal,
        progress: (done, total) => set(index, { id, state: "running", progress: { done, total } }),
      })
      if (options.signal.aborted) throw options.signal.reason
      set(
        index,
        measured === "unavailable"
          ? { id, state: "unavailable" }
          : { id, state: "done", ...measured },
      )
    } catch (error) {
      if (options.signal.aborted) {
        set(index, { id, state: "stopped" })
        ended = "stopped"
        break
      }
      const reason = failReason(error, options.online())
      const message = String((error as Error)?.stack ?? error)
      record.errors.push({ step: id, message: message.replace(UUID, `<id>`) })
      set(index, { id, state: "failed" })
      failure ??= { step: id, reason }
      ended = "failed"
      if (NEEDED.has(id)) break
    }
  }
  const durationMs = now() - started
  record.step = null
  options.store.remove()
  const stoppedAt = record.steps.find((step) => step.state === "stopped")?.id
  return {
    state: ended,
    steps: record.steps,
    failure,
    durationMs,
    json: resultsLine(record, { durationMs, stoppedAt }),
  }
}
