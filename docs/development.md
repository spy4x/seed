# Every task

Every `deno task` of the repository root, what it does, and where it is explained. The tasks
themselves are in [`deno.jsonc`](../deno.jsonc).

To run the stack for the first time, follow [Run the local stack](local-stack.md).

## Tasks

| Task                         | What it does                                                                                                                                 |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Set up and run**           |                                                                                                                                              |
| `init`                       | Once after cloning: the env file with generated secrets, and the web push keys                                                               |
| `link`                       | Installs a ts-libs or preact-components commit in this workspace                                                                             |
| `unlink`                     | Removes the links and installs the released library versions                                                                                 |
| `seed:sync`                  | [Sync a product with Seed](products.md#take-seeds-changes), list conflicts with `--preview` or print the commit it would take with `--tip`   |
| `dev`                        | Creates missing web push keys, starts Traefik unless one runs, then builds and starts the whole development stack                            |
| `compose`                    | Runs Compose for the project. Refuses a start when a host port it needs is taken                                                             |
| `proxy:network`              | Creates the shared `proxy` network when it is missing                                                                                        |
| `proxy:start`                | Starts Traefik on its own, with the engine `CONTAINER_PROVIDER` names                                                                        |
| `proxy:stop`                 | Stops Traefik                                                                                                                                |
| `vapid-key:create`           | Writes new web push keys to `infra/configs/vapid.json`                                                                                       |
| **Database**                 |                                                                                                                                              |
| `db:migrate`                 | Applies the SQL migrations in `libs/server/db/migrations`                                                                                    |
| `db:seed`                    | Adds the demo data and the development administrator                                                                                         |
| `db:reset`                   | Drops, migrates and seeds a development database (`ENV=dev` only)                                                                            |
| `db:upgrade`                 | Once per server: moves the data from an older Postgres to 19 ([guide](postgres-upgrade.md))                                                  |
| `errors:setup`               | With the `errors` profile: makes GlitchTip's projects and fills the two DSNs ([guide](stack.md#error-tracking))                              |
| **Checks and tests**         |                                                                                                                                              |
| `check`                      | `check:all` in a slot of `heavy.sh` (below the table)                                                                                        |
| `check:all`                  | Lint, format check, type check and unit tests; ends naming each step that failed                                                             |
| `fix`                        | Fixes lint findings and formats every file                                                                                                   |
| `fix-n-check`                | `fix`, then `check`                                                                                                                          |
| `lint:check`, `lint:fix`     | Lint, or lint and fix                                                                                                                        |
| `fmt:check`, `fmt:fix`       | Check the format, or format                                                                                                                  |
| `ts:check`                   | Type check, including tests, scripts, benchmarks and translations                                                                            |
| `audit`                      | Fails on a known advisory in a locked npm package; CI's `audit` step ([how to fix or accept one](woodpecker-ci-setup.md#overview))           |
| `test`                       | Unit tests, in parallel; one file or folder too (below the table)                                                                            |
| `test:runtime`               | Unit tests without type checking, paired with `ts:check` in `check:all`                                                                      |
| `guards`                     | Fast checks that read the whole repository; run after the last merge of `main`, before review                                                |
| `test:integration`           | Integration tests (Postgres, Valkey); one file or folder too                                                                                 |
| `test:integration:throwaway` | The same, against a Postgres and Valkey of their own, removed when it ends                                                                   |
| `test:backup`                | Backs a database up and restores it, in containers of its own                                                                                |
| `test:files`                 | The file store against a Garage container of its own                                                                                         |
| `test:runtimes`              | The API, the worker and the website on Deno, Node and Bun, against a running Postgres and Valkey ([policy](runtime-policy.md))               |
| `e2e`                        | Browser tests against the stack `dev` started ([guide](browser-tests.md))                                                                    |
| `e2e:local`                  | The same browser tests against a stack of their own                                                                                          |
| `e2e:switched`               | The browser specs that need a stack started with a switch, one stack each ([guide](browser-tests.md#what-ci-runs))                           |
| `e2e:mpa`                    | The website's browser tests, against a Postgres and Valkey of their own; needs Docker or Podman                                              |
| `screens`                    | Screenshots of one route in two languages, two themes and three widths ([guide](browser-tests.md#look-at-a-screen))                          |
| `e2e:browser`                | Installs the Chromium of the pinned Playwright; stops a stalled download after ten minutes                                                   |
| `e2e:report`                 | Opens the report of the last browser test run                                                                                                |
| `load`, `load:group`         | Load tests against the local stack ([capacity](capacity.md))                                                                                 |
| `hooks:install`              | Turns on `.githooks/pre-push` in every worktree: it refuses a push that fails its check                                                      |
| **Apps**                     |                                                                                                                                              |
| `build`                      | Builds the SPA for production                                                                                                                |
| `api:dev`, `api:prod`        | Starts the API, with or without reloading on change. Compose runs them                                                                       |
| `server:build`               | Bundles the API, the worker, the migration and the healthcheck into `dist/server`                                                            |
| `api:node`, `api:bun`        | Runs the API on Node or Bun, from that bundle                                                                                                |
| `worker:node`, `worker:bun`  | Runs the worker on Node or Bun, from that bundle                                                                                             |
| `spa:dev`, `spa:build`       | Starts or builds the SPA                                                                                                                     |
| `admin:dev`, `admin:build`   | Starts or builds the admin app                                                                                                               |
| `mpa:dev`, `mpa:build`       | Starts or builds the public website                                                                                                          |
| `mpa:start`, `mpa:check`     | Serves the built website, or checks it                                                                                                       |
| `mpa:node`, `mpa:bun`        | Builds the website and serves it on Node or Bun                                                                                              |
| `changelog`                  | Reads the git history into `apps/mpa/changelog.json` for `/changelog`                                                                        |
| `lighthouse`                 | Measures the built website against its Lighthouse budget                                                                                     |
| `android:build`              | Builds the Android app's debug APK ([guide](android.md))                                                                                     |
| `ios:build`                  | Builds the iOS app for the simulator, on macOS with Xcode ([guide](ios.md))                                                                  |
| **Operate**                  |                                                                                                                                              |
| `deploy`                     | Copies the production files to the server and starts them ([deploy](deploy.md))                                                              |
| `staged`                     | Proves a replacement of the release, moves public reads to it and back ([guide](stack.md#private-release-probes))                            |
| `staged:rehearse`            | Runs `staged` against real Docker in a throwaway project of its own                                                                          |
| `user:role`                  | Gives a person a role by their address ([apps](apps.md#the-admin-app))                                                                       |
| `operator:create`            | Creates an administrator without mail ([access](operator-access.md#the-first-operator))                                                      |
| `signals`                    | Writes the day's scrubbed signals to `.signals/<date>/` ([guide](self-improving.md))                                                         |
| `signals:reports`            | Previews website reports in Umami. Add `--apply` to save them ([guide](analytics.md#configure-website-reports))                              |
| `signals:tools`              | The review agent's tools, an MCP server: reads GitHub, posts scanned issues and comments, notifies ([guide](self-improving.md#reach-github)) |
| `signals:notify`             | Sends one notice, `--title` and `--body`, through `SIGNALS_NOTIFY` ([guide](self-improving.md#tell-the-owner))                               |
| `linkedin:sign-in`           | Signs in to LinkedIn and prints the env lines the worker posts with ([blog](blog.md#linkedin))                                               |
| `youtube:sign-in`            | Signs in to YouTube and prints the env lines the video upload will need ([blog](blog.md#youtube))                                            |
| `subscribers:send`           | Queues an issue for a mailing list, in the worker container ([below](#mailing-list-issues))                                                  |
| `env:encrypt`, `env:decrypt` | Encrypts or decrypts the env files ([below](#env-files))                                                                                     |
| `env:status`, `env:keygen`   | Lists the env files and whether a key is present, or makes a new key                                                                         |
| **Other**                    |                                                                                                                                              |
| `approval:css`               | Rebuilds the styles of the page that approves an app, after its markup or the theme changes                                                  |
| `i18n:pending`               | Lists pending translations by language; `--strict` exits 1 when any remain ([i18n](../i18n/TRANSLATING.md))                                  |
| `i18n:split`                 | Split a flat namespace into [feature catalogs](products.md#when-the-patch-does-not-apply)                                                    |
| `i18n:stamp`                 | Records which English each translation was made from; accepts optional language names ([i18n](../i18n/TRANSLATING.md))                       |
| `video:admin`                | Records the website's admin panel video from a local stack                                                                                   |
| `demo-video`                 | Records the README's demo video into `media/demo`                                                                                            |
| `video:cut`                  | Cuts a talking-head recording into a long cut, one Short and drafts ([guide](video.md))                                                      |
| `video:test`                 | Runs `video:cut` end to end on a generated clip; needs ffmpeg ([guide](video.md))                                                            |
| `video:send`                 | Sends a `video:cut` folder to a blog post as a draft ([guide](video.md))                                                                     |
| `blog:cover`                 | Makes the SVG cover of one of Seed's own posts with an AI command-line tool ([guide](../libs/server/blog/seed-posts/README.md))              |
| `blog:social`                | Prints the LinkedIn, Telegram and X texts of one of Seed's own posts ([guide](../libs/server/blog/seed-posts/README.md))                     |
| `agent-bench`                | Runs a standard task with a fresh Claude Code agent and records its cost ([guide](../bench/README.md))                                       |
| `deps:check`, `deps:update`  | Lists outdated dependencies, or updates them one by one                                                                                      |

`init` generates these secrets (`SECRETS` in `infra/scripts/init.ts`): `KV_PASSWORD`,
`S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `GARAGE_RPC_SECRET`, `GRAFANA_PASS`,
`AUTH_COOKIE_SECRET`, `AUTH_PEPPER`, `SEED_PASSWORD`, `GLITCHTIP_DB_PASS`, `GLITCHTIP_SECRET_KEY`
and `GLITCHTIP_ADMIN_PASSWORD`.

`check`, `e2e`, `e2e:local`, `e2e:mpa`, `screens` and `lighthouse` run through
`infra/scripts/heavy.sh`. On a machine with the owner's dotfiles tools, it waits for a slot of
their `heavy.sh`, so parallel sessions cannot overload the machine; `HEAVY_SH` names another
limiter. Elsewhere, CI included, the command runs plainly. A call inside a slot, such as the
pre-push hook under `ship.sh`, runs at once, and a limiter that finds no slot in time exits 75.

The video recorders, `video:admin` and `demo-video`, take a slot the same way.

`deno.lock` is frozen (`lock.frozen` in `deno.jsonc`), so no command rewrites it unasked. A command
that needs a package the lock lacks fails with "The lockfile is out of date". So does every
`deno task` once a manifest change makes the lock out of date, such as a new package or version. To
change the lock on purpose, run `deno task deps:update`, or `deno install --frozen=false` after
editing a manifest by hand, and commit `deno.lock`.

`deno task test` prints the failures and one summary line. Tests in `apps/`, `libs/` and `i18n/`
import their test API from `"vitest"` (`import { describe, expect, it, test } from "vitest"`),
which `deno.jsonc` maps to `libs/platform/vitest.ts` on Deno and Bun resolves natively. Give it
files or folders to run only
those, with their permissions and all their output: `deno task test apps/api/routes/auth.test.ts
--filter=429`. `--verbose`, or `CI=true` as in CI, prints the whole output of every run. The test
groups and their permissions are in `infra/scripts/test.ts`. A new test file gets the permissions of
the group that runs its folder, with no edit there. One that needs others is named once, in the
group that has them, and its folder then leaves it out. Source scans are the default in `tests/`:
they share one process and the union of their read paths, so a scan that reads another path adds it
there. Scans that need the whole checkout, tests eligible for `--related` and tests without
permissions each have a separate group. In the app groups each test file has Web Lock names of its
own (`infra/scripts/test-locks.ts`), because a parallel run shares one lock table, and a file that
ends while it waits for a lock can leave that lock held. A full run fails at once and names each
test file in no group, so a new test never skips silently, and each file that two groups name or
that does not exist. It names a shell test (`*.test.sh`) that no CI step runs too: CI runs those
directly in `infra/scripts/` (`bash infra/scripts/shell-tests.sh` here, with `jq` and `rsync`; in
Seed's own repository only, on GitHub) and `infra/backup/restore.test.sh`. On a CI pull request,
`deno task test` and `deno task test:integration` run only the test files a change can affect
([woodpecker-ci-setup.md](woodpecker-ci-setup.md)); a local run, without those CI variables, runs
them all by default.

A group of a full run is killed after 25 minutes. A group that was killed, or ended without `deno
test`'s summary, prints lines starting `Stopped:` with its paths, the cause and the last test Deno
named. With `--parallel` Deno may not name the test that was running; run the printed command
without it to see which one it was. A group that exits by itself while a process it started holds
its output is waited on until the deadline and keeps its own exit status. At the deadline every
process the group started is stopped, on a system that has `/proc`. A run of given files or folders
has no deadline and prints a `Stopped:` line only when a signal ends it.

A group that starts a test but prints no summary fails even if it exits with code zero.
The final line says `INCOMPLETE` and gives the number of stopped groups missing from the totals.

For uncommitted edits, run `deno task test --changed` or `deno task test:integration --changed`.
Both trace staged, unstaged and untracked TypeScript files, excluding ignored files. Explicit
test paths still run as given. Groups with broad read or process permissions always run in full.
Selection falls back to all tests on a clean checkout, a failed Git status read, deletions,
conflicts, non-TypeScript files and any change that triggers a full pull request run. Unit test
discovery still requires `git ls-files`. Committed edits are outside the local selection.
The push hook and CI keep their usual checks.

`deno task hooks:install` sets `core.hooksPath`, which git keeps in the config every worktree
shares, so run it once. The hook picks one of four checks from the files the push changes against
`origin/main`.

Before any of those checks, even for a tree that passed before, the hook checks migration order
against the current `origin/main` and prose width in changed and new guides under `docs/`, including
subfolders. `deno task guards` starts with the same checks. Fetch main to compare against its latest
migrations. Wrap guide prose at 100 columns.

Every check runs on CI's Deno, the version `DENO_VERSION` in `infra/envs/.env.example` pins, since
another version formats some Markdown differently. On a host with another version the hook
downloads the pinned one once into `${XDG_CACHE_HOME:-~/.cache}/deno-pinned/<version>/`, which
every checkout shares. It prints the Deno it uses. When the download fails, it checks on the host's
Deno; a red format or lint check may then come from the version difference.

The full check runs when the push sets `FULL_CHECK=1` (`FULL_CHECK=1 git push`), changes a path that
can affect any test (any `deno.json` or `deno.jsonc`, and `RUN_ALL` in
`infra/scripts/test-readers.ts`: `deno.lock`, `package.json`, the migrations and the like) and has
no entry in `READERS` in the same file, changes a path git quotes, or has no history shared with
`origin/main`. It also runs when the hook cannot ask `infra/scripts/test.ts` about the paths, when
a blog post or CI file with a `READERS` entry is deleted or renamed, and when the checkout has
none of the test files to run for it.

One exception, on a push to `spy4x/seed` itself, told by the URL the push goes to (ssh or https,
with or without `.git`). GitHub's `check` job runs the tests again on the pull request there, so a
changed, deleted or renamed path from the list above gets the scoped check instead, with
`deno task ts:check` on the whole repository: a lockfile or config change can break files it did
not touch. It records no tree. `FULL_CHECK=1`, a path git quotes, a runner that cannot answer and
no shared history with `origin/main` still run the full check. A product built on Seed has no such
GitHub job, so its push keeps the full check.

The full check runs
`deno install --frozen` with CI's three attempts (after 10 and 30 seconds; each stops after five
minutes where the host has `timeout`), and then each task `check:all` runs, one after another, in
CI's locale (`en_US.UTF-8`) on the working tree, all in one `heavy.sh` slot when the machine has
one (above). It refuses the push when any fails, so a stale `deno.lock`
stops here instead of in CI, and ends its output with the red tasks and their failure lines, such as
a failed test's name or a test group's `Stopped:` lines. When no `heavy.sh` slot comes free within
`HEAVY_MAX_WAIT`, it refuses the push with exit 75, names no task red, and asks you to push again
later: the check did not run. `deno task check:all` runs those tasks at once, lets each finish, and
ends with `Checks passed!` or a line for each that failed.

`READERS` in `infra/scripts/test-readers.ts` names two kinds of file that no import leads to
but that only some tests read: blog posts (`libs/server/blog/seed-posts/<slug>.md`, not the covers
or pictures beside them) and Woodpecker files (`.woodpecker/*`). A push that changes only those,
with or without internal Markdown, gets the narrow check: the same install, `fmt:check`, and
`deno task test` of the test files that read them, without lint or a type check, since no
TypeScript changed. It records no tree. With other code in the push, the scoped check also runs
those test files. When a test starts naming one of these folders, or listing every file git tracks,
`tests/push-readers.test.ts` fails until the list or its own exceptions name that test. CI uses the
same list on a pull request ([below](#which-tests-a-pull-request-runs)).

The scoped check runs for any other code push, in well under the full check's minutes. It runs the
same install, then `fmt:check` and `lint:check` on the whole repository, `deno check` of the changed
`.ts` and `.tsx` files together with the Deno and Vite types (`infra/scripts/scoped-types.d.ts`),
and `deno task test` of each changed test file, of the `<name>.test.ts` or `<name>.test.tsx` next
to each changed source file, deleted or not, and of the readers above. On a push to any URL but
`spy4x/seed`'s own, its last part, `rules`, runs the other `tests/*.test.ts` files with
`--no-check`: many read the whole repository, so any file can turn one red, and they take about 15
seconds on a 16-core machine. It leaves out `pre-push-hook*`, `db-reset-main` and
`e2e-local-install`, which take about 40 seconds more and test a few scripts and CI files: a change
to one of those scripts, the hook included, that breaks its test is caught in CI, not here. A push
to `spy4x/seed` has no `rules` part: GitHub's `check` job runs those tests on the pull request.
Everything runs in the same locale and on the working tree, without a `heavy.sh` slot. Test files
under `tests/integration`, `tests/files` and `infra/scripts/video-cut-flow.test.ts` are left to
their own tasks. A red part refuses the push the same way. Other tests that import a changed file
run in CI on the pull request, as do the integration tests, which need services.

A push that changes only internal Markdown runs `deno task fmt:check` instead: root `*.md`, any
`README.md`, `docs/**/*.md` and `i18n/*.md`, the Markdown part of `markdown_only` in
`.woodpecker/ci.yml`. Other Markdown gets more than the format check, because tests read it: a blog
post gets the narrow check above.
`deno fmt` leaves out the drawings of `docs/` and the Markdown of `media/demo/`. Their
recording scripts (`docs/screenshots`, `media/demo/recipe`) get the usual code checks.
The hook skips branch deletions and branches with no change against `origin/main`. A tree that
passed the full check runs only the two early checks. The hook records a tree only when the
working tree matched the commit before and after the check, in `pre-push-passed/` inside
the git directory, and a later green full check deletes records older than 14 days. A green scoped
or format check records nothing. CI still runs `check` on every pull request.

Two scripts run the browser tests that need a production-like server, as CI does:
`e2e/spa/run.sh` for the SPA behind nginx and `e2e/mpa/run.sh` for the website. Each script's
header says what it needs. Their arguments go to `playwright test` as they are:
`deno task e2e:mpa mvp.mpa.ts` runs one website spec on databases of its own, and
`e2e/spa/run.sh --repeat-each 5 preferences` runs the preferences spec five times.

Each app also has tasks of its own, in its `deno.json`. Run one from the root with
`deno task --cwd apps/<app> <task>`. The website's `screenshots` and `loops` tasks record its
pictures and videos.

## Which tests a pull request runs

On a pull request, `deno task test` and `deno task test:integration` run the tests whose imports
reach a change. Some files are read from disk, so no import leads to them:

| A pull request edits                                                                          | Unit tests               | Integration tests     |
| --------------------------------------------------------------------------------------------- | ------------------------ | --------------------- |
| A blog post (`libs/server/blog/seed-posts/<slug>.md`)                                         | Those that read posts    | Those that read posts |
| A file in `.woodpecker/` other than `ci.yml`                                                  | Those that read CI files | None more             |
| A migration or `schema.sql`                                                                   | None more                | All                   |
| `e2e/fixtures`                                                                                | Those that import it     | Those that import it  |
| `apps/mpa/testdata`                                                                           | None more                | None more             |
| Anything else in `RUN_ALL` (`infra/scripts/test-readers.ts`), any `deno.json` or `deno.jsonc` | All                      | All                   |

"None more" still includes the test groups that always run whole, and every unit test that reads
those files is in one. Deleting or renaming any file in the table runs every test, and so does
`.woodpecker/ci.yml`, which sets the images and services the tests run on. `READERS` in
`infra/scripts/test-readers.ts` lists the tests that read posts and CI files. A push to `main` runs
every unit test and the hourly run tests everything, so they catch a reader missing from the list.

In Seed's own repository the integration tests run before the merge only for a
[high-risk change](woodpecker-ci-setup.md#pull-request-steps-on-github). A blog post is not one, so
the hourly run tests it against the database.

To find the integration tests that read a folder, also through other code, run them without
permission to read it, and list the ones that fail.

## Recovering an empty installed module

If a test reports a missing export, check the JavaScript file named in the error before changing
the import. From the worktree root on Linux, replace this happy-dom path with the reported path.

```sh
module=node_modules/.deno/happy-dom@21.0.4/node_modules/happy-dom/lib/nodes/character-data/CharacterDataUtility.js
stat -Lc '%s bytes, %h hard links' "$module"
git status --short
git hash-object deno.lock
```

Continue only if the file should define the export but has zero bytes. Never edit it in place.
Multiple hard links mean a write changes the same file through every link, possibly in other
worktrees or the cache.

Stop local processes using this install. If `node_modules` is shared, mounted or a symlink, leave
it alone. Otherwise, in the same shell, move it to a unique sibling directory and use a fresh
Deno cache for both the frozen install and the failing test. Substitute your test path below.

```sh
(
  set -e
  test -d node_modules
  test ! -L node_modules
  test -f "$module"
  test ! -s "$module"
  backup=$(mktemp -d ../seed-recovery.XXXXXXXX)
  echo "$backup"
  mv node_modules "$backup/node_modules"
  export DENO_DIR="$PWD/$backup/cache"
  deno install --frozen
  stat -Lc '%s bytes, %h hard links' "$module"
  test -s "$module"
  deno task test apps/admin/src/app.test.tsx
)
git status --short
git hash-object deno.lock
```

Compare the status and lockfile hash with the original output. Both should be unchanged.
If any step fails, keep the printed directory for diagnosis. Once the file has content and the
test passes, you can discard that directory, including the temporary cache.

## Profiling integration tests

Use a successful full nightly run. Save the integration step's plain text output as
`integration.log` without timestamps or colour codes. Rank files and individual tests together
by reported milliseconds (test rows include `=>`):

```sh
awk -F ' \\.\\.\\. ' '/^\.\/.* => .* \.\.\. ok \([0-9]+m?s\)$/ && NF == 2 {
  split($1, parts, " => ")
  t = $2
  gsub(/[^0-9]/, "", t)
  ms = t * ($2 ~ /ms/ ? 1 : 1000)
  print ms, $1
  total[parts[1]] += ms
}
END { for (file in total) print total[file], file }' integration.log | sort -rn
```

Check that the test row count matches Deno's passed count. Nested steps have an extra `...`
separator and their parent already includes their time. These sums use rounded durations and
exclude work outside tests. The four workers overlap, so use Deno's summary for elapsed time.

## Trying a library change before its release

You need Deno, Git and access to `codeload.github.com`. A fresh checkout with links also needs
`sh` and `timeout`. Check who wrote the commit before you link it. GitHub can serve a fork’s
commit under the original repository’s address.

Use either command or both with full 40-digit hexadecimal commit IDs. The package versions
at each commit must match Seed’s JSR pins. Deno can otherwise warn and use the published
version. The link task rejects that mismatch.

```sh
deno task link ts-libs <commit>
deno task link preact-components <commit>
```

`link` only installs the pinned code. Run a test that exercises the change separately.
For example, to check the notes menu, run `deno task test libs/ui/notes/notes.test.tsx`.
Browser tests still use released npm copies under `@jsr/spy4x__*`, so linking cannot test
a change to preact-playwright itself.

- **Local experiment:** Run `deno task unlink` before committing to restore the existing pins.
- **Share with CI:** Commit `linked.txt`, `deno.jsonc` and the generated `deno.lock`.
  The lock diff can span hundreds of lines.

In a fresh checkout of the pull request, run `sh infra/scripts/linked.sh install` **before any
Deno command**. Deno needs `vendor/<library>` even to read the task list. CI does this for you.
The script keeps the workspace packages, aligns their dependencies with Seed’s pins and leaves
type checking inside the library to its own checks.

To merge with a link, merge the library's pull request first, then link the commit its merge made.
The last step of `ci-browser.yml`, `linked-libraries` (in `spy4x/seed`, the `scan` job of
`browser.yml`), asks GitHub whether each linked commit is on its library's `main` and fails when one
is not, or when GitHub gives no answer. GitHub answers 60 such requests an hour, so restart the step
later after a limit. It also refuses a root `links` key without `linked.txt` and any `patch` key.

**After a linked merge, `main` cannot deploy or release until it is unlinked.** `deno task deploy`,
the tag pipeline and Seed's daily release all refuse `linked.txt` and a root `links` or `patch` key,
and products get none of the changes since the link. Once the library is released, pass its version
to `unlink` in a pull request of its own, or in the linked one if it is still open. This example
updates ts-libs.

```sh
deno task unlink ts-libs=1.163.0
```

For two releases, add `preact-components=<version>` to the command. Plain `deno task unlink`
returns to the existing pins. It removes both links and runs Deno’s installer. For a clean
lock diff, unlink uses Git to replay the link from the last unlinked commit shared with
`origin/main`. It keeps a lock that has independent updates. Commit the resulting pins and
lockfile along with the removal of `linked.txt`. The preact-components version also appears in
the lint settings of `apps/mpa/deno.json` and `libs/ui/deno.json`.

The website's `npmFileIds` plugin (`apps/mpa/npm-file-ids.ts`) keeps one copy of preact and the
signals on the server while a checkout is linked. Without it the server bundle holds two copies of
`@preact/signals`, and pages fail with `Cycle detected`.

## The smoke set

`deno task e2e:local --smoke` runs these specs, the ones the pull-request check runs
([What CI runs](browser-tests.md#what-ci-runs); it also runs each spec the pull request changes,
with `--changed`):

- `auth-profile-ws-push.e2e.ts`
- `sign-in-next.e2e.ts`
- `notes.e2e.ts`
- `profile-two-tabs.e2e.ts`
- `groups-pages.e2e.ts`
- `url-filters.e2e.ts`
- `admin-jobs.e2e.ts`

## Browser tests with the notes off

`NOTES=false SPA_NOTES=false deno task e2e:local e2e/notes-off.e2e.ts` runs the stack with the notes
example off, as a product that turns it off does ([start a product](start-a-product.md)). The API
and the worker read `NOTES`, the warm-up writes no note, and the SPA's `/config.json` carries
`SPA_NOTES` from the dev server, the image and nginx alike. `notes-off.e2e.ts` skips, saying why,
on a stack with the notes on, and the other specs expect them on. CI runs it with
`deno task e2e:switched` ([what CI runs](browser-tests.md#what-ci-runs)).

## Env files

Seed's own env files are committed encrypted, one value at a time, as `infra/envs/*.age`. With the
key in place, a fresh worktree of Seed starts after `deno task env:decrypt` and `deno task dev`,
without `init`.

| Task          | What it does                                                                   |
| ------------- | ------------------------------------------------------------------------------ |
| `env:decrypt` | Writes the plain files next to the `.age` ones, with the key in `.age/key.txt` |
| `env:encrypt` | Updates the `.age` files after you edit a plain one                            |
| `env:keygen`  | Makes a new key in `.age/key.txt`. It never overwrites one                     |
| `env:status`  | Lists the plain and encrypted env files, and whether a key is present          |

When the `.age` file is newer, `deno task deploy` warns and uses the local env file if no key is
available. With a key, it stops if comparison fails or the values differ.

A product made from Seed cannot read Seed's files. Delete them, then make its own:

```sh
deno task env:keygen
deno task env:encrypt
```

Keep a copy of the key in a password manager.

## Mailing list issues

`subscribers:send` runs in the worker container. It takes a list and the issue, read from standard
input when the path is `-`. Run it from the project folder, with the issue file on the host:

```sh
deno task compose exec -T worker deno task subscribers:send news - < issue.json
```

The file's format is in [Mail subscriptions](architecture.md#mail-subscriptions).

## Next

- [Run the local stack](local-stack.md)
- [Run the browser tests](browser-tests.md)
- [Add your first feature](first-feature.md)
