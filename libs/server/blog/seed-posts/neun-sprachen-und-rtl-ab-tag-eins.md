---
slug: neun-sprachen-und-rtl-ab-tag-eins
language: de
translationOf: nine-languages-and-right-to-left-from-day-one
title: "SaaS mehrsprachig ab Tag eins: neun Sprachen und Arabisch von rechts nach links"
seoTitle: "SaaS mehrsprachig: neun Sprachen und RTL ab Tag eins"
description: "Wie ein Produkt auf Seed vom ersten Tag an in neun Sprachen läuft, Arabisch von rechts nach links eingeschlossen, und welche Tests verhindern, dass ein fehlender Text oder ein falscher Abstand live geht."
tldr:
  - Die App, das Admin-Panel, die Website und die E-Mails von Seed gibt es in neun Sprachen, Arabisch eingeschlossen, mit rund 3.900 Texten pro Sprache.
  - Ein Test bricht den Build ab, wenn ein Text fehlt, veraltet ist oder einen Platzhalter verloren hat. Ein zweiter lehnt Abstände „links“ oder „rechts“ ab, die sich für Arabisch nicht umdrehen.
  - Die Sprache ist eine Einstellung der Person, auf dem Server gespeichert und unabhängig von Datumsformat, Zeitzone und Uhr.
  - Eine zehnte Sprache ist ein Listeneintrag, eine Datei pro Katalog und ein paar Ladezeilen.
topic: Im Detail
intro: "Seed spricht ab dem ersten Commit neun Sprachen, Arabisch von rechts nach links eingeschlossen. Die Kataloge bleiben vollständig, weil Tests eine fehlende Übersetzung vor dem Release stoppen."
coverAlt: "Ein violetter Globus, umgeben von leeren Sprechblasen, mit Pfeilen, die in beide Richtungen um ihn kreisen."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T20:00:00Z
newsletter: false
---

Wer ein SaaS mehrsprachig bauen will, mit Arabisch von rechts nach links, und es später nicht neu
schreiben möchte, fängt beim ersten Screen an und lässt Tests aufpassen. „Übersetzen wir später“
heißt „übersetzen wir nie“. Seed läuft in neun Sprachen: Deutsch, Englisch, Russisch, Spanisch,
brasilianisches Portugiesisch, Arabisch, Französisch, Japanisch und vereinfachtes Chinesisch. Das
gilt für die App, das Admin-Panel, die Website und die E-Mails. Auf Arabisch dreht sich das ganze
Layout um.

## Warum ab Tag eins?

Weil „später“ heißt, jeden Screen zweimal anzufassen. Jeden fest eingebauten Text, jedes von Hand
gebaute Datum und jedes `margin-left` musst du dann suchen, in Code, der bis dahin voller Features
ist.

Von Anfang an übersetzt, bekommt ein neuer Screen seine Texte, während er entsteht. Das dauert ein
paar Minuten. Aufgeschoben wird daraus ein Projekt, das keiner anfangen will.

Es gibt auch einen einfacheren Grund. Die meisten Menschen im Netz lesen nicht zuerst Englisch, und
ein Produkt in ihrer Sprache hat einen Vorsprung.

## Wo liegen die Texte?

Jedes Wort auf den Screens von Seed steht in einem Katalog, eine TypeScript-Datei pro Bereich und
Sprache: `i18n/app/de.ts`, `i18n/site/ja.ts` und so weiter. Englisch ist die Quelle, alle anderen
Dateien haben dieselben Schlüssel. Am 2. November 2026 hatte jede Sprache rund 3.900 Texte:

| Bereich     | Texte pro Sprache |
| ----------- | ----------------: |
| Die App     |             1.503 |
| Admin-Panel |             1.487 |
| Website     |               682 |
| Fehlercodes |               164 |
| E-Mails     |                79 |

Die Komponenten aus preact-components bringen zusätzlich ihre eigenen Kataloge mit.

Die App lädt nur deine Sprache, als eigene kleine Datei. Wer Deutsch liest, lädt nie Japanisch
herunter.

## Was verhindert, dass eine Übersetzung veraltet?

Ein Test, `i18n/i18n.test.ts`. Er schlägt fehl, wenn:

- in einer Sprache ein Text fehlt oder einer übrig ist, den es auf Englisch nicht mehr gibt;
- sich das Englisch geändert hat, nachdem übersetzt wurde (jede Sprache hat eine Lock-Datei, die
  festhält, aus welchem Englisch übersetzt wurde);
- eine Übersetzung einen Platzhalter wie `{count}` oder ein Tag um einen Link verloren oder falsch
  geschrieben hat;
- einem Plural eine Form fehlt, die die Sprache braucht: Arabisch hat sechs davon;
- kein Code einen englischen Text mehr verwendet.

Ein Button mit der Aufschrift `Notes.create` geht also nicht live. Ein deutscher Screen, der dem
englischen eine Woche hinterherhinkt, auch nicht.

## Was kostet Rechts-nach-links wirklich?

Weniger als befürchtet, solange das Layout nie „links“ oder „rechts“ sagt. Die Styles von Seed
nennen logische Seiten, „Anfang“ und „Ende“. Auf einer Seite von links nach rechts ist der Anfang
links, auf Arabisch rechts, und das Umdrehen erledigt der Browser.

Ich traue mir nicht zu, auf jedem Screen daran zu denken, also tut es ein Test.
`tests/spacing.test.ts` geht durch alle Apps und schlägt bei jeder Abstandsklasse fehl, die eine
physische Seite nennt.

Die Seite setzt `dir` nach der Sprache: die Website auf dem Server, die App in dem Moment, in dem
du umschaltest.

Zwei weitere Details tun spät weh, wenn du sie auslässt. Ein Satz wie „Anna hat dich in die Gruppe
Team eingeladen“ mischt auf Arabisch zwei Richtungen, und ein lateinischer Name kann die
Satzzeichen auf die falsche Seite ziehen. Seed setzt Werte von Nutzern in `<bdi>`, das ihre
Richtung vom restlichen Text trennt.

Das andere Detail sind Datumsangaben. Jedes Datum auf jedem Screen läuft durch einen einzigen
Formatierer, und `tests/no-direct-date-format.test.ts` schlägt bei jedem direkten Aufruf von
`toLocaleString()` fehl.

## Sprache, Regionalformat und Uhr sind drei Einstellungen

Die Sprache wird mit dem Profil auf dem Server gespeichert, also gilt sie auf allen Geräten und in
jeder E-Mail. Regionalformat, Zeitzone und 12- oder 24-Stunden-Uhr sind eigene Einstellungen.

Eine Engländerin in Berlin will englische Texte und `03.11.2026`. Ein Wiener in Bangkok will
Deutsch und die Uhrzeit von Bangkok. Bindest du das alles an eine Einstellung, sieht die Hälfte
deiner Nutzer das falsche Datum.

Auf der Website steht die Sprache in der Adresse (`/de/pricing`, `/ar/pricing`). Nichts leitet
nach Browser oder IP weiter, und jede Seite sagt Suchmaschinen, welche Sprachversionen es gibt.

## Wer übersetzt?

KI-Agenten, nach einem schriftlichen Leitfaden, `i18n/TRANSLATING.md`. Er legt den Ton jeder
Sprache fest: Auf Deutsch wird geduzt. Sein Glossar gibt jedem Ding überall denselben Namen, und
seine wichtigste Regel lautet, die Situation zu übersetzen, in der die Leserin gerade steckt.

Ein zweiter Agent übersetzt jede neue Übersetzung zurück ins Englische und vergleicht den Sinn.
Holprige Formulierungen korrigiere ich selbst.

Ein professionelles Übersetzungsbüro ist das nicht, und ich tue auch nicht so. Ich veröffentliche
es trotzdem lieber als einen Screen, den niemand lesen kann.

## Wie viel Arbeit ist eine zehnte Sprache?

Ein Eintrag in der Liste der Sprachen, eine Katalogdatei pro Bereich und ein paar Zeilen in jeder
App, die sie laden. Danach listen die Tests jeden Text auf, der der neuen Sprache noch fehlt, und
bleiben rot, bis sie vollständig ist.

## Stell die Demo auf Arabisch

Öffne die [Demo](https://app.seedsaas.com), geh in dein Profil und stell die Sprache auf Arabisch.
Die ganze App dreht sich um; stell danach zurück auf Deutsch. Der
[Code](https://github.com/spy4x/seed) dahinter steht unter MIT-Lizenz.
