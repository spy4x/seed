# Deploy to a server

From a fresh Ubuntu server to a healthy deployment with HTTPS and a tested backup, in order.

If your product publishes Docker images, see
[Run from the published images](#run-from-the-published-images).

**To deploy from source you need:**

- An Ubuntu server you can reach over SSH as root, and a domain whose DNS you control.
- A checkout of your product on your machine, with Deno installed.

The examples use `deploy@192.0.2.10` for the server and `app.example.com` for the product's host.

## Run from the published images

Use this route on a server with Docker Compose and Traefik. The stack publishes no host ports.
Traefik must be on the external Docker network `proxy`, with the `web` and `websecure` entry
points and a certificate resolver called `myresolver`. If the names differ, set `PROXY_NETWORK`
and `TRAEFIK_CERT_RESOLVER` in `.env`. The API trusts the proxy by name. If the container
isn't named `traefik`, [give it that network alias](several-projects.md#the-proxy-network).
Point the app's DNS at that server.

1. From the release tag, download [compose.images.yml](../infra/compose/compose.images.yml)
   as `compose.yml` and [images.env.example](../infra/envs/images.env.example) as `.env` into
   an empty directory. Run `chmod 600 .env`.
2. Set a unique lowercase `PROJECT`, the publisher's Docker Hub `IMAGE_PREFIX` (without
   `docker.io/`), the exact release `TAG`, your `DOMAIN` and `DEV_EMAIL`. Generate a separate
   value with `openssl rand -hex 32` for each of `DB_PASS`, `KV_PASSWORD`, `AUTH_COOKIE_SECRET`
   and `AUTH_PEPPER`. Fill in all five `SMTP_*` settings so new users receive their sign-up codes.
   Set up [mail authentication](#mail-authentication) for the sender's domain.
3. Optionally set `COMPOSE_PROFILES=mpa,admin` for the website and operator area, or name just
   one. Give each enabled app a separate host (`MPA_DOMAIN` or `ADMIN_DOMAIN`) and DNS record.
4. Run `docker compose up -d`. The `migrate` service creates the Web Push keys once and applies
   pending database migrations. The API and worker start only after it exits successfully. If it
   fails, check `docker compose logs migrate`. Visit your app over HTTPS and sign up.
5. Once you have your first account, set [`SIGN_UP=invite`](#who-may-sign-up) in `.env` to
   require invitations and disable guest accounts. To keep sign-up open but disable guests,
   set `GUEST_MODE=false` instead. Run `docker compose up -d` again to apply the change.

Keep `PROJECT` stable and back up `.env` and the `postgres` and `vapid` named volumes. Changing
`TAG` and running `docker compose up -d` again reuses those volumes. Take the new release's
`compose.images.yml` with its `TAG`, because a release can add a route or a setting.
Postgres is limited to 2 GB of memory and can keep about 4 GB of write-ahead log on disk under
heavy writes.

This stack leaves out billing, file storage, Google and GitHub sign-in, Turnstile, analytics
and the monitoring and backup services. The remaining instructions cover a deployment from source.

Before your first deploy from source, follow the [product checklist](start-a-product.md).
Replace Seed's branding, site content and MCP server name before you set up the server.

## The server

1. Run `getent passwd 1000` as root. If it names a user (often `ubuntu`), deploy as that user:
   use its name for `deploy` from here on.
2. As root, install Docker with its Compose plugin, rsync and unzip, and let only SSH, 80 and 443
   answer from outside ([The firewall](#the-firewall) says why). Do it before step 3, which turns
   off root logins, because the deploy user has no `sudo`:

   ```sh
   curl -fsSL https://get.docker.com | sh
   apt-get install -y rsync unzip util-linux
   ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable
   ```

3. Make the deploy user with uid 1000, give it root's SSH keys, let it run Docker, and turn off
   password and root logins. Pasting this block twice gives the same result as pasting it once:

   ```sh
   { id deploy >/dev/null 2>&1 || adduser --uid 1000 --disabled-password --gecos '' deploy; } &&
   { [ "$(id -u deploy)" = 1000 ] ||
       { echo "deploy has uid $(id -u deploy), expected 1000" >&2; false; }; } &&
   runuser -u deploy -- sh -c '
     set -e
     umask 077
     mkdir -p "$HOME/.ssh"
     cd "$HOME/.ssh"
     chmod 700 .
     touch authorized_keys
     chmod 600 authorized_keys
     last=$(tail -c1 authorized_keys)
     [ -z "$last" ] || echo >> authorized_keys
     { grep -vxFf authorized_keys || [ $? -eq 1 ]; } >> authorized_keys
   ' < ~/.ssh/authorized_keys &&
   usermod -aG docker deploy &&
   printf 'PasswordAuthentication no\nPermitRootLogin no\n' \
     > /etc/ssh/sshd_config.d/01-deploy.conf &&
   systemctl reload ssh &&
   sshd -T | grep -E '^(passwordauthentication|permitrootlogin) '
   ```

4. Check that the last command printed `no` twice.
5. From your machine, check that `ssh deploy@192.0.2.10` works before you close the root session.
   From here on, every step runs as `deploy`.
6. As `deploy`, install Deno. `-y` adds it to the `PATH` of your next SSH session; without it, an
   install run without a terminal leaves it off:

   ```sh
   curl -fsSL https://deno.land/install.sh | sh -s -- -y
   ```

The containers run as uid 1000 and read the web push keys, which only their owner may read. That is
why the deploy user needs that uid. The SSH file's name sorts first because SSH keeps the first
value it reads, and a provider's own file may turn passwords back on. Membership of the `docker`
group is as good as root, so keep the deploy user's key as safe as root's.

## The firewall

Only SSH, 80 and 443 may answer from outside: `ufw` in step 2 of [The server](#the-server) allows
just those.

Docker opens the ports it publishes past `ufw`. Postgres, Valkey and Grafana stay private because
they are published on `127.0.0.1` only: never change `DB_HOST_PORT`, `KV_HOST_PORT` or
`GRAFANA_HOST_PORT` to `0.0.0.0`. The provider's firewall outside the server, such as a Hetzner
Cloud Firewall, is the safer place for this rule, since Docker cannot open it. Image versions:
[Deploy reference](deploy-reference.md).

After the first deploy, `ss -tln` must list no address but `127.0.0.1` and `[::1]` for
every port other than 22, 80 and 443.

## DNS

Create an `A` record, and an `AAAA` record for IPv6, pointing at the server for every host:

| Host                             | When                                     |
| -------------------------------- | ---------------------------------------- |
| `DOMAIN`                         | Always: the SPA, the API and file store. |
| `MPA_DOMAIN`                     | With the `mpa` profile.                  |
| `ADMIN_DOMAIN`                   | With the `admin` profile.                |
| each host in `MPA_REDIRECT_RULE` | When the rule is set.                    |

Let's Encrypt checks each host over port 80, so the records must resolve before the first deploy.
`dig +short app.example.com` must answer `192.0.2.10`.

### Mail authentication

For mail from `example.com`, use your SMTP provider's DNS values:

- **SPF.** Authorize the provider in the one SPF TXT record at the envelope sender's domain
  (Return-Path), for example `v=spf1 include:spf.example.net -all`. Keep any other senders you use.
- **DKIM.** Enable signing and publish the provider's TXT or CNAME record at its selector,
  for example `s1._domainkey.example.com`.
- **DMARC.** Start with a TXT record at `_dmarc.example.com` containing
  `v=DMARC1; p=none; rua=mailto:dmarc@example.com`. Use a mailbox you monitor. Send a test
  message and check that SPF or DKIM passes with a domain aligned with the visible From address.

If neither `example.com` nor any subdomain sends mail, publish TXT records
`v=spf1 -all` at `example.com` and `v=DMARC1; p=reject` at `_dmarc.example.com` instead.

## The env file

**Existing installation:** Reuse the product's key and local `infra/envs/.env.prod`, including
all its secrets. If the file is missing, restore the original key in a fresh checkout of the
product and run `deno task env:decrypt` there. It overwrites every matching plaintext env file.
Skip the new product steps below.

**New product only:**

1. On your machine, remove only the [encrypted files inherited from Seed](development.md#env-files).
   Copy the example:

   ```sh
   cp infra/envs/.env.example infra/envs/.env.prod
   ```

2. Set the values below. [Settings](settings.md) describes every variable.

   | Variable                               | Value                                                               |
   | -------------------------------------- | ------------------------------------------------------------------- |
   | `ENV`                                  | `prod`                                                              |
   | `PROJECT`                              | Your product's name, lowercase.                                     |
   | `DB_NAME`                              | `app`. Not the development name, or `db:reset` refuses to run.      |
   | `DOMAIN`, `MPA_DOMAIN`, `ADMIN_DOMAIN` | The hosts from the DNS step.                                        |
   | `TRAEFIK_ACME_EMAIL`                   | A real contact address for the Let's Encrypt account.               |
   | `DEV_EMAIL`                            | Your product's contact address for web push.                        |
   | `ALERT_NTFY_URL`                       | Optional ntfy URL for `monitoring`. Empty sends alerts nowhere.     |
   | `SSH_TO_SERVER`                        | `deploy@192.0.2.10`                                                 |
   | `PATH_ON_SERVER`                       | The app's directory on the server.                                  |
   | `PROXY_HTTPS_HOST_PORT`                | `443`                                                               |
   | `PROXY_HTTP_HOST_PORT`                 | `80`                                                                |
   | `COMPOSE_PROFILES`                     | Add `mpa` and `admin` when you use them: [The three apps](apps.md). |
   | `SPA_CPU_LIMIT`, `SPA_MEM_LIMIT`       | `1` and `512M`: the example's `4` fails below 4 CPUs.               |

   The proxy listens on `127.0.0.1` unless you set the two ports, because in development it serves
   routes that make anyone an administrator. `443` and `80` publish on every IPv4 and IPv6 address;
   `0.0.0.0:443` would leave IPv6 visitors out. The deploy refuses a loopback or missing proxy port.

3. Leave `backup` out of `COMPOSE_PROFILES` for now: you set it up after the first deploy.
4. Give every secret a value of its own:

   | Secrets                                                                                     | Command                         |
   | ------------------------------------------------------------------------------------------- | ------------------------------- |
   | `DB_PASS`, `AUTH_COOKIE_SECRET`, `AUTH_PEPPER`, `S3_SECRET_ACCESS_KEY`, `GARAGE_RPC_SECRET` | `openssl rand -hex 32`          |
   | `KV_PASSWORD`, `GRAFANA_PASS`                                                               | `openssl rand -hex 24`          |
   | `S3_ACCESS_KEY_ID`                                                                          | `GK` and `openssl rand -hex 12` |

5. Run `deno task env:keygen` once for the product. Back up the key in a password manager,
   then encrypt the file:

   ```sh
   deno task env:encrypt
   ```

   Commit only `infra/envs/.env.prod.age` for production. Never commit the plaintext or the key.

Set up mail ([Mail](settings.md#mail)) before anyone signs up. A password sign-up, a sign-in code,
a password reset and an address change all wait for a code mailed to the address, so without mail
only guest accounts, Google and GitHub sign-in once you set them up
([Sign in with Google and GitHub](sign-in-providers.md)), and an operator made with
`operator:create` ([Operator access](operator-access.md)) get in. A password sign-up is then
refused, and the page says that codes can't be sent right now. Billing and the rest are
optional. The deploy refuses a file that does not set `ENV=prod`,
or that keeps a secret from the example, sets Grafana's built-in password (`GRAFANA_PASS=admin`) or
leaves a secret empty, and names each. It also refuses `MPA_DOMAIN` without the `mpa` profile in
`COMPOSE_PROFILES`, the `mpa` profile without `MPA_DOMAIN`, and the `admin` profile without
`ADMIN_DOMAIN` (it warns when `ADMIN_DOMAIN` is set without `admin`). Once the stack is healthy,
it stops and removes running containers whose profile was removed.

The file stays on your machine. Every deploy copies it to `infra/envs/.env` on the server and
replaces what is there, so edit it here, never on the server. It holds the only copy of the secrets
and the file store's key, and the backup does not hold it ([env files](development.md#env-files)).

## Who may sign up

Anyone may make an account by default. To let in only people a member invited, set:

```sh
SIGN_UP=invite
```

Then every way of making an account asks for an invitation to a group: a password sign-up, a
sign-in code to an address with no account, and a first Google or GitHub sign-in. An invitation
tied to an address admits only that address; a link invitation admits anyone who has the link.
Without one, the API answers 403 with the reason `SIGN_UP_CLOSED`, and no account is made. People
who already have an account sign in as before. Guest accounts are off, as with `GUEST_MODE=false`.
The operator command and the demo seed still make accounts.

Signing up uses the invitation up, as accepting it does: the new person joins its group, and a
one-use invitation admits one account only. An invitation that is used up, revoked or expired, or
whose group is full, makes no account and answers `SIGN_UP_CLOSED`.

An open server normally ignores the invitation at sign-up: the new person accepts it on its page
afterwards. While billing is on and [the free plan allows nothing](billing-plans.md), signing up
from an invitation link accepts it, with no second press, and the person lands in its group with no
"Personal" group of their own. An invitation that is refused there never stops the sign-up: the
person gets their own group instead. With `SIGN_UP=invite` under such a plan, the new person gets
no "Personal" group either.

Compose passes the same value to the SPA as `SPA_SIGN_UP`, so you set it once. With `invite` the
sign-in page drops "Create an account" and says sign-up is by invitation, and the sign-up page
shows that line and the way to sign in instead of a form. A signed-out person who opens an
invitation link lands on the sign-up page with the invitation in `next`: there the form and the
provider buttons stay, and every way of signing up sends the invitation's token. The new account
then opens the app with the invitation's group selected.

The website gets the same value. With `invite` it links to no sign-up page: a button that asked for
an account says "Sign in" instead. Its "try" links go too, unless `DEMO_ORIGIN` names a
[demo on its own host](demo.md#a-demo-on-its-own-host).

Any value other than `open` or `invite` stops the API at start-up with a message naming `SIGN_UP`.

To confirm which mode a running server has, open the admin app's System page: its "API build"
card shows "Sign-up" as "Open to anyone" or "By invitation only".

## The first deploy

1. Create the app's directory on the server:

   ```sh
   ssh deploy@192.0.2.10 mkdir -p <PATH_ON_SERVER>
   ```

2. Deploy from your machine:

   ```sh
   deno task deploy
   ```

3. Start the shared proxy, once per server, in the app's directory on the server:

   ```sh
   ssh deploy@192.0.2.10
   cd <PATH_ON_SERVER> && deno task proxy:start
   ```

Every deploy applies pending migrations before the API and the worker start, and a failed migration
fails the deploy. `deno task compose logs migrate` on the server shows what it did. The deploy also
creates the web push keys when they are missing.

Deploys to the same app directory run one at a time across machines, including CI. Use the same
deploy account, directory and current deploy script everywhere. The Linux server needs `flock`
from `util-linux`, access to `/proc` and a writable parent directory. Leave the sibling files
`<PATH_ON_SERVER>.deploy.lock` and `<PATH_ON_SERVER>.step.lock` in place.

Each lock waits up to 30 minutes. After the local lock, an SSH session holds the server lock
from before staging through image cleanup. If the client dies, the session releases its lock
when it detects the disconnect. A surviving remote command holds the step lock until it exits.
Check server state before retrying an interrupted deploy. The locks do not undo changes, enforce
commit order or cover old deploy scripts. Of the manual commands, only `deno task db:upgrade`
takes both server locks. Set `PATH_ON_SERVER` to the actual app directory. A symlink in place
of that directory puts the deploy locks beside the link and the upgrade locks beside its target.

The proxy asks Let's Encrypt for each host's certificate as soon as it starts. When a host still
shows a self-signed certificate after a few minutes, see [HTTPS certificates](certificates.md).

## Check it

1. On the server, list the containers. Each must be running, and healthy where it has a check:

   ```sh
   deno task compose ps
   ```

2. From your machine, check the redirect:

   ```sh
   curl -sI http://app.example.com
   ```

3. Check the API's health. It must print `"status":"ok"` and `200`, without `-k`, which proves the
   certificate:

   ```sh
   curl -sS -w '\n%{http_code}\n' https://app.example.com/api/health
   ```

`"down"` with 503 means the API cannot reach the database. `"degraded"` with 200 means the cache or
the file store is down; its `checks` entry is `false`.

## Get outage alerts

From another server, monitor `https://app.example.com/api/health` every minute. Alert on a
timeout, a response other than HTTP 200 or a TLS certificate with fewer than 14 days left.
Check the certificate's end date even when the site answers. Let's Encrypt no longer sends
expiry emails, and a server that loses power cannot send its own alerts.

For [bundled monitoring](stack.md#alerts), keep `monitoring` in `COMPOSE_PROFILES`. Set
`ALERT_NTFY_URL` to your ntfy server's base URL and `ALERT_NTFY_TOPIC` to a private topic
you subscribe to. Set `ALERT_NTFY_TOKEN` to a token that can publish there. Deploy the updated
env file, then send a test through Alertmanager on the server:

```sh
deno task compose exec -T alertmanager amtool --alertmanager.url=http://127.0.0.1:9093 \
  alert add DeliveryTest --annotation='summary="Deployment alert test"'
```

Allow a minute for delivery. Confirm you receive the test on your device.

## Next

- [Give operators access](operator-access.md): the first operator, then sign in at `ADMIN_DOMAIN`.
- [Backups](backups.md): set them up, then rehearse a restore.
- [Deploy an update](deploy-updates.md)
