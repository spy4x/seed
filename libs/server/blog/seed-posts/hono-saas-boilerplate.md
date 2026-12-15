---
slug: hono-saas-boilerplate
language: de
translationOf: hono-saas-starter
title: "Hono SaaS Boilerplate: was Sie nehmen, wenn Hono schon gesetzt ist"
seoTitle: "Hono SaaS Boilerplate: kostenlose Starter im Vergleich"
description: "Hono ist ein Web-Framework, kein SaaS-Starter. Hier sind die kostenlosen Hono-Starter mit Login, Teams und Abrechnung, jede Angabe mit Quelle, und wann ein anderer besser passt."
tldr:
  - Hono ist ein Web-Framework. create-hono liefert einen Server, aber keinen Login, keine Teams und keine Abrechnung.
  - Auf Cloudflare Workers ist React Starter Kit der größte kostenlose SaaS-Starter mit Hono, MIT, mit Organisationen und Stripe.
  - Auf dem eigenen Server ist Seed kostenlos und MIT, mit Hono, Preact und Postgres, auf Deno, Node oder Bun.
  - Ein Team, das auf Next.js, Django oder Laravel setzt, fährt mit einem Starter im eigenen Framework besser.
topic: Fragen
intro: "Sie haben Hono für die API gewählt und wollen jetzt den langweiligen Teil fertig haben: Login, Teams, Abrechnung, einen Admin-Bereich. Hono liefert das nicht, mit Absicht. Hier steht, wer es liefert und wann Sie welchen nehmen."
coverAlt: "Eine violette Flamme allein in einer Steinschale auf blankem Boden, daneben ein Glasgewächshaus voller violetter Pflanzen mit derselben Flamme in der Mitte."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono ist ein Web-Framework, kein SaaS-Boilerplate: `npm create hono` gibt Ihnen einen Server mit Routen und Middleware, aber keinen Login, keine Teams und keine Abrechnung. Für einen Hono-SaaS-Starter, der das schon mitbringt, entscheidet der Ort, an dem er laufen soll. Auf Cloudflare Workers ist React Starter Kit die größte kostenlose Option (MIT, Organisationen, Stripe). Auf Ihrem eigenen Server passen SaaSWeave und Seed, beide kostenlos und MIT, und nur bei Seed läuft derselbe Code auf Deno, Node oder Bun.

Ich entwickle Seed, bin also nicht neutral. Jede Angabe zu einem anderen Projekt verlinkt ihre Quelle, und ich habe alles am 7. Dezember 2026 geprüft. Etwas ist veraltet? [Eröffnen Sie ein Issue](https://github.com/spy4x/seed/issues), dann korrigiere ich es.

## Ist Hono selbst schon ein SaaS-Starter?

Nein, und das will es auch nicht sein. [Hono](https://github.com/honojs/hono) beschreibt sich als kleines, einfaches und schnelles Web-Framework auf Webstandards, und derselbe Code läuft auf Cloudflare Workers, Deno, Bun, Node.js und mehr. MIT-Lizenz, rund 33.370 Sterne auf GitHub.

Was Hono Ihnen zum Start gibt:

- [`create-hono`](https://github.com/honojs/create-hono), also den Befehl `npm create hono@latest`. Er nimmt eine der [Startvorlagen](https://github.com/honojs/starter/tree/main/templates), dreizehn Stück, fast alle eine pro Plattform: Cloudflare Workers, Bun, Deno, Node.js, Vercel, AWS Lambda und so weiter. Jede ist ein kleiner Server für ihre Plattform.
- [HonoX](https://github.com/honojs/honox), ein Meta-Framework auf Hono und Vite mit dateibasiertem Routing und Islands. Laut README steckt es in der Alpha-Phase, mit Breaking Changes innerhalb derselben Hauptversion.

Beides ist ein gutes Fundament, und keins hat ein Konto, eine Session oder einen Preis. Genau diese Lücke füllt ein SaaS-Starter: die Wochen für Login, Teams, Rollen, Abrechnung und Admin-Bereich vor Ihrem ersten echten Feature.

## Welche kostenlosen SaaS-Boilerplates gibt es für Hono?

Ich habe auf GitHub nach „hono saas starter“, „hono saas boilerplate“, „hono saas template“ und „hono boilerplate“ gesucht, in Namen, Beschreibungen und READMEs der Repositories, und jeweils die ersten 30 Treffer gelesen. Die Tabelle enthält jeden SaaS-Starter daraus, dessen API Hono ist und der Login plus Teams oder Abrechnung mitbringt, mit offener Lizenz, mindestens fünf Sternen und einem Commit seit September 2026. Seed kam in diesen Suchen nicht vor; es steht hier, weil es meins ist. Die meisten Treffer für „hono boilerplate“ waren API-Vorlagen ohne Login und Abrechnung.

| Starter                          | Läuft auf                           | Teams                     | Abrechnung           | Sterne | Letzter Commit |
| -------------------------------- | ----------------------------------- | ------------------------- | -------------------- | ------ | -------------- |
| React Starter Kit                | Cloudflare Workers                  | Organisationen            | Stripe               | 23.738 | 2. Okt. 2026   |
| ZeroStarter                      | Bun, mit Docker oder Vercel         | Organisationen und Teams  | Nicht aufgeführt     | 65     | 5. Dez. 2026   |
| Svelteflare                      | Cloudflare Workers                  | Nicht aufgeführt          | Stripe               | 58     | 24. Sep. 2026  |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers                  | Nicht aufgeführt          | Stripe und Credits   | 39     | 25. Nov. 2026  |
| Seed                             | Eigener Server: Deno, Node oder Bun | Gruppen mit Rollen        | Stripe, pro Mitglied | 32     | 7. Dez. 2026   |
| Rocketflare                      | Cloudflare Workers                  | Tenants mit Rollen        | Keine, mit Absicht   | 18     | 6. Dez. 2026   |
| Alchemist Template               | Deno, im Container                  | Organisationen mit Rollen | Stripe und Credits   | 8      | 4. Dez. 2026   |
| SaaSWeave                        | Eigener Server: Docker Compose      | Workspaces mit Rollen     | Stripe               | 7      | 8. Nov. 2026   |

Alle acht stehen unter MIT. Quellen: die GitHub-Seiten und READMEs von [React Starter Kit](https://github.com/kriasoft/react-starter-kit), [ZeroStarter](https://github.com/nrjdalal/zerostarter), [Svelteflare](https://github.com/pinebasedev/svelteflare), [Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate), [Seed](https://github.com/spy4x/seed), [Rocketflare](https://github.com/rocketflare-dev/rocketflare), [Alchemist Template](https://github.com/chipp-ai/alchemist-template) und [SaaSWeave](https://github.com/mathias7799/SaaSWeave). „Nicht aufgeführt“ heißt, die Feature-Liste erwähnt es nicht, nicht, dass man es nicht ergänzen kann.

**React Starter Kit** ist der Große. Ein Monorepo aus drei Cloudflare Workers, vorne React 19, in der API Hono mit tRPC. Der Login läuft über Better Auth mit E-Mail-Codes, Passkeys, Google und Organisationen, die Datenbank ist Neon Postgres über Drizzle, abgerechnet wird mit Stripe-Abos.

**ZeroStarter** setzt eine Hono-API hinter ein Next.js-16-Frontend, auf Bun. Der Login läuft über Better Auth mit GitHub und Google, Organisationen und Teams, die Datenbank ist Postgres. Konfigurationen für Docker und Vercel liegen bei, Abrechnung steht nicht in der Feature-Liste.

**Svelteflare** ist die Wahl für alle, die Svelte schreiben: Eine SvelteKit-App spricht über einen typisierten Client mit einem Hono-Worker, dazu Better Auth, Stripe-Abos und D1, alles bei Cloudflare.

**Cloudflare Fullstack Boilerplate** setzt komplett auf Cloudflare: Ein einziger Worker liefert API und React-SPA aus, die Daten liegen in D1, und Trigger.dev erledigt Hintergrundjobs. Bei der Abrechnung gibt es Stripe-Abos, ein Credit-System und Rechnungen.

**Rocketflare** ist für Business-Software mit vielen Mandanten gebaut: Rollen pro Tenant, Einladungen, ein Admin-Bereich und eine CLI. Laut README fehlt die Abrechnung mit Absicht. Ein Geschwisterprojekt, [Rocketpod](https://github.com/rocketflare-dev/rocketpod), läuft auf Node im Container, ohne Cloudflare.

**Alchemist Template** ist Deno, Hono, Svelte 5, Postgres und Redis, mit Organisationen, Stripe-Abos und Credits. Jede App auf der Plattform Chipp startet von dieser Vorlage, und sie bringt Anleitungen für programmierende Agenten mit.

**SaaSWeave** läuft ebenfalls auf Ihrem eigenen Server: Hono mit oRPC, ein Frontend mit TanStack Start, Workspaces mit Rollen und Einladungen, Zwei-Faktor-Login und SSO, Stripe-Abos und BullMQ-Worker auf Postgres und Redis, alles mit Docker Compose.

## Wo passt Seed hin?

Seed ist für alle, die ihre Hono-App auf einem gemieteten Server betreiben und sich nicht auf eine Runtime festlegen wollen. Die API ist eine ganz normale Hono-App (`new Hono().basePath("/api")` in `apps/api/app.ts`), App und Website sind Preact, die Daten liegen in Postgres. Alles läuft mit Docker Compose auf einer Maschine, Backups inklusive.

Es ist der einzige Starter in der Tabelle, bei dem Sie für denselben Code Deno, Node oder Bun wählen. API, Worker und Website starten auf jedem unverändert: Eine Zeile in der env-Datei, `APP_RUNTIME=node` oder `bun`, entscheidet ([Doku](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). Tooling und Tests brauchen weiterhin Deno; warum, steht im [Beitrag zum Umzug](/de/blog/seed-laeuft-auf-deno-node-und-bun).

Schon eingebaut:

- Login per Passwort, Passkey, Google, GitHub oder E-Mail-Code, Gastkonten und ein zweiter Faktor;
- Gruppen mit Rollen vom Leser bis zum Inhaber, und Einladungen per E-Mail;
- Stripe-Abrechnung pro Mitglied, und ein Admin-Bereich auf eigener Domain mit Audit-Log;
- Echtzeit-Updates, eine App, die offline funktioniert, und neun Sprachen, Arabisch von rechts nach links inklusive.

Die Schwächen, damit Sie abwägen können: Seed ist jung, hat einen einzigen Maintainer und wenige Sterne, und auf Cloudflare Workers läuft es nicht.

## Wann ist ein anderer Starter die bessere Wahl?

- **Sie deployen auf Cloudflare Workers.** Nehmen Sie React Starter Kit für Organisationen und Neon, oder Cloudflare Fullstack Boilerplate, wenn alles bei Cloudflare bleiben soll, D1 inklusive.
- **Ihre Kunden verlangen Single Sign-on mit SAML.** SaaSWeave führt SSO mit SAML auf, Seed hat es nicht.
- **Sie schreiben Svelte.** Svelteflare bei Cloudflare oder Alchemist Template auf Deno halten Sie dabei.
- **Sie wollen eine große Community.** React Starter Kit hat Hunderte Male so viele Sterne wie Seed, also ist schon jemand vor Ihnen über Ihren Bug gestolpert.
- **Sie brauchen nur eine API.** Dann reichen `create-hono` und die Vorlage für Ihre Plattform. Ein SaaS-Starter wäre Ballast.
- **Ihr Team ist auf Next.js festgelegt.** Hono wäre dort höchstens eine API-Route, und ein Next.js-Starter passt besser; ich vergleiche sie in [Next.js SaaS Starter Alternativen](/de/blog/nextjs-saas-starter-alternativen).
- **Sie arbeiten mit Django oder Laravel.** Bleiben Sie in Ihrer Sprache: Laravel hat [eigene Starter Kits](https://laravel.com/docs/starter-kits), und für Django gibt es SaaS Pegasus und die kostenlosen Grundlagen aus meinem Vergleich [SaaS Pegasus Alternativen](/de/blog/saas-pegasus-alternativen).

Um Seed ohne Installation auszuprobieren, öffnen Sie die [Live-Demo](https://app.seedsaas.com): Ein Klick meldet Sie in einem Gastkonto mit Beispieldaten an. Was ein kostenloses Boilerplate schon haben sollte, steht im [Ratgeber zu kostenlosen SaaS-Boilerplates](/de/blog/saas-boilerplate-kostenlos), und die [Vergleichsseite](/de/compare) stellt Seed neben ShipFast, Makerkit und andere.
