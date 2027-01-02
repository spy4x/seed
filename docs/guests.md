# Guest accounts

This page shows how "Try it now" lets a visitor into the app without signing up, and what such a
guest account can and cannot do.

A guest account has no e-mail address and no password. Everything works as in any other account,
except a few actions that need a person who can sign in again. Firebase and Supabase call the same
feature anonymous sign-in.

## Turn it on or off

Guest accounts are on by default. To turn them off:

1. In the env file (`infra/envs/.env`, or `infra/envs/.env.prod` on the server), set:

   ```sh
   GUEST_MODE=false
   ```

2. Restart `deno task dev` on your machine, or deploy to the server:

   ```sh
   deno task deploy
   ```

| Variable     | What it does                                                                  | Default |
| ------------ | ----------------------------------------------------------------------------- | ------- |
| `GUEST_MODE` | `false` turns guests off: the API answers 404 and the SPA hides "Try it now". | on      |

`SIGN_UP=invite` ([who may sign up](deploy.md#who-may-sign-up)) turns guests off too, whatever
`GUEST_MODE` says, and the SPA, which reads it as `SPA_SIGN_UP`, hides "Try it now" and "No
account yet?". A guest made before the switch can still keep their account.

Compose passes the same value to the SPA as `SPA_GUEST` and the website as `GUEST_MODE`.
With guests off, the website offers sign-up instead of a trial, or sign-in with `SIGN_UP=invite`,
unless `DEMO_ORIGIN` points to a [separate demo](demo.md#a-demo-on-its-own-host).

On sign-in, "No account yet?" comes before the fields on the public demo and after the card
elsewhere.

On sign-up, the line under "Try it now" covers both trying the app and creating an account.
It links to the terms and privacy notice on the website at `MPA_DOMAIN`. Without a website, the
demo omits the line and other sites name both without links. With guests off, the line stands
above "Create account" instead, and only when there is a website.

## What a visitor gets

1. "Try it now" opens `/try`. On the public demo, a new visitor sees what others can read in
   the admin panel and when the data is deleted, then presses "Try it now" to start. Elsewhere
   the guest starts automatically. If the app cannot load or validate `/config.json`, it offers
   to reload the page without starting a guest. Once the guest starts, the app replaces `/try`
   in the browser history so Back never makes a second account.
2. The API creates the user, the first group and the starter data in one transaction.
3. The browser gets a session cookie that lasts 365 days. Each day of use pushes it back, at most
   once a day.

A browser that already has a session gets nothing new. When it is a guest's and the profile cannot
be read, `/try` opens the app as the guest this device remembers, if the server named the same one.

One network address can start five guests an hour; the sixth gets 429 with the wait in
`Retry-After`. The app's `robots.txt` disallows `/try`, and the website's links to it carry
`rel="nofollow"`.

## What a guest cannot do

These actions answer 403 with the code `forbidden` and the reason `GUEST_NEEDS_SIGN_IN_METHOD`:

- inviting people to a group;
- adding a push device;
- making API tokens, and so using the token API;
- importing a group, or uploading a file to import records into one;
- checkout (paying for a plan or a one-time purchase);
- linking Telegram;
- commenting on a blog post;
- setting a profile picture.

Most screens of the SPA keep the button, and pressing it shows the refusal with a "Keep your
account" button. The page that writes a comment shows that refusal in place of its form. The API
enforces the limits, not the screens: the command bus's guest gate
(`apps/api/cqrs/guest-gate.ts`) refuses inviting, push, profile pictures, imports and checkout
over REST and the socket alike, and `GUEST_LIMITED_PATHS` (`apps/api/middlewares/guest-limits.ts`)
refuses the routes that send no command.

Signing out of a guest account asks first, because nobody can open that account again.
On the [public demo](demo.md), "Try it now" and the sign-out dialog warn about the daily wipe.
Profile and guest refusal dialogs also warn about the daily wipe. These screens and the sign-out
dialog omit "Keep your account". When real sign-up is configured, they link to it and explain
that demo work does not transfer.

## Keep the account

On `/keep`, a guest adds a sign-in method: Google, GitHub, a passkey, or an e-mail address and a
password. The user id, the groups and the notes stay as they are.

Keeping the account:

1. skips the password step that linking asks for, since a guest has none;
2. ends every session of the guest, including ones in other browsers;
3. signs this browser in with a new session of the normal length;
4. drops the unread reminders.

The SPA reopens its socket on the new cookie without a reload.

### When the method belongs to another account

Nothing changes until the person picks one of three choices on `/keep/taken`:

- move the guest's groups to that other account;
- delete the guest's data;
- keep the guest account as it is.

Nothing is ever merged without that choice. By e-mail address, the move asks for that account's
password first, and for its two-factor code when it has one.

Both changes first look for edits this device has not sent yet, such as text written offline:

- A move asks before it sends them to the guest account, and moves the groups only once none is
  left, so the newest text comes along. When the send fails, the edits cannot be read or one of
  them conflicts with a newer version, nothing is moved and the page says how to try again. The
  device's usual background sync may also send them to the guest account while the question is
  open, but no group moves before the person confirms.
- A delete sends nothing. Its confirmation says that unsent edits go too, or that they could not be
  checked.

Cancelling either keeps the guest account, the form and the edits.

The preview and the move include groups the guest owns that are active or still within the
30-day restore window. Deleted groups stay deleted. The new owner can restore them until the
original deadline. If the other account already belongs to any of these groups, the move is
refused and nothing changes.

The move also keeps the guest's place in active and restorable groups they joined by link.
If the other account already belongs to one, it keeps its own role. In either case the guest's
notes, tags, files and activity now name the other account. A move never restores a membership
the guest lost.

## Reminders

A guest gets one inbox notification for each of these moments:

- after their first note;
- on their third day of use;
- when they try to invite someone.

## Clean-up and deleting

The worker's nightly clean-up deletes two kinds of guest:

- a guest made over 7 days ago who has nothing of their own;
- any guest unused for 365 days.

It checks each guest again just before the delete, so one who wrote something meanwhile stays.

A guest deletes their own account on the Profile by typing the word `delete`. It goes at once,
with no grace period, because nobody could sign in to restore it. A group export works for guests
as for anyone.

## In the admin panel

- A "Guest" badge on the person, and an Account filter on the users list.
- A "Guest" badge on a guest in a group's Members tab.
- "Delete guest account" on the person's page, for guests only. It is audited.
- The dashboard counts guests started, kept and cleaned up over its 30 days.

Support never restores a guest account: nothing proves whose it was.

## Security

- A guest is a member like any other. Every route checks group membership as usual.
- A guest can join another person's group through an invitation link. The group's members list
  and the admin group page mark them "Guest". On the demo, a guest starts in the sample groups.
- Keeping never turns the guest's cookie into the kept account's
  ([#374](https://github.com/spy4x/seed/issues/374)). The guest cookie lived a year without a
  password, so a copy of it, on a shared computer say, stops working once the account is kept.
- Keeping by a method another account owns never signs the guest in to that account without its
  password and code. A provider sign-in proves the provider account.
- The switch counts guesses on the other account, not on the guest
  ([#1696](https://github.com/spy4x/seed/issues/1696)): every guest that asks to switch to it
  shares one strict budget of attempts, and its wrong two-factor codes lock it as they do at
  sign-in. Opening fresh guest accounts buys no fresh guesses. An account blocked, deleted or
  given a two-factor code after the checks is not switched to.
- Every guest on one client address shares one operation budget: 60 writes and 300 reads a minute
  by default. Opening more guest accounts gives a script no more writes.
- Every guest on one client address shares one hourly upload budget (50 uploads and 50 MiB an hour
  by default, from `ATTACHMENT_UPLOAD_FILES_PER_HOUR` and `ATTACHMENT_UPLOAD_BYTES_PER_HOUR`), and
  each guest account has a 20 MiB total cap across confirmed attachments and unsettled uploads.
  Keeping the account lifts both guest limits and keeps its confirmed files.

## Next

- [Sign in with Google and GitHub](sign-in-providers.md): the providers a guest can keep the
  account with.
- [The public demo](demo.md): how guests start on the demo.
