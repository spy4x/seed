# The agent benchmark

This benchmark measures how easily an AI agent works in Seed. It gives a fresh Claude Code agent
three standard tasks on a clean copy of Seed, checks the result, and records the cost of each run
in [results.csv](results.csv). Run it once before and once after a change that is meant to help
agents. The difference between the two runs shows whether the change helped.

## The tasks

| Task        | What the agent gets                                        | It passes when                                                 |
| ----------- | ---------------------------------------------------------- | -------------------------------------------------------------- |
| `aggregate` | "Add tasks with a title, a due date and a done flag"       | its browser test `e2e/tasks.e2e.ts` and `deno task check` pass |
| `bug`       | a planted one-line bug and the name of the test that fails | the test passes and only the bug's file changed                |
| `trace`     | a request id of a failed request and the API's log         | it names the line that causes the failure                      |

[tasks.ts](tasks.ts) holds the prompts, the planted faults and the checks. Each copy of Seed leaves
out the benchmark's code and has a history of one commit and no reflog, so neither the files nor
git give the planted fault away.

## Running it

```sh
deno task agent-bench --task bug              # one run of one task
deno task agent-bench --task all --repeat 3   # the full benchmark: every task, three times
deno task agent-bench --self-test all         # checks each task without and with its answer
```

It needs the `claude` command, signed in, and what `deno task e2e:local` needs (Docker or
Podman). `--model` picks the model (`opus` by default) and `--commit` the commit to copy (`HEAD`
by default). The agent starts with a clean environment and only the project's settings, so your
own Claude Code settings, plugins and instructions do not reach it.

The agent runs with every permission granted, as your user. It works in the copy, but nothing
stops it from touching other files, so run the benchmark only on a machine you are fine with that
on.

Every command has a time limit. The agent gets its task's minutes, and every other command, such
as the check that grades a run, gets 45 minutes. A command still running at its limit is asked to
stop, and killed 5 minutes later. That wait gives `e2e:local` time to stop the servers and
containers it started. When a grading command runs out of time, that run counts as failed, `note`
says which command it was, and the benchmark goes on to the next run. When a command that prepares
a run runs out of time, the benchmark stops, because that is a bug in the benchmark.

Every command carries `SEED_BENCH_RUN=<the copy's folder>` in its environment. When the agent
finishes, and when a run ends or you press Ctrl+C (or send SIGTERM), the runner stops every process
that carries it, even one started in a process group of its own, asks first and kills after about
10 seconds, and then deletes the copy. This needs Linux's `/proc`; elsewhere nothing is stopped.

A full run is nine agent sessions. The `aggregate` task takes the longest, because it writes a whole
feature and runs the full check and a browser test. Run the benchmark on an idle machine: a busy
one makes every run slower and the minutes useless.

## Reading the results

Each row of `results.csv` is one agent run:

- `passed`: whether the check above passed. Compare the pass rate over three runs of a task, not
  one run: agents vary.
- `minutes`: the agent's wall-clock time, without the preparation and the grading.
- `turns` and `tool_calls`: how many steps the agent took. Fewer steps for the same result means
  the agent found its way faster.
- `input_tokens`, `cache_read_tokens`, `cache_write_tokens` and `output_tokens`: what it read and
  wrote. Most of what an agent reads comes from the cache, so look at all three input columns.
  When the agent was stopped before it reported its totals, they are the sum over its messages.
- `cost_usd`: the price Claude Code reports for the run. It is empty for a stopped run, which
  reports none: do not read it as free.
- `load`: the machine's load average when the run started. A run on a busy machine takes more
  minutes; compare its tokens and pass rate, not its minutes.
- `note`: why the run passed or failed.

To judge a change, compare the median of each column per task before and after it, at the same
model. A change that helps agents raises the pass rate or lowers the steps, tokens and minutes
without lowering the pass rate.
