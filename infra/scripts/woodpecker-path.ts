/**
 * A Woodpecker `path` condition, evaluated as Woodpecker does. The CI tests
 * (`tests/woodpecker-when.ts`) and `browser-plan.ts` share it.
 *
 * @module
 */
import { globToRegExp } from "@std/path"

/** A `path` condition: the list form holds include patterns only. */
export type PathCondition = string | string[] | {
  include?: string | string[]
  exclude?: string | string[]
  on_empty?: boolean
}

export const list = <T>(value: T | T[] | undefined): T[] =>
  value === undefined ? [] : Array.isArray(value) ? value : [value]

/**
 * Whether a `path` condition holds for the `changed` files, as Woodpecker 3's `Path.Match` decides:
 * no changed file (`on_empty` defaults to true) holds; it fails when every changed file matches an
 * exclude pattern, or when include patterns are given and no changed file matches one. `**`
 * crosses folders and `*` does not.
 */
export function pathHolds(path: PathCondition | undefined, changed: string[]): boolean {
  const form = typeof path === `object` && !Array.isArray(path) ? path : { include: path }
  if (changed.length === 0) return form.on_empty ?? true
  const matcher = (patterns: string[]) => {
    const globs = patterns.map((pattern) => globToRegExp(pattern, { globstar: true }))
    return (file: string) => globs.some((glob) => glob.test(file))
  }
  const exclude = list(form.exclude)
  if (exclude.length > 0 && changed.every(matcher(exclude))) return false
  const include = list(form.include)
  return include.length === 0 || changed.some(matcher(include))
}
