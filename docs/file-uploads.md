# Add file uploads to a feature

This page shows how a feature lets people upload and download files through the file store, and
how it has photos made safe and small.

**You need:** the file store set up ([files.md](files.md)).

`libs/server/files/files.ts` is the one module for files. The API's instance is `files`, in
`apps/api/services/files.ts`.

## Upload and download a file

1. Name what the feature accepts, with the allowed types and the largest size in bytes:

   ```ts
   const rule = fileRule([`image/png`, `image/jpeg`], 5 * 1024 * 1024)
   ```

2. When a person asks to upload, sign it:

   ```ts
   const upload = await files.signUpload(rule, { contentType, size })
   ```

   It refuses another type or a larger size. Otherwise its `output` holds a URL, the header to send
   with it, and the `stagingKey` the file lands on. The URL lasts five minutes.

3. Keep the staging key with the person who asked, so nobody else can confirm it.
4. The browser sends the file with a `PUT` to that URL, then tells the API it is done.
5. Confirm it, with the feature's own key for the file and the type and size you signed:

   ```ts
   const confirmed = await files.confirmUpload(stagingKey, key, { contentType, size })
   ```

   The store copies the file to `key` and deletes the staging copy. It then reads the copy's size,
   type and first bytes, and deletes and refuses a file that is not what was signed. Both calls
   answer `{ success, output, error }`.

6. Only now write the file's row to the feature's table.
7. To let someone download it, sign a `GET` that lasts five minutes:

   ```ts
   const url = await files.signDownload(key, { contentType, filename })
   ```

The store answers a download with the confirmed type, never the stored one. An image is shown in
place, and any other file is saved under its name.

### Which types are allowed

Only types whose bytes the store can check: PNG, JPEG, GIF, WebP, HEIC, PDF, ZIP, plain text, CSV
and JSON (`SNIFFABLE_CONTENT_TYPES` of `@spy4x/server/storage`). SVG and HTML are not allowed,
because both can carry script.

### Keys and access

- Keys are the feature's choice, such as `notes/<group id>/<file id>`, with UUID version 7 ids.
- Never use a key under `uploads/tmp/`: staging keys live there.
- The feature's handler checks who may upload to or read a key, as for any other command.

Confirmed bytes cannot be replaced. No browser ever had a URL for the final key, and a `PUT` to an
old upload URL before its five minutes expire lands on the staging key again, never on the confirmed
file. The nightly clean-up deletes staging objects older than a day
(`libs/server/attachments/cleanup.ts`). Waiting up to a day for a late staging `PUT` is accepted:
the upload URL expires after five minutes, a confirmed upload cannot be confirmed again, and the
hourly upload budget already bounds how many bytes one person can write to staging. A file never
runs as a page of the app because of how it is served: the forced type, `nosniff`, the sandbox
policy and the attachment download.

A file too large for one `PUT`, such as a blog video, goes up in parts instead:

1. `startMultipart`.
2. `signPart` for each part.
3. `listParts` to resume.
4. `completeMultipart`.
5. `checkStored` on the joined file.

The blog's video upload is the example ([blog.md](blog.md#videos)).

## Store a file the server makes

A file the server makes itself, such as a data export ([data-export.md](data-export.md)), needs no
signed upload. The worker uses `s3ServerFiles` from the same module:

| Call                              | What it does                                           |
| --------------------------------- | ------------------------------------------------------ |
| `put(key, body)`                  | Stores the file.                                       |
| `delete(key)`                     | Deletes it.                                            |
| `deleteOlderThan(prefix, before)` | Deletes every file under `prefix` older than `before`. |

The worker reads the same settings as the API, without `S3_PUBLIC_ENDPOINT`.

## Process photos

A photo straight from a phone is a HEIC of several megabytes that only Safari shows. It also
carries where it was taken. A feature that keeps a photo for others to see has it processed
([#464](https://github.com/spy4x/seed/issues/464)):

1. In the transaction that keeps the photo, queue it:

   ```ts
   await queueImage(tx, imageId, key)
   ```

   This writes a row to `images` and queues the `files.image-process` job
   (`libs/server/files/images.ts`).

2. Show it with `responsiveImage` of `@spy4x/platform/universal/srcset`. It turns a row's variants
   into `srcset` and `sizes` for a `<picture>`. It gives the `width` and `height` too.

The jobs make AVIF and WebP copies at 480, 960 and 1600 pixels wide, never wider than the photo.
Each copy is turned upright, with no EXIF, XMP, GPS or colour profile left. They are stored at
`<key>/<width>.avif` and `<key>/<width>.webp`, and listed in `image_variants` with their sizes.

The first job makes only the 480 width, then queues `files.image-widths` for the others. The second
job marks the image processed and only then deletes the original, so no copy that says where it was
taken stays. On the worker's half a CPU, the 480 width of a phone photo takes about a second and the
rest about nine. So the admin app shows every photo of a batch before any wide copy is made. Both
jobs run in a lane of their own ([jobs.md](jobs.md#lanes)), so a batch of photos never delays a
sign-in code.

- **When it shows.** The admin app shows a photo once one copy exists; the website once it is
  processed.
- **Time limit.** A run stops after two minutes and is retried like any job ([jobs.md](jobs.md)).
- **Running twice** changes nothing. A retried job writes the same copies under the same keys. An
  image whose row is gone, because its picture was replaced meanwhile, leaves nothing behind.
- **A refused image** gets `images.refused`, no copy, and loses its original too. That is a file
  libvips cannot read, one that is not JPEG, PNG, WebP or HEIC, or one over 51 million pixels,
  which is refused before it is decoded. One that ended two runs in a row while it was being
  decoded is refused as too large as well, so it never holds up the pictures behind it.
- **Deleting** an `images` row deletes its variants' rows. Both queue their files in
  `file_deletions`, which the worker empties.

The worker needs three packages, `vips-tools`, `vips-heif` and `libheif-aom`. `Dockerfile.base`
installs them. On Deno, compose lets it:

- run only `vips` and `vipsheader`;
- write only to `/tmp/images`;
- read only `/tmp/images` and `libs/server/blog/seed-posts`.

On Node or Bun it has no such limits
([apps.md](apps.md#runtime)).

The catalog's photos are processed this way too ([catalog.md](catalog.md)), and so are the images
a blog post's body shows ([blog.md](blog.md#images-in-a-post)). Attachments are not:
they are kept and downloaded as uploaded.

### Memory

The worker decodes one picture at a time. `WORKER_MEM_LIMIT` must cover the worker itself, about
280 MB, and that picture. The default, `1G`, fits a 50-megapixel photo in every format the worker
reads, except a transparent 10-bit HEIC, which fits up to about 27 megapixels. `512M` fits a
12-megapixel phone photo.

The worker starts with a lower limit too, but refuses a picture that needs more after two runs. At
`256M` a 12-megapixel photo may not fit. To accept larger pictures, raise `IMAGE_PIXEL_LIMIT`
(`libs/server/files/images.ts`) and `WORKER_MEM_LIMIT` together.

## Next

- [Attachments and profile pictures](attachments-and-pictures.md): two features built this way.
  To keep files on a record of your own, register an attachment kind
  ([Add attachments to a record kind](attachments-and-pictures.md#add-attachments-to-a-record-kind))
  instead of writing the flow again.
- [Background jobs](jobs.md): how the photo jobs run and retry.
