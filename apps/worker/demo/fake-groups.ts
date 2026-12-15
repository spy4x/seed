import { GroupRole } from "@domain/groups"
import { type Theme, THEMES } from "./fake-content.ts"
import {
  DAY,
  FAKE_COUNTS,
  type FakeGroup,
  type FakeMember,
  type FakeNote,
  type FakeUser,
  HOUR,
  randomTools,
  type Tools,
  uniquePerson,
  VIDEO_PERSON_INDEX,
} from "./fake-types.ts"

/**
 * Fake group generation for the public demo and new accounts: themed groups, time zones, stand-ins
 * for accounts that may not exist on a given day, CSV-imported notes and sample workspaces.
 */

/** A new account's sample groups: by theme, the role the account has in it. */
const YOUR_ROLES: readonly [number, GroupRole][] = [
  [0, GroupRole.OWNER],
  [1, GroupRole.EDITOR],
  [3, GroupRole.VIEWER],
]

/** Indexes of the people who may act in groups: not the video's person, address confirmed. */
export function groupPeople(users: readonly FakeUser[]): number[] {
  return users.map((_, i) => i).filter((i) => users[i].verified && i !== VIDEO_PERSON_INDEX)
}

/**
 * One themed group, with members joining over time, tags, notes by several writers, a promotion
 * and pending invitations. `joined` says when a person joined the product (`Infinity` when it does
 * not matter) and `maxAgo` how old the group may be. With `yourRole`, the new account is in it
 * with that role; as the owner, the first fake person becomes an admin, and the content is the
 * fake people's.
 */
export function fakeGroup(
  tools: Tools,
  theme: Theme,
  people: readonly number[],
  joined: (person: number) => number,
  maxAgo: number,
  yourRole: GroupRole | null,
  taken: Set<string>,
): FakeGroup {
  const { int, pick, chance, sample, between } = tools
  const picked = sample(people, int(theme.members[0], theme.members[1]) + 1)
    .sort((a, b) => joined(b) - joined(a))
  const [ownerIndex, ...memberIndexes] = picked
  const createdAgo = Math.max(
    2 * HOUR,
    Math.min(maxAgo, joined(ownerIndex) - int(30, 3 * DAY)),
  )
  const roles = [GroupRole.ADMIN, GroupRole.EDITOR, GroupRole.EDITOR, GroupRole.VIEWER]
  const members: FakeGroup["members"] = memberIndexes.map((member) => ({
    member,
    role: pick(roles),
    joinedAgo: between(Math.min(createdAgo - 5, joined(member)), 30, true),
  }))
  let owner: FakeMember = ownerIndex
  if (yourRole === GroupRole.OWNER) {
    owner = `you`
    members.unshift({ member: ownerIndex, role: GroupRole.ADMIN, joinedAgo: createdAgo - 5 })
  } else if (yourRole !== null) {
    members.push({ member: `you`, role: yourRole, joinedAgo: 0 })
  }
  const joinedAgo = (member: FakeMember) =>
    member === owner ? createdAgo : members.find((m) => m.member === member)!.joinedAgo
  // The new account writes nothing: the "Get started" checklist counts what a person made.
  const writers: FakeMember[] = [
    ...(owner === `you` ? [] : [owner]),
    ...members.filter((m) => m.member !== `you` && m.role !== GroupRole.VIEWER).map((m) =>
      m.member
    ),
  ]
  const lead = writers[0]
  const tags = theme.tags.map((tag) => ({
    ...tag,
    author: lead,
    createdAgo: Math.max(joinedAgo(lead) - int(2, 40), 20),
  }))
  const tagsReady = Math.min(...tags.map((tag) => tag.createdAgo))
  const notes = sample(theme.notes, theme.notes.length).map((note): FakeNote => {
    const author = pick(writers)
    const createdAgo = between(Math.min(tagsReady - 1, joinedAgo(author)), 15)
    const by = pick(writers)
    const edit = chance(0.35)
      ? { by, ago: between(Math.min(createdAgo - 1, joinedAgo(by)), 5) }
      : null
    return {
      ...note,
      tags: sample(theme.tags, int(0, 2)).map((tag) => tag.name),
      author,
      createdAgo,
      edit: edit && edit.ago < createdAgo ? edit : null,
    }
  }).sort((a, b) => b.createdAgo - a.createdAgo)
  const inviter =
    writers.find((w) =>
      w === owner || members.some((m) => m.member === w && m.role === GroupRole.ADMIN)
    ) ?? lead
  const inviteAgo = () => between(Math.min(joinedAgo(inviter), 6 * DAY), 20)
  const names = new Set<string>()
  const invitations: FakeGroup["invitations"] = [{
    email: uniquePerson(tools, names, taken).email,
    role: GroupRole.EDITOR,
    author: inviter,
    createdAgo: inviteAgo(),
  }]
  if (chance(0.5)) {
    invitations.push({
      email: null,
      role: GroupRole.VIEWER,
      author: inviter,
      createdAgo: inviteAgo(),
    })
  }
  const promotions = owner === `you` ? [] : members
    .filter((m) => m.role === GroupRole.ADMIN && chance(0.6))
    .map((m) => ({ member: m.member, ago: between(m.joinedAgo - 1, 30) }))
  return {
    name: theme.name,
    timeZone: demoTimeZone(theme.name),
    owner,
    createdAgo,
    members,
    tags,
    notes,
    invitations,
    promotions,
  }
}

/** The zones the sample groups live in, west to east, so the demo shows more than one. */
export const DEMO_TIME_ZONES = [
  `America/Los_Angeles`,
  `America/New_York`,
  `America/Sao_Paulo`,
  `Europe/London`,
  `Europe/Berlin`,
  `Asia/Dubai`,
  `Asia/Kolkata`,
  `Asia/Singapore`,
  `Asia/Tokyo`,
] as const

/**
 * A sample group's zone, chosen by its name rather than the seed's random numbers, so adding the
 * zone left every other sample row as it was.
 */
export function demoTimeZone(name: string): string {
  let sum = 0
  for (const char of name) sum += char.codePointAt(0) ?? 0
  return DEMO_TIME_ZONES[sum % DEMO_TIME_ZONES.length]
}

/**
 * `group` as the people with an account can write it. A tag, note or edit by someone without one
 * goes to the first owner, admin or editor who has one; an invitation to the first owner or admin,
 * and is left out when there is none. Answers `null` when no fake member who may write has an
 * account. The new account `you` never stands in: the "Get started" checklist counts what it made.
 */
export function withStandIns(
  group: FakeGroup,
  hasAccount: (member: FakeMember) => boolean,
): FakeGroup | null {
  const first = (least: GroupRole) =>
    [{ member: group.owner, role: GroupRole.OWNER }, ...group.members]
      .find((m) => m.member !== `you` && m.role >= least && hasAccount(m.member))?.member ?? null
  const writer = first(GroupRole.EDITOR)
  if (writer === null) return null
  const inviter = first(GroupRole.ADMIN)
  const as = (member: FakeMember, standIn: FakeMember) => hasAccount(member) ? member : standIn
  return {
    ...group,
    tags: group.tags.map((tag) => ({ ...tag, author: as(tag.author, writer) })),
    notes: group.notes.map((note) => ({
      ...note,
      author: as(note.author, writer),
      edit: note.edit && { ...note.edit, by: as(note.edit.by, writer) },
    })),
    invitations: group.invitations
      .filter((invitation) => hasAccount(invitation.author) || inviter !== null)
      .map((invitation) => ({ ...invitation, author: as(invitation.author, inviter!) })),
  }
}

/** How many of one writer's notes {@link withImportedNotes} marks. */
export const IMPORTED_NOTES = 3

/**
 * Marks up to {@link IMPORTED_NOTES} of one writer's notes as brought in from one CSV file, all
 * written the moment the oldest of them was; an edit since stays after it. The writer is the
 * owner when the owner wrote any note, else the first note's author: on some days the random
 * draw gives the owner none, and the demo must still show an import.
 */
export function withImportedNotes(group: FakeGroup): FakeGroup {
  const byOwner = group.notes.some((note) => note.author === group.owner)
  const writer = byOwner ? group.owner : group.notes[0]?.author
  const picked = group.notes
    .map((note, index) => ({ note, index }))
    .filter(({ note }) => note.author === writer)
    .slice(0, IMPORTED_NOTES)
  if (picked.length === 0) return group
  const createdAgo = Math.max(...picked.map(({ note }) => note.createdAgo))
  const indexes = new Set(picked.map(({ index }) => index))
  const notes = group.notes.map((note, index) =>
    indexes.has(index) ? { ...note, createdAgo, fromFile: true } : note
  )
  return { ...group, notes }
}

/**
 * The sample groups of a new account (`you`), built from `seed`: one it owns and two of fake
 * people's where it is an editor and a viewer, so every role shows somewhere. Members are fake
 * people by index into the population of `fakeDemoData`; the groups are one to six weeks old, and
 * the account joined the two it does not own just now.
 */
export function fakeWorkspace(seed: number): FakeGroup[] {
  const tools = randomTools(seed)
  const people = Array.from({ length: FAKE_COUNTS.users }, (_, i) => i)
    .filter((i) => i !== VIDEO_PERSON_INDEX)
  const taken = new Set<string>()
  return YOUR_ROLES.map(([index, role]) =>
    withSampleFiles(fakeGroup(
      tools,
      THEMES[index],
      people,
      () => Infinity,
      tools.int(7, 40) * DAY + tools.int(0, DAY),
      role,
      taken,
    ))
  )
}

/** A photo and a PDF on the group's first note, and a photo on its second, named after them. */
function withSampleFiles(group: FakeGroup): FakeGroup {
  const slug = (title: string) =>
    title.toLowerCase().normalize(`NFKD`).replace(/[^a-z0-9]+/g, `-`).replace(/^-|-$/g, ``) ||
    `note`
  const notes = group.notes.map((note, index) => {
    if (index > 1) return note
    const files: NonNullable<FakeNote["files"]> = [{ name: `${slug(note.title)}.png`, kind: `png` }]
    if (index === 0) files.push({ name: `${slug(note.title)}.pdf`, kind: `pdf` })
    return { ...note, files }
  })
  return { ...group, notes }
}
