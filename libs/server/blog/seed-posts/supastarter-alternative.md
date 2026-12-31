---
slug: supastarter-alternative
language: de
translationOf: supastarter-alternatives
title: "Supastarter-Alternative gesucht? Kostenlose und bezahlte SaaS-Starter für Teams"
seoTitle: "Supastarter-Alternative: SaaS-Starter für Teams im Vergleich"
description: "Supastarter kostet einmalig 349 bis 1.499 $. Kostenlose und bezahlte Alternativen mit Teams und Abrechnung pro Platz, mit Quellen und Blick auf die DSGVO."
tldr:
  - Supastarter ist ein bezahltes Kit für Next.js, Nuxt oder TanStack Start, einmalig 349, 799 oder 1.499 $.
  - Seed ist eine kostenlose MIT-Alternative mit Gruppen, Rollen und Stripe-Abrechnung pro Mitglied.
  - Der engste bezahlte Konkurrent ist Makerkit, der kleinste kostenlose der Next.js SaaS Starter.
  - Bleiben Sie bei Supastarter, wenn Sie Vue, einen anderen Zahlungsanbieter als Stripe oder KI-Beispiele wollen.
topic: Fragen
intro: "Supastarter ist eines der vollständigsten bezahlten SaaS-Kits, mit Organisationen, Abrechnung pro Platz und vier Zahlungsanbietern. Es kostet aber 349 bis 1.499 $. Ich habe es mit den kostenlosen und bezahlten Alternativen verglichen, die ebenfalls Teams können, mit einer Quelle zu jeder Angabe."
relatedFeature: groups
coverAlt: "Ein langes violettes Ruderboot mit vielen Riemen und leeren Sitzen an einem Steg, an dem eine graue Jacht mit leerem Preisschild liegt."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

Wenn Sie pro Teammitglied abrechnen, würde ich Seed als kostenlose Alternative zu Supastarter
testen. Gruppen, Rollen und die Abrechnung pro Mitglied über Stripe sind dabei. Unter den
kostenpflichtigen Vorlagen kommt Makerkit Supastarter am nächsten.

Sie entwickeln die App allein und verkaufen sie an eine Agentur. Dafür brauchen Sie eine Lizenz für
einen Entwickler. Kommt eine Designerin ins Team, braucht die Agentur einen weiteren Platz im Abo.

Ich entwickle Seed. Die Preise, auch die in der Kurzfassung, und die GitHub-Sterne stammen vom 4.
November 2026. Hat sich etwas geändert?
[Schreiben Sie mir auf GitHub](https://github.com/spy4x/seed/issues), dann korrigiere ich es.

## Welche Lizenz brauche ich?

[Supastarter](https://supastarter.dev/) nannte am 4. November 2026 diese einmaligen Preise inklusive
lebenslanger Updates.

| Lizenz  | USD  | Entwickler | Unbegrenzte Projekte | Extras                                                 |
| ------- | ---- | ---------- | -------------------- | ------------------------------------------------------ |
| Solo    | 349  | 1          | Eigene               | Kommerzielle Nutzung                                   |
| Startup | 799  | Bis zu 5   | Teamprojekte         | 60 Minuten Beratung und bevorzugter E-Mail-Support     |
| Agency  | 1499 | Bis zu 10  | Kundenprojekte       | White Label und privater Discord-Kanal mit dem Gründer |

Die [Lizenz](https://supastarter.dev/legal/license) erlaubt Ihnen, beliebig viele Produkte für sich
oder Ihre Kunden zu entwickeln und zu verkaufen. Sie dürfen den Code nicht weitergeben und die
Lizenz nicht teilen. Für ein öffentliches Repository brauchen Sie die Erlaubnis des Autors.

Ich würde vor dem Kauf nach Rückerstattungen fragen. Auf den verlinkten Seiten habe ich dazu nichts
gefunden.

## Was passiert, wenn die Designerin anfängt?

Die Agentur lädt sie in ihre Organisation ein, weist ihr eine Rolle zu und bezahlt pro Platz.
Supastarter unterstützt vier Zahlungsdienste: Stripe, Polar, Creem und Dodo Payments.

Better Auth übernimmt die Anmeldung per Passwort, Passkey, E-Mail-Link oder OAuth und unterstützt
einen zweiten Faktor. Ein Superadmin kann sich als anderer Nutzer anmelden.

Dazu kommen Übersetzungen, ein Blog und eine Dokumentation in MDX sowie ein Beispiel für einen
KI-Chatbot. Hintergrundjobs laufen über trigger.dev oder QStash. Für Dateien gibt es S3 und für
Fehlerberichte Sentry.

Prisma oder Drizzle nutzt standardmäßig PostgreSQL. Die
[Anleitungen](https://supastarter.dev/docs/nextjs) behandeln Vercel, Render, Fly.io, Netlify,
Docker, Coolify und Railway.

## Welche Vorlagen rechnen pro Platz ab?

Preise und Funktionen vom 4. November 2026. „Nicht genannt“ heißt, dass ich auf der verlinkten Seite
keinen Hinweis gefunden habe. Sie können die Funktion selbst ergänzen.

| Starter                                                        | Preis                                 | Lizenz                      | Stack                                       | Teams und Rollen         | Hosting                                   |
| -------------------------------------------------------------- | ------------------------------------- | --------------------------- | ------------------------------------------- | ------------------------ | ----------------------------------------- |
| [Supastarter](https://supastarter.dev/)                        | 349, 799 oder 1.499 $                 | Bezahlt, keine Weitergabe   | Next.js, Nuxt oder TanStack Start; Postgres | Ja, Abrechnung pro Platz | Vercel, Docker, Coolify und andere        |
| [Seed](https://github.com/spy4x/seed)                          | Kostenlos                             | MIT                         | Hono, Preact; Postgres                      | Ja, pro Mitglied         | Eigener Server, Docker Compose            |
| [Makerkit](https://makerkit.dev/pricing)                       | 299 oder 599 $ (Listenpreis 349, 649) | Bezahlt; Lite-Kit unter MIT | Next.js, React Router oder TanStack Start   | Ja, pro Platz            | Vercel empfohlen; Cloudflare, Docker, VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | Kostenlos                             | MIT                         | Next.js, Drizzle; Postgres                  | Owner und Member         | Vercel                                    |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | Kostenlos                             | MIT                         | Wasp (React, Node.js, Prisma); Postgres     | Nicht genannt            | Railway oder Fly.io, oder jeder Host      |

Makerkit zeigte einen Rabatt an. In den FAQ standen noch die durchgestrichenen Listenpreise. Die
[Vergleichstabelle](/de/compare) zeigt 20 Funktionen für sechs Vorlagen.

## Wo liegen die Daten Ihrer Kunden?

Mit Vercel, einer verwalteten Datenbank wie Supabase oder Neon, einem Dienst für Hintergrundjobs und
Sentry komme ich schnell auf vier bis fünf Anbieter. Ich prüfe bei jedem, ob er personenbezogene
Daten im Auftrag verarbeitet. Supastarter läuft auch mit Docker oder Coolify auf Ihrem Server.

Bei Seed laufen Postgres, Dateispeicher, Monitoring und Hintergrundjobs auf einem Mietserver, etwa
in Deutschland. Hinzu kommen die Dienste, die Sie einschalten, etwa Stripe und ein Mailanbieter.

Das hält die Liste der Auftragsverarbeiter kurz. Ob Ihr Produkt die DSGVO erfüllt, müssen Sie
gesondert prüfen. Eine Rechtsberatung kann ich Ihnen hier nicht geben.

## Wie weit komme ich kostenlos?

Der Code von Seed ist kostenlos. Bei der Registrierung bekommt die Agentur eine eigene Gruppe.

Wenn Sie die Abrechnung einschalten und die voreingestellten Tarife beibehalten, kann die Agentur
im Tarif Free nur Betrachter einladen. Um die Designerin als Bearbeiterin einzuladen, braucht die
Agentur Pro. Das geht schon während der 14 Tage Probezeit.

Im Pro-Tarif belegt die Einladung selbst keinen Platz. Erst wenn die Designerin annimmt, zählt
Stripe ein weiteres Mitglied mit, auch bei reinem Lesezugriff. Schlägt eine Zahlung fehl,
beginnt eine Nachfrist.

Zur Anmeldung dienen Passwort, Passkey, E-Mail-Code, Google oder GitHub, als zweiter Faktor eine
Authenticator-App. Für eine Rückerstattung suchen Sie den Kunden im Adminbereich, der unter einer
eigenen Domain läuft und jede Aktion protokolliert.

Die Designerin kann die App offline öffnen und Änderungen vormerken. Über WebSocket kommen
Aktualisierungen in Echtzeit. Seed bietet neun Sprachen, darunter Arabisch von rechts nach links.

Backups und Monitoring mit VictoriaMetrics und Grafana habe ich in Docker Compose aufgenommen.

Den Next.js SaaS Starter lesen Sie an einem Nachmittag durch. Er bietet E-Mail und Passwort, Stripe
Checkout und Teams mit Owner und Member. Die Abrechnung pro Platz ergänzen Sie selbst.

Open SaaS bietet ein Admin-Dashboard, S3-Uploads, Hintergrundjobs und Zahlungen per Stripe, Polar
oder Lemon Squeezy. Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und
[schließt am 31. März 2027](https://www.lemonsqueezy.com/). Im README von Open SaaS habe ich keine
Teams gefunden.

Bei meiner Recherche hatten beide Projekte jeweils rund 16.300 GitHub-Sterne.

## Was kostet das Hosting im Monat?

Die Anleitungen von Supastarter beginnen mit Vercel und zeigen Supabase für verwaltetes Postgres.
Sie können wie bei Seed auch einen Server mieten. Was wäre es Ihnen wert, den Betrieb abzugeben?

So sah meine monatliche Rechnung für einen Entwickler am 4. November 2026 aus. Mit dem Regler ändern
Sie die Größe des Entwicklerteams.

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12,48 €             | 45 USD                    |

Hier steht, [wie Sie Seed auf Ihrem Server installieren](/de/docs/deploy).

## Wann würde ich Supastarter kaufen?

Für Vue würde ich die Nuxt-Ausgabe nehmen. Seed nutzt Preact und Makerkit React. Auch für Vercel
oder Serverless-Funktionen würde ich Supastarter wählen, denn Seed braucht einen Server unter Ihrer
Kontrolle.

Soll sich jemand anderes um die Umsatzsteuer kümmern, können Sie bei Seed bleiben. Mit
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments)
verkauft Stripe als Merchant of Record in Ihrem Auftrag und übernimmt die Steuererklärung für die
Umsatzsteuer, sobald es Ihr Konto dafür freigibt. Auch [Polar](https://polar.sh/) bezeichnet sich als
Merchant of Record. Für Polar würde ich Supastarter nehmen, denn Seed unterstützt nur Stripe.

Supastarter bietet außerdem nutzungsabhängige Abrechnung und das Chatbot-Beispiel. In Seed müssten
Sie beides selbst ergänzen. Wo sich der Support bei Supastarter als Nutzer anmeldet, öffnet Seed
eine Nur-Lese-Ansicht der App dieser Person.

Für ein Beratungsgespräch mit dem Anbieter kämen Startup oder Agency infrage. Bei Seed erreichen Sie
mich über GitHub Issues. Das Projekt ist jung und ich pflege es allein.

[API und Worker](https://github.com/spy4x/seed/blob/main/docs/apps.md) laufen unter Deno, Node.js
oder Bun. Für Aufgaben und Tests brauchen Sie weiterhin Deno.

## Was kann ich als Gast testen?

Für Einzelkunden habe ich sieben [Alternativen zu ShipFast](/de/blog/shipfast-alternative)
verglichen. Für die Agentur würde ich mir vor dem Klonen des
[Repositorys](https://github.com/spy4x/seed) zwei Minuten Zeit nehmen.

Wählen Sie auf der [Anmeldeseite von Seed](https://app.seedsaas.com) den Gastzugang zur Demo.
Öffnen Sie die Mitgliederliste Ihrer eigenen Gruppe. Wer darf die Notizen bearbeiten und wer darf
sie nur lesen?
