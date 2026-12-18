---
slug: comparatif-shipfast-supastarter-makerkit
language: fr
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit : comparatif et une alternative gratuite"
seoTitle: "ShipFast vs Supastarter vs MakerKit : prix, licences, stack"
description: "ShipFast, Supastarter et MakerKit côte à côte : prix, licence, stack, connexion, facturation, équipes et hébergement, chaque fait sourcé. Quand chacun gagne, et une option gratuite."
tldr:
  - ShipFast coûte de 199 à 299 dollars en une fois et convient à un produit Next.js payé par des particuliers.
  - Supastarter (de 249 à 1 499 dollars) et MakerKit (349 ou 649) visent les équipes, avec organisations, rôles et facturation par siège.
  - Les trois sont payants et fermés. Seed est gratuit et sous MIT, avec équipes et facturation Stripe par membre, sur votre propre serveur.
  - "Le 19 décembre 2026, deux des trois affichaient une remise : vérifiez le prix le jour de l'achat."
topic: Questions
intro: "Trois boilerplates SaaS payants, une question : lequel vaut son prix ? J'ai mis ShipFast, Supastarter et MakerKit dans un seul tableau, avec une source et une date pour chaque fait, et ajouté le gratuit que je développe."
coverAlt: "Trois boîtes à outils fermées de tailles différentes sur une étagère en bois, chacune avec une étiquette de prix vierge, à côté d'un sachet de graines violet ouvert et d'une jeune pousse violette."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Le choix entre ShipFast, Supastarter et MakerKit dépend de qui vous paie. ShipFast (de 199 à
299 dollars, paiement unique) est un boilerplate Next.js pour des produits payés par des
particuliers, et ne mentionne pas d'équipes. Supastarter (de 249 à 1 499 dollars, paiement unique)
et MakerKit (349 ou 649 dollars, paiement unique, prix catalogue) sont faits pour vendre à des
équipes, avec organisations, rôles et facturation par siège. Les trois sont payants et fermés :
vous obtenez l'accès à un dépôt GitHub privé. L'alternative gratuite avec équipes et facturation
est Seed, un starter sous licence MIT basé sur Hono, Preact et Postgres.

Je développe Seed, je ne suis donc pas neutre. C'est pourquoi chaque fait sur les trois kits
renvoie à la page du vendeur lui-même, et chacun a sa section sur les cas où il est le meilleur
choix. J'ai lu toutes les pages le 19 décembre 2026. Quelque chose a changé ?
[Ouvrez une issue](https://github.com/spy4x/seed/issues), je corrigerai.

## ShipFast, Supastarter, MakerKit et Seed côte à côte

|                  | [ShipFast](https://shipfa.st/)                | [Supastarter](https://supastarter.dev/pricing)                  | [MakerKit](https://makerkit.dev/pricing)                    | [Seed](https://github.com/spy4x/seed)                                    |
| ---------------- | --------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| Prix             | 199, 249 ou 299 dollars, une fois             | 249 (promotion), 799 ou 1 499 dollars, une fois                 | 349 ou 649 dollars, une fois (affichés à 226,85 ou 421,85)  | Gratuit                                                                  |
| Licence          | Payante ; ni revente ni redistribution du kit | Payante ; pas de redistribution ; dépôt public sur autorisation | Payante ; pas d'open source ; une licence par client        | MIT                                                                      |
| Framework        | Next.js                                       | Next.js ou TanStack Start, vendus séparément                    | Next.js 16, TanStack Start ou React Router 8                | API en Hono, applis en Preact ; Deno, Node.js ou Bun                     |
| Base de données  | MongoDB ou Supabase                           | PostgreSQL avec Prisma ou Drizzle                               | Supabase, ou tout Postgres avec Drizzle ou Prisma           | Postgres                                                                 |
| Connexion        | Google et liens magiques                      | Mot de passe, passkeys, liens magiques, OAuth, 2FA              | Mot de passe, liens magiques, passkeys, OAuth, MFA          | Mot de passe, passkeys, Google, GitHub, codes par e-mail, second facteur |
| Facturation      | Stripe ou Lemon Squeezy                       | Stripe, Polar, Creem ou Dodo Payments                           | Stripe (forfait, par siège ou à l'usage) ; Polar cité       | Stripe, par membre                                                       |
| Équipes et rôles | Non mentionné                                 | Organisations, rôles, facturation par siège                     | Équipes, rôles, invitations                                 | Groupes, rôles, invitations                                              |
| Langues (i18n)   | Non mentionné                                 | Oui                                                             | Oui                                                         | Neuf, dont l'arabe de droite à gauche                                    |
| Hébergement      | Vercel cité comme option gratuite             | Vercel et serverless, ou Docker                                 | Vercel, Cloudflare, Docker, un VPS ou Railway, selon le kit | Un serveur Linux, Docker Compose                                         |
| Code source      | Dépôt privé                                   | Dépôt privé                                                     | Dépôt privé ; le kit gratuit Lite est public                | Dépôt public                                                             |
| Étoiles GitHub   | Dépôt privé                                   | Dépôt privé                                                     | Dépôt privé (Lite : 469)                                    | 33                                                                       |

Vérifié le 19 décembre 2026. « Non mentionné » signifie que les pages du vendeur n'en parlent
pas, pas que c'est impossible à ajouter. La ligne des licences résume la
[licence de ShipFast](https://shipfa.st/license), la
[licence de Supastarter](https://supastarter.dev/legal/license) et la
[FAQ tarifs de MakerKit](https://makerkit.dev/pricing). Les étoiles viennent de l'API GitHub :
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) et
[Seed](https://github.com/spy4x/seed).

## Combien coûte chaque kit, exactement ?

Les prix des trois pages bougent, et deux étaient en promotion le jour où j'ai vérifié :

- **ShipFast** : Starter à 199 dollars, All-in à 249, et 299 avec le cours CodeFast de Marc Lou,
  chacun à côté d'un prix barré (299, 349, 648). On paie une fois, projets illimités.
- **Supastarter** : Solo coûte 249 dollars au lieu de 349 jusqu'au 31 décembre 2026, pour un
  développeur. Startup coûte 799 pour cinq au plus, Agency 1 499 pour dix au plus, avec marque
  blanche et projets clients. Achat unique, mises à jour à vie.
- **MakerKit** : Pro (un développeur) est à 349 dollars au catalogue et Teams (cinq au plus) à
  649, mais le 19 décembre la page affichait 226,85 et 421,85, sans dire pourquoi ni jusqu'à
  quand. Un kit Cloudflare à part démarre à 199 et 399. Ni abonnement, ni frais par application.

L'entrée la moins chère est ShipFast Starter, la plus chère Supastarter Agency. L'écart est de
1 300 dollars : beaucoup de cafés, ou un logo très sûr de lui.

## Que permettent les licences ?

Aucun des trois ne vous laisse publier en open source ce que vous construisez sans demander. La
licence de ShipFast interdit de revendre ou de redistribuer le boilerplate comme produit à part.
Supastarter permet de vendre autant de produits finis que vous voulez, mais un dépôt public
demande l'autorisation de l'auteur. MakerKit est le plus strict : ses kits payants sont sous une
licence commerciale qui interdit de publier le code, un freelance a besoin d'une licence par
client, et les achats de code source ne sont pas remboursés.

Seed est sous MIT : vendez, forkez, publiez, donnez-le à un client. C'est toute la section
licence, et c'est tout le charme du MIT.

## Lequel choisir ?

Mon verdict, aussi juste que peut l'être celui de quelqu'un qui a un cheval dans la course :

- Vous vendez à des particuliers, sur Next.js, et voulez lancer ce week-end : **ShipFast**. C'est
  le moins cher et le plus petit, et il ne prétend pas être plus.
- Vous vendez à des entreprises et voulez le plus de moyens de paiement : **Supastarter**.
- Vous vendez à des entreprises avec Supabase, ou voulez le plus grand choix de frameworks :
  **MakerKit**.
- Vous vendez à des entreprises sans vouloir de licence payante ni de code fermé, avec une
  facture d'hébergement fixe : **Seed**.

Pour une liste plus longue autour d'un kit, j'ai comparé chacun à ses alternatives :
[alternatives à ShipFast](/fr/blog/alternatives-a-shipfast),
[alternatives à Supastarter](/fr/blog/alternatives-a-supastarter) et
[alternatives à MakerKit](/fr/blog/alternatives-a-makerkit). Et Seed face à chacun, fonction par
fonction : [ShipFast](/fr/compare/shipfast), [Supastarter](/fr/compare/supastarter),
[MakerKit](/fr/compare/makerkit).

## Quand un kit payant est-il le meilleur choix ?

**ShipFast** gagne si vous voulez Next.js et son écosystème, une landing page, des paiements et
un blog en ligne vite, et une grande communauté à qui demander : la page compte 8 456 makers et un
Discord de plus de 5 000 personnes. Il gagne aussi s'il vous faut Lemon Squeezy ou MongoDB.

**Supastarter** gagne si votre prestataire de paiement n'est pas Stripe : il gère aussi Polar,
Creem et Dodo Payments, alors que Seed ne prend que Stripe et que la page de MakerKit cite Stripe
et Polar. Il gagne pour une agence, puisque la licence Agency couvre les projets clients et la
marque blanche jusqu'à dix développeurs. Et il se déploie sur Vercel ou en serverless, ce que Seed
ne fait pas.

**MakerKit** gagne si vous voulez Supabase, avec des permissions appliquées dans l'application et
dans les politiques de la base, ou une facturation à l'usage, que Seed n'a pas. Il offre aussi le
plus grand choix de frameworks (Next.js, TanStack Start, React Router), un kit Cloudflare avec une
appli mobile Expo, et des règles, des skills et un serveur MCP pour les agents de code.

## Où Seed est-il moins bon ?

Seed est gratuit, mais pas sans compromis :

- Il est jeune, et construit surtout par une personne : moi. 33 étoiles, c'est peu de monde à côté
  des milliers d'acheteurs de ShipFast.
- La facturation passe uniquement par Stripe. Ni Lemon Squeezy, ni Polar, ni Paddle, et pas de
  forfaits à l'usage.
- Il lui faut un serveur que vous contrôlez. Ni Vercel, ni fonctions serverless.
- C'est Hono et Preact, pas Next.js. Si votre équipe vit dans Next.js, toutes les autres colonnes
  du tableau lui sont plus familières.

En échange : groupes avec rôles, facturation par membre, passkeys et second facteur, neuf langues,
un panneau d'administration et une appli qui marche hors ligne, le tout sous MIT, sur un serveur
à prix fixe par mois. Le plus rapide pour juger, c'est de cliquer dedans :
[la démo sur app.seedsaas.com](https://app.seedsaas.com) est l'application que vous avez le
premier jour, avec des personnes inventées dedans.

Aucun des quatre ne vous trouvera de clients. J'ai vérifié toutes les pages deux fois, ce n'est
pas inclus.
