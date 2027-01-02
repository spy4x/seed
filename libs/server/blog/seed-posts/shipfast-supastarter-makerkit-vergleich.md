---
slug: shipfast-supastarter-makerkit-vergleich
language: de
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs. Supastarter vs. MakerKit: Vergleich und eine kostenlose Alternative"
seoTitle: "ShipFast vs. Supastarter vs. MakerKit: Preise, Lizenzen, Stack"
description: "ShipFast, Supastarter und MakerKit im Vergleich: Preis, Lizenz, Stack, Abrechnung, Teams und Hosting, mit Quellen. Wann welches passt, plus Gratis-Option."
tldr:
  - ShipFast kostet einmalig 199 bis 299 $ und passt zu einem Next.js-Produkt, für das Einzelpersonen zahlen.
  - Supastarter (249 bis 1.499 $) und MakerKit (349 oder 649 $) sind für Teams gebaut, mit Organisationen, Rollen und Abrechnung pro Platz.
  - Alle drei sind kostenpflichtig und Closed Source. Seed ist kostenlos und MIT, mit Teams und Stripe-Abrechnung pro Mitglied, auf dem eigenen Server.
  - Am 18. Dezember 2026 waren zwei der drei reduziert, also prüfen Sie den Preis am Tag des Kaufs.
topic: Fragen
intro: "Drei kostenpflichtige SaaS-Boilerplates, eine Frage: Welche ist ihr Geld wert? Ich habe ShipFast, Supastarter und MakerKit in eine Tabelle gestellt, mit Quelle und Datum für jede Angabe, und den kostenlosen Starter ergänzt, den ich selbst baue."
coverAlt: "Drei geschlossene Werkzeugkisten unterschiedlicher Größe auf einem Holzregal, jede mit einem leeren Preisschild, daneben eine offene violette Samentüte und ein austreibender violetter Keimling."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

Im Vergleich ShipFast vs. Supastarter vs. MakerKit entscheidet eine Frage: Wer bezahlt Ihr
Produkt? Zahlen Einzelpersonen, reicht ShipFast, ein Next.js-Boilerplate für einmalig 199 bis
299 $, ohne Teams. Zahlen Firmen, brauchen Sie Organisationen, Rollen und Abrechnung pro Platz,
und die bringen Supastarter (249 bis 1.499 $) und MakerKit (laut Preisliste 349 oder 649 $) mit.
Alle drei kosten Geld und sind Closed Source: Sie kaufen Zugang zu einem privaten GitHub-Repository.
Die kostenlose Alternative mit Teams und Abrechnung ist Seed, ein MIT-lizenzierter Starter auf
Hono, Preact und Postgres.

Seed baue ich selbst, ich spreche hier also in eigener Sache. Deshalb verlinkt jede Angabe zu den
anderen drei auf die Seite des Anbieters, und jedes Kit bekommt einen Abschnitt dazu, wann es die
bessere Wahl ist als meins. Alle Seiten habe ich am 18. Dezember 2026 geprüft. Hat sich seitdem
etwas geändert? [Legen Sie ein Issue an](https://github.com/spy4x/seed/issues), ich korrigiere
es.

## ShipFast, Supastarter, MakerKit und Seed in einer Tabelle

| Merkmal          | [ShipFast](https://shipfa.st/)                        | [Supastarter](https://supastarter.dev/pricing)                         | [MakerKit](https://makerkit.dev/pricing)                               | [Seed](https://github.com/spy4x/seed)                            |
| ---------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Preis            | 199, 249 oder 299 $, einmalig                         | 249 $ (Angebot), 799 oder 1.499 $, einmalig                            | 349 oder 649 $, einmalig (angezeigt für 226,85 oder 421,85 $)          | Kostenlos                                                        |
| Lizenz           | Kostenpflichtig; kein Weiterverkauf, keine Weitergabe | Kostenpflichtig; keine Weitergabe; öffentliches Repo nur mit Erlaubnis | Kostenpflichtig; kein Open Source; eine Lizenz pro Kunde               | MIT                                                              |
| Framework        | Next.js                                               | Next.js oder TanStack Start, getrennt verkauft                         | Next.js 16, TanStack Start oder React Router 8                         | API auf Hono, Apps auf Preact; Deno, Node.js oder Bun            |
| Datenbank        | MongoDB oder Supabase                                 | PostgreSQL mit Prisma oder Drizzle                                     | Supabase oder jedes Postgres mit Drizzle oder Prisma                   | Postgres                                                         |
| Anmeldung        | Google und Magic Links                                | Passwort, Passkeys, Magic Links, OAuth, 2FA                            | Passwort, Magic Links, Passkeys, OAuth, MFA                            | Passwort, Passkeys, Google, GitHub, E-Mail-Codes, zweiter Faktor |
| Abrechnung       | Stripe oder Lemon Squeezy                             | Stripe, Polar, Creem oder Dodo Payments                                | Stripe, Lemon Squeezy oder Paddle; pauschal, pro Platz, nach Verbrauch | Stripe, pro Mitglied                                             |
| Teams und Rollen | Nicht genannt                                         | Organisationen, Rollen, Abrechnung pro Platz                           | Teams, Rollen, Einladungen                                             | Gruppen, Rollen, Einladungen                                     |
| Sprachen (i18n)  | Nicht genannt                                         | Ja                                                                     | Ja                                                                     | Neun, Arabisch von rechts nach links                             |
| Hosting          | Vercel als kostenlose Option genannt                  | Vercel und Serverless oder Docker                                      | Vercel, Cloudflare, Docker, ein VPS oder Railway, je nach Kit          | Ein Linux-Server, Docker Compose                                 |
| Quellcode        | Privates Repository                                   | Privates Repository                                                    | Privates Repository; das kostenlose Lite ist öffentlich                | Öffentliches Repository                                          |
| GitHub-Sterne    | Privates Repository                                   | Privates Repository                                                    | Privates Repository (Lite: 469)                                        | 33                                                               |

Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und
[schließt am 31. März 2027](https://www.lemonsqueezy.com/).

Stand: 18. Dezember 2026. „Nicht genannt“ heißt, dass der Anbieter es auf seinen Seiten nicht
erwähnt, nicht dass es sich nicht nachrüsten ließe. Die Lizenzzeilen fassen die
[ShipFast-Lizenz](https://shipfa.st/license), die
[Supastarter-Lizenz](https://supastarter.dev/legal/license) und die
[FAQ auf der MakerKit-Preisseite](https://makerkit.dev/pricing) zusammen. Die Abrechnung von
MakerKit stammt aus der
[Billing-Dokumentation](https://makerkit.dev/docs/next-supabase-turbo/billing/overview); auf der
Startseite zeigt MakerKit zusätzlich Polar. Die Sterne kommen aus der GitHub-API:
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) und
[Seed](https://github.com/spy4x/seed).

## Was kostet welches Kit wirklich?

Die Preise ändern sich bei allen dreien oft, und zwei waren am Tag meiner Prüfung reduziert:

- **ShipFast**: Starter für 199 $, All-in für 249 $ und 299 $ mit Marc Lous Kurs CodeFast. Neben
  jedem Preis steht ein durchgestrichener (299, 349 und 648 $). Einmal zahlen, für beliebig viele
  Projekte nutzen.
- **Supastarter**: Solo für einen Entwickler kostet bis zum 31. Dezember 2026 249 $ statt 349 $.
  Startup kostet 799 $ für bis zu fünf Entwickler, Agency 1.499 $ für bis zu zehn, mit White Label
  und Kundenprojekten. Einmalzahlung, Zugang auf Lebenszeit.
- **MakerKit**: Laut Preisliste kostet Pro (ein Entwickler) 349 $ und Teams (bis zu fünf) 649 $.
  Am 18. Dezember zeigte die Seite aber 226,85 und 421,85 $, ohne Grund und ohne Enddatum. Ein
  eigenes Cloudflare-Kit startet mit 199 und 399 $. Kein Abo, keine Gebühr pro App.

Am günstigsten steigen Sie mit ShipFast Starter ein, am teuersten wird Supastarter Agency.
Dazwischen liegen 1.300 $, und die Frage, ob Sie allein bauen oder ein Team von zehn bezahlen.

## Was erlauben die Lizenzen?

Keines der drei lässt Sie Ihr Projekt ungefragt als Open Source veröffentlichen. ShipFast verbietet,
das Boilerplate als eigenständiges Produkt weiterzuverkaufen oder weiterzugeben. Supastarter
erlaubt beliebig viele fertige Produkte, ein öffentliches Repository braucht aber die Erlaubnis
des Autors. Am strengsten ist MakerKit: Den Code der bezahlten Kits dürfen Sie nicht
veröffentlichen, Freelancer brauchen für jeden Kunden eine eigene Lizenz, und für gekauften
Quellcode gibt es kein Geld zurück.

Seed steht unter MIT. Verkaufen, forken, veröffentlichen, einem Kunden übergeben: Mehr gibt es zur
Lizenz nicht zu sagen.

## Welches Kit soll ich nehmen?

Meine Empfehlung, mit dem Hinweis, dass eines der vier von mir ist:

- Sie verkaufen an Einzelpersonen, arbeiten mit Next.js und wollen am Montag live sein:
  **ShipFast**. Es ist das günstigste und schlankeste Kit und gibt nicht vor, mehr zu sein.
- Sie bauen Produkte für Kunden oder kassieren über Creem oder Dodo Payments: **Supastarter**.
- Sie verkaufen an Firmen und setzen auf Supabase, oder Sie wollen das Framework frei wählen:
  **MakerKit**.
- Sie verkaufen an Firmen und wollen keine Lizenzgebühr, keinen geschlossenen Code und eine feste
  Hosting-Rechnung: **Seed**.

Wer tiefer in ein einzelnes Kit einsteigen will, findet je einen Vergleich mit den Alternativen:
[ShipFast-Alternativen](/de/blog/shipfast-alternative),
[Supastarter-Alternativen](/de/blog/supastarter-alternative) und
[MakerKit-Alternativen](/de/blog/makerkit-alternative). Und Seed gegen jedes Kit, Funktion für
Funktion: [ShipFast](/de/compare/shipfast), [Supastarter](/de/compare/supastarter),
[MakerKit](/de/compare/makerkit).

## Wann ist ein bezahltes Kit die bessere Wahl?

**ShipFast**, wenn Sie Next.js mit seinem ganzen Ökosystem wollen, Landingpage, Zahlungen und Blog
in wenigen Tagen online und eine große Community für Fragen: Die Seite nennt 8.456 Maker und einen
Discord mit über 5.000 Mitgliedern. Außerdem läuft nur ShipFast von den vieren mit MongoDB.

**Supastarter**, wenn Ihr Geld über Creem oder Dodo Payments kommt. Es kann beide, dazu Stripe und
Polar; Seed kann nur Stripe, und die
[MakerKit-Dokumentation](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) nennt
Stripe, Lemon Squeezy und Paddle. Für Agenturen passt es auch, denn die Agency-Lizenz deckt
Kundenprojekte und White Label für bis zu zehn Entwickler ab. Und es läuft auf Vercel oder
Serverless, Seed nicht.

**MakerKit**, wenn Sie Supabase wollen, mit Rechten, die in der App und zusätzlich in den
Datenbank-Policies geprüft werden, oder eine Abrechnung nach Verbrauch, die Seed nicht hat. Es
bietet auch die meisten Frameworks (Next.js, TanStack Start, React Router), ein Cloudflare-Kit mit
einer Expo-App für Mobilgeräte sowie Regeln, Skills und einen MCP-Server für Coding-Agenten.

## Wo bleibt Seed zurück?

Kostenlos heißt nicht ohne Haken. Die von Seed:

- Es ist jung und wird größtenteils von einer Person gebaut, von mir. 33 Sterne auf GitHub sind
  wenig neben den Tausenden ShipFast-Käufern.
- Abgerechnet wird nur über Stripe. Kein Polar, kein Paddle und keine Tarife nach
  Verbrauch.
- Es braucht einen eigenen Server. Vercel und Serverless-Funktionen fallen weg.
- Es ist Hono und Preact, nicht Next.js. Lebt Ihr Team in Next.js, liegt ihm jede andere Spalte
  der Tabelle näher.

Dafür bekommen Sie Gruppen mit Rollen, Abrechnung pro Mitglied, Passkeys und einen zweiten Faktor,
neun Sprachen, ein Admin-Panel und eine Offline-App. Alles unter MIT, auf einem Server zum festen
Monatspreis. Am schnellsten urteilen Sie, wenn Sie sich durchklicken:
[die Demo auf app.seedsaas.com](https://app.seedsaas.com) ist die App, die Sie am ersten Tag
bekommen, mit erfundenen Nutzern darin.

Kunden findet Ihnen übrigens keines der vier Kits. Ich habe alle Seiten zweimal durchsucht, das
Feature steht in keinem Paket.
