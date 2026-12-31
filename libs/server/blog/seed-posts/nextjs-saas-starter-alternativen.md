---
slug: nextjs-saas-starter-alternativen
language: de
translationOf: nextjs-saas-starter-alternatives
title: "Next.js SaaS Starter Alternativen: was tun, wenn er zu klein wird"
seoTitle: "Next.js SaaS Starter Alternativen, kostenlos und bezahlt"
description: "Der Next.js SaaS Starter ist kostenlos und bewusst klein: kein Passwort-Reset, keine Einladungs-Mails. Was Sie nehmen, wenn Sie beides brauchen."
tldr:
  - Der Next.js SaaS Starter ist kostenlos unter MIT-Lizenz, mit einfachen Teams und Stripe Checkout.
  - Er verschickt keine E-Mails. Einladungen und Passwort-Reset bauen Sie selbst.
  - Seed ist kostenlos und hat beides, ist aber kein Next.js. Makerkit und Supastarter sind es und kosten Geld.
  - Behalten Sie den Starter, wenn Sie an wenig Code lernen wollen.
topic: Fragen
intro: "Der Next.js SaaS Starter ist eine saubere, kleine Basis, und seine eigene README nennt ihn eine Lernressource. Hier steht, was ihm fehlt und was ich nehmen würde, wenn diese Teile funktionieren müssen."
relatedFeature: sign-in
coverAlt: "Ein kleines Holzgerüst um einen einzelnen Keimling vor einem fertigen Glasgewächshaus voller violetter Pflanzen."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

Die kostenlose Alternative zum Next.js SaaS Starter, in der die fehlenden Teile fertig sind, heißt
Seed, und sie läuft nicht auf Next.js. Wer dort bleiben und mehr fertig haben will, wählt zwischen
Makerkit und Supastarter, und beide kosten Geld.

Ich entwickle Seed, lesen Sie meinen Rat also mit diesem Wissen. Die README des Starters schickt
Leute, die mehr brauchen, selbst zu bezahlten Kits, darunter Makerkit.

## Was steckt im Next.js SaaS Starter?

Der [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) liegt in der
Next.js-Organisation auf GitHub. Seine README nennt:

- eine Landingpage und eine Preisseite, die Stripe Checkout öffnet;
- Login mit E-Mail und Passwort;
- ein Dashboard mit Teams aus Inhabern und Mitgliedern;
- Abo-Verwaltung im Customer Portal von Stripe;
- ein Aktivitätsprotokoll.

Gebaut ist er mit Next.js, Postgres mit Drizzle und shadcn/ui. Sie lesen ihn an einem Nachmittag
komplett durch, und genau dafür ist er da.

## Was fehlt ihm?

Vor allem E-Mails. Laden Sie einen Kollegen ein, wird die Einladung gespeichert, aber nichts
verschickt. Der Code gibt es zu:
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
Einen Passwort-Reset gibt es auch nicht. Wer sein Passwort vergisst, muss Ihnen schreiben.

Beim Login ist nach E-Mail und Passwort Schluss. Google, Passkeys und einen zweiten Faktor ergänzen
Sie selbst.

Abgerechnet wird ein Abo pro Team, und
[Checkout startet mit der Menge eins](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
Kommt das zehnte Mitglied dazu, bleibt die Rechnung gleich, bis jemand die Zahl im Customer Portal
ändert.

Außerdem steht er seit einem Jahr still. Der letzte Commit vom Dezember 2025 war ein
Sicherheitsupdate auf `15.6.0-canary.59`, eine Vorabversion von Next.js. Aktualisieren Sie die,
bevor Sie darauf aufbauen.

Für eine Lernressource ist das alles in Ordnung. Bevor ein Team Ihnen Geld zahlt, müssen Sie die
fehlenden Teile schreiben.

## Die Alternativen im Vergleich

| Funktion         | Next.js SaaS Starter  | Seed                            | Open SaaS                    | Makerkit                                                   | Supastarter                                                  |
| ---------------- | --------------------- | ------------------------------- | ---------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------ |
| Preis            | Kostenlos             | Kostenlos                       | Kostenlos                    | 349 $ oder 649 $, einmalig                                 | 349 $, 799 $ oder 1.499 $, einmalig                          |
| Lizenz           | MIT                   | MIT                             | MIT                          | Kostenpflichtig; das Lite-Kit ist MIT                      | Kostenpflichtig                                              |
| Stack            | Next.js, Drizzle      | Hono, Preact; Postgres          | Wasp (React, Node.js)        | Next.js, React Router oder TanStack Start                  | Next.js oder TanStack Start                                  |
| Teams und Rollen | Inhaber und Mitglied  | Vom Betrachter bis zum Inhaber  | Nein                         | Ja, mit Einladungen                                        | Ja, mit Einladungen                                          |
| Einladungs-Mail  | Wird nicht verschickt | Ja                              | Keine Teams                  | Ja                                                         | [Ja](https://supastarter.dev/best-shipfast-alternative-2026) |
| Abrechnung       | Stripe, eins pro Team | Stripe, pro Mitglied            | Stripe, Polar, Lemon Squeezy | Stripe oder Polar; pauschal, pro Platz oder nach Verbrauch | Stripe, Polar, Creem, Dodo Payments; pro Platz               |
| Hosting          | Vercel                | Docker Compose auf Ihrem Server | Fly.io oder Railway          | Vercel empfohlen; Cloudflare, Docker, VPS                  | Vercel, Docker, Coolify und andere                           |

Lemon Squeezy nimmt keine neuen Anmeldungen mehr an und
[schließt am 31. März 2027](https://www.lemonsqueezy.com/).

Die Angaben stammen aus den Repositorys von
[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) und
[Open SaaS](https://github.com/wasp-lang/open-saas), von den
[Makerkit-Preisen](https://makerkit.dev/pricing) und der
[Makerkit-Doku zu E-Mails](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration),
von [Supastarter](https://supastarter.dev/) und dessen
[Doku zu Zahlungen](https://supastarter.dev/docs/nextjs/payments/overview) sowie aus der
[README von Seed](https://github.com/spy4x/seed). Gelesen habe ich sie am 28. Dezember 2026, und es
sind Listenpreise. Etwas veraltet? [Öffnen Sie ein Issue](https://github.com/spy4x/seed/issues), ich
korrigiere es.

Die [vollständige Vergleichstabelle](/de/compare) zeigt mehr Starter, Funktion für Funktion.

## Welche Alternative soll ich nehmen?

Bleiben Sie bei Next.js, dann kaufen Sie Makerkit oder Supastarter. Für ein Produkt auf Supabase
würde ich Makerkit nehmen, für die Wahl zwischen mehreren Zahlungsanbietern Supastarter. Makerkits
kostenloses Kit Lite hat weder Teams noch Abrechnung, damit tauschen Sie eine Lücke gegen eine
größere.

Soll es kostenlos sein, nehmen Sie Seed. Jedes Konto bekommt eine Gruppe, Einladungen gehen per
E-Mail raus, und Stripe rechnet pro Mitglied ab. Das zehnte Mitglied steht dann auch auf der
Rechnung. Im kostenlosen Plan kommt ein Eingeladener nur als Betrachter dazu, die anderen Rollen
gehören zum bezahlten Plan.

Der [Login](/de/features/sign-in) ist ebenfalls fertig, neben dem Passwort mit Passkeys, Google,
GitHub und einer Authenticator-App. Es gibt eine Admin-App, und die eigentliche App läuft auch
offline weiter.

Dafür geben Sie Next.js auf. Seed ist Hono und Preact, daran ändert auch meine Begeisterung nichts.

Verkaufen Sie an Einzelne und mögen ein Framework, das Ihnen die Verdrahtung abnimmt, dann schauen
Sie sich Open SaaS an. Teams hat es keine. Auch dafür habe ich
[Alternativen verglichen](/de/blog/open-saas-alternativen).

## Was kostet das Hosting: Vercel oder ein Server?

Die README des Starters deployt auf Vercel und nimmt jede Postgres-URL. Seed läuft auf einem
gemieteten Server. Hier steht dieser Server neben Vercel Pro mit Supabase Pro. Wählen Sie eine Größe
und Ihr Team:

<HostingCost server="cx23" developers={1} />

Mit einem Entwickler kostet Seed auf dem kleinsten Server 12,48 € im Monat, Vercel Pro und Supabase
Pro zusammen 45 $. Die Serverpreise sind die von Hetzner am 3. November 2026.

Beim verwalteten Paar kümmert sich jemand anderes um die Server, und Supabase Pro sichert die
Datenbank täglich. Auf dem eigenen Server ist beides Ihre Arbeit. Was dazugehört, zeigt mit der
Quelle jedes Preises
[Ein SaaS auf einem Hetzner-Server deployen](/blog/deploy-saas-to-one-hetzner-server) (auf
Englisch).

## Wann ist der Next.js SaaS Starter weiter die bessere Wahl?

- Sie wollen App Router und Server Actions an Code lernen, den man ganz lesen kann.
- Sie schreiben Login und Abrechnung auf Ihre Art und wollen vorher wenig löschen.
- Ihr Team kennt Next.js und React, und Sie deployen auf Vercel.

Seed hat eigene Risiken. Es ist jung, und ich bin der einzige Maintainer. API, Worker und Website
laufen mit
[einer Zeile in der env-Datei](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime) auch
auf Node oder Bun, das Tooling braucht aber Deno.

## Wie teste ich Seed, bevor ich mich entscheide?

Öffnen Sie die [Live-Demo](https://app.seedsaas.com): Ein Klick, und Sie haben ein Gastkonto mit
Beispielgruppen, in denen schon Leute sind. Sehen Sie sich die Mitglieder und ihre Rollen an, dann
die Abrechnung. Zum Einladen brauchen Sie ein Konto mit E-Mail-Adresse, als Gast geht das nicht.

Passt es, klonen Sie [das Repository](https://github.com/spy4x/seed). Mehr Auswahl finden Sie unter
[ShipFast-Alternativen](/de/blog/shipfast-alternative).

Noch unentschlossen? Starten Sie den Next.js-Starter, laden Sie Ihre zweite E-Mail-Adresse ins
Team ein und warten Sie auf die Nachricht.
