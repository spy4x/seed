/**
 * Makes a bundle safe to hand an agent. Every text in it came from a visitor, a log line or an
 * error message, so each may carry personal data, a secret or words aimed at the agent. Each one
 * is flattened to one line without backticks, has its personal data and secrets replaced by
 * `<REDACTED:KIND>`, and is cut to {@link MAX_TEXT} characters. Running it twice changes nothing.
 *
 * @module
 */

/** The longest text a bundle keeps, in characters. */
export const MAX_TEXT = 120

/** What a redaction replaced, as written inside `<REDACTED:…>`. */
export enum RedactedKind {
  Jwt = `JWT`,
  Bearer = `BEARER`,
  Secret = `SECRET`,
  Email = `EMAIL`,
  Uuid = `UUID`,
  Ip = `IP`,
}

/**
 * Control characters, the line and paragraph separators (U+2028, U+2029), the bidirectional
 * overrides after them, and backticks. Built from code points so no separator sits in the source.
 */
const LINE_BREAKING = new RegExp(
  `[\\x00-\\x1f\\x7f-\\x9f${String.fromCodePoint(0x2028)}-${String.fromCodePoint(0x202e)}\`]`,
  `g`,
)

const mark = (kind: RedactedKind) => `<REDACTED:${kind}>`

const HEX = `[0-9a-f]{1,4}`
const IPV4_PART = `(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)`

/** The secret-looking names of `key=value` and `key: value` pairs. */
const SECRET_NAMES = `token|secret|password|passwd|pwd|key|dsn`

/** The patterns, in the order they run: a JWT before a bearer token, a UUID before an IP. */
const REDACTIONS: [RegExp, (match: string, ...groups: string[]) => string][] = [
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, () => mark(RedactedKind.Jwt)],
  [/\bBearer\s+[\w.~+/=-]+/gi, () => `Bearer ${mark(RedactedKind.Bearer)}`],
  [
    new RegExp(
      `\\b([\\w.-]*(?:${SECRET_NAMES})[\\w.-]*)(\\s*[=:]\\s*)("[^"]*"|'[^']*'|[^\\s,;&]+)`,
      `gi`,
    ),
    (match, name, separator, value) =>
      value.startsWith(`<REDACTED:`) ? match : `${name}${separator}${mark(RedactedKind.Secret)}`,
  ],
  [/[\w.%+-]+@[a-z\d.-]+\.[a-z]{2,}/gi, () => mark(RedactedKind.Email)],
  [/\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi, () => mark(RedactedKind.Uuid)],
  [new RegExp(`\\b(?:${IPV4_PART}\\.){3}${IPV4_PART}\\b`, `g`), () => mark(RedactedKind.Ip)],
  [
    new RegExp(
      [
        `\\b(?:${HEX}:){7}${HEX}\\b`,
        `\\b(?:${HEX}:){1,7}:(?:${HEX}(?::${HEX}){0,6}\\b)?`,
        `::(?:${HEX}(?::${HEX}){0,6})\\b`,
      ].join(`|`),
      `gi`,
    ),
    () => mark(RedactedKind.Ip),
  ],
]

/**
 * One text made safe: control characters (U+2028 and U+2029 too) and backticks become spaces,
 * runs of spaces one, personal data and secrets `<REDACTED:KIND>`, and anything past
 * {@link MAX_TEXT} characters is cut with `…`.
 */
export function scrubText(text: string): string {
  let clean = text.replace(LINE_BREAKING, ` `)
    .replace(/\s+/g, ` `).trim()
  for (const [pattern, replace] of REDACTIONS) {
    clean = clean.replace(pattern, replace as (match: string) => string)
  }
  return clean.length > MAX_TEXT ? `${clean.slice(0, MAX_TEXT - 1)}…` : clean
}

/** `value` with {@link scrubText} applied to every string and object key in it, at any depth. */
export function scrub<T>(value: T): T {
  if (typeof value === `string`) return scrubText(value) as T
  if (Array.isArray(value)) return value.map(scrub) as T
  if (value !== null && typeof value === `object`) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [scrubText(key), scrub(item)]),
    ) as T
  }
  return value
}
