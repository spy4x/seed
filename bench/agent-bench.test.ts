import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import {
  agentEnv,
  COLUMNS,
  costCell,
  csvRow,
  parseStream,
  processesOf,
  readFlags,
  stopRun,
} from "./agent-bench.ts"
import { causeOf } from "./tasks.ts"

const STREAM = [
  `{"type":"system","subtype":"init","model":"claude-test-1"}`,
  `{"type":"assistant","message":{"content":[{"type":"text","text":"Looking."},` +
  `{"type":"tool_use","name":"Read"}]}}`,
  `{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash"},` +
  `{"type":"tool_use","name":"Edit"}]}}`,
  `not json`,
  `{"type":"result","num_turns":4,"total_cost_usd":1.25,"result":"Fixed it.",` +
  `"usage":{"input_tokens":10,"cache_read_input_tokens":2000,` +
  `"cache_creation_input_tokens":300,"output_tokens":40}}`,
].join(`\n`)

describe(`parseStream`, () => {
  it(`reads the model, the tool calls, the tokens, the cost and the last answer`, () => {
    expect(parseStream(STREAM)).toEqual({
      model: `claude-test-1`,
      turns: 4,
      toolCalls: 3,
      inputTokens: 10,
      cacheReadTokens: 2000,
      cacheWriteTokens: 300,
      outputTokens: 40,
      costUsd: 1.25,
      answer: `Fixed it.`,
      finished: true,
    })
  })

  it(`marks a stream without a result as unfinished`, () => {
    const usage = parseStream(STREAM.split(`\n`).slice(0, 3).join(`\n`))
    expect(usage.finished).toBe(false)
    expect(usage.toolCalls).toBe(3)
  })
})

describe(`parseStream without a result`, () => {
  const usage = (output: number) => ({
    input_tokens: 1,
    cache_read_input_tokens: 10,
    cache_creation_input_tokens: 100,
    output_tokens: output,
  })
  const assistant = (id: string, output: number, block: string) =>
    JSON.stringify({
      type: `assistant`,
      message: { id, usage: usage(output), content: [{ type: block, text: `t`, name: `Read` }] },
    })
  const cut = [
    assistant(`m1`, 5, `text`),
    assistant(`m1`, 7, `tool_use`),
    assistant(`m2`, 3, `text`),
  ].join(`\n`)

  it(`sums the usage of each message id once, counts the ids as turns, and has no price`, () => {
    const parsed = parseStream(cut)
    expect(parsed).toMatchObject({
      turns: 2,
      inputTokens: 2,
      cacheReadTokens: 20,
      cacheWriteTokens: 200,
      outputTokens: 10,
      costUsd: undefined,
      finished: false,
    })
  })

  it(`lets the result event's totals win over the sums`, () => {
    const parsed = parseStream(`${cut}\n${STREAM.split(`\n`).at(-1)}`)
    expect(parsed).toMatchObject({ turns: 4, inputTokens: 10, outputTokens: 40, costUsd: 1.25 })
  })

  it(`writes an empty cost cell for an unfinished run, never 0.00`, () => {
    expect(costCell(parseStream(cut))).toBe(``)
    expect(costCell(parseStream(STREAM))).toBe(`1.25`)
  })
})

describe(`stopRun`, () => {
  /** Starts a shell and waits until the script prints `ready`, so its traps are set. */
  const start = async (marker: string, script: string, own = false) => {
    const child = new Deno.Command(`env`, {
      args: [
        `SEED_BENCH_RUN=${marker}`,
        ...(own ? [`setsid`] : []),
        `sh`,
        `-c`,
        script,
      ],
      stdout: `piped`,
      stderr: `null`,
    }).spawn()
    const { value } = await child.stdout.pipeThrough(new TextDecoderStream()).getReader().read()
    expect(value).toBe(`ready\n`)
    return child
  }
  /** Ends `child` with `SIGINT`, which is how it ends only if nothing stopped it before. */
  const stillRuns = async (child: Deno.ChildProcess) => {
    child.kill(`SIGINT`)
    return (await child.status).signal === `SIGINT`
  }
  const goneWithin = (child: Deno.ChildProcess, ms: number) =>
    Promise.race([
      child.status.then(() => true),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
    ])

  it(`stops a SIGTERM-resistant process after repeated misses and spares a longer marker`, async () => {
    const dir = await Deno.makeTempDir({ prefix: `seed-bench-test-` })
    const children: Deno.ChildProcess[] = []
    try {
      // On busy hosts the process scans can take over a minute. Keep both PIDs alive until killed.
      children.push(await start(dir, `trap "" TERM; echo ready; exec sleep 600`, true))
      children.push(await start(`${dir}x`, `echo ready; exec sleep 600`))
      const [mine, other] = children
      // #3544: miss once, see the child, then miss it for the entire quiet period.
      let scans = 0
      let missAfter = 0
      await stopRun(dir, async (run) => {
        scans++
        if (scans === 2 || (missAfter && scans <= missAfter + 5)) return []
        const pids = await processesOf(run)
        if (scans > 2 && !missAfter && pids.includes(mine.pid)) missAfter = scans
        return pids
      })
      expect(missAfter).toBeGreaterThan(0)
      // Distinguish a live survivor from a late child.status notification.
      expect(await processesOf(dir)).not.toContain(mine.pid)
      expect(await goneWithin(mine, 5000)).toBe(true)
      expect(await stillRuns(other)).toBe(true)
    } finally {
      await stopRun(dir)
      await stopRun(`${dir}x`)
      for (const child of children) {
        try {
          child.kill(`SIGKILL`)
        } catch { /* already stopped */ }
        await child.status
      }
      await Deno.remove(dir)
    }
  })
})

describe(`csvRow`, () => {
  it(`writes the columns in order and quotes a note with a comma or a quote`, () => {
    const values = Object.fromEntries(COLUMNS.map((column) => [column, 1])) as Parameters<
      typeof csvRow
    >[0]
    const row = csvRow({ ...values, task: `bug`, note: `changed a, "b"` })
    expect(row).toBe(`1,1,bug,1,1,1,1,1,1,1,1,1,1,1,"changed a, ""b"""`)
  })
})

describe(`agentEnv`, () => {
  it(`keeps what tools need and drops a parent session's settings and command wrappers`, () => {
    expect(agentEnv({
      HOME: `/home/a`,
      PATH: `/home/a/.claude/mods/x/bin:/usr/bin`,
      CLAUDECODE: `1`,
      CLAUDE_CODE_PLUGIN_DIRS: `/home/a/mods`,
      DENO_DIR: `/cache`,
    })).toEqual({ HOME: `/home/a`, DENO_DIR: `/cache`, PATH: `/usr/bin` })
  })
})

describe(`readFlags`, () => {
  it(`reads --name value pairs over the defaults`, () => {
    expect(readFlags([`--task`, `bug`, `--repeat`, `3`])).toEqual({
      model: `opus`,
      commit: `HEAD`,
      repeat: `3`,
      task: `bug`,
    })
  })
})

describe(`causeOf`, () => {
  it(`reads the last CAUSE line, with or without backticks and a leading ./`, () => {
    const answer = `CAUSE: a.ts:1\nSo the cause is:\nCAUSE: \`./libs/x/y.ts:42\``
    expect(causeOf(answer)).toEqual({ path: `libs/x/y.ts`, line: 42 })
  })

  it(`gives null when there is no CAUSE line`, () => {
    expect(causeOf(`It is in libs/x/y.ts around line 42.`)).toBe(null)
  })
})
