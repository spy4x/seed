# Give operators access

How to make the first administrator of the admin app, give people roles, and open Grafana.

**You need** a deployed server with the `admin` profile on
([Deploy the admin app](apps.md#deploy-the-admin-app)).

## The first operator

1. On the server, replace `seller@example.com` with your address. From a source checkout
   in `PATH_ON_SERVER`, run:

   ```sh
   deno task compose exec worker deno task operator:create seller@example.com
   ```

   If you installed the published images, run this from the directory with `compose.yml` and `.env`:

   ```sh
   docker compose exec worker deno task operator:create seller@example.com
   ```

   Both commands run the task inside the worker, where it has the database settings and
   the API's `AUTH_PEPPER`.

2. Type the password twice. It is 8 to 50 characters, and nothing you type is shown.
3. Sign in at `ADMIN_DOMAIN` with the address and that password.

The command makes the person an administrator. When nobody signs in with the address, it creates
the account with its address proven. It needs no mail, so it works for a product without mail or
without sign-up.

When somebody already signs in with the address, it makes them an administrator and proves their
address; their password stays. So if a run stops halfway, run it again to finish it. Running it
again after that changes nothing. Each role change writes an audit row on the person naming
`cli:operator-create`.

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

An administrator is made only by `operator:create`, by `user:role <address> administrator`, by the
development seed, or on the public demo by `DEMO_ADMIN_PASSWORD` ([The public demo](demo.md)).

## Open a read-only view

On a person's page in the admin app, open **More actions**, choose **View as this person** and
confirm. The app opens in a new tab as that person, read-only. It replaces the account signed in to
the app in this browser; the admin panel stays signed in. If the browser blocks the new tab, the
dialog says so and asks the API for nothing: allow pop-ups for the admin site, then try again.

Only a person with the viewer role who is not blocked can be viewed, and the public demo account can
view nobody. The menu then shows the entry disabled with its reason. The entry is there only with
the SPA on and separate admin and app hostnames.

The button sends `POST /api/admin/users/:id/view-as`, which answers `{ url }`. Treat the link as a
secret. It works once, for less than 60 seconds.

The API takes the link only from the admin app, in a top-level tab. The admin app's pages send no
referrer, so the button follows the link through an anchor whose `referrerPolicy` is `origin`, which
sends the admin origin alone, and then cuts the new tab's tie to the admin page. A pasted link, an
iframe or a link from another site cannot switch the browser's account.

The app's `GET /api/auth/view-as?code=…` replaces the app cookies and redirects to `/`.
Every tab on that host shares the new session. The admin session stays separate. The view lasts
30 minutes or until sign-out, and the person's audit trail records its start and end.

While the view lasts, every signed-in page shows a banner that names the person and the operator
(the operator's id when they have no name). **Leave view** in the banner, and **Sign out** in the
account menu and the command palette, end the view, clear the person's data from the open page and
open the sign-in page. The browser keeps the ids of recent palette picks and the last language used.
If leaving fails, the view stays open, says so and can be left again. The app refuses every change
in a view and says why. The group the operator picks stays in the open page: it is not saved to the
person's account or the browser, and a reload forgets it.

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
`ROLE_TOO_HIGH`), and `DELETE /api/admin/operator-tokens/:id`. In the admin app, open "API tokens
and apps", then "More actions" → "Operator tokens" (`/api-tokens/operator`). It lists the live
tokens and revokes one after a confirmation, and its "New token" page (`/api-tokens/operator/new`)
offers only the roles up to your own and shows the secret once.

### Connect an agent

[Operate the product with an agent](operator-mcp.md) connects one to the operator MCP server with an
operator token, lists its tools and walks through common problems.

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
