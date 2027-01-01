---
slug: transformer-web-app-en-application-android-ios
language: fr
translationOf: turn-web-app-into-android-and-ios-apps
title: "Comment transformer votre web app en application Android et iOS sans la réécrire"
seoTitle: "Transformer un site en application Android et iOS"
description: "Transformer un site en application Android et iOS : un wrapper Capacitor ouvre le site, et connexion, API et déploiements restent. Plus un piège iOS."
tldr:
  - "Une web app n’a pas besoin d’être réécrite pour arriver dans les stores. Un wrapper Capacitor qui ouvre l’app hébergée tient en un petit fichier de configuration et une page de secours."
  - "Ouvrir l’app hébergée au lieu d’embarquer ses fichiers garde la connexion par cookie et l’API telles quelles, et chaque déploiement arrive dans l’application aussitôt."
  - "Sur iOS, inscrivez votre domaine dans WKAppBoundDomains. Sans lui, le service worker ne démarre jamais et l’application ne marche pas du tout hors ligne."
  - "Il y aura des trous. Connexion via Google, GitHub ou passkey et push ne marchent pas dans le wrapper, l’app iOS ne vend rien, et les stores peuvent refuser une app qui n’est presque qu’un site."
topic: En détail
intro: "Seed a maintenant une application Android et une application iOS, et aucune n’est une réécriture : les deux ouvrent la web app par son adresse dans un petit wrapper Capacitor. Voici le wrapper entier, le réglage iOS dont dépend le hors-ligne, et ce qui ne marche pas encore."
coverAlt: "Deux cadres en bois vides, un haut et un étroit, posés sur un rebord devant un massif, et à travers le haut on voit une seule plante violette."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

Pour transformer un site ou une web app en application Android, et tant qu’à faire en application
iOS, sans la réécrire, emballez-la dans [Capacitor](https://capacitorjs.com) et donnez au wrapper l’adresse
de votre app hébergée. L’application devient une coque native autour du moteur de navigateur du
téléphone, qui ouvre votre site comme le ferait un navigateur. La connexion, l’API et les
déploiements restent exactement comme ils sont. C’est ainsi que marchent les applications de Seed :
celle d’Android est un APK de debug d’environ 4 Mo, fait d’un fichier de configuration et d’une page
de secours. Google Play et l’App Store peuvent refuser une application qui n’est qu’un site, et la
suite dit quoi faire dans ce cas.

## Faut-il réécrire une web app pour en faire une application mobile ?

Non, si elle marche déjà bien sur un téléphone. Quelqu’un réclame « une appli dans les stores », et
la réponse classique est une réécriture en React Native ou Flutter : une deuxième base de code à
garder au pas de la première, pour toujours. La web app de Seed marche déjà sur téléphone,
[marche déjà hors ligne](/blog/offline-first-preact-signals-local-database-sync) (article en
anglais) et reçoit déjà les mises à jour en temps réel. La réécrire pour une icône dans un store,
c’était comme acheter une deuxième voiture pour le nouveau porte-clés.

Oui, c’est une webview, et c’est tout l’intérêt : les applications de Seed sont des wrappers. Capacitor génère un projet natif Android ou iOS
dont le seul écran est une webview : le moteur de navigateur du système, sans barre d’adresse. Vous
lui dites quoi charger, et Seed lui dit de charger la vraie app.

Si vous voulez seulement une icône sur l’écran d’accueil, une web app installable vous la donne
sans aucun store. Le wrapper sert le jour où quelqu’un a besoin de l’application sur Google Play ou
l’App Store.

## Que contient vraiment le wrapper ?

Presque rien. Voici toute la configuration Capacitor de l’application Android,
[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json) :

```json
{
  "appId": "com.seedsaas.app",
  "appName": "Seed",
  "webDir": "www",
  "server": {
    "url": "https://app.seedsaas.com",
    "errorPath": "index.html"
  }
}
```

`server.url` est l’adresse que l’application ouvre. `webDir` est le dossier des fichiers que
l’application emporte, et il n’en contient qu’un : `www/index.html`, la page que nomme `errorPath`.
Quand l’adresse ne charge pas, l’application affiche cette page. Elle dit « Cannot reach the app »,
vous demande de vérifier la connexion et propose un bouton Try again. Ce n’est pas mon plus beau
design, mais elle ne ment jamais.

Le reste, c’est le projet natif généré par `cap add android`, versionné comme Capacitor le
recommande, et les paquets Capacitor figés en 8.6.3 dans un `package.json` propre à l’application.
`deno task android:build` en fait un APK de debug. Dans l’image de la CI, il pesait 4 120 489
octets ([#1162](https://github.com/spy4x/seed/pull/1162)), et la CI le reconstruit à chaque push
sur `main`.

L’application iOS dans `apps/ios` ([#1188](https://github.com/spy4x/seed/pull/1188)) est le même
wrapper, avec la même adresse, le même identifiant et le même nom, et un test veille à ce que les
deux configurations ne divergent pas. Elle a deux réglages de plus, qui ont leur propre section
plus bas.

## Pourquoi ouvrir l’app hébergée plutôt qu’embarquer ses fichiers ?

L’usage courant avec Capacitor est l’inverse : copier la web app compilée dans `webDir` et la
servir depuis l’application. Pour Seed, ouvrir le site par son adresse gagne sur trois points.

**La connexion continue de marcher.** Seed connecte les gens avec un cookie first-party. Ouverte
par son adresse, l’application vit sur le même site que l’API, et le cookie reste un simple cookie.
Servies depuis l’application, les pages viendraient d’une adresse locale, l’API deviendrait un
autre site, et il faudrait d’abord remplacer la connexion par cookie. Ce remplacement a son propre
ticket, [#1163](https://github.com/spy4x/seed/issues/1163), et il n’est pas petit.

**L’API ne change pas.** Pas de flux de jetons réservé aux applications, pas de deuxième façon de
se connecter que seuls les téléphones utilisent et que seuls les téléphones cassent.

**Chaque déploiement arrive dans l’application aussitôt.** Un correctif de la web app est dans
l’application au prochain chargement, sans mise à jour dans le store et sans file de revue pour une
coquille.

Une chose à savoir avant de copier ceci. La
[documentation de Capacitor](https://capacitorjs.com/docs/config) dit en toutes lettres que
`server.url` est prévu pour les serveurs de live reload et pas pour la production. Je l’ai lu et je
l’ai choisi quand même, y compris pour les builds qui partent dans les stores, parce que c’est le
seul réglage qui laisse l’application rester le site. Le reste du prix vient plus bas : le premier lancement a besoin du réseau, et les stores aiment les applications qui sont
plus qu’un site.

## Pourquoi un wrapper iOS peut-il ne pas marcher du tout hors ligne ?

Sur Android, la webview exécute le service worker de la web app, donc après le premier lancement
l’application ouvre ce que la web app a mis en cache
([`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)). Sur iOS,
la webview de toute application est WKWebView, et WKWebView n’exécute les service workers que sur
un [App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/). Partout ailleurs,
l’enregistrement échoue ainsi :

```
TypeError: Job rejected for non app-bound domain
```

Cette ligne vient du [bug WebKit 227531](https://bugs.webkit.org/show_bug.cgi?id=227531). Pas de
service worker, pas d’app en cache : une web app « offline-first » dans un wrapper iOS tout simple
affiche « Cannot reach the app » dès que vous entrez dans un ascenseur. Apple n’a aucune page qui le
dise clairement : les preuves sont le blog de WebKit et son bug tracker. J’ai écrit le wrapper iOS
sur une machine Linux qui ne sait même pas compiler une application iOS, donc j’ai croisé ce piège
dans des rapports de bug, pas dans un simulateur. Moins cher, quoique moins héroïque.

La correction tient en deux réglages. Le premier va dans
[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist) :

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

Le second est la partie `ios` de
[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json) :

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

La liste contient le domaine que l’application ouvre, plus `localhost`, parce que Capacitor sert la
page de secours depuis là et que [sa documentation](https://capacitorjs.com/docs/config) le
demande. WebKit accepte dix domaines au plus. `limitsNavigationsToAppBoundDomains` active la
restriction. `appendUserAgent` n’a rien à voir avec le hors-ligne : il dit à la web app qu’elle
tourne dans l’application iOS, pour qu’elle cache tout ce qui vend.

Changez de domaine, oubliez le plist, et l’application s’ouvre toujours, mais ne marche plus qu’en
ligne, sans rien dire. Personne ne signale jamais ce bug : il ressemble à un mauvais Wi-Fi. C’est
pourquoi `tests/native-apps.test.ts` échoue quand le domaine que l’application ouvre manque à la liste.
Les détails sont dans [`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md).

## Google Play et l’App Store acceptent-ils une web app dans un wrapper ?

Peut-être pas. La règle [4.2](https://developer.apple.com/app-store/review/guidelines/) d’Apple dit
qu’une application devrait avoir des fonctions, du contenu et une interface qui l’élèvent au-delà
d’un « site remballé » (« a repackaged website »). La
[règle de Google Play](https://support.google.com/googleplay/android-developer/answer/9898783)
n’accepte pas les « applications aux fonctionnalités et au contenu limités », et une application
qui ne fait qu’afficher un site peut tomber dedans.

Si un store dit non, la solution de repli est d’embarquer les fichiers de la web app dans
l’application au lieu d’ouvrir l’adresse. Il faut d’abord pour cela une connexion sans cookies,
encore [#1163](https://github.com/spy4x/seed/issues/1163).

Seed lui-même est un starter et n’est dans aucun store, donc c’est le premier produit construit
dessus qui découvrira de quel côté penchent les relecteurs.

## Qu’est-ce qui ne marche pas encore ?

Ce sont les « Known gaps » de `docs/android.md` et `docs/ios.md` aujourd’hui.

- **La connexion avec Google, GitHub ou une passkey.** Capacitor ouvre tout autre hôte dans le
  navigateur du téléphone, donc la page du fournisseur, et le cookie auquel elle mène, finissent
  là-bas et pas dans l’application. Google refuse en plus sa connexion dans une webview intégrée,
  et les passkeys ne sont pas activées dans la webview de l’application. La connexion par mot de
  passe ou par code reçu par e-mail marche.
- **Le premier lancement a besoin du réseau.** Le hors-ligne, c’est ce que le service worker de la
  web app garde déjà ([comment Seed marche hors ligne](/fr/features/offline)), rien de plus.
- **Pas de notifications push.** Les mises à jour en temps réel arrivent tant que l’application est
  ouverte.
- **Pas d’abonnement dans l’application iOS.** Les règles d’Apple sur la vente d’un abonnement
  numérique en dehors de son achat intégré dépendent de la région et changent sans cesse : sur le
  store américain, une application peut désormais renvoyer vers un paiement sur le site, et presque
  partout ailleurs non (règles
  [3.1.1 et 3.1.3](https://developer.apple.com/app-store/review/guidelines/) de l’App Review).
  L’application iOS de Seed ne vend donc rien, nulle part : on s’abonne sur le site et on se
  connecte dans l’application. L’application Android est toujours le site, pages de facturation
  comprises.

Chaque produit
[démarré depuis Seed](/blog/start-a-product-from-seed-and-keep-its-updates) (article en anglais)
reçoit les deux applications, et la documentation dit quoi renommer avant de publier.

## Comment l’essayer sur mon téléphone ?

La section
[Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk) de
`docs/android.md` contient l’unique commande, et une ligne Docker pour une machine sans le SDK
Android. Installez l’APK avec `adb install -r`, ouvrez-le une fois, passez en mode avion et
ouvrez-le encore. Si vous voyez l’application, le service worker a fait son travail. Si vous voyez
« Cannot reach the app », vous venez de rencontrer le premier trou de la liste, et sur iOS vous
iriez maintenant vérifier une ligne dans un plist.

Quand l’APK a passé le test du mode avion, les builds de release signés pour les stores sont dans
[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)
et [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store).
