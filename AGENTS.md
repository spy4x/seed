# AGENTS.md — Seed

The global agent instructions own Git Flow, review and cleanup; this file adds what is specific
to this repo. Every doc is listed in [docs/README.md](docs/README.md).

In Seed's own repository, also read `AGENTS.seed.md`. A product deletes that file, this line and
the line in `CLAUDE.md` that names it.

## Commands

```sh
deno task check                       # lint, fmt, types and every unit test
deno task guards                      # the fast checks that read the whole repository
deno task fix                         # lint and fmt fixes
deno task dev                         # the development stack in compose
deno task e2e:local e2e/notes.e2e.ts  # one browser spec, on a stack of its own
deno task e2e:mpa mvp.mpa.ts          # one MPA spec (e2e/mpa), which e2e:local never runs
deno task test libs/ui/notes/notes.test.tsx # one test file, with its group's grants
```

[docs/development.md](docs/development.md) lists every task, and
[Screens and specs](docs/browser-tests.md#screens-and-specs) maps each screen to its browser
spec. Run `deno task guards` after the last merge of `main`, before review.

**In `spy4x/seed`, CI runs the full check.** Nobody runs `deno task check` or a `FULL_CHECK=1` push
on a workstation here, a lead's check before review included: GitHub's `check` job runs every unit
test a pull request can affect, and a red one blocks the merge. Run the tests of what you changed,
the guards, format, lint and types. A product built on Seed without that job keeps the full check.

To try a `ts-libs` or `preact-components` commit locally or in CI, follow
[Trying a library change before its release](docs/development.md#trying-a-library-change-before-its-release).

## Three layers of UI

Every piece of UI has one home:

| Layer               | Home                                                                | Examples                                                       |
| ------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------- |
| Generic primitives  | `spy4x/preact-components` (JSR)                                     | `Button`, `Field`, `Card`, `EnhancedForm`, `AuthForm`, `Shell` |
| Product screens     | `libs/ui` (workspace member, alias `@ui/`)                          | `AuthScreen`, `ProfileScreen`, `AppFrame`, `PublicFrame`       |
| State and transport | the SPA (`apps/spa/src/views`) and the admin app (`apps/admin/src`) | stores, `fetch`, WebSocket, the router                         |

Anything a future product could use goes to preact-components first. `libs/ui` keeps only what
names this template's features. An app's view is wiring: it holds state, calls the API and passes
both to a screen.

The three apps have different jobs. The SPA (`apps/spa`) is the product: everything a signed-in
person does happens there. The admin app (`apps/admin`) is the operator area, on a host of its own.
The MPA (`apps/mpa`, Preact on `@spy4x/preact-server`, built with Vite) is the product's public website: the home page, pricing, the legal pages
and the newsletter. It has no session, links to the SPA for sign-in and sign-up, and renders no
`libs/ui` screen except the newsletter's (`subscribe-screen.tsx`).

**The MPA's pages work without JavaScript.** Every page is rendered on the server, and every action
is a real `<form method="post" action="…">` or `<a href="…">`. The newsletter screens keep that
rule because the MPA renders them; their form actions are listed in `FORM_ACTIONS`
(`libs/ui/shell/progressive.tsx`).

Every `libs/ui` component follows this contract. A part marked **open** is not met yet; its issue
says what is missing. Do not copy the gap into a new screen.

- **For the SPA, and allowed to rely on JavaScript.** Menus, dialogs and disclosures are fine; a
  screen need not render every form open. The exception is the newsletter screens above.
- **Pure.** Props in, callbacks out. No store, no `fetch`, no router, no `window`, `document` or
  `location` at render, no import from an app. Links take an optional `navigate` port instead of a
  router. `tests/ui-boundary.test.ts` walks `libs/ui` and runs preact-components' rule
  (`@spy4x/preact-system/boundary`) over every module, with this repository's app aliases.
- **Built on preact-components' forms.** A form here is `ScreenForm` (`libs/ui/shell/progressive.tsx`):
  `EnhancedForm` with its status taken from the screen's `pending` prop, so a pending form is
  disabled and refuses a second submit. A form takes its submit over with `onSubmit`; only the
  newsletter's pass `action` too. A screen whose whole form the library already has draws that
  instead: the sign-in screens (`AuthScreen`, `AdminSignInScreen`) use preact-system's `AuthForm`,
  and the billing screens use `PlanCard`'s and `PricingTable`'s forms and a `<form>`, each inside a
  `<fieldset>` that `pending` disables, whose submits the app takes over with `onChoose` and
  `onManage`. Any other form is `ScreenForm`.
- **One page header.** Every signed-in page starts with `PageHeader` (from `@spy4x/preact-ui/page-header`):
  the title, the primary action and one "More actions" menu. Do not draw a second one.
- **Laid out by the rules in [docs/design/ui-layout.md](docs/design/ui-layout.md):** one primary
  action per screen, rare actions in a menu or dialog, destructive ones confirmed, mobile first.
- **State comes in as props:** `value`, `errors`, `pending`, `items`, `cursor`. Error and pending
  display is part of the component, so every screen shows the same messages.
- **Accessible by construction.** Every control has a label. Error text is tied to its field with
  `aria-describedby`. Focus moves to the first error, and to the next control after a step change.
  A message the API ties to no field stays under its form.
- **`data-e2e` hooks stay**, so the e2e page objects keep working.
- **Tested.** Each screen has an interaction test that types, submits through its callback and
  checks where focus goes, in a happy-dom page (`libs/ui/*/*.test.tsx`, such as
  `interactions.test.tsx` and `notes.test.tsx`). The newsletter screens also have a server-render
  test that finds a working form or link for every action (`libs/ui/shell/screens.test.tsx`). Test a
  dialog's hotkey from inside the dialog: happy-dom does not match `dialog:modal`, so a test from
  outside can pass while a browser behaves differently.

## Agent skills

Common jobs have a skill in `.claude/skills/<name>/SKILL.md`: `add-aggregate`, `add-admin-module`,
`take-seed-updates` and `deploy`. An agent whose tool does not load that folder reads the matching
one as plain Markdown before the job.

## Adding a feature

A new product aggregate copies the notes aggregate, file by file:
[docs/aggregates.md](docs/aggregates.md) lists every file in order. Do not invent a second shape.
Every id is a UUID version 7; a secret is the owner's decision: [docs/ids.md](docs/ids.md).

## Built for agents and people

Seed is built for agents to run and people to read: [docs/ai-first.md](docs/ai-first.md) defines
it. A part marked **open** is not met yet; its issue says what is missing.

- **A failure says what to do.** An API error carries a code, one sentence and, over REST, the
  request id ([docs/api-errors.md](docs/api-errors.md)), and a log line carries the request id. A
  test that guards a repository rule follows the global `tests` skill, "Writing a check".
  `tests/console-calls.test.ts` refuses `console` in server code.
  [Find a failing request](docs/find-a-failing-request.md) goes from the id to the log lines.
- **An agent goes through a person's door.** An action an agent takes on the running product is an
  API call with a scoped token that runs the same permission checks and writes the same audit row
  as the admin app, naming the token. Never a database shortcut or a token above its creator's
  role. A person's assistant reaches the notes the same way, over MCP with a personal token
  or the person's approval ([docs/mcp.md](docs/mcp.md)). An operator makes an operator token for an agent
  ([docs/operator-access.md](docs/operator-access.md#operator-tokens)), which the agent uses on the
  operator MCP server ([Connect an agent](docs/operator-mcp.md)). A write token
  can retry a failed job and send a password reset to a lower-role account.
- **User text is data.** Text a person wrote reaches an agent marked as user content, and no
  secret (a password hash, a token, an env value) reaches it at all, so a note cannot steer an
  agent. Both MCP servers mark it so: note text on the person's own, names and addresses on
  the operator one.
- **Files small enough to read whole.** No source file is over 800 lines outside an `i18n/`
  folder, and no change adds a test file over it: `tests/file-size.test.ts` holds both against
  `tests/large-files.txt`, the files already over it, and a change that splits one removes its
  line. Never add a line there.

## The admin panel stays in sync

Every feature of the product's apps (the SPA, the mobile and desktop apps, and any app added later)
has a counterpart in the admin panel, the operator area: the admin app (`apps/admin`) on its own
host (`ADMIN_DOMAIN`). A change that adds or modifies a feature in one of those apps adds or
modifies its admin counterpart in the same PR, so the two never drift apart.

The Android app (`apps/android`, [docs/android.md](docs/android.md)) and the iOS app (`apps/ios`,
[docs/ios.md](docs/ios.md)) open the hosted SPA, so a feature of the SPA is a feature of both apps
with the same admin counterpart.

**Open:** the desktop app ([#203](https://github.com/spy4x/seed/issues/203)) is not built yet.

## The public website stays in sync

The public website (`apps/mpa`, seedsaas.com) describes the product's features: the home page's
feature cards, `/features`, `/pricing` and `/compare`, and the components they render
(`apps/mpa/components/`). A change that adds, modifies or removes a feature updates every page that
names it in the same PR, so the site never lists a feature the product lacks and never leaves out
one it has.

The website's search index (`apps/mpa/search.ts`) is built from the pages in `SITE_PAGES`
(`apps/mpa/pages.ts`), the sections of the pages in `SECTION_PAGES`, and the extra words in
`SEARCH_ALIASES`. A new public page goes into `SITE_PAGES`; a page whose sections should be found
goes into `SECTION_PAGES`. `apps/mpa/search.test.ts` fails when a page of `SITE_PAGES` has no
entry, when a heading with an id on a page of `SECTION_PAGES` has none, or when an alias names an
entry that does not exist.

`deno task lighthouse` (CI step `lighthouse`) measures the website against the Lighthouse budget
in the global `design` skill. The pages it measures are listed in
`apps/mpa/lighthouse/lighthouserc.json`; a pull request measures only those in
`apps/mpa/lighthouse/quick.ts`.

## The public demo

The template's server runs a public demo of the product and its admin panel with fake data,
sample data for every new account and a nightly wipe, turned on by `DEMO_MODE=true`:
[docs/demo.md](docs/demo.md).
A change that adds, edits or removes a table, a column or anything else in the database structure
updates the demo's wipe and seed in the same PR, as that doc's "When the database changes" says,
so the demo keeps working and shows the new feature.

## Blog

A product writes its posts in the admin app, or keeps them as Markdown files in its repository
([docs/blog.md](docs/blog.md#posts-kept-as-files)). How to write a post: the shared `blog-post`
skill.

## Handoff

[docs/handoff.md](docs/handoff.md) holds the map of the repository, the decisions already made and
the traps in this codebase. Read its "Traps in this codebase" before changing the API or the tests.

## Products built on Seed

A product starts as a copy of Seed and keeps taking Seed's later changes as a patch:
[docs/products.md](docs/products.md) says how. Keep that recipe working: a change to it, or to
what a product must record, updates that doc in the same PR.
