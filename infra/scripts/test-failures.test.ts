/**
 * `failuresIn` on what `deno test` 2.9.7 printed, its folder renamed to `/repo` and cut to the lines
 * the function reads.
 */
import { expect } from "@std/expect"
import { failuresIn } from "./test-failures.ts"
import type { Run } from "./test-stopped.ts"

const ran = (output: string, more: Partial<Run> = {}): Run => ({
  success: false,
  output,
  code: 1,
  signal: null,
  timedOut: false,
  ...more,
})

const listed = (run: Run) => failuresIn(run, [`apps/a`, `libs`], `/repo`)

const ESC = String.fromCharCode(27)

Deno.test(`a failed test is listed by file, line and name, without its colour codes`, () => {
  const c = (code: string) => `${ESC}[${code}m`
  const at = (name: string, place: string) =>
    `${name} ${c(`0`)}${c(`38;5;245`)}=> ${place}${c(`0`)}`
  const output = [
    `${c(`0`)}${c(`1`)}${c(`37`)}${c(`41`)} FAILURES ${c(`0`)}`,
    ``,
    at(`fails plainly`, `./a/one.test.ts:2:6`),
    at(`parent ... child ... grandchild`, `./a/one.test.ts:3:81`),
    at(`maps a => b`, `./a/decoy.test.ts:2:6`),
    ``,
    `${c(`0`)}${c(`31`)}FAILED${c(`0`)} | 2 passed (1 step) | 5 failed (2 steps) (38ms)`,
  ].join(`\n`)
  expect(listed(ran(output))).toEqual([
    `a/one.test.ts:2 fails plainly`,
    `a/one.test.ts:3 parent ... child ... grandchild`,
    `a/decoy.test.ts:2 maps a => b`,
  ])
})

Deno.test(`a file with an uncaught error is listed`, () => {
  const output =
    ` FAILURES \n\n./a/top.test.ts (uncaught error)\n\nFAILED | 0 passed | 1 failed (1ms)`
  expect(listed(ran(output))).toEqual([`a/top.test.ts (uncaught error)`])
})

Deno.test(`a FAILURES section a test printed is not the run's`, () => {
  const header = ` FAILURES `
  const output = `------- output -------
${header}

decoy => ./a/decoy.test.ts:9:9

FAILED | 0 passed | 1 failed (1ms)

./a/decoy.test.ts => decoy => printer ...----- output end -----
./a/decoy.test.ts => maps a => b ... FAILED (598µs)

${header}

maps a => b => ./a/decoy.test.ts:2:6

FAILED | 1 passed | 1 failed (13ms)
`
  expect(listed(ran(output))).toEqual([`a/decoy.test.ts:2 maps a => b`])
})

Deno.test(`a type error lists each file of the repository once`, () => {
  const output = `Check a/types.test.ts
TS2322 ${ESC}[0m[ERROR]: Type 'string' is not assignable to type 'number'.
    at ${ESC}[0m${ESC}[36mfile:///repo/a/types.test.ts${ESC}[0m:1:7
TS2322 [ERROR]: Type 'string' is not assignable to type 'number'.
    at file:///repo/a/types.test.ts:2:7
TS2345 [ERROR]: Argument of type 'string' is not assignable.
    at file:///repo/libs/with%20space.ts:4:1
    at file:///elsewhere/dep.ts:1:1

error: Type checking failed.
`
  expect(listed(ran(output))).toEqual([`a/types.test.ts`, `libs/with space.ts`])
})

Deno.test(`a missing module lists the file that imports it`, () => {
  const output = `error: Module not found "file:///repo/a/nope.ts".
    at file:///repo/a/load.test.ts:1:8
`
  expect(listed(ran(output))).toEqual([`a/load.test.ts`])
})

for (
  const error of [
    `SyntaxError: Expression expected`,
    `Import "nope" not a dependency\n  hint: If you want to use the npm package`,
    `JSR package not found: @nope/none`,
  ]
) {
  Deno.test(`a file that cannot load is listed: ${error.split(`\n`)[0]}`, () => {
    const output = `error: ${error}\n    at file:///repo/a/load.test.ts:1:10\n`
    expect(listed(ran(output))).toEqual([`a/load.test.ts`])
  })
}

const KILLED = `------- output -------
./a/x.test.ts => printed ... FAILED (1ms)
----- output end -----
./a/kill.test.ts => fails first ... FAILED (816µs)
  parent ... step ... FAILED (1ms)
plain serial test ... FAILED (2ms)
`

for (
  const [how, more, cause] of [
    [`a signal`, { signal: `SIGKILL`, code: 137 }, `killed by SIGKILL`],
    [`the deadline`, { timedOut: true, signal: `SIGTERM` }, `hit the 15 min deadline`],
  ] as const
) {
  Deno.test(`a group stopped by ${how} lists its cause and the tests that had failed`, () => {
    expect(listed(ran(KILLED, more))).toEqual([
      `apps/a libs: ${cause}`,
      `a/kill.test.ts fails first`,
      `plain serial test`,
    ])
  })
}

Deno.test(`any other failure names the group's paths and exit code`, () => {
  // A stack trace a test printed is not a file that failed to load.
  const output = `    at file:///repo/a/one.test.ts:2:40\nerror: No test modules found\n`
  expect(listed(ran(output))).toEqual([`apps/a libs: exit code 1`])
})

Deno.test(`a group that passed lists nothing`, () => {
  const output = `ok | 1 passed | 0 failed (1ms)`
  expect(listed(ran(output, { success: true, code: 0 }))).toEqual([])
})
