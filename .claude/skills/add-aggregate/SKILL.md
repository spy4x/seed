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
3. A new aggregate also needs every step under "Lifecycle steps" below, in the same pull request.
4. For offline use, relations or settings, open the page that "More for an aggregate" names.

## Lifecycle steps

An aggregate that skips one builds and runs, but its records are lost or left behind.

- **Authors.** Register the table in `libs/server/auth/authored-tables.ts`, or give its reason in
  `NOT_AUTHORED`, as "Database" in
  [docs/aggregates.md](../../../docs/aggregates.md#2-database-libsserverdb) says. Without it, the
  nightly cleanup can delete a guest who has records, and a guest's move or a deleted account does
  not update the rows' sequences for devices.
- **[Delete, restore and purge](../../../docs/aggregate-lifecycle.md#delete-restore-and-purge).** Add
  a `purgeDeleted<Kind>` to the nightly cleanup, so old deleted rows and what hangs off them go for
  good.
- **[Personal data export](../../../docs/aggregate-lifecycle.md#put-it-in-the-persons-data-export).**
  A person's export holds every row they made or that is about them.
- **[Move all data](../../../docs/aggregate-lifecycle.md#register-it-for-move-all-data).** Without it,
  the records stay in the old group and are destroyed when that group is deleted.
- **[Group file](../../../docs/aggregate-lifecycle.md#make-it-exportable).** Without it, the group's
  export and import leave the records out.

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
