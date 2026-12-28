---
slug: financy-auf-seed-neu-bauen-teil-1
language: de
translationOf: rebuilding-financy-on-seed-part-1
title: "Pursekin auf Seed neu bauen, Teil 1: ein echtes Produkt"
seoTitle: "Pursekin auf Seed neu bauen: ein Produkt auf einem SaaS-Starter"
description: "Kann ein echtes Produkt mit einem SaaS-Starter beginnen und dessen Updates weiter übernehmen? Ich probiere es mit meinem Finanztracker Pursekin aus."
tldr:
  - "Ja, ein Produkt kann als Kopie von Seed beginnen und weiter dessen Updates übernehmen. Mein Open-Source-Finanztracker Pursekin tut es."
  - "Bis zum ersten Abgleich hatten sich in Seed 616 Dateien geändert, und er lief ohne Konflikt durch. Namen und Farbe hatte Pursekin da schon gewechselt."
  - "Was jedes Produkt braucht, entsteht zuerst in Seed. In Pursekin bleibt, was mit Geld zu tun hat."
  - "Am 9. November konnte man in Pursekin noch keine Ausgabe eintragen. Heute läuft es, und die Demo ist offen."
topic: Öffentlich gebaut
intro: "Ich habe den Code von Pursekin, meinem Open-Source-Finanztracker, weggeworfen und mit einer Kopie von Seed neu angefangen. Einen Tag später hatten sich in Seed schon 616 Dateien geändert. Ich glich ab, ganz ohne Konflikt. Hier steht, wie die Kopie entstand, was stattdessen in Seed landete und welche zwei Lücken ich in meiner eigenen Anleitung fand."
coverAlt: "Eine junge violette Pflanze wird aus einem gesprungenen grauen Topf in einen neuen violetten Topf gesetzt und von einer großen violetten Pflanze daneben mit Wasser versorgt."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

Man kann ein echtes Produkt auf einem SaaS-Starter bauen und dessen Updates weiter übernehmen. Ich
mache das gerade mit [Pursekin](https://github.com/spy4x/pursekin), meinem kostenlosen
Open-Source-Finanztracker (AGPL-3.0) für eine Person oder eine Familie. Bis zum 1. Dezember 2026
hieß er Financy.

Am 3. November 2026 fing Pursekin als Kopie von Seed neu an. Bis zum nächsten Tag hatten sich in
Seed 616 Dateien geändert. Der erste Abgleich lief ohne einen einzigen Konflikt durch.

Beide Repositorys sind öffentlich, Sie können also mit git nachzählen.

## Warum Pursekin neu bauen statt reparieren?

Das erste Pursekin begann im April 2025 und wuchs auf 157 Commits. Es führte Konten in mehreren
Währungen, rechnete zwischen ihnen um und hatte End-to-End-Tests.

Es enthielt auch viel Code, dem ich nicht mehr traue. Vieles entstand in Eile mit den KI-Modellen
von damals, und das sieht man. Struktur, Zustandsverwaltung und Abgleich hätte ich alle umbauen
müssen.

Und es fehlte viel. Ein Finanztracker für einen Haushalt braucht Anmeldung mit zweitem Faktor,
Gruppen mit Rollen, Live-Updates, einen Offline-Modus und einen Adminbereich, bevor jemand die erste
Ausgabe einträgt. Das meiste davon hatte ich im Oktober gerade
[in Seed gebaut](/blog/whats-new-in-seed-october-2026) (auf Englisch). Es in Pursekin noch einmal zu
schreiben wäre genau der Fehler, den Seed verhindern soll.

Der alte Code liegt deshalb eingefroren im Branch
[`legacy`](https://github.com/spy4x/pursekin/tree/legacy). Dort schaue ich nach, was Pursekin
konnte, und übernehme nichts davon, nicht einmal eine Hilfsfunktion. Aus einer Geldregel, die ich
dort finde, wird erst ein Test und dann neuer Code.

## Wie hat Pursekin aus Seed angefangen?

Mit einem einzigen Pull Request, [pursekin#83](https://github.com/spy4x/pursekin/pull/83). Er
enthält die Dateien von Seed, und 19 davon weichen ab, damit die Kopie zu Pursekin wird. So lassen
sie sich auflisten:

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

Das meiste ist wenig überraschend: die Lizenz AGPL-3.0 mit dem MIT-Hinweis von Seed daneben, eine
README, die zugibt, dass die App nicht fertig ist, die Produktdokumente, die Regeln für Agenten.
Eine Änderung vergisst man leicht. Die Release-Pipeline bekam einen eigenen Image-Namen, damit ein
Release von Pursekin nie die Images von Seed überschreibt.

Zwei kleine Dateien machen den Abgleich möglich. In `.seed/commit` steht der Seed-Commit, dem die
Kopie entspricht. In `.seed/skip` stehen die Pfade, die Pursekin nie von Seed übernimmt, etwa die
README.

Ein Abgleich ist dann ein `git diff` von diesem Commit bis zum aktuellen `main` von Seed,
eingespielt mit einem Drei-Wege-Merge. Alle Schritte stehen in
[Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates)
(auf Englisch).

## Hat der erste Abgleich wirklich funktioniert?

Ja, und Pursekin war da schon keine unberührte Kopie mehr.
[pursekin#123](https://github.com/spy4x/pursekin/pull/123) hatte ihm in 32 Dateien einen Namen, ein
Portemonnaie als Icon und Blau statt des Violetts von Seed gegeben. Ein Abgleich, der nur vor der
ersten eigenen Änderung klappt, beweist nichts.

Dann holte [pursekin#127](https://github.com/spy4x/pursekin/pull/127) was Seed seit der Kopie
gemergt hatte, und `git apply --3way` hatte nichts zu beanstanden. Pursekin bekam:

- die Anmeldung mit einem Code per E-Mail;
- die Möglichkeit, neben dem Monatspreis einen Jahrespreis anzubieten;
- eine Zeitzone für die ganze Gruppe;
- API und Worker auf Node und Bun, zusätzlich zu Deno;
- eine Einstellung, ab wo das Changelog eines Produkts beginnt.

Ein Schritt blieb Handarbeit. Seed hatte gerade `AGENTS.seed.md` bekommen, die Regeln für das eigene
Repository. Pursekin löschte die Datei und trug sie in `.seed/skip` ein, damit kein späterer
Abgleich sie zurückbringt.

So glatt lief es seitdem nicht immer.
[Der Abgleich vom 28. Dezember](https://github.com/spy4x/pursekin/pull/1109) hatte einen Konflikt in
einem Browsertest, dort behielt Pursekin seine eigene Fassung.

## Was gehört in Seed statt in Pursekin?

Alles, was auch ein anderes SaaS braucht. Code, den jedes Projekt nutzen könnte, kommt in die
gemeinsamen Bibliotheken `@spy4x/*`. Code, den jedes Produkt auf Seed braucht, kommt in Seed.
Pursekin behält, was mit Geld zu tun hat: Konten, Buchungen, Budgets, Kurse.

Eine lokale Zwischenlösung, die „später umzieht“, lasse ich nicht zu. Mit „später“ fängt ein Fork
an, sich zu entfernen.

Drei Punkte aus der Liste oben sind so entstanden. Pursekin brauchte eine jährliche Abrechnung. Ein
Haushalt braucht eine gemeinsame Zeitzone, damit der Monat für alle im selben Moment endet. Und ein
Changelog sollte nicht mit den Commits einer App beginnen, die ich gerade weggeworfen habe.

Beim Neubau sind mir auch zwei Lücken in meiner eigenen Anleitung aufgefallen. Sie ließ Sie den
neuesten Commit von Seed eintragen, der neuer sein kann als Ihre Kopie. Der erste Abgleich hätte die
Commits dazwischen stillschweigend übersprungen. Und in meiner Liste, was von der Website von Seed
wegmuss, fehlten mehrere Dateien.

Beides ist [behoben](https://github.com/spy4x/seed/pull/811), und die [Anleitung](/de/docs/products)
erklärt jetzt, wie Sie den Commit finden, dem Ihre Kopie wirklich entspricht.

## Was ist noch nicht fertig?

Am 9. November: das meiste. Pursekin hatte Konten und eine Gesamtsumme für den Haushalt, aber eine
Buchung ließ sich nirgends eintragen. Das kam am 13. November mit
[pursekin#214](https://github.com/spy4x/pursekin/pull/214).

Auch der Name musste weg. [pursekin#126](https://github.com/spy4x/pursekin/issues/126) fragte, ob es
bei Financy bleibt. Am 8. November sagte ich nein, seit dem 1. Dezember heißt es Pursekin.

Am 28. Dezember läuft es, und Sie können sich durch [die Demo](https://demo.pursekin.com) klicken.
Das Release zum Start liegt noch vor mir, und
[die offenen Issues](https://github.com/spy4x/pursekin/issues) zeigen, was im Weg steht.

## Dranbleiben

[Beobachten Sie das Repository](https://github.com/spy4x/pursekin), dann sehen Sie jeden Pull
Request. Teil 2 kommt per E-Mail, wenn Sie den Blog abonnieren.

Sie fangen selbst ein Produkt an? Pursekin folgt [derselben Anleitung](/de/docs/products). Scheitert
ein Schritt bei Ihnen, [öffnen Sie ein Issue](https://github.com/spy4x/seed/issues). Über zwei
Lücken darin bin ich selbst gestolpert, die nächste teile ich gern.
