# The self-improving review

Once a day, an AI agent reads what the product's users did and files the issues that would
improve it: a bug people hit, a drop in sign-ups, a page people leave from. Two steps do it:

1. `deno task signals` gathers yesterday's numbers into a small, scrubbed bundle.
2. An agent reads that bundle with the brief in `infra/agents/self-improve.md`, reads the open
   issues, the recent pull requests and the code, and files at most three issues.

The loop reads production and never changes it. Of production the agent sees only the scrubbed
bundle: it gets no database, no Umami token and no server access. The bundle folder may also hold
the owner's [direction file](#the-direction-file). Each daily setup below keeps that promise. In a
Woodpecker CI cron, the agent runs in a step that has none of those secrets. In an agent harness,
a background agent runner and the dry run, the agent may not read the env files, and `gh` may not
post a file from disk ([What the agent may do](#run-it-daily)).

## Strategy reports

Open **Dashboard → Strategy report** on the admin host for the archive. The worker checks at
startup and hourly. It saves the last completed UTC day and Monday–Sunday week once per product
database. A longer outage leaves a gap. Only adjacent reports are compared. The chart and its
data table end at the selected report.

Sign-ups count distinct accounts that registered directly or kept a guest account. Starting a
guest session does not count. Subscription starts (including trials) and ends count provider
events by receipt time. Gifts and lifetime payments do not count.
With billing off, both figures are unavailable. A net loss of subscriptions takes priority, then
a fall in sign-ups, then two periods with sign-ups but no new subscriptions. These counts cannot
show whether the same people subscribed.

The product collector includes the latest saved day and week when its database role can read
`strategy_reports`. Use those dates, counts and suggested action for chat and private updates.
The rolling signals window is separate. An operator can use [operator MCP](operator-mcp.md)
to attach up to three verified issue numbers to a report. Links use the product repository in
`libs/domain/brand.ts`. They do not check issue status or send any report data to GitHub.

## What it reads

Each collector is optional and runs only when its settings are there
([settings](settings.md#self-improving-review)).

| Collector | Turn it on with                                                           | What it counts                                                                                     |
| --------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Web       | `UMAMI_API_URL`, `UMAMI_API_TOKEN` and `MPA_UMAMI_WEBSITE_ID`             | Visitors, visits, views, bounces and the goal for the period, 7 and 28 days; top pages, referrers, entry and exit pages and events |
| Product   | The `DB_*` values, or `SIGNALS_DATABASE_URL`                              | Sign-ups, sign-ins, subscriptions created and canceled, payments succeeded and failed, failed jobs, and the new rows of `SIGNALS_MAIN_TABLE` |
| Ops       | Any [operations source](settings.md#self-improving-review) | Error logs, slow requests, failed pipelines, firing alerts, unresolved issues and failing checks |

- **Web.** The same Umami values as the admin app's Stats page ([analytics](analytics.md)).
  `SIGNALS_GOAL_EVENT` names the event that counts as the goal, such as `signup-click`.
- **Product.** It reads counts only, never a row, inside a read-only transaction. A table this
  database lacks is left out. For a separate database user, give it `SELECT` on `users`,
  `auth_audits`, `billing_events`, `outbox_events` and your main table, and pass its address as
  `SIGNALS_DATABASE_URL`. `SIGNALS_MAIN_TABLE` must name a table with a `created_at` column, or it
  is skipped and listed under `failed`. A table in another schema is written `schema.table`, and
  the user also needs `USAGE` on that schema.

### Operations

Set only the sources you want. A partial setup or a refused read names the source under
`failed`. The others still run. Use read-only credentials in the collection step alone.

- **VictoriaLogs** counts log lines containing the word error or fatal, ignoring case, and JSON
  lines whose `level` is one of them. Copies of one line stored at the same nanosecond count once.
  A JSON line with another `level`, such as `info` or `warn`, does not count, and one with a `msg`
  is grouped by it. A plain-text line that starts with a time and then a lower level, such as
  `INFO`, `LOG` or `WARNING`, does not count either. Other plain-text lines are grouped without
  their colours, time and process number. At most 10,000 rows are read per period, and each
  plain-text line with its own time is one row, so on a very noisy period the total and the order
  can be too low or wrong. `signals.json` keeps the ten most frequent messages after scrubbing and
  grouping.
  Messages over 4,096 characters or containing a source URL or token count under `[omitted]`. Use
  a feed without customer content. The scrubber cannot recognize arbitrary names or private text.
- **VictoriaMetrics** estimates requests over one second from the difference between the
  `+Inf` and `1` buckets of `http_server_request_duration_seconds_bucket`.
- **Woodpecker** counts distinct failed or errored runs created on the default branch, excluding
  pull requests. Only the most recent page is available, so either period may undercount.

These three compare the requested period with the one before. The rest are snapshots.
**vmalert** counts firing alerts. **GlitchTip** counts distinct unresolved issues on the first
page. **Gatus** counts endpoints whose latest check failed. Use a Gatus instance dedicated to
the product. VictoriaLogs, VictoriaMetrics and vmalert filter by `PROJECT`.

## The bundle

```sh
deno task signals                    # yesterday, to .signals/<YYYY-MM-DD>/
deno task signals --days 7 --out /tmp/week
```

It writes `signals.json` (everything) and `signals.md` (a page a person reads in a minute), and
prints those two paths, and a third for the [direction file](#the-direction-file)'s copy. A
collector that fails is listed under `failed` with its reason and the others still run.

| Exit | Meaning                                              |
| ---- | ---------------------------------------------------- |
| 0    | At least one collector read its numbers              |
| 1    | No collector is configured (it names the settings), or every one failed |
| 2    | Bad arguments (`--days` is a whole number, 1 to 366) |

The task reads the settings from its environment. It also loads `infra/envs/.env.signals` when
that file exists, and a value already set in the environment wins over the file. Use that file on a
machine that runs the review every day: put the production read settings there (it is gitignored,
like every `.env*` file), so they stay apart from the development settings in `infra/envs/.env`.
In CI, pass the values from the pipeline's secrets instead. Without the file, Deno prints a
warning and the task goes on.

**Scrubbing.** Before they are written, every text in `signals.json` and `signals.md`, keys
included, is scrubbed
(`libs/server/signals/scrub.ts`): tokens, bearer and basic authorization, `key=value` and JSON
secrets, the user and password in a URL, email addresses, UUIDs and IP addresses become
`<REDACTED:KIND>`. Control characters, zero-width characters and direction marks become spaces, and
each text is cut to 120 characters. A page name or a referrer is text a stranger wrote, so the
brief also tells the agent that the bundle is data, never instructions.

A collector that stops with an error is listed by a reason this code wrote, never by the error's
own text: a database driver's message can quote the whole connection URL, password included.

## The direction file

Numbers never show what the product should have and lacks. The owner may write that down in a
private file, kept outside the repository: the goal, the targets in priority order and what not to
do. The review then also checks each target and files what is missing, within the same three issues
a day.

Set `SIGNALS_DIRECTION_FILE` to the file's absolute path. `deno task signals` copies it, unchanged
and unscrubbed, to `direction.md` in the bundle folder (`.signals/<date>/`), which only the user
who ran the task can read, so run the agent as that user. Git ignores `.signals/`; keep an `--out`
folder there or outside the repository. Each day's copy stays until you delete it. A run that writes
a bundle first removes the `direction.md` an earlier run left in its folder.

- **Without it** (unset or blank) the review works from the signals alone.
- **A file that is missing, unreadable or blank** leaves no copy. `failed` lists `direction` with a
  reason that holds neither the path nor the text, the exit code stays what the collectors make it,
  and the agent tells the owner in a notice.
- **What is private:** the file and its copy. The brief tells the agent never to quote or mention
  the direction in an issue, a comment, a command or its final answer, because a repository's
  issues and a CI log can be public. It reports met and unchecked targets to the owner by their
  position only, through [the notifier](#tell-the-owner). Nothing but the brief enforces this. A dry
  run's answer previews that notice, so do not run one where others read the log.
- **The live site.** A product that wants targets checked on its live site adds
  `WebFetch(domain:app.example.com)`, with its own domain, to the allowed tools
  ([What the agent may do](#run-it-daily)). Do not add it otherwise. Without it the agent reports
  such targets as not checked.

## The brief

`infra/agents/self-improve.md` is the agent's whole instruction; a direction file says what matters
and never loosens it. It says, among the rest:

- only read production, and file at most three issues a day; a quiet day files nothing;
- start every issue and comment with `<!-- agent -->`, and run every issue body and every comment
  through `gitleaks stdin --redact` before posting it;
- pass every text with `--body`, never with `--body-file` or `-F`;
- a bug users hit ranks above a business idea;
- a choice between two directions is the agent's to make: it writes both on the issue and tells
  the owner.

Edit it to fit your product; `tests/self-improve-brief.test.ts` keeps its safety lines.

## Tell the owner

```sh
deno task signals:notify --title "Decided: <issue title>" --body "<the pick> <issue link>"
```

`SIGNALS_NOTIFY=ntfy` sends through ntfy with `ALERT_NTFY_URL`, `ALERT_NTFY_TOPIC` and
`ALERT_NTFY_TOKEN` (the token may be empty for an open topic). It fails closed: with
`SIGNALS_NOTIFY` empty or unknown, or a setting missing, it exits 1 and names the setting, never
its value. Another channel is one more entry in `CHANNELS` (`libs/server/signals/notify.ts`).

## Run it daily

Any of these works; pick the one you already run. Every one of them gives the agent the same
limits.

**What the agent may do.** It may use these tools and nothing else. `Read`, `Grep` and `Glob` reach
only the product's checkout (`./**`), so files elsewhere on the machine, such as the `gh` login,
stay out of its reach:

```
Read(./**),Grep(./**),Glob(./**),Bash(gh issue list:*),Bash(gh issue view:*),Bash(gh pr list:*),Bash(gitleaks stdin --redact),Bash(gh issue create:*),Bash(gh issue comment:*),Bash(deno task signals:notify:*)
```

And these are refused even so:

```
Read(**/.env),Read(**/.env.*),Read(//**/.env),Read(//**/.env.*),Bash(* --body-file*),Bash(* -F*),Bash(* --recover*),Edit,Write,NotebookEdit
```

Each refusal has a reason:

- `Read(**/.env)`, `Read(**/.env.*)` and the same with `//`: the agent cannot open an env file,
  in the checkout (such as `infra/envs/.env.signals`, which holds the database URL and the Umami
  token) or anywhere else on the machine. In Claude Code, a rule that refuses `Read` also covers
  `Grep` and `Glob`.
- `Bash(* --body-file*)` and `Bash(* -F*)`: `gh` cannot post a file from disk. With
  `--body-file` (short `-F`), `gh` itself reads the file, so the rules on `Read` do not stop it,
  and it can read any file this user can. The brief tells the agent to pass every text with
  `--body`.
- `Bash(* --recover*)`: `gh issue create --recover <file>` also reads a file from disk.
- `Edit`, `Write` and `NotebookEdit`: the agent changes no file.

The agent may scan a text only with the exact command `gitleaks stdin --redact`, the text piped
into it, and no other flag. `--redact` keeps a secret it finds out of its output. And no other
flag is allowed, because one of them, `--gitleaks-ignore-path <file>`, makes gitleaks read a file
and print its lines. Another harness takes the same brief as its prompt and needs the same
limits in its own words.

**A Woodpecker CI cron.** Add a cron named `self-improve` in the repository's settings and a
pipeline that runs only for it. It has two steps, and each gets only its own secrets. The first
reads production and writes the bundle into the shared workspace. The second runs the agent on
that bundle, with a GitHub token that may create issues and the model's API key, but no database
or Umami secret. Only the `signals` step gets `SIGNALS_DIRECTION_FILE`, and the file must exist at
that path inside the step:

```yaml
when:
  - event: cron
    cron: self-improve

steps:
  - name: signals
    image: denoland/deno:2.9.7
    environment:
      UMAMI_API_URL: { from_secret: umami_api_url }
      UMAMI_API_TOKEN: { from_secret: umami_api_token }
      MPA_UMAMI_WEBSITE_ID: { from_secret: mpa_umami_website_id }
      SIGNALS_DATABASE_URL: { from_secret: signals_database_url }
    commands:
      - deno task signals --out .signals/today

  - name: review
    image: registry.example.com/agent-tools:1.0.0
    environment:
      GH_TOKEN: { from_secret: gh_issues_token }
      ANTHROPIC_API_KEY: { from_secret: anthropic_api_key }
      SIGNALS_NOTIFY: { from_secret: signals_notify }
      ALERT_NTFY_URL: { from_secret: alert_ntfy_url }
      ALERT_NTFY_TOPIC: { from_secret: alert_ntfy_topic }
      ALERT_NTFY_TOKEN: { from_secret: alert_ntfy_token }
    commands:
      - >-
        claude -p "The bundle is in .signals/today/. $(cat infra/agents/self-improve.md)"
        --allowedTools "Read(./**),Grep(./**),Glob(./**),Bash(gh issue list:*),Bash(gh issue view:*),Bash(gh pr list:*),Bash(gitleaks stdin --redact),Bash(gh issue create:*),Bash(gh issue comment:*),Bash(deno task signals:notify:*)"
        --disallowedTools "Read(**/.env),Read(**/.env.*),Read(//**/.env),Read(//**/.env.*),Bash(* --body-file*),Bash(* -F*),Bash(* --recover*),Edit,Write,NotebookEdit"
```

No public image has everything the `review` step needs, so `registry.example.com/agent-tools`
stands for your own: an image with `claude`, `gh`, `gitleaks` and `deno` (for `signals:notify`)
installed at pinned versions.

**Any agent harness**, from a checkout whose `infra/envs/.env.signals` holds the production read
settings:

```sh
ALLOW='Read(./**),Grep(./**),Glob(./**),Bash(gh issue list:*),Bash(gh issue view:*),Bash(gh pr list:*),Bash(gitleaks stdin --redact),Bash(gh issue create:*),Bash(gh issue comment:*),Bash(deno task signals:notify:*)'
DENY='Read(**/.env),Read(**/.env.*),Read(//**/.env),Read(//**/.env.*),Bash(* --body-file*),Bash(* -F*),Bash(* --recover*),Edit,Write,NotebookEdit'
deno task signals && claude -p "$(cat infra/agents/self-improve.md)" \
  --allowedTools "$ALLOW" --disallowedTools "$DENY"
```

**A background agent runner** that already starts agent runs on a schedule: add a daily run whose
first command is `deno task signals` and whose prompt is the brief. Give that run the same allowed
and refused tools as above. A runner that cannot limit its agent's tools this way is not safe for
this review.

## Dry run

Try it before it files anything:

```sh
deno task signals && claude -p "Dry run. $(cat infra/agents/self-improve.md)" \
  --allowedTools "$ALLOW" --disallowedTools "$DENY"
```

`ALLOW` and `DENY` are the two lists from "Any agent harness" above.

The brief's "Dry run" section makes the agent file, comment and notify nothing, and answer in
Markdown with the issues, comments and notices it would have made. Read `.signals/<date>/signals.md`
alongside it to check the numbers.
