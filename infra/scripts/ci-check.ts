/// <reference lib="deno.ns" />

interface Head {
  number: number
  ref: string
  commit: string
  branch: string
}

interface Pipeline extends Head {
  event: string
  status: string
}

/** A successful PR push ran check, even when the title still included [WIP]. */
export function checked(head: Head, runs: Pipeline[], status = `success`): boolean {
  return runs.some((run) =>
    run.number < head.number && run.ref === head.ref && run.branch === head.branch &&
    run.commit === head.commit && run.event === `pull_request` && run.status === status
  )
}

/** Let an overlapping WIP finish beside integration. Never wait on queued work or trust a timeout. */
export async function reuse(
  head: Head,
  list: () => Promise<Pipeline[]>,
  wait: (ms: number) => Promise<void>,
): Promise<boolean> {
  for (const delay of [60000, 255000, 0]) {
    const runs = await list()
    if (checked(head, runs)) return true
    if (!delay || !checked(head, runs, `running`)) break
    await wait(delay)
  }
  return false
}

// Only a positive answer skips check. Private repositories and API errors run it locally.
if (import.meta.main) {
  const env = Deno.env.toObject()
  const head = {
    number: Number(env.CI_PIPELINE_NUMBER),
    ref: env.CI_COMMIT_REF,
    commit: env.CI_COMMIT_SHA,
    branch: env.CI_COMMIT_TARGET_BRANCH,
  }
  const url = new URL(`/api/repos/${env.CI_REPO_ID}/pipelines`, env.CI_SYSTEM_URL)
  url.searchParams.set(`ref`, head.ref)
  const passed = await reuse(head, async () => {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    return response.ok ? await response.json() : []
  }, (ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  if (!passed) Deno.exit(1)
  console.log(`check already passed on this pull request head`)
}
