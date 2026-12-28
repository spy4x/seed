---
slug: reconstruire-financy-sur-seed-partie-1
language: fr
translationOf: rebuilding-financy-on-seed-part-1
title: "Reconstruire Pursekin sur Seed, partie 1 : un vrai produit sur un SaaS starter"
seoTitle: "Reconstruire Pursekin sur Seed : un vrai produit"
description: "Un vrai produit peut-il partir d'un SaaS starter et continuer à recevoir ses mises à jour ? J'essaie avec Pursekin, mon suivi de finances open source."
tldr:
  - "Oui, un produit peut partir d'une copie de Seed et continuer à recevoir ses mises à jour. C'est le cas de Pursekin, mon outil open source de suivi des finances."
  - "Seed avait modifié 616 fichiers avant la première synchronisation, et elle est passée sans un conflit. Pursekin avait déjà son nom et sa couleur."
  - "Ce dont tout produit aurait besoin se fait d'abord dans Seed. Pursekin garde ce qui touche à l'argent."
  - "Le 9 novembre, on ne pouvait y noter aucune dépense. Aujourd'hui il tourne, et la démo est ouverte."
topic: Construire en public
intro: "J'ai jeté le code de Pursekin, mon outil open source de suivi des finances, et je suis reparti d'une copie de Seed. Le lendemain, Seed avait déjà modifié 616 fichiers. J'ai synchronisé, sans aucun conflit. Voici comment la copie est née, ce qui est parti dans Seed et les deux trous que j'ai trouvés dans mon propre guide."
coverAlt: "Une jeune plante violette passe d'un pot gris fendu à un pot violet neuf, arrosée par une grande plante violette à côté."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-09T09:00:00Z
newsletter: true
devto: false
---

On peut construire un vrai produit sur un SaaS starter et continuer à recevoir les mises à jour du
starter. Je le fais avec [Pursekin](https://github.com/spy4x/pursekin), mon outil gratuit et open
source (AGPL-3.0) de suivi des finances pour une personne ou une famille. Jusqu'au 1er décembre
2026, il s'appelait Financy.

Pursekin est reparti de zéro le 3 novembre 2026, comme copie de Seed. Le lendemain, Seed avait déjà
modifié 616 fichiers. La première synchronisation est passée sans un seul conflit.

Les deux dépôts sont publics, vous pouvez donc vérifier mes comptes avec git.

## Pourquoi reconstruire Pursekin plutôt que le réparer ?

Le premier Pursekin a commencé en avril 2025 et a atteint 157 commits. Il tenait des comptes en
plusieurs devises, convertissait de l'une à l'autre et avait des tests de bout en bout.

Il contenait aussi beaucoup de code auquel je ne fais plus confiance. Une bonne partie a été écrite
à la hâte avec les modèles d'IA de l'époque, et ça se voit. Il aurait fallu changer la structure, la
gestion de l'état et la synchronisation.

Et il manquait beaucoup de choses. Un suivi de finances pour un foyer a besoin de la connexion à
deux facteurs, de groupes avec des rôles, du temps réel, d'un mode hors ligne et d'une
administration avant que quiconque note sa première dépense. Je venais de passer octobre à
construire presque tout cela [dans Seed](/blog/whats-new-in-seed-october-2026) (en anglais). Le
réécrire dans Pursekin serait exactement l'erreur que Seed est là pour éviter.

L'ancien code est donc figé dans la branche
[`legacy`](https://github.com/spy4x/pursekin/tree/legacy). J'y vais pour voir ce que Pursekin
faisait, et je n'en reprends rien, pas même une fonction utilitaire. Une règle sur l'argent trouvée
là-bas devient d'abord un test, puis du code neuf.

## Comment Pursekin est-il parti de Seed ?

Avec une seule pull request, [pursekin#83](https://github.com/spy4x/pursekin/pull/83). Elle contient
les fichiers de Seed, dont 19 diffèrent pour que la copie devienne Pursekin. Pour les lister :

```sh
git fetch https://github.com/spy4x/seed main
git diff --stat "$(git show 3d267c6f:.seed/commit)" 3d267c6f
```

La plupart se devinent : la licence AGPL-3.0 avec la mention MIT de Seed à côté, un README qui avoue
que l'application n'est pas prête, les documents du produit, les règles pour les agents. L'un d'eux
s'oublie facilement. La chaîne de publication a reçu son propre nom d'image, pour qu'une version de
Pursekin n'écrase jamais les images de Seed.

La synchronisation repose sur deux petits fichiers. `.seed/commit` contient le commit de Seed auquel
la copie correspond. `.seed/skip` liste les chemins que Pursekin ne prend jamais dans Seed, comme le
README.

Une synchronisation est alors un `git diff` de ce commit jusqu'au `main` actuel de Seed, appliqué
avec une fusion à trois voies. Toutes les étapes sont dans
[Start a product from Seed and keep getting its updates](/blog/start-a-product-from-seed-and-keep-its-updates)
(en anglais).

## La première synchronisation a-t-elle vraiment marché ?

Oui, et Pursekin n'était déjà plus une copie intacte.
[pursekin#123](https://github.com/spy4x/pursekin/pull/123) lui avait donné un nom, une icône de
portefeuille et du bleu à la place du violet de Seed, dans 32 fichiers. Une synchronisation qui ne
marche qu'avant votre première modification ne prouve rien.

Ensuite, [pursekin#127](https://github.com/spy4x/pursekin/pull/127) a pris ce que Seed avait
fusionné depuis la copie, et `git apply --3way` n'a rien trouvé à redire. Pursekin a reçu :

- la connexion avec un code envoyé par e-mail ;
- la possibilité de proposer un prix annuel à côté du prix mensuel ;
- un fuseau horaire pour tout le groupe ;
- l'API et le worker sur Node et Bun, en plus de Deno ;
- un réglage pour choisir où commence le journal des modifications d'un produit.

Une étape restait à faire à la main. Seed venait d'ajouter `AGENTS.seed.md`, les règles de son
propre dépôt. Pursekin l'a supprimé et inscrit dans `.seed/skip`, pour qu'aucune synchronisation ne
le ramène.

Les synchronisations suivantes ne se sont pas toutes aussi bien passées.
[Celle du 28 décembre](https://github.com/spy4x/pursekin/pull/1109) a rencontré un conflit dans un
test de navigateur, où Pursekin a gardé sa version.

## Qu'est-ce qui va dans Seed plutôt que dans Pursekin ?

Tout ce dont un autre SaaS aurait besoin. Le code utile à n'importe quel projet va dans les
bibliothèques partagées `@spy4x/*`, et celui dont tout produit bâti sur Seed aurait besoin va dans
Seed. Pursekin garde ce qui touche à l'argent : comptes, opérations, budgets, taux.

Je refuse les bricolages locaux « à déplacer plus tard ». C'est avec ce « plus tard » qu'un fork
commence à dériver.

Trois points de la liste ci-dessus sont nés comme ça. Pursekin avait besoin d'une facturation
annuelle. Un foyer a besoin d'un seul fuseau horaire, pour que le mois se termine au même moment
pour tous. Et un journal des modifications ne devrait pas s'ouvrir sur les commits d'une application
que je venais de jeter.

La reconstruction a aussi révélé deux trous dans mon propre guide. Il vous disait de noter le
dernier commit de Seed, qui peut être plus récent que votre copie, et la première synchronisation
aurait sauté les commits intermédiaires sans rien dire. Et il manquait plusieurs fichiers à ma liste
de ce qu'il faut retirer du site de Seed.

Les deux sont [corrigés](https://github.com/spy4x/seed/pull/811), et le [guide](/fr/docs/products)
explique maintenant comment trouver le commit auquel votre copie correspond vraiment.

## Qu'est-ce qui n'est pas encore fait ?

Le 9 novembre, l'essentiel. Pursekin avait des comptes et un total pour le foyer, mais nulle part où
saisir une opération. C'est arrivé le 13 novembre avec
[pursekin#214](https://github.com/spy4x/pursekin/pull/214).

Le nom aussi devait partir. [pursekin#126](https://github.com/spy4x/pursekin/issues/126) demandait
s'il fallait garder Financy. J'ai dit non le 8 novembre, et il s'appelle Pursekin depuis le 1er
décembre.

Au 28 décembre, il fonctionne, et vous pouvez cliquer partout dans
[la démo](https://demo.pursekin.com). La version de lancement reste à venir, et
[les issues ouvertes](https://github.com/spy4x/pursekin/issues) montrent ce qui la retient.

## Suivez la suite

[Suivez le dépôt](https://github.com/spy4x/pursekin) pour voir arriver chaque pull request. La
partie 2 viendra par e-mail si vous vous abonnez au blog.

Vous lancez votre propre produit ? Pursekin suit [ce même guide](/fr/docs/products). Si une étape
échoue chez vous, [ouvrez une issue](https://github.com/spy4x/seed/issues). J'y ai trouvé deux trous
en tombant dedans, je partage volontiers le prochain.
