---
name: add-aggregate
description: Add a new kind of thing the product keeps (an aggregate, such as tasks or invoices), or a field to an existing one, by copying how notes are built. Use for "add tasks to the product", "add a new entity or table with its screens and API", "add a due date to notes".
---

# Add an aggregate or a field

## Read first

[docs/aggregates.md](../../../docs/aggregates.md), "The rules every aggregate follows".

## Order of work

1. A new aggregate follows "The files, in order" of that guide, copying notes file by file. Do not
   invent a second shape.
2. Only a new field on an existing aggregate follows "Add a field to an existing aggregate" instead.
3. For offline use, relations, delete and restore, export or settings, open the page that "More for
   an aggregate" names.

## Easy to miss

- The database changes in a new migration. Never edit a migration that is already on `main`.
- The admin counterpart goes in the same pull request. See "The admin panel stays in sync" in
  [AGENTS.md](../../../AGENTS.md) and the `add-admin-module` skill.
- The demo's wipe and seed change with the database. See "The public demo" in
  [AGENTS.md](../../../AGENTS.md).
- The public website's pages that name features change too. See "The public website stays in sync"
  in [AGENTS.md](../../../AGENTS.md).
- Something new stored about a person updates the privacy page.

## Done when

`deno task check` passes, and the screen's browser spec passes under `deno task e2e:local`.
