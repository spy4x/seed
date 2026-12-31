---
slug: alternatives-a-supastarter
language: fr
translationOf: supastarter-alternatives
title: "Alternatives à Supastarter : boilerplates SaaS gratuits et payants pour les équipes"
seoTitle: "Alternatives à Supastarter : boilerplates SaaS pour équipes"
description: "Supastarter coûte de 349 à 1 499 dollars, en une fois. Alternatives gratuites et payantes avec organisations et facturation par siège, sources à l'appui."
tldr:
  - Supastarter est un kit payant pour Next.js, Nuxt ou TanStack Start, à 349, 799 ou 1 499 dollars, payés une fois.
  - Seed est une alternative gratuite sous MIT, avec groupes, rôles et facturation Stripe par membre.
  - Makerkit est le concurrent payant le plus proche ; le Next.js SaaS Starter, le plus petit gratuit.
  - Gardez Supastarter si vous voulez Vue, un autre prestataire de paiement que Stripe ou des exemples d'IA.
topic: Questions
intro: "Supastarter est l'un des kits SaaS payants les plus complets, avec organisations, facturation par siège et quatre prestataires de paiement. Il coûte aussi de 349 à 1 499 dollars. Je l'ai comparé aux alternatives gratuites et payantes qui gèrent elles aussi les équipes, avec une source pour chaque fait."
relatedFeature: groups
coverAlt: "Un long bateau d'aviron violet aux nombreuses rames et aux sièges vides, amarré à un ponton où mouille un yacht gris portant une étiquette de prix vierge."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-04T09:00:00Z
newsletter: false
---

Si vous facturez chaque équipe au nombre de membres, j’essaierais Seed comme alternative gratuite à
Supastarter. Les groupes, les rôles et la facturation par membre avec Stripe sont inclus. Makerkit
est l’option payante la plus proche.

Supposons que vous développiez seul une application que vous vendez à une agence. Il vous faut une
licence pour un développeur. Quand l’agence recrute une graphiste, c’est son abonnement à elle qui
change.

Je développe Seed. Les tarifs, y compris ceux du résumé, et les étoiles GitHub datent de ma visite
du 4 novembre 2026. Si quelque chose a changé,
[signalez-le sur GitHub](https://github.com/spy4x/seed/issues) et je corrigerai.

## Quelle licence acheter en agence ?

[Supastarter](https://supastarter.dev/) affichait ces tarifs le 4 novembre 2026. Le paiement unique
comprenait les mises à jour à vie.

| Licence | USD  | Développeurs | Projets illimités | Avantages                                                       |
| ------- | ---- | ------------ | ----------------- | --------------------------------------------------------------- |
| Solo    | 349  | 1            | Personnels        | Usage commercial                                                |
| Startup | 799  | Jusqu’à 5    | En équipe         | Consultation de 60 minutes et assistance prioritaire par e-mail |
| Agency  | 1499 | Jusqu’à 10   | Pour des clients  | Marque blanche et canal Discord privé avec le fondateur         |

La [licence](https://supastarter.dev/legal/license) permet de créer et de vendre autant de produits
que vous voulez, pour vous ou vos clients. Un indépendant peut acheter au nom du client. Pour une
équipe qui livre plusieurs clients, je regarderais l’offre Agency.

La redistribution du code et le partage de la licence sont interdits. Il faut l’accord de l’auteur
pour ouvrir le dépôt au public. Je me renseignerais aussi sur les remboursements avant l’achat, car
je n’ai trouvé aucune condition sur les pages consultées.

Avec Seed sous licence MIT, le client peut confier le code à un autre prestataire sans racheter de
licence.

## Que se passe-t-il à l’arrivée de la graphiste ?

L’agence peut l’inviter dans son organisation, lui donner un rôle et payer par siège. Supastarter
accepte quatre prestataires de paiement : Stripe, Polar, Creem et Dodo Payments.

Better Auth gère la connexion par mot de passe, clé d’accès, lien par e-mail ou OAuth et le second
facteur. Un superadministrateur peut se connecter sous l’identité d’un utilisateur.

Vous avez aussi des traductions, un blog et une documentation en MDX et un exemple de chatbot avec
IA. Les tâches de fond passent par trigger.dev ou QStash. S3 stocke les fichiers et Sentry suit les
erreurs.

Prisma ou Drizzle utilise PostgreSQL par défaut. Les
[guides de déploiement](https://supastarter.dev/docs/nextjs) couvrent Vercel, Render, Fly.io,
Netlify, Docker, Coolify et Railway.

## Quelles offres incluent la facturation par siège ?

Prix et fonctions relevés le 4 novembre 2026. « Non mentionné » indique que la page ne précisait
rien sur ce point. Vous pouvez ajouter la fonction.

| Boilerplate                                                    | Prix                                   | Licence                        | Stack                                      | Équipes et rôles           | Hébergement                                 |
| -------------------------------------------------------------- | -------------------------------------- | ------------------------------ | ------------------------------------------ | -------------------------- | ------------------------------------------- |
| [Supastarter](https://supastarter.dev/)                        | 349, 799 ou 1 499 $                    | Payante, pas de redistribution | Next.js, Nuxt ou TanStack Start ; Postgres | Oui, facturation par siège | Vercel, Docker, Coolify et d'autres         |
| [Seed](https://github.com/spy4x/seed)                          | Gratuit                                | MIT                            | Hono, Preact ; Postgres                    | Oui, par membre            | Votre serveur, Docker Compose               |
| [Makerkit](https://makerkit.dev/pricing)                       | 299 ou 599 $ (prix catalogue 349, 649) | Payante ; kit Lite sous MIT    | Next.js, React Router ou TanStack Start    | Oui, par siège             | Vercel recommandé ; Cloudflare, Docker, VPS |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) | Gratuit                                | MIT                            | Next.js, Drizzle ; Postgres                | Owner et Member            | Vercel                                      |
| [Open SaaS](https://github.com/wasp-lang/open-saas)            | Gratuit                                | MIT                            | Wasp (React, Node.js, Prisma) ; Postgres   | Non mentionné              | Railway ou Fly.io, ou tout hébergeur        |

Makerkit proposait une remise et sa FAQ reprenait encore les prix barrés. Le
[comparatif](/fr/compare) couvre 20 fonctions sur six modèles.

## Que peut-on faire gratuitement ?

Le code de Seed est gratuit. L’agence obtient son propre groupe à l’inscription.

Si vous activez la facturation et gardez les formules par défaut, l’agence ne peut inviter que
des lecteurs avec Free. Pour inviter la graphiste avec le rôle d’éditeur, il lui faut Pro.
Elle peut le faire pendant les 14 jours d’essai.

Avec Pro, l’envoi de l’invitation n’ajoute aucune place. Dès que la graphiste accepte, Stripe
compte une place de plus, même pour un accès en lecture seule. En cas d’échec du paiement,
le client dispose d’un délai de grâce.

Vous pouvez vous connecter par mot de passe, clé d’accès, code par e-mail, Google ou GitHub et
ajouter une application d’authentification comme second facteur. Pour rembourser un client, cherchez
son compte dans l’administration, qui a son propre domaine et journalise chaque action.

La graphiste peut ouvrir l’application hors ligne et mettre ses modifications en attente. Les mises
à jour arrivent en temps réel par WebSocket.

Seed propose neuf langues, dont l’arabe de droite à gauche et le français dans l’application,
l’administration, le site et les e-mails. J’ai inclus dans Docker Compose les sauvegardes et la
supervision avec VictoriaMetrics et Grafana.

Le Next.js SaaS Starter se lit en un après-midi. Il comprend l’accès par e-mail et mot de passe,
Stripe Checkout et les rôles Owner et Member. À vous d’ajouter la facturation par siège.

Open SaaS propose un tableau de bord, l’envoi de fichiers sur S3, des tâches de fond et les
paiements par Stripe, Polar ou Lemon Squeezy. Lemon Squeezy n’accepte plus de nouvelles
inscriptions et [ferme le 31 mars 2027](https://www.lemonsqueezy.com/). Le README d’Open SaaS ne
mentionnait pas les équipes.

Chacun de ces projets comptait environ 16 300 étoiles sur GitHub quand j’ai vérifié.

## Combien coûte l’hébergement par mois ?

Les guides de Supastarter commencent par Vercel et proposent Supabase pour gérer Postgres. Vous
pouvez aussi héberger Supastarter avec Docker sur un serveur loué, comme je le fais avec Seed.
Combien paieriez-vous pour déléguer la gestion du serveur ?

Voici mon estimation mensuelle pour un développeur au 4 novembre 2026. Déplacez le curseur pour
changer la taille de l’équipe de développement.

<HostingCost server="cx23" developers={1} />

| Seed / Hetzner CX23 | Vercel Pro + Supabase Pro |
| ------------------- | ------------------------- |
| 12,48 €             | 45 USD                    |

Voici [comment déployer Seed sur votre serveur](/fr/docs/deploy).

## Quand acheter Supastarter ?

Pour Vue, je prendrais l’édition Nuxt. Seed utilise Preact et Makerkit, React. Je choisirais aussi
Supastarter pour Vercel ou les fonctions serverless, car Seed exige un serveur que vous contrôlez.

Pour confier les taxes sur les ventes à quelqu’un d’autre, vous pouvez rester sur Seed. Avec
[Managed Payments](https://github.com/spy4x/seed/blob/main/docs/billing.md#managed-payments),
Stripe vend pour votre compte comme vendeur officiel (merchant of record) et déclare les taxes, une
fois votre compte approuvé. [Polar](https://polar.sh/) se présente aussi comme merchant of record. Pour
Polar, je prendrais Supastarter, car Seed ne prend en charge que Stripe.

Supastarter propose aussi la facturation à l’usage et l’exemple de chatbot. Dans Seed, il faudrait
les ajouter vous-même. Là où Supastarter permet au support de se connecter sous l’identité d’un
utilisateur, Seed ouvre une vue en lecture seule de l’application de cette personne.

Pour un entretien avec le vendeur, je regarderais Startup ou Agency. Sur Seed, vous me trouverez
dans les tickets GitHub. Le projet est jeune et je suis seul à en assurer la maintenance.

[L’API et le worker](https://github.com/spy4x/seed/blob/main/docs/apps.md) tournent sur Deno,
Node.js ou Bun. Pour les tâches et les tests, il faut encore Deno.

## Que puis-je essayer comme invité ?

Si vous vendez aux particuliers, j’ai comparé sept
[alternatives à ShipFast](/fr/blog/alternatives-a-shipfast). Pour l’agence, je prendrais deux
minutes avant de cloner [le dépôt](https://github.com/spy4x/seed).

Sur la page de connexion de [Seed](https://app.seedsaas.com), choisissez la démo en mode invité.
Ouvrez la liste des membres du groupe dont vous êtes propriétaire. Qui peut modifier les notes
et qui peut seulement les lire ?
