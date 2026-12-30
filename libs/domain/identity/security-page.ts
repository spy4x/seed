/**
 * The setting `SECURITY_PAGE` (docs/apps.md, "Reporting a security problem"): the page of the
 * public website that says how a person's data is protected. The website and the SPA both read it.
 */

/**
 * `value` as a path on the website, such as `/security`, or `null` when it is blank or anything
 * else: another host (`//`, `\`), a full address, `.` or `..` segments, a query, a hash,
 * whitespace, or a character an address must percent-encode. Spaces around it are dropped.
 */
export function securityPagePath(value: string): string | null {
  const path = value.trim()
  if (!path.startsWith(`/`) || path.startsWith(`//`) || /[?#]/.test(path)) return null
  // The parser rewrites everything else refused here, so a path it leaves as it was is a plain one.
  return URL.parse(path, `https://site.invalid`)?.pathname === path ? path : null
}
