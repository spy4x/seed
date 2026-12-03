import { describe, it } from "@std/testing/bdd"
import { expect } from "@std/expect"
import { agentEnv, COLUMNS, csvRow, parseStream, readFlags } from "./agent-bench.ts"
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
