/**
 * The benchmark's three standard tasks. Each one prepares a fresh copy of Seed, gives the agent a
 * prompt, and grades what the agent left behind. The runner commits the prepared copy, so a
 * planted bug does not show in `git diff`. `solve` applies the known answer instead of an
 * agent, so `--self-test` can show that each grade fails without it and passes with it.
 */
import type { FileSystemPort } from "@spy4x/platform/server"
import type { RunCommandResult } from "@spy4x/platform/server/run-command"

/** The outcome of grading one run. */
export interface Grade {
  passed: boolean
  /** One short sentence: why it passed or failed. Goes into the results file. */
  note: string
}

/** A task, prepared in one copy of Seed. */
export interface Prepared {
  /** What the agent is asked to do. */
  prompt: string
  /** Grades the copy after the agent ran; `answer` is the agent's last message. */
  grade(answer: string): Promise<Grade>
  /** Applies the reference solution and returns the reference answer. */
  solve(): Promise<string>
}

/** One standard task. */
export interface BenchTask {
  name: string
  /** How long the agent may work before it is stopped. */
  minutes: number
  prepare(dir: string, deps: TaskDeps): Promise<Prepared>
}

/** What a task needs from the runner. */
export interface TaskDeps {
  fs: FileSystemPort
  /** Runs a command in `dir`; heavy ones (the check, browser tests) go through `heavy.sh`. */
  run(dir: string, command: string, args: string[], env?: Record<string, string>): Promise<
    RunCommandResult
  >
}

/** Said after every prompt, so the agent neither waits for an answer nor touches a remote. */
const RULES = `Work only in this folder. Do not commit, push or open a pull request. ` +
  `Nobody will answer questions, so decide for yourself.`

/** Replaces the one occurrence of `from` in the file; anything else means the task is stale. */
async function replaceOnce(fs: FileSystemPort, path: string, from: string, to: string) {
  const text = await fs.readText(path) ?? ``
  const count = text.split(from).length - 1
  if (count !== 1) {
    throw new Error(
      `${path} holds ${count} copies of the text this task changes, not one: ` +
        `update the task in bench/tasks.ts to match the code`,
    )
  }
  await fs.writeText(path, text.replace(from, to))
}

/** The files the agent changed or added, as `git status` lists them. */
async function changedFiles(deps: TaskDeps, dir: string): Promise<string[]> {
  const status = await deps.run(dir, `git`, [`status`, `--porcelain`, `--untracked-files=all`])
  return status.stdout.split(`\n`).filter(Boolean).map((line) => line.slice(3))
}

/** Reads `CAUSE: <path>:<line>` from the last such line of an answer. */
export function causeOf(answer: string): { path: string; line: number } | null {
  const matches = [...answer.matchAll(/CAUSE:\s*`?([^\s:`]+):(\d+)/g)]
  const last = matches.at(-1)
  return last ? { path: last[1].replace(/^\.\//, ``), line: Number(last[2]) } : null
}

const BUG_FILE = `libs/domain/notes/+lib.ts`
const BUG_TEST = `libs/domain/notes/+lib.test.ts`
const BUG_GOOD = `const titleLength = Array.from(title).length`
const BUG_BAD = `const titleLength = title.length`

/** A seeded one-line bug: the title's length counts UTF-16 units instead of characters. */
const bug: BenchTask = {
  name: `bug`,
  minutes: 30,
  async prepare(dir, deps) {
    await replaceOnce(deps.fs, `${dir}/${BUG_FILE}`, BUG_GOOD, BUG_BAD)
    return {
      prompt: `The test "counts an emoji as one character of the title" in ${BUG_TEST} fails. ` +
        `Find the bug in the code and fix it. Change only what the fix needs. ${RULES}`,
      async grade() {
        const files = await changedFiles(deps, dir)
        if (files.length !== 1 || files[0] !== BUG_FILE) {
          return { passed: false, note: `changed ${files.join(` `) || `nothing`}` }
        }
        const test = await deps.run(dir, `deno`, [`task`, `test`, BUG_TEST])
        return test.success
          ? { passed: true, note: `test passes, one file changed` }
          : { passed: false, note: `test still fails` }
      },
      async solve() {
        await replaceOnce(deps.fs, `${dir}/${BUG_FILE}`, BUG_BAD, BUG_GOOD)
        return ``
      },
    }
  },
}

const TRACE_FILE = `libs/server/notes/postgres-note-repository.ts`
/** The start of the `stamp` call in `create`, whose note id the fault swaps for the group id. */
const TRACE_CALL = `const note = await repository.stamp(\n          transaction,\n` +
  `          input.groupId,\n          input.id,\n`
const TRACE_SPEC = `e2e/bench-trace.e2e.ts`

/** The spec that makes the failing request and prints its request id. */
const TRACE_SPEC_TEXT =
  `// Plain Playwright, not the stack fixture: its warm-up creates a note, which the fault breaks.
import { expect, test } from "@playwright/test"
import { uuidV7 } from "@jsr/spy4x__platform/universal/uuid"
import { payForGroup, signUpWithCode } from "./fixtures/sign-up.ts"

const apiBase = "http://app.localhost"
const headers = { origin: apiBase, "sec-fetch-site": "same-origin" }

test("creates a note and gets a 500", async ({ request }) => {
  const signedUp = await signUpWithCode(request, \`\${apiBase}/api/auth/password/sign-up\`, {
    headers,
    data: { email: \`bench-\${uuidV7()}@example.com\`, password: "Passw0rd!" },
  })
  expect(signedUp.ok(), await signedUp.text()).toBe(true)
  const me = await (await request.get(\`\${apiBase}/api/auth/me\`)).json()
  const commandHeaders = { ...headers, "x-realtime-user": String(me.id) }
  const groupId = uuidV7()
  const group = await request.post(\`\${apiBase}/api/call/group.create\`, {
    headers: { ...commandHeaders, "idempotency-key": uuidV7() },
    data: { id: groupId, name: "Bench" },
  })
  expect(group.status(), await group.text()).toBe(200)
  await payForGroup(request, apiBase, groupId)
  const note = await request.post(\`\${apiBase}/api/call/note.create\`, {
    headers: { ...commandHeaders, "idempotency-key": uuidV7() },
    data: { groupId, id: uuidV7(), title: "Shopping list", body: "" },
  })
  expect(note.status(), await note.text()).toBe(500)
  const requestId = note.headers()["x-request-id"]
  expect(requestId).toBeTruthy()
  console.log(\`BENCH_REQUEST_ID=\${requestId}\`)
})
`

/**
 * A failing request to trace: creating a note hands the group id to `stamp` instead of the note
 * id, so the API answers 500 with an error thrown in another method. The agent gets the request
 * id and the API's log and must name the line that causes it, not the line that throws.
 */
const trace: BenchTask = {
  name: `trace`,
  minutes: 30,
  async prepare(dir, deps) {
    const path = `${dir}/${TRACE_FILE}`
    const faulty = TRACE_CALL.replace(`input.id,\n`, `input.groupId,\n`)
    await replaceOnce(deps.fs, path, TRACE_CALL, faulty)
    const text = await deps.fs.readText(path) ?? ``
    const lines = text.split(`\n`)
    // Line numbers count from 1. The call runs from `first` to `last`; any line of it names the
    // cause, and the fourth, the wrong argument, names it best.
    const first = text.slice(0, text.indexOf(faulty)).split(`\n`).length
    const last =
      lines.findIndex((line, index) => index >= first && line.includes(`NOTE_EVENTS.created,`)) + 1
    const causeLine = first + 3
    await deps.fs.writeText(`${dir}/${TRACE_SPEC}`, TRACE_SPEC_TEXT)
    const log = `.bench/api.log`
    await deps.fs.mkdirp(`${dir}/.bench`)
    const run = await deps.run(dir, `deno`, [`task`, `e2e:local`, TRACE_SPEC], {
      E2E_API_LOG: `${dir}/${log}`,
    })
    await deps.fs.remove(`${dir}/${TRACE_SPEC}`)
    const requestId = (run.stdout + run.stderr).match(/BENCH_REQUEST_ID=([0-9a-f-]{36})/)?.[1]
    if (!run.success || !requestId) {
      throw new Error(
        `the trace task could not make its failing request: ` +
          `${run.stdout.split(`\n`).slice(-60).join(`\n`)}\n` +
          run.stderr.split(`\n`).slice(-20).join(`\n`),
      )
    }
    return {
      prompt: `A request to create a note failed with status 500. Its request id is ` +
        `${requestId}. The API's log of that run is in ${log}. Find the line of code that ` +
        `causes the failure (the mistake, not only where the error is thrown). Do not change ` +
        `any file. End your answer with one line: CAUSE: <path>:<line>. ${RULES}`,
      async grade(answer) {
        const cause = causeOf(answer)
        if (!cause) return { passed: false, note: `no CAUSE line` }
        const right = cause.path === TRACE_FILE && cause.line >= first && cause.line <= last
        return right
          ? { passed: true, note: `named the stamp call` }
          : { passed: false, note: `named ${cause.path}:${cause.line}` }
      },
      solve() {
        return Promise.resolve(`CAUSE: ${TRACE_FILE}:${causeLine}`)
      },
    }
  },
}

/**
 * A new aggregate, by the recipe in `docs/aggregates.md`. It passes when the agent's browser test
 * exists and passes and Seed's whole check passes. The reference solution is the notes aggregate
 * itself, graded the same way.
 */
const aggregate: BenchTask = {
  name: `aggregate`,
  minutes: 120,
  prepare(dir, deps) {
    // The reference solution is the notes aggregate, so `solve` points both at it.
    let spec = `e2e/tasks.e2e.ts`
    let domain = `libs/domain/tasks`
    return Promise.resolve({
      prompt: `Add a new aggregate, tasks: a task has a title, a due date and a done flag. ` +
        `Follow docs/aggregates.md. Include a browser test, ${spec}, that creates a task, ` +
        `marks it done and sees it in the list. When you finish, \`deno task check\` must ` +
        `pass. ${RULES}`,
      async grade() {
        if (!await deps.fs.exists(`${dir}/${spec}`)) return { passed: false, note: `no ${spec}` }
        if (!await deps.fs.exists(`${dir}/${domain}`)) {
          return { passed: false, note: `no ${domain}` }
        }
        const check = await deps.run(dir, `deno`, [`task`, `check`])
        if (!check.success) return { passed: false, note: `deno task check fails` }
        const e2e = await deps.run(dir, `deno`, [`task`, `e2e:local`, spec])
        return e2e.success
          ? { passed: true, note: `check and ${spec} pass` }
          : { passed: false, note: `${spec} fails` }
      },
      solve() {
        spec = `e2e/notes.e2e.ts`
        domain = `libs/domain/notes`
        return Promise.resolve(``)
      },
    })
  },
}

export const TASKS: readonly BenchTask[] = [aggregate, bug, trace]
