/**
 * `deno task signals:github`: the daily review's only way to GitHub (docs/self-improving.md).
 *
 * It works on the one repository in `SIGNALS_GITHUB_REPO` and does five things: list the open
 * issues, show one, list the pull requests merged in the last 7 days, create an issue, comment on
 * one. The caller chooses values and never an option of `gh`. A text is posted only after gitleaks
 * passes it, and starts with the agent marker.
 */

const USAGE = `Usage: deno task signals:github
  issues
  issue <number>
  pulls
  create <title> <body> [label...]
  comment <number> <body>`
const MARKER = `<!-- agent -->`

function fail(message: string): never {
  console.error(message)
  Deno.exit(1)
}

/** Stops the run unless gitleaks passes `text`. A `gitleaks:allow` comment in it counts for nothing. */
async function scan(text: string): Promise<void> {
  const child = new Deno.Command(`gitleaks`, {
    args: [`stdin`, `--redact`, `--no-banner`, `--ignore-gitleaks-allow`],
    stdin: `piped`,
    stdout: `piped`,
    stderr: `piped`,
  }).spawn()
  const [{ success, stderr }] = await Promise.all([
    child.output(),
    new Blob([text]).stream().pipeTo(child.stdin),
  ])
  if (success) return
  fail(
    `${new TextDecoder().decode(stderr)}Nothing was posted: gitleaks found a secret or could not ` +
      `run. Take the secret out of the text and try again.`,
  )
}

/** The `gh` arguments for `args`, after the scan when they post something. */
async function ghArgs([action, ...rest]: string[], repo: string): Promise<string[]> {
  const [first = ``, body = ``] = rest
  const isNumber = /^[1-9]\d*$/.test(first)
  if (action === `issues` && !rest.length) {
    return [`issue`, `list`, `--repo`, repo, `--state`, `open`, `--limit`, `200`]
  }
  if (action === `pulls` && !rest.length) {
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const search = [`--search`, `merged:>=${since}`]
    return [`pr`, `list`, `--repo`, repo, `--state`, `merged`, `--limit`, `200`, ...search]
  }
  if (action === `issue` && isNumber && rest.length === 1) {
    const fields = `number,title,state,labels,author,body,comments`
    return [`issue`, `view`, first, `--repo`, repo, `--json`, fields]
  }
  const post = [`--body`, `${MARKER}\n${body}`]
  if (action === `comment` && isNumber && rest.length === 2 && body.trim()) {
    await scan(body)
    return [`issue`, `comment`, first, `--repo`, repo, ...post]
  }
  if (action === `create` && first.trim() && body.trim()) {
    await scan(rest.join(`\n`))
    const labels = rest.slice(2).flatMap((label) => [`--label`, label])
    return [`issue`, `create`, `--repo`, repo, `--title`, first, ...post, ...labels]
  }
  return fail(USAGE)
}

const repo = Deno.env.get(`SIGNALS_GITHUB_REPO`) ?? ``
if (!/^\w[\w.-]*\/[\w.-]+$/.test(repo)) {
  fail(`Set SIGNALS_GITHUB_REPO to the product's repository, as owner/name.`)
}
const { code } = await new Deno.Command(`gh`, {
  args: await ghArgs(Deno.args, repo),
  stdin: `null`,
  stdout: `inherit`,
  stderr: `inherit`,
}).output()
Deno.exit(code)
