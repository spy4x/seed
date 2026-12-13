import { seededRandom } from "@spy4x/platform/universal/statistics"
import type { BillingStatus } from "@domain/billing"
import type { GroupRole } from "@domain/groups"
import type { TagColor } from "@domain/tags"
import { NAME_POOLS } from "./fake-content.ts"

/**
 * Shared types, constants and seeded random helpers for the demo's fake data (`fake-data.ts` and
 * `fake-groups.ts`).
 */

/** Minutes in an hour and in a day: every time here is counted in minutes. */
export const HOUR = 60
export const DAY = 24 * HOUR

/** How much the demo holds. */
export const FAKE_COUNTS = { users: 140, subscribers: 90 } as const

/** The index of the video's person in `users`; the first person stays the day's marker. */
export const VIDEO_PERSON_INDEX = 1

/** A way in besides the password, as `auth_keys.method` names it. */
export type FakeProvider = `oauth:google` | `oauth:github`

/** A fake person. Signs up with a random password nobody knows. */
export interface FakeUser {
  email: string
  firstName: string
  lastName: string
  joinedAgo: number
  /** Whether they confirmed their address. One who did not never signed in again. */
  verified: boolean
  /** Google or GitHub, linked `providerAgo` minutes ago; `null` for the password only. */
  provider: FakeProvider | null
  providerAgo: number
  /** An authenticator app as a second factor. */
  secondFactor: boolean
  /** When an operator blocked them, or `null`. */
  blockedAgo: number | null
  /** When they last changed their name, or `null`. */
  profileUpdatedAgo: number | null
  /** What they renamed their first group, "Personal", to, or `null` if they kept the name. */
  firstGroupName: string | null
  /** Notes they keep in their first group, oldest first, each `ago` minutes back. */
  ownNotes: { title: string; body: string; ago: number }[]
  /** The browsers they use: an entry of `DEVICES` and the address it signs in from. */
  devices: { userAgent: string; ip: string }[]
  /** Every sign-in after sign-up, oldest first, by its index in `devices`. */
  signIns: { ago: number; device: number }[]
  /** Sessions still signed in, by their index in `devices`. */
  sessions: { device: number; createdAgo: number; lastUsedAgo: number }[]
  /**
   * A passkey made on one of `devices`, added `addedAgo` minutes ago and last used
   * `lastUsedAgo` minutes ago (`null`: never); `null` for none.
   */
  passkey: { device: number; addedAgo: number; lastUsedAgo: number | null } | null
}

/** Who a fake group's row points at: a fake person by index, or the new account (`you`). */
export type FakeMember = number | `you`

export interface FakeNote {
  title: string
  body: string
  /** Names of the group's tags on the note. */
  tags: string[]
  author: FakeMember
  createdAgo: number
  /** Who last changed it, and when; `null` when nobody did. */
  edit: { by: FakeMember; ago: number } | null
  /** Files on the note, attached by its author when it was written. Only sample groups have any. */
  files?: { name: string; kind: `png` | `pdf` }[]
  /** Its author brought it in from a CSV file, with the group's other such notes (docs/imports.md). */
  fromFile?: boolean
}

export interface FakeGroup {
  name: string
  /** The zone the group's days are cut in: one of `DEMO_TIME_ZONES`, by its name. */
  timeZone: string
  owner: FakeMember
  createdAgo: number
  members: { member: FakeMember; role: GroupRole; joinedAgo: number }[]
  tags: { name: string; color: TagColor; author: FakeMember; createdAgo: number }[]
  notes: FakeNote[]
  /** Pending invitations: tied to an address, or `null` for a link anyone may use. */
  invitations: { email: string | null; role: GroupRole; author: FakeMember; createdAgo: number }[]
  /** Members the owner made admin after they joined as editors. */
  promotions: { member: FakeMember; ago: number }[]
  /** The owner made it from an export file, so the admin panel shows an "Imported" fact. */
  imported?: boolean
}

/** A group's subscription to the paid plan, as the provider's webhooks would have left it. */
export interface FakeSubscription {
  /** The group, by its index in `groups`. */
  group: number
  status: BillingStatus
  seats: number
  customerSinceAgo: number
  /** Minutes until the paid period ends; negative once it has. */
  periodEndIn: number
  trialEndIn: number | null
  pastDueSinceAgo: number | null
  cancelAtPeriodEnd: boolean
  everActive: boolean
  /** Every payment the provider reported, oldest first. */
  paymentsAgo: number[]
}

/** Something an operator did in the admin app. Written only when an operator exists. */
export type FakeOperatorAction =
  | { kind: `blocked` | `password-reset` | `sessions-ended`; user: number; ago: number }
  | { kind: `refund` | `time-given`; subscription: number; ago: number; note: string }
  /** Pro given free to the group of a subscription that ended, until `endsIn` minutes from now. */
  | { kind: `plan-given`; subscription: number; ago: number; endsIn: number; note: string }
  | { kind: `users-exported` | `subscribers-exported`; ago: number }

export interface FakeDemoData {
  users: FakeUser[]
  groups: FakeGroup[]
  subscriptions: FakeSubscription[]
  /** Addresses on the newsletter list, and when each confirmed. */
  subscribers: { email: string; ago: number }[]
  /** Addresses that left the list, and when. */
  unsubscribed: { email: string; ago: number }[]
  /** Issues sent to the list, newest first. */
  issues: { issue: string; subject: string; sentAgo: number; failed: number }[]
  /** The operator's own sign-ins and actions, for the development seed. */
  operator: { joinedAgo: number; signIns: number[]; actions: FakeOperatorAction[] }
}

/** The seeded helpers every builder draws from. */
export function randomTools(seed: number) {
  const random = seededRandom(seed)
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1))
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)]
  const chance = (p: number) => random() < p
  const sample = <T>(items: readonly T[], count: number): T[] => {
    const copy = [...items]
    const out: T[] = []
    while (out.length < count && copy.length > 0) {
      out.push(copy.splice(int(0, copy.length - 1), 1)[0])
    }
    return out
  }
  /**
   * A time between `from` and `to` minutes ago (`from >= to`), nearer `from` with `early`. Never
   * in the future: with `from < 0` it is now, or the row would sort after rows written later.
   */
  const between = (from: number, to: number, early = false) => {
    const share = early ? random() ** 2 : random()
    return Math.max(0, Math.round(from - Math.max(0, from - to) * share))
  }
  return { random, int, pick, chance, sample, between }
}

export type Tools = ReturnType<typeof randomTools>

/** How busy a day is: weekends are quiet, Fridays a little. `now` gives the weekday. */
export function dayWeight(now: Date, daysAgo: number): number {
  const weekday = new Date(now.getTime() - daysAgo * DAY * 60_000).getUTCDay()
  if (weekday === 0 || weekday === 6) return 0.45
  return weekday === 5 ? 0.85 : 1
}

/** A day within the last `days`, more often a recent one and a weekday. */
export function recentDay(tools: Tools, now: Date, days: number): number {
  for (;;) {
    const day = tools.int(0, days - 1)
    const growth = (1 + 4 * (1 - day / days) ** 2) / 5
    if (tools.random() < growth * dayWeight(now, day)) return day
  }
}

/** A minute inside day `day` before now, never in the last ten minutes. */
export function minuteOf(tools: Tools, day: number): number {
  return Math.max(10, day * DAY + tools.int(0, DAY - 1))
}

/** The address a name signs up with: mostly first.last, sometimes shorter. */
export function addressOf(tools: Tools, firstName: string, lastName: string): string {
  const plain = (text: string) => text.normalize(`NFD`).replace(/[^A-Za-z]/g, ``).toLowerCase()
  const first = plain(firstName)
  const last = plain(lastName)
  const style = tools.int(1, 10)
  const local = style <= 7
    ? `${first}.${last}`
    : style <= 9
    ? `${first}${last}`
    : `${first[0]}.${last}`
  return `${local}@example.com`
}

/** A random name from one culture's pool. */
export function randomName(tools: Tools): { firstName: string; lastName: string } {
  const pool = tools.pick(NAME_POOLS)
  return { firstName: tools.pick(pool.first), lastName: tools.pick(pool.last) }
}

/** A name and address that are in neither `names` nor `addresses`; both sets get it. */
export function uniquePerson(
  tools: Tools,
  names: Set<string>,
  addresses: Set<string>,
): { firstName: string; lastName: string; email: string } {
  for (;;) {
    const { firstName, lastName } = randomName(tools)
    const email = addressOf(tools, firstName, lastName)
    const name = `${firstName} ${lastName}`
    if (names.has(name) || addresses.has(email)) continue
    names.add(name)
    addresses.add(email)
    return { firstName, lastName, email }
  }
}

/** An address in a range reserved for documentation (RFC 5737, RFC 3849). */
export function fakeIp(tools: Tools): string {
  if (tools.chance(0.15)) {
    return `2001:db8:${tools.int(1, 0xffff).toString(16)}::${tools.int(1, 255)}`
  }
  const net = tools.pick([`192.0.2`, `198.51.100`, `203.0.113`])
  return `${net}.${tools.int(1, 254)}`
}
