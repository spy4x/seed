# Contributing

- Read [AGENTS.md](AGENTS.md) first: its rules hold for people and agents alike.
  [docs/handoff.md](docs/handoff.md) holds the conventions and traps, and
  [docs/README.md](docs/README.md) lists every doc.
- Small tasks carry the label
  [good first agent task](https://github.com/spy4x/seed/labels/good%20first%20agent%20task).
- Propose a task with the
  ["Agent task" template](https://github.com/spy4x/seed/issues/new?template=agent-task.md). A
  maintainer adds the label once its checks are clear.
- One task per small pull request, and the pull request links its issue. In `spy4x/seed`, GitHub's
  `check` job runs `deno task check`, so run the checks in [AGENTS.md](AGENTS.md#commands) locally
  (`deno task test <path>`, `deno task guards`, `deno task fmt:check`, `deno task lint:check`,
  `deno task ts:check`). A product built on Seed without that job runs `deno task check` locally.
- No secrets in the repository.
- Only the owner merges pull requests from outside.
