/// <reference lib="es2022.intl" />
import { type } from "arktype"
import { changesAfterSchema } from "@spy4x/realtime/changes"
import {
  hasUnsafeTextCharacters,
  hasUnstorableTextCharacters,
} from "@spy4x/platform/universal/text"
import { isUuid } from "@spy4x/platform/universal/uuid"
import { isHexColor } from "@spy4x/platform/universal/color"
import { canonicalValidTimeZoneOrNull } from "@spy4x/time/tz"
import {
  type CreateGroupRequest,
  GROUP_DEFAULT_TIME_ZONE,
  GROUP_DESCRIPTION_MAX,
  GROUP_EMOJI_MAX,
  type GroupColor,
  type GroupDetails,
  GroupError,
  GroupRole,
} from "./group.ts"

/**
 * True when `value` holds exactly the keys `keys` names. `"+": "reject"` lets an extra own key
 * named like a member every object inherits (`__proto__`, `constructor`, `toString`) through, so
 * those are refused here too; no request key has such a name.
 */
function hasExactKeys<T extends object>(
  keys: { allows(value: unknown): value is T },
  value: unknown,
): value is T {
  return keys.allows(value) && Object.keys(value).every((key) => !(key in Object.prototype))
}

// A request holds exactly these keys: the values are checked by the field parsers below.
const GROUP_ID_KEYS = type({ groupId: "unknown", "+": "reject" })
const CREATE_KEYS = type({
  id: "unknown",
  name: "unknown",
  "color?": "unknown",
  "description?": "unknown",
  "emoji?": "unknown",
  "timeZone?": "unknown",
  "+": "reject",
})
const RENAME_BODY_KEYS = type({ name: "unknown", "+": "reject" })
const RENAME_KEYS = type({ groupId: "unknown", name: "unknown", "+": "reject" })
const DETAILS_BODY_KEYS = type({
  "color?": "unknown",
  "description?": "unknown",
  "emoji?": "unknown",
  "timeZone?": "unknown",
  "+": "reject",
})
const DETAILS_KEYS = DETAILS_BODY_KEYS.merge({ groupId: "unknown", "+": "reject" })

/** A string, trimmed. */
const TRIMMED_TEXT = type("string").pipe((text) => text.trim())
/** A string of at most `max` characters, an emoji counting as one (a string length counts UTF-16). */
const upToCharacters = (max: number) =>
  type("string").narrow((text) => Array.from(text).length <= max)
const NAME_FITS = upToCharacters(100)
const DESCRIPTION_FITS = upToCharacters(GROUP_DESCRIPTION_MAX)
const EMOJI_FITS = upToCharacters(GROUP_EMOJI_MAX)
const POSITIVE_INT32 = type("1 <= number.integer <= 2147483647")
const SAFE_INDEX = type("0 <= number.integer <= 9007199254740991")

/**
 * A group name from a request: trimmed, 1 to 100 characters, none of them a control character
 * (NUL, a tab, a line break), which Postgres may refuse, or an invisible or text-direction one.
 */
export function parseGroupName(value: unknown): string {
  const name = TRIMMED_TEXT(value)
  if (name instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "Group name must be a string", {
      name: { code: "domain" },
    })
  }
  if (name === "" || !NAME_FITS.allows(name)) {
    throw new GroupError("INVALID_REQUEST", "Group name must contain 1 to 100 characters", {
      name: name === "" ? { code: "required" } : { code: "maxLength", values: { rule: 100 } },
    })
  }
  if (hasUnsafeTextCharacters(name)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Group name must not contain control or invisible characters",
      { name: { code: "unsafeCharacters" } },
    )
  }
  return name
}

/**
 * A create over REST or the socket: `id` and `name`, and any of `description`, `color`, `emoji`
 * and `timeZone`, so one request carries everything the editor filled in. A detail left out
 * starts empty, which keeps a client that sends only `{ id, name }` working. Any other key is
 * refused.
 */
export function parseCreateGroupRequest(value: unknown): CreateGroupRequest {
  if (!hasExactKeys(CREATE_KEYS, value)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Expected id and name, and at most description, color, emoji and timeZone",
    )
  }
  return {
    id: parseGroupId(value.id),
    name: parseGroupName(value.name),
    description: parseGroupDescription("description" in value ? value.description : ""),
    color: parseGroupColor("color" in value ? value.color : null),
    emoji: parseGroupEmoji("emoji" in value ? value.emoji : null),
    ...("timeZone" in value ? { timeZone: parseGroupTimeZone(value.timeZone) } : {}),
  }
}

/** The body of a rename over REST, where the path names the group: exactly `{ name }`. */
export function parseRenameGroupBody(value: unknown): { name: string } {
  if (!hasExactKeys(RENAME_BODY_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly name")
  }
  return { name: parseGroupName(value.name) }
}

/** The payload of a rename over the socket: exactly `{ groupId, name }`. */
export function parseRenameGroupRequest(value: unknown): { groupId: string; name: string } {
  if (!hasExactKeys(RENAME_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId and name")
  }
  return { groupId: parseGroupId(value.groupId), name: parseGroupName(value.name) }
}

/**
 * A group description: at most {@link GROUP_DESCRIPTION_MAX} characters once trimmed, may be empty.
 * It may hold line breaks, but no character Postgres cannot store (NUL, half of a surrogate pair).
 */
export function parseGroupDescription(value: unknown): string {
  const description = TRIMMED_TEXT(value)
  if (description instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "Group description must be a string", {
      description: { code: "domain" },
    })
  }
  if (!DESCRIPTION_FITS.allows(description)) {
    throw new GroupError(
      "INVALID_REQUEST",
      `Group description must contain at most ${GROUP_DESCRIPTION_MAX} characters`,
      { description: { code: "maxLength", values: { rule: GROUP_DESCRIPTION_MAX } } },
    )
  }
  if (hasUnstorableTextCharacters(description)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Group description must not contain a NUL or a broken character",
      { description: { code: "unstorableCharacters" } },
    )
  }
  return description
}

/** A group colour: a `#rrggbb` in either case, returned in lower case, or `null` for none. */
export function parseGroupColor(value: unknown): GroupColor | null {
  if (value === null) return null
  if (isHexColor(value)) return value.toLowerCase()
  throw new GroupError(
    "INVALID_REQUEST",
    "Group colour must be null or a hex colour like #1a2b3c",
    { color: { code: "hexColor" } },
  )
}

/** An offset such as `+02:00` or `-0530`: `Intl` takes it, but it is no place and has no rules. */
export const OFFSET_ZONE = /^[+-]/

/**
 * A group's time zone: an IANA name such as `Europe/Berlin`, in its canonical spelling
 * (`europe/berlin` becomes `Europe/Berlin`). An unknown name, an offset like `+02:00` and anything
 * but a string are refused with `INVALID_REQUEST`.
 */
export function parseGroupTimeZone(value: unknown): string {
  const name = TRIMMED_TEXT(value)
  const zone = !(name instanceof type.errors) && !OFFSET_ZONE.test(name)
    ? canonicalValidTimeZoneOrNull(name)
    : null
  if (zone === null) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Group time zone must be an IANA name like Europe/Berlin",
      {
        timeZone: { code: "timeZone" },
      },
    )
  }
  return zone
}

/**
 * The zone to cut a group's days and months in: its own, else `fallback`. A group read from a
 * server always has one; a copy a device stored before groups had zones may not, and neither may
 * one whose zone this runtime does not know. Every reader goes through here, so none repeats the
 * fallback.
 */
export function groupTimeZone(
  group: { timeZone?: string | null },
  fallback: string = GROUP_DEFAULT_TIME_ZONE,
): string {
  return canonicalValidTimeZoneOrNull(group.timeZone) ?? fallback
}

const EMOJI_PATTERN = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: "grapheme" })

/**
 * A group emoji: exactly one grapheme (a flag, a family or a skin-toned hand counts as one) that
 * is an emoji, or `null` or an empty string for none. Letters, digits and several emoji are
 * refused.
 */
export function parseGroupEmoji(value: unknown): string | null {
  if (value === null) return null
  const emoji = TRIMMED_TEXT(value)
  if (emoji instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "Group emoji must be a string or null", {
      emoji: { code: "domain" },
    })
  }
  if (emoji === "") return null
  const graphemes = Array.from(GRAPHEMES.segment(emoji))
  // One grapheme can still be unbounded (an emoji plus endless combining marks); the column holds
  // 32 characters, so refuse here what the database would refuse with a 500.
  if (
    graphemes.length !== 1 || !EMOJI_PATTERN.test(emoji) ||
    !EMOJI_FITS.allows(emoji)
  ) {
    throw new GroupError("INVALID_REQUEST", "Group emoji must be a single emoji", {
      emoji: { code: "singleEmoji" },
    })
  }
  return emoji
}

/** Validate only supplied fields so an edit cannot reset the others. */
function parseGroupDetails(value: Record<string, unknown>): Partial<GroupDetails> {
  const details: Partial<GroupDetails> = {}
  if ("description" in value) details.description = parseGroupDescription(value.description)
  if ("color" in value) details.color = parseGroupColor(value.color)
  if ("emoji" in value) details.emoji = parseGroupEmoji(value.emoji)
  if ("timeZone" in value) details.timeZone = parseGroupTimeZone(value.timeZone)
  if (Object.keys(details).length === 0) {
    throw new GroupError("INVALID_REQUEST", "Expected at least one group detail")
  }
  return details
}

/** REST names the group in the path. */
export function parseGroupDetailsBody(value: unknown): Partial<GroupDetails> {
  if (!hasExactKeys(DETAILS_BODY_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected only description, color, emoji or timeZone")
  }
  return parseGroupDetails(value)
}

/** The socket also requires the group id. */
export function parseGroupDetailsRequest(
  value: unknown,
): Partial<GroupDetails> & { groupId: string } {
  if (!hasExactKeys(DETAILS_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected groupId and only group details")
  }
  return { groupId: parseGroupId(value.groupId), ...parseGroupDetails(value) }
}

/**
 * The body of a request that names one group (select, delete, restore): exactly `{ groupId }`, a
 * lowercase UUID.
 */
export function parseGroupIdRequest(value: unknown): { groupId: string } {
  if (!hasExactKeys(GROUP_ID_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId")
  }
  return { groupId: parseGroupId(value.groupId) }
}

const GROUP_CHANGES_KEYS = type({
  after: "unknown",
  groupId: "unknown",
  "window?": "unknown",
  "fullReadSince?": "unknown",
  "+": "reject",
})

/**
 * The most notes a device may ask to keep. About 50 MB of a device's copy at about 780 bytes a note
 * is 64 000 notes; the cap also bounds the index scan that finds the window's start.
 */
export const CHANGES_WINDOW_MAX = 100_000
const CHANGES_WINDOW = type(`1 <= number.integer <= ${CHANGES_WINDOW_MAX}`)

function parseChangesWindow(value: unknown): number {
  if (!CHANGES_WINDOW.allows(value)) {
    throw new GroupError(
      "INVALID_REQUEST",
      `window must be an integer from 1 to ${CHANGES_WINDOW_MAX}`,
    )
  }
  return value
}

/** The `window` query of a changes read: absent means none, otherwise digits in range. */
export function parseChangesWindowParam(value: string | undefined): number | undefined {
  return value === undefined
    ? undefined
    : parseChangesWindow(/^[1-9]\d{0,5}$/.test(value) ? Number(value) : value)
}

/** Both REST routes use the same decimal sequence format for a cursor and a full read. */
export function parseChangesParams(query: Record<string, string>) {
  const after = changesAfterSchema(query.after ?? "")
  if (after instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "after must be a non-negative integer")
  }
  const fullReadSince = query.fullReadSince === undefined
    ? undefined
    : changesAfterSchema(query.fullReadSince)
  if (fullReadSince instanceof type.errors) {
    throw new GroupError("INVALID_REQUEST", "fullReadSince must be a non-negative integer")
  }
  return { after, fullReadSince, window: parseChangesWindowParam(query.window) }
}

/** The socket payload of `group.changes`, with optional full-read and window parameters. */
export function parseGroupChangesRequest(
  value: unknown,
): { groupId: string; after: number; window?: number; fullReadSince?: number } {
  if (!hasExactKeys(GROUP_CHANGES_KEYS, value)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Expected groupId, after and optional window and fullReadSince",
    )
  }
  if (!SAFE_INDEX.allows(value.after)) {
    throw new GroupError("INVALID_REQUEST", "after must be a non-negative integer")
  }
  const { fullReadSince } = value
  if (fullReadSince !== undefined && !SAFE_INDEX.allows(fullReadSince)) {
    throw new GroupError("INVALID_REQUEST", "fullReadSince must be a non-negative integer")
  }
  const request = { groupId: parseGroupId(value.groupId), after: value.after, fullReadSince }
  return value.window === undefined
    ? request
    : { ...request, window: parseChangesWindow(value.window) }
}

/** A member's user id from a request: a positive 32-bit integer, or `INVALID_REQUEST`. */
export function parseMemberUserId(value: unknown): number {
  if (!POSITIVE_INT32.allows(value)) {
    throw new GroupError("INVALID_REQUEST", "User id must be a positive integer")
  }
  return value
}

/** A member's user id from a path segment: digits only, then {@link parseMemberUserId}. */
export function parseMemberUserIdParam(value: string): number {
  return parseMemberUserId(/^[1-9]\d{0,9}$/.test(value) ? Number(value) : value)
}

/** A role a member can be given: viewer, editor or admin. The owner role moves only by transfer. */
export function parseMemberRole(value: unknown): GroupRole {
  if (value !== GroupRole.VIEWER && value !== GroupRole.EDITOR && value !== GroupRole.ADMIN) {
    throw new GroupError("INVALID_REQUEST", "Role must be 1 (viewer), 2 (editor) or 3 (admin)")
  }
  return value
}

const MEMBER_ROLE_KEYS = type({ role: "unknown", "+": "reject" })
const MEMBER_ROLE_REQUEST_KEYS = type({
  groupId: "unknown",
  role: "unknown",
  userId: "unknown",
  "+": "reject",
})
const MEMBER_KEYS = type({ groupId: "unknown", userId: "unknown", "+": "reject" })
const TRANSFER_KEYS = type({
  name: "unknown",
  password: "unknown",
  userId: "unknown",
  "+": "reject",
})
const TRANSFER_NAME = type("string <= 200")
const TRANSFER_PASSWORD = type("string <= 1024")

/** The body of a role change over REST, where the path names the group and member: `{ role }`. */
export function parseMemberRoleBody(value: unknown): { role: GroupRole } {
  if (!hasExactKeys(MEMBER_ROLE_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly role")
  }
  return { role: parseMemberRole(value.role) }
}

/** The payload of a role change over the socket: exactly `{ groupId, role, userId }`. */
export function parseMemberRoleRequest(
  value: unknown,
): { groupId: string; userId: number; role: GroupRole } {
  if (!hasExactKeys(MEMBER_ROLE_REQUEST_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId, userId and role")
  }
  return {
    groupId: parseGroupId(value.groupId),
    userId: parseMemberUserId(value.userId),
    role: parseMemberRole(value.role),
  }
}

/** The payload of a request that names one member over the socket: exactly `{ groupId, userId }`. */
export function parseMemberRequest(value: unknown): { groupId: string; userId: number } {
  if (!hasExactKeys(MEMBER_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId and userId")
  }
  return { groupId: parseGroupId(value.groupId), userId: parseMemberUserId(value.userId) }
}

/**
 * The body of a transfer of ownership over REST, where the path names the group: exactly
 * `{ name, password, userId }`. The name and password are checked by the handler, not here.
 */
export function parseTransferBody(
  value: unknown,
): { userId: number; name: string; password: string } {
  if (!hasExactKeys(TRANSFER_KEYS, value)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly userId, name and password")
  }
  if (!TRANSFER_NAME.allows(value.name)) {
    throw new GroupError("INVALID_REQUEST", "Name must be a string")
  }
  if (!TRANSFER_PASSWORD.allows(value.password)) {
    throw new GroupError("INVALID_REQUEST", "Password must be a string")
  }
  return { userId: parseMemberUserId(value.userId), name: value.name, password: value.password }
}

/** A group id from a request: a lowercase UUID of any version, or `INVALID_REQUEST`. */
export function parseGroupId(value: unknown): string {
  if (!isUuid(value)) {
    throw new GroupError("INVALID_REQUEST", "Group id must be a lowercase UUID")
  }
  return value
}
