import { expect } from "@std/expect"
import { describe, it } from "@std/testing/bdd"
import {
  createMemoryGuestUploadBudget,
  createRedisGuestUploadBudget,
  GUEST_UPLOAD_CONSUME_SCRIPT,
  GUEST_UPLOAD_RELEASE_SCRIPT,
  GUEST_UPLOAD_WINDOW_MS,
  type GuestUploadRedisStore,
} from "./guest-upload-budget.ts"

const BUDGET = { files: 2, bytes: 1000 }

describe(`createMemoryGuestUploadBudget`, () => {
  it(`shares hourly file and byte budgets across entries for the same address and isolates addresses`, async () => {
    let now = 1_000_000
    const budget = createMemoryGuestUploadBudget({ clock: () => now })

    // Address A: two files fit up to 1000 bytes; a third file or excess bytes are refused.
    expect(await budget.consume(`203.0.113.1`, { id: `u1`, size: 600 }, BUDGET)).not.toBeNull()
    expect(await budget.consume(`203.0.113.1`, { id: `u2`, size: 500 }, BUDGET)).toBeNull()
    expect(await budget.consume(`203.0.113.1`, { id: `u2`, size: 400 }, BUDGET)).not.toBeNull()
    expect(await budget.consume(`203.0.113.1`, { id: `u3`, size: 1 }, BUDGET)).toBeNull()

    // Address B has an independent budget.
    expect(await budget.consume(`203.0.113.2`, { id: `u4`, size: 1000 }, BUDGET)).not.toBeNull()

    // After the window expires, address A has room again.
    now += GUEST_UPLOAD_WINDOW_MS
    expect(await budget.consume(`203.0.113.1`, { id: `u5`, size: 600 }, BUDGET)).not.toBeNull()
  })

  it(`frees a reservation when released and does not double-count a retried entry id`, async () => {
    const budget = createMemoryGuestUploadBudget({ clock: () => 5000 })
    const held = await budget.consume(`203.0.113.1`, { id: `u1`, size: 900 }, BUDGET)
    expect(held).not.toBeNull()
    // Retrying the same id fits without double-counting.
    expect(await budget.consume(`203.0.113.1`, { id: `u1`, size: 900 }, BUDGET)).not.toBeNull()
    // Releasing frees the bytes for the next upload.
    await held!.release()
    expect(await budget.consume(`203.0.113.1`, { id: `u2`, size: 900 }, BUDGET)).not.toBeNull()
  })
})

describe(`createRedisGuestUploadBudget`, () => {
  it(`sends atomic consume and release scripts with the expected key and arguments`, async () => {
    const calls: { script: string; keys: string[]; args: Array<string | number> }[] = []
    const store: GuestUploadRedisStore = {
      eval: (script, keys, args = []) => {
        calls.push({ script, keys, args })
        return Promise.resolve(1)
      },
    }
    const errors: unknown[] = []
    const budget = createRedisGuestUploadBudget(store, {
      clock: () => GUEST_UPLOAD_WINDOW_MS + 500,
      onStoreError: (error) => errors.push(error),
    })

    const reservation = await budget.consume(`203.0.113.9`, { id: `id-1`, size: 250 }, BUDGET)
    expect(reservation).not.toBeNull()
    await reservation!.release()

    expect(errors).toEqual([])
    expect(calls).toEqual([
      {
        script: GUEST_UPLOAD_CONSUME_SCRIPT,
        keys: [`ratelimit-guest-upload:203.0.113.9`],
        args: [500, GUEST_UPLOAD_WINDOW_MS + 500, GUEST_UPLOAD_WINDOW_MS, 2, 1000, `id-1:250`, 250],
      },
      {
        script: GUEST_UPLOAD_RELEASE_SCRIPT,
        keys: [`ratelimit-guest-upload:203.0.113.9`],
        args: [`id-1:250`],
      },
    ])
  })

  it(`returns null when the script refuses the upload`, async () => {
    const store: GuestUploadRedisStore = { eval: () => Promise.resolve(0) }
    const budget = createRedisGuestUploadBudget(store, {
      clock: () => 10_000,
      onStoreError: () => {},
    })
    expect(await budget.consume(`203.0.113.9`, { id: `id-1`, size: 250 }, BUDGET)).toBeNull()
  })

  it(`fails open and logs the error when Valkey fails on consume or release`, async () => {
    const boom = new Error(`valkey down`)
    const errors: unknown[] = []
    const failingConsume = createRedisGuestUploadBudget(
      { eval: () => Promise.reject(boom) },
      { onStoreError: (error) => errors.push(error) },
    )
    const allowed = await failingConsume.consume(`203.0.113.9`, { id: `id-1`, size: 250 }, BUDGET)
    expect(allowed).not.toBeNull()
    expect(errors).toEqual([boom])

    let call = 0
    const failingRelease = createRedisGuestUploadBudget(
      {
        eval: () => (++call === 1 ? Promise.resolve(1) : Promise.reject(boom)),
      },
      { onStoreError: (error) => errors.push(error) },
    )
    const held = await failingRelease.consume(`203.0.113.9`, { id: `id-2`, size: 250 }, BUDGET)
    await held!.release()
    expect(errors).toEqual([boom, boom])
  })

  it(`fails open and logs when the store returns an unexpected reply`, async () => {
    const errors: unknown[] = []
    const budget = createRedisGuestUploadBudget(
      { eval: () => Promise.resolve(`OK`) },
      { onStoreError: (error) => errors.push(error) },
    )
    const allowed = await budget.consume(`203.0.113.9`, { id: `id-1`, size: 250 }, BUDGET)
    expect(allowed).not.toBeNull()
    expect(errors).toHaveLength(1)
    expect(errors[0]).toBeInstanceOf(TypeError)
  })
})
