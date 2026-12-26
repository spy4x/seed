/// <reference lib="deno.ns" />
import { expect } from "@std/expect"
import { ADMIN_COHORT_COUNT, ADMIN_COHORT_WEEKS } from "@domain/identity"
import { DAY, type FakeDemoData, fakeDemoData, type FakeGroup } from "./fake-data.ts"
import { SMALL_THEMES, THEMES } from "./fake-content.ts"

const DAY_MS = 24 * 60 * 60_000
const WEEK_MS = 7 * DAY_MS

/**
 * 70 nights from a Tuesday, each with a data seed of its own, and the two moments of a week's edge:
 * a Monday just after midnight and a Sunday just before it.
 */
const NIGHTS = [
  ...Array.from({ length: 70 }, (_, day) => ({
    seed: day + 1,
    now: new Date(Date.parse(`2026-10-20T07:00:00Z`) + day * DAY_MS),
  })),
  { seed: 101, now: new Date(`2026-11-02T00:30:00Z`) },
  { seed: 102, now: new Date(`2026-11-08T23:30:00Z`) },
]

/** The groups `fakeDemoData` holds beyond the themed ones. */
const extraGroups = (data: FakeDemoData): FakeGroup[] =>
  data.groups.slice(THEMES.length + SMALL_THEMES.length)

/** The dashboard's cohort rows at `readAt`, for data seeded at `seededAt`: every first and other group. */
function cohorts(data: FakeDemoData, seededAt: Date, readAt: Date) {
  const time = (ago: number) => seededAt.getTime() - ago * 60_000
  const groups = [
    ...data.users.map((user) => ({
      created: time(user.joinedAgo),
      acts: user.ownNotes.map((note) => time(note.ago)),
    })),
    ...data.groups.map((group) => ({
      created: time(group.createdAgo),
      acts: [
        ...group.members.map((member) => member.joinedAgo),
        ...group.promotions.map((promotion) => promotion.ago),
        ...group.tags.map((tag) => tag.createdAgo),
        ...group.notes.map((note) => note.createdAgo),
        ...group.invitations.map((invitation) => invitation.createdAgo),
      ].map(time),
    })),
  ]
  const day = Date.UTC(readAt.getUTCFullYear(), readAt.getUTCMonth(), readAt.getUTCDate())
  const thisMonday = day - ((new Date(day).getUTCDay() + 6) % 7) * DAY_MS
  return Array.from({ length: ADMIN_COHORT_COUNT }, (_, i) => {
    const start = thisMonday - i * WEEK_MS
    const mine = groups.filter((g) => g.created >= start && g.created < start + WEEK_MS)
    const active = ADMIN_COHORT_WEEKS.filter((w) => start + (w + 1) * WEEK_MS <= readAt.getTime())
      .map((w) =>
        mine.filter((g) =>
          g.acts.some((at) => at >= start + w * WEEK_MS && at < start + (w + 1) * WEEK_MS)
        ).length
      )
    return { weekOf: new Date(start).toISOString().slice(0, 10), groups: mine.length, active }
  })
}

Deno.test("every night's cohorts fall week by week, at the seed and a day later", () => {
  for (const { seed, now } of NIGHTS) {
    const data = fakeDemoData(seed, now)
    for (const readAt of [now, new Date(now.getTime() + DAY_MS)]) {
      const wrong = cohorts(data, now, readAt).filter(({ groups, active }) =>
        active.length > 0 &&
        (groups < 6 || active.at(-1) === 0 ||
          active.some((count, i) => count >= (active[i - 1] ?? groups)))
      )
      expect({ now, readAt, wrong }).toEqual({ now, readAt, wrong: [] })
    }
  }
})

Deno.test("the extra cohort groups have names of their own and members who joined before them", () => {
  for (const { seed, now } of NIGHTS) {
    const data = fakeDemoData(seed, now)
    const extra = extraGroups(data)
    expect(extra.length).toBeGreaterThan(0)
    const names = data.groups.map((group) => group.name)
    expect(new Set(names).size).toBe(names.length)
    for (const group of extra) {
      const people = [group.owner, ...group.members.map((m) => m.member)] as number[]
      expect(new Set(people).size).toBe(people.length)
      expect(people.length).toBeGreaterThanOrEqual(2)
      for (const i of people) {
        const user = data.users[i]
        expect({ verified: user.verified, blockedAgo: user.blockedAgo })
          .toEqual({ verified: true, blockedAgo: null })
        expect(user.joinedAgo).toBeGreaterThan(group.createdAgo)
      }
      expect(people).not.toContain(1)
      for (const note of group.notes) {
        expect(people).toContain(note.author)
        expect(note.createdAgo).toBeGreaterThanOrEqual(0)
        expect(note.createdAgo).toBeLessThan(group.createdAgo)
      }
      expect(group.createdAgo).toBeLessThan(ADMIN_COHORT_COUNT * 7 * DAY)
    }
  }
})

Deno.test("the extra cohort groups are the same for the same seed and moment", () => {
  const { seed, now } = NIGHTS[5]
  expect(extraGroups(fakeDemoData(seed, now))).toEqual(extraGroups(fakeDemoData(seed, now)))
})

Deno.test("some extra groups still write this week, a few of them with two people writing", () => {
  // Tuesdays: no week the table shows is under way, so only a group that stayed on writes now.
  const writers = NIGHTS.filter(({ now }) => now.getUTCDay() === 2).flatMap(({ seed, now }) =>
    extraGroups(fakeDemoData(seed, now)).map((group) =>
      new Set(group.notes.filter((note) => note.createdAgo <= DAY).map((note) => note.author)).size
    )
  )
  expect(writers).toContain(1)
  expect(writers).toContain(2)
})
