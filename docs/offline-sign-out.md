# Sign-out and the device's data

This page explains what the SPA deletes from the browser when a person signs out, what it keeps
when the server ends the session, and when it asks before signing out.

## At start: who is signed in

The app asks `/api/auth/me` before it renders. Only a 401 means nobody is signed in: the app shows
the sign-in page and deletes the remembered person's copies, all but their queue of unsent writes.

Every other answer says nothing about the session. That includes a proxy's 502 or bare 404 during a
deploy, a 403, a 500, a 429, a 2xx without a profile, and no answer at all. The app then opens as
the remembered person, on their saved copy. The first call the server answers with 401 or
`unauthorized` signs the page out.

With nobody remembered, the sign-in page shows.

## Signing out deletes everything

The owner decided on 2026-10-18: "when a user signs out - delete everything from local storage and
local db. Simple as that." (#206)

When the person ends the session themselves, `wipeDevice` in `apps/spa/src/modules.ts` deletes:

- every IndexedDB database of the app, the queues of unsent writes included;
- every `localStorage` key but the ones in the table below;
- every `sessionStorage` key but `sign-in-code:sent` and `sign-up-code:sent`, so the code step
  keeps its wait for a new code after a reload;
- every entry of the service worker's cache but the app shell (`apps/spa/src/sw-cache.ts`), such
  as an attachment image an older worker stored.

That covers the account menu's sign-out, the two-factor step's sign-out, a sign-out still owed to
the server, and an account deletion. A write still in the queue is lost, so the app asks first
([below](#signing-out-with-unsent-changes)). What the server owns comes back at the next sign-in.

| Kept key                                        | Why                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| `auth:sign-out-owed`                            | A sign-out the server has not accepted yet.                         |
| `offline:owed-deletion`                         | A person whose copies the device has not deleted yet.               |
| `offline:owed-queues`                           | Discarded queues the device has yet to delete.                      |
| `offline:kept-queue`                            | The person whose queue a server-ended session kept.                 |
| `offline:signed-out`                            | Marks a chosen sign-out, which another tab respects.                |
| `theme`, `language`, `install-prompt-dismissed` | The device's own answers.                                           |
| `last-sign-in`                                  | The masked hint the sign-in page shows. "Not you? Forget" drops it. |

**Deletion takes a moment.** Before it starts, the person's id goes into `offline:owed-deletion`.
It is removed only after the device deleted the copies. A page closed in between leaves the id, and
every start deletes what is owed first. A browser that refuses to delete logs a warning, and the
next start tries again.

Discarding writes records every registered queue name before deletion starts. Each name stays until
its database is deleted or the browser confirms it is absent. While any name remains, the app
cannot send that person's discarded writes, even with local data switched off. An empty list
beside a pending read deletion means the queues need no further cleanup. Older versions left
only the person's id, so the app retries all queues unless the session explicitly kept them.

**A late answer is not saved.** Each copy is closed by its deletion, so an answer still on its way
stores nothing. `offline/device-copies.test.ts` checks this on IndexedDB.

## A session the server ended keeps the queue

The owner chose on 2026-11-01 to keep the work of a person whose session expired, or was ended on
another device, while they were away (#612).

When the page ends up signed out and the person did not choose it, `wipeDeviceKeepingQueue` deletes
everything but that person's registered queues. It writes their id to `offline:kept-queue`.

- **The same person signs in again:** their queue is sent as usual, and the key is removed.
- **Someone else signs in:** the kept queue is deleted before the new person's layer opens.
- **Nobody else can reach it:** every queue is named by its owner's id (`offline:user:<id>:…`).
- **The local-data module is off:** nothing is kept.

`signOutChosen` in `state/session.ts` says which case it is. A chosen sign-out wins over a session
end seen in another tab (#613): `wipeDevice` sets `offline:signed-out`, and the other tab's wipe
then deletes the queue too.

The same deletion runs when another person's cookie arrives on a page that never signed the last
person out, such as after a provider sign-in's redirect.

## Signing out with no network

The page signs out at once and records `auth:sign-out-owed` in `localStorage`, naming the user who
signed out (`{"userId":5}`). The app sends the sign-out first thing at the next start, and when the
browser comes back online, naming that user in `X-Realtime-User`. The flag clears when the server
answers with success, or when someone signs in. Until then, the server's session stays valid.

When someone else signed in since, such as through a provider sign-in's redirect, the server
refuses the sign-out with 401 (`requireBoundUser`) and ends nothing. The app drops the owed
sign-out and that person's start goes on. A sign-out made during the second-factor step names
nobody (`"1"`, the form pages before this change wrote) and is sent as before, with no user named.

## Signing out with unsent changes

The note, tag and group editors, the blog comment page, the page that connects an app and the API
token and invitation pages ask first, with the question they ask before any other way off the page.
They ask when something there would be lost, such as text not saved or files not uploaded. Stay
keeps it and the session. Leave goes on with the sign-out and discards the draft of a new note, so
a Cancel in a later question does not bring it back. A guest is then asked about losing the account.

When the person signs out from the account menu or the palette while the queue holds writes, a
dialog asks next. It says how many changes are unsent, and that signing out now deletes them.

| Button              | What it does                                                        |
| ------------------- | ------------------------------------------------------------------- |
| Send, then sign out | The default. Sends the queue, shows the progress, then signs out.   |
| Review changes      | Shown once only refused writes are left. Opens their group's notes. |
| Sign out anyway     | Signs out at once and deletes the queue.                            |
| Cancel              | Stays signed in. Escape and the backdrop do the same.               |

Offline, "Send, then sign out" waits and says so. It signs out once the queue is empty.

The check includes every registered writable collection. Right after start, it waits up to
3 seconds for the layer to read the queue (`QUEUE_READ_DEADLINE_MS`), then checks the device.
With no layer, a browser that cannot list its databases in time signs out. If a known queue
cannot be read, the dialog shows one unresolved change until the queue can be read again.
With local data off, Send drops writes the server refuses, as at startup. Startup and reconnect
warnings name the changes while signed in. After sign-out, any remaining or late warning shows
only the number of lost changes.

The two-factor step's sign-out and "sign out other devices" never ask. Neither does a sign-out by
the server: nobody chose it, and the queue stays for the person's next sign-in.

The check is `watchUnsentChanges` in `modules.ts`. `views/UnsentSignOut.tsx` draws the dialog.

## Next

- [How offline writes sync](offline-writes.md).
- [Offline in the SPA](offline.md).
