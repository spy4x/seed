---
slug: neuf-langues-et-rtl-des-le-premier-jour
language: fr
translationOf: nine-languages-and-right-to-left-from-day-one
title: "Internationaliser un SaaS dès le premier jour : neuf langues et l’arabe de droite à gauche"
seoTitle: "Internationalisation d’un SaaS : neuf langues et RTL dès le départ"
description: "Comment Seed sort en neuf langues dès le premier jour, arabe de droite à gauche compris, et quels tests empêchent de publier un texte non traduit ou une marge qui ne s’inverse pas."
tldr:
  - L’application, le panneau d’administration, le site et les e-mails de Seed existent en neuf langues, arabe compris, avec environ 3 900 messages dans chacune.
  - Un test casse le build si un message manque, est périmé ou a perdu une variable. Un autre refuse une marge « à gauche » ou « à droite » qui ne s’inverserait pas en arabe.
  - La langue est un réglage de la personne, enregistré sur le serveur, indépendant du format de date, du fuseau horaire et de l’horloge.
  - Ajouter une dixième langue, c’est une entrée dans une liste, un fichier par catalogue et quelques lignes de chargement.
topic: En détail
intro: "Seed parle neuf langues dès le premier commit, arabe de droite à gauche compris. Les catalogues restent complets, car des tests bloquent une traduction manquante avant sa mise en ligne."
coverAlt: "Un globe violet entouré de bulles de dialogue vides, avec des flèches qui tournent autour dans les deux sens."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-02T20:00:00Z
newsletter: false
---

Pour internationaliser un SaaS, arabe de droite à gauche compris, sans devoir tout réécrire plus
tard, commencez dès le premier écran et laissez les tests monter la garde. « On traduira plus
tard » veut dire « on ne traduira jamais ». Seed sort en neuf langues : français, anglais, russe,
espagnol, allemand, portugais du Brésil, arabe, japonais et chinois simplifié. Cela vaut pour
l’application, le panneau d’administration, le site et les e-mails. En arabe, toute la mise en page
se retourne.

## Pourquoi dès le premier jour ?

Parce que traduire après coup oblige à repasser sur chaque écran. Chaque texte écrit en dur, chaque
date assemblée à la main et chaque `margin-left` sont à retrouver dans un code qui entre-temps s’est
rempli de fonctionnalités.

En traduisant dès le début, un nouvel écran est traduit pendant qu’on le construit. Cela prend
quelques minutes. Repoussé, le travail devient un chantier que personne ne veut ouvrir.

Il y a aussi une raison plus simple. La plupart des gens sur Internet ne lisent pas d’abord en
anglais, et un produit qui parle leur langue part avec une longueur d’avance.

## Où vivent les textes ?

Chaque mot affiché par Seed se trouve dans un catalogue, un fichier TypeScript par domaine et par
langue : `i18n/app/fr.ts`, `i18n/site/ja.ts`, etc. L’anglais est la source, et les autres fichiers
ont les mêmes clés. Le 2 novembre 2026, chaque langue comptait environ 3 900 messages :

| Domaine         | Messages par langue |
| --------------- | ------------------: |
| L’application   |               1 503 |
| Panneau d’admin |               1 487 |
| Site            |                 682 |
| Codes d’erreur  |                 164 |
| E-mails         |                  79 |

Les composants de preact-components apportent en plus leurs propres catalogues.

L’application ne charge que votre langue, dans un petit fichier à part. Qui lit en français ne
télécharge jamais le japonais.

## Qu’est-ce qui empêche une traduction de vieillir ?

Un test, `i18n/i18n.test.ts`. Il échoue quand :

- un message manque dans une langue, ou qu’il en reste un que l’anglais n’a plus ;
- l’anglais a changé après la traduction (chaque langue garde un fichier lock qui note de quelle
  version de l’anglais elle a été traduite) ;
- une traduction a perdu ou mal écrit une variable comme `{count}`, ou une balise autour d’un
  lien ;
- il manque à un pluriel une forme dont la langue a besoin : l’arabe en compte six ;
- plus aucun code n’utilise un message anglais.

Un bouton qui affiche `Notes.create` ne part donc pas en production. Un écran allemand en retard
d’une semaine sur l’anglais non plus.

## Que coûte vraiment l’écriture de droite à gauche ?

Moins qu’on ne le craint, tant que la mise en page ne dit jamais « gauche » ni « droite ». Les
styles de Seed nomment des côtés logiques, « début » et « fin ». Sur une page de gauche à droite,
le début est à gauche ; en arabe, il est à droite, et c’est le navigateur qui retourne tout.

Je ne me fais pas confiance pour y penser sur chaque écran, alors un test s’en charge.
`tests/spacing.test.ts` parcourt toutes les applications et échoue sur toute classe d’espacement
qui nomme un côté physique.

La page règle `dir` selon la langue : le site sur le serveur, l’application au moment où vous
changez de langue.

Deux autres détails font mal tard si on les oublie. Une phrase comme « Anna vous a invité dans le
groupe Team » mélange deux sens en arabe, et un nom en alphabet latin peut entraîner la ponctuation
du mauvais côté. Seed place les valeurs saisies par les utilisateurs dans `<bdi>`, qui isole leur
sens du reste du texte.

L’autre détail, ce sont les dates. Chaque date de chaque écran passe par un seul formateur, et
`tests/no-direct-date-format.test.ts` échoue sur tout appel direct à `toLocaleString()`.

## Langue, format régional et horloge : trois réglages

La langue est enregistrée sur le serveur avec le profil, elle est donc la même sur tous vos
appareils et dans chaque e-mail. Le format régional, le fuseau horaire et l’horloge sur 12 ou
24 heures sont des réglages à part.

Une Québécoise installée à Paris veut l’interface en français et l’heure de Paris. Un Britannique
installé à Lyon veut des textes en anglais et des dates comme `03/11/2026`. Liez tout cela en un
seul réglage, et la moitié de vos utilisateurs verra la mauvaise date.

Sur le site, la langue figure dans l’adresse (`/fr/pricing`, `/ar/pricing`). Aucune redirection ne
dépend du navigateur ou de l’IP, et chaque page indique aux moteurs de recherche quelles versions
existent.

## Qui traduit ?

Des agents d’IA, qui suivent un guide écrit, `i18n/TRANSLATING.md`. Il fixe le ton de chaque
langue : en français, le vouvoiement. Son glossaire donne à une même chose le même nom sur tous les
écrans, et sa règle principale est de traduire la situation où se trouve le lecteur.

Un second agent retraduit chaque nouvelle traduction vers l’anglais et compare le sens. Je corrige
moi-même les tournures maladroites.

Ce n’est pas une agence de traduction professionnelle, et je ne vais pas prétendre le contraire.
Je la publie quand même plutôt que de laisser un écran que personne ne peut lire.

## Combien coûte une dixième langue ?

Une entrée dans la liste des langues, un fichier de catalogue par domaine et quelques lignes dans
chaque application pour le charger. Ensuite, les tests listent chaque message qui manque à la
nouvelle langue, et restent rouges tant qu’elle n’est pas complète.

## Passez la démo en arabe

Ouvrez la [démo](https://app.seedsaas.com), allez dans votre profil et passez la langue en arabe.
Toute l’application se retourne ; revenez au français quand vous l’avez vu. Le
[code](https://github.com/spy4x/seed) qui fait ça est sous licence MIT.
