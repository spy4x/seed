/**
 * Maps `import { ... } from "vitest"` to `@std/testing/bdd` and `@std/expect` while the test
 * runner is Deno. On Bun, `bun test` resolves `"vitest"` to its own module, so tests run
 * unchanged on both runtimes.
 */
import * as bdd from "@std/testing/bdd"

/** Extends `@std/testing/bdd`'s `it` with `skipIf`, which Vitest and `bun test` provide. */
const itWithSkipIf = Object.assign(bdd.it, {
  skipIf: (condition: boolean): typeof bdd.it.ignore => condition ? bdd.it.ignore : bdd.it,
})

export const afterAll = bdd.afterAll
export const afterEach = bdd.afterEach
export const beforeAll = bdd.beforeAll
export const beforeEach = bdd.beforeEach
export const describe = bdd.describe
export const it = itWithSkipIf
export const test = itWithSkipIf
export { expect } from "@std/expect"
export const vi = {}
