# Contributing

## Where to look

- [AGENTS.md](AGENTS.md): the rules of this repository, for people and agents alike.
- [docs/README.md](docs/README.md): every doc.
- `deno task check`: lint, format, types and unit tests. It must pass.

## Rules

- keep changes small
- prefer Deno stdlib
- money as ints, enums start at 1
- no secrets in repo

## Workflow

1. read README + docs
2. open/update issues
3. implement in small PRs
4. run checks: `deno task check`
