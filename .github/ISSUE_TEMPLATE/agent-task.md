---
name: Agent task
about: A small, well-defined task a contributor or their agent can finish in one pull request
---

## In short

<!-- What is wrong or missing, and what a person notices. -->

## Done when

<!-- At most five boxes, each one checkable by looking. -->

- [ ]

## Files to touch

<!-- Exact paths to change, and what stays as is. -->

## Test to run

<!-- Replace <path> with the test file that covers the change. -->

```sh
deno task test <path>
deno task guards
deno task fmt:check
deno task lint:check
deno task ts:check
```

In `spy4x/seed`, GitHub's `check` job runs `deno task check`, so leave the full check to CI
(`AGENTS.md`, "Commands"). A product built on Seed without that job runs `deno task check` locally.
