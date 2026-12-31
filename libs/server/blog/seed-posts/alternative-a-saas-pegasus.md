---
slug: alternative-a-saas-pegasus
language: fr
translationOf: saas-pegasus-alternatives
title: "Alternative à SaaS Pegasus : boilerplates SaaS gratuits en Python et TypeScript"
seoTitle: "Alternative à SaaS Pegasus : boilerplates SaaS gratuits"
description: "SaaS Pegasus coûte 449 ou 649 $ et interdit de publier votre code. Deux alternatives gratuites : Cookiecutter Django et Seed."
tldr:
  - SaaS Pegasus est un boilerplate Django payant, 449 $ pour un projet ou 649 $ en illimité.
  - Sa licence interdit de publier le code de votre appli sans l'accord de l'éditeur.
  - Gratuit et en Python, il reste Cookiecutter Django, sans équipes ni facturation.
  - Seed est gratuit sous MIT, avec équipes, facturation Stripe et back-office, mais en TypeScript.
topic: Questions
intro: "SaaS Pegasus est un bon starter Django, et il coûte 449 $ ou plus. Si vous préférez ne rien payer, voici les voies gratuites en Python et en TypeScript, et ce que chacune laisse de côté."
coverAlt: "Une balance portant d'un côté un coffre au trésor verrouillé avec une étiquette de prix vierge, et de l'autre deux sachets de graines ouverts."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-03T09:00:00Z
newsletter: false
---

L'alternative gratuite à SaaS Pegasus qui vous convient dépend d'une chose : voulez-vous rester en
Python ? Si oui, prenez Cookiecutter Django, une base Django gratuite avec inscription, Celery et
Docker, où il vous reste à écrire les équipes et la facturation.

Si TypeScript vous va, regardez Seed. Il a déjà des équipes avec rôles, une facturation par membre
via Stripe et un back-office séparé, le tout gratuit sous licence MIT. C'est moi qui le développe,
gardez-le en tête.

Pegasus, lui, démarre à 449 $, en paiement unique.

## Que contient SaaS Pegasus ?

[SaaS Pegasus](https://www.saaspegasus.com/) est un boilerplate Django que l'on configure sur son
site avant de le télécharger. D'après ses
[notes de version](https://docs.saaspegasus.com/release-notes/), il tourne sur Django 6.0 et
Python 3.14. Les versions se suivent de près : la 2026.10.2 date d'octobre 2026.

Sa [page d'accueil](https://www.saaspegasus.com/) annonce des équipes avec invitations et rôles,
l'authentification à deux facteurs et la connexion sociale. Les abonnements Stripe se facturent par
siège ou à l'usage. Celery exécute les tâches, l'admin Django permet de se connecter en tant
qu'utilisateur, et le CMS est Wagtail.

S'y ajoutent des API REST, des websockets et des exemples de chat et d'agents IA. Le front est en
HTMX ou React, avec Tailwind.

La [page des tarifs](https://www.saaspegasus.com/pricing/) propose trois formules :

- Open Source est gratuit : une base Django avec comptes et outillage. Il n'y a ni équipes, ni
  facturation Stripe, ni support.
- Professional coûte 449 $ une fois, pour un projet et un an de mises à jour en plus.
- Unlimited coûte 649 $ une fois, pour autant de projets que vous voulez.

## Le point que l'on découvre tard : la licence

La [licence de Pegasus](https://www.saaspegasus.com/license/) autorise un produit commercial fermé.
Pour publier ou distribuer le code source, il faut l'accord préalable de l'éditeur. Sa FAQ le redit
à propos des applications que l'on voudrait rendre open source.

Cela compte si vous voulez publier votre produit sous licence libre ou répondre à un marché public
qui exige les sources. Livrer le code à un client est permis, mais la licence passe alors au client,
qui doit en avoir une à son nom.

Avec Cookiecutter Django (BSD-3-Clause) ou Seed (MIT), le code généré est à vous. Vous le publiez,
le vendez ou le fermez comme vous voulez, en gardant la mention de licence.

## Pegasus, Cookiecutter Django et Seed côte à côte

| Fonctionnalité     | SaaS Pegasus                                                | Cookiecutter Django    | Seed                                                 |
| ------------------ | ----------------------------------------------------------- | ---------------------- | ---------------------------------------------------- |
| Prix               | 449 $ ou 649 $, une fois                                    | Gratuit                | Gratuit                                              |
| Licence            | Payante, pas de publication du code                         | BSD-3-Clause           | MIT                                                  |
| Langage            | Python, Django                                              | Python, Django         | TypeScript, sur Deno, Node ou Bun                    |
| Équipes avec rôles | Oui                                                         | Non mentionné          | Oui, de lecteur à propriétaire                       |
| Facturation        | Stripe, par siège ou à l'usage                              | Non mentionné          | Stripe, par membre, 14 jours d'essai                 |
| Passkeys           | Absent de la doc                                            | Non mentionné          | Oui                                                  |
| Back-office        | Admin Django                                                | Admin Django           | Appli dédiée sur son propre domaine, journal d'audit |
| Hors ligne         | Non mentionné                                               | Non mentionné          | Oui, les modifications attendent le réseau           |
| IA (chat, agents)  | Oui                                                         | Non mentionné          | Non                                                  |
| Hébergement        | Render, Fly, Heroku et d'autres, ou votre serveur via Kamal | Docker Compose, Heroku | Docker Compose sur votre serveur                     |

Sources : [accueil Pegasus](https://www.saaspegasus.com/),
[doc de déploiement](https://docs.saaspegasus.com/deployment/overview/),
[README de Cookiecutter Django](https://github.com/cookiecutter/cookiecutter-django) et
[README de Seed](https://github.com/spy4x/seed).

« Absent de la doc » signifie que j'ai cherché « passkey » et « WebAuthn » dans
[toute la documentation de Pegasus](https://docs.saaspegasus.com/llms-full.txt), sans résultat.
« Non mentionné » signifie que la page du produit n'en parle pas.

J'ai vérifié tous les faits sur les autres produits le 3 novembre 2026. Une info dépassée ?
[Ouvrez une issue](https://github.com/spy4x/seed/issues), je corrige.

## Peut-on rester en Python gratuitement ?

Oui, avec [Cookiecutter Django](https://github.com/cookiecutter/cookiecutter-django). Il est sous
licence BSD et génère un projet Django 6.0 pour Python 3.14, avec inscription via django-allauth,
Celery, Postgres et Docker Compose. La couverture de tests démarre à 100 %.

Il a des milliers d'étoiles, et son dernier commit datait de la veille quand j'ai vérifié.

La partie SaaS reste à votre charge : équipes, rôles, invitations et facturation. C'est l'essentiel
de ce que Pegasus vous vend. Comptez quelques semaines pour l'écrire, ou payez les 449 $.

## Quand Seed est-il le meilleur choix ?

Quand TypeScript vous va et que vous voulez la partie SaaS déjà faite, gratuitement. Seed, ce sont
les fondations que je réécrivais pour chaque MVP client :

- connexion par mot de passe, passkey, Google, GitHub ou code par e-mail, comptes invités et second
  facteur par application d'authentification ;
- groupes avec invitations et rôles, le premier créé à l'inscription ;
- facturation par membre avec offre gratuite, 14 jours d'essai et délai de grâce après un paiement
  échoué ;
- un back-office sur son propre domaine, chaque action au journal d'audit ;
- temps réel par WebSocket et une appli qui s'ouvre sans réseau ;
- neuf langues, dont le français, plus sauvegardes et supervision dans le même Compose.

Il est construit sur Hono, Preact et Postgres, et se déploie avec Docker Compose sur un serveur que
vous louez. Les serveurs démarrent sur Deno, Node ou Bun, au choix, avec une ligne dans le fichier
env ([à propos du runtime](https://github.com/spy4x/seed/blob/main/docs/apps.md#runtime)).

Il est jeune aussi, et j'en suis le seul mainteneur. Il lui manque les prix à l'usage et un
CMS de pages comme Wagtail. Ses opérateurs peuvent ouvrir l'appli d'une personne pour voir ce
qu'elle voit, mais seulement en lecture seule.

Les applis [Android](https://github.com/spy4x/seed/blob/main/docs/android.md) et
[iOS](https://github.com/spy4x/seed/blob/main/docs/ios.md) existent et enveloppent l'appli web
hébergée. L'appli de bureau [n'existe pas encore](https://github.com/spy4x/seed/issues/203).

La [page comparative](/fr/compare) place Seed à côté de ShipFast, Supastarter, Makerkit et d'autres
starters JavaScript.

## Quand garder SaaS Pegasus ?

Gardez-le si votre équipe code en Python. Apprendre un nouveau langage coûte bien plus que 449 $.

Gardez-le aussi si vous voulez de l'IA intégrée. Pegasus fournit chat LLM, agents et appels
d'outils, et rien de tout ça n'est intégré à Seed.

Le support est la troisième raison. Pegasus a une communauté, et un support prioritaire en
Unlimited. Seed a les issues GitHub et moi.

## Comment essayer Seed avant de choisir ?

Ouvrez la [démo](https://app.seedsaas.com) : un clic vous connecte à un compte invité avec des données
d'exemple. En deux minutes, vous créez une équipe, invitez quelqu'un et ouvrez la facturation.

Si ça vous va, clonez [le dépôt](https://github.com/spy4x/seed). Sinon, achetez Pegasus : il est
remboursable pendant 7 jours.
