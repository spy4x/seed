---
slug: wie-der-speedtest-eine-interaktive-grafik-misst
language: de
translationOf: how-the-speed-check-measures-a-live-figure
title: Wie der Speedtest einen Beitrag mit interaktiver Grafik misst
description: Warum Lighthouse einen zweiten Blogbeitrag mit einer interaktiven Grafik prüft und was die Messung über die Ladezeit verrät.
tldr:
  - Ein Beitrag mit einer interaktiven Grafik lädt zusätzliches JavaScript.
  - Der vollständige Speedtest erkennt, wenn die Grafik zu viel Rechenzeit braucht.
  - Bei einem Pull Request prüft Lighthouse nur eine Seite pro Vorlage und lässt diese Seite aus.
topic: Guides
intro: "Die meisten Beiträge bestehen aus Text. Manche enthalten eine interaktive Grafik. Warum prüfen wir auch so einen Beitrag?"
coverAlt: "Auf einem Regal stehen violette Topfpflanzen. Vor jeder Pflanze sitzt eine runde Anzeige im Bedienpult."
author: Seed
publishAt: 2026-01-03T09:00:00Z
newsletter: false
---

An diesem Beitrag misst Lighthouse die Ladezeit einer Seite mit interaktiver Grafik. Er liegt in
`apps/mpa/lighthouse/posts/` und erscheint nur während des Tests auf der Testseite.

## Warum ein zweiter Beitrag?

Ein reiner Textbeitrag kommt ohne JavaScript aus. Für die Grafik muss der Browser Code laden und
ausführen, bevor sie auf Eingaben reagiert. Auf einem langsamen Handy kann das die Seite blockieren.
Ohne diesen zweiten Beitrag bliebe das im Test unbemerkt.

<CostCalculator members={4} />

## Was wird gemessen?

| Durchlauf      | Geprüfte Seiten                                  |
| -------------- | ------------------------------------------------ |
| Pull Request   | Eine Seite pro Vorlage, jeweils einmal           |
| Merge und Tags | Alle Adressen, auch die des englischen Originals |

Die Grafik oben ist dieselbe wie in einem echten Beitrag. Die
[Übersicht zu Lighthouse](https://developer.chrome.com/docs/lighthouse/overview) erklärt, wie die
Blockierzeit in die Bewertung einfließt.

```sh
deno task lighthouse
```
