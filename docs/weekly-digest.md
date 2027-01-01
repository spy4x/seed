# The weekly digest

A person can turn on one e-mail a week that says what others changed in their groups: notes
created, notes edited and people who joined. It is off until they turn it on. A person sets it in
the Notifications section of their profile (`libs/ui/profile/profile-weekly-digest.tsx`): a switch,
then the weekday, the hour and the time zone. An operator sees it on the person's Notifications tab
in the admin app (`libs/ui/admin/person-weekly-digest.tsx`) and can turn it off there after a
confirm; that writes the audit event `WEEKLY_DIGEST_TURNED_OFF_BY_OPERATOR`, on the person with the
identifier `operator:<id>`. The operator cannot turn it on or change it. This page is the server
([#210](https://github.com/spy4x/seed/issues/210)) and the unsubscribe page
([#1172](https://github.com/spy4x/seed/issues/1172)).

Admin routes (`apps/api/routes/admin/api-tokens.ts`): `GET /api/admin/users/:id/weekly-digest`
and `POST /api/admin/users/:id/weekly-digest/off`, which refuses the operator's own account and a
role at or above theirs (403), a missing person (404) and a digest that is off already (409).

## The setting

The realtime operations `weekly-digest.get` and `weekly-digest.save` read and save it
(`apps/api/features/weekly-digest/`). A save is `{ on: false }` or
`{ on: true, weekday, hour, timeZone }`: an ISO weekday (1 is Monday), an hour from 0 to 23 and an
IANA zone, checked by `weeklyDigestSettingSchema` (`libs/domain/notifications/weekly-digest.ts`).
The answer adds `nextAt`, when the next digest goes out.

Turning it on writes one `weekly_digests` row; turning it off deletes it. A change while on keeps
the row's `id` and the start of the next digest's window; turning it off and on again makes a new
`id`, so a mail job queued before that sends nothing. A save that finds the row already due, before
the scheduler below has queued it, queues its mail job itself, so that week's digest still goes out.

## When it is sent

`next_at` is the next chosen weekday and hour in the person's zone, computed in SQL by
`weekly_digest_next_at()`. Postgres reads an hour that a daylight-saving change skips with the
offset from before the change (02:00 on the spring-forward night is 03:00 summer time), and an hour
that happens twice as the second one, so each week has exactly one slot.

The repeating job `notifications.weekly-digest-schedule` runs at `5 * * * *`. In one transaction
per batch of 500 it moves every due row's `next_at` to the next slot after now and queues one
`notifications.weekly-digest-mail` job for it. A second run finds nothing due, and a worker that
was down for weeks queues one mail, not one per missed week.

## What it says

The mail job counts, from the row's `window_from` to now, in the groups the person is a member of
now and that are not deleted: notes others created, notes made before the window that others last
edited in it, and people other than the person who joined. The person's own changes are left out,
and so is every group they have left. It never reads the audit log. The 20 groups with the most
changes are listed, each with a link; the rest are counted as "and N more".

The window then starts at this run, whether a mail went out or not. Nothing is sent, and the
window still moves, when nobody else changed anything, mail is off, the person has no proven
address, or `SUBSCRIBERS_SECRET` is not set. A deleted or blocked account gets nothing. The window
is claimed before the send, so a crash after a delivered mail cannot send it again; a process killed
between the claim and the send loses that week's mail. A send that fails or throws puts the window
back and throws, so the job is retried with the window unchanged.

The mail goes to the person's first proven address, in their saved language
(`WeeklyDigestMail.*` in `i18n/mail/`).

## Unsubscribe

Every digest carries a signed link in its body and in the `List-Unsubscribe` and
`List-Unsubscribe-Post` headers (the headers only for an `https:` address). The token is a signed
payload (`@spy4x/platform/signed-payload`) of purpose `weekly-digest.unsubscribe` that holds the
user id, signed with `SUBSCRIBERS_SECRET`; the previous secrets still verify after a rotation. It
never expires and can only turn the digest off.

The digest is one kind of a shared helper: `createUnsubscribeTokens` and `unsubscribeLink`
(`libs/server/notifications/unsubscribe-tokens.ts`) sign and check the tokens, and
`createUnsubscribeRoute` (`apps/api/routes/unsubscribe.ts`) serves the route below. A product's
other e-mail configures its own purpose, API path and page, and a token of one kind is refused by
every other.

`/api/weekly-digest/unsubscribe` needs no session:

- `GET` redirects to the app's page `/digest/unsubscribe?token=…`, which asks before it posts
  (`EmailUnsubscribeScreen`, open to a signed-out person, served `no-store`). It posts the token
  in a form body and shows one of four states: the question, "the digest is off" with a link to
  the profile's notifications, "this link doesn't work" (a 404, no token, or one over
  `WEEKLY_DIGEST_TOKEN_MAX_LENGTH`, which is never posted) and "unavailable" (a 503 or a network
  failure) with the button kept for a retry. Once it is off the token leaves the address bar.
- `POST` (a mail client's one-click, or that page's form) turns the digest off and answers
  `{ "state": "done" }` for any valid token, whether the digest was on or not, so it tells nothing
  about an account. Any other token gets 404 and changes nothing. Only those refused posts spend
  the newsletter's shared per-IP budget for token links (429 once it is spent), so a valid link
  is never refused by it.
- Without `SUBSCRIBERS_SECRET` both answer 503.

### The same page for another kind of e-mail

`EmailUnsubscribeScreen` (`libs/ui/newsletter/unsubscribe-screen.tsx`), `EmailUnsubscribeView`
(`apps/spa/src/views/UnsubscribeView.tsx`) and `createUnsubscribeApi`
(`apps/spa/src/state/unsubscribe.ts`) hold nothing of the digest. A product adds the page for
another e-mail in five steps:

1. Configure `createUnsubscribeRoute` with the e-mail's own page. A `GET` redirects to that page,
   for example `/reminders/unsubscribe?token=…`. A `POST` returns `{ "state": "done" }` or a 404.
2. `apps/spa/src/app.tsx` gets a route that renders `EmailUnsubscribeView` with
   `createUnsubscribeApi({ path, maxLength })`, the ten i18n keys (`UnsubscribeText`), an `e2e`
   prefix and, if the done state should link anywhere, `settingsHref`. The digest's is the example.
3. `apps/spa/src/views/spa-paths.ts` gets the path with `open: true`, so a signed-out person sees
   it.
4. The `no-store` pattern in `apps/spa/nginx.conf`
   (`location ~ ^/(subscribe/confirm|unsubscribe|digest/unsubscribe)$`) gets the path.
5. All nine catalogs in `i18n/app/account/` get the ten words (`title`, `question`, `submit`,
   `unsubscribing`, `unavailable`, `doneTitle`, `doneText`, `invalidTitle`, `invalidText`,
   `settings`).

## Account deletion, export and the demo

The row goes with its account (`ON DELETE CASCADE`), the data export has a `weekly_digest`
section, and the demo's wipe empties the table while its seed turns nobody's digest on
([demo.md](demo.md)).
