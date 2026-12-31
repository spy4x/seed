---
slug: meilleurs-boilerplates-saas-open-source
language: fr
translationOf: best-open-source-saas-boilerplates
title: "Les meilleurs boilerplates SaaS open source en 2026"
seoTitle: "Meilleurs boilerplates SaaS open source en 2026, comparés"
description: "Dix boilerplates SaaS open source vérifiés le 19 décembre 2026 : licence, stack, dernier commit, et lequel convient à Next.js, Rails, Laravel ou Django."
tldr:
  - Il n'y a pas un seul meilleur boilerplate SaaS open source. Le meilleur est celui qui est encore maintenu, dans la stack que vous connaissez déjà.
  - Rails, Bullet Train. Laravel, Wave. Django, Apptension. React Router, Epic Stack. Wasp, Open SaaS. SSO SAML en Next.js, BoxyHQ.
  - Le Next.js SaaS Starter et create-t3-app n'ont reçu aucun commit sur leur branche principale depuis un an.
  - Seed, que je développe, convient aux équipes qui paient par membre, sur votre propre serveur. Il a 33 étoiles et un seul mainteneur.
topic: Questions
intro: "Dix boilerplates SaaS open source, une question : lequel est le meilleur ? Votre stack compte plus que les étoiles, alors voici chacun avec sa licence, son dernier commit et à qui il convient."
coverAlt: "Dix jeunes plantes de différentes espèces, chacune dans son pot tout simple, sur une étagère en bois incurvée, avec une pousse violette dans un pot violet au milieu."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Le meilleur boilerplate SaaS open source est celui qui est encore maintenu et écrit dans la stack
que vous connaissez déjà. Au 19 décembre 2026, c'est Bullet Train pour Rails, Wave pour Laravel,
Apptension SaaS Boilerplate pour Django, l'Epic Stack pour React Router, Open SaaS pour Wasp, et
BoxyHQ quand les clients d'une équipe JavaScript exigent le SSO SAML. Pour Next.js, aucun kit
gratuit ne passe tous mes critères ; ixartz SaaS Boilerplate s'en approche le plus. Seed est le
choix pour un produit que des équipes paient par membre, sur votre propre serveur.

Je développe Seed, donc je ne suis pas neutre. Chaque fait sur un autre projet renvoie à sa source,
et j'ai tout vérifié le 19 décembre 2026. Une info est périmée ?
[Ouvrez une issue](https://github.com/spy4x/seed/issues) et je corrige.

## Sur quels critères j'ai jugé le « meilleur » ?

Quatre questions, dans cet ordre :

1. **Le kit entier est-il ouvert ?** Une licence MIT ou Apache-2.0, et la connexion, les équipes et
   la facturation hors de toute édition payante.
2. **Contient-il les briques d'un SaaS ?** Connexion, équipes ou organisations, facturation, une
   interface d'administration.
3. **Est-il vivant ?** Un commit sur la branche principale dans les six derniers mois, de préférence
   d'une personne et pas seulement d'un bot qui met à jour les dépendances.
4. **Combien de gens l'utilisent ?** Les étoiles GitHub, comme indice approximatif du nombre de gens
   tombés sur votre bug avant vous.

Les étoiles viennent en dernier exprès. Une étoile coûte un clic, un commit coûte une soirée.

Les dix ci-dessous sont les starters open source qu'on cite quand cette question revient. Les kits
payants comme ShipFast et Makerkit sont sur [la page de comparaison](/fr/compare). Ce que chaque kit
gratuit laisse de côté, et quelles éditions gratuites sont en fait l'essai d'une édition payante,
je l'ai détaillé dans [le guide du boilerplate SaaS gratuit](/fr/blog/boilerplate-saas-gratuit) ; je
ne le répète pas ici.

## Les dix, côte à côte

Vérifié le 19 décembre 2026, classé par étoiles.

| Starter                            | Stack                                    | Licence    | Étoiles | Dernier commit         |
| ---------------------------------- | ---------------------------------------- | ---------- | ------- | ---------------------- |
| [create-t3-app][t3]                | [Next.js, tRPC, Prisma ou Drizzle][t3-r] | MIT        | 29 264  | [13 déc. 2025][t3-c]   |
| [Open SaaS][os]                    | [Wasp : React, Node.js, Prisma][os-r]    | MIT        | 16 616  | [17 déc. 2026][os-c]   |
| [Next.js SaaS Starter][next]       | [Next.js, Postgres, Drizzle][next-r]     | MIT        | 16 302  | [11 déc. 2025][next-c] |
| [ixartz SaaS Boilerplate][ix]      | [Next.js, Clerk, Drizzle][ix-r]          | MIT        | 7 506   | [21 août 2026][ix-c]   |
| [Wave][wave]                       | [Laravel, Filament][wave-r]              | MIT        | 6 543   | [14 déc. 2026][wave-c] |
| [Epic Stack][epic]                 | [React Router, SQLite, Fly.io][epic-r]   | MIT        | 5 550   | [18 déc. 2026][epic-c] |
| [BoxyHQ SaaS Starter Kit][boxy]    | [Next.js, Prisma, Postgres][boxy-r]      | Apache-2.0 | 4 973   | [8 mai 2026][boxy-c]   |
| [Apptension SaaS Boilerplate][app] | [React, Django, GraphQL, AWS][app-r]     | MIT        | 3 036   | [18 déc. 2026][app-c]  |
| [Bullet Train][bt]                 | [Ruby on Rails][bt-r]                    | MIT        | 1 894   | [25 nov. 2026][bt-c]   |
| [Seed][seed]                       | [Hono, Preact, Postgres][seed-r]         | MIT        | 33      | [19 déc. 2026][seed-c] |

La licence et les étoiles viennent de la page GitHub de chaque dépôt (le lien du nom), la stack de
son README ou de sa documentation (le lien de la stack), et le dernier commit de la liste des
commits de sa branche principale (le lien de la date). J'ai pris le dernier commit, et non la date
« last pushed » de GitHub, qu'un push sur n'importe quelle branche annexe fait bouger.

## Lesquels sont encore maintenus ?

Sept sur dix ont reçu un commit sur leur branche principale dans les six derniers mois. Deux se
taisent depuis un an :

- **Next.js SaaS Starter.** Son dernier commit, le 11 décembre 2025, a mis à jour Next.js pour une
  faille de sécurité ([CVE-2025-55182][next-c]).
- **create-t3-app.** Son dernier commit, le 13 décembre 2025, était une mise à jour de sécurité de
  React et Next.js.

Le dixième, BoxyHQ, a reçu son dernier commit le 8 mai 2026, une mise à jour de Dependabot : juste
au-delà de ma limite de six mois. Le dernier commit de Wave vient aussi de Dependabot, donc sa date
récente l'avantage un peu.

Un dépôt calme n'est pas un dépôt mort. Un petit starter qu'on copie une fois peut tout simplement
être fini. Mais Next.js bouge tous les quelques mois, et un starter Next.js immobile est un starter
que vous mettrez à jour vous-même dès le premier jour.

Résultat : Next.js, la stack la plus populaire de la liste, n'a pas de gagnant clair. Ses deux kits
silencieux sont plus haut, BoxyHQ a dépassé la limite, et ixartz réserve la facturation à ses
éditions payantes.

## Lequel est le meilleur pour votre stack ?

**Ruby on Rails : Bullet Train.** Il se présente comme un framework Rails sous licence MIT, avec des
équipes et des invitations, des rôles, des webhooks sortants et une API REST ([site][bt-site]). La
facturation vit dans des gems séparées, ouvertes récemment, qu'on installe pour l'instant depuis
Git ([documentation de facturation][bt-bill]). Si vous écrivez du Rails, rien dans cette liste
n'arrive à sa hauteur. [Seed ou Bullet Train](/fr/compare/bullet-train).

**Laravel : Wave.** Une application Laravel avec des formules d'abonnement, des rôles et des
permissions, une administration, un blog et une API ([README][wave-r]) ; l'administration est faite
avec Filament ([composer.json][wave-comp]). La facturation passe par Stripe ou Paddle, au choix dans
sa configuration ([config][wave-conf]).

**Django : Apptension SaaS Boilerplate.** Un front React sur une API Django et GraphQL, avec du
multi-tenant, Stripe, l'authentification unique SAML et OIDC et l'admin de Django, déployé sur AWS
([README][app-r]). Pour une équipe Python, c'est le kit gratuit le plus solide que je connaisse.

**React Router ou Remix : l'Epic Stack.** Le starter très opinioné de Kent C. Dodds : SQLite avec
LiteFS, déploiement sur Fly.io et permissions par rôle ([fonctionnalités][epic-r]). Sa
documentation parle encore de Remix, et son `package.json` est sur React Router 7, ce que
[Remix est devenu][remix]. Pas de facturation : sa liste range Stripe parmi ce qui arrivera
probablement plus tard.

**Wasp : Open SaaS.** React, Node.js et Prisma sous le framework Wasp, avec Stripe, Polar ou Lemon
Squeezy, un tableau de bord d'administration et un déploiement sur Railway ou Fly.io en une commande
([README][os-r]). Le choix si vous vendez à des utilisateurs individuels et aimez Wasp.
Lemon Squeezy n'accepte plus de nouvelles inscriptions et [ferme le 31 mars 2027][lemon].
[Seed ou Open SaaS](/fr/compare/open-saas), et aussi
[les alternatives à Open SaaS](/fr/blog/alternatives-a-open-saas).

**Des clients grands comptes qui exigent le SSO : BoxyHQ SaaS Starter Kit.** Next.js, Prisma et
Postgres, avec SSO SAML et synchronisation d'annuaire, webhooks, journal d'audit et Stripe
([README][boxy-r]). Le seul kit de la liste sous Apache-2.0. Apptension a aussi le SAML, mais en
Django. Pour une équipe JavaScript qui doit passer l'audit de sécurité d'un gros client, BoxyHQ vaut
ses mois de silence.

**Next.js avec équipes et traductions : ixartz SaaS Boilerplate.** Connexion par Clerk,
organisations avec rôles, traductions et Drizzle sur PostgreSQL, SQLite ou MySQL ([README][ix-r]).
Stripe n'est que dans ses éditions payantes. [Seed ou ixartz](/fr/compare/ixartz-saas-boilerplate).

**Next.js, petit et lisible : le Next.js SaaS Starter.** Postgres, Drizzle, Stripe Checkout et deux
rôles, Owner et Member ([README][next-r]). Il se lit en un après-midi, mais gardez en tête l'année
de silence plus haut. [Seed ou Next.js SaaS Starter](/fr/compare/nextjs-saas-starter), et aussi
[ses alternatives](/fr/blog/alternatives-a-nextjs-saas-starter).

**Les fans de tRPC : create-t3-app.** Un outil en ligne de commande qui crée une application Next.js
typée de bout en bout, avec tRPC, Prisma ou Drizzle et NextAuth.js au choix ([README][t3-r]). C'est
une fondation, pas un kit SaaS : équipes et facturation sont à construire vous-même.
[Seed ou create-t3-app](/fr/compare/create-t3-app).

## Et Seed, dans tout ça ?

Seed sert un produit que des équipes paient, par membre, sur un serveur que vous louez. L'API est en
Hono, l'application et le site en Preact, les données dans Postgres, le tout en Docker Compose sur
une seule machine. Le même code tourne sur Deno, Node ou Bun, choisi par une ligne du fichier env
([README][seed-r]).

Déjà inclus : des groupes avec des rôles de lecteur à propriétaire, la facturation Stripe par membre
avec une offre gratuite et 14 jours d'essai, une administration sur son propre hôte et neuf langues,
dont l'arabe de droite à gauche. Si vous avez déjà choisi Hono,
[la page sur les boilerplates SaaS Hono](/fr/blog/boilerplate-saas-hono) compare Seed aux autres kits
Hono.

Ses points faibles : 33 étoiles, un seul mainteneur (moi) et peu d'historique. Stripe est son seul
moyen de paiement, et il lui faut un serveur ; une équipe qui déploie sur Vercel sera mieux servie
par un des kits Next.js plus haut.

Vous pouvez tout essayer dans la [démo en ligne](https://app.seedsaas.com) sans inscription, ou
prendre n'importe lequel des neuf autres qui parle votre langage. Les amis de Rails, je sais, vous
alliez le faire de toute façon.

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
