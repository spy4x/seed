---
slug: passkeys-2fa-sessions-without-auth-saas
language: en
title: "Passkeys, 2FA and sessions without an auth SaaS"
seoTitle: "Passkeys, 2FA and sessions without an auth SaaS"
description: "Can you run passkeys, two-factor codes and revocable sessions yourself, with no auth service to pay? Here is how Seed does it, step by step, with the limits and the code."
tldr:
  - Seed signs people in with a password, a passkey, Google, GitHub or a code sent by email, and adds an authenticator-app code on top. No auth service, no per-user bill.
  - Wrong passwords lock the name for a growing time, and a lock refuses even the right password until it ends.
  - A session is a random token the server stores only as a keyed hash, so a leaked database does not hand out sessions, and signing out works at once.
  - You can list your sessions with their device and end any of them yourself.
topic: Deep dive
intro: "You don't need an auth service to offer passkeys, two-factor codes and sessions you can revoke. Seed does each one itself, on Postgres and Valkey, with no outside service in the sign-in path."
relatedFeature: sign-in
cover: covers/passkeys-2fa-sessions-without-auth-saas.svg
coverAlt: "A key with a leaf for its handle floating towards a round violet door with two locks in a garden wall."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T16:00:00Z
newsletter: false
---

You can have passkeys, two-factor codes and sessions you can revoke without paying an auth SaaS.
Seed does all of it in its own API, on Postgres and Valkey, with the browser's WebCrypto and
WebAuthn doing the hard maths. No outside service sits in the sign-in path, and no bill grows with
your users.

## Why not just rent auth?

Renting is a fine choice, and for many teams the right one. I had three reasons to own it in Seed.
The price climbs exactly when the product starts working. The user table lives in someone else's
database. And the sign-in screen looks like someone else's product.

A self-hosted starter that needs a third-party account to let anyone in is not quite self-hosted.

The cost of owning it is that you must get it right. Here is what "right" means in Seed, one
sign-in at a time.

## How long does a wrong guess lock you out?

Wrong passwords and wrong authenticator codes both lock, on their own clocks:

| Wrong…             | Free tries | First lock | Each next lock            |
| ------------------ | ---------- | ---------- | ------------------------- |
| Password           | 5          | 1 minute   | doubles, up to 15 minutes |
| Authenticator code | 5          | 15 minutes | doubles, up to a day      |

Seven quiet days clear the count of wrong codes.

## What happens when you sign in with a password?

1. You type your name and password. The page sends them to `POST /api/auth/password/check`.
2. The server checks the lock first. Every wrong password for a name counts toward it. While a lock
   runs, the server does not even look at the password, so guessing during a lock gains nothing.
3. It hashes what you typed: PBKDF2 with SHA-256 and 600,000 rounds, plus a secret pepper kept
   outside the database, all through WebCrypto. A name that does not exist still costs one full
   hash. The answer takes the same time and does not tell anyone which names are real.
4. It answers. Right password and no second factor: you get a session and your profile. Right
   password and an authenticator app turned on: you get a session marked as waiting for its second
   factor, and the answer `202 { "secondFactor": "Pending" }`. That half-finished session can do
   one thing only: finish.

## What happens at the two-factor step?

1. You type the 6 digits from your authenticator app. The page sends them to
   `POST /api/auth/totp/check`.
2. The server checks the code against the current 30-second step and one step either side. A phone
   clock a few seconds off still works.
3. A code works once. The step a code belongs to must be later than the last one accepted, so a
   code read over someone's shoulder is dead the moment you have used it.
4. Wrong codes lock too, as the table above shows.
5. The session is marked complete. Only now can it reach the rest of the API.

## What happens with a passkey?

1. The page asks for a challenge with `POST /api/auth/passkeys/sign-in/options`. The server makes a
   random one and keeps it in Valkey for this one attempt.
2. Your device asks for your fingerprint, face or PIN. It signs the challenge with a key that never
   leaves it. The server asks for that check every time ("user verification required").
3. The page sends the signature to `POST /api/auth/passkeys/sign-in`. The server takes the
   challenge out of Valkey in one atomic step, so the same signature cannot be replayed. Then it
   checks it against the public key it stored when you added the passkey. It accepts the two
   common key types, ES256 and RS256, and asks for no attestation, so it does not care which
   brand of device you own.
4. **You are in, with no second factor to type.** A passkey is already something you have plus
   your fingerprint or PIN. The one exception: an account
   [waiting to be deleted](/blog/account-deletion-and-data-export-gdpr), with an
   authenticator app on, still asks for the code before it can be restored.

The WebAuthn checks come from `@simplewebauthn/server`, wrapped in a small module of my shared
library, `@spy4x/server/webauthn`. I would not write signature parsing by hand, and neither should
you.

## What is a session, exactly?

A session is a random token of 256 bits from a cryptographic random generator. The server stores
only a keyed hash of it (HMAC-SHA-256 with the pepper). Someone who copies the sessions table gets
hashes they cannot turn back into tokens.

The token travels in a cookie that is signed, `HttpOnly`, `SameSite=Lax` and `Secure`, so page
scripts cannot read it.

The server checks the session on every request. No long-lived signed ticket stays valid after you
sign out. Sign out, and the next request with that cookie is refused, and any live WebSocket of
that session is closed.

A session lasts two months and renews while you use it. "Last used" is written at most every five
minutes, so busy pages do not hammer the database.

## Can I see and end my sessions?

Yes. Each session records the device name and the IP address with its last part hidden. You can
see the list and end one session or every other one.

Changing your password ends your other sessions unless you choose to keep them. Resetting it ends
all of them, deletes your API tokens and removes your push subscriptions.

Each of those events goes into an audit log in the same database transaction as the change itself,
so the log cannot miss one.

## What else signs people in?

Google, GitHub, a code sent by email, and guest accounts for trying the product before signing
up. You enter the emailed code in the tab where you asked for it. Every one of these ends in the
same kind of session, with the same list and the same "end it" button. The full list, and how to
switch each on, is in [the sign-in providers docs](/docs/sign-in-providers).

## What did this cost me?

More evenings than renting would have. The lockout and the sign-in flow became shared libraries
(`@spy4x/server/lockout` and `@spy4x/server/sign-in`), so the next product gets them for free.
That is the deal with a starter: someone pays the cost once, and this time it was me.

## How do I try it?

Open the [live demo](https://app.seedsaas.com), add a passkey in your profile, sign out and sign
back in with it. Then end the session from another browser and watch the first one lose access on
its next click. Everything is in [the code](https://github.com/spy4x/seed), MIT-licensed, and the
[sign-in feature page](/features/sign-in) has the short version.
