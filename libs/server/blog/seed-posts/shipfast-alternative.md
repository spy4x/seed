---
slug: shipfast-alternative
language: de
translationOf: shipfast-alternatives
title: "ShipFast-Alternative gesucht? 7 SaaS-Boilerplates im Vergleich"
seoTitle: "ShipFast-Alternative: 7 SaaS-Boilerplates im Vergleich"
description: Welche ShipFast-Alternative passt? Sieben SaaS-Boilerplates nach Preis, Lizenz, Stack, Teams und Hosting verglichen, mit Blick auf DSGVO und mit Quellen.
tldr:
  - ShipFast kostet einmalig 199 bis 299 Dollar und passt gut für Produkte, die eine Einzelperson bezahlt.
  - Kostenlos und unter MIT-Lizenz gibt es Seed, Open SaaS, ShipFree und den Next.js SaaS Starter.
  - Verkaufen Sie an Teams, nehmen Sie eine Vorlage mit Gruppen, Rollen und Abrechnung pro Mitglied.
  - Wer Daten in der EU halten will, fährt mit einem eigenen Server einfacher als mit fünf externen Diensten.
topic: Fragen
intro: "ShipFast ist ein gutes Kit, aber nicht das einzige, und es ist nicht kostenlos. Ich habe sieben Boilerplates nach Preis, Lizenz, Stack, Teams und Hosting verglichen, mit einer Quelle für jede Angabe."
coverAlt: "Sieben Segelboote unterschiedlicher Form in einer Reihe auf ruhigem Wasser, eines davon violett."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

Zahlt jeder Kunde für sein eigenes Konto, würde ich ShipFree als kostenlose Alternative zu ShipFast
ausprobieren. Zahlt eine Firma für das ganze Team, würde ich mit Seed pro Mitglied abrechnen.

Ihr Kunde lädt seine Buchhalterin ein. Kann sie die Buchungen einsehen, ohne sie ändern zu dürfen?
Zahlt die Firma auch für einen reinen Lesezugang?

Ich entwickle Seed. Die Preise, auch die in der Kurzfassung, und die Angaben zur Community stammen
vom 3. November 2026. Hat sich etwas geändert?
[Schreiben Sie mir auf GitHub](https://github.com/spy4x/seed/issues), dann korrigiere ich es.

## Was bekomme ich für die ShipFast-Lizenz?

Auf der [Verkaufsseite von ShipFast](https://shipfa.st/) nannte Marc Lou am 3. November 2026 diese
einmaligen Preise. CodeFast ist sein Kurs.

| ShipFast            | USD |
| ------------------- | --- |
| Starter             | 199 |
| All-in              | 249 |
| ShipFast + CodeFast | 299 |

Die [Lizenz](https://shipfa.st/license) erlaubt beliebig viele kommerzielle Projekte. Die Rechte am
Code bleiben bei ShipFast, Weiterverkauf und Weitergabe der Vorlage sind untersagt. Bevor ich meinen
Quellcode veröffentliche, würde ich nachfragen, denn zu Open Source steht dort nichts.

Die Next.js-Vorlage nutzt NextAuth für die Anmeldung per Google oder E-Mail-Link. Zur Wahl stehen
MongoDB oder Supabase für die Daten, Stripe oder Lemon Squeezy für Zahlungen und Mailgun oder Resend
für E-Mails. Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und
[schließt am 31. März 2027](https://www.lemonsqueezy.com/). Blog und SEO-Werkzeuge sind dabei.

Gruppen, Organisationen und Rollen habe ich auf der Seite vermisst. Auch einen zweiten Faktor,
Passkeys, einen Adminbereich und Übersetzungen habe ich dort nicht gefunden. Bei einer B2B-App
könnte ich den ersten Monat damit verbringen, das alles einzubauen.

## Welche Vorlagen unterstützen Teams?

Preise und Funktionen vom 3. November 2026. „Nicht genannt“ heißt, dass ich auf der verlinkten Seite
keinen Hinweis gefunden habe. Sie können die Funktion selbst ergänzen.

| Vorlage                                                               | Preis                      | Lizenz                            | Stack                                     | Teams und Rollen                | Hosting                                  |
| --------------------------------------------------------------------- | -------------------------- | --------------------------------- | ----------------------------------------- | ------------------------------- | ---------------------------------------- |
| [ShipFast](https://shipfa.st/)                                        | 199 oder 249 USD einmalig  | Kostenpflichtig, keine Weitergabe | Next.js; MongoDB oder Supabase            | Nicht genannt                   | Vercel als kostenlose Option             |
| [Seed](https://github.com/spy4x/seed)                                 | Kostenlos                  | MIT                               | Deno, Hono, Preact; Postgres              | Ja, mit Abrechnung pro Mitglied | Ein eigener Linux-Server, Docker Compose |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | Kostenlos                  | MIT                               | Wasp (React, Node.js, Prisma); Postgres   | Nicht genannt                   | Railway oder Fly.io per Befehl           |
| [ShipFree](https://github.com/revokslab/shipfree)                     | Kostenlos                  | MIT                               | Next.js, Bun, Drizzle; Postgres           | Nicht genannt                   | Vercel oder Docker                       |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | Kostenlos                  | MIT                               | Next.js, Drizzle; Postgres                | Owner und Member                | Vercel                                   |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | Kostenlos; Bezahlversionen | MIT (kostenlose Version)          | Next.js, Clerk, Drizzle                   | Ja                              | Nicht genannt; Node.js 24+               |
| [Makerkit](https://makerkit.dev/pricing)                              | 299 oder 599 USD einmalig  | Kostenpflichtig; Lite unter MIT   | Next.js, React Router oder TanStack Start | Ja                              | Vercel, Cloudflare, Docker oder VPS      |
| [Supastarter](https://supastarter.dev/)                               | 349 bis 1.499 USD einmalig | Kostenpflichtig                   | Next.js, Nuxt oder TanStack Start         | Ja, Abrechnung pro Platz        | Vercel, Serverless oder Docker           |

Makerkit bot am 3. November 2026 diese Rabatte an. Bei Ixartz brauchen Sie für Stripe die
kostenpflichtige Pro- oder Max-Ausgabe.

| Makerkit (USD) | Mit Rabatt |
| -------------- | ---------- |
| 349            | 299        |
| 649            | 599        |

## Wo liegen die Daten Ihrer Kunden?

Bei ShipFast komme ich je nach Hosting, Datenbank, Mailversand und Zahlungsdienst schnell auf vier
bis fünf Anbieter. Für jeden Auftragsverarbeiter prüfe ich, welchen Vertrag ich brauche und was in
die Datenschutzerklärung gehört.

Bei Seed miete ich einen Server, etwa in Deutschland. Postgres, der S3-kompatible Dateispeicher
Garage, Monitoring und Hintergrundjobs laufen dort zusammen. Extern kommen nur die Dienste hinzu,
die Sie einschalten, etwa Stripe und ein Mailanbieter.

Das hält die Liste der Auftragsverarbeiter kurz. Ob Ihr Produkt die DSGVO erfüllt, müssen Sie
gesondert prüfen. Eine Rechtsberatung kann ich Ihnen hier nicht geben.

## Welche kostenlose Alternative kommt ShipFast am nächsten?

ShipFree bezeichnet sich selbst als ShipFast-Alternative. Sie bleiben bei Next.js und bekommen Bun,
Drizzle und Better Auth. ShipFree unterstützt Stripe und fünf weitere Zahlungsdienste und ist auf
Englisch, Französisch und Spanisch verfügbar.

Für ein Admin-Dashboard und S3-Uploads mit Wasp würde ich Open SaaS wählen. Es bringt eine eigene
Dokumentationsseite mit und unterstützt Stripe, Polar oder Lemon Squeezy.

Den Next.js SaaS Starter lesen Sie an einem Nachmittag durch. Er bietet die Anmeldung per E-Mail,
Stripe Checkout und Teams mit den Rollen Owner und Member.

Diese Zahlen habe ich am 3. November 2026 gefunden.

| Projekt              | Community                                     |
| -------------------- | --------------------------------------------- |
| ShipFast             | Rund 8.400 Entwickler, über 5.000 auf Discord |
| ShipFree             | Rund 1.700 GitHub-Sterne                      |
| Open SaaS            | Rund 16.200 GitHub-Sterne                     |
| Next.js SaaS Starter | Rund 16.200 GitHub-Sterne                     |

## Welche Rechte bekommt die Buchhalterin?

In Seed würde ich ihr Leserechte geben. Bei der Registrierung erhält jeder eine Gruppe mit Rollen
vom Betrachter bis zum Eigentümer.

Im Pro-Tarif ändert sich durch den Versand der Einladung nichts am Preis. Erst wenn die
Buchhalterin annimmt, zählt Stripe ein weiteres Mitglied mit, auch wenn sie nur lesen darf.

Unter den kostenpflichtigen Vorlagen unterstützen Makerkit und Supastarter Organisationen.
Supastarter bietet vier Zahlungsdienste an: Stripe, Polar, Creem und Dodo Payments.

Sie melden sich mit Passwort, Passkey, E-Mail-Code, Google oder GitHub an. Als zweiten Faktor können
Sie eine Authenticator-App einrichten.

Für eine Rückerstattung suchen Sie den Kunden im Adminbereich. Er läuft unter einer eigenen Domain
und protokolliert jede Aktion. Die App funktioniert offline und erhält Aktualisierungen in Echtzeit.

Ich betreibe alles mit Docker Compose. Die [monatliche Servermiete](/de/pricing) bleibt gleich, wenn
der Traffic steigt. Die MIT-Lizenz erlaubt Ihnen, eine eigene Version zu erstellen, sie zu verkaufen
oder den Quellcode zu veröffentlichen.

Die [Vergleichstabelle](/de/compare) zeigt 20 Funktionen für sechs Vorlagen.

## Wann ist ShipFast trotzdem die bessere Wahl?

Wenn ich schon mit Next.js und React arbeite und am Wochenende eine Verkaufsseite mit Blog und
Bezahlung für Einzelkunden starten will, bleibe ich bei ShipFast. Auf Discord kann ich Fragen
stellen und den Kurs kann ich zusammen mit der Vorlage kaufen.

Auch für Vercel oder Serverless-Funktionen würde ich ShipFast nehmen. Seed braucht
einen Server unter Ihrer Kontrolle und unterstützt nur Stripe. Dort kann Stripe selbst Ihr Merchant
of Record sein: Mit
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)
verkauft es in Ihrem Auftrag und übernimmt die Steuererklärung für die Umsatzsteuer, sobald es Ihr
Konto dafür freigibt.

Seed ist jung und ich pflege es allein. API, Worker, Migration und Website laufen unverändert unter
Deno, Node.js und Bun.

## Was lässt sich in zehn Minuten prüfen?

Schreiben Sie auf, wer zahlt. Bei einem Team mit Administrator streichen Sie alle Vorlagen, bei
denen Sie Gruppen und Rollen erst entwickeln müssen. Wählen Sie bezahlbares Hosting und einen Stack,
in dem Sie auch nachts Fehler finden.

Probieren Sie vor dem Kauf die Demo aus oder starten Sie den Code aus dem Repository. Wählen Sie
auf der [Anmeldeseite von Seed](https://app.seedsaas.com) den Gastzugang zur Demo. Öffnen Sie die
Mitgliederliste Ihrer eigenen Gruppe. Wer hat die Rolle, die Sie der Buchhalterin geben würden?
