---
slug: beste-open-source-saas-boilerplates
language: de
translationOf: best-open-source-saas-boilerplates
title: "Die besten Open-Source-SaaS-Boilerplates 2026"
seoTitle: "Beste Open-Source-SaaS-Boilerplates 2026 im Vergleich"
description: "Zehn Open-Source-SaaS-Boilerplates, Stand 19. Dezember 2026: Lizenz, Stack, Sterne, letzter Commit und welche zu Next.js, Rails, Laravel oder Django passt."
tldr:
  - Die eine beste Open-Source-SaaS-Boilerplate gibt es nicht. Die beste ist gepflegt und in dem Stack geschrieben, den Sie schon kennen.
  - Rails, Bullet Train. Laravel, Wave. Django, Apptension. React Router, Epic Stack. Wasp, Open SaaS. SAML-SSO mit Next.js, BoxyHQ.
  - Der Next.js SaaS Starter und create-t3-app haben seit einem Jahr keinen Commit auf ihrem Hauptbranch.
  - Seed, das ich baue, passt zu Teams, die pro Mitglied zahlen, auf Ihrem eigenen Server. Es hat 33 Sterne und einen Maintainer.
topic: Fragen
intro: "Zehn Open-Source-SaaS-Boilerplates, eine Frage: Welche ist die beste? Ihr Stack entscheidet mehr als die Sterne, also hier jede mit Lizenz, letztem Commit und für wen sie passt."
coverAlt: "Zehn junge Pflanzen verschiedener Arten, jede in ihrem eigenen schlichten Topf, auf einem gebogenen Holzregal, in der Mitte ein violetter Keimling in einem violetten Topf."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Die beste Open-Source-SaaS-Boilerplate ist die, die noch gepflegt wird und in dem Stack geschrieben
ist, den Sie schon kennen. Stand 19. Dezember 2026 heißt das: Bullet Train für Rails, Wave für
Laravel, Apptension SaaS Boilerplate für Django, der Epic Stack für React Router, Open SaaS für Wasp
und BoxyHQ, wenn die Kunden eines JavaScript-Teams SAML-SSO verlangen. Für Next.js besteht kein
kostenloses Kit alle meine Prüfungen; am nächsten kommt ixartz SaaS Boilerplate. Seed ist die Wahl
für ein Produkt, das Teams pro Mitglied bezahlen, auf Ihrem eigenen Server.

Ich baue Seed, also bin ich nicht neutral. Jede Angabe zu einem anderen Projekt verlinkt ihre
Quelle, und ich habe alles am 19. Dezember 2026 geprüft. Etwas ist veraltet?
[Eröffnen Sie ein Issue](https://github.com/spy4x/seed/issues), und ich korrigiere es.

## Woran habe ich „die beste“ gemessen?

Vier Fragen, in dieser Reihenfolge:

1. **Ist das ganze Kit offen?** Eine MIT- oder Apache-2.0-Lizenz, und Anmeldung, Teams und
   Abrechnung liegen nicht hinter einer Bezahlversion.
2. **Bringt es die SaaS-Bausteine mit?** Anmeldung, Teams oder Organisationen, Abrechnung, einen
   Admin-Bereich.
3. **Lebt es?** Ein Commit auf dem Hauptbranch in den letzten sechs Monaten, am besten von einem
   Menschen und nicht nur von einem Bot, der Abhängigkeiten hochzieht.
4. **Wie viele nutzen es?** GitHub-Sterne, als grobes Zeichen dafür, wie viele Leute vor Ihnen über
   Ihren Bug gestolpert sind.

Die Sterne stehen mit Absicht am Ende. Ein Stern kostet einen Klick, ein Commit einen Abend.

Die zehn unten sind die Open-Source-Starter, die fallen, wenn diese Frage aufkommt. Bezahlte Kits
wie ShipFast und Makerkit stehen auf [der Vergleichsseite](/de/compare). Was jedes kostenlose Kit
weglässt und welche Gratisversionen eigentlich eine Probe einer Bezahlversion sind, steht im
[Leitfaden zur kostenlosen SaaS-Boilerplate](/de/blog/saas-boilerplate-kostenlos); hier wiederhole
ich das nicht.

## Alle zehn im Überblick

Geprüft am 19. Dezember 2026, nach Sternen sortiert.

| Starter                            | Stack                                      | Lizenz     | Sterne | Letzter Commit          |
| ---------------------------------- | ------------------------------------------ | ---------- | ------ | ----------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma oder Drizzle][t3-r] | MIT        | 29.264 | [13. Dez. 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp: React, Node.js, Prisma][os-r]       | MIT        | 16.616 | [17. Dez. 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]       | MIT        | 16.302 | [11. Dez. 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]            | MIT        | 7.506  | [21. Aug. 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]                | MIT        | 6.543  | [14. Dez. 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]     | MIT        | 5.550  | [18. Dez. 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]        | Apache-2.0 | 4.973  | [8. Mai 2026][boxy-c]   |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]       | MIT        | 3.036  | [18. Dez. 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                      | MIT        | 1.894  | [25. Nov. 2026][bt-c]   |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]           | MIT        | 33     | [19. Dez. 2026][seed-c] |

Lizenz und Sterne stammen von der GitHub-Seite des jeweiligen Repositorys (der Link am Namen), der
Stack aus README oder Doku (der Link am Stack) und der letzte Commit aus der Commit-Liste des
Hauptbranches (der Link am Datum). Ich habe den letzten Commit genommen und nicht GitHubs „last
pushed", denn das verschiebt schon ein Push auf irgendeinen Nebenbranch.

## Welche werden noch gepflegt?

Sieben von zehn hatten in den letzten sechs Monaten einen Commit auf dem Hauptbranch. Zwei sind seit
einem Jahr still:

- **Next.js SaaS Starter.** Sein letzter Commit, am 11. Dezember 2025, hob Next.js wegen einer
  Sicherheitslücke an ([CVE-2025-55182][next-c]).
- **create-t3-app.** Sein letzter Commit, am 13. Dezember 2025, war ein Sicherheitsupdate für React
  und Next.js.

Der zehnte, BoxyHQ, bekam seinen letzten Commit am 8. Mai 2026, ein Update von Dependabot: knapp
hinter meiner Sechs-Monats-Grenze. Auch der letzte Commit von Wave stammt von Dependabot, das frische
Datum schmeichelt ihm also ein wenig.

Ein stilles Repository ist kein totes. Ein kleiner Starter, den man einmal kopiert, kann schlicht
fertig sein. Aber Next.js bewegt sich alle paar Monate, und einen stillstehenden Next.js-Starter
aktualisieren Sie am ersten Tag selbst.

Damit hat Next.js, der beliebteste Stack der Liste, keinen klaren Sieger. Seine zwei stillen Kits
stehen oben, BoxyHQ liegt hinter der Grenze, und ixartz behält die Abrechnung seinen Bezahlversionen
vor.

## Welche ist die beste für Ihren Stack?

**Ruby on Rails: Bullet Train.** Es nennt sich ein MIT-lizenziertes Rails-Framework und bringt Teams
mit Einladungen, Rollen, ausgehende Webhooks und eine REST-API mit ([Website][bt-site]). Die
Abrechnung steckt in eigenen Gems, die kürzlich offengelegt wurden und vorerst aus Git installiert
werden ([Abrechnungsdoku][bt-bill]). Wer Rails schreibt, findet hier nichts Besseres.
[Seed vs. Bullet Train](/de/compare/bullet-train).

**Laravel: Wave.** Eine Laravel-App mit Abo-Plänen, Rollen und Rechten, Admin-Bereich, Blog und API
([README][wave-r]); der Admin-Bereich ist mit Filament gebaut ([composer.json][wave-comp]). Abgerechnet
wird über Stripe oder Paddle, wählbar in der Konfiguration ([Config][wave-conf]).

**Django: Apptension SaaS Boilerplate.** Ein React-Frontend auf einer Django- und GraphQL-API, mit
Mandanten, Stripe, Single Sign-on über SAML und OIDC und dem Django-Admin, ausgerollt auf AWS
([README][app-r]). Für ein Python-Team ist es das stärkste kostenlose Kit, das ich kenne.

**React Router oder Remix: der Epic Stack.** Kent C. Dodds' meinungsstarker Starter: SQLite mit
LiteFS, Deployment auf Fly.io und rollenbasierte Rechte ([Features][epic-r]). Die Doku spricht noch
von Remix, die `package.json` steht auf React Router 7, zu dem [Remix geworden ist][remix]. Abrechnung
fehlt: Die Feature-Liste führt Stripe unter dem, was wahrscheinlich später kommt.

**Wasp: Open SaaS.** React, Node.js und Prisma unter dem Wasp-Framework, mit Stripe, Polar oder
Lemon Squeezy, einem Admin-Dashboard und einem Deployment auf Railway oder Fly.io mit einem Befehl
([README][os-r]). Die Wahl, wenn Sie an Einzelnutzer verkaufen und Wasp mögen.
Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und [schließt am 31. März 2027][lemon].
[Seed vs. Open SaaS](/de/compare/open-saas), dazu
[Alternativen zu Open SaaS](/de/blog/open-saas-alternativen).

**Firmenkunden, die SSO verlangen: BoxyHQ SaaS Starter Kit.** Next.js, Prisma und Postgres, mit
SAML-SSO und Verzeichnis-Synchronisation, Webhooks, Audit-Log und Stripe ([README][boxy-r]). Das
einzige Kit der Liste unter Apache-2.0. SAML hat Apptension auch, aber in Django. Für ein
JavaScript-Team, das die Sicherheitsprüfung eines großen Kunden bestehen muss, ist BoxyHQ seine
stillen Monate wert.

**Next.js mit Teams und Übersetzungen: ixartz SaaS Boilerplate.** Anmeldung über Clerk,
Organisationen mit Rollen, Übersetzungen und Drizzle mit PostgreSQL, SQLite oder MySQL
([README][ix-r]). Stripe gibt es nur in den Bezahlversionen.
[Seed vs. ixartz](/de/compare/ixartz-saas-boilerplate).

**Next.js, klein und lesbar: der Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout und zwei
Rollen, Owner und Member ([README][next-r]). An einem Nachmittag gelesen, aber denken Sie an das
stille Jahr oben. [Seed vs. Next.js SaaS Starter](/de/compare/nextjs-saas-starter), dazu
[Alternativen dazu](/de/blog/nextjs-saas-starter-alternativen).

**tRPC-Fans: create-t3-app.** Ein Kommandozeilenwerkzeug, das eine durchgehend typsichere
Next.js-App anlegt, mit tRPC, Prisma oder Drizzle und NextAuth.js zur Auswahl ([README][t3-r]). Ein
Fundament, kein SaaS-Kit: Teams und Abrechnung bauen Sie selbst.
[Seed vs. create-t3-app](/de/compare/create-t3-app).

## Wo passt Seed hin?

Seed ist für ein Produkt, das Teams pro Mitglied bezahlen, auf einem Server, den Sie mieten. Die API
ist Hono, App und Website sind Preact, die Daten liegen in Postgres, alles in Docker Compose auf
einer Maschine. Derselbe Code läuft auf Deno, Node oder Bun, gewählt mit einer Zeile in der
env-Datei ([README][seed-r]).

Schon drin: Gruppen mit Rollen vom Betrachter bis zum Eigentümer, Stripe-Abrechnung pro Mitglied mit
Gratis-Plan und 14 Tagen Testphase, ein Admin-Bereich auf eigenem Host und neun Sprachen, Arabisch
von rechts nach links. Wenn Sie sich schon für Hono entschieden haben, vergleicht
[die Seite zur Hono-SaaS-Boilerplate](/de/blog/hono-saas-boilerplate) Seed mit den anderen
Hono-Kits.

Die Schwächen: 33 Sterne, ein Maintainer (ich) und eine kurze Geschichte. Stripe ist der einzige
Zahlungsanbieter, und es braucht einen Server; ein Team, das auf Vercel deployt, ist mit einem der
Next.js-Kits oben besser bedient.

Sie können alles in der [Live-Demo](https://app.seedsaas.com) ohne Anmeldung durchklicken oder eines
der anderen neun nehmen, das Ihre Sprache spricht. Liebe Rails-Leute: Ich weiß, das hatten Sie
sowieso vor.

[t3]: https://github.com/t3-oss/create-t3-app
[t3-r]: https://github.com/t3-oss/create-t3-app#readme
[t3-c]: https://github.com/t3-oss/create-t3-app/commits/main
[os]: https://github.com/wasp-lang/open-saas
[os-r]: https://github.com/wasp-lang/open-saas#readme
[lemon]: https://www.lemonsqueezy.com/
[os-c]: https://github.com/wasp-lang/open-saas/commits/main
[next]: https://github.com/nextjs/saas-starter
[next-r]: https://github.com/nextjs/saas-starter#readme
[next-c]: https://github.com/nextjs/saas-starter/commits/main
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[ix-r]: https://github.com/ixartz/SaaS-Boilerplate#readme
[ix-c]: https://github.com/ixartz/SaaS-Boilerplate/commits/main
[wave]: https://github.com/thedevdojo/wave
[wave-r]: https://github.com/thedevdojo/wave#readme
[wave-c]: https://github.com/thedevdojo/wave/commits/main
[wave-conf]: https://github.com/thedevdojo/wave/blob/main/config/wave.php
[wave-comp]: https://github.com/thedevdojo/wave/blob/main/composer.json
[epic]: https://github.com/epicweb-dev/epic-stack
[epic-r]: https://github.com/epicweb-dev/epic-stack/blob/main/docs/features.md
[epic-c]: https://github.com/epicweb-dev/epic-stack/commits/main
[remix]: https://remix.run/blog/merging-remix-and-react-router
[boxy]: https://github.com/boxyhq/saas-starter-kit
[boxy-r]: https://github.com/boxyhq/saas-starter-kit#readme
[boxy-c]: https://github.com/boxyhq/saas-starter-kit/commits/main
[app]: https://github.com/apptension/saas-boilerplate
[app-r]: https://github.com/apptension/saas-boilerplate#readme
[app-c]: https://github.com/apptension/saas-boilerplate/commits/master
[bt]: https://github.com/bullet-train-co/bullet_train
[bt-r]: https://github.com/bullet-train-co/bullet_train#readme
[bt-c]: https://github.com/bullet-train-co/bullet_train/commits/main
[bt-site]: https://bullettrain.co/
[bt-bill]: https://bullettrain.co/docs/billing/stripe
[seed]: https://github.com/spy4x/seed
[seed-r]: https://github.com/spy4x/seed#readme
[seed-c]: https://github.com/spy4x/seed/commits/main
