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
  UrlCredentials = `URL_CREDENTIALS`,
  Basic = `BASIC`,
}

/** The character from `from` to `to`, as a range inside a character class. */
const range = (from: number, to: number) =>
  `${String.fromCodePoint(from)}-${String.fromCodePoint(to)}`

/**
 * Control characters, backticks, and the invisible characters that change how text reads: zero
 * width spaces and direction marks (U+200B–U+200F), the line and paragraph separators and the
 * direction overrides (U+2028–U+202E), the direction isolates (U+2066–U+2069) and the byte order
 * mark (U+FEFF). Built from code points so none of them sits in the source.
 */
const LINE_BREAKING = new RegExp(
  `[\\x00-\\x1f\\x7f-\\x9f\`${range(0x200b, 0x200f)}${range(0x2028, 0x202e)}` +
    `${range(0x2066, 0x2069)}${String.fromCodePoint(0xfeff)}]`,
  `g`,
)

const mark = (kind: RedactedKind) => `<REDACTED:${kind}>`

const HEX = `[0-9a-f]{1,4}`
const IPV4_PART = `(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)`

/** The secret-looking names of `key=value` and `key: value` pairs. */
const SECRET_NAMES = `token|secret|password|passwd|pwd|key|dsn`

/**
 * The patterns, in the order they run: a URL's user and password first, whatever its host (digits
 * after the `:` that end the authority are a port, not a password); a JWT before a bearer token;
 * a `code` query parameter before the `key=value` rule, then known token prefixes so a longer
 * secret value loses its whole tail; a UUID before an IP.
 */
const REDACTIONS: [RegExp, (match: string, ...groups: string[]) => string][] = [
  [
    /\b([a-z][a-z\d+.-]*:\/\/)[^\s/@:]*:(?!\d+(?:[/?#\s]|$))\S*@/gi,
    (_, scheme) => `${scheme}${mark(RedactedKind.UrlCredentials)}@`,
  ],
  [
    /\b(Authorization\\?["']?(?:\s*,\s*\\?["']?value\\?["']?)?\s*[:=]\s*(?:\[\s*)?\\?["']?)Basic\s+[\w.~+/=-]+/gi,
    (_, header) => `${header}Basic ${mark(RedactedKind.Basic)}`,
  ],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, () => mark(RedactedKind.Jwt)],
  [/\bBearer\s+[\w.~+/=-]+/gi, () => `Bearer ${mark(RedactedKind.Bearer)}`],
  [/([?&]code=)[^\s&#]+/g, (_, name) => `${name}${mark(RedactedKind.Secret)}`],
  [
    new RegExp(
      // Finds the name by looking ahead, once per run of name characters: cheap on a long line.
      `(?<![\\w.-])(?=[\\w.-]*(?:${SECRET_NAMES}))([\\w.-]+)` +
        `("?\\s*[=:]\\s*)("[^"]*"|'[^']*'|[^\\s,;&]+)`,
      `gi`,
    ),
    (match, name, separator, value) =>
      value.startsWith(`<REDACTED:`) ? match : `${name}${separator}${mark(RedactedKind.Secret)}`,
  ],
  [/tp[lou]_[\w-]{22}/g, () => mark(RedactedKind.Secret)],
  [
    /\b(?:gh[pousr]_[A-Za-z\d]{20,}|github_pat_\w{20,}|sk_(?:live|test)_[A-Za-z\d]{8,}|xox[bp]-[\w-]{8,})/g,
    () => mark(RedactedKind.Secret),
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
  // Last, so these only ever remove more: `secret=` in front has already removed its whole value.
  [
    /\b(?:rk_(?:live|test)_[\w-]{8,}|whsec_[\w+/=-]{8,})/g,
    () => mark(RedactedKind.Secret),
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
