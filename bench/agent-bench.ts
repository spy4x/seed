/// <reference lib="deno.ns" />
/**
 * The agent benchmark: runs one standard task with a fresh Claude Code agent on a clean copy of
 * Seed, grades the result and appends one row to `bench/results.csv`. `bench/README.md` says how
 * to run it and how to read the results.
 *
 *   deno task agent-bench --task bug              one run of one task
 *   deno task agent-bench --task all --repeat 3   the full benchmark: every task, three times
 *   deno task agent-bench --self-test bug         grades the task without and with its answer
 */
import { dirname, fromFileUrl, join } from "@std/path"
import { denoFileSystem } from "@spy4x/platform/server/deno-fs"
import { runCommand } from "@spy4x/platform/server/run-command"
import { type BenchTask, type Prepared, type TaskDeps, TASKS } from "./tasks.ts"

/** What one agent run cost, read from Claude Code's `stream-json` output. */
export interface AgentUsage {
  model: string
  turns: number
  toolCalls: number
  inputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  outputTokens: number
  /** Undefined when the stream has no result: Claude Code reports no price without it. */
  costUsd: number | undefined
  /** The agent's last message. */
  answer: string
  /** False when the stream has no final result: the agent was stopped or crashed. */
  finished: boolean
}

/** Reads the usage out of a `claude -p --output-format stream-json --verbose` transcript. */
export function parseStream(stream: string): AgentUsage {
  const usage: AgentUsage = {
    model: ``,
    turns: 0,
    toolCalls: 0,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    costUsd: undefined,
    answer: ``,
    finished: false,
  }
  // One API message can arrive as several `assistant` events, each with the same usage.
  const messages = new Map<string, Record<string, number | undefined>>()
  for (const line of stream.split(`\n`)) {
    if (!line.startsWith(`{`)) continue
    let event
    try {
      event = JSON.parse(line)
    } catch {
      continue
    }
    if (event.type === `system` && event.subtype === `init`) usage.model = event.model ?? ``
    if (event.type === `assistant`) {
      if (event.message?.id) messages.set(event.message.id, event.message.usage ?? {})
      for (const block of event.message?.content ?? []) {
        if (block.type === `tool_use`) usage.toolCalls++
        if (block.type === `text`) usage.answer = block.text
      }
    }
    if (event.type === `result`) {
      usage.finished = true
      usage.turns = event.num_turns ?? 0
      usage.costUsd = event.total_cost_usd ?? 0
      usage.inputTokens = event.usage?.input_tokens ?? 0
      usage.cacheReadTokens = event.usage?.cache_read_input_tokens ?? 0
      usage.cacheWriteTokens = event.usage?.cache_creation_input_tokens ?? 0
      usage.outputTokens = event.usage?.output_tokens ?? 0
      if (typeof event.result === `string` && event.result) usage.answer = event.result
    }
  }
  if (!usage.finished) {
    usage.turns = messages.size
    for (const tokens of messages.values()) {
      usage.inputTokens += tokens.input_tokens ?? 0
      usage.cacheReadTokens += tokens.cache_read_input_tokens ?? 0
      usage.cacheWriteTokens += tokens.cache_creation_input_tokens ?? 0
      usage.outputTokens += tokens.output_tokens ?? 0
    }
  }
  return usage
}

/** The `cost_usd` cell: empty, not `0.00`, when the run has no price. */
export function costCell(usage: AgentUsage) {
  return usage.costUsd?.toFixed(2) ?? ``
}

/** The columns of `bench/results.csv`, in order. */
export const COLUMNS = [
  `date`,
  `commit`,
  `task`,
  `model`,
  `passed`,
  `minutes`,
  `turns`,
  `tool_calls`,
  `input_tokens`,
  `cache_read_tokens`,
  `cache_write_tokens`,
  `output_tokens`,
  `cost_usd`,
  `load`,
  `note`,
] as const

/** One results row as a CSV line; text with a comma or a quote is quoted. */
export function csvRow(values: Record<(typeof COLUMNS)[number], string | number | boolean>) {
  return COLUMNS.map((column) => {
    const text = String(values[column])
    return /[",\n]/.test(text) ? `"${text.replaceAll(`"`, `""`)}"` : text
  }).join(`,`)
}

/**
 * The environment the agent starts with: only what a shell and the tools need. The caller's own
 * agent settings (a parent Claude Code session, plugins, personal instructions) stay out, so every
 * run starts the same fresh agent.
 */
export function agentEnv(env: Record<string, string | undefined>): Record<string, string> {
  const keep = [`HOME`, `USER`, `LANG`, `TERM`, `TMPDIR`, `XDG_RUNTIME_DIR`, `DENO_DIR`]
  const out: Record<string, string> = {}
  for (const name of [...keep, `CONTAINER_PROVIDER`, `DOCKER_HOST`, `HEAVY_SH`]) {
    if (env[name]) out[name] = env[name]
  }
  // Drop PATH entries inside `.claude`: they hold a parent session's command wrappers.
  out.PATH = (env.PATH ?? ``).split(`:`).filter((entry) => !entry.includes(`/.claude/`)).join(`:`)
  return out
}

const ROOT = dirname(dirname(fromFileUrl(import.meta.url)))
const RESULTS = join(ROOT, `bench`, `results.csv`)

/** The command line's `--name value` pairs, with the defaults filled in. */
export function readFlags(argv: string[]): Record<string, string | undefined> {
  const flags: Record<string, string | undefined> = { model: `opus`, commit: `HEAD`, repeat: `1` }
  for (let index = 0; index < argv.length; index += 2) {
    flags[argv[index].replace(/^--/, ``)] = argv[index + 1]
  }
  return flags
}

/** How long one command of the runner or of a task's check may take. */
const COMMAND_MINUTES = 45

/**
 * Every command of the runner carries this variable with the copy's folder. It survives `setsid`, a
 * process group of its own and a `cd`, so `stopRun` finds what the agent left running.
 */
const MARKER = `SEED_BENCH_RUN`

/** Thrown when a command ran out of time, so a grade can tell it from a bug in the benchmark. */
class TimedOut extends Error {}

/**
 * Puts a deadline on a command. GNU `timeout` first asks the command's process group to stop, then
 * kills it 5 minutes later. The wait gives `e2e:local` time to run its own cleanup, which stops the
 * servers and containers it started in process groups of their own.
 */
function withDeadline(minutes: number, command: string[]): string[] {
  return [`timeout`, `--kill-after=300s`, `${Math.round(minutes * 60)}s`, ...command]
}

/**
 * True when `timeout` stopped the command: exit 124 or 137 and the time is up. The time check
 * matters because a command killed for another reason, such as running out of memory, also
 * exits 137.
 */
function ranOutOfTime(code: number, started: number, minutes: number) {
  return [124, 137].includes(code) && Date.now() - started >= minutes * 60_000
}

/**
 * Runs a command and returns its result. A non-zero exit is returned, not thrown, but a command
 * still running after `minutes` is stopped and throws `TimedOut`, so one hung step fails its run,
 * not the whole benchmark.
 */
async function run(
  dir: string,
  command: string,
  args: string[],
  env?: Record<string, string>,
  minutes = COMMAND_MINUTES,
) {
  const started = Date.now()
  const result = await runCommand(
    withDeadline(minutes, [`env`, `${MARKER}=${dir}`, command, ...args]),
    { cwd: dir, env },
  )
  if (ranOutOfTime(result.code, started, minutes)) {
    throw new TimedOut(`${[command, ...args].join(` `)} did not finish in ${minutes} min`)
  }
  return result
}

const deps: TaskDeps = { fs: denoFileSystem, run }
const IDENTITY = [`-c`, `user.name=bench`, `-c`, `user.email=bench@example.com`]

/**
 * Prepares the task and folds it into the copy's one commit, so `git status` shows only the
 * agent's changes. The reflog and the old commit are then dropped: without that, `git reflog`
 * would show the clean code and give a planted fault away.
 */
async function prepareIn(task: BenchTask, dir: string): Promise<Prepared> {
  const prepared = await task.prepare(dir, deps)
  for (
    const args of [
      [`add`, `-A`],
      [...IDENTITY, `commit`, `-q`, `--amend`, `--no-edit`],
      [`reflog`, `expire`, `--expire=now`, `--all`],
      [`gc`, `-q`, `--prune=now`],
    ]
  ) {
    const step = await run(dir, `git`, args)
    if (!step.success) throw new Error(`git ${args.join(` `)} failed: ${step.stderr}`)
  }
  return prepared
}

/**
 * The processes that carry the marker of `dir`. It asks `grep` for the processes whose environment
 * has exactly that entry, because Deno reads `/proc` only with `--allow-all`. Without `/proc` grep
 * finds nothing. A process that is replacing itself (`exec`) has no environment for a moment, so
 * one scan can miss it.
 */
export async function processesOf(dir: string): Promise<number[]> {
  const { stdout } = await runCommand([
    `sh`,
    `-c`,
    `grep -lazxF -- "$1" /proc/[0-9]*/environ 2>/dev/null`,
    `sh`,
    `${MARKER}=${dir}`,
  ])
  return [...stdout.matchAll(/\/proc\/(\d+)\/environ/g)].map((match) => Number(match[1]))
    .filter((pid) => pid !== Deno.pid)
}

/**
 * Stops every process that carries the marker of `dir`: SIGTERM, then SIGKILL after 100 scans.
 * After five empty scans, check whether a previously seen process could still be running.
 * It gives up after 150 scans, even if a process is left.
 */
export async function stopRun(dir: string, find = processesOf) {
  const send = (pids: number[], signal: Deno.Signal) => {
    for (const pid of pids) {
      try {
        Deno.kill(pid, signal)
      } catch { /* already gone */ }
    }
  }
  const initial = await find(dir)
  const seen = new Set(initial)
  send(initial, `SIGTERM`)
  for (let scan = 1, empty = 0; scan <= 150; scan++) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    const pids = await find(dir)
    for (const pid of pids) seen.add(pid)
    if (scan > 100) send(pids, `SIGKILL`)
    empty = pids.length === 0 ? empty + 1 : 0
    if (empty < 5) continue
    if (!seen.size) break
    // A reused PID may prolong the search, but only a fresh marker match may receive a signal.
    const { code } = await runCommand([
      `sh`,
      `-c`,
      `for file do
         if [ -e "$file" ] && ! grep -qs '^State:[[:space:]]*Z' "$file"; then exit 0; fi
       done
       exit 1`,
      `sh`,
      ...Array.from(seen, (pid) => `/proc/${pid}/status`),
    ])
    if (code === 1) break // Every PID has disappeared or is a zombie.
    empty = 0
  }
}

/** The copies that exist now, so a signal can clean them up. */
const liveCopies = new Set<string>()

/** True once Ctrl+C or SIGTERM started the clean-up. */
let stopping = false

/**
 * Never settles after a stop signal, so a run the signal killed writes no row and the benchmark
 * does not exit before the signal handler: only the handler exits, with 130 or 143.
 */
const halted = () => stopping ? new Promise<never>(() => {}) : undefined

/** Stops what runs in a copy, then deletes it. */
async function dropCopy(dir: string) {
  await stopRun(dir)
  await Deno.remove(dir, { recursive: true }).catch(ignoreNotFound)
  liveCopies.delete(dir)
}

/** Makes a clean copy of Seed at `commit` with a one-commit history of its own. */
async function copyOfSeed(commit: string): Promise<string> {
  const dir = await Deno.makeTempDir({ prefix: `seed-bench-` })
  liveCopies.add(dir)
  try {
    await fillCopy(dir, commit)
  } catch (error) {
    await dropCopy(dir)
    throw error
  }
  return dir
}

/** The benchmark's files that a copy leaves out. */
const HIDDEN = [`agent-bench.ts`, `agent-bench.test.ts`, `tasks.ts`]

function ignoreNotFound(error: unknown) {
  if (!(error instanceof Deno.errors.NotFound)) throw error
}

/** Extracts Seed at `commit` into `dir`, without the benchmark's code, and commits it there. */
async function fillCopy(dir: string, commit: string) {
  // Runs in the copy, so the run's marker covers the `tar` and a signal stops it.
  const archive = await run(dir, `sh`, [
    `-c`,
    `git -C "$3" archive "$1" | tar -x -C "$2"`,
    `sh`,
    commit,
    dir,
    ROOT,
  ])
  if (!archive.success) throw new Error(`git archive failed: ${archive.stderr}`)
  // The benchmark's own code names every planted fault and its fix, so the agent must not see it.
  // The folder stays, with its README, because the unit tests list it as a path.
  // A commit from before the benchmark has none of them.
  for (const file of HIDDEN) await Deno.remove(join(dir, `bench`, file)).catch(ignoreNotFound)
  for (
    const args of [
      [`init`, `-q`],
      [`add`, `-A`],
      [...IDENTITY, `commit`, `-q`, `-m`, `Seed`],
    ]
  ) {
    const step = await run(dir, `git`, args)
    if (!step.success) throw new Error(`git ${args.join(` `)} failed: ${step.stderr}`)
  }
  await denoFileSystem.appendText(join(dir, `.git/info/exclude`), `.bench/\n`)
}

/** Runs one task once with a fresh agent and appends its row. */
async function benchOnce(task: BenchTask, commit: string, model: string): Promise<string> {
  const dir = await copyOfSeed(commit)
  try {
    const prepared = await prepareIn(task, dir)
    const load = Deno.loadavg()[0]
    const started = Date.now()
    const agent = await runCommand(
      withDeadline(task.minutes, [
        `env`,
        `-i`,
        `${MARKER}=${dir}`,
        ...Object.entries(agentEnv(Deno.env.toObject())).map(([name, value]) => `${name}=${value}`),
        `claude`,
        `-p`,
        prepared.prompt,
        `--model`,
        model,
        `--output-format`,
        `stream-json`,
        `--verbose`,
        `--setting-sources`,
        `project`,
        `--strict-mcp-config`,
        `--no-session-persistence`,
        `--dangerously-skip-permissions`,
      ]),
      { cwd: dir },
    )
    // A server the agent left running must not affect the grade or hang it.
    await stopRun(dir)
    const minutes = (Date.now() - started) / 60_000
    const usage = parseStream(agent.stdout)
    const stopped = ranOutOfTime(agent.code, started, task.minutes)
    // A grade step that runs out of time fails this run, and the benchmark goes on. Any other
    // error is a bug in the benchmark and stops it.
    const grade = usage.finished
      ? await prepared.grade(usage.answer).catch((error) => {
        if (!(error instanceof TimedOut)) throw error
        return { passed: false, note: error.message }
      })
      : { passed: false, note: stopped ? `stopped after ${task.minutes} min` : `no result` }
    await halted()
    const row = csvRow({
      date: new Date().toISOString().slice(0, 10),
      commit: commit.slice(0, 12),
      task: task.name,
      model: usage.model || model,
      passed: grade.passed,
      minutes: minutes.toFixed(1),
      turns: usage.turns,
      tool_calls: usage.toolCalls,
      input_tokens: usage.inputTokens,
      cache_read_tokens: usage.cacheReadTokens,
      cache_write_tokens: usage.cacheWriteTokens,
      output_tokens: usage.outputTokens,
      cost_usd: costCell(usage),
      load: load.toFixed(1),
      note: grade.note,
    })
    if (!await denoFileSystem.exists(RESULTS)) {
      await denoFileSystem.writeText(RESULTS, `${COLUMNS.join(`,`)}\n`)
    }
    await denoFileSystem.appendText(RESULTS, `${row}\n`)
    return row
  } finally {
    await dropCopy(dir)
  }
}

/** Grades a task with no change (must fail) and with its reference solution (must pass). */
async function selfTest(task: BenchTask, commit: string): Promise<boolean> {
  const dir = await copyOfSeed(commit)
  try {
    const prepared = await prepareIn(task, dir)
    const without = await prepared.grade(``)
    const answer = await prepared.solve()
    const withAnswer = await prepared.grade(answer)
    await halted()
    console.log(
      `${task.name} without the answer: ${without.passed ? `PASSED` : `failed`}, ` +
        `${without.note}`,
    )
    console.log(
      `${task.name} with the answer: ${withAnswer.passed ? `passed` : `FAILED`}, ` +
        `${withAnswer.note}`,
    )
    return !without.passed && withAnswer.passed
  } finally {
    await dropCopy(dir)
  }
}

if (import.meta.main) {
  const args = readFlags(Deno.args)
  const pick = (name: string | undefined) =>
    name === `all` ? [...TASKS] : TASKS.filter((task) => task.name === name)
  const resolved = await run(ROOT, `git`, [`rev-parse`, `${args.commit}^{commit}`])
  const commit = resolved.stdout.trim()
  const tasks = pick(args[`self-test`] ?? args.task)
  const repeat = Number(args.repeat)
  if (!resolved.success || tasks.length === 0 || !Number.isInteger(repeat) || repeat < 1) {
    console.error(
      `Usage: deno task agent-bench --task <${TASKS.map((t) => t.name).join(`|`)}|all> ` +
        `[--repeat 3] [--model opus] [--commit HEAD], or --self-test <task|all>`,
    )
    Deno.exit(1)
  }
  for (const [signal, code] of [[`SIGINT`, 130], [`SIGTERM`, 143]] as const) {
    Deno.addSignalListener(signal, async () => {
      if (stopping) return
      stopping = true
      for (const dir of [...liveCopies]) await dropCopy(dir)
      Deno.exit(code)
    })
  }
  let ok = true
  if (args[`self-test`]) {
    for (const task of tasks) {
      await halted()
      ok = await selfTest(task, commit) && ok
    }
  } else {
    for (let round = 0; round < repeat; round++) {
      for (const task of tasks) {
        await halted()
        console.log(await benchOnce(task, commit, args.model ?? `opus`))
      }
    }
  }
  await halted()
  Deno.exit(ok ? 0 : 1)
}
