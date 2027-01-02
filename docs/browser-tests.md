# Run the browser tests

This page runs the Playwright specs in `e2e/` and says which of them CI runs, and when.

You need:

- A container tool: Podman or Docker (detected automatically, preferring Podman when both are
  installed; `CONTAINER_PROVIDER` overrides it).
- `app.localhost` resolving to `127.0.0.1` (for example `127.0.0.1 app.localhost` in `/etc/hosts`).
- The Chromium of the pinned Playwright.

## Run them

`e2e:local` starts a stack of its own on spare ports: Postgres, Valkey, the API, the worker, the
SPA and a proxy. It removes all of it when it ends or is stopped. Postgres and Valkey keep their
data in memory, at most 1 GB and 256 MB, and write none of it to a volume on disk.

```sh
deno task e2e:local
```

| To run                     | Command                                      |
| -------------------------- | -------------------------------------------- |
| One spec                   | `deno task e2e:local e2e/sessions.e2e.ts`    |
| The test at one line       | `deno task e2e:local e2e/sessions.e2e.ts:42` |
| Tests by name              | `deno task e2e:local -g "signing another"`   |
| A website spec (`e2e/mpa`) | `deno task e2e:mpa site.mpa.ts`              |
| Against the `dev` stack    | `deno task e2e`, at http://app.localhost     |
| The report of the last run | `deno task e2e:report`                       |

The worker of this stack is given a file store that is not there, on purpose: the specs check what
a person sees while a file is still being made. So an uploaded catalog photo or profile picture
stays on "Preparing…", and a data export never turns ready. To see them finish, use the `dev` stack
(`deno task dev`) with `files` in `COMPOSE_PROFILES`, as `infra/envs/.env.example` has it: its
worker has Garage and `vips`. Upload a profile picture at http://app.localhost; for a catalog photo,
add `admin` to `COMPOSE_PROFILES` and upload at http://admin.localhost. The jobs that
make the copies are tested in `tests/integration/images.integration.test.ts` with `vips` faked,
serving a finished picture in `tests/integration/profile-pictures.integration.test.ts`, and the
store in `tests/files/garage.test.ts`.

Any argument that is not a spec path goes to Playwright as it is. The header of
[`infra/scripts/e2e-local.sh`](../infra/scripts/e2e-local.sh) lists the environment variables it
reads, and the process cap to allow when you run it under one.

A killed run removes nothing itself. The next run of `e2e:local`, `e2e:mpa`,
`test:integration:throwaway`, `test:files`, `test:backup` or `e2e/spa/run.sh` first removes what
finished runs of any of them left: their containers, images and networks (when it uses the same
container tool), the servers and test runners they started, and `e2e:local`'s temporary folders:
the scratch folder under the same `TMPDIR`, and the copy of the specs in the same checkout. A run
counts as finished when no process has its pid. It leaves alone anything without the run's labels,
variable or owner file, whatever its name, what another user, machine or container started, the
other scripts' temporary folders, and the database a browser run made on a Postgres that was
already running ([`e2e-local-reclaim.sh`](../infra/scripts/e2e-local-reclaim.sh)).

## Look at a screen

`deno task screens <route>` saves one route as twelve screenshots, English and Arabic, light and
dark, at 390, 360 and 1440 px, on the same stack of its own, and prints the folder under
`e2e/results/screens/`. Use it instead of writing a spec to look at a screen.

| To look at                 | Command                                 |
| -------------------------- | --------------------------------------- |
| An SPA page, as a new user | `deno task screens /notes`              |
| A page nobody signed in to | `deno task screens /sign-in --as guest` |
| An admin page, as operator | `deno task screens /users --admin`      |
| A website page             | `deno task screens /features --site`    |

With `--site` the stack also builds and serves the public website, and nobody is signed in. The
website's Arabic page is the same path under `/ar` (`/features` → `/ar/features`), so a page
whose Arabic address differs, such as a translated blog post, gets Arabic shots of what that
`/ar` path answers instead.

A screen that needs data takes `--state <name>`: before the browser signs in, the walk prepares
its new account, and the values the state answers fill the route's `:name` placeholders. It works
with `--admin` too, but not with `--as guest` or `--site`, where nobody has an account.

```sh
deno task screens /groups/:group/billing --state gift  # a group an operator gave the paid plan
deno task screens /groups/:group --state member        # a group the account is an editor of
```

- `review`: a post with a long cut and its long review, with a Short and suggested titles, to look
  at the video page's transcript with
  `deno task screens /blog/:post/video --admin --state review`; `:post` is its id.
- `gift`: the account owns a new group that an operator gave the paid plan; `:group` is its id.
- `purchases`: the account owns a new group on the paid plan, with a long name and several one-time
  purchases; `:group` is its id.
- `unpaid`: the account owns a new group whose first charge failed, so it is past due and has never
  paid; `:group` is its id.
- `member`: the account is an editor, not the owner, of another new account's group; `:group` is
  its id.
- `marks`: the account also owns three groups: one with a colour and an emoji, one with a colour
  only, and one with neither and a very long name.
- `referral`: a new group with a pending referral, whose link another new account signed up with, to
  look at an operator's actions with `deno task screens /groups/:group --admin --state referral`;
  `:group` is the group that owns the link.

A product adds its own state as one more entry of `WALK_STATES` in
[`e2e/fixtures/walk-states.ts`](../e2e/fixtures/walk-states.ts): a description and a setup that
answers the placeholders' values and the extra logins to delete.

## Screens and specs

These tables map each screen to the `e2e/*.e2e.ts` specs that test it directly (not incidental
sign-in or setup visits). Website specs live under `e2e/mpa/*.mpa.ts` (`deno task e2e:mpa`), and
nginx SPA specs live under `e2e/spa/*.spa.ts`. `tests/e2e-screen-map.test.ts` checks that every
`e2e/*.e2e.ts` file appears in a table below and that no row names a missing spec.

### SPA screens

Routes come from `PAGES` in `apps/spa/src/app.tsx`.

| Screen                                                                                               | Specs                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                                                                                                  | `e2e/onboarding.e2e.ts`                                                                                                                                                                                                                                                                                                                                                       |
| `/sign-up`                                                                                           | `e2e/sign-up-code.e2e.ts`, `e2e/invite-only-sign-up.e2e.ts`, `e2e/layout-auth-inbox.e2e.ts`                                                                                                                                                                                                                                                                                   |
| `/sign-up/confirm`                                                                                   | —                                                                                                                                                                                                                                                                                                                                                                             |
| `/sign-up/code`                                                                                      | `e2e/sign-up-code.e2e.ts`, `e2e/email-verification.e2e.ts`                                                                                                                                                                                                                                                                                                                    |
| `/sign-in`                                                                                           | `e2e/auth-profile-ws-push.e2e.ts`, `e2e/sign-in-next.e2e.ts`, `e2e/guest.e2e.ts`, `e2e/layout-auth-inbox.e2e.ts`                                                                                                                                                                                                                                                              |
| `/sign-in/code`, `/sign-in/link` (redirect), `/sign-in/link/open` (redirect)                         | `e2e/sign-in-code.e2e.ts`                                                                                                                                                                                                                                                                                                                                                     |
| `/app-sign-in`                                                                                       | `e2e/connect-app.e2e.ts`, `e2e/approval-layout.e2e.ts`, `e2e/sign-in-next.e2e.ts`                                                                                                                                                                                                                                                                                             |
| `/try`, `/keep`, `/keep/taken`                                                                       | `e2e/guest.e2e.ts`                                                                                                                                                                                                                                                                                                                                                            |
| `/totp`                                                                                              | `e2e/two-factor-sign-in.e2e.ts`                                                                                                                                                                                                                                                                                                                                               |
| `/forgot-password`                                                                                   | `e2e/password-reset.e2e.ts`, `e2e/sign-in-review.e2e.ts`                                                                                                                                                                                                                                                                                                                      |
| `/reset-password` (redirects to `/forgot-password`)                                                  | —                                                                                                                                                                                                                                                                                                                                                                             |
| `/subscribe`, `/subscribe/confirm`, `/unsubscribe`                                                   | `e2e/subscribers.e2e.ts`                                                                                                                                                                                                                                                                                                                                                      |
| `/digest/unsubscribe`                                                                                | `e2e/weekly-digest.e2e.ts`                                                                                                                                                                                                                                                                                                                                                    |
| `/groups`, `/groups/new`                                                                             | `e2e/groups-pages.e2e.ts`, `e2e/groups-socket.e2e.ts`, `e2e/groups-layout.e2e.ts`                                                                                                                                                                                                                                                                                             |
| `/groups/import`                                                                                     | `e2e/group-export-import.e2e.ts`                                                                                                                                                                                                                                                                                                                                              |
| `/groups/:groupId/invitations/new`, `/invite/:token`                                                 | `e2e/groups-invitations.e2e.ts`, `e2e/invite-only-sign-up.e2e.ts`                                                                                                                                                                                                                                                                                                             |
| `/groups/:groupId/:tab?`                                                                             | `e2e/groups-pages.e2e.ts`, `e2e/groups-details.e2e.ts`, `e2e/groups-members.e2e.ts`, `e2e/groups-activity.e2e.ts`, `e2e/groups-move-all.e2e.ts`, `e2e/groups-transfer.e2e.ts`, `e2e/group-export-import.e2e.ts`, `e2e/billing.e2e.ts`, `e2e/plan-limits.e2e.ts`                                                                                                               |
| `/r/:code`                                                                                           | `e2e/referrals.e2e.ts`                                                                                                                                                                                                                                                                                                                                                        |
| `/notifications`                                                                                     | `e2e/notifications.e2e.ts`, `e2e/layout-auth-inbox.e2e.ts`                                                                                                                                                                                                                                                                                                                    |
| `/overview`, `/overview/:groupId`                                                                    | `e2e/overview.e2e.ts`                                                                                                                                                                                                                                                                                                                                                         |
| `/tags`, `/tags/new`, `/tags/:tagId`                                                                 | `e2e/tags.e2e.ts`, `e2e/tags-offline.e2e.ts`, `e2e/tags-realtime-off.e2e.ts`                                                                                                                                                                                                                                                                                                  |
| `/notes`, `/notes/new`, `/notes/:noteId`, `/groups/:groupId/notes`, `/groups/:groupId/notes/:noteId` | `e2e/notes.e2e.ts`, `e2e/note-title.e2e.ts`, `e2e/notes-focus.e2e.ts`, `e2e/notes-move.e2e.ts`, `e2e/notes-off.e2e.ts`, `e2e/notes-restore.e2e.ts`, `e2e/notes-restore-offline.e2e.ts`, `e2e/notes-upload-cancel.e2e.ts`, `e2e/notes-window.e2e.ts`, `e2e/group-picker.e2e.ts`, `e2e/search.e2e.ts`, `e2e/search-offline.e2e.ts`, `e2e/plan-limits.e2e.ts`                    |
| `/blog/:slug/comment`                                                                                | `e2e/blog-comment-write.e2e.ts`                                                                                                                                                                                                                                                                                                                                               |
| `/tokens/new`                                                                                        | `e2e/guest.e2e.ts`, `e2e/notes-off.e2e.ts`                                                                                                                                                                                                                                                                                                                                    |
| `/apps/new`                                                                                          | `e2e/connect-app.e2e.ts`                                                                                                                                                                                                                                                                                                                                                      |
| `/imports/new`, `/imports/:importId`                                                                 | `e2e/imports.e2e.ts`, `e2e/imports-plan.e2e.ts`                                                                                                                                                                                                                                                                                                                               |
| `/benchmark`                                                                                         | `e2e/benchmark.e2e.ts`                                                                                                                                                                                                                                                                                                                                                        |
| `/profile/:section?`                                                                                 | `e2e/auth-profile-ws-push.e2e.ts`, `e2e/account-delete.e2e.ts`, `e2e/connect-app.e2e.ts`, `e2e/data-export.e2e.ts`, `e2e/email-verification.e2e.ts`, `e2e/passkeys.e2e.ts`, `e2e/preferences.e2e.ts`, `e2e/profile-picture.e2e.ts`, `e2e/profile-two-tabs.e2e.ts`, `e2e/push-sign-out.e2e.ts`, `e2e/sessions.e2e.ts`, `e2e/sign-in-review.e2e.ts`, `e2e/weekly-digest.e2e.ts` |

### Admin screens

Routes come from `apps/admin/src/modules/*/module.tsx`, plus sign-in.

| Screen                                                                                                                   | Specs                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `/sign-in`, `/one-time-code`, `/`                                                                                        | `e2e/admin.e2e.ts`                                                                                     |
| `/users`, `/users/:id`                                                                                                   | `e2e/admin.e2e.ts`, `e2e/admin-users.e2e.ts`, `e2e/admin-api-tokens.e2e.ts`, `e2e/support-view.e2e.ts` |
| `/groups`, `/groups/:id`                                                                                                 | `e2e/admin-groups.e2e.ts`                                                                              |
| `/api-tokens`, `/api-tokens/apps`                                                                                        | `e2e/admin-api-tokens.e2e.ts`                                                                          |
| `/api-tokens/upload`, `/api-tokens/upload/new`                                                                           | `e2e/admin-blog-upload-tokens.e2e.ts`                                                                  |
| `/api-tokens/operator`, `/api-tokens/operator/new`                                                                       | `e2e/admin-operator-tokens.e2e.ts`                                                                     |
| `/audit`                                                                                                                 | `e2e/admin-audit.e2e.ts`                                                                               |
| `/billing`, `/billing/never-paid`, `/billing/:groupId`                                                                   | `e2e/admin-billing.e2e.ts`                                                                             |
| `/blog`, `/blog/new`, `/blog/:id`, `/blog/channels`, `/blog/channels/:id`, `/blog/:id/sharing`                           | `e2e/admin-blog.e2e.ts`                                                                                |
| `/blog/comments`                                                                                                         | `e2e/admin-blog-comments.e2e.ts`                                                                       |
| `/blog/:id/video`                                                                                                        | `e2e/admin-blog-video.e2e.ts`                                                                          |
| `/catalog`, `/catalog/categories`, `/catalog/categories/:id`, `/catalog/sources`, `/catalog/sources/:id`, `/catalog/:id` | `e2e/admin-catalog.e2e.ts`                                                                             |
| `/contact-links`, `/contact-links/:id`                                                                                   | —                                                                                                      |
| `/feedback`                                                                                                              | `e2e/admin-feedback.e2e.ts`                                                                            |
| `/imports`                                                                                                               | `e2e/imports.e2e.ts`                                                                                   |
| `/jobs`, `/jobs/:id`                                                                                                     | `e2e/admin-jobs.e2e.ts`                                                                                |
| `/newsletter`                                                                                                            | `e2e/admin-newsletter.e2e.ts`                                                                          |
| `/search`                                                                                                                | `e2e/admin-search.e2e.ts`                                                                              |
| `/stats`                                                                                                                 | —                                                                                                      |
| `/system`                                                                                                                | `e2e/admin-system.e2e.ts`                                                                              |

### Cross-cutting and other specs

| Area                                     | Specs                                                   |
| ---------------------------------------- | ------------------------------------------------------- |
| App shell parity (SPA and admin)         | `e2e/app-shell-parity.e2e.ts`                           |
| Command palette                          | `e2e/palette-commands.e2e.ts`                           |
| Interface language (i18n)                | `e2e/i18n.e2e.ts`                                       |
| Keyboard shortcuts                       | `e2e/keyboard-shortcuts.e2e.ts`                         |
| Local data and offline storage           | `e2e/local-data.e2e.ts`, `e2e/offline.e2e.ts`           |
| Mail language                            | `e2e/mail-language.e2e.ts`                              |
| Not-found / unknown route                | `e2e/not-found.e2e.ts`                                  |
| PWA / installable app                    | `e2e/pwa.e2e.ts`                                        |
| Realtime socket off / resume             | `e2e/realtime-off.e2e.ts`, `e2e/realtime-resume.e2e.ts` |
| Right-to-left (RTL) layouts              | `e2e/right-to-left.e2e.ts`                              |
| Screen walk helper (`deno task screens`) | `e2e/screen-walk.e2e.ts`                                |
| Support view banner and read-only mode   | `e2e/support-view.e2e.ts`                               |
| URL filter history (`useUrlFilters`)     | `e2e/url-filters.e2e.ts`                                |

## The two passes

Five specs start the app with no network: `e2e/offline.e2e.ts`, `e2e/local-data.e2e.ts`,
`e2e/search-offline.e2e.ts`, `e2e/tags-offline.e2e.ts` and `e2e/notes-restore-offline.e2e.ts`.
They run against the built SPA, the image a deploy serves. Every other spec runs against the dev
server. [The app shell](offline-app-shell.md#offline-tests-run-against-the-built-spa) says why.

A run that needs both makes two passes: the dev server first, then the built SPA in its place.

- The run fails when either pass fails. Its last lines give the counts of each pass.
- The second pass's report is in `e2e/report/offline`. `e2e:report` does not open it.
- The traces of a pass's failed tests stay in `results/` of its report folder, whatever the
  reporter: open one with `deno run -A npm:playwright@1.57.0 show-trace <trace.zip>`. A run with
  `CI` set records none.
- `E2E_SPA=dev` or `E2E_SPA=built` puts every spec on that one server, in one pass. CI uses
  the built SPA, so a spec must pass on both.

## What CI runs

A merge needs the pull-request check, so that check runs a smoke set when the pull request changes
a file the smoke set reads (`smoke_paths` in `.woodpecker/ci-browser.yml`), plus every
`e2e/*.e2e.ts` the pull request itself changes (`--changed`, which reads `CI_PIPELINE_FILES`). Past
500 changed files Woodpecker does not set that list, and the smoke set runs alone. The whole suite
runs on `main` for the `nightly` and optional `hourly` schedules, in four parts that run at the same
time (`.woodpecker/e2e-shards.yml`) and start after `ci-browser` has ended, also when that failed.

CI serves every spec the built SPA behind nginx (`E2E_BUILT=nginx`), in one pass.
The dev server sends about 620 modules for each page, which costs CI minutes.

`notes-off`, `blog-comment-write` and `i18n` need a stack started with a switch for some tests, and
skip those tests on any other. `deno task e2e:switched` runs each on a stack of its own with its
switch (`SWITCHED_SPECS` in
[`infra/scripts/e2e-local-plan.ts`](../infra/scripts/e2e-local-plan.ts)): on both schedules and with
`--changed` on a pull request that edits the spec. A new spec that skips without a switch goes into
that table.

Every step of the pipeline is in [the CI guide](woodpecker-ci-setup.md). In Seed's own
repository, a pull request's `browser`, `lighthouse` and `e2e-smoke` run
[on GitHub](woodpecker-ci-setup.md#pull-request-steps-on-github), and only for a high-risk change:
any other is tested by the hourly run after the merge, a changed spec too.

| When                  | Step           | Specs                                                    |
| --------------------- | -------------- | -------------------------------------------------------- |
| Pull request          | `e2e-smoke`    | The smoke set below and the changed specs                |
| A tag                 | `e2e-smoke`    | The smoke set below (`deno task e2e:local --smoke`)      |
| `nightly` or `hourly` | `e2e-shards`   | Every `e2e/*.e2e.ts`, a quarter in each of four parts    |
| `nightly` or `hourly` | `e2e-switched` | The specs that need a switch (`deno task e2e:switched`)  |
| All                   | `browser`      | The website's `e2e/mpa/*.mpa.ts`                         |
| All                   | `browser`      | `e2e/spa/*.spa.ts`, on the SPA behind nginx              |
| All, see below        | `lighthouse`   | The website's Lighthouse budget (`deno task lighthouse`) |

A push to `main` runs none of these: its pull request already did. A pull request runs
`lighthouse` only when it changes a file the website is built from; scheduled runs and a tag
run it whatever changed, unless `browser` failed. The file list and the nightly run are in
[the CI guide](woodpecker-ci-setup.md).

The smoke set is `SMOKE_SPECS` in
[`infra/scripts/e2e-local-plan.ts`](../infra/scripts/e2e-local-plan.ts):

| Spec                              | What it covers                                                  |
| --------------------------------- | --------------------------------------------------------------- |
| `e2e/auth-profile-ws-push.e2e.ts` | Sign-in through the form, a profile edit and sign-out           |
| `e2e/sign-in-next.e2e.ts`         | Sign-in from a link to a page, with and without a one-time code |
| `e2e/notes.e2e.ts`                | A note created, edited and deleted, and what a viewer may do    |
| `e2e/profile-two-tabs.e2e.ts`     | A name saved in one tab shows in another                        |
| `e2e/groups-pages.e2e.ts`         | A group created, renamed, deleted and restored                  |
| `e2e/url-filters.e2e.ts`          | Filters in the address follow the browser's back and forward    |
| `e2e/admin-jobs.e2e.ts`           | An operator runs the nightly cleanup in the admin app           |

`e2e-smoke` runs two spec files at once (`--workers=2`), and the tests within a file stay in
order. The two share one stack, so a smoke spec uses accounts and data no other one touches.

A spec outside the smoke set runs on a pull request only when the pull request changes the spec
file. Scheduled runs on `main` check changes to the screen it tests. A red `e2e-shards` in the
nightly run turns the README's badge red until the next push to `main` and sends
[a notice](woodpecker-ci-setup.md#the-notice-of-a-red-night), but blocks no pull request.

Both steps stop early: `e2e-smoke` after three failed tests, each part of the whole suite after
ten. A red step may list only some failures, so run the specs on your machine for the rest.

## Add a spec to the smoke set

1. Run it ten times in a row on a healthy branch:

   ```sh
   E2E_LOCAL_TIMEOUT=3600 deno task e2e:local e2e/<spec> --repeat-each=10 --workers=1
   ```

   Ten runs take ten times as long as one. `E2E_LOCAL_TIMEOUT` is the deadline of the first pass or
   the only one, 1500 s by default, which ten runs of a long spec such as `e2e/notes.e2e.ts`
   outgrow on a busy machine.

2. Add it to `SMOKE_SPECS` only when every run passed. A spec that fails once blocks every pull
   request.
3. Name it in the table above, in "The smoke set" of [Every task](development.md#the-smoke-set) and
   in [the CI guide](woodpecker-ci-setup.md). `tests/ci-browser-tests.test.ts` reads the last two
   and fails until both name it.

## Next

- [Every task](development.md)
- [Run the local stack](local-stack.md)
