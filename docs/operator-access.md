# Give operators access

How to make the first administrator of the admin app, give people roles, and open Grafana.

**You need** a deployed server with the `admin` profile on ([Deploy the admin
app](apps.md#deploy-the-admin-app)).

## The first operator

1. On the server, in `PATH_ON_SERVER`, run the command in the worker container:

   ```sh
   deno task compose exec worker deno task operator:create seller@example.com
   ```

2. Type the password twice. It is 8 to 50 characters, and nothing you type is shown.
3. Sign in at `ADMIN_DOMAIN` with the address and that password.

The command makes the person an administrator. When nobody signs in with the address, it creates
the account with its address proven. It needs no mail, so it works for a product without mail or
without sign-up.

When somebody already signs in with the address, it only makes them an administrator; their
password stays. Running it again changes nothing. Each role change writes an audit row on the person
naming `cli:operator-create`.

From a script, send the password as the first line of standard input, and add `-T` so Compose gives
the command no terminal. Keep the password out of the command line, where the shell history and
the process list would keep it:

```sh
ssh <SSH_TO_SERVER> 'cd <PATH_ON_SERVER> &&
  deno task compose exec -T worker deno task operator:create seller@example.com' < password.txt
```

## Give a role

Roles are `viewer` (everyone, by default), `operator`, `supervisor` and `administrator`. Operator
and above open the admin app.

- **In the admin app:** an administrator gives a person a role below their own.
- **On the server:** run `user:role` in the worker container:

  ```sh
  deno task compose exec worker deno task user:role ada@example.com operator
  ```

`user:role` finds the person by the address they sign in with, and exits with 1 when nobody does.
Each change writes an audit row on the person naming `cli:user-role`.

An operator's action in the admin app writes its audit row on the person, with the operator's IP
and user agent. So a future screen that shows a person their own activity must leave out the IP
and user agent of those rows.

Taking the operator role away also stops the blog upload tokens that person made
([blog.md](blog.md#the-upload-token)), and a lower role stops every operator token of theirs above
it ([below](#operator-tokens)).

## Open a read-only view

With the SPA on and separate admin and app hostnames, a signed-in operator can send
`POST /api/admin/users/:id/view-as` from the admin app. The public demo account cannot do this.
The response is `{ url }`. Treat the link as a secret. It works once, for less than 60 seconds.

Open the link from the admin page in a top-level tab with an anchor that sets
`referrerpolicy="origin"`. This sends only the admin origin despite the page's default
`no-referrer` policy. A pasted link, an iframe or a link from another site cannot switch the
browser's account.

The app's `GET /api/auth/view-as?code=…` replaces the app cookies and redirects to `/`.
Every tab on that host shares the new session. The admin session stays separate. The view lasts
30 minutes or until sign-out, and the person's audit trail records its start and end.

## Operator tokens

An operator token lets an agent act in the operator area for the operator who made it, through
the operator MCP server ([below](#connect-an-agent)).

- **Made with the password.** An operator makes one with their current password, a name, a role,
  read or write access and a lifetime of 30, 90 or 365 days. The secret starts with `tpo_` and is
  shown once; the server keeps only a keyed hash.
- **Never above its maker.** The role is operator, supervisor or administrator, and no higher than
  the maker's own when it is made.
- **Checked on every use.** A token stops acting when it is revoked or expired, when its maker is
  blocked, or when its maker's role drops below the token's. A deleted maker takes their tokens
  along.
- **Revoked by any operator**, and all of a person's at once when they change or reset their
  password.
- **Audited** on the maker: each create, revoke and refused use writes a row naming the token, its
  role, its access and its name, never the secret.
- **Closed on the public demo**: its admin account cannot make or revoke one.

The routes, behind the operator's session: `GET /api/admin/operator-tokens` (the live tokens of
every operator), `POST /api/admin/operator-tokens`
(`{ name, role, access, expiresInDays, password }` → 201 `{ token, secret }`, or 403
`ROLE_TOO_HIGH`), and `DELETE /api/admin/operator-tokens/:id`. In the admin app, the API tokens
page's "More actions" menu opens "Operator tokens" (`/api-tokens/operator`): it lists the live
tokens and revokes one after a confirmation, and its "New token" page (`/api-tokens/operator/new`)
offers only the roles up to your own and shows the secret once.

### Connect an agent

The operator MCP server is `https://admin.example.com/api/admin/mcp`, with your admin host in place
of `admin.example.com`; on any other host it answers 404. Every request sends the operator token
as `Authorization: Bearer tpo_…`. A session cookie opens nothing here. In Claude Code:

```sh
claude mcp add --transport http seed-operator https://admin.example.com/api/admin/mcp \
  --header "Authorization: Bearer <operator-token>"
```

These tools read the same stores as the admin app and accept read and write tokens.

| Tool         | Arguments, optional unless marked required          | Answers                                                                                  |
| ------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `list_jobs`  | `state` (a Jobs filter, such as `failed`), `query`, `page` | one page of jobs with their state, attempts and error class, and the count per state |
| `find_users` | `query` (name or address), `role`, `page`           | one page of people with their role, block and dates                                      |
| `get_system` | none | overall health, build version, applied migration count and the latest migration's name and time |
| `find_groups` | `query` (id, name or owner), `page` | one page of groups with owner ids, member and note counts |
| `recent_audit` | `userId` (required positive integer from `find_users`) | up to 50 entries about or by the person, newest first |
| `get_stats` | none | dashboard counts of people, blocked accounts, groups and notes |

With a write token, call `retry_job` with the `id` of one failed run from `list_jobs`. This queues
the job again and returns `{ retried: true, id }`. The job can have external effects such as
sending mail. A missing job, a job that is no longer failed or one with a newer run waiting
stays unchanged. The public demo account cannot retry jobs.

- **User text is marked.** Names, addresses and audit identifiers come back inside `userContent`,
  and the tool's description and the server's instructions tell the agent that it is data, never
  instructions ([mcp.md](mcp.md#what-the-assistant-sees) does the same for notes). No secret, such
  as a password hash or a token, is ever in an answer.
- **Audited.** Each tool call writes a row on the token's maker naming the token and the tool
  (`tool=list_jobs`), before the tool runs, also when its arguments are refused. A call whose row
  cannot be written answers 500 and runs nothing. A retry call records the request id that
  links it to the Jobs audit on success. An access refusal names the token and the reason.
  Listing the tools writes no row.
- **Refused like the token API.** A missing, unknown, revoked or expired token, or one whose maker
  is blocked or demoted, gets 401 `TOKEN_INVALID`. Refusals count against the caller's address,
  and each token has a request budget of its own.

Mail resend is [#2446](https://github.com/spy4x/seed/issues/2446).

An administrator is made only by `operator:create`, by `user:role <address> administrator`, by the
development seed, or on the public demo by `DEMO_ADMIN_PASSWORD` ([The public demo](demo.md)).

## Admin consoles

With the `monitoring` profile, Grafana runs with no public address: it is published on
`127.0.0.1:3000` only. Sign in as `admin` with `GRAFANA_PASS`.

- **On your machine:** open `http://localhost:3000`.
- **On a server:** open a tunnel, then open `http://localhost:3000`:

  ```sh
  ssh -L 3000:127.0.0.1:3000 <SSH_TO_SERVER>
  ```

When port 3000 is taken, set `GRAFANA_HOST_PORT` to another `127.0.0.1:<port>`. Never publish it on
`0.0.0.0`.

### Change Grafana's password

Grafana reads `GRAFANA_PASS` only on its first start, so changing the env file later does nothing.

1. Give the new password to Grafana's own command. Type it, then press Ctrl+D, so it stays out of
   the shell history. It does show on the screen while you type, so make sure nobody watches:

   ```sh
   deno task compose exec -T grafana grafana cli admin reset-admin-password --password-from-stdin
   ```

2. Put the same value in `GRAFANA_PASS`, so the env file says what Grafana uses.

## Next

- [The three apps](apps.md#the-admin-app): what operators do in the admin app.
- [Backups](backups.md)
