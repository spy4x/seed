import type { AttachmentUploadBudget } from "@domain/attachments"

/** The sliding window of the shared guest hourly upload budget: one hour. */
export const GUEST_UPLOAD_WINDOW_MS = 60 * 60_000

/** The part of `RedisKvStore` the guest upload budget needs. A fake satisfies it in tests. */
export interface GuestUploadRedisStore {
  /** Runs a Lua `script` with `keys` and `args` and answers its reply. */
  eval(script: string, keys: string[], args?: Array<string | number>): Promise<unknown>
}

/** A reservation consumed from a client address's shared guest hourly upload budget. */
export interface GuestBudgetReservation {
  /** Releases this reservation best-effort, for example when the ledger insert fails afterward. */
  release(): Promise<void>
}

/**
 * Shared hourly upload budget for all guests of one client address (`signUpClient`).
 * Reserves one upload of `entry.size` bytes atomically against `budget.files` and `budget.bytes`
 * over a one-hour sliding window. Returns `null` when refused.
 */
export interface GuestClientUploadBudget {
  consume(
    client: string,
    entry: { id: string; size: number },
    budget: AttachmentUploadBudget,
  ): Promise<GuestBudgetReservation | null>
}

/** Options for {@link createRedisGuestUploadBudget}. */
export interface RedisGuestUploadBudgetOptions {
  /** Told each time a store failure is let pass (fail-open) or a release fails. */
  onStoreError: (error: unknown) => void
  /** Injected by tests. Returns the current time in milliseconds. */
  clock?: () => number
}

/**
 * Prune expired entries, sum remaining files and bytes (excluding the same member on retry),
 * and record `<id>:<size>` with score `now` only when both hourly caps still fit.
 * ARGV: cutoff, now, windowMs, maxFiles, maxBytes, member, size.
 */
export const GUEST_UPLOAD_CONSUME_SCRIPT = `
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
local members = redis.call('ZRANGE', KEYS[1], 0, -1)
local count = #members
local bytes = 0
local exists = false
for i = 1, count do
  local m = members[i]
  if m == ARGV[6] then
    exists = true
  else
    local sizeStr = string.match(m, ':(%d+)$')
    if sizeStr then
      bytes = bytes + (tonumber(sizeStr) or 0)
    end
  end
end
if exists then
  count = count - 1
end
local size = tonumber(ARGV[7])
if count + 1 > tonumber(ARGV[4]) or bytes + size > tonumber(ARGV[5]) then
  return 0
end
redis.call('ZADD', KEYS[1], ARGV[2], ARGV[6])
local newest = tonumber(redis.call('ZRANGE', KEYS[1], -1, -1, 'WITHSCORES')[2])
local ttl = tonumber(ARGV[3]) + math.max(0, newest - tonumber(ARGV[2]))
redis.call('PEXPIRE', KEYS[1], math.ceil(ttl))
return 1
`

/** Removes one reserved member `<id>:<size>` from the address's sorted set. */
export const GUEST_UPLOAD_RELEASE_SCRIPT = `return redis.call('ZREM', KEYS[1], ARGV[1])`

function finite(name: string, value: number): void {
  if (!Number.isFinite(value)) throw new RangeError(`${name} must be a finite number, got ${value}`)
}

const NOOP_RESERVATION: GuestBudgetReservation = {
  release: () => Promise.resolve(),
}

/**
 * Atomic Valkey/Redis guest upload budget shared across API instances. Fails open on store errors
 * so a Valkey outage does not block uploads, matching `operation-rate-limits.ts`.
 */
export function createRedisGuestUploadBudget(
  store: GuestUploadRedisStore,
  options: RedisGuestUploadBudgetOptions,
): GuestClientUploadBudget {
  const keyPrefix = `ratelimit-guest-upload`
  const clock = options.clock ?? Date.now
  const windowMs = GUEST_UPLOAD_WINDOW_MS
  const { onStoreError } = options

  return {
    async consume(client, entry, budget) {
      const now = clock()
      finite(`now`, now)
      finite(`windowMs`, windowMs)
      finite(`size`, entry.size)
      finite(`budget.files`, budget.files)
      finite(`budget.bytes`, budget.bytes)
      const key = `${keyPrefix}:${client}`
      const member = `${entry.id}:${Math.floor(entry.size)}`
      try {
        const reply = await store.eval(GUEST_UPLOAD_CONSUME_SCRIPT, [key], [
          now - windowMs,
          now,
          Math.ceil(windowMs),
          Math.floor(budget.files),
          Math.floor(budget.bytes),
          member,
          Math.floor(entry.size),
        ])
        if (reply !== 0 && reply !== 1) {
          throw new TypeError(`unexpected guest upload budget reply: ${JSON.stringify(reply)}`)
        }
        if (reply === 0) return null
        return {
          release: async () => {
            try {
              await store.eval(GUEST_UPLOAD_RELEASE_SCRIPT, [key], [member])
            } catch (error) {
              onStoreError(error)
            }
          },
        }
      } catch (error) {
        onStoreError(error)
        return NOOP_RESERVATION
      }
    },
  }
}

/** In-memory guest upload budget with the same sliding-window rules, for tests. */
export function createMemoryGuestUploadBudget(
  options: { clock?: () => number } = {},
): GuestClientUploadBudget {
  const clock = options.clock ?? Date.now
  const windowMs = GUEST_UPLOAD_WINDOW_MS
  const buckets = new Map<string, Map<string, { at: number; size: number }>>()

  return {
    async consume(client, entry, budget) {
      const now = clock()
      finite(`now`, now)
      finite(`windowMs`, windowMs)
      finite(`size`, entry.size)
      finite(`budget.files`, budget.files)
      finite(`budget.bytes`, budget.bytes)
      const cutoff = now - windowMs
      let bucket = buckets.get(client)
      if (!bucket) {
        bucket = new Map()
        buckets.set(client, bucket)
      }
      for (const [id, recorded] of bucket) {
        if (recorded.at <= cutoff) bucket.delete(id)
      }
      let count = 0
      let bytes = 0
      for (const [id, recorded] of bucket) {
        if (id === entry.id) continue
        count++
        bytes += recorded.size
      }
      if (
        count + 1 > Math.floor(budget.files) ||
        bytes + Math.floor(entry.size) > Math.floor(budget.bytes)
      ) {
        if (bucket.size === 0) buckets.delete(client)
        return null
      }
      bucket.set(entry.id, { at: now, size: Math.floor(entry.size) })
      return {
        release: async () => {
          const current = buckets.get(client)
          if (!current) return
          current.delete(entry.id)
          if (current.size === 0) buckets.delete(client)
        },
      }
    },
  }
}
