---
slug: shipfast-supastarter-makerkit-vergleich
language: de
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs. Supastarter vs. MakerKit: Vergleich und eine kostenlose Alternative"
seoTitle: "ShipFast vs. Supastarter vs. MakerKit: Preise, Lizenzen, Stack"
description: "ShipFast, Supastarter und MakerKit im Vergleich: Preis, Lizenz, Stack, Anmeldung, Abrechnung, Teams und Hosting, jede Angabe mit Quelle. Wann welches gewinnt, plus eine kostenlose Option."
tldr:
  - ShipFast kostet einmalig 199 bis 299 $ und passt zu einem Next.js-Produkt, für das Einzelpersonen zahlen.
  - Supastarter (249 bis 1.499 $) und MakerKit (349 oder 649 $) sind für Teams gebaut, mit Organisationen, Rollen und Abrechnung pro Platz.
  - Alle drei sind kostenpflichtig und Closed Source. Seed ist kostenlos und MIT, mit Teams und Stripe-Abrechnung pro Mitglied, auf dem eigenen Server.
  - Am 19. Dezember 2026 waren zwei der drei rabattiert, also prüfen Sie den Preis am Tag des Kaufs.
topic: Fragen
intro: "Drei kostenpflichtige SaaS-Boilerplates, eine Frage: Welche ist ihr Geld wert? Ich habe ShipFast, Supastarter und MakerKit in eine Tabelle gestellt, mit Quelle und Datum für jede Angabe, und den kostenlosen Starter ergänzt, den ich selbst baue."
coverAlt: "Drei geschlossene Werkzeugkisten unterschiedlicher Größe auf einem Holzregal, jede mit einem leeren Preisschild, daneben eine offene violette Samentüte und ein austreibender violetter Keimling."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Ob ShipFast, Supastarter oder MakerKit hängt davon ab, wer Sie bezahlt. ShipFast (199 bis 299 $,
einmalig) ist eine Next.js-Boilerplate für Produkte, für die Einzelpersonen zahlen, und nennt
keine Teams. Supastarter (249 bis 1.499 $, einmalig) und MakerKit (349 oder 649 $, einmalig, zum
Listenpreis) sind für Produkte gebaut, die an Teams verkauft werden, mit Organisationen, Rollen
und Abrechnung pro Platz. Alle drei sind kostenpflichtig und geschlossen: Sie bekommen Zugang zu
einem privaten GitHub-Repository. Die kostenlose Alternative mit Teams und Abrechnung ist Seed,
ein MIT-lizenzierter Starter auf Hono, Preact und Postgres.

Ich baue Seed, also bin ich nicht neutral. Deshalb verlinkt jede Angabe zu den drei Kits auf die
Seite des Anbieters selbst, und jedes bekommt einen Abschnitt dazu, wann es die bessere Wahl ist.
Ich habe alle Seiten am 19. Dezember 2026 gelesen. Hat sich etwas geändert?
[Öffnen Sie ein Issue](https://github.com/spy4x/seed/issues), dann korrigiere ich es.

## ShipFast, Supastarter, MakerKit und Seed nebeneinander

|                  | [ShipFast](https://shipfa.st/)                        | [Supastarter](https://supastarter.dev/pricing)                         | [MakerKit](https://makerkit.dev/pricing)                        | [Seed](https://github.com/spy4x/seed)                            |
| ---------------- | ----------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| Preis            | 199, 249 oder 299 $, einmalig                         | 249 $ (Angebot), 799 oder 1.499 $, einmalig                            | 349 oder 649 $, einmalig (angezeigt für 226,85 oder 421,85 $)   | Kostenlos                                                        |
| Lizenz           | Kostenpflichtig; kein Weiterverkauf, keine Weitergabe | Kostenpflichtig; keine Weitergabe; öffentliches Repo nur mit Erlaubnis | Kostenpflichtig; kein Open Source; eine Lizenz pro Kunde        | MIT                                                              |
| Framework        | Next.js                                               | Next.js oder TanStack Start, getrennt verkauft                         | Next.js 16, TanStack Start oder React Router 8                  | API auf Hono, Apps auf Preact; Deno, Node.js oder Bun            |
| Datenbank        | MongoDB oder Supabase                                 | PostgreSQL mit Prisma oder Drizzle                                     | Supabase oder jedes Postgres mit Drizzle oder Prisma            | Postgres                                                         |
| Anmeldung        | Google und Magic Links                                | Passwort, Passkeys, Magic Links, OAuth, 2FA                            | Passwort, Magic Links, Passkeys, OAuth, MFA                     | Passwort, Passkeys, Google, GitHub, E-Mail-Codes, zweiter Faktor |
| Abrechnung       | Stripe oder Lemon Squeezy                             | Stripe, Polar, Creem oder Dodo Payments                                | Stripe (pauschal, pro Platz oder nach Verbrauch); Polar genannt | Stripe, pro Mitglied                                             |
| Teams und Rollen | Nicht genannt                                         | Organisationen, Rollen, Abrechnung pro Platz                           | Teams, Rollen, Einladungen                                      | Gruppen, Rollen, Einladungen                                     |
| Sprachen (i18n)  | Nicht genannt                                         | Ja                                                                     | Ja                                                              | Neun, Arabisch von rechts nach links                             |
| Hosting          | Vercel als kostenlose Option genannt                  | Vercel und Serverless oder Docker                                      | Vercel, Cloudflare, Docker, ein VPS oder Railway, je nach Kit   | Ein Linux-Server, Docker Compose                                 |
| Quellcode        | Privates Repository                                   | Privates Repository                                                    | Privates Repository; das kostenlose Lite ist öffentlich         | Öffentliches Repository                                          |
| GitHub-Sterne    | Privates Repository                                   | Privates Repository                                                    | Privates Repository (Lite: 469)                                 | 33                                                               |

Geprüft am 19. Dezember 2026. „Nicht genannt“ heißt, dass die Seiten des Anbieters es nicht
erwähnen, nicht, dass es sich nicht nachrüsten lässt. Die Lizenzzeile fasst die
[Lizenz von ShipFast](https://shipfa.st/license), die
[Lizenz von Supastarter](https://supastarter.dev/legal/license) und die
[Preis-FAQ von MakerKit](https://makerkit.dev/pricing) zusammen. Die Sterne stammen aus der
GitHub-API: [MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) und
[Seed](https://github.com/spy4x/seed).

## Was kostet jedes Kit genau?

Die Preise auf allen drei Seiten bewegen sich, und zwei waren am Tag meiner Prüfung reduziert:

- **ShipFast**: Starter für 199 $, All-in für 249 $ und 299 $ mit Marc Lous Kurs CodeFast, jeweils
  neben einem durchgestrichenen Preis (299, 349, 648 $). Einmal zahlen, beliebig viele Projekte.
- **Supastarter**: Solo kostet bis zum 31. Dezember 2026 249 $ statt 349 $, für einen Entwickler.
  Startup kostet 799 $ für bis zu fünf, Agency 1.499 $ für bis zu zehn, mit White Label und
  Kundenprojekten. Einmalkauf, lebenslange Updates.
- **MakerKit**: Pro (ein Entwickler) kostet laut Liste 349 $, Teams (bis zu fünf) 649 $, aber am
  19. Dezember zeigte die Seite 226,85 $ und 421,85 $, ohne zu sagen, warum und bis wann. Ein
  eigenes Cloudflare-Kit startet mit 199 $ und 399 $. Kein Abo, keine Gebühr pro App.

Der günstigste Einstieg ist ShipFast Starter, der teuerste Supastarter Agency. Dazwischen liegen
1.300 $: viel Kaffee oder ein sehr selbstbewusstes Logo.

## Was erlauben die Lizenzen?

Keines der drei lässt Sie das Gebaute ohne Nachfrage als Open Source veröffentlichen. Die Lizenz
von ShipFast verbietet, die Boilerplate als eigenständiges Produkt weiterzuverkaufen oder
weiterzugeben. Supastarter erlaubt beliebig viele verkaufte Endprodukte, aber ein öffentliches
Repository braucht die Erlaubnis des Autors. MakerKit ist am strengsten: Die bezahlten Kits
stehen unter einer kommerziellen Lizenz, die das Veröffentlichen des Codes nicht erlaubt,
Freelancer brauchen eine Lizenz pro Kunde, und Quellcode-Käufe werden nicht erstattet.

Seed steht unter MIT: verkaufen, forken, veröffentlichen, an Kunden weitergeben. Das ist der
ganze Lizenzabschnitt, und genau das ist das Schöne an MIT.

## Welches soll ich nehmen?

Mein Urteil, so fair, wie es jemand mit eigenem Pferd im Rennen sein kann:

- Sie verkaufen an Einzelpersonen, nutzen Next.js und wollen am Wochenende live gehen:
  **ShipFast**. Es ist das günstigste und kleinste und tut nicht so, als wäre es mehr.
- Sie verkaufen an Firmen und wollen die meisten Zahlungsanbieter: **Supastarter**.
- Sie verkaufen an Firmen mit Supabase oder wollen die größte Auswahl an Frameworks:
  **MakerKit**.
- Sie verkaufen an Firmen und wollen keine Lizenzgebühr, keinen geschlossenen Code und eine feste
  Hosting-Rechnung: **Seed**.

Für eine längere Liste zu einem Kit habe ich jedes mit seinen Alternativen verglichen:
[ShipFast-Alternative](/de/blog/shipfast-alternative),
[Supastarter-Alternative](/de/blog/supastarter-alternative) und
[MakerKit-Alternative](/de/blog/makerkit-alternative). Und Seed gegen jedes, Funktion für
Funktion: [ShipFast](/de/compare/shipfast), [Supastarter](/de/compare/supastarter),
[MakerKit](/de/compare/makerkit).

## Wann ist welches bezahlte Kit die bessere Wahl?

**ShipFast** gewinnt, wenn Sie Next.js und sein Ökosystem wollen, schnell eine Landingpage,
Zahlungen und einen Blog online haben möchten und eine große Community zum Fragen suchen: Die
Seite zählt 8.456 Maker und einen Discord mit über 5.000 Leuten. Es gewinnt auch, wenn Sie Lemon
Squeezy oder MongoDB brauchen.

**Supastarter** gewinnt, wenn Ihr Zahlungsanbieter nicht Stripe ist: Es kann auch Polar, Creem
und Dodo Payments, während Seed nur Stripe nimmt und die Seite von MakerKit Stripe und Polar
nennt. Es gewinnt für eine Agentur, denn die Agency-Lizenz deckt Kundenprojekte und White Label
für bis zu zehn Entwickler ab. Und es lässt sich auf Vercel oder Serverless deployen, Seed nicht.

**MakerKit** gewinnt, wenn Sie Supabase wollen, mit Berechtigungen, die in der App und in den
Richtlinien der Datenbank greifen, oder verbrauchsabhängige Abrechnung, die Seed nicht hat. Es
hat außerdem die größte Auswahl an Frameworks (Next.js, TanStack Start, React Router), ein
Cloudflare-Kit mit einer Expo-App für Mobilgeräte und Regeln, Skills und einen MCP-Server für
Coding-Agenten.

## Wo bleibt Seed zurück?

Seed ist kostenlos, aber nicht ohne Kompromisse:

- Es ist jung und wird vor allem von einer Person gebaut: mir. 33 Sterne sind eine kleine Runde
  neben den Tausenden Käufern von ShipFast.
- Abgerechnet wird nur über Stripe. Kein Lemon Squeezy, kein Polar, kein Paddle und keine
  verbrauchsabhängigen Tarife.
- Es braucht einen Server, den Sie selbst kontrollieren. Kein Vercel, keine Serverless-Funktionen.
- Es ist Hono und Preact, nicht Next.js. Lebt Ihr Team in Next.js, liegt ihm jede andere Spalte
  der Tabelle näher.

Dafür bekommen Sie Gruppen mit Rollen, Abrechnung pro Mitglied, Passkeys und einen zweiten
Faktor, neun Sprachen, ein Admin-Panel und eine App, die offline läuft, alles unter MIT, auf einem
Server zum festen Monatspreis. Am schnellsten urteilen Sie, wenn Sie sich durchklicken:
[die Demo auf app.seedsaas.com](https://app.seedsaas.com) ist die App, die Sie am ersten Tag
bekommen, mit ausgedachten Leuten darin.

Keines der vier Kits findet Ihre Kunden. Ich habe alle Seiten zweimal geprüft, das ist nicht
dabei.
