import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { BENCHMARK_STEPS, type BenchmarkStepId } from "@ui/groups/benchmark-screen.tsx"
import {
  failReason,
  type Measured,
  type Measures,
  type RecordStore,
  runBenchmark,
  type RunOptions,
  scrollPosition,
  StepFailure,
  stoppedRun,
  tierOf,
} from "./benchmark.ts"

/** A record store in memory, which also keeps every write. */
function memoryStore(initial: string | null = null): RecordStore & { writes: string[] } {
  let value = initial
  const writes: string[] = []
  return {
    writes,
    read: () => value,
    write(next) {
      value = next
      writes.push(next)
    },
    remove() {
      value = null
    },
  }
}

/** Every measure answering `{ value: 1 }`, with `overrides` in place of some. */
function measures(
  overrides: Partial<Record<BenchmarkStepId, () => Promise<Measured>>> = {},
): Measures {
  return Object.fromEntries(
    BENCHMARK_STEPS.map((id) => [id, overrides[id] ?? (() => Promise.resolve({ value: 1 }))]),
  ) as unknown as Measures
}

const group = {
  id: `0190f3c4-0000-7000-8000-000000000001`,
  name: `Load test S: 1,000 notes`,
  notes: 1000,
}

function options(overrides: Partial<RunOptions> = {}): RunOptions {
  let clock = 0
  return {
    runId: `0190f3c4-0000-7000-8000-0000000000aa`,
    build: `production`,
    group,
    device: { browser: `TestBrowser/1`, cores: 8, memory: 16, connection: `4g` },
    measures: measures(),
    signal: new AbortController().signal,
    online: () => true,
    onChange: () => {},
    store: memoryStore(),
    now: () => (clock += 10),
    startedAt: new Date(`2026-10-31T10:00:00Z`),
    ...overrides,
  }
}

describe("runBenchmark", () => {
  it("runs every measure in order and leaves no record behind once done", async () => {
    const order: string[] = []
    const store = memoryStore()
    const run = await runBenchmark(options({
      store,
      measures: measures(Object.fromEntries(
        BENCHMARK_STEPS.map((id) => [id, () => (order.push(id), Promise.resolve({ value: 1 }))]),
      )),
    }))
    expect(order).toEqual([...BENCHMARK_STEPS])
    expect(run.state).toBe(`done`)
    expect(run.steps.every((step) => step.state === `done`)).toBe(true)
    expect(store.read()).toBe(null)
  })

  it("has the record name each step on this device before that step runs", async () => {
    const store = memoryStore()
    const named: (string | null)[] = []
    await runBenchmark(options({
      store,
      measures: measures(Object.fromEntries(BENCHMARK_STEPS.map((id) => [id, () => {
        named.push(JSON.parse(store.read() ?? `{"step":null}`).step)
        return Promise.resolve({ value: 1 })
      }]))),
    }))
    expect(named).toEqual([...BENCHMARK_STEPS])
  })

  it("marks the running step stopped on Stop and leaves the rest not measured", async () => {
    const controller = new AbortController()
    const run = await runBenchmark(options({
      signal: controller.signal,
      measures: measures({
        scroll: () => {
          controller.abort()
          return Promise.reject(new Error(`aborted`))
        },
      }),
    }))
    expect(run.state).toBe(`stopped`)
    const states = Object.fromEntries(run.steps.map((step) => [step.id, step.state]))
    expect(states.firstNotes).toBe(`done`)
    expect(states.scroll).toBe(`stopped`)
    expect(states.search).toBe(`pending`)
    expect(JSON.parse(run.json).stoppedAt).toBe(`scroll`)
  })

  it("keeps measuring after a later step fails, and names that step and its reason", async () => {
    const run = await runBenchmark(options({
      measures: measures({ scroll: () => Promise.reject(new StepFailure(`hidden`, `tab hidden`)) }),
    }))
    expect(run.state).toBe(`failed`)
    expect(run.failure).toEqual({ step: `scroll`, reason: `hidden` })
    expect(run.steps.find((step) => step.id === `search`)?.state).toBe(`done`)
  })

  it("ends at a failed download, since the steps after it have nothing to measure", async () => {
    const run = await runBenchmark(options({
      online: () => false,
      measures: measures({ download: () => Promise.reject(new TypeError(`Failed to fetch`)) }),
    }))
    expect(run.failure).toEqual({ step: `download`, reason: `offline` })
    expect(run.steps.slice(1).every((step) => step.state === `pending`)).toBe(true)
  })

  it("draws a measure the browser does not report as unavailable", async () => {
    const run = await runBenchmark(options({
      measures: measures({ memory: () => Promise.resolve(`unavailable`) }),
    }))
    expect(run.steps.find((step) => step.id === `memory`)?.state).toBe(`unavailable`)
    expect(run.state).toBe(`done`)
  })
})

describe("failReason", () => {
  it("names offline first, then storage for a full disk, then the browser", () => {
    expect(failReason(new DOMException(`full`, `QuotaExceededError`), true)).toBe(`storage`)
    expect(failReason(new Error(`odd`), true)).toBe(`browser`)
    expect(failReason(new Error(`odd`), false)).toBe(`offline`)
  })
})

describe("benchmark scrolling", () => {
  for (
    const [available, steady, sweep] of [
      [-1, 0, 0],
      [0, 0, 0],
      [400, 400, 400],
      [6_000, 6_000, 6_000],
      [80_000, 6_000, 80_000],
    ]
  ) {
    it(`starts at the top and stops after two seconds with ${available} px available`, () => {
      for (const id of [`steadyScroll`, `scroll`] as const) {
        const end = id === `steadyScroll` ? steady : sweep
        expect(scrollPosition(id, available, 0)).toBe(0)
        expect(scrollPosition(id, available, 1_000)).toBe(end / 2)
        expect(scrollPosition(id, available, 2_000)).toBe(end)
        expect(scrollPosition(id, available, 2_100)).toBe(end)
      }
    })
  }

  it("runs the steady scroll before the full sweep and search", () => {
    const start = BENCHMARK_STEPS.indexOf(`firstNotes`)
    expect(BENCHMARK_STEPS.slice(start, start + 4)).toEqual([
      `firstNotes`,
      `steadyScroll`,
      `scroll`,
      `search`,
    ])
  })
})

describe("the results line", () => {
  it("rejects exactly 5% dropped frames during steady scrolling", async () => {
    const run = await runBenchmark(options({
      measures: measures({ steadyScroll: () => Promise.resolve({ value: 5 }) }),
    }))
    expect(JSON.parse(run.json).measures.steadyScroll?.withinBudget).toBe(false)
  })

  it("carries the group's name and size, the measures and the device, and nothing about the person", async () => {
    const run = await runBenchmark(options())
    const line = JSON.parse(run.json)
    expect(Object.keys(line).sort()).toEqual(
      [`build`, `device`, `durationMs`, `errors`, `group`, `measures`, `runId`, `startedAt`, `v`],
    )
    expect(line.group).toEqual({ name: group.name, notes: 1000, tier: `S` })
    expect(Object.keys(line.device).sort()).toEqual([
      `connection`,
      `cores`,
      `memoryGb`,
      `userAgent`,
    ])
    expect(run.json).not.toContain(group.id)
    expect(line.measures.download).toEqual({ state: `done`, ms: 1, withinBudget: true })
    expect(line.measures.steadyScroll).toEqual({
      state: `done`,
      droppedPercent: 1,
      withinBudget: true,
    })
    expect(line.measures.scroll).toEqual({ state: `done`, droppedPercent: 1 })
    expect(line.build).toBe(`production`)
  })

  it("names a development build", async () => {
    const run = await runBenchmark(options({ build: `development` }))
    expect(JSON.parse(run.json).build).toBe(`development`)
  })

  it("keeps an error's message and stack but no id of any version", async () => {
    const store = memoryStore()
    const run = await runBenchmark(options({
      store,
      measures: measures({
        scroll: () =>
          Promise.reject(new Error(`Group 0192F9E4-7b3a-7c1d-8e2f-123456789abc not found`)),
      }),
    }))
    const [error] = JSON.parse(run.json).errors
    expect(error.step).toBe(`scroll`)
    expect(error.message).toContain(`Error: Group <id> not found`)
    expect(error.message).toContain(`at `)
    expect(error.message).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i)
    expect(JSON.parse(store.writes.at(-1)!).errors).toEqual([error])
  })
})

describe("stoppedRun", () => {
  it("shows where a run that a closed tab left behind stopped", async () => {
    const store = memoryStore()
    let reached: () => void = () => {}
    const onSave = new Promise<void>((resolve) => reached = resolve)
    // The save never answers, so the run stays on it, as in a tab that died there.
    void runBenchmark(options({
      store,
      measures: measures({ save: () => (reached(), new Promise(() => {})) }),
    }))
    await onSave
    const left = stoppedRun(store)
    expect(left?.step).toBe(`save`)
    expect(left?.group).toBe(group.name)
    expect(JSON.parse(left!.json).stoppedAt).toBe(`save`)
  })

  /** What a run leaves while it is on `step`, with `change` applied to the record. */
  async function leftOn(step: string | null, change: (record: Record<string, unknown>) => void) {
    const store = memoryStore()
    let reached: () => void = () => {}
    const onSave = new Promise<void>((resolve) => reached = resolve)
    void runBenchmark(options({
      store,
      build: `development`,
      measures: measures({ save: () => (reached(), new Promise(() => {})) }),
    }))
    await onSave
    const record = JSON.parse(store.read()!)
    record.step = step
    change(record)
    return memoryStore(JSON.stringify(record))
  }

  it("keeps an older sweep without reporting a steady scroll", async () => {
    const store = await leftOn(`search`, (record) => {
      record.steps = [{ id: `scroll`, state: `done`, value: 17 }]
    })
    expect(JSON.parse(stoppedRun(store)!.json).measures).toEqual({
      scroll: { state: `done`, droppedPercent: 17 },
    })
  })

  it("gives the build of the run it shows", async () => {
    const left = stoppedRun(await leftOn(`save`, () => {}))
    expect(JSON.parse(left!.json).build).toBe(`development`)
  })

  it("keeps a legacy run without guessing its build", async () => {
    const store = await leftOn(`save`, (record) => delete record.build)
    const left = stoppedRun(store)
    expect(left?.step).toBe(`save`)
    expect(JSON.parse(left!.json)).not.toHaveProperty(`build`)
    expect(store.read()).not.toBe(null)
  })

  it("removes a record with an invalid build", async () => {
    const store = await leftOn(`save`, (record) => record.build = `preview`)
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("shares only the step and redacted message of a restored error", async () => {
    const store = await leftOn(`scroll`, (record) => {
      record.errors = [{
        step: `search`,
        message: `Group ${group.id}\nat 0192F9E4-7b3a-7c1d-8e2f-123456789abc`,
        detail: group.id,
      }]
    })
    expect(JSON.parse(stoppedRun(store)!.json).errors).toEqual([
      { step: `search`, message: `Group <id>\nat <id>` },
    ])
  })

  it("has nothing to show without a record", () => {
    expect(stoppedRun(memoryStore())).toBe(null)
  })

  it("removes a record it cannot read", () => {
    const store = memoryStore(`{not json`)
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("removes a record of the wrong shape", () => {
    const store = memoryStore(`{"v":1,"step":"download"}`)
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("removes a record whose group has no name", async () => {
    const store = await leftOn(`save`, (record) => delete (record.group as { name?: string }).name)
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("removes a record of another version", async () => {
    const store = await leftOn(`save`, (record) => record.v = 2)
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("removes the record of a run that ended", async () => {
    const store = await leftOn(null, () => {})
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })

  it("removes a record whose step is not a known one", async () => {
    const store = await leftOn(`teleport`, () => {})
    expect(stoppedRun(store)).toBe(null)
    expect(store.read()).toBe(null)
  })
})

describe("tierOf", () => {
  it("reads the tier from the generator's group name, and nothing from any other name", () => {
    expect(tierOf(`Load test XL: 1,000,000 notes`)).toBe(`XL`)
    expect(tierOf(`Family`)).toBe(null)
  })
})
