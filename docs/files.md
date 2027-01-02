# The file store

This page sets up where Seed keeps files: the bundled Garage server, or another S3 store such as
Hetzner Object Storage.

Seed keeps files in an S3 store. By default, Compose runs [Garage](https://garagehq.deuxfleurs.fr),
a small S3 server, beside the apps, so a self-hosted product needs no outside service. Moving to
another S3 store is a change of settings.

Browsers upload and download with signed URLs. The API signs, the store checks the signature, and
no file passes through the API. Attachments, profile pictures, data exports and blog videos (in
parts, [blog.md](blog.md#videos)) use it.

The other parts of this guide:

- [Add file uploads to a feature](file-uploads.md): the signed upload, keys and processed images.
- [Attachments and profile pictures](attachments-and-pictures.md): the two features built on it.

## Use the bundled Garage

This is the default.

1. Keep `files` in `COMPOSE_PROFILES` in the env file.
2. Leave `S3_ENDPOINT`, `S3_PUBLIC_ENDPOINT` and `S3_BUCKET` empty.
3. On a new clone, write the key and the secrets:

   ```sh
   deno task init
   ```

4. Start the stack with `deno task dev`, or deploy:

   ```sh
   deno task deploy
   ```

Every start creates the key and the bucket from the env file when they are missing. It changes
nothing when they exist. A deploy refuses the example's values.

**An older env file** written before the file store existed lacks the settings, and the API refuses
to start, naming each missing one. Copy the file store block of `infra/envs/.env.example` into your
env file, then run `deno task init` again.

## Use another S3 store

1. Create a bucket and an access key in the store.
2. Take `files` out of `COMPOSE_PROFILES`.
3. Set the six `S3_*` settings below to the store's values.
4. In the bucket's CORS rules, allow `PUT` and `GET` from `https://<DOMAIN>`. Allow the
   `content-type` header too. The browser now uploads to another origin.
5. Have the store answer with `X-Content-Type-Options: nosniff` where it can.
6. If the store's origin differs from the app's, allow it in the SPA's `img-src` too. Otherwise
   every avatar shows initials.
7. Deploy, or run `deno task compose up -d`. It stops and removes the running `garage` container
   while keeping `.volumes/garage`. To stop it by hand:

   ```sh
   deno task compose --profile '*' rm --stop --force garage
   ```

The store's own backups replace Seed's ([backups.md](backups.md)).

## Without files

A product that keeps no files can run without a store:

1. Take `files` out of `COMPOSE_PROFILES`.
2. Set `FILES=false`.
3. Deploy, or run `deno task compose up -d`. It stops and removes the running `garage` container
   while keeping `.volumes/garage`. To stop it by hand:

   ```sh
   deno task compose --profile '*' rm --stop --force garage
   ```

An empty `S3_ENDPOINT` cannot mean off: Compose fills it with the bundled Garage's address. With
`FILES=false` the API and the worker start without any `S3_*` setting, and `/api/health` leaves the
store out of its checks. Every upload, download and data export answers 409 with the reason
`FILES_OFF` and "Files are not set up on this server.", and the admin app's System page shows the
file store as off.

The apps hide every control that could only fail. Compose passes `FILES` to the SPA as
`SPA_FILES`. So its `/config.json` says `files: false`. The API's `GET /api/admin/modules`
leaves out `files`:

- **The SPA** shows no profile picture row, no "Your data" export row and no link to it on the
  delete card, no Attachments section in the note editor, and no "Change profile picture",
  "Download your data" or "Attach files" command in the palette.
- **The admin app** shows no photo upload on a catalog item and no Files tab on a group's page.
  Photos an item already has stay listed. The blog editor hides "Insert image". Video and Short
  keep the captions and thumbnail badges but hide uploads, replacements and thumbnail candidates.
  Until the module list is read, the app draws as with files on.

## Settings

| Setting                | Bundled Garage (default)                     | Another S3 store            |
| ---------------------- | -------------------------------------------- | --------------------------- |
| `FILES`                | empty: on                                    | empty: on                   |
| `COMPOSE_PROFILES`     | includes `files`                             | without `files`             |
| `S3_ENDPOINT`          | empty: `http://<PROJECT>-garage:3900`        | the store's address         |
| `S3_PUBLIC_ENDPOINT`   | empty: `https://<DOMAIN>` (`http://` in dev) | the same address            |
| `S3_REGION`            | `garage`                                     | the store's region          |
| `S3_BUCKET`            | empty: `<PROJECT>-files`                     | the bucket's name           |
| `S3_ACCESS_KEY_ID`     | `GK` and 24 hex characters                   | the store's key             |
| `S3_SECRET_ACCESS_KEY` | 64 hex characters                            | the store's secret          |
| `GARAGE_RPC_SECRET`    | 64 hex characters                            | any value but the example's |

The API reaches the store at `S3_ENDPOINT`. It signs browser URLs for `S3_PUBLIC_ENDPOINT`, since a
signature covers the host. Set each endpoint to an origin only, without a path, query or fragment.
Seed appends the bucket and key as `<endpoint>/<bucket>/<key>`. Deleting an object or cancelling
a multipart upload fails if the bucket is missing.

## Upload budget

Whatever the plan, one person signs at most 50 uploads and 50 MiB an hour. Attachments of every
kind and profile pictures count together, confirmed or not. More is refused with `UPLOAD_BUDGET`, a
429 over HTTP. This stops one account, a guest of the public demo included, from filling the
server's disk. The ledger behind it appears in
[Files and identity reference](files-reference.md).

| Variable                           | What it does                                                           | Default           |
| ---------------------------------- | ---------------------------------------------------------------------- | ----------------- |
| `ATTACHMENT_UPLOAD_FILES_PER_HOUR` | Uploads one person (or all guests of one client address) signs an hour | 50                |
| `ATTACHMENT_UPLOAD_BYTES_PER_HOUR` | Bytes one person (or all guests of one client address) signs an hour   | 52428800 (50 MiB) |

Both take whole numbers; leave them empty for the defaults. Signed-up accounts each have their own
hourly budget (at most 1,200 uploads and 1.2 GiB a day per account when billing is off). All guests
from one client address share one hourly upload budget with the same limits (at most 1,200 uploads
and 1.2 GiB a day per address across all guests), and each guest account also has a 20 MiB total
cap across confirmed attachments and unsettled or cancelled uploads until clean-up removes their
ledger rows. Keeping a guest account keeps its confirmed files and removes both guest limits.

The plan's caps only limit what a group keeps ([attachments](attachments-and-pictures.md)).

With the bundled Garage, Traefik checks every browser `PUT` against `/_internal/upload-auth` before
it reaches the store. Each signed upload allows 3 `PUT` attempts so a dropped upload can retry, and
stops once it is confirmed, cancelled, or spent. Blog video multipart part `PUT`s pass while their
upload row stays open. Reads never pass through that check. With another S3 store (`S3_ENDPOINT`),
browser `PUT`s go straight to that store and do not pass through Traefik's `forwardAuth` attempt
check.

## How the bundled Garage runs

- One node. Its data is in `.volumes/garage`, and `infra/configs/garage.toml` is its configuration.
- Browsers reach it on the app's own host. Traefik sends `https://<DOMAIN>/<bucket>/…` to Garage
  and everything else to the SPA. So uploads are same-origin, and the bucket needs no CORS rules.
  `PUT` requests pass through Traefik's `forwardAuth` check on the API first, while reads go
  straight to Garage.
- Every answer on that path carries `Content-Security-Policy: sandbox; default-src 'none'` and
  `X-Content-Type-Options: nosniff`. A browser then never runs a file as a page of the app.
- The bucket is private: every request needs a signature, and only the API holds the key. Garage's
  admin port is not published.
- Garage logs warnings and errors only: its INFO request lines carry signed URLs.
- Its RPC port listens on loopback only, so no other container reaches it.
- Backups: [backups.md](backups.md).

A new `S3_ACCESS_KEY_ID` is added next to the old key, which keeps its access. To retire the old
one:

```sh
deno task compose exec garage /garage key delete --yes <old key id>
```

## Check it works

`/api/health` and the admin app's System page report whether the API reaches the store. A store
that does not answer leaves the API up, and health says `degraded`. Only uploads and downloads
fail.

To test the store end to end on your machine:

```sh
deno task test:files
```

It starts a Garage container of its own and uploads, confirms, downloads and deletes a file through
signed URLs. It also checks that the store refuses a larger body, another type, and an HTML page
sent as a PNG. In Seed's own repository, GitHub runs it for a pull request that changes the file
code, the Garage image or configuration, or a library version
([how](woodpecker-ci-setup.md#pull-request-steps-on-github)). A product that keeps its CI on
Woodpecker only runs it by hand.
`libs/server/files/files.test.ts` checks the rules against a fake store, in the usual tests.

## Next

- [Add file uploads to a feature](file-uploads.md)
- [Attachments and profile pictures](attachments-and-pictures.md)
- [Backups](backups.md)
