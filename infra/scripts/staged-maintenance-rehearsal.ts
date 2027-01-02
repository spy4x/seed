import { type ComposeHost, runCompose } from "./compose.ts"
import { maintenance } from "./staged-switch.ts"
import type { StagedHost, StageOptions } from "./staged-release.ts"

export interface Answer {
  status: number
  body: string
  switched?: boolean
  retry?: string
  cache?: string
  location?: string
}

/** Exercise the two deploy commands against a migration that locks the live blog. */
export async function rehearseMaintenance(
  options: Pick<StageOptions, `env` | `envFile`>,
  host: StagedHost,
  docker: (args: string[]) => Promise<string>,
  derive: (service: string, dockerfile: string) => Promise<void>,
  sql: (query: string) => Promise<string>,
  request: (...requests: string[]) => Promise<Answer[]>,
  check: (condition: boolean, what: string) => void,
  alias: string,
  article: string,
  translation: string,
  draft: string,
  config: string,
  switchToCandidate: () => Promise<void>,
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
  const redirects = [
    [`http://${options.env.DOMAIN}/config.json`, urls[2]],
    [`http://${options.env.MPA_DOMAIN}/privacy`, urls[1]],
    [`http://${alias}/privacy`, urls[1]],
    [`https://${alias}/privacy`, urls[1]],
  ]
  const redirected = async () => {
    const answers = await request(...redirects.map(([url]) => `GET ${url}`))
    for (const [i, [url, target]] of redirects.entries()) {
      const { status, location } = answers[i]
      check(
        [301, 308].includes(status) && location === target,
        `${url} redirects to ${target} (got ${status} ${location})`,
      )
    }
  }
  const covered = async () => {
    await redirected()
    const answers = await request(...reads)
    for (const [index, url] of urls.entries()) {
      const { status, retry, cache } = answers[index]
      check(
        status === 503 && retry === `60` && cache === `no-store`,
        `${url} returns 503, Retry-After 60 and no-store (got ${status} ${retry} ${cache})`,
      )
    }
  }
  const deploy: ComposeHost = {
    ...host,
    readEnv: () => Promise.resolve(options.env),
    readPublicEnvAllow: () => {
      throw new Error(`Unexpected candidate`)
    },
    facts: () =>
      Promise.resolve({
        source: undefined,
        dataExists: false,
        markedFrom: undefined,
        markedSourceChanged: false,
      }),
    exists: () => Promise.resolve(true),
    ensureProxyNetwork: () => Promise.resolve(false),
    portInUse: () => Promise.resolve(false),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: Date.now,
    error: host.log,
    run: async (_, args) => {
      await docker(args)
      return 0
    },
  }
  // As after a failed live start: the candidate serves the reads when the retry deploys.
  await switchToCandidate()
  check((await request(`GET ${site}/`))[0].switched === true, `the candidate answers the website`)
  await derive(
    `migrate`,
    `RUN echo 'ALTER TABLE blog_posts RENAME TO locked_posts; SELECT pg_sleep(20); ` +
      `ALTER TABLE locked_posts RENAME TO blog_posts;' > libs/server/db/migrations/2099_01_01_0001_slow.sql`,
  )
  const preflight = [`check-migrations`, `--deploy=./infra/compose`, `--allow-no-backup`]
  check(await runCompose(preflight, deploy) === 0, `deploy covers the migration`)
  for (const project of [`candidate`, `switch`]) {
    const label = `label=com.docker.compose.project=${options.env.PROJECT}-${project}`
    check(await docker([`ps`, `-aq`, `--filter`, label]) === ``, `the ${project} is removed`)
  }
  await covered()
  await docker([`stop`, `${options.env.PROJECT}-mpa`, `${options.env.PROJECT}-spa`])
  await covered()
  const refused = await maintenance(options, host, `uncover`)
  check(!refused.success && refused.error.includes(`live release`), `uncover refuses the outage`)
  await covered()
  const sleeping = async () =>
    await sql(`SELECT count(*) FROM pg_stat_activity WHERE wait_event = 'PgSleep'
      AND query LIKE '%locked_posts%'`) === `1`
  let finished = false
  const start = runCompose([`up`, `-d`, `--deploy`], deploy)
    .finally(() => finished = true)
    .catch((error) => {
      host.log(String(error))
      return 1
    })
  try {
    for (let i = 0; i < 120 && !finished && !await sleeping(); i++) await deploy.sleep(1000)
    check(await sleeping(), `the incompatible migration is running`)
    await covered()
    check(await sleeping(), `all reads completed during the migration`)
  } finally {
    check(await start === 0, `deploy restores public reads`)
  }
  await redirected()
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
