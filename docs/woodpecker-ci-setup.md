# Woodpecker CI Setup Guide

## Overview

The pipeline is two workflows: `.woodpecker/ci.yml` (`install`, `audit`, `check`, `secrets`, the
steps that start the stack and the eleven image steps) and `.woodpecker/ci-browser.yml` (`browser`,
`lighthouse`, `e2e-smoke`). Woodpecker reads every `*.yml` file in the `.woodpecker/`
folder at the repository root as its own workflow and runs them at the same time, each in its own
checkout with its own services, with no setting to change in its web interface. Every product copied
from the template gets the pipeline the moment its repository is activated in Woodpecker. They
report `ci/woodpecker/pr/ci` and `ci/woodpecker/pr/ci-browser` on a pull request, and a product's
branch protection requires both. `spy4x/seed` itself runs nothing here on a pull request:
[GitHub checks it](#pull-request-steps-on-github). What this page says about pull requests on
Woodpecker holds for a product.

The nightly run adds four workflows: `e2e-shards.yml`, the whole browser suite in four parts,
`e2e-full.yml`, which reports that all four passed, `e2e-switched.yml`,
the browser specs that need a stack started with a switch, and `nightly-notice.yml`, which
[reports a red night](#the-notice-of-a-red-night).

`ci.yml` runs on every pull request, every push to `main` and every release tag `v<digit>*`.
It also accepts `nightly` and `hourly` on `main` (below). `ci-browser.yml` runs on each except
pushes to `main`. A tag
`ci-image-<n>` runs only `ci-image.yml` ([The CI image](#the-ci-image)). The `image-scan` cron runs
only `image-scan.yml` ([The weekly image scan](#the-weekly-image-scan)). A push to `main` runs
`install`, `audit`, `check` and `secrets`. In `spy4x/seed`, its `check` runs
[on GitHub](#pull-request-steps-on-github) instead. The pull request already ran the rest, and the
nightly run builds the images and the Android app. A push to any other branch runs
nothing. Open a pull request to run the pipeline. This is the one list of CI's steps. Other pages
link here.

A pull request opened before the split into two workflows reports no `ci/woodpecker/pr/ci-browser`
until it merges `main`, so it cannot merge before that.

A pull request whose title starts with `[WIP]` runs `.woodpecker/wip.yml` instead: `install`,
`check` and `secrets` only, copies of `ci.yml`'s steps, reported as `ci/woodpecker/pr/wip`. While
the pull request changes no file, as with only the empty commit that claims an issue, it runs
nothing (`on_empty: false`). Removing `[WIP]` from the title starts `ci.yml` and `ci-browser.yml`
without a new push (Woodpecker's `pull_request_metadata` event with the reason `edited`), and every
later push runs them too. A commit pushed while the title starts with `[WIP]` has neither
`ci/woodpecker/pr/ci` nor `ci/woodpecker/pr/ci-browser`, which the product's branch protection
requires, so it cannot merge. Putting `[WIP]` back without a push runs nothing and keeps the earlier
statuses, so it does not block a merge. A body edit also counts as `edited`. Both workflows ignore
it if the preceding pipeline on the target branch is a pending, running or green full run for the
same pull request and commit.
Woodpecker exposes only that one predecessor to the filter. An intervening pipeline can therefore
cause another run. On promotion, `check` asks Woodpecker for a successful push check on this pull
request, target and commit. It gives a running check up to 315 seconds.
Without confirmation it runs the check itself.

```
ci.yml (Postgres and Valkey services)       ci-browser.yml (its own Postgres and two Valkeys)

fetch-linked, secrets                       ready
install ─┬── check                          browser (                e2e-smoke
         ├── integration                      e2e-mpa, e2e-spa)      (pull request, tag)
         ├── backup-restore                     └──────────┬───────────┘
         ├── alert-rules                    lighthouse (website changes, nightly, hourly, tag)
         └── runtimes                       linked-libraries (pull request)
the nine images (Dockerfile or manifest changes, nightly, tag):
image-node, image-bun,
image-mpa-node, image-mpa-bun,
image-base ── image-api, image-spa,
              image-mpa, image-admin
image-backup, image-db (pull request: backup, database or ci.yml changes)
android (Android app changes, nightly, tag)

e2e-shards.yml (nightly or hourly, after ci-browser, four parts, each its own Postgres and Valkey)
e2e-full.yml (nightly or hourly, after all four parts passed)
e2e-switched.yml (nightly or hourly, own Postgres and Valkey)
nightly-notice.yml (nightly, after the five others)
```

A [linked library](development.md#trying-a-library-change-before-its-release) can be on `main`, so
`fetch-linked` runs on every event, before the install, the audit and the app images, and
downloads the linked commits when there is a `linked.txt`. `linked-libraries` runs last on every
pull request. It fails unless each linked commit is on its library's `main`. A release tag starts
with `released-libraries` in `release.yml`, which refuses any linked library before an image is
built.

`browser` and `e2e-smoke` start together, and `lighthouse` starts when both have ended. A pull
request that changes no file of the website skips `lighthouse`. `ready` always runs, because a pull
request that changes no file the browser steps read skips every other step of `ci-browser.yml` but
`linked-libraries`, which waits for `ready`, and a workflow with no step left posts no status, so
the required `ci/woodpecker/pr/ci-browser` would never arrive.

A pull request that changes only Markdown outside the product (the root `*.md` files, any
`README.md`, `docs/**/*.md`, `i18n/*.md`, `.github/` and `.claude/`: `markdown_only` under
`variables` in `ci.yml`) skips `integration`, `backup-restore`, `alert-rules` and `runtimes`, which
cannot fail over such a change and took about 20 minutes. A pull request also skips `runtimes`
unless it changes a file the API, the worker or the website read (the `include` list of the step in
`ci.yml`, so not the SPA or the admin app alone). `check` still runs, and so does `lighthouse` when
its own list names a changed file; the images only when one of their own files changed (below).

`browser` and `e2e-smoke` use include lists in `ci-browser.yml` (`browser_paths` and `smoke_paths`)
instead: a pull request that changes none of the files they read, such as only `infra/backup/`,
skips them, and one that changes a file under `apps/`, `libs/`, `i18n/` or `e2e/` runs both.
`browser` also runs when a guide in `docs/*.md` or a picture in `docs/*.svg` changed, because the
website renders them and `e2e/mpa/docs.mpa.ts` tests the guides. A new file either step reads goes
into its list. `ci-browser.yml` still runs `ready`.

Woodpecker runs the steps of a workflow in stages: a step starts only when the whole stage before
it has ended, so a workflow's wall time is the slowest step of each stage, added up, and the
pipeline's is that of the slower workflow. Checks that must run one after another in the shared
checkout are therefore commands of one step, `browser` (the reasons are in `ci-browser.yml`).
`lighthouse` is a stage of its own in `ci-browser.yml`, because lab performance falls when another
step shares the CPU; `ci.yml`'s steps run at the same time in their own workflow, and may share
the host with it.

- `install` runs `deno install --frozen` once, retried twice after a failure as in the
  Dockerfiles (every `deno install` of the pipelines does, the one in `ci.yml`'s `android` step
  included, and each attempt stops after five minutes), beside `audit`, `secrets` and
  the images, and writes the npm packages into the checkout's `node_modules`. The next stage runs
  `check`, `integration`, `backup-restore`, `alert-rules` and `runtimes` together. The first two
  also depend on `secrets`, which deepens the clone and fetches the target once. Both readers use
  the same history. `runtimes` works in a copy of the checkout (with the checkout's `node_modules`)
  and `backup-restore` in a scratch folder
  ([#1179](https://github.com/spy4x/seed/issues/1179)).
- `check` runs `deno task check`: format, lint, type check and unit tests. On a pull request or
  its title edit, the unit tests and `integration` run only the test files whose imports reach a
  file the pull request changes, since the merge base with its target branch, and the log says how
  many ran and how many were skipped. A blog post or a `.woodpecker/` file runs the tests that read
  it, and a migration or `schema.sql` runs every integration test. `.woodpecker/ci.yml`,
  `deno.lock`, a `deno.json`, `package.json`, `linked.txt`, the test scripts and any deleted file of
  these kinds run them all ([the full list](development.md#which-tests-a-pull-request-runs)).
  A git failure fails the step, so a broken selection shows instead of silently costing a full run.
  Test groups that read the source tree from disk or run a program always run whole. A push to
  `main`, a tag and the nightly run test everything.
  Its container starts with an empty Deno cache, so it first downloads the modules with
  `deno cache --frozen`, retried twice like `install`; `integration` does the same.
  CI has no `heavy.sh` limiter, so `check` runs at once ([development.md](development.md)).
- `audit` runs `deno audit` beside `install`, on every event
  ([#495](https://github.com/spy4x/seed/issues/495)). It reads `deno.lock`, asks the npm registry
  for known advisories and fails on any; it writes nothing into the checkout, which is why it runs
  `deno audit` and not `deno task audit` (that would install `node_modules` first). A failure is
  retried twice, because a registry error also exits 1, so an advisory fails the step after about
  40 s. Run it locally with `deno task audit`. Fix an advisory by bumping the package, or the
  package that pulls it in. When the package that pulls it in has no release with the fix, force
  the fixed version under `overrides` in `package.json`. Deno applies an override only when it
  resolves the package again: bump the parent in the same change or, when the parent has no newer
  release, take its line out of each `deno.json`, run `deno install --lockfile-only --frozen=false`,
  put the lines back and run it again. Today `node-html-parser` is forced to 9.0.22:
  `@preact/preset-vite` pulls version 6 in through `vite-prerender-plugin`, and with it a `domutils`
  that has advisories. Drop that override once `vite-prerender-plugin` asks for `node-html-parser`
  9 or later.
  `deno audit --ignore` cannot accept an advisory yet: it matches only CVE ids,
  which the npm registry does not send
  ([denoland/deno#36338](https://github.com/denoland/deno/issues/36338)). Once it works, an
  accepted advisory goes into the `audit` task and the step as `--ignore=<GHSA or CVE id>`, with
  a comment saying why and a link to the issue that removes it.
- `secrets` scans commits for secrets with gitleaks, beside `install`, on every event. A pull
  request scans its own commits since it left the target branch, so a key added and then removed in
  the same pull request still fails it; every other event scans the whole history. The log
  shows each finding with its value redacted. Run it locally with `gitleaks git . --redact` (every
  branch) or `gitleaks git . --redact --log-opts=origin/main..HEAD` (your branch, as CI does).
  A fake value in a test must itself contain `fake` or `0123456789`; its variable's name does not
  count. If it cannot, add the value to `.gitleaks.toml` as an anchored regex (`^…$`). That file
  allows a finding only when both match: the file is a `.test.ts` or `.test.tsx` file or a `.ts`
  file directly in `tests/integration/`, and the value is listed. For any other false positive, a
  `gitleaks:allow` comment at the end of the line still works in every file. `.gitleaksignore` is
  for other findings in commits that are already pushed. Add the fingerprint gitleaks prints, under
  a `#` comment that says why it is no secret. A fingerprint names one commit, so after a squash
  merge the new commit needs its own entry. A real secret is revoked first: removing it from the
  history does not help once it is public.
- `integration` runs `deno task test:integration --parallel`, four test files at a time, against a
  throw-away `postgres:19.0-alpine` service (user `tester`, password `ci-throwaway`, database
  `template_test`, reachable as host `postgres`) and a `valkey/valkey:8.1` service (password
  `ci-throwaway`, host `valkey`). It waits over TCP for both servers, see docs/handoff.md trap 3.
  The Postgres service runs with `fsync`, `synchronous_commit` and `full_page_writes` off: its data
  is thrown away with the run. It keeps that data in memory when `/dev/shm` has 1 GiB free, else on
  the agent's disk. Docker gives a container 64 MB there; to raise it, set
  `WOODPECKER_BACKEND_DOCKER_LIMIT_SHM_SIZE=2147483648` (2 GiB, in bytes) on the agent. It applies
  to every step and service, and used memory counts against `WOODPECKER_BACKEND_DOCKER_LIMIT_MEM`.
  Both GitHub and Woodpecker then run `infra/scripts/blog-site-languages.sh` against the same
  services. In a temporary copy where the website serves only the default language, it checks
  blog requests, translations and feeds. Run it locally with
  `bash tests/integration/run-throwaway.sh bash infra/scripts/blog-site-languages.sh`.
  To run the full unit suite in this configuration, set `SITE_LANGUAGES` to `[DEFAULT_LANGUAGE]`
  in `libs/domain/identity/preferences.ts` in a disposable Git worktree and run `deno task test`.
- `backup-restore` runs `infra/backup/restore.test.sh` in the `postgres:19.0` image against the same
  Postgres service: it backs a database up with restic, restores it into an empty one and compares
  them (docs/backups.md). Pull requests and title edits run it for changes to the backup scripts
  and image, Postgres image, database schema and migrations, or `infra/scripts/db-*.ts`.
- `alert-rules` tests the alert rules with vmalert-tool on changes to `infra/configs/`.
  Both checks also run for changes to Compose, `infra/envs/` or `.woodpecker/ci.yml`, when
  Woodpecker lists no changed files, and on release tags and nightly runs.
- `browser` builds and tests the two apps in order:
  - e2e-mpa runs the website's browser tests with `e2e/mpa/run.sh`. On a pull request or a title
    edit, `--workers=2` runs two files at once. Tests within each file stay in order. Tags and
    nightly runs keep one worker.
  - e2e-spa: the production SPA behind nginx (`e2e/spa/run.sh`).
- `lighthouse` reuses the website build (or builds it if `browser` was skipped) and runs
  `deno task lighthouse` (`apps/mpa/lighthouse/run.sh`): the website's pages, served behind nginx
  with gzip, must score at least 95 for performance and 100 for accessibility, best practices and
  SEO in Lighthouse mobile. The pages are listed in `apps/mpa/lighthouse/lighthouserc.json`, and the
  nightly run and a tag measure each three times. A pull request measures only the pages in
  `apps/mpa/lighthouse/quick.ts`, one run each (`LIGHTHOUSE_PAGES=quick`), against the same scores.
  Each run first waits for the host's 1-minute load to fall below its thread count
  (`apps/mpa/lighthouse/quiet.ts`), up to 8 minutes for the full run and 3 for the quick one, then
  measures either way, and prints the load at the end and at its highest. When only performance
  failed, in a quick run or with a busy host, it waits again, up to 8 minutes, and measures the
  failed pages once more, three runs each. If that second measurement fails only on performance
  and the host stayed busy, it logs an inconclusive warning instead of failing; any other failure
  is final (`measure.ts`). Lighthouse waits
  for `ready` and for each of `browser` and `e2e-smoke` that runs. Skipped steps do not block it.
  The nightly run and a tag run it unless `browser` failed, and a
  push to `main` never. A pull request runs it only when it changes a file the website is built
  from: the `path`
  list of the step in `ci-browser.yml` (`apps/mpa`, `libs/ui`, `libs/domain`, the `libs/server`
  members the website imports, the two API files its stand-in blog API serves, `i18n`, the guides in
  `docs/*.md` and their pictures in `docs/*.svg`, the manifests, `deno.lock` and `ci-browser.yml`
  itself). A new import of the website from another folder adds that folder to the list. The
  separate nightly `e2e-shards` workflow waits for `ci-browser` to finish.
- `image-node`, `image-bun`, `image-mpa-node` and `image-mpa-bun` build the Node and Bun images of
  the API and the website with kaniko, pushing nothing. The nightly run and a tag always build them,
  a push to `main` and the hourly run never. On a tag `release.yml` waits for `ci.yml`, so it
  publishes no image while one of them does not build. A pull request builds them only when it
  changes what decides whether an image builds: the Dockerfiles, `.dockerignore`, `deno.jsonc`,
  `deno.lock` and `ci.yml` (`image_when` under `variables` in `ci.yml`). A source change that breaks
  a bundle is caught by the next nightly run
  ([ringmaster-prototype#296](https://github.com/spy4x/ringmaster-prototype/issues/296),
  [#3944](https://github.com/spy4x/seed/issues/3944)), to save CPU on the shared CI host. A product
  that deploys on every push finds such a break when the server builds the images, and a repository
  with no `nightly` cron finds it only on a tag.
- `image-base`, `image-api`, `image-spa`, `image-mpa` and `image-admin` build the production
  Dockerfiles that `deno task deploy` builds (`Dockerfile.base`, `apps/api/dockerfile` and the
  `dockerfile.prod` of the SPA, the website and the admin app), on the same events and paths as
  the steps above. The last four start `FROM ${BASE_IMAGE}`, and kaniko starts only from an image in
  a registry, so `image-base` pushes the base to a throwaway `registry` service of the pipeline
  (no login, no secret, gone with the run) and the others pull it from there and push nothing.
  Those four run beside `check`, whose tests delete scratch folders under `tests/`, and kaniko fails
  when a folder vanishes while it lists its context. So each builds from an archive of the checkout
  without `tests/`.
- `image-backup` and `image-db` build `infra/backup/Dockerfile` and `infra/postgres/Dockerfile`,
  pushing nothing, on a pull request that changes `infra/backup`, `infra/postgres` or `ci.yml`
  (`data_image_when`). A push to `main`, a tag and the nightly run never run them.
- `android` runs the [Android build](android.md) alongside `check` in the Android SDK image.
  It copies only `apps/android` to a temporary directory and deletes it on exit. Its install and
  Gradle distribution download are tried three times, five minutes each; the build runs once.
  The nightly run and a tag always build it, a push to `main` and the hourly run never, and a pull
  request only when it changes `apps/android`, `deno.jsonc` or `ci.yml`.
- `e2e-smoke` runs the product's smoke set on a tag and on a pull request that changes a file it
  reads (the `smoke_paths` list in `ci-browser.yml`: the apps, `libs/`, `i18n/`, `e2e/`, its
  scripts, the manifests and the lockfile):
  `deno task e2e:local --smoke --changed --workers=2 --max-failures=3`, the script a developer
  runs. On a pull request `--changed` adds each `e2e/*.e2e.ts` it changes (`CI_PIPELINE_FILES`,
  which Woodpecker leaves unset past 500 changed files). Every spec runs against the built SPA
  in the container's nginx (`E2E_BUILT=nginx`), built in a scratch folder of the
  run. It runs against
  the Postgres and Valkey services (`E2E_SERVICES=environment`). It runs two spec files at once, and
  records no trace. The set is `SMOKE_SPECS` in
  `infra/scripts/e2e-local-plan.ts`: `auth-profile-ws-push.e2e.ts`, `sign-in-next.e2e.ts`,
  `notes.e2e.ts`, `profile-two-tabs.e2e.ts`, `groups-pages.e2e.ts`, `url-filters.e2e.ts` and
  `admin-jobs.e2e.ts`. A pull request that breaks sign-in, the profile, notes, the groups pages or
  the admin app's Jobs screen in a browser fails here. Then `deno task e2e:switched --changed` runs
  each changed spec that needs a switch, on a stack started with it.
- `e2e-shards` runs every `e2e/*.e2e.ts` on `nightly` and `hourly`, against the built SPA in the
  container's own nginx, as `e2e-smoke` does. The workflow is a matrix of four, and Playwright gives
  each part a quarter of the spec files: `deno task e2e:local --max-failures=10 --shard=1/4` to
  `4/4`. Each part has its own checkout, services and status (`ci/woodpecker/cron/e2e-shards/1` to
  `4`), and needs a free agent of its own. It starts after `ci-browser` has ended, also when that
  failed or was killed, because Lighthouse measures alone on a host they may share. It is not part
  of the pull-request check, so it blocks no merge. A cold `deno task` can download packages before
  the script starts. The workflow tries the install up to three times before running the suite once.
  If installation fails, the suite never starts. To change the number of parts, change the matrix
  and `shards` in `infra/scripts/seed-hourly.sh` together.
- `e2e-full` runs after all four parts passed and does nothing else. Its one status,
  `ci/woodpecker/cron/e2e-full`, is what the nightly sync of each product looks for
  ([Take Seed's changes](products.md#take-seeds-changes)). When a part fails, Woodpecker skips it
  and the status stays pending.
- `e2e-switched` runs the specs that `e2e-shards` skips because they need a switch
  (`SWITCHED_SPECS` in `infra/scripts/e2e-local-plan.ts`), on `nightly` and `hourly`:
  `deno task e2e:switched` starts a stack of its own for each, the second also after the first
  failed.
- The browser steps run in the CI image ("The CI image" below), built on
  `mcr.microsoft.com/playwright`, which ships Chromium and its system libraries, with the pinned
  Deno release in it. Playwright's own browser download, run through Deno in the plain Deno image,
  hangs. The Playwright tag in `infra/ci/playwright.dockerfile` must equal the Playwright version in
  `deno.jsonc` (`e2e` task), because the browser build in the image belongs to that version.
- `browser` and `e2e-smoke` run at the same time in the checkout of `ci-browser.yml`. `browser`'s
  scripts keep the API's `vapid.json` in the checkout's root and use the `valkey` service;
  `e2e-smoke` keeps its keys in a scratch folder (`VAPID_KEYS_PATH`) and uses `valkey-smoke`, so
  neither worker takes the other's jobs. It builds the SPA in that scratch folder too, so its
  build never meets `browser`'s in `apps/spa/dist`. `ci.yml`,
  `e2e-shards.yml` and `e2e-switched.yml` have a checkout and services of their own, so their steps
  never meet these.
- The services (`postgres`, `valkey`, `valkey-smoke`) set an `entrypoint` list, never `commands`.
  A `commands` list runs under a shell that ignores the stop signal, so the run killed the service
  after 20 s (exit 137) and showed it failed on a green pipeline. Without the shell, a service
  exits cleanly when the run stops it (`tests/ci-images.test.ts`). A cancelled run may still show
  them killed. The cause of a red pipeline is the first failed step that is not a service.
- Both steps stop after that many failed tests. With sign-in broken every test fails, each after
  30 s, and a step would otherwise run into the script's deadline.
- A failed test is not retried: one failure fails the step, so a test that fails every second run
  shows red, not green (`tests/playwright-retries.test.ts`).

None of these steps needs a secret; only the [notice](#the-notice-of-a-red-night) does. A pull
request from a fork waits until someone approves it in Woodpecker, because the repository
requires approval for forks.

Every Deno step runs `deno install --frozen` first, or after `install` has, so a `deno.lock` that
does not match `deno.jsonc` fails the pipeline instead of being rewritten.

## The hourly check on Seed main

One user timer on the merge workstation looks at the latest main commit each hour. It also
checks once after a missed tick. It starts one pair of runs at a time: while an earlier pair is
unfinished, a tick logs which commit it waits for and dispatches nothing. A pair dispatched more
than 3 hours ago no longer holds the next one back, and neither does an `unknown` or `error`
result. Keep the user manager running between logins. Use the same
account as `merge-seed.sh`, which refuses to merge while the timer starts both runs; a direct
merge can still land between them. When a provider then runs another commit, the timer drops
that record and reports nothing. It checks the same commit again if it is still main's tip,
else the newer one. The timer needs Bash, jq, flock, GNU coreutils and `gh` signed in as
`spy4x` with Actions and Issues write access. The workstation's Woodpecker API helper needs
permission to run repository 15's crons.

First check the repository's **Crons** settings. Create `hourly` once, **disabled**.
Woodpecker accepts manual runs of a disabled cron. Enabling it would bypass the commit check.

```sh
~/sync/code/dotfiles/tools/woodpecker-api.sh repos/15/cron -X POST --json \
  '{"name":"hourly","branch":"main","schedule":"0 * * * *","enabled":false}'
```

Verify the saved name, branch and disabled switch. Install from reviewed main, outside any
working checkout. Repeat the install and reload after scheduler updates.

```sh
install -Dm700 infra/scripts/seed-hourly.sh ~/.local/lib/seed-hourly.sh
install -Dm644 -t ~/.config/systemd/user infra/ci/seed-hourly.service infra/ci/seed-hourly.timer
systemctl --user daemon-reload
systemctl --user enable --now seed-hourly.timer
systemctl --user list-timers seed-hourly.timer
```

After the first tick, inspect `journalctl --user -u seed-hourly.service` and
`jq '.main as $sha | {$sha, run:.runs[$sha]}' ~/.local/state/seed-hourly/runs.json`.
Follow both links and compare both commits with the recorded SHA. Only `pass` means all
five Woodpecker workflows, their required steps and both GitHub jobs succeeded for that SHA.
The timer rechecks a recorded commit without dispatching again. It also follows earlier
`pending` runs and read errors after main moves, for up to a day, and asks about them before it
decides whether to dispatch. A null main means the
tick could not confirm the tip. A service exit of zero can still mean work is pending.

An empty answer, such as when GitHub's hourly request limit is used up, exits 4. systemd then runs
the check again every 15 minutes, and marks the service failed after about two hours of it.

On the scheduler workstation, use the installed script to select a tested commit.

```sh
sha=$(~/.local/lib/seed-hourly.sh --latest) || exit 1
~/.local/lib/seed-hourly.sh --verify "$sha" || exit 1
```

`--latest` selects the most recently dispatched recorded pass, even if a newer run is
pending. `--verify` requires that exact full lowercase SHA. Both print only the SHA after
rechecking both providers. Neither dispatches work, reports failures or changes state.
A busy timer, missing evidence, a dispatch over 24 hours old or a failed live check
returns nonzero with no SHA. Retry later. Neither command falls back to another commit.
Before reinstalling a version without these options, stop all callers that pass arguments.
Older versions ignore arguments and run the timer.

When a run fails or times out, the timer posts its SHA and both links to one open
`p1-critical` issue titled **Hourly checks failed on main**. Keep its title and label until
both providers pass on main, then close it. The next failed commit opens a new issue.
The timer retries `report: pending` on later ticks even after main moves. A lost response
after GitHub accepts a write can repeat the report. If 100 or more critical issues or PRs by
`spy4x` are open, the timer stops reporting until it can confirm the complete list.

If a dispatch response is lost or the service stops between requests, `unknown` keeps the
claim. Inspect both providers before manually starting any missing work. Keep the state file
across restarts and reinstalls. A new main commit gets a separate pair of runs, once no earlier
pair holds it back.

To roll back reporting alone, reinstall the previous scheduler after the active service
finishes. Keep `runs.json` to preserve dispatch claims and pending reports.
To roll back the timer, run `systemctl --user disable --now seed-hourly.timer`, let any active
service finish and remove only the disabled `hourly` cron. Leave `nightly` in place.

### Products built on Seed

A product uses the same script with its own environment file and systemd template instance. The
defaults target `spy4x/seed`, so Seed's own timer needs no environment file.

Create `~/.config/seed-hourly/<product>.env` (mode `0600`) with the product's values:

```sh
HOURLY_GITHUB_REPO=<owner>/<repo>
HOURLY_WOODPECKER_REPO_ID=<repo-id>
HOURLY_WOODPECKER_URL=https://ci.example.com
HOURLY_STATE_DIR=/home/<user>/.local/state/<product>-hourly
HOURLY_MERGE_LOCK_DIR=/home/<user>/.local/state/<product>-merge
HOURLY_WORKFLOW_SHARDS='{"e2e-full":["1/4","2/4","3/4","4/4"]}'
```

Use absolute paths because systemd `EnvironmentFile=` does not expand `%h` or `$HOME`.
`HOURLY_WORKFLOW_SHARDS` is optional. Its default is Seed's layout, the matrix of four in
`e2e-shards.yml` and one `e2e-full`, so leave it out once the product has those files. The value
above is for a product whose own `e2e-full.yml` is the matrix, and `{}` for one that has not taken
`e2e-shards.yml` and runs one `e2e-full`. List only workflows that use a Woodpecker `SHARD` matrix;
every listed workflow must match those exact `environ.SHARD` values, and every other workflow must
appear once. Invalid values fail before state or API access. Issue deduplication filters by
`creator=<owner>` derived from `HOURLY_GITHUB_REPO`, and if a product uses a separate Woodpecker
server, `woodpecker-api.sh` sends `WOODPECKER_CI_TOKEN` to `HOURLY_WOODPECKER_URL`.

Install the script and template units, create the disabled `hourly` cron for `<repo-id>`, and
start the product's timer:

```sh
install -Dm700 infra/scripts/seed-hourly.sh ~/.local/lib/seed-hourly.sh
install -Dm644 -t ~/.config/systemd/user infra/ci/seed-hourly@.service infra/ci/seed-hourly@.timer
systemctl --user daemon-reload
systemctl --user enable --now seed-hourly@<product>.timer
systemctl --user list-timers 'seed-hourly@*'
```

Inspect `journalctl --user -u seed-hourly@<product>.service`. Pass the same `HOURLY_*` variables
when calling `--latest`, `--verify`, or `--release`. To roll back, run
`systemctl --user disable --now seed-hourly@<product>.timer`, let any active service finish, and
remove only the disabled `hourly` cron.

### Going back to waiting for main

`infra/scripts/merge-seed.sh` merges on the pull request's own checks while a run on main is red or
pending. To make each merge wait for the previous push again, revert the change that closed
[#3477](https://github.com/spy4x/seed/issues/3477) through a reviewed pull request. That restores
the script, its test and the guide in `AGENTS.seed.md` together. Branch protection, the merge
lock and its `~/.local/state/seed-merge/last` record stay as they are.

## Running the two GitHub suites on main

Run `gh workflow run hourly.yml --ref main` from the repository. This workflow has no schedule.
Both jobs check out the commit from the dispatch, even if `main` moves while they wait.
Use the run ID from Actions in `gh run view RUN_ID --json headBranch,headSha,jobs`. Check that
`headBranch` is `main`, `headSha` (the API's `head_sha`) matches the intended commit and both
`shell-tests` and `file-store` report `success`. Missing or skipped jobs leave the commit unchecked.

To roll back, disable `hourly.yml` in Actions and cancel any active runs of that workflow.
The pull request checks and Woodpecker runs are independent.

## The nightly run

Seed runs the full suite on `main` at 02:00 UTC with the `nightly` schedule. The same five test
workflows also accept a cron named `hourly` on `main` only. Only `nightly` starts the notice.
Neither `nightly-deploy` nor `image-scan` starts the suite. The demo deploy is paused and accepts
only manual runs on `main`.

The workflow files create no schedule. Seed's [hourly check](#the-hourly-check-on-seed-main)
uses a separate timer.

The `nightly` job runs `ci.yml`, `ci-browser.yml` and `e2e-switched.yml` at the same time,
`e2e-shards.yml` after `ci-browser.yml`, `e2e-full.yml` after its four parts, then
`nightly-notice.yml`. `ci.yml` runs `install`, `audit`
and `check`. It also runs
`secrets` and the stack's steps. The stack runs `integration` and `backup-restore`.
It also runs `alert-rules` and `runtimes`. The browser workflow is `ci-browser.yml`.
It runs `browser` and the full `lighthouse` run. A full scheduled run can take longer from start
to end than with all three in one workflow, since each part of `e2e-shards` may wait for a free
agent and sets up its own checkout and services.
The `nightly` job, and not the `hourly` one, also builds the nine images and the Android app, which
no push to `main` builds (`image-backup` and `image-db` run on pull requests only). Both skip
`e2e-smoke`, whose specs `e2e-shards` runs too. A new push cannot
cancel a cron run, and keeping the slow steps off the push pipeline saves their time for a
deploy that waits for `ci.yml`. A red
nightly run is the sign that a merge broke something pull requests do not test. It blocks nothing.

Woodpecker keeps crons on the server, not in the workflow files, so create it once per repository:

- In the web interface: the repository's settings, **Crons**, name `nightly`, branch `main`,
  schedule `0 2 * * *` (02:00 UTC every day, Seed's hour; a product picks its own, see below).
- Or with the API and a personal access token:

  ```sh
  curl -fsS -X POST -H "Authorization: Bearer $WOODPECKER_TOKEN" -H 'Content-Type: application/json' \
    -d '{"name":"nightly","branch":"main","schedule":"0 2 * * *"}' \
    "$WOODPECKER_SERVER/api/repos/<repo id>/cron"
  ```

The schedule takes five fields (minute, hour, day of month, month, day of week) or a descriptor such
as `@daily`, with no seconds field, in the cron's time zone, UTC unless set. Seed schedules its
nightly run for 02:00 UTC.

If you copy the workflows, create your own cron. Choose a quiet hour by checking when recent runs
across repositories on the shared CI agent actually started and finished. Staggering schedules
reduces overlap, but queued runs can start late and overlap the next run. Allow for slower nights
when setting browser test timeouts.

### The notice of a red night

When a step of the nightly run failed, `nightly-notice.yml` sends one [ntfy](https://ntfy.sh)
notice to the people subscribed to the repository's topic. Its title names the failed steps, such
as `Seed nightly failed: lighthouse, image-api`, and its text holds the commit and the link to the
run. A workflow that failed outside its steps, as in its clone, is named instead. A green night
sends nothing. When Woodpecker's API does not say how the run ended, the notice says that.

The step itself turns red when ntfy did not take the notice, after three attempts. No notice comes
when the night was cancelled, or when Woodpecker could not start the pipeline at all.

The workflow runs in `spy4x/seed` only, until a product turns it on. It reads the result without
logging in, so turn it on only where Woodpecker shows the pipelines to everyone. In a private
repository it would say every night, green or red, that the result could not be read.

1. In Woodpecker, open the repository's secrets and add three, each for the **cron** event only:
   `ntfy_url` (the server's address, without a slash at the end), `ntfy_topic` and `ntfy_token` (an
   access token that may write to the topic).
2. Then replace `spy4x/seed` with the product's `<owner>/<name>` in the `evaluate` condition of
   `.woodpecker/nightly-notice.yml` and in `tests/nightly-workflows.test.ts`. Without the secrets
   this makes every nightly run fail before its first step.

A new workflow that runs nightly goes into the notice's `depends_on`; the same test fails until it
does.

## The weekly image scan

New CVEs land in the OS packages of the Docker images while the code stays the same, so
`.woodpecker/image-scan.yml` is scheduled for Sundays at 04:00 UTC, two hours after the nightly
run's scheduled start. It builds the images with kaniko, scans each with
[osv-scanner](https://github.com/google/osv-scanner) and runs `deno audit`. Only the `image-scan`
cron starts it: no pull request or push does, so they take no longer.

The scan covers the base image (`Dockerfile.base`) and both API images (`api-node` and `api-bun`).
It also covers `mpa-node` and `mpa-bun`. Kaniko builds all five and the SPA's `nginx-runtime`
stage, which includes the same Alpine package upgrades as the admin app.
The `api` and `mpa` images add only app files to the base, so the base's OS packages
are theirs, and `deno audit` covers their JS dependencies.

The `gate` step (`infra/scripts/osv-gate.ts`) turns red for a vulnerability rated high or critical
(CVSS 7.0 or more) that a newer package version fixes, and names the image, the CVE and the
package. One with no fix, a lower rating or no rating does not fail it. A red run means a base
image has gone stale: bump its digest (the `FROM` line the finding's image starts from) to a newer
build of the same tag. When the registry has none yet, the run stays red until it does. A red
`audit` step means a locked npm or JSR package has an advisory. Update it.

Create the cron once per repository, as the nightly one:

- In the web interface: the repository's settings, **Crons**, name `image-scan`, branch `main`,
  schedule `0 4 * * 0`.
- Or with the API and a personal access token:

  ```sh
  curl -fsS -X POST -H "Authorization: Bearer $WOODPECKER_TOKEN" -H 'Content-Type: application/json' \
    -d '{"name":"image-scan","branch":"main","schedule":"0 4 * * 0"}' \
    "$WOODPECKER_SERVER/api/repos/<repo id>/cron"
  ```

## Deploy on every push to main

Deploys run from a developer's machine with `deno task deploy`
([Deploy an update](deploy-updates.md)) until a product turns on `.woodpecker/deploy.yml.example`.
Then every push to the default branch that passes `ci.yml` deploys itself the same way; a push
runs no `ci-browser.yml`, so the deploy waits for `ci` alone. Seed keeps it off
and deploys its own demo from `.woodpecker/demo-deploy.yml`, which a product deletes (paused while
the demo runs on a machine CI may not reach).
This is safe only while the `ci` workflow includes `check` on a push, so a product that runs its
pull requests' tests on GitHub
[keeps that one on Woodpecker](products.md#the-github-browser-workflow).

1. Copy the file: `cp .woodpecker/deploy.yml.example .woodpecker/deploy.yml`. Change `main` in its
   `when` when the default branch has another name. For a private repository, give the deploy
   step read access to `origin` through a push-only Woodpecker secret. Configure Git to use it
   before `deno task deploy` runs. The task builds the changelog first and fetches the missing
   history from `origin` for a shallow clone. A complete clone needs no such fetch.
2. Make an SSH key for the pipeline alone: `ssh-keygen -t ed25519 -N '' -f deploy_key`. Add
   `deploy_key.pub` to the deploy user's `~/.ssh/authorized_keys` on the server.
3. In Woodpecker, open the repository's secrets and add four, each for the **push** event only:

   | Secret               | Value                                                                                                                                                     |
   | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `deploy_ssh_key`     | The private key, `deploy_key`.                                                                                                                            |
   | `deploy_ssh_config`  | An SSH block with `HostName`, `Port` and `User`. For `SSH_TO_SERVER` set to `user@host`, use `Host host`. For an alias, use `Host` followed by the alias. |
   | `deploy_known_hosts` | `ssh-keyscan -p <port> <host>`, checked against the server's own keys.                                                                                    |
   | `deploy_env_key`     | The contents of `.age/key.txt`, the key that decrypts the env files.                                                                                      |

4. Delete the local copies of `deploy_key` and `deploy_key.pub`, then merge the copy to the
   default branch. Its push pipeline is the first deploy. `gh pr checks` does not show it; the
   Woodpecker page of that push does.

The step holds the age key and an SSH key that can run Docker on the server. Woodpecker limits
secrets by event and image, never by branch, and reads the workflow file from the pushed commit.
Limiting the secrets to the `push` event (or to `cron`/`manual`, or turning on pipeline approval)
keeps pull requests from outsiders out, but anyone with push rights to the repository can reach
them. When collaborators can push branches without production access, either run the deploy from
a GitHub Actions job using an environment limited to `main` (which requires a paid plan on a
private repository), or deploy from a separate repository that only the owner can push to. A
failed deploy turns that push pipeline red; fix it before the next merge.

## Activating a repository

1. In Woodpecker, open the repository and enable it. The forge webhook is created for you.
2. Leave the repository's **Pipeline path** empty. Woodpecker then uses `.woodpecker/`. Setting it
   to another path (for example `infra/configs/`) hides the pipeline from every copy of the
   template.
3. In the repository's settings, set **Cancel previous pipelines** to the events `push`,
   `pull_request` and `pull_request_metadata`. Removing `[WIP]` from a title starts a
   `pull_request_metadata` run; a push or another title edit right after it supersedes that run,
   and without this event it would keep an agent busy until it ends.
   Products deploying from `.woodpecker/deploy.yml` must omit `push` so a later push cannot
   interrupt a deploy between staging and startup. The server lock serializes deploys but
   cannot undo a cancelled one.

   For `spy4x/seed`, also omit `push`. Automated merges can bypass the workstation merge lock,
   and each main commit needs its own result. On the operator workstation, run
   `bash infra/scripts/seed-push-checks.sh` to remove only `push` and verify the saved events.
   This applies to pushes on every branch. To roll back, reselect `push` in the same setting.
4. If you host your own agents, set `WOODPECKER_AGENT_LABELS=size=small,lane=*` on a general
   build agent. Keep any existing labels in the comma-separated list. The wildcard `lane=*`
   matches every lane, including `now/` for pushes to `main`, release tags and pull requests.
   The pipeline stays pending until an available agent matches both `size` and `lane`.
5. Check that a pull request without `[WIP]` in its title shows both statuses,
   `ci/woodpecker/pr/ci` and `ci/woodpecker/pr/ci-browser` (`gh pr checks <number>`). In
   `spy4x/seed` it shows neither: its one required check is GitHub's `browser`.
6. In the forge's branch protection of `main`, require both statuses.

## Pull request steps on GitHub

A pull request of `spy4x/seed` is checked by GitHub Actions alone
(`.github/workflows/browser.yml`), free for a public repository. No Woodpecker workflow runs for
it: the pull request conditions of `ci.yml`, `ci-browser.yml` and `wip.yml` carry
`CI_REPO != "spy4x/seed"`, so the commit gets no Woodpecker status. Branch protection requires one
check, the job `browser`. Tags, pushes to `main` and the nightly run stay on Woodpecker.

**A `[WIP]` title no longer keeps the required check from reporting.** The GitHub workflow runs on
a `[WIP]` pull request too, so a green one could be merged by hand. What keeps such a pull request
from merging is the reviewer gate.

A push to `main` of `spy4x/seed` runs its full `check` on GitHub too
(`.github/workflows/main.yml`, GitHub check `check`), with every test, as on Woodpecker. No later
push cancels it, so each main commit keeps its result. The push's `secrets` and `audit` stay on
Woodpecker, so `ci/woodpecker/push/ci` says nothing about `check`: a green `main` needs both. The
job skips itself in any other repository.

The jobs run the same commands in the same images as the Woodpecker steps they stand for, and
`tests/github-browser-workflow.test.ts` fails when they drift, or when a step of a product's pull
request has no job:

| GitHub job                                                            | Woodpecker steps                                                | Runs when                                |
| --------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------- |
| `check`                                                               | `check`                                                         | always                                   |
| `scan`                                                                | `secrets`, `audit`, `linked-libraries`                          | always                                   |
| `lighthouse`, `browser-pages`, `e2e-smoke`, `integration`, `runtimes` | `lighthouse`, `browser`, `e2e-smoke`, `integration`, `runtimes` | the change is high-risk (below)          |
| `backup-restore`, `alert-rules`, `android`, `video`                   | the steps of those names                                        | a file on the step's `path` list changed |
| `images`, `runtime-images`, `data-images`                             | the eleven `image-*` steps                                      | a file on the step's `path` list changed |

The planner reads the `path` lists of the last two rows from `ci.yml`, so a product and Seed run
those steps for the same files, and a change to `browser.yml` runs all of them. The image jobs
build with `docker build` and push nothing. `scan` reads every commit of the pull request, from
where it left `main` to its head.

`check` and `integration` also install the npm packages (Woodpecker's `install` step) and check out
the whole history, so that they pick the pull request's test files as on Woodpecker. `check` runs
on every pull request, without Woodpecker's lookup of an earlier push check.

**Slow jobs run before the merge only for a high-risk change.** They are `lighthouse`,
`browser-pages`, `e2e-smoke`, `integration`, `runtimes` and `file-store`.
`infra/scripts/browser-plan.ts` runs all of them when one changed file, or the old path of a moved
one, belongs to:

- migrations and the database,
- payments,
- sign-in, accounts and permissions,
- the shared API, worker and app code these run on,
- the file store (`libs/server/files/` and `tests/files/`),
- dependencies, images, the server's setup or CI itself.

`HIGH_RISK_NAMES` finds such files by the words in their path, and `HIGH_RISK_PATHS` lists the rest.
Add a word or a path there for new high-risk code whose name does not say so. Code that only reads
the session or a plan's limits, such as the notes screens, is not high-risk. An empty list of
changed files runs every slow job, and a list git cannot make fails the check. Any other pull
request merges on the jobs that always run and those its files picked, and the
[hourly check](#the-hourly-check-on-seed-main) runs the slow suites on `main` after the merge. Keep
its timer on: without it these suites run only at night, and `file-store` never. The `path`
lists of the slow steps in `ci-browser.yml` and `ci.yml` decide for products only. The planner also
names the changed specs, which `e2e-smoke` gets as
`CI_PIPELINE_FILES`; an ordinary change to a spec first runs it in the hourly check.

To roll back, revert the pull request that added this rule
([#3476](https://github.com/spy4x/seed/issues/3476)). To run every slow job at once meanwhile, make
`needsFull` in the planner return `true`. Branch protection needs no change either way.

Two jobs have no Woodpecker step, and neither the nightly run nor a tag runs them; the hourly check
does. `shell-tests` runs `bash infra/scripts/shell-tests.sh`, every `infra/scripts/*.test.sh`, on
every pull request. These test Seed's own merge and sync scripts, which need `jq`, the linked
libraries and the deploy's copies, which need `rsync`. GitHub's machine has both tools and the CI
image has neither. `file-store` runs `deno task test:files`, the
[file store suite](files.md#check-it-works), which needs Docker.

The job `browser` stands for every job. It fails unless `changes`, `check`, `scan` and
`shell-tests` passed and each other job passed or was not needed. Require it alone in branch
protection.

A product keeps these steps on Woodpecker. What it does with the workflow:
[Products built on Seed](products.md#the-github-browser-workflow).

## Releases

`.woodpecker/release.yml` waits for `ci.yml` and `ci-browser.yml` and runs when a tag `v<digit>*` is
pushed. Setup:

1. In the Woodpecker server, make the global secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`
   available to the `tag` event.
2. Set `IMAGE_PREFIX` at the top of `release.yml` (the Docker Hub name, without the image suffix).
3. Keep `<IMAGE_PREFIX>-base` public: the product images start from the published base image,
   which kaniko pulls without a login. The other nine may be private ([releases](releases.md)).
4. Keep GitHub Actions enabled for the GitHub release. It needs no GitHub secret. Restrict who can
   push release tags.

Woodpecker limits `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` by event and image, never by branch
or tag, so anyone with push rights to the repository can reach them (the same boundary as
[deploy secrets](#deploy-on-every-push-to-main)).

For `spy4x/seed` (or a product using the hourly scheduler), install the hourly scheduler above
and follow the [annotated tag instructions](releases.md). Products enabling the release guard also
pass the same `HOURLY_*` variables and update `spy4x/seed` in `.woodpecker/release.yml` (separate
follow-up). Allow the guard outbound access to
Alpine packages, the configured Woodpecker host (`ci.antonshubin.com` by default) and
`api.github.com`. It installs Bash, curl and jq
and reads the public runs without a token. A missing or incomplete pass stops publication.

Steps: `guard` (the tagged commit must be an ancestor of `main`), then one `build-*` per
image, each followed by its `publish-*`. `build-api`, `build-spa`, `build-mpa` and `build-admin`
wait for `publish-base`, and the website's builds for `changelog`. Kaniko builds
into a tar file without any secret, and only crane gets the Docker Hub token to push it. A version
without a pre-release suffix also gets `latest`. The worker and the migration run the API image, so
there is no worker image. How to cut a release: [Publish a release](releases.md).

The GitHub release comes from `.github/workflows/release.yml`, which the same tag starts. It waits
until Woodpecker reports `ci/woodpecker/tag/release` as passed on the commit, and fails when that
workflow, `ci` or `ci-browser` fails. Then it fills in the image prefix and tag in
`compose.images.yml` and `images.env.example`, uploads both to a draft and publishes it. It uses
GitHub's own token for the job, which may write repository contents, so it runs no repository code.
What to do when it fails: [Retry a release](releases.md#retry-a-release).

## The CI image

The browser image (`infra/ci/playwright.dockerfile`) adds `unzip`, `nginx`, `vips` with HEIC and
AVIF support for the worker, Deno and a Deno cache (`DENO_DIR=/opt/deno`) with Lighthouse CI to
the Playwright image. The Dockerfile sets the versions of Playwright, Deno and Lighthouse CI.
Update the browser image tag and digest in all eight workflows together:

- `.woodpecker/ci-browser.yml` (`browser`, `lighthouse`, `e2e-smoke`)
- `.woodpecker/e2e-shards.yml`
- `.woodpecker/e2e-switched.yml`
- `.woodpecker/ci.yml` (`check`, `integration`)
- `.woodpecker/release.yml` (`changelog`)
- `.woodpecker/wip.yml` (`check`)
- `.github/workflows/browser.yml` (`check`, `lighthouse`, `browser-pages`, `e2e-smoke`,
  `integration`)
- `.github/workflows/main.yml` (`check`)

`infra/ci/runtimes.dockerfile` is the image for the `runtimes` step of `ci.yml`: the Node image plus
`unzip`, Deno and Bun. The step and its copy, the `runtimes` job of `.github/workflows/browser.yml`,
run in it, pinned by digest, and download none of them. For both, the Dockerfile is the one place
that holds the versions of Node, Deno and Bun: a version change edits the Dockerfile, publishes a
new `ci-image-<n>` tag and pins its digest in the step and the job.

To publish both images, choose an unused number and tag a commit on `main`. For example,

```bash
git tag ci-image-4 origin/main && git push origin ci-image-4
```

`.woodpecker/ci-image.yml` builds both images with kaniko and pushes them with crane, with the same
secrets and guard as releases, into one repository. The tags are `<IMAGE_PREFIX>-ci:<n>` and
`<IMAGE_PREFIX>-ci:runtimes-<n>`. It never moves `latest`. A product changes `IMAGE_PREFIX` at
the top of `ci-image.yml` and in the workflow image names. Pin each image you update by tag and
digest (`image: <IMAGE_PREFIX>-ci:<n>@sha256:<digest>`). The two pins can advance independently.
For example, look up the digests for `antonshubin/template-ci:3` and
`antonshubin/template-ci:runtimes-2` on Docker Hub.

```bash
curl -s https://hub.docker.com/v2/repositories/antonshubin/template-ci/tags/3 | jq -r .digest
curl -s https://hub.docker.com/v2/repositories/antonshubin/template-ci/tags/runtimes-2 | jq -r .digest
```

As with [releases](#releases), Woodpecker limits `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` by
event and image, never by branch or tag, so anyone with push rights to the repository can reach
them.

## Changing the Deno version

Change `DENO_VERSION` in `infra/envs/.env.example`, then run
`deno task test tests/deno-version.test.ts`: it names every other pin that differs (workflows,
Dockerfiles, `e2e/spa/run.sh`, `docs/self-improving.md`). Change those. The test cannot check what
follows them, so also:

- Replace each digest after `@sha256:` (`denoland/deno` images in the workflows and the `.node` and
  `.bun` Dockerfiles), the digest of each Postgres and Valkey image in the workflows
  (`tests/ci-images.test.ts` fails on an image without one) and the SHA-256 beside each
  `releases/download` URL (the `android` step of `ci.yml`, `infra/ci/playwright.dockerfile`,
  `infra/ci/runtimes.dockerfile`).
- Publish both images and update their pins as described in [The CI image](#the-ci-image).

## Running the steps locally

In `spy4x/seed`, GitHub's `check` job runs `deno task check`, so run the short checks locally and
leave the full check to CI ([AGENTS.md](../AGENTS.md#commands)). A product built on Seed without
that job runs `deno task check` locally instead.

```bash
# The short checks in spy4x/seed (or `deno task check` in a product without GitHub's `check` job)
deno task test <path>
deno task guards
deno task fmt:check
deno task lint:check
deno task ts:check
# The integration tests on a Postgres and Valkey of their own, and the smoke set
deno task test:integration:throwaway
deno task e2e:local --smoke
# The secrets scan of your branch
gitleaks git . --redact --log-opts=origin/main..HEAD
# The known advisories in deno.lock
deno task audit
```

## Additional Resources

- [Woodpecker CI Documentation](https://woodpecker-ci.org/docs)
- [Woodpecker Secrets](https://woodpecker-ci.org/docs/usage/secrets)
- [Services in Woodpecker](https://woodpecker-ci.org/docs/usage/services)
