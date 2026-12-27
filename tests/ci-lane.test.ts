/// <reference lib="deno.ns" />
/**
 * Holds the agent lane of `.woodpecker/ci.yml`: a push to `main` takes the reserved `now/` lane,
 * every other event the first four characters of its source branch. Woodpecker fills `${VAR}` in
 * the whole file, the matrix row's variables included, before it parses the YAML; this test does
 * the same.
 */

import { expect } from "@std/expect"
import { parse } from "@std/yaml"

const ci = await Deno.readTextFile(new URL("../.woodpecker/ci.yml", import.meta.url))

function labels(event: string, branch: string): Record<string, string> {
  const { matrix } = parse(ci) as { matrix?: { include: Record<string, string>[] } }
  const env: Record<string, string> = {
    ...matrix?.include[0],
    CI_PIPELINE_EVENT: event,
    CI_COMMIT_SOURCE_BRANCH: branch,
  }
  const text = ci.replace(
    /(?<!\$)\$\{(\w+)(:0:4)?\}/g,
    (_, name: string, cut?: string) => (env[name] ?? ``).slice(0, cut ? 4 : undefined),
  )
  return (parse(text) as { labels: Record<string, string> }).labels
}

Deno.test("ci.yml sends a push to the reserved lane and every other event by its source branch", () => {
  const cases = [
    [`push`, ``, `now/`],
    [`pull_request`, `fix/x`, `fix/`],
    [`pull_request`, `now/x`, `now/`],
    [`pull_request_metadata`, `fix/x`, `fix/`],
    [`pull_request_metadata`, `now/x`, `now/`],
    [`pull_request_closed`, `fix/x`, `fix/`],
    [`tag`, ``, ``],
    [`cron`, ``, ``],
    [`release`, ``, ``],
    [`deployment`, ``, ``],
    [`manual`, ``, ``],
  ]
  for (const [event, branch, lane] of cases) {
    expect(
      { event, branch, labels: labels(event, branch) },
      `In .woodpecker/ci.yml, fix the route_${event} anchor or the labels block (tests/ci-lane.test.ts).`,
    ).toEqual({ event, branch, labels: { size: `small`, lane } })
  }
})
