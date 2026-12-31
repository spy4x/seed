---
slug: makerkit-alternative
language: de
translationOf: makerkit-alternatives
title: "Makerkit-Alternative: kostenlose SaaS-Starter, und wann sich Bezahlen lohnt"
seoTitle: "Makerkit-Alternative: kostenlose Open-Source-SaaS-Starter"
description: "Makerkit kostet ab 349 $, dem kostenlosen Lite fehlen Abrechnung und Teams. Welche kostenlosen Alternativen beides haben und wann Makerkit sein Geld wert ist."
tldr:
  - Makerkit kostet einmalig 349 $ für einen Entwickler oder 649 $ für ein Team, ohne Erstattung.
  - Dem kostenlosen Kit Lite fehlen Abrechnung, Teams und Admin-Panel.
  - Seed hat alle drei, ist kostenlos unter MIT-Lizenz und läuft auf Ihrem eigenen Server.
  - Makerkit lohnt sich, wenn Sie Supabase, Next.js, React Router oder eine React-Native-App wollen.
topic: Fragen
intro: "Das kostenlose Makerkit hört dort auf, wo ein Produkt für Teams anfängt: Abrechnung, Team-Konten und Admin-Panel stecken im bezahlten Kit. Hier steht, was Sie kostenlos bekommen und wann ich zahlen würde."
relatedFeature: deploy
coverAlt: "Ein großer violetter Werkzeugkasten steht offen, seine Fächer voller Werkzeug, daneben ein kleiner geschlossener grauer Kasten mit Vorhängeschloss."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

Die kostenlose Alternative, die Makerkit am nächsten kommt, ist Seed. Es bringt mit, was in
Makerkits eigenem Gratis-Kit Lite fehlt: Teams, Abrechnung und ein Admin-Panel. Seed entwickle ich
selbst, rechnen Sie das bei meinem Rat also ein.

Soll es kostenlos und Next.js sein, sehen Sie sich den Next.js SaaS Starter an. Wenn Sie ohnehin
zahlen möchten, vergleichen Sie Makerkit mit Supastarter. Makerkit gibt es ab 349 $, einmalig.

## Was bietet Makerkit, und was fehlt in Lite?

Das bezahlte [Makerkit](https://makerkit.dev/) ist ein fertiges Fundament für ein Produkt, das Sie
an Teams verkaufen. Anmeldung, Team-Konten mit Rollen und Einladungen und die Abrechnung über Stripe
sind drin. Ein Super-Admin kann Nutzer sperren oder sich als einer von ihnen anmelden. Blog, Doku
und Übersetzungen gehören dazu.

Zuerst wählen Sie die Datenbankseite: Supabase, Drizzle oder Prisma. Als Framework gibt es Next.js
oder TanStack Start, mit Supabase auch React Router. Ein neueres
[Kit für Cloudflare](https://makerkit.dev/cloudflare) wird getrennt verkauft und enthält eine
React-Native-App.

Auf der [Preisseite](https://makerkit.dev/pricing) stehen zwei Lizenzen, beide einmalig bezahlt und
mit Updates auf Lebenszeit. Pro gilt für einen Entwickler, Teams für bis zu fünf.

Lesen Sie die [Lizenz](https://makerkit.dev/license), bevor Sie zahlen. In diese drei Punkte wäre
ich hineingelaufen:

- Für Kundenprojekte brauchen Sie die Teams-Lizenz, und jeder Kunde, der den Code bekommt, braucht
  selbst eine.
- Ein Produkt auf einem bezahlten Kit darf nicht als Open Source erscheinen.
- Geld zurück gibt es nicht.

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) ist kostenlos und unter
MIT. Sie können also den Code lesen, bevor Sie etwas ausgeben. Drin sind Next.js, Supabase,
Anmeldung, eine Profilseite, Übersetzungen und Marketingseiten.

Im README steht auch, was nur das bezahlte Kit hat: Abrechnung, Team-Konten, E-Mails, den Blog und
das Super-Admin-Panel. Verkaufen Sie an Teams, sind das Ihre ersten Wochen Arbeit.

## Makerkit und die Alternativen in einer Tabelle

| Starter                                                                   | Preis                          | Lizenz                          | Stack                                     | Teams und Abrechnung                        | Hosting                                   |
| ------------------------------------------------------------------------- | ------------------------------ | ------------------------------- | ----------------------------------------- | ------------------------------------------- | ----------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | 349 oder 649 $ einmalig        | Bezahlt, kein Open Source       | Next.js, React Router oder TanStack Start | Ja, pauschal, pro Platz oder nach Verbrauch | Vercel empfohlen; Cloudflare, Docker, VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | Kostenlos                      | MIT                             | Next.js, Supabase                         | Nein                                        | Nicht geprüft                             |
| [Seed](https://github.com/spy4x/seed)                                     | Kostenlos                      | MIT                             | Hono, Preact; Postgres                    | Ja, pro Mitglied                            | Eigener Server, Docker Compose            |
| [Supastarter](https://supastarter.dev/pricing)                            | 349, 799 oder 1.499 $ einmalig | [Bezahlt, keine Weitergabe][sl] | Next.js oder TanStack Start               | Ja, pro Platz                               | Vercel, Docker, Coolify und andere        |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | Kostenlos                      | MIT                             | Next.js, Drizzle; Postgres                | Owner und Member; Stripe Checkout           | Vercel                                    |

Ich habe jede hier verlinkte Seite am 28. Dezember 2026 gelesen, die Preise sind Listenpreise. Die
Angaben zu Makerkits Hosting stehen in seiner
[Checkliste für den Livegang](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist).
Etwas stimmt nicht mehr? [Eröffnen Sie ein Issue](https://github.com/spy4x/seed/issues), ich
korrigiere es.

Der [große Vergleich](/de/compare) stellt mehr Starter Funktion für Funktion nebeneinander.

## DSGVO: Wo liegen die Daten Ihrer Kunden?

Jeder externe Dienst, der personenbezogene Daten in Ihrem Auftrag verarbeitet, ist ein
Auftragsverarbeiter mehr. Makerkits empfohlener Weg führt über Vercel und Supabase, also sind es
schon zwei, bevor Mailversand und Fehlerüberwachung dazukommen. Mit den Anleitungen für Docker oder
VPS geht es auch auf einem eigenen Server.

Seed läuft komplett auf einem Server, den Sie selbst mieten, zum Beispiel in Deutschland. Datenbank,
Dateispeicher, Monitoring und Hintergrundjobs liegen alle dort. Dazu kommt nur, was Sie einschalten,
etwa Stripe und ein Mail-Anbieter. DSGVO-konform wird Ihr Produkt davon nicht von selbst, aber die
Liste der externen Dienste bleibt kurz.

## Welche kostenlose Alternative hat, was Makerkit Lite fehlt?

Seed. Jede Person bekommt bei der Registrierung eine Gruppe und lädt andere per E-Mail ein, mit
Rollen vom Betrachter bis zum Eigentümer. Stripe rechnet pro Mitglied ab, die Rechnung wächst also
mit der Gruppe. Im kostenlosen Tarif kommen Eingeladene nur als Betrachter dazu, die anderen Rollen
gibt es im bezahlten.

Die Admin-App hat ihre eigene Adresse. Dort finden Sie eine Person, erstatten eine Zahlung und sehen
im Audit-Log, wer aus Ihrem Team es war.

Zwei Dinge aus Seed habe ich auf Makerkits Startseite nicht gefunden. Die App öffnet sich ohne
Verbindung und schickt Ihre Änderungen später ab. Monitoring und Backups stehen in der
Compose-Datei. Die Backups sind aus, bis Sie ihnen
[einen Bucket und dessen Schlüssel geben](https://github.com/spy4x/seed/blob/main/docs/backups.md).
Erledigen Sie das vor dem ersten Kunden.

Die MIT-Lizenz erspart Ihnen außerdem die Lektüre von oben. Veröffentlichen Sie Ihr Produkt als Open
Source oder bauen Sie zehn Produkte für zehn Auftraggeber, eine zweite Lizenz braucht niemand.

Nun die Schwächen. Seed ist jung, und ich pflege es allein. Die Apps für
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) und
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) zeigen die Web-App in einer Hülle, und
die Desktop-App ist [noch nicht gebaut](https://github.com/spy4x/seed/issues/203).

Der Next.js SaaS Starter kann weniger. Er hat Teams mit Owner und Member, Stripe Checkout und das
Customer Portal. Angemeldet wird sich mit E-Mail und Passwort, ein Admin-Panel nennt das README
nicht. Der letzte Commit war ein Jahr alt, als ich nachsah. Die Pakete aktualisieren Sie also
selbst.

## Was kostet das Hosting zusätzlich?

Makerkits Checkliste empfiehlt Vercel, und das wichtigste Kit läuft auf Supabase. Beide haben einen
kostenlosen Tarif. Ich vergleiche die Pro-Tarife, und Vercel rechnet pro Entwickler ab. Seed läuft
auf einem einzigen gemieteten Server. Wählen Sie Server und Teamgröße:

<HostingCost server="cx23" developers={1} />

Mit einem Entwickler kostet Seed auf dem kleinsten Server 12,48 € im Monat, Vercel Pro mit Supabase
Pro 45 $. Die Serverpreise sind die von Hetzner am 3. November 2026.

Das teurere Paar nimmt Ihnen dafür Arbeit ab: Es aktualisiert sich selbst und macht die Backups. Auf
dem eigenen Server muss jemand die Updates einspielen, und dieser Jemand sind Sie.

Wie Seed auf einen Server kommt, zeigt die [Anleitung zum Deployment](/de/docs/deploy). Auch
Makerkit läuft auf einem eigenen Server, laut Checkliste mit mehr Einrichtung.

## Wann lohnt sich Makerkit?

In diesen Fällen würde ich zahlen:

- Sie wollen Supabase. Makerkits wichtigstes Kit ist darum herum gebaut, Seed hat sein eigenes
  Postgres und seine eigene Anmeldung.
- Sie wollen Next.js oder React Router. Seed ist überall Preact, auch auf der öffentlichen Website.
- Sie wollen nach Verbrauch oder über Polar abrechnen. Seed rechnet pro Mitglied ab, nur über Stripe.
- Ihr Support soll sich als Nutzer anmelden und für ihn handeln. Aus Seeds Admin-Panel kann er die
  App einer Person zwar öffnen, aber nur zum Ansehen: Ändern lässt sich dort nichts.
- Sie wollen eine App in React Native. Seeds Handy-Apps zeigen die Web-App.
- Ihr KI-Agent soll das Kit über einen MCP-Server kennenlernen. Seed gibt ihm
  [schriftliche Anweisungen und Skills](/de/docs/ai-agents). MCP-Server hat Seed auch, aber über die
  bedient ein Assistent das laufende Produkt.
- Sie wollen ein Kit mit Geschichte. Makerkit wird nach eigener Angabe seit 2022 in Vollzeit
  gepflegt.

## Wie probiere ich Seed aus, bevor ich mich entscheide?

Öffnen Sie die [Live-Demo](https://app.seedsaas.com): Ein Klick genügt, und Sie haben ein Gastkonto
mit Beispieldaten. Machen Sie, was Ihr Kunde am ersten Tag macht: ein Team anlegen, eine Notiz
schreiben, die Abrechnung öffnen. Zum Einladen brauchen Sie ein Konto mit E-Mail-Adresse, als Gast
geht das nicht. Die Demo wird jede Nacht geleert, kaputt machen können Sie dort also nichts, was mir
fehlen würde. Der Code liegt im [Repository](https://github.com/spy4x/seed).

Danach klonen Sie Makerkit Lite und nehmen sich eine Stunde dafür. Passt keines von beiden, finden
Sie weitere Kandidaten unter [Supastarter-Alternativen](/de/blog/supastarter-alternative).

[sl]: https://supastarter.dev/legal/license
