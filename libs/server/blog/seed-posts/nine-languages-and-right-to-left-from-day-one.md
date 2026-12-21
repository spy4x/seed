---
slug: nine-languages-and-right-to-left-from-day-one
language: en
title: "Nine languages and right-to-left from day one"
seoTitle: "SaaS internationalization: nine languages and RTL from day one"
description: "How Seed ships its app, admin panel, website and emails in nine languages, Arabic right-to-left included, and the tests that stop a missing translation or a left-only margin from shipping."
tldr:
  - Seed's app, admin panel, website and emails ship in nine languages, Arabic included, with about 3,900 messages in each.
  - A test fails the build when a message is missing, out of date, or has lost a placeholder. Another fails on a left or right margin that would not flip for Arabic.
  - The language is a setting of the person, stored on the server, and separate from date format, time zone and clock.
  - Adding a tenth language is one list entry, one file per catalog and a few loader lines.
topic: Deep dive
intro: "Seed speaks nine languages from the first commit, Arabic right-to-left included. The catalogs stay complete because tests stop a missing translation before it ships."
cover: covers/nine-languages-and-right-to-left-from-day-one.svg
coverAlt: "A violet globe circled by empty speech bubbles, with arrows turning both ways around it."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T20:00:00Z
newsletter: false
---

To build a SaaS in several languages, right-to-left included, without a rewrite later, start on the
first screen and let tests hold the line. "We'll translate later" means "we'll never translate".
Seed ships its app, its admin panel, its website and its emails in nine languages: English,
Russian, Spanish, German, Brazilian Portuguese, Arabic, French, Japanese and Simplified Chinese.
Arabic reads right to left, and the whole layout turns with it.

## Why from day one?

Because adding languages later means touching every screen twice. Every hard-coded string,
hand-built date and `margin-left` has to be found and fixed, in code that by then is full of
features.

Done from the start, a new screen is translated while it is built. That takes a few minutes. Put
off, it grows into a project nobody wants to start.

There is a plainer reason too. Most people on the internet do not read English first, and a
product in their language starts ahead.

## Where do the words live?

Every word on Seed's screens lives in a catalog, one TypeScript file per area and language:
`i18n/app/de.ts`, `i18n/site/ja.ts` and so on. English is the source, and each other file holds the
same keys. On 2 November 2026 each language had about 3,900 messages:

| Area        | Messages per language |
| ----------- | --------------------: |
| The app     |                 1,503 |
| Admin panel |                 1,487 |
| Website     |                   682 |
| Error codes |                   164 |
| Emails      |                    79 |

The shared components from preact-components bring their own catalogs on top.

The app loads only the language you use, as its own small file. Someone reading German never
downloads Japanese.

## What stops a translation from going stale?

A test, `i18n/i18n.test.ts`. It fails when:

- a message is missing in any language, or one is left over that English no longer has;
- the English changed after a translation was made (each language keeps a lock file that records
  which English it was translated from);
- a translation lost or misspelled a placeholder such as `{count}`, or a tag around a link;
- a plural is missing a form the language needs: Arabic has six, Russian four, and "1 files" is a
  bug in any of them;
- no code uses an English message any more.

So a button that says `Notes.create` never ships. Neither does a German screen that is a week
behind the English one.

## What does right-to-left actually take?

Less than people fear, as long as the layout never says "left" or "right". Seed's styles name
logical sides, "start" and "end". On a left-to-right page start is the left; in Arabic it is the
right, and the browser does the flipping.

I don't trust myself to remember that on every screen, so a test does. `tests/spacing.test.ts`
walks every app and fails on a spacing class that names a physical side.

The page sets `dir` from the language: the website on the server, the app the moment you switch.

Two more details bite late if you skip them. A sentence such as "Anna invited you to the group
Team" mixes directions in Arabic, and a Latin name can drag the punctuation to the wrong side. Seed
wraps user values in `<bdi>`, which keeps their direction to themselves.

Dates are the other one. Every date on every screen goes through one formatter, and
`tests/no-direct-date-format.test.ts` fails on any direct `toLocaleString()` call.

## Language, region and clock are three settings

Your language is saved on the server with your profile, so every device and every email uses it.
The region format, the time zone and the 12- or 24-hour clock are separate settings.

An English speaker living in Germany wants English words and `03.11.2026`. A Russian speaker in
Thailand wants Russian words and Bangkok time. Tie those together and the app shows the wrong date
to half its users.

On the website the language sits in the address (`/de/pricing`, `/ar/pricing`). Nothing redirects
by browser or IP, and every page tells search engines which versions exist.

## Who writes the translations?

AI agents, following a written guide, `i18n/TRANSLATING.md`. It sets the voice per language: `du`
in German, `vous` in French, です/ます in Japanese. Its glossary gives one thing one name on every
screen, and its main rule is to translate the situation the reader is in.

A second agent reads each new translation back into English and compares the meaning. I fix any
wording that reads badly.

It is no professional translation agency, and I won't pretend it is. I'd still ship it over a
screen nobody can read.

## How much work is a tenth language?

One entry in the list of languages, one catalog file per area, and a few lines in each app that
load it. The tests then list every message the new language still lacks, and stay red until it is
complete.

## Switch the demo to Arabic

Open the [live demo](https://app.seedsaas.com), go to your profile and switch to Arabic. The whole
app turns around; switch back when you have seen it. The [code](https://github.com/spy4x/seed)
behind it is MIT-licensed.
