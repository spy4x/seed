# Data export reference

> Also on the website: [seedsaas.com/docs/data-export-reference](https://seedsaas.com/docs/data-export-reference).

This page lists the routes of a person's data export, to look up. What the export holds and how it
expires is in [A person's data export](data-export.md).

## Routes

Mounted at `/api/account/data-export`. Only a signed-in session with its second factor reaches
them, and each reads the session's own person: there is no id to change.

| Route                                  | What it answers                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /api/account/data-export`         | `{ export }`: the newest export, or `null`.                                                      |
| `POST /api/account/data-export`        | 201 `{ export }` for a new one. A second within 24 hours: 429 `TOO_SOON` with `Retry-After`.     |
| `GET /api/account/data-export/download` | 303 to a signed URL of the newest ready file, valid for five minutes. 404 when none is ready.    |

- The download answers 403 unless `Sec-Fetch-Site` is `same-origin`, so only the app's own page
  starts it. It sends `Cache-Control: no-store`.
- With `FILES=false`, `POST` and `GET .../download` answer 409 `conflict` with reason `FILES_OFF`.

## Idempotency

| Part                | Key                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------- |
| Request             | The `users` row is locked first, so two requests at once make one `data_exports` row.    |
| Build, mail, expiry | Each job's `aboutId` is the export's id (`libs/server/auth/data-export.ts`).             |
| A retried build job | Finds the row already ready and does nothing (`libs/server/jobs/data-export.ts`).        |

## Next

- [A person's data export](data-export.md): what happens, what the ZIP holds, how to add a table.
- [API errors](api-errors.md): the body of the 429 and 409 answers.
