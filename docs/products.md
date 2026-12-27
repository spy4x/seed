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
   without an error. When the file is missing, `deno task init` writes the Seed commit whose files
   match one of the product's first commits, and Seed's current `main` only when none matches. So
   check it, and write the right one yourself when it is wrong:

   ```sh
   git fetch --quiet https://github.com/spy4x/seed main
   COPY=$(git rev-list --max-parents=0 HEAD)  # the product's first commit
   if TREE=$(git rev-parse --verify --quiet "$COPY^{tree}"); then
     mkdir -p .seed && git log --format='%H %T' FETCH_HEAD \
       | awk -v t="$TREE" '$2 == t { print $1; exit }' > .seed/commit
     cat .seed/commit
   else
     echo "$(echo "$COPY" | wc -l) root commits: set COPY to the one that brought Seed in"
   fi
   ```

   `%T` is a commit's tree: two commits with the same tree hold the same files. If the product
   brought Seed in with a commit of its own rather than the template, or the command finds more
   than one first commit, set `COPY` to that commit and run the lines from `if` on again.

   When nothing is printed, no Seed commit matches: the product changed files before its first
   commit. Then take the newest Seed commit older than the copy, and take Seed's changes once
   right away (below), so whatever Seed changed after it arrives now. The author date (`%aI`)
   is used because amending the first commit keeps it:

   ```sh
   git log -1 --first-parent --format=%H --before="$(git log -1 --format=%aI "$COPY")" FETCH_HEAD \
     > .seed/commit
   ```

   Pursekin is that case: its first commit on Seed
   ([pursekin#83](https://github.com/spy4x/pursekin/pull/83)) copied Seed's files at `fc379655`
   and changed some of them in the same commit.

2. Create an empty `.seed/skip`. It lists Seed's paths, one per line, that the product never takes
   changes for. Those are the files it deleted and the files that are entirely its own, such as its
   README.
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

A product must not have a page of its own at `/authorize`, `/token` or `/revoke` on the app's host:
the proxies send those to the API, for apps that connect over OAuth
(`libs/platform/oauth-paths.ts`).

## The GitHub browser workflow

Seed runs a pull request's `check`, `lighthouse`, `browser`, `e2e-smoke`, `integration` and
`runtimes` on GitHub
([how](woodpecker-ci-setup.md#pull-request-steps-on-github)). A product runs them on Woodpecker
with nothing to change. Two more jobs of the workflow have no Woodpecker step: `shell-tests` runs
`infra/scripts/*.test.sh`, the tests of Seed's own merge scripts, and fails when there is none,
and `file-store` runs the [file store suite](files.md#check-it-works) when a change needs it.
Choose what happens to `.github/workflows/browser.yml`:

- **Woodpecker only:** delete it, `infra/scripts/browser-plan.ts`,
  `infra/scripts/browser-plan.test.ts`, `tests/github-browser-workflow.test.ts` and
  `infra/scripts/shell-tests.sh`, and list the five in `.seed/skip`. In `infra/scripts/test.ts`,
  delete the group that holds `browser-plan.test.ts` and the workflow's test, and the
  `browser-plan.test.ts` line in the `ignore` list above it. Nothing then runs a
  `infra/scripts/*.test.sh`, though the test guard still accepts one, and the file store suite
  runs only by hand. Left in place with GitHub Actions enabled, the workflow runs the other six
  steps a second time, and a private repository pays for the minutes.
- **GitHub too:** replace `spy4x/seed` with the product's `<owner>/<name>` in the `evaluate`
  conditions of `.woodpecker/ci-browser.yml`, `.woodpecker/ci.yml` and `.woodpecker/wip.yml` and in
  `GITHUB_BROWSER_REPO` (`tests/woodpecker-when.ts`), and require the `browser` check in branch
  protection.

`.woodpecker/nightly-notice.yml` names `spy4x/seed` too, so in a product a red nightly run tells
nobody until the product adds three secrets and puts its own name there:
[The notice of a red night](woodpecker-ci-setup.md#the-notice-of-a-red-night).

## Take Seed's changes

### Nightly sync

Keep GitHub Actions enabled for the schedule and the default branch named `main`.
After recording `.seed/commit` and `.seed/skip`, add one Actions repository secret under
**Settings → Secrets and variables → Actions → New repository secret**. Name it `SEED_SYNC_TOKEN`.
Use a fine-grained personal access token for this product alone. Give it read and write access to
Contents, Workflows, Issues and Pull requests. Give it read access to Actions and Commit
statuses. Use an account that can squash merge after the required checks pass. Renew the
secret before the token expires.

The built-in token cannot push new workflow files. Its pull request runs need approval.
See [GitHub's token guide](https://docs.github.com/en/actions/concepts/security/github_token).
Only enable this for a product that trusts Seed's main branch, including its workflows.

At 19:27 UTC, `.github/workflows/seed-sync.yml` runs `deno task seed:sync` in the product.
It skips Seed itself. To run it now, use **Actions → Seed sync → Run workflow** on main.
Locally, use Python 3.10+, recent Git with `merge-tree --merge-base`, Deno and an authenticated
GitHub CLI. Run `deno task seed:sync --preview` to see the paths needing review without publishing.
Both commands compare the two remote main branches, leaving local edits alone.

- The sync merges the changes outside `.seed/skip` in a temporary Git index. A product deletion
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
  range in one issue, updated on later nights. Take those changes manually below. The next
  clean run closes the issue. A run with the same inputs makes no new commit.

### Manual sync

Make one pull request on a branch of its own.

1. Fetch Seed's `main`:

   ```sh
   git fetch https://github.com/spy4x/seed main
   ```

2. Apply the patch, leaving out the paths in `.seed/skip`, and record the new commit:

   ```sh
   { printf '.\n'; sed '/^$/d; s/^/:!/' .seed/skip; } | tr '\n' '\0' | xargs -0 git diff --binary "$(cat .seed/commit)" FETCH_HEAD -- | git apply --3way && git rev-parse FETCH_HEAD > .seed/commit
   cat .seed/commit
   git rev-parse FETCH_HEAD
   ```

   The paths reach git through `xargs`, so the shell never expands a `*` or `[` in a `.seed/skip`
   entry or splits one at a space, in bash or zsh. The two lines must print the same commit. When
   they differ, the patch did not apply and `.seed/commit` still names the old Seed commit: see
   [When the patch does not apply](#when-the-patch-does-not-apply).

3. Check [migrations](#migrations), then run every check before opening the pull request:

   ```sh
   deno task check
   ```

   If a task fails with "The lockfile is out of date", because the product's dependencies differ
   from Seed's, run `deno install --frozen=false`, commit `deno.lock` and run the check again.

### Migrations

Seed and the product share a counter. Never rename a migration already on the product's `main`.
After the patch, run `git fetch origin main` and `deno task test tests/migration-names.test.ts`.
Apply the suggested moves to the incoming files as one batch, in the order printed. Moving only
the first file can put a table change before the file that creates the table. Update any tests
that name the moved files and rerun the check.

## When the patch does not apply

| What you see                     | What to do                                                         |
| -------------------------------- | ------------------------------------------------------------------ |
| Conflicts                        | Resolve them (below), then record the commit yourself              |
| "does not exist in index"        | The product deleted that file: add it to `.seed/skip` and rerun    |
| "No valid patches in input"      | Every Seed change is in a skipped path: record the commit yourself |

On a conflict, keep the product's version of a file it changed on purpose: its aggregates, screens,
brand and website copy. Keep Seed's version of anything else.

The `&&` in step 2 skipped the record, so write it yourself:

```sh
git rev-parse FETCH_HEAD > .seed/commit
```

When the product deletes one of Seed's files, or takes it over completely, the same pull request
adds its path to `.seed/skip`.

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
`visitorRequestInfo`, `userThenVisitor` or `requestClientIp` from `apps/api/services/client-ip.ts`;
`git grep -nE "requestInfoFromContext|userThenIp" apps/api` lists them. A product that changed
Traefik's labels removes its `strip-cf-ip` middleware from every router too.

A product's own personal-token API routes go into one list,
`apps/api/features/token-api-resources.ts` ([Adding routes for a
product](token-api.md#adding-routes-for-a-product)). Add a line there and keep Seed's; do not skip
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
