---
slug: comparatif-shipfast-supastarter-makerkit
language: fr
translationOf: shipfast-vs-supastarter-vs-makerkit
title: "ShipFast vs Supastarter vs MakerKit : comparatif et une alternative gratuite"
seoTitle: "ShipFast vs Supastarter vs MakerKit : prix, licences, stack"
description: "ShipFast, Supastarter et MakerKit : prix, licence, stack, facturation, équipes et hébergement, avec sources. Quand chacun gagne, et une option gratuite."
tldr:
  - ShipFast coûte de 199 à 299 dollars en une fois et convient à un produit Next.js payé par des particuliers.
  - Supastarter (de 249 à 1 499 dollars) et MakerKit (349 ou 649) visent les équipes, avec organisations, rôles et facturation par siège.
  - Les trois sont payants et fermés. Seed est gratuit et sous MIT, avec équipes et facturation Stripe par membre, sur votre propre serveur.
  - "Le 18 décembre 2026, deux des trois étaient en promotion : vérifiez le prix le jour de l'achat."
topic: Questions
intro: "Trois boilerplates SaaS payants, une question : lequel vaut son prix ? J'ai mis ShipFast, Supastarter et MakerKit dans un seul tableau, avec une source et une date pour chaque fait, et ajouté le gratuit que je développe."
coverAlt: "Trois boîtes à outils fermées de tailles différentes sur une étagère en bois, chacune avec une étiquette de prix vierge, à côté d'un sachet de graines violet ouvert et d'une jeune pousse violette."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-18T09:00:00Z
newsletter: false
---

Dans ce comparatif ShipFast vs Supastarter vs MakerKit, tout se joue sur une question : qui paie
votre produit ? Des particuliers, et ShipFast suffit : un boilerplate Next.js à 199-299 dollars,
payé une fois, sans équipes. Des entreprises, et il vous faut des organisations, des rôles et une
facturation par siège, ce que proposent Supastarter (de 249 à 1 499 dollars) et MakerKit (349 ou
649 dollars au tarif normal). Les trois sont payants et fermés : vous achetez un accès à un dépôt
GitHub privé. L'alternative gratuite avec équipes et facturation s'appelle Seed, un starter sous
licence MIT sur Hono, Preact et Postgres.

Seed, c'est moi qui le développe, donc je prêche forcément pour ma paroisse. Pour que vous n'ayez
pas à me croire sur parole, chaque fait sur les trois autres renvoie à la page de l'éditeur, et
chacun a sa section sur les cas où il bat le mien. J'ai relevé toutes les pages le 18 décembre
2026. Quelque chose a changé ? [Ouvrez une issue](https://github.com/spy4x/seed/issues) et je
corrige.

## ShipFast, Supastarter, MakerKit et Seed dans un tableau

| Critère          | [ShipFast](https://shipfa.st/)                | [Supastarter](https://supastarter.dev/pricing)                  | [MakerKit](https://makerkit.dev/pricing)                          | [Seed](https://github.com/spy4x/seed)                                    |
| ---------------- | --------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Prix             | 199, 249 ou 299 dollars, une fois             | 249 (promotion), 799 ou 1 499 dollars, une fois                 | 349 ou 649 dollars, une fois (affichés à 226,85 ou 421,85)        | Gratuit                                                                  |
| Licence          | Payante ; ni revente ni redistribution du kit | Payante ; pas de redistribution ; dépôt public sur autorisation | Payante ; pas d'open source ; une licence par client              | MIT                                                                      |
| Framework        | Next.js                                       | Next.js ou TanStack Start, vendus séparément                    | Next.js 16, TanStack Start ou React Router 8                      | API en Hono, applis en Preact ; Deno, Node.js ou Bun                     |
| Base de données  | MongoDB ou Supabase                           | PostgreSQL avec Prisma ou Drizzle                               | Supabase, ou tout Postgres avec Drizzle ou Prisma                 | Postgres                                                                 |
| Connexion        | Google et liens magiques                      | Mot de passe, passkeys, liens magiques, OAuth, 2FA              | Mot de passe, liens magiques, passkeys, OAuth, MFA                | Mot de passe, passkeys, Google, GitHub, codes par e-mail, second facteur |
| Facturation      | Stripe ou Lemon Squeezy                       | Stripe, Polar, Creem ou Dodo Payments                           | Stripe, Lemon Squeezy ou Paddle ; forfait, par siège ou à l'usage | Stripe, par membre                                                       |
| Équipes et rôles | Non mentionné                                 | Organisations, rôles, facturation par siège                     | Équipes, rôles, invitations                                       | Groupes, rôles, invitations                                              |
| Langues (i18n)   | Non mentionné                                 | Oui                                                             | Oui                                                               | Neuf, dont l'arabe de droite à gauche                                    |
| Hébergement      | Vercel cité comme option gratuite             | Vercel et serverless, ou Docker                                 | Vercel, Cloudflare, Docker, un VPS ou Railway, selon le kit       | Un serveur Linux, Docker Compose                                         |
| Code source      | Dépôt privé                                   | Dépôt privé                                                     | Dépôt privé ; le kit gratuit Lite est public                      | Dépôt public                                                             |
| Étoiles GitHub   | Dépôt privé                                   | Dépôt privé                                                     | Dépôt privé (Lite : 469)                                          | 33                                                                       |

Lemon Squeezy n'accepte plus de nouvelles inscriptions et
[ferme le 31 mars 2027](https://www.lemonsqueezy.com/).

Vérifié le 18 décembre 2026. « Non mentionné » veut dire que l'éditeur n'en parle pas sur ses
pages, pas que c'est impossible à ajouter. Les lignes de licence résument la
[licence de ShipFast](https://shipfa.st/license), la
[licence de Supastarter](https://supastarter.dev/legal/license) et la
[FAQ tarifaire de MakerKit](https://makerkit.dev/pricing). La facturation de MakerKit vient de sa
[documentation](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) ; sa page
d'accueil affiche aussi Polar. Les étoiles viennent de l'API GitHub :
[MakerKit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) et
[Seed](https://github.com/spy4x/seed).

## Combien coûte vraiment chaque kit ?

Les trois changent souvent leurs prix, et deux étaient en promotion le jour où j'ai regardé :

- **ShipFast** : Starter à 199 dollars, All-in à 249, et 299 avec la formation CodeFast de Marc
  Lou. Chaque prix est affiché à côté d'un prix barré (299, 349 et 648). On paie une fois et on
  s'en sert pour autant de projets qu'on veut.
- **Supastarter** : Solo, pour un développeur, passe de 349 à 249 dollars jusqu'au 31 décembre
  2026. Startup coûte 799 pour une équipe de cinq au plus, Agency 1 499 pour dix au plus, avec
  marque blanche et projets clients. Paiement unique, accès à vie.
- **MakerKit** : au tarif normal, Pro (un développeur) coûte 349 dollars et Teams (jusqu'à cinq)
  649, mais le 18 décembre la page affichait 226,85 et 421,85, sans dire pourquoi ni jusqu'à
  quand. Un kit Cloudflare à part sort à 199 et 399. Pas d'abonnement, rien à payer par appli.

L'entrée la moins chère est ShipFast Starter, la plus chère Supastarter Agency. Entre les deux,
1 300 dollars, de quoi hésiter un bon moment devant le bouton « Acheter ».

## Que permettent les licences ?

Aucun des trois ne vous laisse publier votre projet en open source sans demander. ShipFast
interdit de revendre ou de redistribuer le boilerplate comme produit à part entière. Supastarter
vous laisse vendre autant de produits finis que vous voulez, mais un dépôt public demande l'accord
de l'auteur. MakerKit est le plus strict : le code de ses kits payants ne peut pas être publié, un
freelance doit prendre une licence par client, et l'achat du code source n'est pas remboursable.

Seed est sous MIT. Vendez-le, forkez-le, publiez-le, donnez-le à un client : la section s'arrête
là.

## Lequel choisir ?

Mon avis, sachant que l'un des quatre est le mien :

- Vous vendez à des particuliers, sur Next.js, et voulez lancer lundi : **ShipFast**. C'est le
  moins cher et le plus simple, et il ne prétend pas être autre chose.
- Vous faites des produits pour des clients, ou vous encaissez via Creem ou Dodo Payments :
  **Supastarter**.
- Vous vendez à des entreprises et tenez à Supabase, ou voulez choisir votre framework :
  **MakerKit**.
- Vous vendez à des entreprises, sans licence à payer ni code fermé, avec une facture
  d'hébergement fixe : **Seed**.

Pour creuser un kit en particulier, j'ai comparé chacun à ses alternatives :
[alternatives à ShipFast](/fr/blog/alternatives-a-shipfast),
[alternatives à Supastarter](/fr/blog/alternatives-a-supastarter) et
[alternatives à MakerKit](/fr/blog/alternatives-a-makerkit). Et Seed face à chacun, fonction par
fonction : [ShipFast](/fr/compare/shipfast), [Supastarter](/fr/compare/supastarter),
[MakerKit](/fr/compare/makerkit).

## Quand un kit payant est-il le meilleur choix ?

**ShipFast**, si vous voulez Next.js et tout son écosystème, une landing page, des paiements et un
blog en ligne en quelques jours, et beaucoup de monde à qui poser vos questions : la page annonce
8 456 makers et un Discord de plus de 5 000 personnes. C'est aussi le seul des quatre qui tourne
sur MongoDB.

**Supastarter**, si vous encaissez via Creem ou Dodo Payments. Il gère les deux, en plus de Stripe
et Polar ; Seed ne gère que Stripe, et la
[documentation de MakerKit](https://makerkit.dev/docs/next-supabase-turbo/billing/overview) cite
Stripe, Lemon Squeezy et Paddle. Il convient aussi à une agence : la licence Agency couvre les
projets clients et la marque blanche pour dix développeurs au plus. Enfin, il se déploie sur
Vercel ou en serverless, ce que Seed ne fait pas.

**MakerKit**, si vous voulez Supabase avec des droits vérifiés à la fois dans l'appli et dans les
politiques de la base, ou une facturation à l'usage, que Seed n'a pas. C'est aussi lui qui offre le
plus de frameworks (Next.js, TanStack Start, React Router), un kit Cloudflare avec une appli mobile
Expo, et des règles, des skills et un serveur MCP pour les agents de code.

## Où Seed est-il moins bon ?

Gratuit ne veut pas dire sans défauts. Ceux de Seed :

- Il est jeune et surtout développé par une seule personne : moi. 33 étoiles sur GitHub, c'est peu
  face aux milliers d'acheteurs de ShipFast.
- La facturation passe uniquement par Stripe. Pas de Polar ni de Paddle, et pas de
  forfaits à l'usage.
- Il lui faut un serveur à vous. Ni Vercel ni fonctions serverless.
- C'est Hono et Preact, pas Next.js. Si votre équipe vit dans Next.js, n'importe quelle autre
  colonne du tableau lui sera plus familière.

En échange, vous avez des groupes avec rôles, la facturation par membre, les passkeys et un second
facteur, neuf langues, un panneau d'administration et une appli hors ligne. Le tout sous MIT, sur
un seul serveur à prix fixe chaque mois. Le plus rapide pour juger, c'est de cliquer partout :
[la démo sur app.seedsaas.com](https://app.seedsaas.com) est l'appli que vous aurez le premier
jour, avec des utilisateurs inventés.

Aucun des quatre ne vous trouvera de clients, en revanche. J'ai fouillé toutes les pages deux
fois, l'option n'existe dans aucune formule.
