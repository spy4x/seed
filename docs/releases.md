# Publish a release

How a version tag publishes your product's images to Docker Hub and downloads to GitHub.

**You need** the release pipeline set up as [the CI guide](woodpecker-ci-setup.md#releases) says,
`IMAGE_PREFIX` set in [`.woodpecker/release.yml`](../.woodpecker/release.yml), and GitHub Actions
enabled in the repository. No GitHub secret is needed.

## Before the first release

Keep `<IMAGE_PREFIX>-base` public: the release pipeline pulls it without a login, and it holds
Deno and the installed dependencies, not the source tree. A new Docker Hub repository is public
unless the account says otherwise, and the other images hold the built product (`-api` and `-mpa`
the whole source tree), so unless the product is open source make `-api`, `-api-node`, `-api-bun`,
`-spa`, `-mpa`, `-mpa-node`, `-mpa-bun` and `-admin` private before the first tag. `-db` holds only
Postgres and time-zone names, so it may stay public.

## Daily releases and hotfixes for Seed

Only for `spy4x/seed`. Use the workstation running the
[hourly scheduler](woodpecker-ci-setup.md#the-hourly-check-on-seed-main).
Keep the main checkout at `~/sync/code/seed`. The user service needs the same Git identity,
GitHub SSH push access, authenticated `gh`, Deno, jq, flock, dotfiles and
[demo deployment access](deploy-updates.md) as the operator. The encrypted production
file at the tested commit must decrypt with exactly one plain `DEMO_MODE=true` line.
Use one workstation and pause manual releases and demo deploys while automation runs.

Install from reviewed main. Repeat after script or unit updates.

```sh
install -Dm700 infra/scripts/seed-ship.sh ~/.local/lib/seed-ship.sh
install -Dm644 -t ~/.config/systemd/user infra/ci/seed-ship.service infra/ci/seed-ship.timer
systemctl --user daemon-reload
systemctl --user enable --now seed-ship.timer
systemctl --user list-timers seed-ship.timer
```

The timer runs at 00:30 local time and catches up after downtime. For a hotfix, wait for
both hourly suites to pass on the fix, check the SHA with `~/.local/lib/seed-hourly.sh --latest`,
then run the same command the timer uses:

```sh
$HOME/.local/lib/seed-ship.sh
```

Both paths lock the workstation, select the latest verified pass within 24 hours and
require it on main at or after the demo guard. A newer untested tip stays out. No pass,
a busy lock, pending translations (`deno task i18n:pending --strict`), a
[linked library](development.md#trying-a-library-change-before-its-release) in the
commit or a failed check stops the run. When translations are pending at 00:30, shipping is
skipped for that night and the log names `deno task i18n:pending` to list them. The script pushes
an annotated stable patch tag (starting at `v0.0.1`) and deploys the same detached commit to the
demo. Publication continues asynchronously. Check `journalctl --user -u seed-ship.service` and the
GitHub Release workflow. A newer tag waits for the previous stable release to succeed.

Tag CI runs `infra/scripts/release-translations.sh`, which enforces
`deno task i18n:pending --strict` unless the annotated tag includes a single-line
`skip-translations: <reason>` line. Use that only for an urgent security or data-loss release
that cannot wait for translations; never for routine releases. Because Seed is public, reference
the fix (for example, an issue or PR) instead of explaining the vulnerability. Broken translations
still fail `check`. Reinstall `seed-ship.sh` with the `install -Dm700` command above after
updating it.

For an urgent Seed release while translations are pending, run:

```sh
$HOME/.local/lib/seed-ship.sh --skip-translations "fix #123"
```

This adds `skip-translations: <reason>` as the second line of the annotated tag. The nightly timer
passes no arguments and still blocks on pending translations. Tag CI prints the skip reason
alongside the list of pending translations.

Retry with the hotfix command. A rejected push leaves no local tag. A pushed tag with
an unfinished demo deploy is reused if still selected. A completed commit is skipped.
Keep `~/.local/state/seed-ship/deployed` across updates. For a failed release, follow
[Retry a Seed release](#retry-a-seed-release) before advancing.

To roll back automation, stop the timer and let an active service finish:

```sh
systemctl --user disable --now seed-ship.timer
systemctl --user status seed-ship.service
```

Resume manual releases and demo deployments after checking the last workflow. To undo a
shipped change, revert it on main and ship the tested revert. Never move an existing tag.

### Daily translation batch timer

Only for `spy4x/seed` by default; products built on Seed can use the template units
`infra/ci/seed-translations@.service` and `infra/ci/seed-translations@.timer` with
`~/.config/seed-translations/<product>.env`.

Install from reviewed main. Repeat after script or unit updates.

```sh
install -Dm700 infra/scripts/seed-translations.sh ~/.local/lib/seed-translations.sh
install -Dm644 -t ~/.config/systemd/user infra/ci/seed-translations.service infra/ci/seed-translations.timer
systemctl --user daemon-reload
systemctl --user enable --now seed-translations.timer
systemctl --user list-timers seed-translations.timer
```

The timer runs at 18:00 local time and catches up after downtime. To run it once manually:

```sh
$HOME/.local/lib/seed-translations.sh
```

When translations are pending, it opens or updates one `p1-tooling` issue without touching its
labels. When none are pending, it exits 0 without touching GitHub.

To disable the timer:

```sh
systemctl --user disable --now seed-translations.timer
```

For a product built on Seed, install the template units, create
`~/.config/seed-translations/<product>.env` with `TRANSLATIONS_GITHUB_REPO`,
`TRANSLATIONS_REPO_DIR`, `TRANSLATIONS_STATE_DIR`, and optionally `TRANSLATIONS_BRANCH` and
`TRANSLATIONS_REMOTE`, and use absolute paths because systemd `EnvironmentFile=` does not expand
`%h` or `$HOME`:

```sh
install -Dm644 -t ~/.config/systemd/user infra/ci/seed-translations@.service infra/ci/seed-translations@.timer
systemctl --user daemon-reload
systemctl --user enable --now seed-translations@<product>.timer
systemctl --user disable --now seed-translations@<product>.timer
```

## Releases

1. Switch to `main` and pull. The tag must point at a commit on `main`:

   ```sh
   git switch main && git pull --ff-only
   ```

2. For a product copied from Seed, tag the release as usual:

   ```sh
   git tag v1.2.3
   ```

   To bypass pending translations for an urgent security or data-loss release on a product, push
   an annotated tag with a single-line `skip-translations: <reason>` line (broken translations
   still fail `check`):

   ```sh
   git tag -a v1.2.3 -m "skip-translations: fix #123"
   ```

   For `spy4x/seed`, or a product that sets its own `&hourly_gate_env` in `.woodpecker/release.yml`,
   use the workstation running the
   [hourly scheduler](woodpecker-ci-setup.md#the-hourly-check-on-seed-main).
   Verify the exact commit and attach its Woodpecker number and ID,
   GitHub run ID and dispatch time to the tag. Use an unused version.

   ```sh
   sha=$(git rev-parse HEAD) || exit 1
   ~/.local/lib/seed-hourly.sh --verify "$sha" || exit 1
   proof=$(jq -er --arg sha "$sha" '.runs[$sha] | select(.result=="pass") |
     "seed-hourly \(.number) \(.id) \(.run) \(.since)"' ~/.local/state/seed-hourly/runs.json) || exit 1
   git tag -a v1.2.3 "$sha" -m "$proof"
   ```

   For a product, source `~/.config/seed-hourly/<product>.env` (or pass the same `HOURLY_*`
   variables) when running `--verify` and read `$HOURLY_STATE_DIR/runs.json`. To disable or roll
   back product release gating, set `HOURLY_GITHUB_REPO: ""` in `&hourly_gate_env` of
   `.woodpecker/release.yml`.

3. Push the tag:

   ```sh
   git push origin v1.2.3
   ```

   Push one tag per commit at a time, and wait for its release before you push another on the same
   commit: Woodpecker reports to the commit, so GitHub cannot tell two running tags apart.

The pipeline publishes `<IMAGE_PREFIX>-base`, `-api`, `-api-node`, `-api-bun`, `-spa`, `-mpa`,
`-mpa-node`, `-mpa-bun`, `-admin` and `-db`. The worker
runs the API image of its runtime. It
refuses a tag whose commit is not on `main`, or has a
[linked library](development.md#trying-a-library-change-before-its-release).

After all images are pushed, [`.github/workflows/release.yml`](../.github/workflows/release.yml)
creates the GitHub release with two files attached, `compose.images.yml` and
`images.env.example`. Both use the product's Docker Hub prefix and the exact tag.
Generate your own secrets before using the example. A tag such as `v1.2.3-rc.1` creates a
pre-release and leaves `latest` unchanged on both GitHub and Docker Hub.

The GitHub job starts with the tag and waits up to three hours for the images. A private repository
pays Actions minutes for that wait. With GitHub Actions off, the images are still published and
only the GitHub release with its downloads is missing.

## Retry a release

1. If the Woodpecker pipeline failed, restart it.
2. Once it is running again, re-run the failed **Release** job in GitHub Actions. It waits for the
   images, reuses the release of that tag and replaces the two files.

If only the GitHub job failed, re-run it alone.

## Retry a Seed release

The guard checks both public APIs again before building. Both full suites must have
passed on the tagged commit within 24 hours of dispatch. After an outage or rate limit,
restart the same tag pipeline while the evidence is fresh, then re-run the GitHub job. This reuses
the image tags and replaces the two downloads. Avoid retrying an older release after a newer one
has shipped because it can move `latest`. For expired or incorrect evidence, wait for a newly
tested main commit and use a new version. The timer does not redispatch an unchanged commit. Never
move a published tag.

To roll back the guard, pause releases and revert its change on main through review.
Resume tagging only with manual verification of both full suites until the guard is restored.
Existing tags still run the workflow from their own commit.

## Next

- [Deploy an update](deploy-updates.md)
- [The CI guide](woodpecker-ci-setup.md)
