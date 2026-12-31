---
slug: alternatives-a-makerkit
language: fr
translationOf: makerkit-alternatives
title: "Alternatives à Makerkit : boilerplates SaaS gratuits, et quand payer"
seoTitle: "Alternatives à Makerkit : boilerplates SaaS gratuits et open source"
description: "Makerkit coûte 349 dollars ou plus, et Lite, son kit gratuit, n'a ni facturation ni équipes. Les alternatives gratuites qui ont les deux, et quand payer Makerkit."
tldr:
  - Makerkit coûte 349 dollars pour un développeur ou 649 pour une équipe, en une fois et sans remboursement.
  - Son kit gratuit, Lite, arrive sans facturation, sans équipes et sans panneau d'administration.
  - Seed a les trois. Il est gratuit, sous licence MIT, et tourne sur votre propre serveur.
  - Payez Makerkit si vous voulez Supabase, Next.js, React Router ou une app React Native.
topic: Questions
intro: "Le Makerkit gratuit s'arrête là où commence un produit pour équipes : la facturation, les comptes d'équipe et le panneau d'administration sont dans le kit payant. Voici ce que vous pouvez avoir gratuitement, et quand je paierais."
relatedFeature: deploy
coverAlt: "Une grande caisse à outils violette ouverte, ses plateaux pleins d'outils, à côté d'une petite caisse grise fermée par un cadenas."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-05T09:00:00Z
newsletter: false
---

L'alternative gratuite la plus proche de Makerkit est Seed. On y trouve ce qui manque à Lite, le kit
gratuit de Makerkit : les équipes, la facturation et un panneau d'administration. C'est moi qui
développe Seed, alors pesez mes conseils en conséquence.

Pour rester gratuitement sur Next.js, regardez le Next.js SaaS Starter. Si payer ne vous dérange
pas, comparez Makerkit et Supastarter. Makerkit démarre à 349 dollars, payés une seule fois.

## Que propose Makerkit, et que manque-t-il à Lite ?

Le [Makerkit](https://makerkit.dev/) payant est une base finie pour un produit que vous vendez à des
équipes. Il apporte la connexion, les comptes d'équipe avec rôles et invitations, et la facturation
par Stripe. Un super-admin peut bannir un utilisateur ou se connecter à sa place. Un blog, une doc
et les traductions sont compris.

Vous choisissez d'abord le côté base de données : Supabase, Drizzle ou Prisma. Le framework est
Next.js ou TanStack Start, et React Router aussi avec Supabase. Un
[kit pour Cloudflare](https://makerkit.dev/cloudflare), plus récent, se vend à part et comprend une
app React Native.

La [page des prix](https://makerkit.dev/pricing) affiche deux licences, payées une fois, avec mises
à jour à vie. Pro vaut pour un développeur, Teams pour cinq au maximum.

[Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) est gratuit et sous MIT :
vous pouvez lire son code avant de dépenser quoi que ce soit. Il contient Next.js, Supabase, la
connexion, une page de profil, les traductions et des pages marketing.

Son README dit aussi ce que seul le kit payant possède : la facturation, les comptes d'équipe, les
e-mails, le blog et le panneau super-admin. Si vous vendez à des équipes, cette liste représente vos
premières semaines de travail.

## Freelance ou agence : ce que la licence change

Lisez la [licence de Makerkit](https://makerkit.dev/license) avant de payer. Je serais tombé dans
ces trois pièges :

- travailler pour des clients demande la licence Teams, et chaque client qui reçoit le code doit
  avoir la sienne ;
- un produit bâti sur un kit payant ne peut pas être publié en open source ;
- il n'y a pas de remboursement.

Seed est sous licence MIT. Publiez votre produit en open source ou livrez-en dix à dix clients :
personne n'achète de seconde licence, et chacun peut confier son code à qui il veut. Seed parle
aussi français, de l'application aux e-mails.

## Makerkit et ses alternatives dans un tableau

| Boilerplate                                                               | Prix                                  | Licence                              | Stack                                   | Équipes et facturation               | Hébergement                                 |
| ------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------ | --------------------------------------- | ------------------------------------ | ------------------------------------------- |
| [Makerkit](https://makerkit.dev/pricing)                                  | 349 ou 649 dollars en une fois        | Payante, pas d'open source           | Next.js, React Router ou TanStack Start | Oui, forfait, par siège ou à l'usage | Vercel recommandé ; Cloudflare, Docker, VPS |
| [Makerkit Lite](https://github.com/makerkit/nextjs-saas-starter-kit-lite) | Gratuit                               | MIT                                  | Next.js, Supabase                       | Non                                  | Non vérifié                                 |
| [Seed](https://github.com/spy4x/seed)                                     | Gratuit                               | MIT                                  | Hono, Preact ; Postgres                 | Oui, par membre                      | Votre propre serveur, Docker Compose        |
| [Supastarter](https://supastarter.dev/pricing)                            | 349, 799 ou 1 499 dollars en une fois | [Payante, pas de redistribution][sl] | Next.js ou TanStack Start               | Oui, par siège                       | Vercel, Docker, Coolify et d'autres         |
| [Next.js SaaS Starter](https://github.com/nextjs/saas-starter)            | Gratuit                               | MIT                                  | Next.js, Drizzle ; Postgres             | Owner et Member ; Stripe Checkout    | Vercel                                      |

J'ai lu chaque page citée ici le 28 décembre 2026, et les prix sont ceux du catalogue. L'hébergement
de Makerkit vient de sa
[checklist de mise en production](https://makerkit.dev/docs/next-supabase-turbo/going-to-production/checklist).
Quelque chose a changé ? [Ouvrez une issue](https://github.com/spy4x/seed/issues) et je corrige.

Le [comparatif complet](/fr/compare) met davantage de starters côte à côte, fonction par fonction.

## Quelle alternative gratuite a ce qui manque à Makerkit Lite ?

Seed. Chacun reçoit un groupe à l'inscription et y invite d'autres personnes par e-mail, avec des
rôles qui vont de lecteur à propriétaire. Stripe facture par membre, donc la facture suit la taille
du groupe. Sur l'offre gratuite, un invité arrive seulement comme lecteur ; les autres rôles
viennent avec l'offre payante.

L'app d'administration a sa propre adresse. Vous y retrouvez une personne, vous remboursez un
paiement, et le journal d'audit dit qui de votre équipe l'a fait.

Je n'ai pas trouvé deux des fonctions de Seed sur la page d'accueil de Makerkit. L'app s'ouvre sans
connexion et envoie vos modifications plus tard. La surveillance du serveur et les sauvegardes sont
dans le fichier Compose. Les sauvegardes sont coupées tant que vous ne leur donnez pas
[un bucket et sa clé](https://github.com/spy4x/seed/blob/main/docs/backups.md) : faites-le avant
votre premier client.

Voici les points faibles. Seed est jeune et je suis seul à le maintenir. Les apps
[Android](https://github.com/spy4x/seed/blob/main/docs/android.md) et
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) affichent l'app web, et celle de bureau
[n'existe pas encore](https://github.com/spy4x/seed/issues/203).

Le Next.js SaaS Starter en fait moins. Il a des équipes avec Owner et Member, Stripe Checkout et le
Customer Portal. On s'y connecte par e-mail et mot de passe, et son README ne cite aucun panneau
d'administration. Son dernier commit avait un an quand j'ai regardé : prévoyez de mettre les paquets
à jour vous-même.

## Combien coûte l'hébergement en plus ?

La checklist de Makerkit recommande Vercel, et son kit principal tourne sur Supabase. Les deux ont
une offre gratuite ; je compare ici leurs offres Pro, et Vercel compte chaque développeur. Seed
tourne sur un seul serveur que vous louez. Choisissez un serveur et une taille d'équipe :

<HostingCost server="cx23" developers={1} />

Pour un développeur, Seed sur le plus petit serveur coûte 12,48 € par mois, contre 45 dollars pour
Vercel Pro avec Supabase Pro. Les prix du serveur sont ceux de Hetzner au 3 novembre 2026.

Le duo plus cher en fait davantage : il se met à jour et se sauvegarde tout seul. Sur votre serveur,
quelqu'un doit installer les mises à jour, et ce quelqu'un, c'est vous.

Le [guide de déploiement](/fr/docs/deploy) montre comment installer Seed sur un serveur. Makerkit
peut aussi vivre sur le vôtre, avec plus de configuration d'après sa checklist.

## Quand Makerkit vaut-il son prix ?

Je le paierais dans ces cas :

- Vous voulez Supabase. Le kit principal de Makerkit est construit autour ; Seed a son propre
  Postgres et sa propre connexion.
- Vous voulez Next.js ou React Router. Seed est en Preact partout, site public compris.
- Vous voulez facturer à l'usage, ou passer par Polar. Seed facture par membre, avec Stripe
  uniquement.
- Votre support doit pouvoir se connecter comme un utilisateur et agir à sa place. Depuis le panneau
  d'administration de Seed, il peut ouvrir l'app d'une personne, mais seulement pour regarder : la
  vue est en lecture seule.
- Vous voulez une app React Native. Les apps mobiles de Seed affichent l'app web.
- Votre agent de code doit apprendre le kit par un serveur MCP. Seed lui donne
  [des consignes écrites et des skills](/fr/docs/ai-agents). Il a aussi des serveurs MCP, mais ils
  permettent à un assistant d'utiliser le produit en marche.
- Vous voulez un kit qui a des années derrière lui. Makerkit se dit maintenu à plein temps depuis 2022.

## Comment essayer Seed avant de choisir ?

Ouvrez la [démo en ligne](https://app.seedsaas.com) : un clic vous donne un compte invité avec des
données d'exemple. Faites ce que votre client fera le premier jour : créer une équipe, écrire une
note, ouvrir la facturation. Pour inviter quelqu'un, il faut un compte avec une adresse e-mail ; un
invité ne peut pas. La démo est effacée chaque nuit, vous ne pouvez donc rien y casser qui me
manquerait. Le code est dans [le dépôt](https://github.com/spy4x/seed).

Clonez ensuite Makerkit Lite et passez-y une heure. Si aucun des deux ne convient, il y a d'autres
candidats dans [les alternatives à Supastarter](/fr/blog/alternatives-a-supastarter).

[sl]: https://supastarter.dev/legal/license
