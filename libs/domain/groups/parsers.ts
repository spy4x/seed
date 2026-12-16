/// <reference lib="es2022.intl" />
import { isRecord } from "@spy4x/platform/universal/is-record"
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

const GROUP_ID_KEYS = ["groupId"]
const CREATE_KEYS = ["id", "name"]
const CREATE_OPTIONAL_KEYS = ["color", "description", "emoji", "timeZone"]
const RENAME_BODY_KEYS = ["name"]
const RENAME_KEYS = ["groupId", "name"]
const DETAILS_BODY_KEYS = ["color", "description", "emoji"]
const DETAILS_KEYS = ["color", "description", "emoji", "groupId"]
const DETAILS_OPTIONAL_KEYS = ["timeZone"]

function hasExactKeys(
  value: unknown,
  keys: string[],
  optional: string[] = [],
): value is Record<string, unknown> {
  if (!isRecord(value)) return false
  const present = Object.keys(value).filter((key) => !optional.includes(key))
  return present.sort().join(",") === keys.join(",")
}

/**
 * A group name from a request: trimmed, 1 to 100 characters, none of them a control character
 * (NUL, a tab, a line break), which Postgres may refuse, or an invisible or text-direction one.
 */
export function parseGroupName(value: unknown): string {
  if (typeof value !== "string") {
    throw new GroupError("INVALID_REQUEST", "Group name must be a string", {
      name: { code: "domain" },
    })
  }
  const name = value.trim()
  const nameLength = Array.from(name).length
  if (nameLength < 1 || nameLength > 100) {
    throw new GroupError("INVALID_REQUEST", "Group name must contain 1 to 100 characters", {
      name: nameLength < 1 ? { code: "required" } : { code: "maxLength", values: { rule: 100 } },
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
  if (
    !isRecord(value) || !CREATE_KEYS.every((key) => key in value) ||
    !Object.keys(value).every((key) =>
      CREATE_KEYS.includes(key) || CREATE_OPTIONAL_KEYS.includes(key)
    )
  ) {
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
  if (!hasExactKeys(value, RENAME_BODY_KEYS)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly name")
  }
  return { name: parseGroupName(value.name) }
}

/** The payload of a rename over the socket: exactly `{ groupId, name }`. */
export function parseRenameGroupRequest(value: unknown): { groupId: string; name: string } {
  if (!hasExactKeys(value, RENAME_KEYS)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId and name")
  }
  return { groupId: parseGroupId(value.groupId), name: parseGroupName(value.name) }
}

/**
 * A group description: at most {@link GROUP_DESCRIPTION_MAX} characters once trimmed, may be empty.
 * It may hold line breaks, but no character Postgres cannot store (NUL, half of a surrogate pair).
 */
export function parseGroupDescription(value: unknown): string {
  if (typeof value !== "string") {
    throw new GroupError("INVALID_REQUEST", "Group description must be a string", {
      description: { code: "domain" },
    })
  }
  const description = value.trim()
  if (Array.from(description).length > GROUP_DESCRIPTION_MAX) {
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
const OFFSET_ZONE = /^[+-]/

/**
 * A group's time zone: an IANA name such as `Europe/Berlin`, in its canonical spelling
 * (`europe/berlin` becomes `Europe/Berlin`). An unknown name, an offset like `+02:00` and anything
 * but a string are refused with `INVALID_REQUEST`.
 */
export function parseGroupTimeZone(value: unknown): string {
  const zone = typeof value === "string" && !OFFSET_ZONE.test(value.trim())
    ? canonicalValidTimeZoneOrNull(value.trim())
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
  if (typeof value !== "string") {
    throw new GroupError("INVALID_REQUEST", "Group emoji must be a string or null", {
      emoji: { code: "domain" },
    })
  }
  const emoji = value.trim()
  if (emoji === "") return null
  const graphemes = Array.from(GRAPHEMES.segment(emoji))
  // One grapheme can still be unbounded (an emoji plus endless combining marks); the column holds
  // 32 characters, so refuse here what the database would refuse with a 500.
  if (
    graphemes.length !== 1 || !EMOJI_PATTERN.test(emoji) ||
    Array.from(emoji).length > GROUP_EMOJI_MAX
  ) {
    throw new GroupError("INVALID_REQUEST", "Group emoji must be a single emoji", {
      emoji: { code: "singleEmoji" },
    })
  }
  return emoji
}

function parseGroupDetails(value: Record<string, unknown>): GroupDetails {
  return {
    description: parseGroupDescription(value.description),
    color: parseGroupColor(value.color),
    emoji: parseGroupEmoji(value.emoji),
    ...("timeZone" in value ? { timeZone: parseGroupTimeZone(value.timeZone) } : {}),
  }
}

/**
 * The body of a details update over REST, where the path names the group: the three fields, and
 * `timeZone` when the zone changes too.
 */
export function parseGroupDetailsBody(value: unknown): GroupDetails {
  if (!hasExactKeys(value, DETAILS_BODY_KEYS, DETAILS_OPTIONAL_KEYS)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Expected exactly description, color and emoji, and at most timeZone",
    )
  }
  return parseGroupDetails(value)
}

/** The payload of a details update over the socket: `{ groupId }`, the three fields, any zone. */
export function parseGroupDetailsRequest(value: unknown): GroupDetails & { groupId: string } {
  if (!hasExactKeys(value, DETAILS_KEYS, DETAILS_OPTIONAL_KEYS)) {
    throw new GroupError(
      "INVALID_REQUEST",
      "Expected exactly groupId, description, color and emoji, and at most timeZone",
    )
  }
  return { groupId: parseGroupId(value.groupId), ...parseGroupDetails(value) }
}

/**
 * The body of a request that names one group (select, delete, restore): exactly `{ groupId }`, a
 * lowercase UUID.
 */
export function parseGroupIdRequest(value: unknown): { groupId: string } {
  if (!hasExactKeys(value, GROUP_ID_KEYS)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId")
  }
  return { groupId: parseGroupId(value.groupId) }
}

const GROUP_CHANGES_KEYS = ["after", "groupId"]

/**
 * The payload of `group.changes`: exactly `{ groupId, after }`, where `after` is a non-negative
 * safe integer.
 */
export function parseGroupChangesRequest(value: unknown): { groupId: string; after: number } {
  if (!hasExactKeys(value, GROUP_CHANGES_KEYS)) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly groupId and after")
  }
  const after = value.after
  if (typeof after !== "number" || !Number.isSafeInteger(after) || after < 0) {
    throw new GroupError("INVALID_REQUEST", "after must be a non-negative integer")
  }
  return { groupId: parseGroupId(value.groupId), after }
}

/** A member's user id from a request: a positive 32-bit integer, or `INVALID_REQUEST`. */
export function parseMemberUserId(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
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

/** The body of a role change over REST, where the path names the group and member: `{ role }`. */
export function parseMemberRoleBody(value: unknown): { role: GroupRole } {
  if (!hasExactKeys(value, ["role"])) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly role")
  }
  return { role: parseMemberRole(value.role) }
}

/** The payload of a role change over the socket: exactly `{ groupId, role, userId }`. */
export function parseMemberRoleRequest(
  value: unknown,
): { groupId: string; userId: number; role: GroupRole } {
  if (!hasExactKeys(value, ["groupId", "role", "userId"])) {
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
  if (!hasExactKeys(value, ["groupId", "userId"])) {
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
  if (!hasExactKeys(value, ["name", "password", "userId"])) {
    throw new GroupError("INVALID_REQUEST", "Expected exactly userId, name and password")
  }
  if (typeof value.name !== "string" || value.name.length > 200) {
    throw new GroupError("INVALID_REQUEST", "Name must be a string")
  }
  if (typeof value.password !== "string" || value.password.length > 1024) {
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
