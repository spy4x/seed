/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import type { TimerPort } from "@spy4x/platform/server/throttled-saver"
import { wireWorkerDemo, type WorkerDemoDeps } from "./wiring.ts"

interface FakeTimers {
  timers: TimerPort
  cleared: number
  fireNext: () => void
}

/** Records scheduled callbacks without starting real timers. */
function makeFakeTimers(): FakeTimers {
  let nextId = 1
  const scheduled = new Map<number, () => void>()
  let cleared = 0
  const timers: TimerPort = {
    set(callback) {
      const id = nextId++
      scheduled.set(id, callback)
      return id as unknown as ReturnType<typeof setTimeout>
    },
    clear(handle) {
      cleared++
      scheduled.delete(handle as unknown as number)
    },
  }
  return {
    timers,
    get cleared() {
      return cleared
    },
    fireNext() {
      const first = scheduled.entries().next()
      if (first.done) throw new Error(`No scheduled timer to fire`)
      const [id, callback] = first.value
      scheduled.delete(id)
      callback()
    },
  }
}

interface Harness {
  controller: AbortController
  fakeTimers: FakeTimers
  deps: WorkerDemoDeps
  calls: {
    seededUsers: number[]
    isSeeded: number
    reset: number
    errors: unknown[]
  }
}

function makeHarness(overrides: Partial<WorkerDemoDeps> = {}): Harness {
  const controller = new AbortController()
  const fakeTimers = makeFakeTimers()
  const calls = {
    seededUsers: [] as number[],
    isSeeded: 0,
    reset: 0,
    errors: [] as unknown[],
  }
  const deps: WorkerDemoDeps = {
    signal: controller.signal,
    timers: fakeTimers.timers,
    now: () => new Date(`2026-07-01T20:00:00Z`),
    seedUser: (userId) => {
      calls.seededUsers.push(userId)
      return Promise.resolve()
    },
    isSeeded: () => {
      calls.isSeeded++
      return Promise.resolve(false)
    },
    reset: () => {
      calls.reset++
      return Promise.resolve()
    },
    onError: (error) => {
      calls.errors.push(error)
    },
    ...overrides,
  }
  return { controller, fakeTimers, deps, calls }
}

/** Flushes queued microtasks so the fire-and-forget first tick settles. */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve()
}

Deno.test(`DEMO_MODE unset disables sampleData and startReset`, async () => {
  const h = makeHarness()
  try {
    const demo = wireWorkerDemo({}, h.deps)
    expect(demo.sampleData).toBeNull()
    demo.startReset()
    await flushMicrotasks()
    expect(h.calls.isSeeded).toBe(0)
    expect(h.calls.reset).toBe(0)
    expect(h.calls.errors).toEqual([])
  } finally {
    h.controller.abort()
  }
})

Deno.test(`DEMO_MODE values other than "true" disable sampleData and startReset`, async () => {
  for (const value of [``, `false`, `1`, `TRUE`]) {
    const h = makeHarness()
    try {
      const demo = wireWorkerDemo({ DEMO_MODE: value }, h.deps)
      expect(demo.sampleData).toBeNull()
      demo.startReset()
      await flushMicrotasks()
      expect(h.calls.isSeeded).toBe(0)
      expect(h.calls.reset).toBe(0)
      expect(h.calls.errors).toEqual([])
    } finally {
      h.controller.abort()
    }
  }
})

Deno.test(`DEMO_MODE="true" forwards userId to seedUser via sampleData`, async () => {
  const h = makeHarness()
  try {
    const demo = wireWorkerDemo({ DEMO_MODE: `true` }, h.deps)
    expect(typeof demo.sampleData).toBe(`function`)
    await demo.sampleData!(42)
    expect(h.calls.seededUsers).toEqual([42])
  } finally {
    h.controller.abort()
  }
})

Deno.test(`DEMO_MODE="true" startReset runs first tick when unseeded and stops on abort`, async () => {
  const h = makeHarness()
  try {
    const demo = wireWorkerDemo({ DEMO_MODE: `true` }, h.deps)
    demo.startReset()
    await flushMicrotasks()
    expect(h.calls.isSeeded).toBe(1)
    expect(h.calls.reset).toBe(1)
    expect(h.calls.errors).toEqual([])
    h.controller.abort()
    expect(h.fakeTimers.cleared).toBeGreaterThan(0)
  } finally {
    h.controller.abort()
  }
})

Deno.test(`DEMO_MODE="true" startReset skips reset when already seeded`, async () => {
  const h = makeHarness({
    isSeeded: () => {
      h.calls.isSeeded++
      return Promise.resolve(true)
    },
  })
  try {
    const demo = wireWorkerDemo({ DEMO_MODE: `true` }, h.deps)
    demo.startReset()
    await flushMicrotasks()
    expect(h.calls.isSeeded).toBe(1)
    expect(h.calls.reset).toBe(0)
    expect(h.calls.errors).toEqual([])
  } finally {
    h.controller.abort()
  }
})

Deno.test(`DEMO_MODE="true" startReset does not run when signal is already aborted`, async () => {
  const h = makeHarness()
  h.controller.abort()
  const demo = wireWorkerDemo({ DEMO_MODE: `true` }, h.deps)
  demo.startReset()
  await flushMicrotasks()
  expect(h.calls.isSeeded).toBe(0)
  expect(h.calls.reset).toBe(0)
  expect(h.calls.errors).toEqual([])
})

Deno.test(`DEMO_MODE="true" startReset reports reset rejection through onError`, async () => {
  const failure = new Error(`reset boom`)
  const h = makeHarness({
    reset: () => {
      h.calls.reset++
      return Promise.reject(failure)
    },
  })
  try {
    const demo = wireWorkerDemo({ DEMO_MODE: `true` }, h.deps)
    expect(() => demo.startReset()).not.toThrow()
    await flushMicrotasks()
    expect(h.calls.isSeeded).toBe(1)
    expect(h.calls.reset).toBe(1)
    expect(h.calls.errors).toEqual([failure])
  } finally {
    h.controller.abort()
  }
})
