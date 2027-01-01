# Search insights

This page says what Seed keeps about what people search for in the app's palette (Ctrl+K), what it
throws away, and how to turn it off. It lets an operator see the top searches, the ones that find
nothing and whether people pick the first result.

**Built so far:** the server side (the table, the route, the switch and the retention), the
palette sender in the SPA ([#2064](https://github.com/spy4x/seed/issues/2064)), and the admin
**Search insights** page (`/search`, `GET /api/admin/search-insights?days=7|30|90`,
[#2065](https://github.com/spy4x/seed/issues/2065)).

## What is stored

One row per day and folded query in `search_counts`: how many sessions searched it, how many found
nothing, how many picked a row, and the picks at position 1, 2, 3 and 4 or more. A folded query is
lower case, without accents, with whitespace collapsed and cut to 64 characters.

No user id, group id, address or other text is stored, so no count links back to the person who
searched. The query itself is free text and can still hold a name someone searched for. A data
export and an account deletion need nothing for them.

## What is dropped

`POST /api/search-events` takes one event per palette session from a signed-in person
(`{ query, results, chosenPosition?, chosenKind?, correction? }`). It answers 204 without storing
the event when the folded query:

- has fewer than 3 characters;
- looks like an e-mail address (an `@` with text on both sides);
- looks like a phone number (only digits, `+`, `-`, `(`, `)`, `.` and spaces, with 7 digits or
  more);
- holds six digits or more in a row.

A person may send 30 events a minute; the rest answer 204 and are not counted, since the palette
must never show an error for analytics. A body that is not an event, or whose query is over 256
characters, answers 400.

## Turn it off

A product that holds private data sets `SEARCH_INSIGHTS=false` in the env file
([Settings](settings.md)). `POST /api/search-events` is then not mounted and answers 404, while
`GET /api/admin/search-insights` stays mounted and answers `{ state: "off" }`, and compose passes
`SPA_SEARCH_INSIGHTS` so the SPA stops sending events too. Anything else, unset included, keeps it
on.

## Retention

The worker's nightly cleanup deletes rows older than 90 days (`SEARCH_COUNT_RETENTION_DAYS`),
whether or not the switch is on.
