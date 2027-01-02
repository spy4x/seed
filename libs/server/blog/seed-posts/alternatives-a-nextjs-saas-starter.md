---
slug: alternatives-a-nextjs-saas-starter
language: fr
translationOf: nextjs-saas-starter-alternatives
title: "Alternatives au Next.js SaaS Starter : que prendre quand il devient trop petit"
seoTitle: "Alternatives au Next.js SaaS Starter, gratuites et payantes"
description: "Le Next.js SaaS Starter est gratuit et volontairement minimal : ni mot de passe oublié, ni e-mail d'invitation. Que prendre quand il vous les faut."
tldr:
  - Le Next.js SaaS Starter est gratuit sous licence MIT, avec des équipes simples et Stripe Checkout.
  - Il n'envoie aucun e-mail. Les invitations et le mot de passe oublié sont à écrire vous-même.
  - Seed est gratuit et a les deux, mais ce n'est pas du Next.js. Makerkit et Supastarter en sont, et se paient.
  - Gardez le starter si vous voulez un petit code pour apprendre.
topic: Questions
intro: "Le Next.js SaaS Starter est une base propre et petite, et son propre README parle d'une ressource pour apprendre. Voici ce qui lui manque, et ce que je prendrais quand ces briques doivent marcher."
relatedFeature: sign-in
coverAlt: "Un petit cadre en bois autour d'une seule pousse, devant une serre en verre terminée et pleine de plantes violettes."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-06T09:00:00Z
newsletter: false
---

L'alternative gratuite au Next.js SaaS Starter, avec les briques manquantes déjà écrites, c'est
Seed, et il n'utilise pas Next.js. Pour y rester avec plus de travail déjà fait, vous avez le choix
entre Makerkit et Supastarter, tous deux payants.

Je développe Seed, prenez donc mon avis en le sachant. Le README du starter envoie lui-même ceux qui
ont besoin de plus vers des kits payants, dont Makerkit.

## Que contient le Next.js SaaS Starter ?

Le [Next.js SaaS Starter](https://github.com/nextjs/saas-starter) se trouve dans l'organisation
Next.js sur GitHub. Son README liste :

- une page d'accueil et une page de tarifs qui ouvre Stripe Checkout ;
- la connexion par e-mail et mot de passe ;
- un tableau de bord avec des équipes de propriétaires et de membres ;
- la gestion de l'abonnement dans le Customer Portal de Stripe ;
- un journal d'activité.

Il est fait avec Next.js, Postgres avec Drizzle, et shadcn/ui. On le lit en entier en un après-midi,
et il est là pour ça.

## Que lui manque-t-il ?

Les e-mails, d'abord. Invitez un collègue : l'invitation est enregistrée, et rien ne part. Le code
l'avoue :
[`TODO: Send invitation email`](https://github.com/nextjs/saas-starter/blob/main/app/(login)/actions.ts#L454).
Pas de réinitialisation du mot de passe non plus, donc celui qui l'oublie devra vous écrire.

La connexion s'arrête à l'e-mail et au mot de passe. Google, les passkeys et le second facteur,
c'est à vous de les ajouter.

La facturation tient en un abonnement par équipe, et
[Checkout démarre avec une quantité de un](https://github.com/nextjs/saas-starter/blob/main/lib/payments/stripe.ts).
Au dixième membre, la facture ne bouge pas tant que personne ne change le nombre dans le Customer
Portal.

Il est aussi à l'arrêt depuis un an. Le dernier commit, en décembre 2025, était un correctif de
sécurité qui l'a passé à `15.6.0-canary.59`, une préversion de Next.js. Mettez-la à jour avant de
construire dessus.

Pour une ressource d'apprentissage, tout cela est normal. Avant de faire payer une équipe, il vous
faudra écrire ce qui manque.

## Les alternatives côte à côte

| Fonctionnalité      | Next.js SaaS Starter   | Seed                             | Open SaaS                    | Makerkit                                         | Supastarter                                                   |
| ------------------- | ---------------------- | -------------------------------- | ---------------------------- | ------------------------------------------------ | ------------------------------------------------------------- |
| Prix                | Gratuit                | Gratuit                          | Gratuit                      | 349 $ ou 649 $, une fois                         | 349 $, 799 $ ou 1 499 $, une fois                             |
| Licence             | MIT                    | MIT                              | MIT                          | Payante ; le kit Lite est sous MIT               | Payante                                                       |
| Stack               | Next.js, Drizzle       | Hono, Preact ; Postgres          | Wasp (React, Node.js)        | Next.js, React Router ou TanStack Start          | Next.js ou TanStack Start                                     |
| Équipes et rôles    | Propriétaire et membre | De lecteur à propriétaire        | Non                          | Oui, avec invitations                            | Oui, avec invitations                                         |
| E-mail d'invitation | Non envoyé             | Oui                              | Pas d'équipes                | Oui                                              | [Oui](https://supastarter.dev/best-shipfast-alternative-2026) |
| Facturation         | Stripe, une par équipe | Stripe, par membre               | Stripe, Polar, Lemon Squeezy | Stripe ou Polar ; forfait, au siège ou à l'usage | Stripe, Polar, Creem, Dodo Payments ; au siège                |
| Hébergement         | Vercel                 | Docker Compose sur votre serveur | Fly.io ou Railway            | Vercel recommandé ; Cloudflare, Docker, VPS      | Vercel, Docker, Coolify et d'autres                           |

Lemon Squeezy n'accepte plus de nouvelles inscriptions et
[ferme le 31 mars 2027](https://www.lemonsqueezy.com/).

Ces informations viennent des dépôts du
[Next.js SaaS Starter](https://github.com/nextjs/saas-starter) et
d'[Open SaaS](https://github.com/wasp-lang/open-saas), des
[tarifs de Makerkit](https://makerkit.dev/pricing) et de sa
[documentation sur les e-mails](https://makerkit.dev/docs/next-supabase-turbo/emails/email-configuration),
de [Supastarter](https://supastarter.dev/) et de sa
[documentation sur les paiements](https://supastarter.dev/docs/nextjs/payments/overview), et du
[README de Seed](https://github.com/spy4x/seed). Je les ai lues le 28 décembre 2026, et les prix
sont les prix catalogue. Une info dépassée ?
[Ouvrez une issue](https://github.com/spy4x/seed/issues), je corrige.

Le [tableau comparatif complet](/fr/compare) réunit plus de starters, fonction par fonction.

## Quelle alternative choisir ?

Si vous restez sur Next.js, payez Makerkit ou Supastarter. Je prendrais Makerkit pour un produit sur
Supabase, et Supastarter pour avoir le choix entre plusieurs prestataires de paiement. Le kit
gratuit de Makerkit, Lite, n'a ni équipes ni facturation : vous échangeriez un manque contre un plus
grand.

Si vous le voulez gratuit, prenez Seed. Chaque compte a un groupe, les invitations partent par
e-mail, et Stripe facture par membre, donc le dixième apparaît bien sur la facture. Avec le plan
gratuit, une invitation n'ajoute que des lecteurs ; les autres rôles viennent avec le plan payant.

La [connexion](/fr/features/sign-in) est prête aussi, avec les passkeys, Google, GitHub et une app
d'authentification en plus du mot de passe. Il y a une app d'administration, et l'app principale
continue de marcher hors ligne.

En échange, vous renoncez à Next.js. Seed, c'est Hono et Preact, et mon enthousiasme n'y changera
rien.

Si vos clients utilisent l'application chacun de leur côté et que vous voulez laisser la mise en
place à un framework, regardez Open SaaS. Il n'a pas d'équipes. Je l'ai aussi comparé à
[ses alternatives](/fr/blog/alternatives-a-open-saas).

## Combien coûte l'hébergement : Vercel ou un serveur ?

Le README du starter déploie sur Vercel et accepte n'importe quelle URL Postgres. Seed tourne sur un
serveur que vous louez. Voici ce serveur à côté de Vercel Pro avec Supabase Pro. Choisissez une
taille et votre équipe :

<HostingCost server="cx23" developers={1} />

Pour un développeur, Seed sur le plus petit serveur coûte 12,48 € par mois, contre 45 dollars pour
le duo géré. Les prix du serveur sont ceux de Hetzner au 3 novembre 2026.

Avec le duo géré, les serveurs sont l'affaire de quelqu'un d'autre, et Supabase Pro sauvegarde la
base de données chaque jour. Sur votre serveur, les deux sont à votre charge. Ce
qu'il demande, avec la source de chaque prix, est dans
[déployer un SaaS sur un seul serveur Hetzner](/blog/deploy-saas-to-one-hetzner-server) (en
anglais).

## Quand le Next.js SaaS Starter reste-t-il le meilleur choix ?

- Vous voulez apprendre l'App Router et les Server Actions sur un code qu'on lit en entier.
- Vous écrirez la connexion et la facturation à votre façon, et voulez peu de choses à supprimer.
- Votre équipe connaît Next.js et React, et vous déployez sur Vercel.

Seed a ses propres risques. Il est jeune, et je suis seul à le maintenir. L'API, le worker et le
site tournent aussi sur Node ou Bun avec
[une ligne dans le fichier env](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime), mais
l'outillage a besoin de Deno.

## Comment essayer Seed avant de décider ?

Ouvrez la [démo en ligne](https://app.seedsaas.com) : un clic vous donne un compte invité avec des
groupes d'exemple où il y a déjà du monde. Regardez les membres et leurs rôles, puis ouvrez la
facturation. Pour inviter quelqu'un, il faut un compte avec une adresse e-mail ; un invité ne peut
pas.

Si ça vous va, clonez [le dépôt](https://github.com/spy4x/seed). Pour plus de choix, voyez les
[alternatives à ShipFast](/fr/blog/alternatives-a-shipfast).

Vous hésitez encore ? Lancez le starter Next.js, invitez votre deuxième adresse e-mail dans
l'équipe et attendez le message.
