---
slug: deno-node-oder-bun-fuer-saas
language: de
translationOf: deno-vs-node-vs-bun-for-saas
title: "Deno, Node oder Bun für ein SaaS 2026: welche Runtime?"
seoTitle: "Deno vs. Node vs. Bun: welche Runtime für Ihr SaaS 2026?"
description: "Node 26 LTS ist die sichere Wahl für ein neues SaaS, Bun das schnelle All-in-one, und Denos Team stellt die Entwicklung Ende 2027 ein. Belegte Fakten."
tldr:
  - Für ein neues SaaS im Dezember 2026 ist Node 26 LTS die sichere Wahl, mit Support bis zum 30. April 2029.
  - Bun ist ein schnelles Werkzeug zum Ausführen, Installieren, Testen und Bundeln, ohne veröffentlichten Supportzeitraum und ohne Berechtigungsmodell.
  - Das Deno-Team ist im Oktober 2026 zu Cloudflare gewechselt und beendet die Entwicklung der Runtime nach einem letzten Jahr mit Fixes.
  - Schreiben Sie Code auf Webstandards, dann bleibt die Wahl umkehrbar; die Server von Seed laufen unverändert auf allen dreien.
topic: Fragen
intro: "Deno, Node oder Bun: die Wahl vor der ersten Zeile eines SaaS, und eine, die sich später teuer rückgängig machen lässt. Hier steht, was jede Runtime im Dezember 2026 bietet, jede Angabe mit Quelle, und wann welche die bessere Wahl ist."
coverAlt: "Drei verschiedene Gießkannen, eine hohe violette, eine runde graue und eine kleine anthrazitfarbene, gießen dieselbe junge violette Pflanze im Topf."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Für ein neues SaaS im Dezember 2026 nehmen Sie Node: Version 26 ist ein Long-Term-Support-Release bis zum 30. April 2029, jeder Hoster betreibt sie, und sie führt TypeScript-Dateien inzwischen direkt aus. Nehmen Sie Bun, wenn Ihnen schnelle Installationen und ein Werkzeug für alles wichtiger sind als ein langer Supportzeitraum. Deno hat die besten eingebauten Werkzeuge und das beste Berechtigungsmodell, aber sein Team ist im Oktober 2026 zu Cloudflare gewechselt und entwickelt die Runtime nach einem letzten Jahr mit Fixes nicht weiter. Ein neues Produkt würde ich heute nicht darauf beginnen.

Vorweg: Ich entwickle Seed, einen SaaS-Starter, der auf Deno begann und jetzt auf allen dreien läuft. Deno ist noch seine Standard-Runtime und sein Werkzeug, und eine Überprüfung im Januar 2027 entscheidet, ob sich das ändert. Diese Frage ist also auch meine eigene Hausaufgabe. Jede Angabe unten verlinkt ihre Quelle, geprüft habe ich alles am 19. Dezember 2026. Etwas ist veraltet? [Eröffnen Sie ein Issue](https://github.com/spy4x/seed/issues), dann korrigiere ich es.

## Wie unterscheiden sich Deno, Node und Bun auf einen Blick?

| Kriterium            | Node                          | Deno                                 | Bun                               |
| -------------------- | ----------------------------- | ------------------------------------ | --------------------------------- |
| Neueste Version      | 26.15.1 (LTS)                 | 2.9.9                                | 1.4.5                             |
| Support bis          | 30. April 2029 (Node 26)      | Etwa Oktober 2027, nur Fixes         | Kein Zeitraum veröffentlicht      |
| Gepflegt von         | Node.js-Beitragende, OpenJS   | Das Deno-Team, jetzt bei Cloudflare  | Oven, gehört Anthropic            |
| Lizenz               | MIT                           | MIT                                  | MIT, JavaScriptCore unter LGPL-2  |
| TypeScript           | Entfernt Typen, stabil        | Nativ, Typprüfung mit `deno check`   | Nativ, Typprüfung mit `bun check` |
| Paketmanager         | npm                           | `deno install`, liest `package.json` | `bun install`                     |
| Tests                | `node --test`                 | `deno test`                          | `bun test`                        |
| Formatter und Linter | Keine eingebaut               | `deno fmt`, `deno lint`              | `bun fmt`, `bun lint`             |
| Bundler              | Keiner eingebaut              | `deno bundle`                        | Eingebaut                         |
| Berechtigungen       | Flag `--permission`, optional | Alles verboten, bis Sie es erlauben  | Keine dokumentiert                |

Die Abschnitte unten nennen die Quelle jeder Zeile.

## Welche Versionen sind aktuell, und wie lange werden sie unterstützt?

**Node.** Die neueste Version ist [26.15.1](https://nodejs.org/en/about/previous-releases), und Node 26 ist seit dem 28. Oktober 2026 ein Long-Term-Support-Release (LTS). Laut [Release-Plan](https://github.com/nodejs/release#release-schedule) bekommt es Fixes bis zum 30. April 2029; Node 24 endet am 30. April 2028, Node 22 am 30. April 2027. Der Plan selbst ändert sich: Ab Node 27 erscheint eine Hauptversion pro Jahr, und jede wird LTS. Node 27 ist gerade in der Alpha-Phase und kommt im April 2027.

**Deno.** Die neueste Version ist [2.9.9](https://github.com/denoland/deno/releases) vom 9. Dezember 2026. Am 9. Oktober 2026 hat das Deno-Team [angekündigt](https://deno.com/blog/cloudflare), dass es zu Cloudflare wechselt. In seinen Worten: „We will support the Deno runtime for another year with monthly releases containing bug fixes and security updates", also noch ein Jahr monatliche Releases mit Bug- und Sicherheitsfixes. Nach diesem Jahr beendet das Team die Entwicklung der Runtime. Deno bleibt Open Source, und die Ankündigung lädt alle ein, die die Entwicklung fortführen wollen.

**Bun.** Die neueste Version ist [1.4.5](https://github.com/oven-sh/bun/releases) vom 19. November 2026. Bun veröffentlicht oft, und eine veröffentlichte Long-Term-Support-Linie habe ich nicht gefunden. Unterstützt bleiben heißt hier: nah an der neuesten Version bleiben.

## Wer pflegt welche Runtime, und unter welcher Lizenz?

Alle drei stehen unter MIT. Die [Lizenz von Node](https://github.com/nodejs/node/blob/main/LICENSE) liegt bei den Node.js-Beitragenden, und laut README unterstützt die [OpenJS Foundation](https://openjsf.org) das Projekt.

Deno steht ebenfalls unter [MIT](https://github.com/denoland/deno/blob/main/LICENSE.md). Gebaut hat es die Firma Deno, deren gesamtes Team jetzt bei Cloudflare ist, wie oben beschrieben.

Bun steht auch unter MIT, aber seine [Lizenzdatei](https://github.com/oven-sh/bun/blob/main/LICENSE.md) weist darauf hin, dass es JavaScriptCore und WebKit statisch linkt, die unter LGPL-2 stehen. Wer ein Binary mit ihnen darin bekommt, muss es deshalb mit einer veränderten Kopie neu linken können. Das zählt nur, wenn Sie Bun selbst oder ein mit `bun build --compile` gebautes Programm weitergeben; der Betrieb auf Ihrem eigenen Server ist nicht betroffen. Am 2. Dezember 2025 hat Bun [bekanntgegeben](https://bun.com/blog/bun-joins-anthropic), dass Anthropic es übernommen hat und dass Bun „stays open-source & MIT-licensed", mit demselben Team.

## Wie führt jede Runtime TypeScript aus?

Alle drei führen eine `.ts`-Datei inzwischen ohne Build-Schritt aus, und keine prüft standardmäßig die Typen.

- **Node** entfernt die Typen und führt den Rest aus. Das [Type Stripping](https://nodejs.org/api/typescript.html) ist seit 23.6.0 und 22.18.0 standardmäßig aktiv und seit 25.2.0 und 24.12.0 stabil. Syntax, die echtes Kompilieren braucht, läuft damit nicht: Enums, Namespaces mit Code, Parameter Properties und Decorators. Für die Typprüfung brauchen Sie weiterhin `tsc`.
- **Deno** behandelt TypeScript als [erstklassige Sprache](https://docs.deno.com/runtime/fundamentals/typescript/). Auch `deno run` prüft keine Typen; `deno check` tut es, im Strict Mode.
- **Bun** [führt](https://bun.com/docs) `.ts`-, `.tsx`- und `.jsx`-Dateien direkt aus, mit einem eigenen Transpiler, und [`bun check`](https://bun.com/docs/runtime/check) prüft die Typen des Projekts mit denselben Fehlern wie `tsc`.

Nutzt Ihr Code Enums, bricht Node beim Start mit einem Fehler ab; machen Sie daraus einfache Objekte oder behalten Sie einen Build-Schritt.

## Laufen meine npm-Pakete?

Auf Node ja, per Definition: npm [kommt mit](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm) den Installern von Node.

Deno sagt, in einem Repository mit `package.json` und `node_modules` [„just runs"](https://docs.deno.com/runtime/) es einfach, und jedes Paket lässt sich mit einem `npm:`-Specifier importieren.

Bun nennt sich einen direkten Ersatz für Node und [führt vor jedem Release Tausende Tests](https://bun.com/docs/runtime/nodejs-compat) aus der Testsuite von Node aus. Seine Kompatibilitätsseite markiert einige Module noch als teilweise umgesetzt, darunter `node:crypto`, `node:child_process`, `node:tls` und `node:worker_threads`. Es fehlen vor allem seltene Optionen, etwa einige Schlüsseltypen und Chiffren in `node:crypto`. Prüfen Sie die Seite trotzdem für die Module, die Ihre Pakete nutzen.

## Welche Werkzeuge sind eingebaut?

Node bringt die Runtime, npm und einen [Test-Runner](https://nodejs.org/api/test.html) mit (`node --test`, stabil). Formatter, Linter und Bundler wählen Sie selbst: meist Prettier oder Biome, ESLint, und Vite oder esbuild. Mehr Einrichtung, dafür die meiste Auswahl.

Deno bringt [Formatter, Linter und Test-Runner](https://docs.deno.com/runtime/) mit, dazu [`deno bundle`](https://docs.deno.com/runtime/reference/cli/bundle/) und [`deno compile`](https://docs.deno.com/runtime/reference/cli/compile/), das ein Programm in eine einzelne ausführbare Datei verwandelt. Eine Installation, und das Werkzeug für das ganze Projekt ist da.

Bun [bringt](https://bun.com/docs) Paketmanager, einen Jest-kompatiblen Test-Runner, Bundler, [Formatter](https://bun.com/docs/format) und [Linter](https://bun.com/docs/lint) mit. Es ist das All-in-one unter den dreien und installiert Pakete laut seinem eigenen [Installations-Benchmark](https://github.com/oven-sh/bun/tree/main/bench/install) schneller als npm, yarn und pnpm.

## Wie unterscheiden sich die Berechtigungen?

Nur Deno ist standardmäßig abgeschlossen: Code [läuft in einer Sandbox](https://docs.deno.com/runtime/fundamentals/security/) ohne Zugriff auf Dateien, Netzwerk oder Umgebungsvariablen, bis Sie ihn erlauben. Ein Worker, der nur einen Ordner lesen und ein Programm starten darf, ist eine Zeile Flags.

Node hat ein [Berechtigungsmodell](https://nodejs.org/api/permissions.html), stabil seit 23.5.0 und 22.13.0, hinter dem Flag `--permission`. Es begrenzt Dateien, Netzwerk, Kindprozesse, Worker und native Addons. Die Node-Dokumentation nennt es selbst einen „Sicherheitsgurt" für vertrauenswürdigen Code: Es „does not provide security guarantees in the presence of malicious code", schützt also nicht vor bösartigem Code.

Die Dokumentation von Bun beschreibt kein Berechtigungsmodell; ich habe sie am 19. Dezember 2026 vollständig durchsucht. Auf Bun setzen der Container und der Benutzer, unter dem es läuft, die Grenzen.

Bei einem SaaS erledigt der Container den Großteil davon, egal mit welcher Runtime. Berechtigungen der Runtime sind ein zweites Schloss, und ein billiges.

## Wo kann ich welche Runtime hosten?

Jeder Server und jeder Container betreibt alle drei, ein VPS mit Docker lässt Ihnen also die Wahl. Der Unterschied liegt bei verwalteten Plattformen:

- [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) hat verwaltete Runtimes für Node 22, 24 und 26 und keine für Deno oder Bun; die brauchen eine eigene Runtime.
- [Vercel Functions](https://vercel.com/docs/functions/runtimes) laufen standardmäßig auf Node und bieten Bun als Beta.
- Denos eigenes Hosting, Deno Deploy, läuft laut [derselben Ankündigung](https://deno.com/blog/cloudflare) noch sechs Monate und wird dann abgeschaltet, mit Hilfe beim Umzug auf Cloudflare Workers für zahlende Kunden.

## Ist Bun schneller als Node und Deno? Was die Benchmarks zeigen

Bei dem, was es misst, ja. Die [Startseite von Bun](https://bun.com/) lässt eine Hello-World-App mit Express 5.2.1 über TLS antworten, belastet mit `bombardier -c 50 -d 5s` auf einer Linux-x64-Maschine mit EPYC 9R14, Median aus drei Läufen. Ergebnis: Bun 1.4 mit 48.243 Anfragen pro Sekunde, Node 26.7.0 mit 25.181 und Deno 2.9.5 mit 19.243. Der [Code des Benchmarks](https://github.com/oven-sh/bun/tree/main/bench/express) ist öffentlich, Sie können ihn selbst laufen lassen.

Das ist Buns eigener Benchmark, und er misst genau das, was ein SaaS nie bremst. Eine echte Anfrage wartet viel länger auf die Datenbank, den Zahlungsanbieter oder den Maildienst als auf die Runtime. Ein Faktor von fast zwei bei Hello World kommt deshalb selten bei Ihren Nutzern an. Messen Sie Ihren langsamsten Endpunkt, bevor Sie nach Geschwindigkeit wählen. Spürbar ist Buns Tempo jeden Tag beim Installieren von Paketen, lokal und in der CI; dieselbe Seite hat auch einen [Installations-Benchmark](https://github.com/oven-sh/bun/tree/main/bench/install).

## Welche soll ich also nehmen?

**Node** gewinnt für die meisten Produkte. Es hat das größte Ökosystem und den größten Pool an Entwicklern, jeder Hoster betreibt es, und ein veröffentlichtes LTS-Ende sagt Ihnen, wann Sie aktualisieren müssen. Die TypeScript-Unterstützung ist inzwischen gut genug, dass das alte Argument „Node braucht einen Build-Schritt" fast weg ist.

**Bun** gewinnt, wenn Ihr Team schnelle Installationen schätzt und ein Werkzeug statt fünf will. Nehmen Sie es im Wissen, dass es keinen Supportzeitraum veröffentlicht, einige Node-Module noch teilweise fehlen und es kein Berechtigungsmodell hat.

**Deno** gewinnt bei einem Projekt, das Sie später umziehen können: Seine eingebauten Werkzeuge und Berechtigungen sind immer noch die angenehmsten der drei, und Fixes gibt es bis etwa Oktober 2027. Bei einem Produkt, das Jahre leben soll, entscheiden Sie vor dem Start, wohin Sie danach gehen.

## Wie bleibt die Wahl umkehrbar?

Schreiben Sie Ihre App gegen Webstandards: `fetch`, `Request` und `Response`, `URL`, Web Crypto, Web Streams und ES-Module. Alle drei Runtimes haben sie, also erfährt der Großteil Ihres Codes nie, worauf er läuft. Legen Sie alles Runtime-Spezifische (Dateien, Umgebungsvariablen, Subprozesse) hinter einen kleinen Adapter, dann ist ein späterer Wechsel eine Änderung am Adapter.

So arbeitet Seed. Seine API, sein Worker und seine Website starten unverändert auf Deno, Node und Bun, und die CI startet sie bei jedem Pull Request auf Node 26.13.0, Deno 2.9.7 und Bun 1.4.4. Eine Zeile in der Env-Datei, `APP_RUNTIME=node` oder `bun`, wählt die Runtime ([Doku](/de/docs/apps#runtime)). Seeds Tasks und Tests laufen weiter auf Deno, und [die Runtime-Richtlinie](https://github.com/spy4x/seed/blob/main/docs/runtime-policy.md) sagt, wann das überprüft wird. Die Geschichte des Wechsels steht in [Seed läuft jetzt auf Deno, Node und Bun](/de/blog/seed-laeuft-auf-deno-node-und-bun). Sie wählen auch ein Web-Framework? Hono läuft auf allen dreien, und [der Vergleich der Hono SaaS Boilerplates](/de/blog/hono-saas-boilerplate) zeigt die Starter, die darauf aufbauen.

Wenn Sie es laufen sehen wollen: [Seed liegt auf GitHub](https://github.com/spy4x/seed). Seine Tasks brauchen heute Deno; seine Server starten auf der Runtime, die Sie einstellen. Wechseln Sie also, wenn diese Seite veraltet ist. Das wird sie.
