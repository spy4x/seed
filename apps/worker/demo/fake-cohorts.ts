import { startOfWeek } from "@spy4x/time/date"
import { GroupRole } from "@domain/groups"
import { ADMIN_COHORT_COUNT, ADMIN_COHORT_WEEKS } from "@domain/identity"
import { COHORT_CITIES, COHORT_WEEKLY_NOTES, SMALL_THEMES } from "./fake-content.ts"
import { demoTimeZone, groupPeople } from "./fake-groups.ts"
import { DAY, type FakeGroup, type FakeUser, HOUR, randomTools } from "./fake-types.ts"

/**
 * Extra groups for the public demo, so that every row of the admin dashboard's Retention table
 * falls from one week to the next (docs/demo.md).
 */

const WEEK = 7 * DAY

/** These groups draw from a stream of their own, so adding them moved no other fake row. */
const COHORT_SEED_OFFSET = 1469

/** The small groups' themes that read well after a city's name. */
const UNFIT_THEMES = [
  `Flat 4B`,
  `Garden plot 12`,
  `Hiking Patagonia`,
  `Kids' school`,
  `Wedding guests`,
]

/** When a group was made and when anybody acted in it, in minutes before now. */
interface Activity {
  createdAgo: number
  actsAgo: number[]
}

/** Every person's first group and every group of `groups`, as the dashboard would count them. */
function activityOf(users: readonly FakeUser[], groups: readonly FakeGroup[]): Activity[] {
  return [
    ...users.map((user) => ({
      createdAgo: user.joinedAgo,
      actsAgo: user.ownNotes.map((note) => note.ago),
    })),
    ...groups.map((group) => ({
      createdAgo: group.createdAgo,
      actsAgo: [
        ...group.members.map((member) => member.joinedAgo),
        ...group.promotions.map((promotion) => promotion.ago),
        ...group.tags.map((tag) => tag.createdAgo),
        ...group.notes.map((note) => note.createdAgo),
        ...group.invitations.map((invitation) => invitation.createdAgo),
      ],
    })),
  ]
}

/**
 * For each sign-up week the dashboard shows, the groups to add to `groups` and the people's first
 * groups, so that fewer of the week's groups are active in each later week it has a number for.
 * A week that ends within a day of `now` counts too: the demo is seeded at night and read the day
 * after. Deterministic for one `seed` and `now`.
 */
export function fakeCohortGroups(
  seed: number,
  now: Date,
  users: readonly FakeUser[],
  groups: readonly FakeGroup[],
): FakeGroup[] {
  const tools = randomTools(seed + COHORT_SEED_OFFSET)
  const { int, pick, chance, sample } = tools
  const monday = Date.parse(startOfWeek(now.toISOString().slice(0, 10)))
  const existing = activityOf(users, groups)
  const people = groupPeople(users).filter((i) => users[i].blockedAgo === null)
  const themes = SMALL_THEMES.filter((theme) => !UNFIT_THEMES.includes(theme.name))
  const named = COHORT_CITIES.flatMap((city) => themes.map((theme) => ({ city, theme })))
  const names = sample(named, named.length)
  const added: FakeGroup[] = []

  for (let back = 0; back < ADMIN_COHORT_COUNT; back++) {
    // Minutes since the sign-up week began: week `w` of it is (start - (w+1)W, start - wW].
    const start = Math.floor((now.getTime() - monday) / 60_000) + back * WEEK
    const inWeek = (ago: number, w: number) =>
      ago > start - (w + 1) * WEEK && ago <= start - w * WEEK
    const planned = ADMIN_COHORT_WEEKS.filter((w) => start - (w + 1) * WEEK >= -DAY)
    if (planned.length === 0) continue
    const cohort = existing.filter((group) => inWeek(group.createdAgo, 0))
    const active = planned.map((w) =>
      cohort.filter((group) => group.actsAgo.some((ago) => inWeek(ago, w))).length
    )
    // How many of the added groups are still active in each planned week, from the last one back.
    const stay = [int(1, 2)]
    for (let i = planned.length - 2; i >= 0; i--) {
      stay.unshift(Math.max(stay[0], active[i + 1] + stay[0] + 1 - active[i]))
    }
    const extra = Math.max(stay[0] + 1, 6 - cohort.length)

    for (let n = 0; n < extra; n++) {
      // Early enough in the sign-up week for the joins, the tag and the first note to fit in it.
      const createdAgo = int(start - WEEK + 4 * HOUR, start)
      const [owner, ...others] = sample(
        people.filter((i) => users[i].joinedAgo > createdAgo),
        int(2, 4),
      )
      const members = others.map((member) => ({
        member,
        role: GroupRole.EDITOR,
        joinedAgo: createdAgo - int(5, 120),
      }))
      const { city, theme } = names.pop()!
      const name = `${city} ${theme.name.toLowerCase()}`
      const tag = theme.tags[0]
      const tagAgo = createdAgo - int(121, 150)
      const notes: FakeGroup["notes"] = [{
        ...pick(theme.notes),
        tags: [tag.name],
        author: owner,
        createdAgo: createdAgo - int(151, 200),
        edit: null,
      }]
      const stayed = stay.filter((count) => n < count).length
      const last = stayed === planned.length ? Math.floor(start / WEEK) : planned[stayed - 1] ?? 0
      for (let w = 1; w <= last; w++) {
        const writtenAgo = () => int(Math.max(0, start - (w + 1) * WEEK + 1), start - w * WEEK)
        const note = (author: number) => ({
          ...pick(COHORT_WEEKLY_NOTES),
          tags: [],
          author,
          createdAgo: writtenAgo(),
          edit: null,
        })
        notes.push(note(owner))
        if (chance(0.5)) notes.push(note(pick(others)))
      }
      added.push({
        name,
        timeZone: demoTimeZone(name),
        owner,
        createdAgo,
        members,
        tags: [{ ...tag, author: owner, createdAgo: tagAgo }],
        notes: notes.sort((a, b) => b.createdAgo - a.createdAgo),
        invitations: [],
        promotions: [],
      })
    }
  }
  return added
}
