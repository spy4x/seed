---
slug: alternatives-a-shipfast
language: fr
translationOf: shipfast-alternatives
title: "Alternatives à ShipFast : 7 boilerplates SaaS gratuits et payants"
seoTitle: "Alternatives à ShipFast : 7 boilerplates SaaS comparés"
description: Quelle alternative à ShipFast choisir ? Sept boilerplates SaaS comparés sur prix, licence, stack, équipes et hébergement, chaque fait sourcé et daté.
tldr:
  - ShipFast coûte de 199 à 299 dollars en une fois et convient aux produits payés par une seule personne.
  - "Gratuits et sous licence MIT : Seed, Open SaaS, ShipFree et le Next.js SaaS Starter."
  - Si vos clients sont des équipes, prenez un modèle avec groupes, rôles et facturation par membre.
  - Freelance ou agence ? Sous MIT, le code se remet au client sans licence à racheter.
topic: Questions
intro: "ShipFast est un bon kit, mais ce n'est pas le seul, et il n'est pas gratuit. J'ai comparé sept boilerplates sur le prix, la licence, la stack, les équipes et l'hébergement, avec une source pour chaque fait."
coverAlt: "Sept voiliers de formes différentes alignés sur une eau calme, dont un violet."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T09:00:00Z
newsletter: false
---

Si chaque client paie son propre abonnement, la première alternative gratuite à ShipFast que
j’essaierais est ShipFree. Si une entreprise paie pour toute son équipe, je choisirais Seed pour
facturer par membre.

Votre client invite sa comptable à vérifier ses dépenses. Peut-elle les consulter sans pouvoir les
modifier ? Faut-il payer une place de plus pour un accès en lecture seule ?

Je développe Seed. Les tarifs, y compris ceux du résumé, et les chiffres des communautés datent de
ma visite du 3 novembre 2026. Si quelque chose a changé,
[signalez-le sur GitHub](https://github.com/spy4x/seed/issues) et je corrigerai.

## Que comprend la licence ShipFast ?

Le 3 novembre 2026, Marc Lou affichait ces tarifs en paiement unique sur la
[page de ShipFast](https://shipfa.st/). CodeFast est sa formation.

| ShipFast            | USD |
| ------------------- | --- |
| Starter             | 199 |
| All-in              | 249 |
| ShipFast + CodeFast | 299 |

La [licence](https://shipfa.st/license) autorise autant de projets commerciaux que vous voulez.
ShipFast conserve les droits sur le code et interdit la revente et la redistribution du modèle. Je
demanderais son accord avant de publier le code de mon application, un cas que la licence ne précise
pas.

Le modèle Next.js utilise NextAuth pour la connexion par Google ou par lien reçu par e-mail. Vous
choisissez MongoDB ou Supabase pour les données, Stripe ou Lemon Squeezy pour les paiements et
Mailgun ou Resend pour les e-mails. Lemon Squeezy n’accepte plus de nouvelles inscriptions et
[ferme le 31 mars 2027](https://www.lemonsqueezy.com/). Vous avez aussi un blog et des outils de
référencement.

Je n’ai trouvé ni groupes, ni organisations, ni rôles sur la page. Je n’y ai pas vu non plus de
second facteur, de clés d’accès, de panneau d’administration ou de traductions. Pour une application
destinée aux entreprises, je pourrais passer mon premier mois à les ajouter.

## Quels modèles gèrent les équipes ?

Voici les prix et les fonctions relevés le 3 novembre 2026. « Non mentionnés » indique que je n’ai
rien trouvé sur la page du produit. Vous pouvez ajouter ces fonctions.

| Modèle                                                                | Prix                         | Licence                      | Stack                                    | Équipes et rôles            | Hébergement                             |
| --------------------------------------------------------------------- | ---------------------------- | ---------------------------- | ---------------------------------------- | --------------------------- | --------------------------------------- |
| [ShipFast](https://shipfa.st/)                                        | 199 ou 249 USD, une fois     | Payante, sans redistribution | Next.js ; MongoDB ou Supabase            | Non mentionnés              | Vercel cité comme option gratuite       |
| [Seed](https://github.com/spy4x/seed)                                 | Gratuit                      | MIT                          | Deno, Hono, Preact ; Postgres            | Oui, facturation par membre | Un serveur Linux à vous, Docker Compose |
| [Open SaaS](https://github.com/wasp-lang/open-saas)                   | Gratuit                      | MIT                          | Wasp (React, Node.js, Prisma) ; Postgres | Non mentionnés              | Railway ou Fly.io en une commande       |
| [ShipFree](https://github.com/revokslab/shipfree)                     | Gratuit                      | MIT                          | Next.js, Bun, Drizzle ; Postgres         | Non mentionnés              | Vercel ou Docker                        |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)        | Gratuit                      | MIT                          | Next.js, Drizzle ; Postgres              | Owner et Member             | Vercel                                  |
| [Ixartz SaaS Boilerplate](https://github.com/ixartz/SaaS-Boilerplate) | Gratuit ; éditions payantes  | MIT (édition gratuite)       | Next.js, Clerk, Drizzle                  | Oui                         | Non précisé ; Node.js 24+               |
| [Makerkit](https://makerkit.dev/pricing)                              | 299 ou 599 USD, une fois     | Payante ; Lite sous MIT      | Next.js, React Router ou TanStack Start  | Oui                         | Vercel, Cloudflare, Docker ou VPS       |
| [Supastarter](https://supastarter.dev/)                               | De 349 à 1 499 USD, une fois | Payante                      | Next.js, Nuxt ou TanStack Start          | Oui, facturation par siège  | Vercel, serverless ou Docker            |

Makerkit proposait ces remises le 3 novembre 2026. Chez Ixartz, il faut passer à Pro ou Max pour
encaisser avec Stripe.

| Makerkit (USD) | Après remise |
| -------------- | ------------ |
| 349            | 299          |
| 649            | 599          |

## Quel code pouvez-vous livrer à un client ?

Si vous travaillez en agence, vérifiez ce que vous pourrez remettre au client avant d’acheter
ShipFast. Chez Supastarter, la licence Agency couvrait jusqu’à dix développeurs pour les projets
clients. C’était le haut de la fourchette du tableau.

Avec Seed, Open SaaS ou ShipFree sous licence MIT, le client peut confier le code à un autre
prestataire sans racheter de licence. Seed propose neuf langues, dont le français dans
l’application, l’administration, le site et les e-mails.

## Quelle alternative gratuite se rapproche le plus de ShipFast ?

ShipFree se présente comme une alternative à ShipFast. Vous gardez Next.js avec Bun, Drizzle et
Better Auth. Il prend en charge Stripe et cinq autres prestataires de paiement et existe en
français, anglais et espagnol.

Je choisirais Open SaaS pour son tableau de bord et l’envoi de fichiers sur S3 avec Wasp. Il
comprend un site de documentation et gère les paiements avec Stripe, Polar ou Lemon Squeezy.

Le code du Next.js SaaS Starter se lit en un après-midi. Vous avez la connexion par e-mail, Stripe
Checkout et les rôles Owner et Member dans chaque équipe.

Voici les chiffres que j’ai relevés le 3 novembre 2026.

| Projet               | Communauté                                         |
| -------------------- | -------------------------------------------------- |
| ShipFast             | Environ 8 400 créateurs, plus de 5 000 sur Discord |
| ShipFree             | Environ 1 700 étoiles GitHub                       |
| Open SaaS            | Environ 16 200 étoiles GitHub                      |
| Next.js SaaS Starter | Environ 16 200 étoiles GitHub                      |

## Quel rôle donner à la comptable ?

Dans Seed, je lui donnerais le rôle de lectrice. Chaque personne obtient un groupe à l’inscription,
avec des rôles allant jusqu’à celui de propriétaire.

Avec Pro, l’envoi de l’invitation n’ajoute aucune place. Dès que la comptable accepte, Stripe
compte une place de plus, même si elle n’a accès qu’à la lecture.

Parmi les offres payantes, Makerkit et Supastarter gèrent les organisations. Supastarter propose
quatre prestataires de paiement : Stripe, Polar, Creem et Dodo Payments.

Pour vous connecter, vous avez le choix entre mot de passe, clé d’accès, code par e-mail, Google et
GitHub. Vous pouvez ajouter une application d’authentification comme second facteur.

Pour rembourser un client, cherchez son compte dans le panneau d’administration. Il a son propre
domaine et consigne chaque action dans un journal d’audit. L’application fonctionne hors ligne et se
met à jour en temps réel.

Je loue un serveur où tout tourne avec Docker Compose, y compris Postgres et la supervision. Le
[coût mensuel](/fr/pricing) reste fixe quand le trafic grimpe.

La licence MIT vous permet de créer votre version, de la vendre ou d’en publier le code. Le
[comparatif](/fr/compare) couvre 20 fonctions sur six modèles.

## Quand garder ShipFast ?

Si je travaillais déjà avec Next.js et React et que je voulais lancer ce week-end ma page de vente,
mon blog et mes paiements pour des particuliers, je garderais ShipFast. On peut poser ses questions
sur Discord et acheter la formation avec le modèle.

Je le choisirais aussi pour Vercel ou des fonctions serverless. Seed demande un
serveur que vous contrôlez et ne gère que Stripe. Stripe peut y être lui-même votre merchant of
record : avec
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
il vend pour votre compte et déclare les taxes sur les ventes, une fois votre compte approuvé.

Seed est jeune et je suis seul à en assurer la maintenance. L’API, le worker, la migration et le
site tournent sans modification sur Deno, Node.js et Bun.

## Que vérifier en dix minutes ?

Notez qui paie. Pour une équipe avec un administrateur, écartez les modèles où tout reste à faire
pour les groupes et les rôles. Choisissez un hébergement dans vos moyens et des outils que vous
saurez déboguer en pleine nuit.

Avant d’acheter, essayez la démo ou lancez le code du dépôt. Sur la page de connexion de
[Seed](https://app.seedsaas.com), choisissez la démo en mode invité. Ouvrez la liste des membres
de votre groupe. Qui a le rôle que vous donneriez à la comptable ?
