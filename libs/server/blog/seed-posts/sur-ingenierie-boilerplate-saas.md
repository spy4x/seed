---
slug: sur-ingenierie-boilerplate-saas
language: fr
translationOf: over-engineering-a-saas-boilerplate
title: "Ce que j'ai raté dans Seed v1 : la sur-ingénierie d'un boilerplate SaaS"
seoTitle: "Sur-ingénierie d'un boilerplate SaaS : mes erreurs sur Seed v1"
description: "Seed v1 a coché la moitié de sa feuille de route et presque rien de ce qu'une personne utilise. À quoi ressemblait la sur-ingénierie d'un boilerplate SaaS dans son code, et ce que fait Seed aujourd'hui."
tldr:
  - "Seed v1 (2019 à 2022) a coché 33 des 66 points de sa feuille de route, et aucun des 17 du client web, du panneau d'administration, de la PWA et de l'envoi de fichiers."
  - "Il comptait 31 projets Nx, 23 classes de messages CQRS et neuf services cloud autour de trois tables."
  - "La sur-ingénierie, c'est construire une fonctionnalité de façon plus compliquée qu'il ne faut. Ce n'est pas construire trop de fonctionnalités."
  - "Seed construit aujourd'hui chaque fonctionnalité de bout en bout sur un seul modèle copié, sur un seul serveur, et a toutes les fonctionnalités produit que v1 n'avait que prévues."
topic: Cicatrices
intro: "Seed a eu une première version, de 2019 à 2022, et je l'ai sur-conçue. Sa feuille de route, ses commits et ses dossiers le montrent, et Seed se construit autrement aujourd'hui."
relatedFeature: deploy
coverAlt: "Un grand échafaudage violet monté autour d'une minuscule pousse en pot, à côté d'un pot tout simple où une grande plante pousse toute seule."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-07T09:00:00Z
newsletter: true
devto: false
---

J'ai sur-conçu Seed v1, la première version de ce boilerplate SaaS. J'ai monté l'échafaudage d'un
gros produit avant le produit, et sa propre feuille de route le montre.

La moitié de ses 66 points était cochée, et cette moitié-là, c'était surtout de l'outillage et de
la plomberie backend : un monorepo, des règles de lint strictes, un hook de pre-commit, des classes
de base CQRS et des déploiements sur Google Cloud. L'autre moitié contenait presque tout ce qu'une
personne utilise : les groupes, les paiements, le temps réel, le hors-ligne, l'envoi de fichiers et
le panneau d'administration.

C'est un piège facile quand on construit un boilerplate ou son premier SaaS. On polit l'atelier et
on n'arrive jamais aux meubles.

Chaque chiffre ci-dessous vient du code. v1 est toujours dans le dépôt, sous le tag
[`v1-final`](https://github.com/spy4x/seed/tree/v1-final), et les commandes qui m'ont servi à
compter sont dans la [pull request](https://github.com/spy4x/seed/pull/823) qui a ajouté cet
article. Aucun souvenir n'a été maltraité : j'ai compté.

## Qu'était Seed v1 ?

Un « full-stack startup monorepo template », selon son README, avec les bonnes pratiques dès le
premier jour. Angular côté front, Nest.js et Prisma sur PostgreSQL côté back, Firebase pour la
connexion, Google Cloud pour l'exécution, Nx pour tenir l'ensemble et Yarn pour l'installer.

Le premier commit date du 16 juin 2019, le dernier du 23 décembre 2022, et 134 commits les
séparent. Il a fini sur un sprint : 55 de ces commits tombent dans ses deux derniers mois, puis plus
rien, jusqu'à ce que Seed reparte sur un nouvel historique le 26 janvier 2026.

## Que promettait la feuille de route, et qu'est-ce qui a été construit ?

La feuille de route du README marquait chaque point comme fait ou prévu. Sa dernière mise à jour
date du 25 novembre 2022 :

| Section de la feuille de route            |   Fait |  Prévu |
| ----------------------------------------- | -----: | -----: |
| Environnement et organisation du code     |      8 |      7 |
| Backend                                   |     14 |      5 |
| Base de données                           |      3 |      1 |
| Frontend partagé (connexion, état, tests) |      6 |      3 |
| Styles                                    |      2 |      0 |
| PWA (hors-ligne, push, installable)       |      0 |      4 |
| Envoi de fichiers                         |      0 |      4 |
| Panneau d'administration                  |      0 |      3 |
| Client web (groupes, temps réel, compte)  |      0 |      6 |
| **Total**                                 | **33** | **33** |

Les abonnements Stripe étaient dans la section Backend, prévus. Une table des utilisateurs pour le
panneau d'administration est bien arrivée en décembre 2022, après la dernière mise à jour ;
accordons-la à v1.

Trois des coches concernaient les sauvegardes automatiques, la restauration d'une sauvegarde et
les réplicas en lecture. Chacune renvoyait vers la documentation de Google Cloud SQL, et le
document d'infrastructure précisait que la réplication était « not yet used ». Je cochais les
devoirs faits par Google.

## Où est passé le travail ?

Dans l'atelier. Les messages de commit portent leur type, et ils racontent l'histoire mieux que
moi :

| Commits                                                                          | Seed v1, 2019 à 2022 | Seed depuis le redémarrage de 2026 |
| -------------------------------------------------------------------------------- | -------------------: | ---------------------------------: |
| Tous                                                                             |                  134 |                                531 |
| `feat`                                                                           |                   31 |                                194 |
| Outillage (`env` ou `environment` dans v1, aujourd'hui `chore`, `ci` ou `build`) |                   52 |                                 46 |

La plupart des commits d'aujourd'hui sont des pull requests fusionnées en squash, donc pas de la
même taille que ceux de v1. La direction reste nette. Les commits `environment` de v1, c'était de la
configuration, de l'outillage, de la CI, des mises à jour et des renommages.

Le premier commit qui permet à une personne de faire quoi que ce soit est le numéro 38 : une API
utilisateurs basique pour s'inscrire, lire son profil et le modifier. Il date du 31 mai 2021,
presque deux ans après le premier commit. Sur les 37 d'avant, 28 étaient des commits `environment`.

J'ai mis en place la CI trois fois : GitLab CI en juillet 2019, GitHub Actions en mars 2021 et
Google Cloud Build en juin 2021. La dernière feuille de route listait encore le CI/CD comme prévu.

En février 2021, j'ai renommé des applications et des dossiers quatre fois en deux jours. Un an plus
tard est arrivé un commit intitulé « massive refactoring ».

## Combien de structure pour si peu de données ?

Le schéma de base de données de v1 compte trois modèles : `User`, `UserDevice` et
`Notification`. Voici ce que j'ai construit autour :

| Élément                                     | Nombre                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------- |
| Projets Nx                                  | 31 : trois applications, deux applications de tests de bout en bout et 26 bibliothèques |
| Fichiers `index.ts`                         | 65, dont 63 se contentent de réexporter d'autres fichiers                               |
| Classes de messages CQRS                    | 23 : 11 commandes, 5 requêtes et 7 événements, avec 19 handlers                         |
| Services cloud du document d'infrastructure | 9                                                                                       |
| Paquets npm dans le `package.json` racine   | 104, dont 50 dépendances d'exécution                                                    |

La connexion partagée du front à elle seule faisait quatre bibliothèques : container, guards, state
et UI. La couche CQRS avait ses propres classes de base au-dessus des bus de commandes, de requêtes
et d'événements.

Les neuf services étaient Cloud Run, Cloud SQL, Cloud Tasks, Cloud Logging, Cloud IAM, Firebase
Authentication, Hosting et Storage, et Sentry. Le guide pour les installer était marqué « WIP » et
commençait par des étapes manuelles.

Seed compte aujourd'hui 34 paquets de workspace autour de 73 tables. La structure grandit désormais
avec les données. Dans v1, elle restait plantée là à les attendre.

## Le problème, c'était trop de fonctionnalités ?

Non, et c'est le point que je tiens à poser clairement. La sur-ingénierie, c'est construire une
fonctionnalité de façon plus compliquée qu'il ne faut : des couches en trop, des protections contre
des cas de concurrence rarissimes, de l'automatisation que personne ne lance.

Savoir si une fonctionnalité sert à quelque chose est une autre question, et la liste de souhaits de
v1 tenait la route. Seed a aujourd'hui toutes les fonctionnalités produit que v1 n'avait que
prévues, et plus : passkeys et second facteur, groupes avec rôles et invitations, facturation Stripe
par membre, temps réel, une application qui marche hors-ligne, un stockage de fichiers, un panneau
d'administration sur son propre hôte et neuf langues ([README](https://github.com/spy4x/seed#readme)).

Il utilise même toujours CQRS. Commandes, requêtes et événements passent chacun par son propre bus,
et chaque changement de groupe écrit son événement dans une outbox que vide un worker.

Le pattern n'a jamais été le coupable. Le coupable, c'était d'écrire quatre bibliothèques de
connexion avant qu'un seul groupe existe.

## Que fait Seed autrement aujourd'hui ?

Chaque fonctionnalité suit un seul modèle. Une nouvelle fonctionnalité copie celle des notes
fichier par fichier, dans un ordre fixe :
[tous les fichiers de l'agrégat des notes](/fr/docs/aggregates). Le guide le dit sans détour :
« Do not invent a second shape », n'inventez pas une deuxième forme.

Tout tourne sur un serveur. Docker Compose fait tourner l'application, Postgres, le proxy et la
supervision sur un serveur que vous contrôlez :
[de git clone à la production sur un serveur Hetzner](/blog/deploy-saas-to-one-hetzner-server)
(en anglais).

Les principes savent dire non. Les
[principes de Seed](https://github.com/spy4x/seed/blob/main/docs/principles.md) comprennent « Ship
small, safe slices », « Avoid speculative complexity » et « Add deps only with clear ROI » :
livrer par petites tranches sûres, pas de complexité au cas où, une dépendance seulement quand
elle rapporte clairement.

Les serveurs parlent Fetch, Web Crypto et WebSocket, et n'ont besoin de l'API privée d'aucune
plateforme :
[pourquoi Seed est construit sur les standards du web](/blog/why-seed-free-saas-starter-web-standards)
(en anglais).

## Votre boilerplate fait-il la même chose ?

Trois vérifications rapides, tirées des chiffres de v1 :

1. Comptez vos dossiers et vos tables. Plus de bibliothèques que de tables, c'est mauvais signe.
2. Relisez la moitié « prévue » de votre feuille de route. Si tout ce qu'un utilisateur toucherait
   s'y trouve, vous construisez l'atelier.
3. Cherchez le commit où une personne a pu faire quelque chose pour la première fois. Si c'est le
   38e, bonjour, c'est moi.

Ou sautez l'échafaudage : [Seed](https://github.com/spy4x/seed) est gratuit, sous licence MIT, et
ses fondations sont déjà construites. Clonez-le et
[livrez votre première fonctionnalité](/blog/your-first-feature-copy-the-notes-aggregate) cette
semaine (en anglais).
