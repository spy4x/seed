---
slug: deno-node-ou-bun-pour-un-saas
language: fr
translationOf: deno-vs-node-vs-bun-for-saas
title: "Deno, Node ou Bun pour un SaaS en 2026 : lequel choisir"
seoTitle: "Deno vs Node vs Bun : lequel choisir pour un SaaS en 2026"
description: "Node 26 LTS est le choix sûr pour un nouveau SaaS, Bun le tout-en-un rapide, et l'équipe de Deno cesse de le développer fin 2027. Faits sourcés."
tldr:
  - Pour un nouveau SaaS en décembre 2026, Node 26 LTS est le choix sûr, maintenu jusqu'au 30 avril 2029.
  - Bun est un seul outil rapide pour exécuter, installer, tester et bundler, sans durée de support publiée ni modèle de permissions.
  - L'équipe de Deno a rejoint Cloudflare en octobre 2026 et arrête le développement du runtime après une dernière année de correctifs.
  - Écrivez du code sur les standards du web et le choix reste réversible ; les serveurs de Seed tournent sans changement sur les trois.
topic: Questions
intro: "Deno, Node ou Bun : le choix qu'on fait avant la première ligne d'un SaaS, et l'un des plus coûteux à défaire. Voici ce que chacun apporte en décembre 2026, chaque fait avec sa source, et quand chacun est le meilleur choix."
coverAlt: "Trois arrosoirs différents, un grand violet, un rond gris et un petit anthracite, arrosent la même jeune plante violette dans un pot."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-19T09:00:00Z
newsletter: false
---

Pour un nouveau SaaS en décembre 2026, prenez Node : la version 26 bénéficie d'un support long terme jusqu'au 30 avril 2029, tous les hébergeurs la font tourner, et elle exécute désormais directement les fichiers TypeScript. Prenez Bun si des installations rapides et un seul outil pour tout comptent plus pour vous qu'une longue durée de support. Deno a les meilleurs outils intégrés et le meilleur modèle de permissions, mais son équipe a rejoint Cloudflare en octobre 2026 et arrêtera de développer le runtime après une dernière année de correctifs : je ne démarrerais pas un nouveau produit dessus aujourd'hui.

Je le dis d'emblée : je développe Seed, un starter SaaS né sur Deno et qui tourne maintenant sur les trois. Deno reste son runtime par défaut et son outillage, et une revue en janvier 2027 décidera si cela change : cette question est donc aussi mon propre devoir. Chaque fait ci-dessous renvoie à sa source, et j'ai tout vérifié le 19 décembre 2026. Une info est périmée ? [Ouvrez une issue](https://github.com/spy4x/seed/issues) et je corrige.

## Deno, Node et Bun : que retenir en un coup d'œil ?

| Critère                 | Node                               | Deno                                      | Bun                                   |
| ----------------------- | ---------------------------------- | ----------------------------------------- | ------------------------------------- |
| Dernière version        | 26.15.1 (LTS)                      | 2.9.9                                     | 1.4.5                                 |
| Maintenu jusqu'à        | 30 avril 2029 (Node 26)            | Vers octobre 2027, correctifs seulement   | Aucune durée publiée                  |
| Maintenu par            | Contributeurs Node.js, OpenJS      | L'équipe Deno, désormais chez Cloudflare  | Oven, propriété d'Anthropic           |
| Licence                 | MIT                                | MIT                                       | MIT, avec JavaScriptCore en LGPL-2    |
| TypeScript              | Retire les types, stable           | Natif, types vérifiés par `deno check`    | Natif, types vérifiés par `bun check` |
| Gestionnaire de paquets | npm                                | `deno install`, lit `package.json`        | `bun install`                         |
| Tests                   | `node --test`                      | `deno test`                               | `bun test`                            |
| Formateur et linter     | Aucun intégré                      | `deno fmt`, `deno lint`                   | `bun fmt`, `bun lint`                 |
| Bundler                 | Aucun intégré                      | `deno bundle`                             | Intégré                               |
| Permissions             | Option `--permission`, facultative | Tout refusé tant que vous n'accordez rien | Aucune documentée                     |

Les sections suivantes donnent la source de chaque ligne.

## Quelles versions sont à jour, et combien de temps sont-elles maintenues ?

**Node.** La dernière version est la [26.15.1](https://nodejs.org/en/about/previous-releases), et Node 26 est une version à support long terme (LTS) depuis le 28 octobre 2026. Le [calendrier des versions](https://github.com/nodejs/release#release-schedule) lui donne des correctifs jusqu'au 30 avril 2029 ; Node 24 s'arrête le 30 avril 2028 et Node 22 le 30 avril 2027. Le calendrier lui-même change : à partir de Node 27, une version majeure sort chaque année et toutes passent en LTS. Node 27 est en phase alpha et arrive en avril 2027.

**Deno.** La dernière version est la [2.9.9](https://github.com/denoland/deno/releases), du 9 décembre 2026. Le 9 octobre 2026, l'équipe de Deno a [annoncé](https://deno.com/blog/cloudflare) qu'elle rejoignait Cloudflare. Dans leurs mots : « We will support the Deno runtime for another year with monthly releases containing bug fixes and security updates », soit encore un an de versions mensuelles avec correctifs de bugs et de sécurité. Après cette année, ils arrêtent de développer le runtime. Deno reste open source, et l'annonce invite ceux qui veulent poursuivre son développement.

**Bun.** La dernière version est la [1.4.5](https://github.com/oven-sh/bun/releases), du 19 novembre 2026. Bun publie souvent et je n'ai trouvé aucune branche à support long terme publiée : rester supporté veut dire rester proche de la dernière version.

## Qui maintient chacun, et sous quelle licence ?

Les trois sont sous licence MIT. La [licence de Node](https://github.com/nodejs/node/blob/main/LICENSE) appartient aux contributeurs de Node.js, et son README indique que l'[OpenJS Foundation](https://openjsf.org) soutient le projet.

Deno est aussi sous [MIT](https://github.com/denoland/deno/blob/main/LICENSE.md). Il a été créé par la société Deno, dont toute l'équipe est maintenant chez Cloudflare, comme vu plus haut.

Bun est aussi sous MIT, mais son [fichier de licence](https://github.com/oven-sh/bun/blob/main/LICENSE.md) précise qu'il lie statiquement JavaScriptCore et WebKit, qui sont sous LGPL-2 : quiconque reçoit un binaire qui les contient doit pouvoir le relier à une copie modifiée. Cela ne compte que si vous distribuez Bun lui-même ou un programme produit par `bun build --compile` ; le faire tourner sur votre propre serveur n'est pas concerné. Le 2 décembre 2025, Bun a [annoncé](https://bun.com/blog/bun-joins-anthropic) son rachat par Anthropic, et que Bun « stays open-source & MIT-licensed », avec la même équipe.

## Comment chacun exécute-t-il TypeScript ?

Les trois exécutent désormais un fichier `.ts` sans étape de build, et aucun ne vérifie les types par défaut.

- **Node** retire les types et exécute ce qui reste. Le [retrait des types](https://nodejs.org/api/typescript.html) est activé par défaut depuis les versions 23.6.0 et 22.18.0, et stable depuis la 25.2.0 et la 24.12.0. Il ne sait pas exécuter la syntaxe qui demande une vraie compilation : les enums, les namespaces avec du code, les parameter properties et les décorateurs. Pour vérifier les types, il vous faut toujours `tsc`.
- **Deno** traite TypeScript comme [un langage de premier plan](https://docs.deno.com/runtime/fundamentals/typescript/). `deno run` ne vérifie pas non plus les types ; `deno check` le fait, en mode strict.
- **Bun** [exécute](https://bun.com/docs) directement les fichiers `.ts`, `.tsx` et `.jsx`, avec son propre transpileur, et [`bun check`](https://bun.com/docs/runtime/check) vérifie les types du projet avec les mêmes erreurs que `tsc`.

Si votre code utilise des enums, Node s'arrête sur une erreur au démarrage ; transformez-les en objets simples ou gardez une étape de build.

## Mes paquets npm vont-ils marcher ?

Sur Node, oui, par définition : npm [est fourni](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm) avec les installeurs de Node.

Deno affirme que dans un dépôt avec `package.json` et `node_modules`, il [« just runs »](https://docs.deno.com/runtime/), il tourne tel quel, et vous importez n'importe quel paquet avec un spécificateur `npm:`.

Bun se présente comme un remplaçant direct de Node et [exécute des milliers de tests](https://bun.com/docs/runtime/nodejs-compat) de la suite de tests de Node avant chaque version. Sa page de compatibilité marque encore certains modules comme partiels, dont `node:crypto`, `node:child_process`, `node:tls` et `node:worker_threads`. Ce qui manque, ce sont surtout des options rares, comme certains types de clés et d'algorithmes de chiffrement dans `node:crypto`, mais vérifiez cette page pour les modules qu'utilisent vos paquets.

## Quels outils sont intégrés ?

Node fournit le runtime, npm et un [lanceur de tests](https://nodejs.org/api/test.html) (`node --test`, stable). Le formateur, le linter et le bundler sont à choisir vous-même : en général Prettier ou Biome, ESLint, et Vite ou esbuild. Plus de configuration, mais aussi plus de choix.

Deno fournit un [formateur, un linter et un lanceur de tests](https://docs.deno.com/runtime/), plus [`deno bundle`](https://docs.deno.com/runtime/reference/cli/bundle/) et [`deno compile`](https://docs.deno.com/runtime/reference/cli/compile/), qui transforme un programme en un seul exécutable. Une installation, et tout l'outillage du projet est là.

Bun [fournit](https://bun.com/docs) un gestionnaire de paquets, un lanceur de tests compatible Jest, un bundler, un [formateur](https://bun.com/docs/format) et un [linter](https://bun.com/docs/lint). C'est le plus tout-en-un des trois et, selon son propre [benchmark d'installation](https://github.com/oven-sh/bun/tree/main/bench/install), il installe les paquets plus vite que npm, yarn et pnpm.

## En quoi les permissions diffèrent-elles ?

Seul Deno est verrouillé par défaut : le code [tourne dans un bac à sable](https://docs.deno.com/runtime/fundamentals/security/) sans accès aux fichiers, au réseau ni aux variables d'environnement tant que vous ne l'accordez pas. Un worker qui ne peut lire qu'un dossier et lancer qu'un programme, c'est une ligne d'options.

Node a un [modèle de permissions](https://nodejs.org/api/permissions.html), stable depuis la 23.5.0 et la 22.13.0, derrière l'option `--permission`. Il limite les fichiers, le réseau, les processus enfants, les workers et les modules natifs. La documentation de Node le présente comme une « ceinture de sécurité » pour du code de confiance : il « does not provide security guarantees in the presence of malicious code », il ne protège pas contre du code malveillant.

La documentation de Bun ne décrit aucun modèle de permissions ; je l'ai parcourue en entier le 19 décembre 2026. Sur Bun, ce sont le conteneur et l'utilisateur sous lequel il tourne qui posent les limites.

Pour un SaaS, le conteneur fait l'essentiel de ce travail, quel que soit le runtime. Les permissions du runtime sont un second verrou, et un verrou bon marché.

## Où héberger chacun ?

N'importe quel serveur ou conteneur fait tourner les trois : un VPS avec Docker vous laisse libre. La différence se joue sur les plateformes managées :

- [AWS Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) propose des runtimes managés pour Node 22, 24 et 26, et aucun pour Deno ou Bun, qui demandent un runtime personnalisé.
- [Vercel Functions](https://vercel.com/docs/functions/runtimes) utilise Node par défaut et propose Bun en bêta.
- L'hébergement de Deno lui-même, Deno Deploy, fonctionnera encore six mois avant de fermer, selon [la même annonce](https://deno.com/blog/cloudflare), avec une aide à la migration vers Cloudflare Workers pour les clients payants.

## Bun est-il plus rapide que Node et Deno ? Ce que montrent les benchmarks

Sur ce qu'il mesure, oui. La [page d'accueil de Bun](https://bun.com/) sert une application « hello world » Express 5.2.1 en TLS, chargée avec `bombardier -c 50 -d 5s` sur une machine Linux x64 avec un EPYC 9R14, médiane de trois exécutions. Résultat : Bun 1.4 à 48 243 requêtes par seconde, Node 26.7.0 à 25 181 et Deno 2.9.5 à 19 243. Le [code du benchmark](https://github.com/oven-sh/bun/tree/main/bench/express) est public, vous pouvez le relancer.

C'est le benchmark de Bun lui-même, et il mesure la seule chose qui ne ralentit jamais un SaaS. Une vraie requête attend la base de données, le prestataire de paiement ou le service d'e-mail bien plus longtemps que le runtime, donc un écart de presque deux fois sur un « hello world » se voit rarement dans ce que ressentent vos utilisateurs. Mesurez votre endpoint le plus lent avant de choisir sur la vitesse. Là où l'on sent la vitesse de Bun tous les jours, c'est à l'installation des paquets, sur votre machine et en CI ; la même page a aussi un [benchmark d'installation](https://github.com/oven-sh/bun/tree/main/bench/install).

## Alors, lequel choisir ?

**Node** l'emporte pour la plupart des produits. Il a le plus grand écosystème et le plus grand vivier de développeurs, tous les hébergeurs le font tourner, et une date de fin de LTS publiée vous dit quand mettre à jour. Son support de TypeScript est maintenant assez bon pour que le vieil argument « Node demande une étape de build » ait presque disparu.

**Bun** l'emporte quand votre équipe tient aux installations rapides et veut un outil au lieu de cinq. Prenez-le en sachant qu'il ne publie pas de durée de support, que quelques modules Node restent partiels et qu'il n'a pas de modèle de permissions.

**Deno** l'emporte sur un projet que vous pourrez déplacer plus tard : ses outils intégrés et ses permissions restent les plus agréables des trois, et il aura des correctifs jusqu'à octobre 2027 environ. Pour un produit fait pour durer des années, décidez où vous iriez ensuite avant de commencer dessus.

## Comment garder un choix réversible ?

Écrivez votre application sur les standards du web : `fetch`, `Request` et `Response`, `URL`, Web Crypto, Web Streams et modules ES. Les trois runtimes les ont, donc l'essentiel de votre code ne saura jamais sur lequel il tourne. Mettez ce qui dépend du runtime (fichiers, variables d'environnement, sous-processus) derrière un petit adaptateur, et un changement plus tard se limite à l'adaptateur.

C'est ainsi que fonctionne Seed. Son API, son worker et son site démarrent sans changement sur Deno, Node et Bun, et la CI les démarre sur Node 26.13.0, Deno 2.9.7 et Bun 1.4.4 à chaque pull request. Une ligne dans le fichier env, `APP_RUNTIME=node` ou `bun`, choisit le runtime ([documentation](/fr/docs/apps#runtime)). Les tâches et les tests de Seed restent sur Deno, et [la politique des runtimes](https://github.com/spy4x/seed/blob/main/docs/runtime-policy.md) dit quand ce sera revu. L'histoire du changement est dans [Seed tourne désormais sur Deno, Node et Bun](/fr/blog/seed-tourne-sur-deno-node-et-bun). Vous choisissez aussi un framework web ? Hono tourne sur les trois, et [le guide des boilerplates SaaS avec Hono](/fr/blog/boilerplate-saas-hono) compare les starters construits dessus.

Pour le voir tourner, [Seed est sur GitHub](https://github.com/spy4x/seed). Ses tâches demandent Deno aujourd'hui ; ses serveurs démarrent sur le runtime que vous choisissez, alors changez quand cette page sera périmée. Elle le sera.
