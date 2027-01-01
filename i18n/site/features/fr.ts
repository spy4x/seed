import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "Comptes et connexion",
  "FeatureSignIn.title": "La connexion, c’est réglé",
  "FeatureSignIn.lead":
    "Les utilisateurs créent un compte avec une adresse e-mail et un mot de passe, puis confirment l’adresse avec un code. Ils peuvent réinitialiser un mot de passe oublié, continuer avec Google ou GitHub, se connecter avec une clé d’accès, ou recevoir par e-mail un code de connexion qui crée aussi le compte. Ils peuvent aussi essayer d’abord l’application dans un compte invité et ajouter une méthode de connexion plus tard. Une application d’authentification ajoute la double authentification (2FA) avec des codes de récupération à usage unique. Chacun voit tous les appareils sur lesquels il est connecté et peut déconnecter les autres. Changer de méthode de connexion demande une preuve et envoie un e-mail.",
  "FeatureSignIn.fact1":
    "Mots de passe hachés avec PBKDF2-SHA-256 via Web Crypto, 600 000 itérations par défaut",
  "FeatureSignIn.fact2":
    "Cookies de session signés, et une piste d’audit de chaque événement de connexion",
  "FeatureSignIn.fact3": "Jetons d’API personnels, stockés uniquement sous forme de hachages à clé",
  "FeatureSignIn.mcp":
    "Un point d’accès MCP, <code>/api/v1/mcp</code> : chacun approuve Claude ou Gemini pour un groupe et peut révoquer l’accès à tout moment. <guide>Comment le configurer</guide>",
  "FeatureSignIn.fact4":
    "Clés d’accès : seule la clé publique est stockée, et chaque défi de connexion ne fonctionne qu’une fois",
  "FeatureSignIn.fact5":
    "Codes de connexion par e-mail : un code de 8 caractères connecte ou crée le compte, ne sert qu’une fois, reste valable 10 minutes, uniquement dans le navigateur qui l’a demandé, et n’est stocké que sous forme de hachage",
  "FeatureSignIn.fact6":
    "Comptes invités (connexion anonyme) : un visiteur démarre en un clic sans méthode de connexion, puis ajoute une adresse e-mail et un mot de passe, Google, GitHub ou une clé d’accès au même compte",
  "FeatureSignIn.fact7":
    "Mots de passe erronés comptés par identifiant, toutes adresses réseau confondues, puis un court verrouillage",
  "FeatureSignIn.code": "Lire le code source de la connexion",
  "FeatureTeams.nav": "Groupes et rôles",
  "FeatureTeams.title": "Des groupes avec rôles, dès la première minute",
  "FeatureTeams.lead":
    "Chaque compte reçoit un groupe personnel à l’inscription. Les utilisateurs créent des groupes partagés, invitent d’autres personnes, leur attribuent un rôle de lecteur à propriétaire et transfèrent la propriété en une étape. Un groupe supprimé peut être restauré pendant 30 jours, et chaque groupe tient un journal d’activité.",
  "FeatureTeams.fact1":
    "Le groupe est l’unique frontière entre locataires : données personnelles et partagées passent la même vérification",
  "FeatureTeams.fact2": "L’application, son code et ce site l’appellent tous « groupe »",
  "FeatureTeams.fact3": "Pas de second modèle de permissions à garder synchronisé avec le premier",
  "FeatureTeams.fact4":
    "Invitations, changements de rôle et transfert de propriété, chacun avec ses propres tests",
  "FeatureTeams.code": "Lire le domaine des groupes",
  "FeatureOverview.nav": "Vue d’ensemble du groupe",
  "FeatureOverview.title": "Une vue d’ensemble pour chaque groupe",
  "FeatureOverview.lead":
    "Des chiffres clés et un graphique pour n’importe quelle période. Chacun peut masquer et réordonner les widgets, et sa disposition le suit sur ses autres appareils.",
  "FeatureOverview.fact1":
    "Chaque chiffre comparé à la période précédente, sans verdict rouge ou vert",
  "FeatureOverview.fact2":
    "Des décomptes uniquement : aucun texte de note et aucun classement des personnes",
  "FeatureOverview.fact3": "Chaque widget se charge, échoue et réessaie indépendamment",
  "FeatureOverview.fact4":
    "Un nouvel agrégat ajoute ses propres widgets, et l’espace d’administration les affiche aussi",
  "FeatureOverview.code": "Lire le code des widgets",
  "FeatureBilling.nav": "Facturation par membre",
  "FeatureBilling.title": "Facturation par membre, via Stripe",
  "FeatureBilling.lead":
    "Les utilisateurs voient une grille tarifaire, un forfait Gratuit avec des limites et un essai de 14 jours du forfait payant. Le propriétaire voit ce que coûte un membre de plus avant de l’inviter, et un avis clair, avec une date, quand une carte est refusée.",
  "FeatureBilling.fact1":
    "Stripe Checkout et le portail client ; le webhook est la seule source du forfait",
  "FeatureBilling.fact2": "Des quantités qui suivent le nombre de membres",
  "FeatureBilling.fact3": "Un délai de grâce après un paiement échoué, 7 jours par défaut",
  "FeatureBilling.fact4":
    "Les limites des forfaits vérifiées sur le serveur, pas seulement dans l’application",
  "FeatureBilling.fact5":
    "Des achats ponctuels, comme un pack de crédits, avec le même Stripe Checkout",
  "FeatureBilling.fact6":
    "Stripe Managed Payments en option\u00a0: Stripe vend comme merchant of record et déclare les taxes, une fois le compte approuvé",
  "FeatureBilling.referral":
    "Une récompense de parrainage : partagez votre lien, et les deux groupes obtiennent un mois offert dès que votre ami paie",
  "FeatureBilling.notYet1": "D’autres prestataires de paiement que Stripe",
  "FeatureBilling.code": "Lire le guide de facturation",
  "FeaturePrivacy.nav": "Confidentialité",
  "FeaturePrivacy.title": "Des comptes que l’on peut quitter",
  "FeaturePrivacy.lead":
    "Les utilisateurs téléchargent une copie de leurs données et suppriment leur compte depuis leur profil, avec 7 jours pour changer d’avis. Les notifications lues sont supprimées au bout de 90 jours.",
  "FeaturePrivacy.fact1":
    "Télécharger mes données : un ZIP de fichiers JSON et CSV, préparé en arrière-plan, conservé 7 jours",
  "FeaturePrivacy.fact2": "La suppression attend 7 jours ; se reconnecter l’annule",
  "FeaturePrivacy.fact3":
    "Nettoyage nocturne des notifications lues, des invitations expirées et des anciens événements d’audit",
  "FeaturePrivacy.code": "Lire le code de suppression de compte",
  "FeatureExport.nav": "Export et import",
  "FeatureExport.title": "Vos données partent avec vous",
  "FeatureExport.lead":
    "Exportez n’importe quel groupe dans un fichier JSON ouvert et importez-le plus tard comme nouveau groupe, ou téléchargez-le en feuilles de calcul. Le groupe d’origine n’est jamais écrasé.",
  "FeatureExport.fact1":
    "Le propriétaire exporte ; toute personne pouvant créer un groupe peut importer",
  "FeatureExport.fact2":
    "Le fichier entier est vérifié avant toute écriture, puis importé en une seule étape",
  "FeatureExport.fact3":
    "Chaque note et chaque étiquette reçoit un nouvel identifiant : un import n’entre jamais en collision avec l’existant",
  "FeatureExport.fact4": "Chaque agrégat déclare sa propre partie du fichier",
  "FeatureExport.fact5":
    "Les notes s’importent aussi depuis un CSV, avec les colonnes à associer, chaque ligne refusée affichée, un seul lot enregistré et annulable en une étape",
  "FeatureExport.code": "Lire le code de l’export",
  "FeatureLanguages.nav": "Langues",
  "FeatureLanguages.title": "En neuf langues dès le départ",
  "FeatureLanguages.lead":
    "L’application, l’espace d’administration et ce site web parlent {languages}. Chacun choisit sa langue dans l’application, et elle est enregistrée avec son compte. Chaque page de ce site a sa propre adresse dans chaque langue.",
  "FeatureLanguages.fact1":
    "Un catalogue TypeScript par langue, vérifié par un test qui nomme chaque message manquant ou obsolète",
  "FeatureLanguages.fact2":
    "Pluriels, nombres et dates via l’Intl natif de la plateforme, sans bibliothèque i18n",
  "FeatureLanguages.fact3":
    "Des liens hreflang sur chaque page du site, et un sitemap qui liste chaque langue",
  "FeatureLanguages.fact4": "Les pages en arabe se lisent de droite à gauche",
  "FeatureLanguages.fact5": "Les e-mails arrivent dans la langue du destinataire",
  "FeatureLanguages.code": "Lire le guide de traduction",
  "FeatureRealtime.nav": "Temps réel",
  "FeatureRealtime.title": "Les modifications apparaissent sans recharger",
  "FeatureRealtime.lead":
    "La modification d’un membre apparaît dans chaque onglet ouvert du groupe, et un ordinateur portable qui sort de veille rattrape ce qu’il a manqué.",
  "FeatureRealtime.fact1":
    "Un WebSocket standard, avec un numéro de séquence sur chaque modification",
  "FeatureRealtime.fact2":
    "Un onglet qui sort de veille se reconnecte et récupère ce qu’il a manqué",
  "FeatureRealtime.fact3":
    "Le temps réel peut être désactivé : l’application interroge alors le serveur à intervalles réguliers et fonctionne de la même façon",
  "FeatureRealtime.code": "Lire la conception du temps réel",
  "FeatureFast.nav": "Rapide d’emblée",
  "FeatureFast.title": "Les écrans s’ouvrent depuis l’appareil, puis se mettent à jour",
  "FeatureFast.lead":
    "Chaque liste que l’application a déjà affichée, sauf les notes et les groupes supprimés, reste sur l’appareil. Un écran affiche cette copie tout de suite et la remplace par la réponse du serveur à son arrivée : naviguer dans l’application ouverte n’attend donc pas un aller-retour avec le serveur. À l’ouverture, l’application vérifie d’abord la session auprès du serveur, la première visite télécharge les données, et quelques écrans interrogent toujours le serveur.",
  "FeatureFast.fact1":
    "La copie de l’appareil s’affiche d’abord, puis la réponse du serveur la remplace (cachedRead sur IndexedDB)",
  "FeatureFast.fact2":
    "La recherche et les filtres de la liste des notes parcourent la liste de l’appareil, sans requête à chaque frappe",
  "FeatureFast.fact3":
    "Attendent toujours le serveur : la vérification de la session à l’ouverture de l’application, les notes et les groupes supprimés, et chaque enregistrement, comme changer de forfait ou envoyer une invitation",
  "FeatureFast.fact4":
    "Sans réseau, une modification de note ou d’étiquette attend dans une file jusqu’au retour du réseau",
  "FeatureFast.code": "Lire comment fonctionne la copie sur l’appareil",
  "FeatureOffline.nav": "Application hors ligne",
  "FeatureOffline.title": "Une application qui s’ouvre sans réseau",
  "FeatureOffline.lead":
    "L’application s’installe comme une application native, s’ouvre sans réseau et envoie les modifications en attente au retour du réseau. Une modification dépassée apparaît comme un conflit à régler, jamais comme un écrasement silencieux.",
  "FeatureOffline.fact1":
    "Une copie IndexedDB de chaque liste et une file d’écriture avec des clés d’idempotence",
  "FeatureOffline.fact2":
    "« Garder ma version » ou « Utiliser celle du serveur » pour chaque conflit",
  "FeatureOffline.fact3":
    "Désactivez-la avec un seul paramètre, ou retirez-la : supprimez un dossier et suivez une checklist écrite",
  "FeatureOffline.code": "Lire le guide hors ligne",
  "FeatureShortcuts.nav": "Raccourcis clavier",
  "FeatureShortcuts.title":
    "Des raccourcis clavier dans l’application et l’espace d’administration",
  "FeatureShortcuts.lead":
    "Appuyez sur ? pour voir tous les raccourcis. N ajoute une note depuis n’importe quelle page sans la quitter, et G suivi d’une lettre ouvre une section. Les raccourcis se font oublier pendant que vous tapez dans un champ.",
  "FeatureShortcuts.fact1": "Ctrl K (⌘K sur Mac) ou / ouvre la recherche",
  "FeatureShortcuts.fact2":
    "Une seule liste par application associe les touches et remplit la fenêtre d’aide ouverte par ?, qui n’affiche donc jamais une touche sans effet",
  "FeatureShortcuts.fact3":
    "Les raccourcis à une touche peuvent être désactivés sur un appareil ; Ctrl K et Esc continuent de fonctionner",
  "FeatureShortcuts.fact4":
    "Dans l’espace d’administration, G suivi d’une lettre ouvre chaque module",
  "FeatureShortcuts.code": "Lire le code des raccourcis",
  "FeaturePush.nav": "Notifications",
  "FeaturePush.title":
    "Des notifications dans l’application, sur le téléphone, l’ordinateur et Telegram, plus un résumé hebdomadaire",
  "FeaturePush.lead":
    "Les utilisateurs sont notifiés quand ils sont invités, reçoivent un nouveau rôle ou se voient confier un groupe : dans l’application, par notification push web sur leur téléphone ou leur ordinateur, et dans Telegram une fois le compte associé.",
  "FeaturePush.fact1":
    "Notifications push web avec vos propres clés, créées par une seule tâche : deno task vapid-key:create",
  "FeaturePush.fact2": "Un compteur de non-lus dans l’application, et « Tout marquer comme lu »",
  "FeaturePush.fact3": "L’abonnement push de chaque appareil listé dans le profil",
  "FeaturePush.fact4":
    "Un bot Telegram, désactivé tant que vous n’avez pas défini son jeton : associé avec un code à usage unique, et les commandes de votre produit ajoutées dans un seul fichier",
  "FeaturePush.fact5":
    "Un résumé hebdomadaire par e-mail de ce qui a changé dans vos groupes, désactivé tant qu’une personne ne l’active pas : elle choisit le jour, l’heure et le fuseau horaire dans son profil",
  "FeaturePush.code": "Lire le service de notifications push web",
  "FeatureWorker.nav": "Tâches en arrière-plan",
  "FeatureWorker.title": "Des tâches qui survivent à un plantage",
  "FeatureWorker.lead":
    "Les e-mails et les notifications partent même si le serveur redémarre en plein milieu, car le travail est enregistré avant d’être fait. Vos propres tâches s’exécutent maintenant, plus tard ou selon un calendrier.",
  "FeatureWorker.fact1":
    "Chaque commande écrit son événement dans la même transaction de base de données que la modification",
  "FeatureWorker.fact2":
    "Un worker vide cette outbox et envoie les e-mails, les notifications push et les mises à jour en direct",
  "FeatureWorker.fact3":
    "Une tâche, c’est une seule définition : un nom, un gestionnaire et, si elle se répète, son calendrier",
  "FeatureWorker.fact4":
    "Une tentative échouée est relancée avec des délais croissants ; les opérateurs voient chaque exécution dans l’espace d’administration",
  "FeatureWorker.code": "Lire docs/jobs.md",
  "FeatureCatalog.nav": "Catalogue",
  "FeatureCatalog.title": "Un catalogue pour une boutique, une carte ou de la location",
  "FeatureCatalog.lead":
    "Vos opérateurs ajoutent des articles avec photos, couleurs et tailles dans l’espace d’administration, et le site les affiche sur des pages que les moteurs de recherche comprennent, avec les ruptures de stock signalées.",
  "FeatureCatalog.fact1":
    "Désactivé tant que vous ne réglez pas CATALOG=true ; la devise et les langues sont deux réglages de plus",
  "FeatureCatalog.fact2":
    "Des prix dans la plus petite unité, des textes dans chaque langue que vous gérez, la rupture de stock par couleur et par taille",
  "FeatureCatalog.fact3":
    "Le worker convertit les photos en AVIF et WebP, et chaque modification dans l’espace d’administration va au journal d’audit",
  "FeatureCatalog.fact4":
    "Un lien de suivi par endroit où vous partagez un article, compté dans Umami : <guide>lire le guide du catalogue</guide>",
  "FeatureCatalog.code": "Lire le code du catalogue",
  "FeatureYourFeature.nav": "Vos propres fonctionnalités",
  "FeatureYourFeature.title": "Ajoutez une fonctionnalité en en copiant une",
  "FeatureYourFeature.lead":
    "Les notes sont une fonctionnalité complète à chaque niveau : base de données, API, écran, hors ligne et tests. Une nouvelle fonctionnalité la copie, fichier par fichier, à partir d’une liste qui nomme chaque fichier dans l’ordre.",
  "FeatureYourFeature.fact1":
    "Une seule structure pour chaque fonctionnalité : le code reste facile à trouver",
  "FeatureYourFeature.fact2": "Chaque niveau a ses propres tests, à copier avec lui",
  "FeatureYourFeature.fact3": "Chaque identifiant est un UUID ordonné dans le temps (version 7)",
  "FeatureYourFeature.code": "Lire docs/aggregates.md",
  "FeatureAdmin.nav": "Espace d’administration",
  "FeatureAdmin.title": "Un espace d’administration pour vos opérateurs",
  "FeatureAdmin.lead":
    "Vos opérateurs retrouvent une personne par son nom ou son adresse et voient ses méthodes de connexion, ses sessions, ses groupes et son historique. Au même endroit, ils gèrent les groupes, remboursent un paiement, s’occupent des abonnés de la newsletter, voient chaque tâche en arrière-plan, relancent celle qui a échoué et vérifient l’état du système.",
  "FeatureAdmin.watch": "Le découvrir en {seconds} secondes",
  "FeatureAdmin.fact1":
    "Une application distincte sur son propre hôte, avec son propre cookie de session",
  "FeatureAdmin.fact2": {
    "one": "{count} module, du tableau de bord aux jetons d’API",
    "many": "{count} modules, du tableau de bord aux jetons d’API",
    "other": "{count} modules, du tableau de bord aux jetons d’API",
  },
  "FeatureAdmin.fact3":
    "Les actions risquées demandent confirmation, et chaque action est écrite dans le journal d’audit",
  "FeatureAdmin.fact4":
    "Avis depuis l’app, les gens appuient sur F et vous répondez par e-mail depuis l’app d’administration",
  "FeatureAdmin.fact5":
    "Le support peut ouvrir l’app telle qu’une personne la voit, en lecture seule, sans rien changer à son compte",
  "FeatureAdmin.code": "Lire le code de l’application d’administration",
  "FeatureDeploy.nav": "Déploiement et supervision",
  "FeatureDeploy.title": "Un serveur, une commande",
  "FeatureDeploy.lead":
    "Seed tourne sur n’importe quel serveur Linux que vous louez, avec Docker Compose en développement comme en production. Plusieurs produits peuvent partager un même serveur.",
  "FeatureDeploy.fact1": "Traefik en frontal, avec des certificats automatiques",
  "FeatureDeploy.fact2": "Postgres et Valkey à côté des applications",
  "FeatureDeploy.fact3":
    "Garage, un stockage de fichiers S3, pour les images et PDF des notes et pour les photos de profil. Les imports passent par des liens signés et sont vérifiés d’après leur contenu. Les photos, HEIC compris, deviennent de petites versions AVIF et WebP, sans localisation ni autres métadonnées",
  "FeatureDeploy.fact4": "VictoriaMetrics, VictoriaLogs et Grafana, avec des alertes",
  "FeatureDeploy.fact5":
    "Une sauvegarde restic quotidienne et chiffrée de la base de données, à activer, et une procédure de restauration écrite",
  "FeatureDeploy.fact6":
    "Des images de version publiées depuis la CI quand vous poussez un tag de version",
  "FeatureDeploy.code": "Lire les fichiers Compose",
  "FeatureWebsite.nav": "Site web public",
  "FeatureWebsite.title": "Un site web public à adapter",
  "FeatureWebsite.lead":
    "Ce site : rapide, rendu côté serveur et utilisable sans JavaScript, avec tarifs, pages légales, blog et newsletter.",
  "FeatureWebsite.fact1":
    "Preact côté serveur, construit avec Vite ; chaque action est un vrai lien ou un vrai formulaire",
  "FeatureWebsite.fact2":
    "Un tableau des forfaits lu depuis le catalogue de l’application, prêt pour votre page de tarifs",
  "FeatureWebsite.fact3":
    "Une newsletter à double confirmation, désabonnement en un clic et e-mails dans la langue du lecteur",
  "FeatureWebsite.fact4":
    "Un blog rédigé dans le panneau d’administration, avec des articles dans chaque langue et leurs traductions, des thèmes, des figures interactives à essayer, des commentaires approuvés par un opérateur avant de s’afficher sous les articles, un flux RSS, des données structurées d’article, des anciens liens qui redirigent quand l’URL d’un article change, des couvertures dans les listes, des images envoyées depuis l’éditeur, une copie facultative sur Dev.to qui désigne l’article comme original, la publication automatique sur Telegram, Mastodon, Bluesky, Hashnode et LinkedIn, et un signal IndexNow, désactivé tant que vous n’avez pas défini sa clé, qui prévient aussitôt Bing et d’autres moteurs de recherche d’un article nouveau ou modifié",
  "FeatureWebsite.fact5":
    "Des liens de contact définis dans le panneau d’administration, affichés dans le pied de page et les données structurées",
  "FeatureWebsite.fact6":
    "Un catalogue facultatif pour une boutique, géré dans le panneau d’administration : des articles avec photos, couleurs, tailles, guide des tailles et tailles épuisées, dans chaque langue où vous vendez, avec un lien de suivi court par article et par endroit où vous le partagez",
  "FeatureWebsite.fact7": "sitemap.xml, robots.txt, liens canoniques et images Open Graph",
  "FeatureWebsite.fact8":
    "Des statistiques facultatives sans cookies dans votre propre Umami, avec un événement à chaque appel à l’action et une page Statistiques dans le panneau d’administration : visites et clics de commande par source et par article, ainsi que les étapes dans l’application, de l’inscription au forfait payant",
  "FeatureWebsite.code": "Lire le code du site web",
  "FeatureQuality.nav": "Tests",
  "FeatureQuality.title": "Testé là où ça compte",
  "FeatureQuality.lead": {
    "one":
      "{count} suite de tests navigateur pour l’application, plus des tests unitaires et d’écran, tous exécutés en CI. Chaque modification passe par une pull request et une revue avant d’être fusionnée.",
    "many":
      "{count} de suites de tests navigateur pour l’application, plus des tests unitaires et d’écran, tous exécutés en CI. Chaque modification passe par une pull request et une revue avant d’être fusionnée.",
    "other":
      "{count} suites de tests navigateur pour l’application, plus des tests unitaires et d’écran, tous exécutés en CI. Chaque modification passe par une pull request et une revue avant d’être fusionnée.",
  },
  "FeatureQuality.leadUncounted":
    "Des suites de tests navigateur pour l’application, plus des tests unitaires et d’écran, tous exécutés en CI. Chaque modification passe par une pull request et une revue avant d’être fusionnée.",
  "FeatureQuality.fact1":
    "Des tests navigateur avec Playwright, sur la vraie API et la vraie base de données",
  "FeatureQuality.fact2": "Des tests unitaires et d’écran à côté du code qu’ils testent",
  "FeatureQuality.fact3": "Des tests d’intégration sur Postgres",
  "FeatureQuality.code": "Lire les tests navigateur",
  "FeaturesFaq.serverlessQuestion": "Seed peut-il tourner sur Vercel ou en fonctions serverless ?",
  "FeaturesFaq.serverlessAnswer":
    "Non. Seed tourne sous forme de conteneurs persistants avec Docker Compose sur un serveur Linux que vous louez, car l’API garde des connexions WebSocket ouvertes et un worker vide une file d’attente.",
  "FeaturesFaq.runtimeQuestion": "Seed peut-il tourner sur Node.js ou Bun ?",
  "FeaturesFaq.runtimeAnswer":
    "Oui. L’API, le worker d’arrière-plan et le site web tournent sur Deno, Node ou Bun : un seul réglage du fichier env, APP_RUNTIME, choisit l’environnement d’exécution. Les tâches et les tests de Seed tournent sur Deno, que npm ou Bun installe pour vous : inutile de l’installer à part.",
  "FeaturesFaq.databaseQuestion": "Seed peut-il utiliser une autre base de données que Postgres ?",
  "FeaturesFaq.databaseAnswer":
    "Non. Seed est construit sur Postgres : ses migrations, ses requêtes et ses tests d’intégration le supposent.",
  "FeaturesFaq.nativeQuestion": "Seed peut-il être livré comme application mobile ou de bureau ?",
  "FeaturesFaq.nativeAnswer":
    "Oui, sur téléphone. Seed fournit des applications Android et iOS qui ouvrent votre application web hébergée : vous les compilez depuis le dépôt et les publiez sur Google Play et l’App Store sous votre propre nom. L’application web s’installe aussi depuis le navigateur sur téléphone et ordinateur et s’ouvre sans réseau. Une application de bureau est prévue.",
  "FeatureWebsite.fact9":
    "Chaque page en neuf langues, chacune à sa propre adresse avec des liens hreflang ; les pages légales restent en anglais",
  "FeatureTeams.alt":
    "Le journal d’activité d’un groupe : qui a ajouté quelle note ou quelle étiquette, et quand, avec un lien pour ouvrir chaque note.",
  "FeatureBilling.alt":
    "L’onglet Facturation d’un groupe d’exemple, aux prix d’exemple de la démo : forfait Pro avec sa date de renouvellement, 36,00 € par mois, pour 4 membres à 9,00 € chacun, propriétaire compris, avec des boutons pour changer de carte, voir les factures et résilier le forfait.",
  "FeaturePush.alt":
    "La page des notifications : trois avis non lus sur un nouveau propriétaire de groupe, un changement de rôle et une invitation, chaque ligne ouvrant l’élément concerné.",
  "FeatureBilling.catalog":
    "Les forfaits tiennent dans un seul fichier de catalogue ; <pricing>le tableau des forfaits ci-dessous</pricing> en est tiré",
  "Features.title":
    "Fonctionnalités de Seed : authentification, groupes, facturation, hors ligne, administration",
  "Features.description":
    "Ce que Seed fournit : 2FA et connexion sociale, groupes avec rôles, facturation Stripe par membre, temps réel, application hors ligne, espace d’administration, supervision et sauvegardes.",
  "FeaturesHero.title": "Tout ce que Seed fournit, et ce qu’il ne fournit pas encore",
  "FeaturesHero.lead":
    "Seed est un starter SaaS gratuit sous licence MIT, avec connexion par e-mail, Google et GitHub, clés d’accès, codes de connexion par e-mail, comptes invités, 2FA, groupes avec rôles, facturation Stripe par membre, mises à jour en temps réel, application hors ligne, espace d’administration, supervision et sauvegardes quotidiennes chiffrées en option. Chaque section ci-dessous renvoie à son code.",
  "FeaturesHero.note":
    "Seed est utilisable dès aujourd’hui, développé en public. Ce qui manque est marqué « Pas encore développé » à côté de la fonctionnalité concernée, avec un lien vers son issue quand elle est ouverte.",
  "Features.compare": "Seed face aux autres",
  "FeaturesFaq.title": "Seed sait-il faire ça ?",
  "FeatureSection.issue": "issue n° {number}",
  "FeatureSection.forDevelopers": "Pour les développeurs",
} satisfies Catalog
