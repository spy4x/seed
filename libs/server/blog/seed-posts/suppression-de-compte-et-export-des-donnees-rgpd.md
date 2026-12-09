---
slug: suppression-de-compte-et-export-des-donnees-rgpd
language: fr
translationOf: account-deletion-and-data-export-gdpr
title: "Suppression de compte et export des données dans un SaaS, bien faits"
seoTitle: "Suppression de compte et export des données RGPD dans un SaaS"
description: "Comment laisser quelqu'un supprimer son compte SaaS et télécharger ses données selon le RGPD, sans effacer le travail de son équipe ni continuer à débiter une carte."
tldr:
  - Redemandez le mot de passe, déconnectez la personne partout et ne supprimez définitivement qu'après 7 jours. Une connexion pendant ce délai restaure le compte.
  - Refusez la suppression tant que la personne possède un groupe que d'autres utilisent ou un forfait qui facture encore, et nommez chaque groupe.
  - Le contenu des groupes partagés reste, attribué à « Utilisateur supprimé ». Tout le reste sur la personne part en une transaction.
  - L'export est un ZIP de JSON et de CSV préparé en arrière-plan, avec les seules données de la personne, une demande par jour.
topic: Guides
intro: "Tout SaaS doit laisser les gens partir avec leurs données. La version facile supprime une ligne et vide une table. Voici la version qui ne détruit pas le travail partagé d'une équipe et ne continue pas à débiter une carte, avec le code testé de Seed comme exemple."
relatedFeature: sign-in
coverAlt: "Un potager surélevé de plantes violettes avec une motte de terre fraîche à l'endroit où une plante a été retirée, et à côté une caisse violette scellée avec une feuille sur le couvercle."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-09T09:00:00Z
newsletter: true
devto: false
---

Pour bien faire la suppression de compte et l'export des données dans un SaaS, redemandez le mot de
passe, déconnectez la personne sur tous ses appareils et ne supprimez définitivement qu'après un
court délai qu'une connexion annule. Refusez la suppression tant qu'elle emporterait les données
partagées d'autres personnes ou laisserait un abonnement débiter une carte que plus personne ne peut
atteindre. Pour l'export, préparez en arrière-plan un fichier avec tout ce qui concerne la personne,
jamais les données d'autrui ni un secret, et remettez-le par un lien de courte durée. Vous couvrez
ainsi les droits d'accès, d'effacement et de portabilité du RGPD sans les deux catastrophes
classiques : une équipe qui perd son espace partagé, et un fantôme qui continue à vous payer.

Seed, mon kit de démarrage SaaS gratuit, fait les deux. Cet article explique comment et pourquoi,
avec des liens vers le code et les tests, et se termine par ce que Seed ne fait pas encore.

## Que demande vraiment le RGPD ?

Trois droits et un délai. Je ne suis pas juriste, alors voici
[le texte du règlement](https://eur-lex.europa.eu/eli/reg/2016/679/oj) lui-même :

- **Accès (article 15).** Une personne peut obtenir une copie des données personnelles que vous
  détenez sur elle.
- **Effacement (article 17).** Une personne peut obtenir l'effacement de ses données « dans les
  meilleurs délais », avec des exceptions comme les obligations légales et les actions en justice.
- **Portabilité (article 20).** Une personne peut recevoir les données qu'elle vous a fournies
  « dans un format structuré, couramment utilisé et lisible par machine », pour les emporter
  ailleurs.
- **Le délai (article 12).** Vous répondez sous un mois, gratuitement. Lorsque les demandes sont
  « manifestement infondées ou excessives, notamment en raison de leur caractère répétitif », vous
  pouvez refuser ou demander un paiement.

Un bouton que la personne actionne elle-même règle tout cela en quelques secondes et vous évite de
le faire à la main par e-mail. Ce n'est pas pour rien qu'il figure dans la
[checklist de lancement](/fr/saas-launch-checklist).

## Comment la suppression de compte doit-elle fonctionner ?

Dans Seed, elle commence dans le profil, sur la page « Supprimer le compte », et se déroule ainsi
([libs/server/auth/account-deletion.ts](https://github.com/spy4x/seed/blob/main/libs/server/auth/account-deletion.ts)) :

1. **Redemandez une preuve.** La boîte de dialogue veut le mot de passe et, avec la double
   authentification activée, le code de l'application d'authentification. Quelqu'un qui se connecte
   uniquement avec Google ou GitHub s'y reconnecte. Une session volée ne suffit pas à supprimer qui
   que ce soit
   ([apps/api/routes/auth-account-deletion.ts](https://github.com/spy4x/seed/blob/main/apps/api/routes/auth-account-deletion.ts)).
2. **Vérifiez ce qui l'empêche**, avant même de lire le mot de passe, pour que personne ne le tape
   pour rien (section suivante).
3. **Suppression douce et déconnexion partout.** Le compte est masqué tout de suite, chaque session
   se termine et les invitations en attente vers les groupes de la personne sont révoquées.
4. **Attendez 7 jours** (`ACCOUNT_DELETION_GRACE_DAYS`). Un e-mail donne le jour où le compte
   disparaît et part uniquement vers une adresse vérifiée, si bien que celui qui occupe une adresse
   non vérifiée n'apprend rien.
5. **Une connexion pendant le délai restaure le compte**, et un autre e-mail le confirme. Les
   sessions sur les autres appareils restent fermées.
6. **Supprimez définitivement** à la fin du délai, par une tâche en file, avec un passage nocturne
   en filet de sécurité.

Pourquoi attendre ? Parce que « j'ai supprimé mon compte par erreur » et « quelqu'un sur mon
ordinateur l'a supprimé » sont de vrais tickets de support, et qu'une semaine ne vous coûte rien.
Le RGPD demande un effacement dans les meilleurs délais ; une semaine à l'intérieur du mois de
réponse reste dans les clous. Les invités font exception : ils n'ont pas de mot de passe pour
revenir, donc leur compte part tout de suite.

## Qu'est-ce qui doit bloquer une suppression ?

Deux choses, et Seed nomme chaque groupe concerné pour que la personne sache quoi régler :

| La personne possède un groupe qui…              | Ce que dit Seed                              | Pourquoi ça bloque                                          |
| ----------------------------------------------- | -------------------------------------------- | ----------------------------------------------------------- |
| sert encore à d'autres personnes                | « Transférez-le ou retirez-les. »            | Le supprimer effacerait aussi leurs notes.                  |
| a un forfait payant qui se renouvelle           | « Résiliez d'abord le forfait. »             | Le prestataire de paiement continuerait à débiter la carte. |
| a un forfait résilié qui court jusqu'à une date | « Attendez qu'il prenne fin. », avec la date | Le groupe et sa période payée disparaîtraient trop tôt.     |

La vérification a lieu trois fois : avant la demande, de nouveau sous verrous de lignes pendant
celle-ci, et une dernière fois juste avant la suppression définitive. La dernière attrape un
abonnement apparu pendant le délai : ce compte reste en suppression douce et le passage nocturne
réessaie. La propriété et les rôles fonctionnent comme l'explique
[l'article sur les groupes et les rôles](/fr/blog/saas-multi-locataire-groupes-roles-postgres), et
[l'article sur la facturation par utilisateur](/fr/blog/facturation-par-utilisateur-stripe-webhooks)
montre pourquoi le nombre de places des autres groupes se corrige tout seul quand un membre part
ainsi.

## Qu'est-ce qui est supprimé, et qu'est-ce qui reste ?

La suppression définitive est une seule transaction. Ses quatre dernières lignes :

```ts
await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
await handOverBinnedGroups(tx, userId)
await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
await tx`DELETE FROM auth_users WHERE id = ${userId}`
```

Tout le reste découle des clés étrangères :

| Quoi                                                                                   | Après la suppression définitive                  |
| -------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Clés de connexion, sessions, profil, réglages, appareils push, ses lignes d'audit      | Supprimés avec le compte.                        |
| Groupes que seule la personne utilisait, avec notes, membres, facturation, invitations | Supprimés.                                       |
| Notes, activité et changements de membres dans les groupes des autres                  | Conservés, attribués à « Utilisateur supprimé ». |
| Un de ses groupes à la corbeille qui a un autre admin                                  | Confié à l'admin le plus ancien.                 |
| Sa photo de profil et ses fichiers dans les groupes supprimés                          | Mis en file et effacés du stockage la nuit même. |

La ligne « Utilisateur supprimé » est celle que l'on rate le plus souvent. Une note que vous avez
écrite dans l'espace de votre équipe est aussi le travail de l'équipe. L'effacer trouerait son
historique, donc Seed garde le texte et oublie l'auteur (`ON DELETE SET NULL`).

La remise des groupes à la corbeille est le point délicat : quelqu'un qui met un groupe partagé à la
corbeille juste avant de supprimer son compte ne doit pas le retirer aux admins qui pourraient
encore le restaurer.

## Comment construire l'export des données ?

Dans Seed, on le demande dans le profil, sous « Vos données », ou en cherchant « Télécharger mes
données ». Ensuite ([docs/data-export.md](/fr/docs/data-export)) :

1. L'API enregistre la demande et met une tâche en file.
2. Le worker lit les données de la personne dans un seul instantané cohérent et dépose un ZIP dans
   le stockage de fichiers : `data.json`, un CSV par section (UTF-8 avec indicateur d'ordre des
   octets, pour que les tableurs lisent les accents) et un `README.txt` qui explique les fichiers.
3. La personne reçoit une notification dans sa boîte de réception et un e-mail à une adresse
   vérifiée.
4. Le lien de téléchargement marche cinq minutes. Le fichier est supprimé au bout de 7 jours.

Le plus dur, c'est le contenu. La règle : seulement ce qui concerne la personne ou ce qu'elle a
créé, jamais les données d'une autre personne et jamais un secret. Donc le profil, les préférences,
les sessions, les groupes avec leur nom et le rôle, ses notes et ses étiquettes, les fichiers
qu'elle a joints (nom, type et taille, pas le contenu), les notifications, les jetons d'API sans le
jeton, etc. Jamais les autres membres d'un groupe, un hachage de mot de passe, une clé push ou une
clé de désabonnement. Un test d'intégration sème des lignes d'autres personnes et des secrets connus
et vérifie qu'aucun n'arrive dans le fichier.

Une demande par jour et par personne ; la deuxième reçoit 429 avec `Retry-After`. C'est le
« caractère répétitif » de l'article 12 transformé en règle, et cela empêche quiconque de faire de
votre worker une usine à ZIP. Avec le stockage de fichiers coupé (`FILES=false`), l'export répond
409 `FILES_OFF` et l'application masque le bouton.

Le propriétaire d'un groupe obtient aussi le groupe lui-même en tableurs, un CSV par type
d'enregistrement, depuis le menu d'actions du groupe
([Make it exportable](/fr/docs/aggregate-lifecycle#make-it-exportable)). Ce sont les données de
l'équipe, que l'export personnel laisse de côté exprès.

## Comment savoir que ça marche ?

Des tests, du genre ennuyeux qui attrape les bugs coûteux :

- [account-deletion.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/account-deletion.integration.test.ts)
  vérifie qu'après la suppression définitive aucune table ne garde de ligne qui renvoie à la
  personne, qu'une connexion pendant le délai restaure le compte, qu'un groupe partagé ou un
  abonnement actif la bloque, et qu'une réinitialisation de mot de passe et la suppression au même
  instant se terminent toutes deux sans interblocage.
- [data-export.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/data-export.integration.test.ts)
  vérifie que le fichier contient les lignes de la personne et aucun secret ni donnée d'autrui, une
  demande par jour, et que personne ne télécharge le fichier d'un autre.
- Deux tests de navigateur cliquent tout du long :
  [account-delete.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/account-delete.e2e.ts) et
  [data-export.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/data-export.e2e.ts).

## Et les sauvegardes d'une personne supprimée ?

Elle y reste un moment. La sauvegarde quotidienne de Seed garde un instantané par mois pendant six
mois ([docs/backups.md](/fr/docs/backups)), donc les lignes d'une personne supprimée vivent encore
jusqu'à six mois dans des instantanés chiffrés. Seed ne modifie pas les anciens instantanés, et en
restaurer un fait revenir tous les comptes supprimés depuis ; le
[guide de restauration](/fr/docs/restore) n'a aucune étape qui les supprime à nouveau.

Ce que je ferais : indiquez dans votre politique de confidentialité combien de temps les sauvegardes
gardent les données, et après une restauration, vérifiez qui a demandé sa suppression depuis cet
instantané. [L'article sur la sauvegarde](/fr/blog/sauvegarde-et-restauration-saas-auto-heberge)
couvre le reste.

## Que ne fait pas encore Seed ?

- **Il manque quelques détails à l'export.** La correspondance des colonnes, les options, les choix
  et les lignes ignorées de chaque import ([#1046](https://github.com/spy4x/seed/issues/1046)), et
  le forfait offert à un groupe ([#1437](https://github.com/spy4x/seed/issues/1437)).
- **Pas d'export de groupe avec un jeton d'API.** Un script ne peut pas encore télécharger un groupe
  pour sa propre sauvegarde ([#1426](https://github.com/spy4x/seed/issues/1426)).
- **Un opérateur ne peut supprimer le compte de personne.** Le panneau d'administration ne supprime
  que les invités. Quelqu'un qui a perdu l'accès reçoit un lien de réinitialisation du mot de passe
  et supprime son compte lui-même.
- **Pas le contenu des fichiers dans l'export personnel.** Il liste les fichiers joints ; les
  fichiers eux-mêmes restent téléchargeables depuis leurs enregistrements dans l'application.
- **Aucune purge des sauvegardes**, comme dit plus haut.

Aucun de ces points ne fait perdre de données à qui que ce soit. Ils font la différence entre « bien
fait » et « fait », et chacun a son ticket : vous pouvez le regarder se fermer ou envoyer la pull
request vous-même. Le [guide de l'export des données](/fr/docs/data-export) montre aussi comment une
nouvelle table entre dans l'export, l'étape que la plupart des équipes oublient trois
fonctionnalités plus tard.
