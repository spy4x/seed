# Files and identity reference

This page lists the names behind profile pictures and uploaded files, to look up. How they work is
in [Attachments and profile pictures](attachments-and-pictures.md).

## Profile picture

| What              | Name                                                                      |
| ----------------- | ------------------------------------------------------------------------- |
| State column      | `users.picture_state`, typed `PictureState`: Preparing, Ready or Refused. |
| State channel     | The Postgres channel `user_picture`, payload `{ userId }`.                |
| Channel code      | `libs/server/auth/picture-state.ts`.                                      |
| Audit: own change | `PROFILE_UPDATED` (4), `identifier` `picture` (new) or `picture-removed`. |
| Audit: operator   | `PICTURE_REMOVED_BY_OPERATOR` (36), on the person, naming the operator.   |

The worker sets Ready or Refused in the processing job's transaction and announces it on the
channel. The API turns the announcement into the hint that makes the person's open pages read the
profile again.

## Routes

| Route                                       | Who       | What it answers                                                                                                                                                                         |
| ------------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/pictures/:pictureId`              | Signed in | A redirect to a signed URL of the narrowest WebP, or 404. Only the owner or a person sharing a group sees a picture; a picture kept from before processing existed is served as stored. |
| `GET /api/admin/users/pictures/:pictureId`  | Operator  | The picture's bytes themselves, as the admin app's `img-src` is `self`.                                                                                                                 |
| `POST /api/admin/users/:id/picture/remove`  | Operator  | `{ user }`; 409 when the person has no picture. The worker deletes it.                                                                                                                  |
| `GET /api/testimonials/pictures/:pictureId` | Anyone    | The picture's bytes, only while a listed public testimonial shows it; else 404.                                                                                                         |

The admin bytes route sends `Content-Type`, `X-Content-Type-Options: nosniff`,
`Content-Security-Policy: sandbox; default-src 'none'` and `Cache-Control: private, max-age=86400`
(`pictureBody` in `apps/api/routes/pictures.ts`). The app-wide security headers keep that policy:
Seed pins `@spy4x/server` 1.168.0, and the fix
([spy4x/ts-libs#772](https://github.com/spy4x/ts-libs/issues/772)) shipped in 1.132.1.

The public testimonial picture route sends the same headers on the picture, except
`Cache-Control: no-store`, which its 404 carries too.

The public website serves that picture from its own host, at `/testimonials/pictures/<id>`, with
`nosniff` and `Cache-Control: no-store`.

## Upload ledger and clean-up

| Part                | Where                                | What it does                                                                                        |
| ------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| Upload ledger       | `libs/server/files/upload-ledger.ts` | The `file_uploads` rows every feature's signed uploads share: the waiting count and the budget.     |
| Attachment clean-up | `libs/server/attachments/cleanup.ts` | In the nightly clean-up: forgets old uploads, deletes queued and unused objects, drops old staging. |

## Next

- [Attachments and profile pictures](attachments-and-pictures.md): how the two features work.
- [The file store](files.md): settings and the upload budget.
