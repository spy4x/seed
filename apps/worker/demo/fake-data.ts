import { BillingStatus } from "@domain/billing"
import { GroupRole } from "@domain/groups"
import {
  DEVICES,
  FIRST_GROUP_NAMES,
  PERSONAL_NOTES,
  SENT_ISSUES,
  SMALL_THEMES,
  THEMES,
  VIDEO_NAMESAKES,
  VIDEO_PERSON,
  VIDEO_PERSON_DEVICES,
} from "./fake-content.ts"
import {
  addressOf,
  DAY,
  dayWeight,
  FAKE_COUNTS,
  type FakeDemoData,
  type FakeGroup,
  fakeIp,
  type FakeOperatorAction,
  type FakeSubscription,
  type FakeUser,
  HOUR,
  minuteOf,
  randomTools,
  recentDay,
  type Tools,
  uniquePerson,
  VIDEO_PERSON_INDEX,
} from "./fake-types.ts"
import { fakeGroup, groupPeople, withImportedNotes } from "./fake-groups.ts"
import { fakeCohortGroups } from "./fake-cohorts.ts"

export {
  DAY,
  FAKE_COUNTS,
  type FakeDemoData,
  type FakeGroup,
  type FakeMember,
  type FakeNote,
  type FakeOperatorAction,
  type FakeProvider,
  type FakeSubscription,
  type FakeUser,
  HOUR,
  VIDEO_PERSON_INDEX,
} from "./fake-types.ts"
export {
  DEMO_TIME_ZONES,
  demoTimeZone,
  fakeWorkspace,
  IMPORTED_NOTES,
  withStandIns,
} from "./fake-groups.ts"

/**
 * The fake data of the public demo and the development seed (docs/demo.md): people with months of
 * sign-ins on their own devices, groups with members, tags, notes and invitations written by
 * several people over weeks (`fake-groups.ts`), the groups' subscriptions, the newsletter, and
 * what an operator did. Pure and deterministic: one `seed` and `now` always give the same data, so
 * a test can pin it and each night can use a new seed. Every time is in minutes before `now`
 * (`…Ago`) or after it (`…In`). Every address is on `example.com` and every IP address in a range
 * reserved for documentation, so nothing reaches a real person or machine.
 */

/** How recent the people are who start {@link SMALL_THEMES} groups, in days. */
const SMALL_GROUPS_DAYS = 12

/** The order subscriptions are handed out in, oldest group first. */
const PLAN_ROTA: readonly (`active` | `canceled` | `ending` | `past_due` | `trial`)[] = [
  `active`,
  `active`,
  `canceled`,
  `ending`,
  `active`,
  `past_due`,
  `active`,
  `active`,
  `trial`,
  `trial`,
]

/** The place in {@link PLAN_ROTA} of the `active` group that started paying this week. */
const NEW_PAYER_RANK = 7

/** How often each kind of person signs in, per day: the share and the chance a day. */
const HABITS = [
  { share: 0.25, perDay: 0.75, days: Infinity },
  { share: 0.4, perDay: 0.3, days: Infinity },
  { share: 0.25, perDay: 0.1, days: Infinity },
  // Tried it for a week or two and stopped.
  { share: 0.1, perDay: 0.5, days: 12 },
]

/** One person's sign-ins, from the day after `joinedAgo` until now, at most 75 days back. */
function signInsOf(
  tools: Tools,
  now: Date,
  joinedAgo: number,
  deviceCount: number,
): FakeUser["signIns"] {
  let roll = tools.random()
  const habit = HABITS.find((h) => (roll -= h.share) < 0) ?? HABITS[1]
  const joinDay = Math.floor(joinedAgo / DAY)
  const out: FakeUser["signIns"] = []
  for (let day = Math.min(joinDay - 1, 75); day >= 0; day--) {
    if (joinDay - day > habit.days) break
    if (!tools.chance(habit.perDay * dayWeight(now, day))) continue
    // The first device is the one they use most.
    const device = tools.chance(0.6) ? 0 : tools.int(0, deviceCount - 1)
    out.push({ ago: minuteOf(tools, day), device })
  }
  return out
}

/** The sessions still open: one per device used in the last two weeks, at most two. */
function sessionsOf(tools: Tools, signIns: FakeUser["signIns"]): FakeUser["sessions"] {
  const latest = new Map<number, number>()
  for (const signIn of signIns) {
    if (signIn.ago > 14 * DAY) continue
    latest.set(signIn.device, Math.min(latest.get(signIn.device) ?? Infinity, signIn.ago))
  }
  return [...latest].sort((a, b) => a[1] - b[1]).slice(0, 2).map(([device, createdAgo]) => ({
    device,
    createdAgo,
    // Last used within a day of opening it: the next sign-in opens a new one.
    lastUsedAgo: tools.int(Math.max(Math.min(5, createdAgo), createdAgo - DAY), createdAgo),
  }))
}

/** The video person's address. */
const VIDEO_PERSON_EMAIL = `claire.hartley@example.com`

/** The indexes in `users` of the people who share the video person's surname. */
const VIDEO_NAMESAKE_INDEXES: readonly number[] = [2, 3]

/**
 * The fake people's names and addresses, drawn before anything else from `tools`, so they depend
 * on the seed alone: the sample groups find people by address at any time of the day. Exactly
 * three carry the video person's surname, which no pool has, so the video's search finds three.
 */
function drawPeople(tools: Tools): { firstName: string; lastName: string; email: string }[] {
  const names = new Set<string>([`${VIDEO_PERSON.firstName} ${VIDEO_PERSON.lastName}`])
  const addresses = new Set<string>([VIDEO_PERSON_EMAIL])
  return Array.from({ length: FAKE_COUNTS.users }, (_, i) => {
    if (i === VIDEO_PERSON_INDEX) return { ...VIDEO_PERSON, email: VIDEO_PERSON_EMAIL }
    const namesake = VIDEO_NAMESAKE_INDEXES.indexOf(i)
    if (namesake < 0) return uniquePerson(tools, names, addresses)
    const firstName = VIDEO_NAMESAKES[namesake]
    const lastName = VIDEO_PERSON.lastName
    const email = addressOf(tools, firstName, lastName)
    names.add(`${firstName} ${lastName}`)
    addresses.add(email)
    return { firstName, lastName, email }
  })
}

/**
 * The fake people's names and addresses for `seed`, the same as those of
 * {@link fakeDemoData} at any `now`.
 */
export function fakePeople(seed: number): { firstName: string; lastName: string; email: string }[] {
  return drawPeople(randomTools(seed))
}

/** The fake people: sign-up times on a growing curve, devices, habits and a few special cases. */
function fakeUsers(tools: Tools, now: Date): FakeUser[] {
  const users = drawPeople(tools).map((person, i): FakeUser => {
    const video = i === VIDEO_PERSON_INDEX
    // Three in ten joined before the dashboard's window, the rest on a curve that grows to now.
    const joinedAgo = video
      ? 47 * DAY + 9 * HOUR
      : tools.chance(0.3)
      ? minuteOf(tools, tools.int(61, 240))
      : minuteOf(tools, recentDay(tools, now, 60))
    const deviceIndexes = video
      ? [...VIDEO_PERSON_DEVICES]
      : tools.sample(DEVICES.map((_, n) => n), tools.int(1, 3))
    const devices = deviceIndexes.map((n) => ({ userAgent: DEVICES[n], ip: fakeIp(tools) }))
    const signIns = signInsOf(tools, now, joinedAgo, devices.length)
    return {
      ...person,
      joinedAgo,
      verified: true,
      provider: null,
      providerAgo: 0,
      secondFactor: false,
      blockedAgo: null,
      profileUpdatedAgo: tools.chance(0.2) ? tools.between(joinedAgo - 30, 60) : null,
      firstGroupName: tools.chance(0.4) ? tools.pick(FIRST_GROUP_NAMES) : null,
      ownNotes: [],
      devices,
      signIns,
      sessions: sessionsOf(tools, signIns),
      passkey: null,
    }
  })
  const claire = users[VIDEO_PERSON_INDEX]
  // The video ends her two sessions: one on each of her browsers, both used today.
  claire.signIns = [
    ...claire.signIns.filter((s) => s.ago > 3 * DAY),
    { ago: 2 * DAY + 4 * HOUR, device: 0 },
    { ago: 6 * HOUR, device: 1 },
  ]
  claire.sessions = [
    { device: 0, createdAgo: 2 * DAY + 4 * HOUR, lastUsedAgo: 3 * HOUR },
    { device: 1, createdAgo: 6 * HOUR, lastUsedAgo: 40 },
  ]
  claire.profileUpdatedAgo = null

  const others = users.map((_, i) => i).filter((i) => i !== VIDEO_PERSON_INDEX)
  const recent = others.filter((i) => users[i].joinedAgo < 12 * DAY)
  for (const i of tools.sample(recent, 4)) {
    Object.assign(users[i], {
      verified: false,
      signIns: [],
      sessions: [],
      profileUpdatedAgo: null,
      firstGroupName: null,
    })
  }
  const verified = others.filter((i) => users[i].verified)
  const busy = verified.filter((i) => users[i].signIns.length >= 4)
  for (const i of tools.sample(busy, 2)) {
    const user = users[i]
    const blockedAgo = tools.between(user.signIns[Math.floor(user.signIns.length / 2)].ago, 2 * DAY)
    user.blockedAgo = blockedAgo
    user.signIns = user.signIns.filter((signIn) => signIn.ago > blockedAgo)
    user.sessions = []
  }
  const open = verified.filter((i) => users[i].blockedAgo === null)
  for (const [n, i] of tools.sample(open, 15).entries()) {
    const user = users[i]
    user.provider = n < 10 ? `oauth:google` : `oauth:github`
    // Half signed up with it, half linked it later.
    user.providerAgo = tools.chance(0.5) ? user.joinedAgo : tools.between(user.joinedAgo - 60, 60)
  }
  for (const i of tools.sample(open, 8)) users[i].secondFactor = true
  // About half keep a few notes of their own, written over the time since they joined.
  for (const user of users) {
    if (!user.verified || !tools.chance(0.55)) continue
    user.ownNotes = tools.sample(PERSONAL_NOTES, tools.int(1, 4))
      // Most right after they joined, fewer as time goes on.
      .map((note) => ({ ...note, ago: Math.max(0, tools.between(user.joinedAgo - 30, 20, true)) }))
      .sort((a, b) => b.ago - a.ago)
  }
  return users
}

/** Subscriptions for the oldest groups, in the order of {@link PLAN_ROTA}. */
function fakeSubscriptions(tools: Tools, groups: readonly FakeGroup[]): FakeSubscription[] {
  const { int } = tools
  const MONTH = 30 * DAY
  const byAge = groups.map((_, i) => i).sort((a, b) => groups[b].createdAgo - groups[a].createdAgo)
  return PLAN_ROTA.map((kind, rank): FakeSubscription => {
    const group = byAge[rank]
    const { createdAgo, members } = groups[group]
    const seats = members.length + 1
    if (kind === `trial`) {
      const since = Math.max(HOUR, Math.min(createdAgo - HOUR, int(3, 12) * DAY + int(0, DAY)))
      return {
        group,
        status: BillingStatus.Trialing,
        seats,
        customerSinceAgo: since,
        periodEndIn: 14 * DAY - since,
        trialEndIn: 14 * DAY - since,
        pastDueSinceAgo: null,
        cancelAtPeriodEnd: false,
        everActive: false,
        paymentsAgo: [],
      }
    }
    // One group upgraded this week and one cancelled this week, so the dashboard's Retention
    // section shows new paying and cancelled groups.
    const since = rank === NEW_PAYER_RANK
      ? int(2, 6) * DAY
      : Math.max(2 * DAY, createdAgo - int(1, 10) * DAY)
    const endedAgo = kind === `canceled` ? int(3, 6) * DAY : 0
    const paymentsAgo: number[] = []
    for (let at = since; at > endedAgo; at -= MONTH) paymentsAgo.push(at)
    const nextIn = MONTH - (since % MONTH)
    const pastDueSinceAgo = kind === `past_due` ? 3 * DAY + int(0, 10 * HOUR) : null
    if (pastDueSinceAgo !== null) {
      // The renewal failed: the period moved on, but its payment never came.
      while (paymentsAgo.length > 1 && paymentsAgo[paymentsAgo.length - 1] < pastDueSinceAgo) {
        paymentsAgo.pop()
      }
    }
    return {
      group,
      status: {
        active: BillingStatus.Active,
        ending: BillingStatus.Active,
        canceled: BillingStatus.Canceled,
        past_due: BillingStatus.PastDue,
      }[kind],
      seats,
      customerSinceAgo: since,
      periodEndIn: kind === `canceled`
        ? -endedAgo
        : pastDueSinceAgo !== null
        ? MONTH - pastDueSinceAgo
        : nextIn,
      trialEndIn: null,
      pastDueSinceAgo,
      cancelAtPeriodEnd: kind === `ending`,
      everActive: true,
      paymentsAgo,
    }
  })
}

/** The newsletter: members and readers joining over four months, sends, a few who left. */
function fakeNewsletter(
  tools: Tools,
  now: Date,
  users: readonly FakeUser[],
  taken: Set<string>,
): Pick<FakeDemoData, `subscribers` | `unsubscribed` | `issues`> {
  const { int, chance, pick, sample, between } = tools
  const issues = SENT_ISSUES.map((sent, n) => ({
    issue: sent.issue,
    subject: sent.subject,
    sentAgo: sent.daysAgo * DAY + int(0, 5 * HOUR),
    failed: n === 1 ? 1 : 0,
  }))
  const readerDay = () =>
    chance(0.25) ? Math.max(0, pick(SENT_ISSUES).daysAgo - int(0, 2)) : recentDay(tools, now, 120)
  const members = sample(groupPeople(users).filter((i) => users[i].blockedAgo === null), 28)
  const subscribers = members.map((i) => ({
    email: users[i].email,
    ago: between(users[i].joinedAgo - 10, 30),
  }))
  const names = new Set<string>()
  while (subscribers.length < FAKE_COUNTS.subscribers) {
    subscribers.push({
      email: uniquePerson(tools, names, taken).email,
      ago: minuteOf(tools, readerDay()),
    })
  }
  const unsubscribed = Array.from({ length: 5 }, () => ({
    email: uniquePerson(tools, names, taken).email,
    ago: minuteOf(tools, Math.max(0, pick(SENT_ISSUES).daysAgo - int(0, 3))),
  }))
  return { subscribers, unsubscribed, issues }
}

/** What the operator did: blocked people, a reset, a refund, time given, two exports. */
function fakeOperator(
  tools: Tools,
  now: Date,
  users: readonly FakeUser[],
  subscriptions: readonly FakeSubscription[],
): FakeDemoData["operator"] {
  const { int, sample } = tools
  const signIns: number[] = []
  for (let day = 60; day >= 0; day--) {
    if (dayWeight(now, day) === 1 || tools.chance(0.2)) signIns.push(minuteOf(tools, day))
  }
  const actions: FakeOperatorAction[] = users.flatMap((user, i) =>
    user.blockedAgo === null ? [] : [{ kind: `blocked` as const, user: i, ago: user.blockedAgo }]
  )
  const open = groupPeople(users).filter((i) => users[i].blockedAgo === null)
  const [reset, ended] = sample(open, 2)
  actions.push({ kind: `password-reset`, user: reset, ago: int(1, 6) * DAY + int(0, DAY) })
  actions.push({ kind: `sessions-ended`, user: ended, ago: int(5, 15) * DAY + int(0, DAY) })
  const refunded = subscriptions.findIndex((s) => s.status === BillingStatus.Active)
  const lastPayment = subscriptions[refunded].paymentsAgo.at(-1)!
  actions.push({
    kind: `refund`,
    subscription: refunded,
    ago: Math.max(30, lastPayment - int(2 * HOUR, 2 * DAY)),
    note: `Charged twice after a card retry; refunded the second payment.`,
  })
  const trial = subscriptions.findLastIndex((s) => s.status === BillingStatus.Trialing)
  actions.push({
    kind: `time-given`,
    subscription: trial,
    ago: Math.min(subscriptions[trial].customerSinceAgo - 30, int(1, 3) * DAY),
    note: `An extra week while they move their notes over from a shared drive.`,
  })
  actions.push({ kind: `users-exported`, ago: int(3, 9) * DAY + int(0, DAY) })
  actions.push({ kind: `subscribers-exported`, ago: int(10, 25) * DAY + int(0, DAY) })
  // No random draw here, so the data drawn after it stays the same for a seed.
  const lapsed = subscriptions.findIndex((s) => s.status === BillingStatus.Canceled)
  if (lapsed >= 0) {
    actions.push({
      kind: `plan-given`,
      subscription: lapsed,
      ago: Math.min(-subscriptions[lapsed].periodEndIn - HOUR, 2 * DAY),
      endsIn: 60 * DAY,
      note: `A partner school: Pro free for the spring term.`,
    })
  }
  return { joinedAgo: 210 * DAY, signIns, actions }
}

/**
 * Builds the demo's population from `seed`, with every time counted back from `now`: the fake
 * people, one group of theirs per theme, the subscriptions, the newsletter and what an operator
 * did. The same seed and `now` always give the same data; the names depend on `seed` alone.
 */
export function fakeDemoData(seed: number, now: Date): FakeDemoData {
  const tools = randomTools(seed)
  const users = fakeUsers(tools, now)
  const people = groupPeople(users)
  const taken = new Set(users.map((user) => user.email))
  const groups = THEMES.map((theme) =>
    fakeGroup(
      tools,
      theme,
      people,
      (i) => users[i].joinedAgo,
      tools.int(25, 220) * DAY,
      null,
      taken,
    )
  )
  const subscriptions = fakeSubscriptions(tools, groups)
  // Recent sign-ups start small groups of their own, so the newest groups are shared ones too.
  const recent = people.filter((i) => users[i].joinedAgo < SMALL_GROUPS_DAYS * DAY)
  const small = SMALL_THEMES.map((theme) =>
    fakeGroup(
      tools,
      theme,
      recent,
      (i) => users[i].joinedAgo,
      SMALL_GROUPS_DAYS * DAY,
      null,
      taken,
    )
  )
  // The video's person edits in one of them, so her page shows a shared group.
  const shared = small[0]
  shared.members.push({
    member: VIDEO_PERSON_INDEX,
    role: GroupRole.EDITOR,
    joinedAgo: tools.between(
      Math.min(shared.createdAgo - 5, users[VIDEO_PERSON_INDEX].joinedAgo),
      30,
      true,
    ),
  })
  // A writer of the first group brought a few notes in from a CSV file, as one saved import.
  groups[0] = withImportedNotes(groups[0])
  // The newest small group came from an export file: its owner moved it over from elsewhere.
  small[small.length - 1].imported = true
  const newsletter = fakeNewsletter(tools, now, users, taken)
  const operator = fakeOperator(tools, now, users, subscriptions)
  addPasskeys(randomTools(seed + PASSKEY_SEED_OFFSET), users)
  const themed = [...groups, ...small]
  const extra = fakeCohortGroups(seed, now, users, themed)
  return { users, groups: [...themed, ...extra], subscriptions, ...newsletter, operator }
}

/** Passkeys draw from a stream of their own, so adding them moved no other fake row. */
const PASSKEY_SEED_OFFSET = 222

/** How many fake people have a passkey. */
export const FAKE_PASSKEYS = 12

/**
 * Gives {@link FAKE_PASSKEYS} confirmed, unblocked people a passkey on one of their devices, added
 * after they joined; most used it since.
 */
function addPasskeys(tools: Tools, users: FakeUser[]): void {
  // Joined two days ago or more, so the passkey came later.
  const open = users.flatMap((user, i) =>
    user.verified && user.blockedAgo === null && user.joinedAgo > 2 * DAY ? [i] : []
  )
  for (const i of tools.sample(open, FAKE_PASSKEYS)) {
    const user = users[i]
    const addedAgo = tools.between(user.joinedAgo - 30, 60)
    user.passkey = {
      device: tools.int(0, user.devices.length - 1),
      addedAgo,
      lastUsedAgo: tools.chance(0.75) ? tools.between(addedAgo - 10, 5) : null,
    }
  }
}
