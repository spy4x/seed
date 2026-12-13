/**
 * Checks whether steps in one Woodpecker CI stage install packages into the shared checkout at the
 * same time or beside `check` (spy4x/seed#1179, spy4x/seed#1621).
 *
 * With `"nodeModulesDir": "auto"` in `deno.jsonc`, any `deno task` populates `node_modules` before
 * running its command when `node_modules` is missing. Even `deno task --node-modules-dir=none`
 * does not guarantee zero writes, because a Deno command inside the task still reads `deno.jsonc`.
 * Every `deno task` before an earlier stage has run root `deno install` therefore counts as
 * installing, while after `install` only `deno install` and tasks whose command runs `deno install`
 * still count.
 */

/** A task definition in `deno.jsonc`. */
export type TaskDefinition = string | { command?: string }

/** The subset of a Woodpecker step the stage-install guard inspects. */
export interface StageStep {
  commands?: string[]
}

/** A stage where installing steps collide or run beside `check`. */
export interface StageInstallViolation {
  stage: string[]
  installers: { step: string; reason: string }[]
  besideCheck: boolean
  message: string
}

const TASK_VALUE_FLAGS = new Set([`--cwd`, `-c`, `--config`, `-f`, `--filter`, `-j`, `--jobs`])
const DENO_INSTALL_RE = /\bdeno\s+install(?:\s|$)/
const DENO_TASK_RE = /\bdeno\s+task(?:\s+(.*))?$/

/** Task names from `deno.jsonc` whose command runs `deno install`. */
export function tasksRunningDenoInstall(
  tasks: Record<string, TaskDefinition>,
): Set<string> {
  return new Set(
    Object.entries(tasks)
      .filter(([, task]) =>
        DENO_INSTALL_RE.test(typeof task === `string` ? task : task.command ?? ``)
      )
      .map(([name]) => name),
  )
}

function commandLines(step: StageStep | undefined): string[] {
  return (step?.commands ?? [])
    .flatMap((block) => block.split(`\n`))
    .map((line) => line.trim())
    .filter((line) => line !== `` && !line.startsWith(`#`))
}

function taskNameFromArgs(rawArgs: string): string | undefined {
  const tokens = rawArgs.trim().split(/\s+/).filter(Boolean)
  let i = 0
  while (i < tokens.length && tokens[i].startsWith(`-`)) {
    if (tokens[i] === `--`) {
      i++
      break
    }
    if (TASK_VALUE_FLAGS.has(tokens[i])) i++
    i++
  }
  return tokens[i]
}

function stepInstallReason(
  step: StageStep | undefined,
  installingTasks: ReadonlySet<string>,
  nodeModulesReady: boolean,
): string | null {
  let autoInstallReason: string | null = null
  for (const line of commandLines(step)) {
    const clean = line.replace(/\s+#[^'"]*$/, ``)
    for (const segment of clean.split(/&&|\|\||[;|&(){}]/)) {
      const part = segment.trim()
      if (!part) continue
      if (DENO_INSTALL_RE.test(part)) return `runs \`deno install\``
      const match = DENO_TASK_RE.exec(part)
      if (!match) continue
      const taskName = taskNameFromArgs(match[1] ?? ``)
      if (taskName && installingTasks.has(taskName)) {
        return `runs \`deno task ${taskName}\`, whose command runs \`deno install\``
      }
      if (!nodeModulesReady && !autoInstallReason) {
        autoInstallReason = taskName
          ? `runs \`deno task ${taskName}\` before \`install\`, which writes \`node_modules\` under \`nodeModulesDir: "auto"\``
          : `runs \`deno task\` before \`install\`, which writes \`node_modules\` under \`nodeModulesDir: "auto"\``
      }
    }
  }
  return autoInstallReason
}

function populatesRootNodeModules(step: StageStep | undefined): boolean {
  let changedDir = false
  for (const line of commandLines(step)) {
    const clean = line.replace(/\s+#[^'"]*$/, ``)
    for (const segment of clean.split(/&&|\|\||[;|&(){}]/)) {
      const part = segment.trim()
      if (!part) continue
      if (/\bcd\s+/.test(part)) changedDir = true
      else if (!changedDir && DENO_INSTALL_RE.test(part)) return true
    }
  }
  return false
}

/**
 * Finds stages in `stageOrder` where more than one step installs packages into the shared
 * checkout, or where any step installs beside `check`.
 */
export function stageInstallViolations(
  stageOrder: string[][],
  steps: Record<string, StageStep>,
  installingTasks: ReadonlySet<string>,
  file = `.woodpecker/ci.yml`,
): StageInstallViolation[] {
  const violations: StageInstallViolation[] = []
  let nodeModulesReady = false
  for (const stage of stageOrder) {
    const installers: { step: string; reason: string }[] = []
    for (const name of stage) {
      const reason = stepInstallReason(steps[name], installingTasks, nodeModulesReady)
      if (reason) installers.push({ step: name, reason })
    }
    const besideCheck = stage.includes(`check`)
    const most = besideCheck ? 0 : 1
    if (installers.length > most) {
      const detail = installers.map(({ step, reason }) => `${step} (${reason})`).join(`, `)
      const message = besideCheck
        ? `In ${file}, stage [${
          stage.join(`, `)
        }] installs packages beside check (${detail}): move the installing step out of check's stage so check does not read half-written files.`
        : `In ${file}, stage [${
          stage.join(`, `)
        }] has ${installers.length} steps installing packages into the shared checkout (${detail}): depend on install or run the underlying command directly instead of deno task.`
      violations.push({ stage, installers, besideCheck, message })
    }
    if (stage.some((name) => populatesRootNodeModules(steps[name]))) {
      nodeModulesReady = true
    }
  }
  return violations
}
