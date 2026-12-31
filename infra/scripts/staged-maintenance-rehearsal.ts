import { maintenance } from "./staged-switch.ts"
import type { StagedHost, StageOptions } from "./staged-release.ts"

export interface Answer {
  status: number
  body: string
  switched?: boolean
  retry?: string
  cache?: string
}

/** Exercise real proxy routes while both live fronts are stopped and again after recovery. */
export async function rehearseMaintenance(
  options: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
  compose: (args: string[], timeout: number) => Promise<string>,
  request: (...requests: string[]) => Promise<Answer[]>,
  check: (condition: boolean, what: string) => void,
  article: string,
  translation: string,
  draft: string,
  config: string,
) {
  const site = `https://${options.env.MPA_DOMAIN}`
  const english = `${site}/blog/${article}`
  const spanish = `${site}/es/blog/${translation}`
  const urls = [
    `${site}/`,
    `${site}/privacy`,
    `https://${options.env.DOMAIN}/config.json`,
    english,
    spanish,
    `${site}/rss.xml`,
    `${site}/es/rss.xml`,
    `${site}/sitemap.xml`,
  ]
  const reads = urls.map((url) => `GET ${url}`)
  const covered = async () => {
    const answers = await request(...reads)
    for (const [index, url] of urls.entries()) {
      const { status, retry, cache } = answers[index]
      check(
        status === 503 && retry === `60` && cache === `no-store`,
        `${url} returns 503, Retry-After 60 and no-store (got ${status} ${retry} ${cache})`,
      )
    }
  }
  const start = await maintenance(options, host, `cover`)
  check(start.success, start.output || start.error)
  await covered()
  await compose([`stop`, `mpa`, `spa`], 120_000)
  await covered()
  const refused = await maintenance(options, host, `uncover`)
  check(!refused.success && refused.error.includes(`live release`), `uncover refuses the outage`)
  await covered()
  await compose([`start`, `mpa`, `spa`], 120_000)
  const end = await maintenance(options, host, `uncover`)
  check(end.success, end.output || end.error)
  const answers = await request(...reads, `GET ${site}/blog/${draft}`)
  check(urls.every((_, i) => answers[i].status === 200), `all public reads recover`)
  check(answers[2].body === config, `live app config returns`)
  check(
    answers[3].body.includes(`Rehearsal &lt;article`) && answers[4].body.includes(`Ensayo`),
    `both translations return`,
  )
  for (const [i, url] of [english, spanish].entries()) {
    check(answers[5 + i].body.includes(`<link>${url}</link>`), `feed links to ${url}`)
    check(answers[7].body.includes(`<loc>${url}</loc>`), `sitemap links to ${url}`)
  }
  check(answers[8].status === 404, `the draft stays unpublished`)
}
