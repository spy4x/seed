import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import { RealtimeRequestError } from "@spy4x/realtime"
import { SecondFactorStatus } from "@spy4x/server/sign-in"
import { UserMFAStatus } from "@domain/identity"
import type { WeeklyDigestSetting, WeeklyDigestState } from "@domain/notifications"
import type { WeeklyDigestUpdatedEvent } from "../../cqrs/events.ts"
import { createWeeklyDigestGetHandler, createWeeklyDigestSaveHandler } from "./handlers.ts"
import { createWeeklyDigestOperations } from "./operations.ts"

const actorOf = (userId: number) => ({
  userId,
  userMfa: UserMFAStatus.NOT_CONFIGURED,
  sessionSecondFactor: SecondFactorStatus.NotRequired,
})
const actor = actorOf(7)
const signal = new AbortController().signal

const ON: WeeklyDigestSetting = { on: true, weekday: 3, hour: 7, timeZone: `Europe/Berlin` }
const UPDATED: WeeklyDigestSetting = { on: true, weekday: 5, hour: 18, timeZone: `Europe/Berlin` }
const OFF: WeeklyDigestSetting = { on: false }

function harness(options: { failSave?: boolean } = {}) {
  let stored: WeeklyDigestState = { on: false }
  const hints: number[] = []
  const weeklyDigest = {
    read: () => Promise.resolve(stored),
    save: (_userId: number, setting: WeeklyDigestSetting): Promise<WeeklyDigestState> => {
      if (options.failSave) return Promise.reject(new Error(`db down`))
      stored = setting.on ? { ...setting, nextAt: `2026-12-23T06:00:00.000Z` } : { on: false }
      return Promise.resolve(stored)
    },
  }
  const emit = (event: WeeklyDigestUpdatedEvent) => hints.push(event.data.userId)
  const get = createWeeklyDigestGetHandler({ weeklyDigest })
  const save = createWeeklyDigestSaveHandler({ weeklyDigest, emit })
  const requests = createWeeklyDigestOperations({
    get: (query) => get(query),
    save: (command) => save(command),
  })
  const call = (name: string, payload: unknown, as = actor) =>
    Promise.resolve(
      requests[name].handle({
        actor: as,
        requestId: `req`,
        signal,
        idempotencyKey: `key`,
        payload,
      }),
    )
  return { call, hints }
}

describe(`weekly digest operations`, () => {
  it(`emits WeeklyDigestUpdatedEvent when turning on, updating and turning off`, async () => {
    const { call, hints } = harness()

    const turnedOn = await call(`weekly-digest.save`, ON)
    expect(turnedOn).toMatchObject(ON)
    const updated = await call(`weekly-digest.save`, UPDATED)
    expect(updated).toMatchObject(UPDATED)
    const turnedOff = await call(`weekly-digest.save`, OFF)
    expect(turnedOff).toEqual({ on: false })

    expect(hints).toEqual([7, 7, 7])
  })

  it(`refuses an invalid payload and does not emit`, async () => {
    const { call, hints } = harness()

    const failure = await call(`weekly-digest.save`, { on: true, weekday: 9, hour: 7 }).catch(
      (error) => error,
    )

    expect(failure).toBeInstanceOf(RealtimeRequestError)
    expect((failure as RealtimeRequestError).code).toBe(`bad_request`)
    expect(hints).toEqual([])
  })

  it(`refuses an offset without saving or emitting`, async () => {
    const { call, hints } = harness()

    await expect(call(`weekly-digest.save`, { ...ON, timeZone: `+05:30` })).rejects
      .toMatchObject({ code: `bad_request` })
    expect(await call(`weekly-digest.get`, undefined)).toEqual({ on: false })
    expect(hints).toEqual([])
  })

  it(`does not emit when saving fails`, async () => {
    const { call, hints } = harness({ failSave: true })

    await expect(call(`weekly-digest.save`, ON)).rejects.toThrow(`db down`)
    expect(hints).toEqual([])
  })
})
