---
slug: open-saas-alternativen
language: de
translationOf: open-saas-alternatives
title: "Open SaaS Alternativen: wenn das kostenlose Wasp-Template nicht passt"
seoTitle: "Open SaaS (Wasp) Alternativen: kostenlose und bezahlte SaaS-Starter"
description: "Open SaaS ist kostenlos, MIT-lizenziert und baut auf Wasp, hat aber keine Teams. Die Alternativen für Teams oder einfachen Code auf dem eigenen Server."
tldr:
  - Open SaaS ist kostenlos und MIT, mit Zahlungen, Admin-Dashboard und Datei-Uploads, gebaut auf Wasp.
  - Es kennt keine Teams oder Organisationen, jedes Abo gehört genau einer Person.
  - Für Produkte, die Teams kaufen, schauen Sie sich Seed (kostenlos, MIT) oder die bezahlten Makerkit und Supastarter an.
  - Bleiben Sie bei Open SaaS, wenn Einzelne kaufen, Sie mit einem Befehl deployen oder Polar und Paddle wollen.
topic: Fragen
intro: "Open SaaS ist eines der besten kostenlosen SaaS-Templates. Es trifft aber zwei Entscheidungen für Sie: ein Abo pro Person und das Framework Wasp. Hier steht, was Sie nehmen, wenn eine davon nicht passt."
relatedFeature: groups
coverAlt: "Ein Gewächshaus aus Glas mit einem großen gemeinsamen Pflanzkasten violetter Pflanzen darin und einer Reihe von fünf kleinen Töpfen neben der offenen Tür."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

Open SaaS ist eines der stärksten kostenlosen SaaS-Templates. Der häufigste Grund, eine Alternative
zu suchen, sind Teams: Jedes Abo gehört dort genau einer Person. Vielleicht wollen Sie auch ohne das
Framework Wasp auskommen oder alles mit Docker Compose auf dem eigenen Server betreiben.

Für ein Produkt, das Teams kaufen, schauen Sie sich Seed an. Es ist kostenlos, steht unter
MIT-Lizenz und bringt Teams und Abrechnung pro Mitglied mit. Ich entwickle es selbst, lesen Sie
meine Empfehlung also entsprechend. Unter den bezahlten Kits lohnen Makerkit und Supastarter den
Vergleich.

## Was bekommen Sie mit Open SaaS?

[Open SaaS](https://github.com/wasp-lang/open-saas) ist ein kostenloses Template vom Team hinter
dem Framework Wasp. Die README listet viel für null Euro:

- Registrierung per E-Mail mit Bestätigung, dazu Google, GitHub und Discord, die sich in der
  [Login-Konfiguration](https://github.com/wasp-lang/open-saas/blob/main/template/app/src/auth/auth.wasp.ts)
  einschalten lassen;
- Zahlungen über Stripe, Polar oder Lemon Squeezy, und der Code enthält auch eine
  Paddle-Anbindung (Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und
  [schließt am 31. März 2027](https://www.lemonsqueezy.com/));
- ein Admin-Dashboard auf shadcn/ui, Datei-Uploads zu AWS S3 und E-Mail über SendGrid, Mailgun
  oder SMTP;
- Plausible oder Google Analytics, eine Demo-App mit OpenAI, eine Doku-Seite mit Blog auf Astro und
  End-to-End-Tests mit Playwright;
- Regeln, Skills und ein Claude-Code-Plugin für KI-Coding-Agenten.

Das Projekt lebt: Bei meiner Prüfung war der letzte Commit vom 28. Oktober 2026.

Teams fehlen. Das
[Datenbankschema](https://github.com/wasp-lang/open-saas/blob/main/template/app/schema.prisma) hat
einen `User` mit einem `isAdmin`-Feld und kein Team- oder Organisationsmodell, ein Abo gehört also
einer Person.

Für ein Tool, das jeder für sich kauft, ist das genau richtig. Bei einem B2B-Produkt gehen Ihre
ersten Wochen für Teams, Einladungen, Rollen und Abrechnung pro Platz drauf.

## Was bedeutet es, auf Wasp zu bauen?

Wasp ist ein Full-Stack-Framework. Seiten, Routen, Login, Jobs und Server-Operationen beschreiben
Sie in einer einzigen Datei, `main.wasp.ts`, und Wasp baut daraus die App auf React, Node.js und
Prisma ([Wasp-Doku](https://wasp.sh/docs)). Das spart Ihnen viel Verdrahtung.

Dafür nimmt Ihre App die Form des Frameworks an. Sie lernen seine Spezifikation und ziehen bei
seinen Updates mit. Außerdem ist Wasp noch vor 1.0: Die neueste Version war
[0.26.1 vom 23. Oktober 2026](https://github.com/wasp-lang/wasp/releases).

Viele Teams fahren gut damit. Ich würde das vor dem ersten Feature entscheiden, denn die ganze App
entsteht rund um diese eine Datei.

Das Deployment ist einfach: `wasp deploy` bringt Datenbank, Server und Client mit einem Befehl zu
Fly.io oder Railway, und von Hand geht es zu jedem Hoster
([Deploy-Anleitung](https://docs.opensaas.sh/guides/deploying/)). Docker erwähnt die Anleitung
nicht.

## Die Alternativen im Vergleich

| Funktion         | Open SaaS                            | Seed                                   | Makerkit                               | Supastarter                       |
| ---------------- | ------------------------------------ | -------------------------------------- | -------------------------------------- | --------------------------------- |
| Preis            | Kostenlos                            | Kostenlos                              | 299 $ oder 599 $, einmalig             | 349 $ bis 1.499 $, einmalig       |
| Lizenz           | MIT                                  | MIT                                    | Kostenpflichtig; das Lite-Kit ist MIT  | Kostenpflichtig                   |
| Stack            | Wasp (React, Node.js, Prisma)        | Hono, Preact; Postgres                 | Next.js 16 oder TanStack Start u. a.   | Next.js, Nuxt oder TanStack Start |
| Teams und Rollen | Nein                                 | Ja, vom Betrachter bis zum Inhaber     | Ja, mit Einladungen und Berechtigungen | Ja, mit Einladungen und Rollen    |
| Zahlungen        | Stripe, Polar, Lemon Squeezy         | Stripe, pro Mitglied                   | Nicht geprüft                          | Stripe, Polar und zwei weitere    |
| Admin            | Admin-Dashboard                      | Eigene App auf eigenem Host, Audit-Log | Nicht im Lite-Kit                      | Nicht geprüft                     |
| Hosting          | Fly.io oder Railway mit einem Befehl | Docker Compose auf Ihrem Server        | Nicht geprüft                          | Vercel, Serverless oder Docker    |

Quellen: [Open-SaaS-README](https://github.com/wasp-lang/open-saas),
[Makerkit-Preise](https://makerkit.dev/pricing), [Supastarter](https://supastarter.dev/) und die
[README von Seed](https://github.com/spy4x/seed). Makerkits Preise sind die reduzierten, die
Listenpreise liegen bei 349 $ und 649 $. „Nicht geprüft“ heißt, dass ich es auf den gelesenen
Seiten nicht gefunden habe.

Alle Angaben zu anderen Produkten habe ich am 4. November 2026 geprüft. Etwas veraltet?
[Öffnen Sie ein Issue](https://github.com/spy4x/seed/issues), ich korrigiere es.

Die [vollständige Vergleichstabelle](/de/compare) stellt sechs Starter nebeneinander, darunter
Open SaaS.

## Welche Alternative passt zu einem Produkt für Teams?

Genau dafür habe ich Seed gebaut. Jede Person bekommt bei der Registrierung eine Gruppe. Gruppen
haben Rollen vom Betrachter bis zum Inhaber und Einladungen per E-Mail. Wie das aussieht, zeigt die
[Seite zu Gruppen](/de/features/groups).

Stripe rechnet pro Mitglied ab, die Rechnung folgt also der Mitgliederzahl. Es gibt einen
kostenlosen Plan, 14 Tage Testphase und eine Schonfrist nach einer fehlgeschlagenen Zahlung
([Abrechnungs-Doku](https://github.com/spy4x/seed/blob/main/docs/billing.md)). Im kostenlosen Plan
fügt eine Einladung nur Betrachter hinzu; die anderen Rollen bringt der bezahlte Plan.

Das übrige Fundament steht ebenfalls:

- Login per Passwort, Passkey, Google, GitHub oder E-Mail-Code, Gastkonten und eine
  Authenticator-App als zweiter Faktor;
- eine Admin-App auf eigenem Host, in der jede Aktion ins Audit-Log geht;
- Echtzeit-Updates über WebSocket und eine App, die offline startet und Änderungen speichert;
- ein Dateispeicher, neun Sprachen mit Arabisch von rechts nach links, Backups und Monitoring in
  der Compose-Datei.

Es ist schlichtes TypeScript auf Hono und Preact, ohne Spezifikationsdatei oder Codegenerator
zwischen Ihnen und dem Code. Mit Docker Compose läuft es auf einem gemieteten Server, die Rechnung
ist also ein fester Monatspreis.

Die Server starten auf Deno, Node oder Bun, eine Zeile in der env-Datei entscheidet
([zur Laufzeit](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). Nur die eigenen
Tasks und Tests von Seed laufen immer auf Deno.

Nun die Schwächen. Seed ist jung, und ich bin der einzige Maintainer. Die Apps für
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) und
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) sind Hüllen um die gehostete Web-App, die
Desktop-App [gibt es noch nicht](https://github.com/spy4x/seed/issues/203).

Zahlen Sie lieber für ein Kit, haben Makerkit und Supastarter beide Organisationen mit Einladungen
und Rollen, und Supastarter rechnet pro Platz ab. Dem kostenlosen Makerkit Lite fehlen Teams und
Abrechnung.

## Wann ist Open SaaS die bessere Wahl?

- Sie verkaufen an Einzelne und wollen Zahlungen, Admin-Dashboard und Uploads, kostenlos und
  sofort.
- Ihnen gefällt Wasps Modell: eine Spezifikationsdatei und viel weniger Verdrahtung.
- Sie wollen Polar oder Paddle. Seed rechnet nur über Stripe ab. Dort kann Stripe
  selbst als Merchant of Record verkaufen und die Umsatzsteuererklärung für Sie übernehmen, sobald es
  Ihr Konto dafür freigibt
  ([Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)).
- Sie wollen mit einem Befehl zu Fly.io oder Railway deployen und keinen Server pflegen.
- Sie wollen eine große Community. Wasp hat einen [Discord](https://discord.gg/rzdnErX), und
  Open SaaS hat rund 16.250 Sterne auf GitHub, weit mehr als Seed.

## Wie vergleiche ich beide an einem Nachmittag?

1. Legen Sie mit `wasp new -t saas` eine Open-SaaS-App an, wie es die README beschreibt.
2. Öffnen Sie die [Live-Demo](https://app.seedsaas.com) von Seed: Ein Klick meldet Sie in einem
   Gastkonto mit Beispieldaten an. Der Code liegt im
   [Repository](https://github.com/spy4x/seed).
3. Probieren Sie in beiden, was Ihre Kunden am ersten Tag tun. Kommen sie als Team, laden Sie eine
   Kollegin ein und öffnen Sie die Abrechnung.

Steht auch ShipFast auf Ihrer Liste, finden Sie unter
[ShipFast-Alternativen](/de/blog/shipfast-alternative) sieben Boilerplates in einer Tabelle.
[Der Leitfaden zum kostenlosen SaaS-Boilerplate](/de/blog/saas-boilerplate-kostenlos) erklärt, was
ein kostenloser Starter schon mitbringen sollte.
