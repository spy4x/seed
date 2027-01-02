# AGENTS.seed.md — Seed's own repository

Read `AGENTS.md` first. This file adds the rules that hold only in Seed's own repository: its
website, its screenshots and videos, its blog, its live demo server and Pursekin. A product
deletes this file and the lines in `AGENTS.md` and `CLAUDE.md` that name it.

## Merging Seed

After the Git Flow gates, merge from the reviewed worktree root with
`timeout 120 bash infra/scripts/merge-seed.sh <PR number> --squash` (or `--rebase` for independent
commits). Use the same workstation and account for every Seed merge. The script locks that
account's merge directory from reading main until the merge, so two merges cannot overlap. Other
machines and direct merges bypass the lock. PR checks can run in parallel.

The script needs `browser` green on the reviewed commit, the one check branch protection requires. A
Woodpecker pull request check that reported on that commit must be green too. The pull request's own
workflow decides which tests a change needs. A `[WIP]` title does not keep `browser` from reporting,
so the reviewer gate is what keeps such a pull request from merging. If a check is missing or
failed, fix it and retry. If one is running, or the lock is busy, leave the PR open and retry later.

A red or pending push, hourly or nightly run on main stops no merge. Still repair a red main, in a
PR of its own. [Going back to waiting for main](docs/woodpecker-ci-setup.md#going-back-to-waiting-for-main)
undoes this.

If a merge command failed, retry that PR. To abandon it, first confirm on GitHub that it never
merged and no request remains in flight. With merges paused, remove
`~/.local/state/seed-merge/last` only if it still names that PR.

## Product screenshots

The public website (`apps/mpa/static/shots/`) and the README (`docs/screenshots/`) show pictures of
the product. When a change alters a photographed screen significantly (the shell, a screen's
layout, its primary action, the palette), re-capture both sets in a PR of their own with the
`recapture-shots` skill (`.claude/skills/recapture-shots/SKILL.md`), once the change is merged. A
small change (a wording, a spacing nudge) does not need it. When unsure, ask the owner.

The admin panel video on the website's `/admin` page (`apps/mpa/media/video/`) shows the admin
app's screens too. When a change alters a screen the video shows significantly, re-record the
video with `deno task video:admin` in the same follow-up PR as the screenshots, and update
`apps/mpa/admin-video.ts` (its length, size, upload date and transcript) to match. The skill says
how.

The website's four feature loops (realtime, offline, shortcuts, speed; `apps/mpa/media/video/*-loop-*`)
film the SPA's screens. When a change alters a screen a loop shows significantly, re-record that
loop with `deno task loops <name>` in `apps/mpa`, in the same follow-up PR.

## Blog

Seed's own posts (seedsaas.com) are Markdown files in `libs/server/blog/seed-posts/`, whose
`README.md` shows the format; they load only in demo mode ([docs/demo.md](docs/demo.md#seeds-own-blog-posts)).

- **Changelog.** A monthly "What's new in Seed" post, and a post of its own for a major change: a
  new module, or something products must act on when they sync.
- **A cover on every post.** Each post gets one SVG illustration, hand-written as code by Codex,
  in Seed's violet and the one house style of `seed-posts/covers/README.md`, never a meme, made
  with `deno task blog:cover` into `seed-posts/covers/`; a translation shares its original's. Then run `deno task og:blog` in
  `apps/mpa` for its link-preview card.
- **Ideas** are proposed and filed as the shared `blog-post` skill says, without waiting for a yes.

## The live demo is not production

The template's own server, which runs the live demo the README links to, is not in production
yet: nobody depends on it and nothing of this project on it has to be kept. An agent may change
that server without asking: deploy to it, edit its env file (`infra/envs/.env.prod`, which
`deno task deploy` copies there), change or reset its database, and delete this project's data
under `.volumes/`. Other projects run on the same server and are not ours to touch.

`.woodpecker/demo-deploy.yml` is paused: the demo now runs on the owner's workstation, which CI
gets no SSH key to, so deploy by hand with `deno task deploy` after a merge worth shipping.

This holds for the template only. A product started from the template deletes this section: its
server holds real people's data.

## Pursekin

Pursekin (called Financy until 2026-12-01) is being rebuilt on Seed, as the first product built
on it. Seed decides how Pursekin's code looks; Pursekin says which features it needs. A feature
any product would need is built here first and Pursekin takes it with a sync. Do not port
Pursekin's old structure into Seed.
