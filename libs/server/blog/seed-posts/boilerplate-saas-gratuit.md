---
slug: boilerplate-saas-gratuit
language: fr
translationOf: free-saas-boilerplate
title: Existe-t-il un boilerplate SaaS gratuit et open source ? Sept options comparées honnêtement
seoTitle: "Boilerplate SaaS gratuit : 7 kits open source comparés"
description: Oui. Seed, Open SaaS, Next.js SaaS Starter, ixartz, Apptension, BoxyHQ et Makerkit Lite sont gratuits et ouverts. Ce que chacun inclut et quand le choisir.
tldr:
  - Oui, plusieurs boilerplates SaaS gratuits et open source existent, avec connexion, paiements et tableau de bord.
  - Les éditions gratuites de kits payants retirent souvent les paiements ou les équipes.
  - Le code est gratuit ; l'hébergement ne l'est pas. Regardez où chaque kit veut tourner avant de choisir.
  - Seed apporte des groupes avec rôles, la facturation Stripe par membre, un panneau d'administration et neuf langues sur votre propre serveur.
topic: Questions
intro: "J'ai cherché un boilerplate SaaS gratuit comme vous le feriez, et j'en ai trouvé sept qui ne coûtent rien. Chacun laisse de côté quelque chose de différent : j'ai donc comparé ce que vous obtenez vraiment avant d'y consacrer votre temps."
coverAlt: "Sept jeunes plantes en godets sur une étagère en bois, derrière un portail de jardin ouvert."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-03T09:00:00Z
newsletter: false
---

Oui : il existe plusieurs boilerplates SaaS gratuits et open source, et les bons incluent déjà la
connexion, les paiements et un tableau de bord. Au 3 novembre 2026, Seed, Open SaaS, le Next.js
SaaS Starter de Vercel, ixartz SaaS Boilerplate, Apptension SaaS Boilerplate, BoxyHQ SaaS Starter
Kit et Makerkit Lite sont sous licence MIT ou Apache-2.0. Ce qui les sépare, c'est ce que chacun
laisse de côté et l'endroit où il veut tourner.

## Sept boilerplates gratuits côte à côte

Je développe Seed, alors lisez ce tableau en sachant que je ne suis pas neutre. Chaque fait sur un
autre projet renvoie à la page où je l'ai lu le 3 novembre 2026, et quand un autre kit vous convient
mieux, je le dis.

| Kit                                | Licence    | Stack                         | Équipes et rôles                                | Paiements                      | Hébergement                                            |
| ---------------------------------- | ---------- | ----------------------------- | ----------------------------------------------- | ------------------------------ | ------------------------------------------------------ |
| [Seed][seed]                       | MIT        | Deno, Hono, Preact, Postgres  | Groupes : lecteur, éditeur, admin, propriétaire | Stripe, par membre             | Docker Compose sur n'importe quel serveur Linux à vous |
| [Open SaaS][opensaas]              | MIT        | Wasp : React, Node.js, Prisma | Non mentionnés                                  | Stripe, Polar ou Lemon Squeezy | Fly.io ou Railway en une commande, ou tout hébergeur   |
| [Next.js SaaS Starter][next]       | MIT        | Next.js, Postgres, Drizzle    | Owner et Member                                 | Stripe                         | Vercel, d'après son guide                              |
| [ixartz SaaS Boilerplate][ix]      | MIT        | Next.js, Drizzle, Clerk       | Organisations avec rôles, via Clerk             | Pas dans l'édition gratuite    | Non précisé                                            |
| [Apptension SaaS Boilerplate][app] | MIT        | React, Django, Postgres       | Tenants : Owner, Admin, Member                  | Stripe                         | AWS, via AWS CDK                                       |
| [BoxyHQ SaaS Starter Kit][boxy]    | Apache-2.0 | Next.js, Prisma, Postgres     | Équipes avec rôles                              | Abonnements Stripe par équipe  | Boutons Vercel, Heroku et DigitalOcean                 |
| [Makerkit Lite][mk]                | MIT        | Next.js, Supabase             | Pas dans Lite                                   | Pas dans Lite                  | Tout hébergeur qui fait tourner Next.js                |

Lemon Squeezy n'accepte plus de nouvelles inscriptions et [ferme le 31 mars 2027][lemon].

« Non mentionnés » signifie que la page du projet n'en parle pas. C'est peut-être quelque
part dans le code, mais vous ne le verrez pas annoncé.

## La licence est gratuite, l'hébergement se paie chaque mois

C'est sur la facture d'hébergement que les kits diffèrent le plus.

Seed tourne entièrement en Docker Compose sur un seul serveur Linux à prix fixe : base Postgres,
stockage de fichiers (Garage, un stockage S3 inclus), supervision. Vous le posez chez l'hébergeur de
votre choix, en France ou ailleurs en Europe, et vous savez où sont les données pour votre registre
RGPD.

D'autres misent sur une plateforme facturée à l'usage. Le guide du Next.js SaaS Starter déploie sur
Vercel, l'infrastructure d'Apptension est écrite pour AWS, et Makerkit Lite s'appuie sur Supabase.
C'est pratique au début ; surveillez la facture quand le trafic monte.

ixartz, lui, confie la connexion à Clerk, un service hébergé, et les comptes de vos utilisateurs
vivent donc chez Clerk. À noter dans votre registre de traitements.

Stripe est [disponible][stripe-global] en France, en Belgique, en Suisse, au Luxembourg et au
Canada, donc la partie paiement fonctionne pour la plupart des lecteurs francophones. Pour le
Maghreb, ce n'est pas le cas : ni le Maroc, ni la Tunisie, ni l'Algérie ne sont dans la liste
(vérifié le 3 novembre 2026).

## Quand un autre kit vous conviendra mieux

- Open SaaS, si vous vendez à des particuliers et voulez Polar en plus de Stripe. En
  échange, vous adoptez le framework Wasp.
- Next.js SaaS Starter, si vous voulez une base Next.js courte, lisible en un après-midi.
- ixartz, si Clerk vous va et que vous voulez équipes et traductions gratuitement. Les paiements
  sont dans ses éditions payantes Plus, Pro et Max.
- Apptension, si votre équipe code en Python et Django. Vous y trouvez double authentification,
  passkeys, SSO, trois rôles, Stripe et administration.
- BoxyHQ, si vous vendez à de grands comptes qui exigent SAML SSO et SCIM dès le premier jour. Il
  inclut aussi des abonnements Stripe par équipe.

## Seed vise les équipes qui paient, sur votre serveur

Sur `main` aujourd'hui, on se connecte par mot de passe, passkey, Google, GitHub ou lien par e-mail,
avec une application d'authentification comme second facteur. On travaille en groupes à quatre
rôles, et on s'y invite.

Stripe facture chaque groupe par membre, avec un plan gratuit et 14 jours d'essai.

Le panneau d'administration a son propre domaine. Il y a aussi les notifications dans
l'application, par web push et sur Telegram, et une application qui marche hors ligne.

L'interface parle neuf langues, français compris.

Ce que Seed ne fait pas :

- Il ne facture qu'avec Stripe.
- Les outils et les tests demandent Deno, même si les serveurs tournent aussi sur
  [Node et Bun][runtime].
- Il lui faut un serveur. Il ne tourne pas en serverless.
- Il n'a qu'un mainteneur : moi.

## Qui vous paie choisit le kit

Deux questions suffisent : qui vous paie, une personne ou une équipe, et où vos données doivent
vivre. Le tableau se réduit alors à une ou deux lignes.

Si la réponse est « des équipes, sur mon serveur », essayez la [démo](https://app.seedsaas.com) en français, lisez la
[comparaison avec les kits payants](/fr/compare) et partez du [dépôt][seed].

[seed]: https://github.com/spy4x/seed
[runtime]: /blog/seed-tourne-sur-deno-node-et-bun
[opensaas]: https://github.com/wasp-lang/open-saas
[lemon]: https://www.lemonsqueezy.com/
[next]: https://github.com/nextjs/saas-starter
[ix]: https://github.com/ixartz/SaaS-Boilerplate
[app]: https://github.com/apptension/saas-boilerplate
[boxy]: https://github.com/boxyhq/saas-starter-kit
[mk]: https://github.com/makerkit/nextjs-saas-starter-kit-lite
[stripe-global]: https://stripe.com/global
