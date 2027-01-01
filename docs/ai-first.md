# Built for agents, readable by people

What makes a product easy for an AI agent to read, change, debug and run, while staying plain for
the person next to it; how Seed measures up today; and the rules and checks that keep it there.

## In short

A product is **AI-first and readable by people** when an agent that has never seen it can find
the right place, change it, learn quickly and precisely what went wrong, and run the live product,
through the same files, commands and permissions a person uses, at a small cost in tokens and
minutes. Everything it reads is plain prose and plain code: one source serves both readers, and
nothing is written only for machines.

The five rules that matter most:

1. **A failure says what to do.** An error, a log line and a failing check name what happened and
   the fix, and carry an id that joins a request across services.
2. **An agent goes through a person's door.** Everything an operator does in the admin app, an
   agent can do through the API or an MCP server, with a scoped token, the same permission checks
   and the same audit row. No back door, and no action that only a screen can do.
3. **Checks are fast, quiet and honest.** One command runs them all, one file can run alone, a
   pass prints one line, and nothing passes by checking nothing.
4. **One map, one way, one recipe.** Every doc is reachable from one map, every repeated shape has
   a recipe to copy, and every name means one thing.
5. **Files small enough to read whole.** No source file is over 800 lines outside the
   translations, and the test files already over it are listed by path, so no new one joins them.

What Seed lacks most: an agent can **operate** only a little of it (it reads the operator area,
retries failed jobs and sends password resets). Its reading and writing side
is already strong.

## The definition

Each property below is something a command or a reviewer can check. The last column says what a
person gains or loses, because nothing here may become harder for a person to read.

### Reading

| Property                                                       | How to check                           | For a person            |
| -------------------------------------------------------------- | -------------------------------------- | ----------------------- |
| The always-loaded rules are short: `AGENTS.md` under 200 lines | count the lines                        | the same rules, shorter |
| One map links every doc                                        | `tests/docs-map.test.ts`               | one place to start      |
| One way per thing, with a recipe to copy for each shape        | review: a new shape adds its recipe    | fewer patterns to learn |
| Names are unique: two modules never share a name               | review                                 | less confusion          |
| Files small enough to read whole                               | no source over 800; large tests listed | less scrolling          |
| A search finds source, not copies                              | `.ignore` skips translations and locks | the same                |
| Docs say only what is true                                     | checks on claims a command can verify  | trust in what they read |

### Writing

| Property                                                        | How to check                               | For a person           |
| --------------------------------------------------------------- | ------------------------------------------ | ---------------------- |
| Types everywhere, validation at every trust boundary (arktype)  | `deno task ts:check`, review               | the same               |
| One command runs every check; one file can run alone            | `deno task check`, `deno task test <file>` | the same               |
| A passing check prints one line; a failing one only what failed | the test runner's output                   | less noise             |
| A check never passes by checking nothing                        | a check fails loudly on a fallback         | the same               |
| A guard's failure names the rule and the fix                    | the guard's message                        | a sentence, not a diff |
| A feature touches few shared files                              | count edits to hub files                   | fewer conflicts        |

### Debugging

| Property                                                           | How to check                                        | For a person         |
| ------------------------------------------------------------------ | --------------------------------------------------- | -------------------- |
| Every API error has a code, a sentence and a request id            | `tests/api-error-shape.test.ts` (code and sentence) | the same             |
| Every log line is structured and carries the request id, into jobs | a check refuses bare `console.*`                    | logs they can filter |
| One command starts a seeded local stack                            | `deno task dev`, `db:seed`                          | the same             |
| A failing browser test reruns alone on a stack of its own          | `deno task e2e:local <spec>`                        | the same             |

### Operating

| Property                                                                     | How to check           | For a person              |
| ---------------------------------------------------------------------------- | ---------------------- | ------------------------- |
| Health and version are an HTTP call away                                     | `/api/health`          | the same                  |
| Every admin action is reachable with a scoped token, through the same checks | a test per admin route | scripts they can write    |
| Every action by an agent writes the same audit row, naming its token         | an integration test    | one history of who did it |
| Runbooks are numbered steps with commands and what to expect                 | review                 | the same                  |

### Safety

| Property                                                                                 | How to check                   | For a person |
| ---------------------------------------------------------------------------------------- | ------------------------------ | ------------ |
| Secrets never reach an agent: tokens are hashed, env values never logged                 | tests on token storage, review | the same     |
| Text written by users reaches an agent marked as user content, never as instructions     | a test per agent tool          | the same     |
| An agent's token is scoped, expires, can be revoked, and cannot do more than its creator | integration tests              | the same     |
| What an agent may never do unasked is written down                                       | `docs/ai-agents.md`            | the same     |

## What we know

Three sources, kept apart, because they carry different weight.

### Published practice

The makers of coding agents agree on a short instruction file that works as a map (commands,
traps, decisions the code does not show), rules next to the code they govern, one pass-or-fail
check command, and machine checks, not prose, for rules without exceptions. This is **opinion**:
Anthropic's Claude Code docs, OpenAI's Codex docs and its "harness engineering" post, Google's
Gemini CLI docs and GitHub's Copilot docs. OpenAI's post adds linters whose messages carry the
fix, structural tests for architecture and file size, and a local stack per worktree whose logs the
agent can query.

The **measured** findings are fewer and more modest:

- Context files are not a reliable lever for success. One study of 138 tasks and SWE-bench Lite
  found no significant gain in success and over 20% more cost; repository overviews did not help.
  Another found 28.6% shorter runs with an `AGENTS.md`. Both say: write only what an agent cannot
  find by reading.
- Accuracy falls as the context grows, on every model tested (Chroma's "Context Rot", "Lost in the
  Middle"). No study gives a size limit for source files; the 800 lines used here is a judgement.
- Capable agents usually find the right files; most failures are in the edit itself and in knowing
  when the work is done. Fast, precise checks matter more than more context.
- Repairs succeed more often with explained feedback (62.9%) than with raw compiler output (49.2%).
- In model-written TypeScript, 94% of compile errors were type errors, which a type checker
  catches before any test runs.
- Wrong documentation hurts a model's understanding of code much more than missing documentation.
- Prompt injection is reduced by safeguards but not solved; guidance (OWASP, the MCP specification)
  asks for least privilege, the same authorization as a person, narrow scopes and an audit log.

No measured study was found on test-suite speed, structured logs or request ids; those rules rest
on opinion and on our own records. The same holds for `llms.txt`, a site index written for language
models: the website serves one, `llms-full.txt` with every guide, and each guide's Markdown at
`/docs/<slug>.md`, with no study behind any of them.

### Our own records

Over about four weeks of unattended agent work across a dozen repositories, agent runs logged about
1,250 records of lost time. The patterns that concern a codebase rather than a process:

- **Orientation.** Six navigation probes, four of them in Seed, spent 90,000 to 128,000 tokens each
  and judged a quarter to a third of their reading wasted. Missing recipes and two modules sharing
  one name cost the most; a code-map tool did not help. The recipes added since (aggregates, how
  calls travel) came from that.
- **Checks that pass while checking nothing**: six separate cases, such as a test selection that
  quietly ran everything, and tests dropped by a move with the count unchanged.
- **Running too much or too slowly**: about 100 records, the largest cost in minutes.
- **Parallel work on one file**: about 70 conflict records.
- **Unbacked claims**: about 245 records of a check said to pass that failed, or a count nobody ran.
  This is a process failure, but a check that prints its own evidence makes it harder.

To measure whether a change helps agents, run the agent benchmark before and after it. It gives a
fresh agent three standard tasks and records the time, steps, tokens and cost of each:
[bench/README.md](../bench/README.md) says how to run it and how to read the results.

### Seed today, from an agent's seat

Measured on 2026-12-02.

| What                       | Today                                                                                                                           |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Rules loaded every session | `AGENTS.md` 133 lines, `AGENTS.seed.md` 58: about 3,000 tokens                                                                  |
| Orientation for a feature  | the docs map, `handoff.md` and `aggregates.md`: about 42 KB, 10,000 tokens                                                      |
| All docs                   | 68 top-level pages, 635 KB; every one linked from the map, which a test holds                                                   |
| Checks                     | one command; a passing test run prints one line; one file runs alone                                                            |
| CI                         | a green pull request pipeline takes 9 minutes (median of 78), 16 at the 90th percentile                                         |
| Large files                | 67 TypeScript files over 800 lines outside the translations, 28 of them not tests                                               |
| Hub files                  | `deno.jsonc` changed in 189 of 644 commits since 2026-10-01; `schema.sql` 89, `apps/api/index.ts` 83                            |
| API errors                 | one closed body with a code and a sentence (tested) and a request id                                                            |
| Logs                       | the API logger writes JSON lines with the request id; `console` is refused in server code                                       |
| Guard tests                | a failure names the rule, its doc and the fix, then the offending list (since 2026-12-08)                                       |
| Red pipelines              | 17 of the last 21 list the service containers as failed next to the real step (Woodpecker's view)                               |
| Operating                  | `/api/health`; operator MCP reads, retries failed jobs and sends password resets                                                |
| MCP                        | notes tools on `/api/v1/mcp` with a personal token (`docs/mcp.md`); operator tools on `/api/admin/mcp` (`docs/operator-mcp.md`) |

Strong already: one check command with quiet output, the docs map and its test, recipes for the
common shapes, the error body, the `.ignore` for search, and a local stack per browser test.

## The rules and where they live

| Rule                                            | Where                                             | Check                                                                                                                                    |
| ----------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| A failure says what to do, with a request id    | Seed's `AGENTS.md`; the `tests` skill for checks  | code and sentence: `api-error-shape`; job rows' request id: `job-request-id.integration.test.ts`; console calls: `console-calls.test.ts` |
| An agent goes through a person's door           | Seed's `AGENTS.md`                                | operator MCP: `operator-mcp.integration.test.ts`                                                                                         |
| Checks fast, quiet and honest                   | the `tests` skill; Seed's `infra/scripts/test.ts` | the runner                                                                                                                               |
| One map, one way, one recipe                    | Seed's `AGENTS.md` ("Adding a feature")           | `docs-map`                                                                                                                               |
| Files small enough to read whole                | Seed's `AGENTS.md`                                | `tests/file-size.test.ts` and its list, `tests/large-files.txt`                                                                          |
| User text is data; secrets never reach an agent | Seed's `AGENTS.md`                                | notes MCP: `mcp.integration.test.ts`; operator tools: `operator-mcp.test.ts`                                                             |
| Readable by people first                        | the global rules, "Language style" (unchanged)    | review                                                                                                                                   |

Seed's `AGENTS.md` reaches every product, because a product takes Seed's changes as a patch
([Building a product on Seed](products.md)). The global rules hold what applies to every
repository, Seed or not.

## Sources

All read on 2026-12-02. **M** marks a measured source, **O** an opinion or a specification.

- O. Anthropic, Claude Code best practices: https://code.claude.com/docs/en/best-practices
- O. Anthropic, Claude Code memory: https://code.claude.com/docs/en/memory
- O. Anthropic, Effective context engineering for AI agents (2025-09-29):
  https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- O. Anthropic, Writing effective tools for agents (2025-09-11):
  https://www.anthropic.com/engineering/writing-tools-for-agents
- O. OpenAI, Harness engineering (2026-02-11): https://openai.com/index/harness-engineering/
- O. OpenAI, Codex `AGENTS.md`: https://learn.chatgpt.com/docs/agent-configuration/agents-md
- O. Google, Gemini CLI context files: https://geminicli.com/docs/cli/gemini-md/
- O. GitHub, Copilot repository instructions:
  https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions
- O. The `AGENTS.md` convention: https://agents.md/
- O. `llms.txt`: https://llmstxt.org/
- O. MCP tools specification:
  https://modelcontextprotocol.io/specification/2025-06-18/server/tools
- O. MCP security best practices:
  https://modelcontextprotocol.io/specification/draft/basic/security_best_practices
- O. OWASP LLM01 Prompt Injection: https://genai.owasp.org/llmrisk/llm01-prompt-injection/
- O. OWASP LLM06 Excessive Agency: https://genai.owasp.org/llmrisk/llm062025-excessive-agency/
- O. Willison, The lethal trifecta for AI agents:
  https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
- M. Gloaguen et al., Evaluating AGENTS.md (2026): https://arxiv.org/abs/2602.11988
- M. Lulla et al., On the impact of AGENTS.md files (2026): https://arxiv.org/abs/2601.20404
- M. Liu et al., Lost in the Middle: https://arxiv.org/abs/2307.03172
- M. Hong, Troynikov, Huber, Context Rot (2025): https://www.trychroma.com/research/context-rot
- M. Majgaonkar et al., Understanding code agent behaviour: https://arxiv.org/abs/2511.00197
- M. Kim et al., Coherence collapse: https://arxiv.org/abs/2603.24631
- M. Dai et al., FeedbackEval: https://arxiv.org/abs/2504.06939
- M. Mündler et al., Type-constrained code generation: https://arxiv.org/abs/2504.09246
- M. Macke and Doyle, Code documentation and LLM code understanding:
  https://arxiv.org/abs/2404.03114
- M. Debenedetti et al., AgentDojo: https://arxiv.org/abs/2406.13352
- M. Anthropic, Mitigating prompt injection in browser use (2025-11-24):
  https://www.anthropic.com/research/prompt-injection-defenses

## Next

- [Work with an AI agent](ai-agents.md)
- [Adding an aggregate](aggregates.md)
- [Handoff](handoff.md)
