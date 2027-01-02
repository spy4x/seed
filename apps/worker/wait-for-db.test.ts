import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import type { RetryPolicy } from "@spy4x/platform/universal/async"
import {
  DEFAULT_DB_WAIT_POLICY,
  isDatabaseUnavailableError,
  waitForDatabase,
} from "./wait-for-db.ts"

function fakeLogger() {
  const entries: { level: "info" | "warn" | "error"; msg: string; fields?: unknown }[] = []
  return {
    entries,
    log: {
      info: (msg: string, fields?: unknown) => entries.push({ level: "info", msg, fields }),
      warn: (msg: string, fields?: unknown) => entries.push({ level: "warn", msg, fields }),
      error: (msg: string, fields?: unknown) => entries.push({ level: "error", msg, fields }),
    },
  }
}

function fakeClock() {
  let now = 0
  return {
    now: () => now,
    sleep: (ms: number, signal: AbortSignal): Promise<void> => {
      if (signal.aborted) return Promise.reject(signal.reason)
      now += ms
      return Promise.resolve()
    },
  }
}

function codedError(code: string, message = `error ${code}`): Error {
  return Object.assign(new Error(message), { code })
}

describe("isDatabaseUnavailableError", () => {
  it("matches transient SQLSTATE, network and driver codes", () => {
    for (
      const code of [
        "57P01",
        "57P02",
        "57P03",
        "08000",
        "08001",
        "08003",
        "08004",
        "08006",
        "08P01",
        "ECONNREFUSED",
        "ECONNRESET",
        "ETIMEDOUT",
        "EHOSTUNREACH",
        "ENETUNREACH",
        "EPIPE",
        "EAI_AGAIN",
        "ENOTFOUND",
        "CONNECTION_CLOSED",
        "CONNECTION_ENDED",
        "CONNECTION_DESTROYED",
        "CONNECT_TIMEOUT",
      ]
    ) {
      expect(isDatabaseUnavailableError(codedError(code))).toBe(true)
    }
  })

  it("matches PgBouncer and Postgres start-up/shutdown messages case-insensitively", () => {
    for (
      const message of [
        "server login has been failing, cached error: connect failed (server_login_retry)",
        "CONNECT FAILED",
        "cannot connect to server",
        "the database system is starting up",
        "the database system is shutting down",
        "terminating connection due to administrator command",
        "server closed the connection unexpectedly",
        "connect ECONNREFUSED 10.0.0.1:5432",
      ]
    ) {
      expect(isDatabaseUnavailableError(new Error(message))).toBe(true)
      expect(isDatabaseUnavailableError(message)).toBe(true)
    }
  })

  it("matches a transient error wrapped in cause up to depth 3", () => {
    const inner = codedError("57P03", "starting up")
    const depth1 = new Error("query failed", { cause: inner })
    const depth2 = new Error("startup failed", { cause: depth1 })
    const depth3 = new Error("outer", { cause: depth2 })
    const depth4 = new Error("too deep", { cause: depth3 })

    expect(isDatabaseUnavailableError(depth1)).toBe(true)
    expect(isDatabaseUnavailableError(depth3)).toBe(true)
    expect(isDatabaseUnavailableError(depth4)).toBe(false)
  })

  it("rejects non-connection errors and non-error values", () => {
    for (
      const error of [
        codedError("42P01", "relation does not exist"),
        codedError("42601", "syntax error at or near SELECT"),
        codedError("28P01", "password authentication failed"),
        new Error("something else went wrong"),
        "plain unrelated error",
        null,
        undefined,
        42,
      ]
    ) {
      expect(isDatabaseUnavailableError(error)).toBe(false)
    }
  })
})

describe("waitForDatabase", () => {
  it("returns immediately when the database is reachable on the first attempt", async () => {
    const { log, entries } = fakeLogger()
    const clock = fakeClock()
    let calls = 0

    await waitForDatabase({
      probe: () => {
        calls++
        return Promise.resolve()
      },
      signal: new AbortController().signal,
      log,
      clock: clock.now,
      sleep: clock.sleep,
    })

    expect(calls).toBe(1)
    expect(clock.now()).toBe(0)
    expect(entries).toEqual([])
  })

  it("retries through a 20 s PgBouncer outage and logs recovery", async () => {
    const { log, entries } = fakeLogger()
    const clock = fakeClock()
    let calls = 0
    const pgBouncerError = new Error(
      "server login has been failing, cached error: connect failed",
    )

    await waitForDatabase({
      probe: () => {
        calls++
        if (clock.now() < 20_000) return Promise.reject(pgBouncerError)
        return Promise.resolve()
      },
      signal: new AbortController().signal,
      log,
      clock: clock.now,
      sleep: clock.sleep,
      policy: { ...DEFAULT_DB_WAIT_POLICY, jitterRatio: 0 },
    })

    expect(calls).toBeGreaterThan(1)
    expect(clock.now()).toBeGreaterThanOrEqual(20_000)
    expect(entries.some((e) => e.level === "warn")).toBe(true)
    const info = entries.find((e) => e.level === "info")
    expect(info?.msg).toContain(`Database reachable after ${calls} attempts`)
  })

  it("succeeds after a 34 s outage under the default 60 s budget", async () => {
    const { log } = fakeLogger()
    const clock = fakeClock()
    let calls = 0

    await waitForDatabase({
      probe: () => {
        calls++
        if (clock.now() < 34_000) return Promise.reject(codedError("57P03"))
        return Promise.resolve()
      },
      signal: new AbortController().signal,
      log,
      clock: clock.now,
      sleep: clock.sleep,
      policy: { ...DEFAULT_DB_WAIT_POLICY, jitterRatio: 0 },
    })

    expect(calls).toBeGreaterThan(1)
    expect(clock.now()).toBeGreaterThanOrEqual(34_000)
    expect(clock.now()).toBeLessThanOrEqual(DEFAULT_DB_WAIT_POLICY.totalBudgetMs)
  })

  it("stops retrying and throws with cause when the database stays unreachable past budget", async () => {
    const { log } = fakeLogger()
    const clock = fakeClock()
    const failure = codedError("08006", "connection failure")
    const policy: RetryPolicy = {
      totalBudgetMs: 1_000,
      maxAttempts: 10,
      baseDelayMs: 300,
      maxDelayMs: 600,
      jitterRatio: 0,
    }
    let calls = 0

    let caught: unknown
    try {
      await waitForDatabase({
        probe: () => {
          calls++
          return Promise.reject(failure)
        },
        signal: new AbortController().signal,
        log,
        clock: clock.now,
        sleep: clock.sleep,
        policy,
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(Error)
    expect((caught as Error).message).toMatch(/Database stayed unreachable after \d+ attempts/)
    expect((caught as Error).cause).toBe(failure)
    expect(calls).toBeLessThan(policy.maxAttempts)
  })

  it("retries transient SQLSTATE, ECONNREFUSED, CONNECTION_CLOSED and wrapped cause errors", async () => {
    const { log } = fakeLogger()
    const clock = fakeClock()
    const errors = [
      codedError("57P03"),
      codedError("57P01"),
      codedError("08006"),
      codedError("ECONNREFUSED"),
      codedError("CONNECTION_CLOSED"),
      new Error("wrapped", { cause: codedError("57P03") }),
    ]
    let index = 0

    await waitForDatabase({
      probe: () => {
        if (index < errors.length) return Promise.reject(errors[index++])
        return Promise.resolve()
      },
      signal: new AbortController().signal,
      log,
      clock: clock.now,
      sleep: clock.sleep,
      policy: { ...DEFAULT_DB_WAIT_POLICY, baseDelayMs: 10, maxDelayMs: 50, jitterRatio: 0 },
    })

    expect(index).toBe(errors.length)
  })

  it("fails immediately on attempt 1 without sleeping on non-connection errors", async () => {
    for (
      const failure of [
        codedError("42P01", "undefined table"),
        codedError("28P01", "invalid password"),
        new Error("unexpected bug"),
      ]
    ) {
      const { log, entries } = fakeLogger()
      let calls = 0
      let slept = 0

      let caught: unknown
      try {
        await waitForDatabase({
          probe: () => {
            calls++
            return Promise.reject(failure)
          },
          signal: new AbortController().signal,
          log,
          sleep: () => {
            slept++
            return Promise.resolve()
          },
        })
      } catch (error) {
        caught = error
      }

      expect(caught).toBe(failure)
      expect(calls).toBe(1)
      expect(slept).toBe(0)
      expect(entries).toEqual([])
    }
  })

  it("aborts immediately without calling probe when signal is already aborted", async () => {
    const { log } = fakeLogger()
    const reason = new Error("shutdown")
    let calls = 0

    let caught: unknown
    try {
      await waitForDatabase({
        probe: () => {
          calls++
          return Promise.resolve()
        },
        signal: AbortSignal.abort(reason),
        log,
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(reason)
    expect(calls).toBe(0)
  })

  it("aborts immediately mid-sleep with a real timer without waiting out the delay", async () => {
    const { log } = fakeLogger()
    const controller = new AbortController()
    const reason = new Error("SIGTERM")
    const startedAt = Date.now()
    let calls = 0

    const promise = waitForDatabase({
      probe: () => {
        calls++
        // Abort right after the first failure schedules the long real sleep.
        setTimeout(() => controller.abort(reason), 10)
        return Promise.reject(codedError("57P03"))
      },
      signal: controller.signal,
      log,
      policy: {
        totalBudgetMs: 60_000,
        maxAttempts: 5,
        baseDelayMs: 10_000,
        maxDelayMs: 10_000,
        jitterRatio: 0,
      },
    })

    let caught: unknown
    try {
      await promise
    } catch (error) {
      caught = error
    }

    expect(caught).toBe(reason)
    expect(calls).toBe(1)
    expect(Date.now() - startedAt).toBeLessThan(1_000)
  })
})
