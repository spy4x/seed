/**
 * Maps `vitest` imports to Deno's `@std/testing/bdd` and `@std/expect` so test files
 * written against the Vitest API run unchanged under both Deno and Bun.
 */
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe as bddDescribe,
  it as bddIt,
} from "@std/testing/bdd"

export { expect } from "@std/expect"
export { afterAll, afterEach, beforeAll, beforeEach }

type SkipIf<T, U> = (condition: boolean) => T | U

type TestFn = typeof bddIt & {
  skip: typeof bddIt.ignore
  skipIf: SkipIf<typeof bddIt, typeof bddIt.ignore>
}

type DescribeFn = typeof bddDescribe & {
  skip: typeof bddDescribe.ignore
  skipIf: SkipIf<typeof bddDescribe, typeof bddDescribe.ignore>
}

function withSkip<T extends { ignore: U }, U>(fn: T): T & { skip: U; skipIf: SkipIf<T, U> } {
  return Object.assign(fn, {
    skip: fn.ignore,
    skipIf: (condition: boolean): T | U => (condition ? fn.ignore : fn),
  })
}

export const it: TestFn = withSkip(bddIt)
export const test: TestFn = it
export const describe: DescribeFn = withSkip(bddDescribe)
export const vi: Record<string, never> = {}
