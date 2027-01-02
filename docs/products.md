# Building a product on Seed

This page starts a product as a copy of Seed and keeps it taking Seed's later changes: fixes,
security updates and new features.

You need:

- A GitHub account, to create the repository from the template.
- Git and Deno, as the [README](../README.md#quick-start) lists.

A GitHub template copy shares no git history with Seed. So Seed's changes arrive as a patch, from
the Seed commit the product last took to Seed's current `main`.
[Pursekin](https://github.com/spy4x/pursekin) is built this way.

## Start a product

Create the repository from the template, as [Get started](get-started.md) shows. Then, in the
product's first pull request:

1. Record the Seed commit the copy came from, in `.seed/commit`. That is the Seed commit whose
   files are exactly those of the product's first commit. Seed's newest commit is not always it: a
   commit that lands in Seed between the copy and this step would be skipped by every later sync,
   without an error. When the file is missing, `deno task init` records the newest Seed commit
   matching any product root by tree (the files in that commit). Without a match it flags a guess
   based on the earliest root's author date. Check that guess before syncing. If there is no root
   or no older Seed commit, init leaves the file unwritten.

   To check by hand, fetch Seed and look for an exact match. Stop if the fetch fails.

   ```sh
   git fetch https://github.com/spy4x/seed +main:refs/seed/main &&
     COPY=$(git rev-list --max-parents=0 HEAD) &&
     git rev-parse --verify "$COPY^{tree}"
   ```

   If there are several roots, or you brought Seed in later, set `COPY` to the commit that
   brought Seed in. Compare its tree (`%T`) with Seed's:

   ```sh
   TREE=$(git rev-parse --verify "$COPY^{tree}") &&
     git log --format='%H %T' refs/seed/main | awk -v t="$TREE" '$2 == t { print $1; exit }'
   ```

   If the files already differed, take the newest commit on Seed's main line strictly older
   than the copy. Compare Seed's commit time with the copy's author time (`%at`), which survives
   an amend:

   ```sh
   COPIED=$(git log -1 --format=%at "$COPY") &&
     git log --first-parent --format='%H %ct' refs/seed/main | awk -v d="$COPIED" '$2 < d { print $1; exit }'
   ```

   Write the verified full hash on one line in `.seed/commit` (create `.seed` if needed). If
   neither command finds a commit, recover the source hash from the original copy before syncing.
   After a guess, take Seed's changes right away so you can check what arrived.

   Pursekin is that case: its first commit on Seed
   ([pursekin#83](https://github.com/spy4x/pursekin/pull/83)) copied Seed's files at `fc379655`
   and changed some of them in the same commit.

2. Create an empty `.seed/skip`. It lists Seed's paths, one per line, that the product never takes
   changes for. Those are the files it deleted and the files that are entirely its own, such as its
   README. List `tests/large-files.txt` there too and keep your own list in it (your files over 800
   lines, one path per line, sorted), because your large files differ from Seed's. List
   `tests/deno-test-api.txt` there as well: a new product keeps it empty, and an existing product
   gets a passing first sync that prints its remaining `Deno.test`, `@std/testing/bdd` and `Deno.*`
   test files ready to paste into `tests/deno-test-api.txt` before adding it to `.seed/skip`. A
   product started before Seed had these lists does both on its main branch before the sync that
   brings them, or that sync adds Seed's lists and its check fails.
3. Delete `AGENTS.seed.md`, which holds the rules of Seed's own repository, and the lines in
   `AGENTS.md` and `CLAUDE.md` that name it. List `AGENTS.seed.md` and `CLAUDE.md` in
   `.seed/skip`, so Seed's later edits to `CLAUDE.md` never conflict with the deleted line. Write
   the product's own rules in a section of their own at the end of `AGENTS.md`: a sync merges
   Seed's later changes to the rest of the file, and a conflict shows only where both changed the
   same lines, such as when Seed adds a section at the end too. A product that rewrites the whole
   file lists `AGENTS.md` in `.seed/skip`. Delete
   `.woodpecker/demo-deploy.yml` too, the deploy of Seed's own demo, and list it in
   `.seed/skip`.
4. Remove or replace what belongs to Seed's own website and its author:
   [the checklist](start-a-product.md).
5. If the copy has a `linked.txt`, it cannot deploy yet. Run
   `sh infra/scripts/linked.sh install`, then
   [`deno task unlink`](development.md#trying-a-library-change-before-its-release) with the
   library's released version, or start from a Seed commit without that file.

A product must not have a page of its own at `/authorize`, `/token` or `/revoke` on the app's host:
the proxies send those to the API, for apps that connect over OAuth
(`libs/platform/oauth-paths.ts`).

## The GitHub browser workflow

Seed checks a pull request on GitHub alone
([how](woodpecker-ci-setup.md#pull-request-steps-on-github)), and runs the full `check` of a push to
`main` in `.github/workflows/main.yml`. A product runs it all on Woodpecker, and `main.yml` skips
itself there. One thing does need a change: Seed's pull request workflows take the reserved `now/`
lane, which a product's tests would fill. A product that runs its tests on Woodpecker sets
`route_pull_request` and `route_pull_request_metadata` in `.woodpecker/ci.yml` and
`.woodpecker/ci-browser.yml` to `{ lane: "${CI_COMMIT_SOURCE_BRANCH:0:4}" }`, and the expected
lane of those events in `tests/ci-lane.test.ts` to the branch's first four characters.

Two more jobs of `browser.yml` have no Woodpecker step: `shell-tests` runs
`infra/scripts/*.test.sh`, the tests of Seed's own merge and sync scripts, of the linked libraries
and of the deploy's copies, and fails when there is none, and `file-store` runs the
[file store suite](files.md#check-it-works) for a high-risk change.
Choose what happens to `.github/workflows/browser.yml`:

- **Woodpecker only:** delete it, `.github/workflows/main.yml`, `infra/scripts/browser-plan.ts`,
  `infra/scripts/browser-plan.test.ts`, `tests/github-browser-workflow.test.ts` and
  `infra/scripts/shell-tests.sh`, and list the six in `.seed/skip`. In `infra/scripts/test.ts`,
  delete the group that holds `browser-plan.test.ts` and the workflow's test. Nothing then runs a
  `infra/scripts/*.test.sh`, though the test guard still accepts one, and the file store suite
  runs only by hand. Left in place with GitHub Actions enabled, the workflow runs the Woodpecker
  steps a second time, and a private repository pays for the minutes.
- **GitHub too:** replace `spy4x/seed` with the product's `<owner>/<name>` in the `evaluate`
  conditions of `.woodpecker/ci-browser.yml`, `.woodpecker/ci.yml` and `.woodpecker/wip.yml`,
  in the `if` of `.github/workflows/main.yml` and in `GITHUB_BROWSER_REPO`
  (`tests/woodpecker-when.ts`), and keep the `now/` lane above. That includes the `evaluate` of
  each workflow's own `when`, which turns the whole workflow off for a pull request. In branch
  protection, require `browser` and remove `ci/woodpecker/pr/ci` and `ci/woodpecker/pr/ci-browser`
  before you merge that change: a pull request reports neither any more, so it could never merge
  while they are required. From then on a `[WIP]` title does not keep the required check from
  reporting, so what keeps such a pull request from merging is your review. A
  product that deploys every push to `main` (it has `.woodpecker/deploy.yml`)
  [deploys as soon as `ci` passes](woodpecker-ci-setup.md#deploy-on-every-push-to-main), so it keeps
  that push's `check` on Woodpecker instead: give `check` in `.woodpecker/ci.yml` and
  `.woodpecker/wip.yml` the `when` conditions `event: [push, tag, cron]`, with no repository
  condition, and `event: [pull_request, pull_request_metadata]`, with `evaluate: *not_on_github`.
  Then delete `.github/workflows/main.yml` and list it in `.seed/skip`.
  `tests/github-browser-workflow.test.ts` expects this once `deploy.yml` exists, with no edit of its
  own. `browser.yml` runs its slow jobs only for a
  [high-risk change](woodpecker-ci-setup.md#pull-request-steps-on-github), because Seed tests `main`
  after merges, on an hourly timer. A product can run the same
  [hourly scheduler](woodpecker-ci-setup.md#products-built-on-seed) with its own environment file.
  Without an hourly run, `needsFull` in `infra/scripts/browser-plan.ts`
  returns `true`, so every pull request runs them.

`.woodpecker/nightly-notice.yml` names `spy4x/seed` too, so in a product a red nightly run tells
nobody until the product adds three secrets and puts its own name there:
[The notice of a red night](woodpecker-ci-setup.md#the-notice-of-a-red-night).

## Take Seed's changes

### Nightly sync

Keep GitHub Actions enabled for the schedule and the default branch named `main`.
After recording `.seed/commit` and `.seed/skip`, create a GitHub Actions environment named
`seed-sync` under **Settings → Environments → New environment**. Set **Deployment branches and
tags** to **Selected branches** and allow only `main`. Add `SEED_SYNC_TOKEN` as an environment
secret inside `seed-sync`.
Use a fine-grained personal access token for this product alone. Give it read and write access to
Contents, Workflows, Issues and Pull requests. Give it read access to Actions and Commit
statuses. Use an account that can squash merge after the required checks pass. Renew the
secret before the token expires.

On a private repository, environments and deployment branch rules require GitHub Pro, Team, or
Enterprise. Without a paid plan, a repository secret is available to workflows on any branch, so
keep push rights limited to people trusted with `main`.

An existing product that stores `SEED_SYNC_TOKEN` as a repository secret keeps working after
this workflow update: GitHub creates the `seed-sync` environment automatically and falls back to
the repository secret until you restrict `seed-sync` to `main`, add `SEED_SYNC_TOKEN` as an
environment secret in `seed-sync`, and delete the repository secret.

The built-in token cannot push new workflow files. Its pull request runs need approval.
See [GitHub's token guide](https://docs.github.com/en/actions/concepts/security/github_token).
Only enable this for a product that trusts Seed's main branch, including its workflows.

At 19:27 UTC, `.github/workflows/seed-sync.yml` runs `deno task seed:sync` in the product.
It skips Seed itself. To run it now, use **Actions → Seed sync → Run workflow** on main.
Locally, use Python 3.10+, recent Git with `merge-tree --merge-base`, Deno and an authenticated
GitHub CLI. If the product has `linked.txt`, run `sh infra/scripts/linked.sh fetch` first,
as the workflow does. Run `deno task seed:sync --preview` to see the paths needing review
without publishing.
Both commands compare the two remote main branches, leaving local edits alone.

- The sync takes Seed's newest commit that passed the full tests and has no
  [linked library](development.md#trying-a-library-change-before-its-release). Passed means one
  scheduled Woodpecker run of `ci`, `ci-browser`, `e2e-full` and `e2e-switched` and one
  `hourly.yml` run on GitHub all succeeded for that commit. Later commits wait for their own
  tests, or until the library is released and Seed uses the release. The output names the
  commit taken and says when newer ones wait. With no such commit the product stays as it is.
- It merges the changes outside `.seed/skip` in a temporary Git index. A product deletion
  against a Seed edit goes into the skip list unless Git detects a move, which needs review.
  Independent translation stamps merge by key.
  Competing exact package pins take the higher version. If only the root lockfile conflicts,
  Deno rebuilds it from the manifests. No project task from the incoming tree runs with the token.
- A clean change updates `.seed/commit` on `automation/seed-sync`. The product's pull request
  runs its checks. The sync waits up to 45 minutes for the `browser` workflow or, without
  that file, both `ci` and `ci-browser` from one Woodpecker pull request pipeline. Once
  GitHub also reports a clean merge status, it squash merges that exact head. A red or slow
  run leaves the pull request open. The next run reuses the branch and pull request.
- Conflicts or migration changes stop the sync before a push. It lists the paths and commit
  range in one issue, filed with the `p1-tooling` label and updated on later nights. An update
  keeps the labels people set. Take those changes manually below. The next clean run closes the
  issue. A run with the same inputs makes no new commit.

When untranslated texts arrive from Seed through the nightly sync, wait for Seed's next daily
translation batch to arrive in a later sync. Translate them in the product only when a release
cannot wait. For a product's own English changes, install `infra/ci/seed-translations@.service`
and `infra/ci/seed-translations@.timer` with `~/.config/seed-translations/<product>.env` setting
`TRANSLATIONS_GITHUB_REPO`, `TRANSLATIONS_REPO_DIR`, `TRANSLATIONS_REMOTE`,
`TRANSLATIONS_STATE_DIR` and `TRANSLATIONS_BRANCH` (see
[Daily translation batch timer](releases.md#daily-translation-batch-timer)).

To undo a sync, disable the **Seed sync** workflow in Actions, then revert the sync's pull
request. The revert also restores the earlier `.seed/commit`, so an enabled workflow would take
the same commit again that night. Enable it once Seed has a tested fix.

### Manual sync

Make one pull request on a branch of its own.

1. Find the commit to take, apply the patch and record the new commit. Run the whole block in
   bash or zsh, with the tools the nightly sync needs locally (above). `--tip` fetches Seed's main
   into `refs/seed/main` and checks that the recorded commit belongs to its history. If it fails,
   stop and correct the cause before retrying.

   ```sh
   (
     set -o pipefail
     tip=$(deno task seed:sync --tip) || exit 1
     base=$(cat .seed/commit) || exit 1
     [ "$tip" != "$base" ] || { echo "Seed has nothing newer that passed its tests yet." >&2; exit 1; }
     git update-ref refs/seed/tip "$tip" || exit 1
     paths=$(printf '.\n'; sed '/^$/d; s/^/:!/' .seed/skip) || exit 1
     printf '%s\n' "$paths" | tr '\n' '\0' |
       xargs -0 git diff --binary "$base" "$tip" -- | git apply --3way &&
       echo "$tip" > .seed/commit
   )
   ```

   `refs/seed/tip` is the commit the nightly sync would take: fully tested and without a
   `linked.txt`. Commits after it wait for a later sync.

   The paths reach git through `xargs`, so the shell never expands a `*` or `[` in a `.seed/skip`
   entry or splits one at a space. If the patch fails, `.seed/commit` still names the old commit.
   See [When the patch does not apply](#when-the-patch-does-not-apply).

2. Check [migrations](#migrations), then run every check before opening the pull request:

   ```sh
   deno task check
   ```

   If a task fails with "The lockfile is out of date", because the product's dependencies differ
   from Seed's, run `deno install --frozen=false`, commit `deno.lock` and run the check again.

### The daily review

A product that runs [the self-improving review](self-improving.md) starts it from a pipeline or a
runner that no sync changes. It must start `infra/agents/self-improve.sh`, which holds the agent's
limits: replace a `claude` command copied from an earlier version of that guide. After a sync that
changes the guide's "Run it daily" or "Reach GitHub", compare the settings and the rights of the
GitHub token with it again.

### Migrations

New Seed and product migrations use UTC timestamps (`YYYY_MM_DD_HHMMSS_words_in_snake_case.sql`).
Existing legacy counter files (`YYYY_MM_DD_NNNN_*`) stay untouched and always run before UTC
timestamp files under era-aware ordering (`compareMigrationFiles`). Never rename a migration
already on the product's `main`.

After the patch, run `git fetch origin main` and `deno task test tests/migration-names.test.ts`.
It checks that new migrations have a valid UTC timestamp no more than 1 hour in the future, share
no recorded stem, and sort after the newest migration at the branch's fork point. Parallel
migrations with distinct UTC timestamps do not need renumbering.

An incoming migration may add a column or table that the product already added in a migration of its
own. Applying both fails, so delete the incoming file and list it in `.seed/skip`. First copy
anything else the file does (other columns, constraints, triggers, data updates) into a new product
migration: no check notices a lost data update. Keep the product's column when it has the same name,
type and default as Seed's; otherwise bring it in line in that new migration, because Seed's code
now reads that column.

### Your own account events

Number your product's account events (`AuthAuditEventType`, the rows of `auth_audits`) from 1000 to
32767. A Seed update replaces the list of numbers the database accepts, so a row with a lower number
of your own stops the deploy. Seed may also give that number another meaning later.

An event from 1000 up needs no migration. Add it to the enum and to `authAuditBaseSchema`
(`libs/domain/identity/auth-audit.ts`). Give it a tone in `AUDIT_TONES` and a label in
`AUDIT_EVENTS` (`libs/ui/admin/user-tabs.tsx`), and the label's text in `i18n/admin/audit/en.ts`
([Translating](../i18n/TRANSLATING.md)). Products inherit English-only pull requests and the
tag-only CI translation check; a product that deploys from `main` without a release tag shows
English for pending messages and should run `deno task i18n:pending --strict` before such a deploy.

If your product already uses a lower number, move it in the branch that takes Seed's next change to
the list. Add a migration of your own, and change the number in the enum in the same release. Give
it a UTC timestamp ([Migrations](#migrations)) that makes it run after the newest migration on your
`main` at your branch's fork point, and before the incoming Seed migration. If the naming check
refuses the incoming file, rename that file to the current UTC time first. This one moves event 58
to 1000:

```sql
ALTER TABLE auth_audits DROP CONSTRAINT auth_audits_event_type_check;
UPDATE auth_audits SET event_type = 1000 WHERE event_type = 58;
ALTER TABLE auth_audits
    ADD CONSTRAINT auth_audits_event_type_check CHECK (event_type > 0);
```

Keep the constraint's name: Seed's migration drops it by that name and then sets the full check. A
Seed migration older than `2027_02_10_0028` that replaces the list refuses your moved rows. If the
same update brings one, delete those statements from the incoming file, or list it in `.seed/skip`
when it does nothing else.

## When the patch does not apply

| What you see                | What to do                                                         |
| --------------------------- | ------------------------------------------------------------------ |
| Conflicts                   | Resolve them (below), then record the commit yourself              |
| "does not exist in index"   | The product deleted that file: add it to `.seed/skip` and rerun    |
| "No valid patches in input" | Every Seed change is in a skipped path: record the commit yourself |

One missing file stops the whole patch: Git may print "Applied patch to …" for many others and still
change nothing. After adding the paths, rerun the block and check that `git status` lists the
changes.

On a conflict, keep the product's version of a file it changed on purpose: its aggregates, screens,
brand and website copy. Keep Seed's version of anything else.

If sync reports conflicts when Seed moves app or admin messages into feature folders, apply
the patch above on a clean branch. An unedited catalog needs no extra step. If the product changed
the old flat files, keep Seed's task and scripts. Before editing the conflict markers, restore the
product's committed catalogs, including locks, and split them together. For the admin panel,
replace `app` with `admin` in each command and path below.

```sh
git restore --source=HEAD --staged --worktree -- i18n/app
deno task i18n:split app
git diff "$(cat .seed/commit)" refs/seed/tip -- i18n/app
```

The script runs local catalog modules. Use it only on trusted files. It puts unfamiliar prefixes in
`i18n/app/product/`. Compare the result with `refs/seed/tip:i18n/app` and carry over any Seed edits
since the last sync, including new features in every language's joining file. Keep product messages
and their lock lines. Run `deno task test i18n/i18n.test.ts` and `deno task i18n:pending`, then
stage the result with `git add -A -- i18n/app`.

For conflicts in flat website catalogs, follow the same steps with `i18n/site` in place of
`i18n/app` and run `deno task i18n:split site`. Replace copy by page, such as `i18n/site/home/`
or `i18n/site/pricing/`. See the [website folder list](start-a-product.md) for shared copy.
Add a folder to `.seed/skip` only if the product owns all its text and has replaced or removed
every page using it. Otherwise a later Seed page could ask for a key missing even in English.
If you delete a folder, remove its import and spread from every `i18n/site/<language>.ts`.

Every namespace (`app`, `admin`, `site`, `mail`, `errors`) has an `overrides/` folder that stays
empty in Seed and is spread last in each `i18n/<namespace>/<language>.ts` joining file. Put
product-specific replacements for Seed sentences there instead of editing Seed's feature catalogs
(or `i18n/errors/base/` and `i18n/mail/base/`), and add the explicit folder paths
`i18n/app/overrides/`, `i18n/admin/overrides/`, `i18n/site/overrides/`, `i18n/mail/overrides/`, and
`i18n/errors/overrides/` to `.seed/skip` (Git pathspecs do not treat `i18n/*/overrides/` as a
directory exclusion) so Seed syncs leave your wording untouched. Every key in `overrides/en.ts` must
exist in the namespace's non-override English catalog; `i18n/i18n.test.ts` fails on unknown keys or
if `overrides` is not spread last. To override a non-English sentence, add the same key in
`overrides/en.ts` as well so placeholder, tag, plural, and unknown-key checks still run.

Leave `refs/seed/tip` unchanged until you finish. Only after resolving and staging every
conflict, or verifying that every change was skipped, record the commit yourself:

```sh
git rev-parse refs/seed/tip > .seed/commit
```

When the product deletes one of Seed's files, or takes it over completely, the same pull request
adds its path to `.seed/skip`.

Skip the file's own test with it. Before skipping a file, run `git grep` for its name: when a file
that Seed still updates imports it, keep a file at that path with the exports Seed's code uses.

Some files are slots that Seed ships empty for the product to replace, such as the product's own
kinds of group activity, `libs/domain/groups/product-activity.ts`
([Connect a feature to the app](aggregate-extras.md#add-a-kind-to-the-activity-log)). Replace the
file and list it in `.seed/skip` too.

The sync that brings the bot check ([Bot check](bot-check.md)) changes nothing until the product
sets `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in its env. A product that rewrote its
content security policy must allow `https://challenges.cloudflare.com` in `script-src` and
`frame-src` while the check is on, as Seed's apps do. A product that took over a subscribe or
sign-in screen adds the library's `Turnstile` widget (`@spy4x/preact-ui/turnstile`; on the
website, its `turnstileField`) to it, or that form is refused once the keys are set.

The sync that brings the feature folders moves every file of `libs/ui`. Before it, a product
adds the new path beside each `libs/ui` entry in `.seed/skip`: with only one of the two, the patch
deletes the old file or adds the new one. After it, it removes the old entries, fixes the imports in
its own files and moves its own screens into feature folders.

The sync that brings the visitor's address behind Cloudflare changes how the API must read it. A
product's own API code that calls `requestInfoFromContext` or `userThenIp` switches to
`visitorRequestInfo`, `userThenVisitor` or `requestClientIp` from `libs/server/http/client-ip.ts`;
`git grep -nE "requestInfoFromContext|userThenIp" apps/api` lists them. A product that changed
Traefik's labels removes its `strip-cf-ip` middleware from every router too.

The sync that brings `API_WS_PORT` moves the API's WebSocket to a port of its own, 8001 by default.
Seed's compose files already route it. A product with a proxy or a compose file of its own sends
the path `/api/ws` to that port and everything else under `/api` to `API_PORT`, as before. On
`API_PORT` a WebSocket is refused with 426 and a log line that names the setting; the SPA then
keeps working over HTTP, without live updates, so check that the app says "Online" after the
deploy. A product whose `API_PORT` is already 8001 sets another `API_WS_PORT`: the API does not
start with both on one port. One that starts the API with a permission list of its own, not
`--allow-all`, adds the port to `--allow-net` and
`WS_NO_BUFFER_UTIL,WS_NO_UTF_8_VALIDATE` to `--allow-env`.

A product's own personal-token API routes go into one list,
`apps/api/features/token-api-resources.ts`
([Adding routes for a product](token-api.md#adding-routes-for-a-product)).
Add a line there and keep Seed's; do not skip
the file.

## Seed's agent skills

A product keeps Seed's skills in `.claude/skills/` for features, admin pages, syncs and deploys.
Syncs bring Seed's later changes to them. Put your own skills in folders of their own there. A
skill you rewrite or delete goes into `.seed/skip`. `recapture-shots` is for Seed's own pictures:
edit it if you keep their recorders, else delete it, and list it in `.seed/skip` either way.

## Give back to Seed

Code that any product built on Seed would need belongs in Seed. Code that any project could use
belongs in the shared libraries, `spy4x/ts-libs` and `spy4x/preact-components`.

A product that needs such a change makes it there first, merges it, and then takes it with a sync.
It never ships a local version to move later.

## Next

- [Start a product: what belongs to Seed's own website](start-a-product.md)
- [Deploy](deploy.md)
