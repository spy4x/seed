---
name: add-admin-module
description: Add a section to the admin panel (an admin module), with its rail entry, pages and operator API routes. Use for "add an admin page", "let operators see or manage invoices", or when a new product feature needs its admin counterpart.
---

# Add an admin module

## Read first

[docs/admin-modules.md](../../../docs/admin-modules.md), "The files of a module".

## Order of work

1. Write the files that section lists.
2. Follow "Add a module" in the same guide to register and test it.
3. Before you write a route, read "What the operator gate guarantees" and "What an operator may
   see".

## Easy to miss

- There are two registries, one in the admin app and one in the API. Both list the same ids in the
  same order.
- The new paths go into the `ROUTES` test list, which checks that anyone below operator is refused.
- An operator never sees a note's text or any other aggregate's content. "What an operator may see"
  says what a module may answer.
- Screens take props and call back. See "Three layers of UI" in
  [AGENTS.md](../../../AGENTS.md).

## Done when

`deno task check` passes, and the screen's browser spec passes under `deno task e2e:local`.
