---
slug: boilerplate-saas-hono
language: fr
translationOf: hono-saas-starter
title: "Boilerplate SaaS avec Hono : quoi prendre une fois Hono choisi"
seoTitle: "Boilerplate SaaS Hono : les starters gratuits comparés"
description: "Hono est un framework web, pas un starter SaaS. Voici les boilerplates gratuits sur Hono avec connexion, équipes et paiement, chaque fait sourcé, et quand en choisir un autre."
tldr:
  - Hono est un framework web. create-hono vous donne un serveur, pas de connexion, d'équipes ni de paiement.
  - Sur Cloudflare Workers, React Starter Kit est le plus gros starter SaaS gratuit sur Hono, MIT, avec organisations et Stripe.
  - Sur votre propre serveur, Seed est gratuit et MIT, avec Hono, Preact et Postgres, sur Deno, Node ou Bun.
  - Une équipe installée sur Next.js, Django ou Laravel sera mieux servie par un starter de son framework.
topic: Questions
intro: "Vous avez choisi Hono pour l'API, et vous voulez que la partie ennuyeuse soit déjà faite : connexion, équipes, paiement, une administration. Hono ne la fournit pas, exprès. Voici qui la fournit, et quand choisir lequel."
coverAlt: "Une flamme violette seule dans une vasque de pierre posée au sol, à côté d'une serre en verre pleine de plantes violettes avec la même flamme en son centre."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-07T09:00:00Z
newsletter: false
---

Hono est un framework web, pas un boilerplate SaaS : `npm create hono` vous donne un serveur avec des routes et des middlewares, sans connexion, ni équipes, ni paiement. Pour un starter SaaS sur Hono qui a déjà tout ça, choisissez selon l'endroit où il tournera. Sur Cloudflare Workers, l'option gratuite la plus suivie est React Starter Kit (MIT, organisations, Stripe). Sur votre propre serveur, Seed est gratuit et sous MIT, avec Hono, Preact et Postgres, et il tourne sur Deno, Node ou Bun.

C'est moi qui développe Seed, je ne suis donc pas neutre. Chaque fait sur un autre projet renvoie à sa source, et j'ai tout vérifié le 7 décembre 2026. Une info est périmée ? [Ouvrez une issue](https://github.com/spy4x/seed/issues) et je corrige.

## Hono est-il déjà un starter SaaS ?

Non, et il n'essaie pas de l'être. [Hono](https://github.com/honojs/hono) se décrit comme un framework web petit, simple et rapide, bâti sur les standards du web, et le même code tourne sur Cloudflare Workers, Deno, Bun, Node.js et ailleurs. Licence MIT, environ 33 370 étoiles sur GitHub.

Ce que Hono vous donne pour démarrer :

- [`create-hono`](https://github.com/honojs/create-hono), la commande `npm create hono@latest`. Elle part d'un des [modèles de départ](https://github.com/honojs/starter/tree/main/templates), treize en tout, presque tous un par plateforme : Cloudflare Workers, Bun, Deno, Node.js, Vercel, AWS Lambda, etc. Chacun est un petit serveur pour sa plateforme.
- [HonoX](https://github.com/honojs/honox), un méta-framework sur Hono et Vite, avec routage par fichiers et îlots. Son README le dit en phase alpha, avec des changements cassants au sein d'une même version majeure.

Les deux sont une bonne base, et aucun n'a de compte, de session ou de prix. C'est ce trou que bouche un starter SaaS : les semaines de connexion, d'équipes, de rôles, de facturation et d'administration avant votre première vraie fonctionnalité.

## Quels boilerplates SaaS gratuits existent pour Hono ?

J'ai cherché sur GitHub « hono saas starter », « hono saas boilerplate », « hono saas template » et « hono boilerplate », et j'ai gardé les vrais starters SaaS : Hono côté serveur, une licence ouverte et des commits cet automne. La plupart des résultats étaient des modèles d'API sans connexion ni paiement.

| Starter                          | Où il tourne                      | Équipes            | Paiement           | Étoiles | Dernier commit |
| -------------------------------- | --------------------------------- | ------------------ | ------------------ | ------- | -------------- |
| React Starter Kit                | Cloudflare Workers                | Organisations      | Stripe             | 23 738  | 2 oct. 2026    |
| Seed                             | Votre serveur : Deno, Node ou Bun | Groupes avec rôles | Stripe, par membre | 32      | 7 déc. 2026    |
| Cloudflare Fullstack Boilerplate | Cloudflare Workers                | Non listées        | Stripe et crédits  | 39      | 25 nov. 2026   |
| Rocketflare                      | Cloudflare Workers                | Tenants avec rôles | Aucun, par choix   | 18      | 6 déc. 2026    |

Les quatre sont sous licence MIT. Sources : les pages GitHub et les README de [React Starter Kit](https://github.com/kriasoft/react-starter-kit), [Seed](https://github.com/spy4x/seed), [Cloudflare Fullstack Boilerplate](https://github.com/johanguse/cloudflare-fullstack-boilerplate) et [Rocketflare](https://github.com/rocketflare-dev/rocketflare). « Non listées » veut dire que sa liste de fonctionnalités ne parle pas d'équipes, pas qu'on ne peut pas les ajouter.

**React Starter Kit** est le poids lourd. C'est un monorepo de trois Cloudflare Workers, avec React 19 côté interface et Hono avec tRPC côté API. La connexion passe par Better Auth avec codes par e-mail, passkeys, Google et organisations ; la base est Neon Postgres via Drizzle ; la facturation, des abonnements Stripe.

**Cloudflare Fullstack Boilerplate** mise tout sur Cloudflare : un seul Worker sert l'API et une SPA React, les données vivent dans D1, et Trigger.dev fait tourner les tâches de fond. Côté paiement : abonnements Stripe, système de crédits et factures.

**Rocketflare** vise le logiciel métier avec de nombreux tenants : rôles par tenant, invitations, administration et une CLI. Son README précise que la facturation est laissée de côté exprès. Un projet frère, [Rocketpod](https://github.com/rocketflare-dev/rocketpod), le fait tourner sans Cloudflare.

## Et Seed, dans tout ça ?

Seed s'adresse à qui veut son app Hono sur un serveur loué, à prix fixe chaque mois. Son API est une app Hono ordinaire (`new Hono().basePath("/api")` dans `apps/api/app.ts`), l'application et le site public sont en Preact, et les données dans Postgres. Le tout tourne avec Docker Compose sur une seule machine, sauvegardes comprises.

L'API, le worker et le site démarrent sans changement sur Deno, Node ou Bun : une ligne du fichier env, `APP_RUNTIME=node` ou `bun`, fait le choix ([documentation](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)). L'outillage et les tests demandent encore Deno ; j'explique pourquoi dans [l'article sur la migration](/fr/blog/seed-tourne-sur-deno-node-et-bun).

Déjà en place :

- connexion par mot de passe, passkey, Google, GitHub ou code par e-mail, comptes invités et second facteur ;
- groupes avec des rôles de lecteur à propriétaire, et invitations par e-mail ;
- facturation Stripe par membre, et une administration sur son propre domaine avec journal d'audit ;
- mises à jour en temps réel, une application qui marche hors ligne, et neuf langues dont l'arabe de droite à gauche.

Ses points faibles, pour peser le pour et le contre : le projet est jeune, il a un seul mainteneur et peu d'étoiles, et il ne tourne pas sur Cloudflare Workers.

## Quand un autre starter est-il le meilleur choix ?

- **Vous déployez sur Cloudflare Workers.** Prenez React Starter Kit pour les organisations et Neon, ou Cloudflare Fullstack Boilerplate pour tout garder chez Cloudflare, D1 compris.
- **Vous voulez une grosse communauté.** React Starter Kit a des centaines de fois plus d'étoiles que Seed : quelqu'un est déjà tombé sur votre bug avant vous.
- **Il vous faut seulement une API.** `create-hono` et le modèle de votre plateforme suffisent. Un starter SaaS serait un poids mort.
- **Votre équipe ne jure que par Next.js.** Hono n'y serait au mieux qu'une route d'API, et un starter Next.js ira mieux ; je les compare dans [les alternatives à Next.js SaaS Starter](/fr/blog/alternatives-a-nextjs-saas-starter).
- **Vous êtes une équipe Django ou Laravel.** Restez dans votre langage : Laravel a [ses propres starter kits](https://laravel.com/docs/starter-kits), et pour Django il y a SaaS Pegasus et les bases gratuites que j'ai comparées dans [les alternatives à SaaS Pegasus](/fr/blog/alternative-a-saas-pegasus).

Pour essayer Seed sans rien installer, ouvrez la [démo en ligne](https://app.seedsaas.com) : un clic vous connecte à un compte invité avec des données d'exemple. Ce qu'un boilerplate gratuit devrait déjà contenir est dans [le guide du boilerplate SaaS gratuit](/fr/blog/boilerplate-saas-gratuit), et [la page de comparaison](/fr/compare) place Seed à côté de ShipFast, Makerkit et d'autres.
