import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "Voir la démo",
  "CtaBand.title": "Voyez-le fonctionner en une minute",
  "CtaBand.signInTitle": "Vous avez déjà un compte ?",
  "CtaBand.invitation": "Vous avez besoin d’une invitation pour créer un compte.",
  "CtaBand.lead": "Faites-en le tour et voyez si cela vous convient.",
  "CtaBand.seedLead":
    "La démo, c’est l’application que vous obtenez dès le premier jour. Ouvrez-la sans inscription : votre compte invité démarre avec des données d’exemple.",
  "CtaBand.signUp": "Créer un compte",
  "Architecture.webApp": "Application web",
  "Architecture.website": "Site web",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "E-mail, push",
  "Architecture.webAppNote": "Preact, dans le navigateur",
  "Architecture.websiteNote": "Preact, côté serveur",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "chaque modification",
  "Architecture.workerNote": "les tâches lentes",
  "Architecture.mailNote": "et le nettoyage",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "événements, même transaction",
  "Architecture.caption": "Le tout sur un seul serveur, derrière Traefik, avec Valkey et Grafana",
  "Architecture.captionTop": "Le tout sur un seul serveur, derrière Traefik,",
  "Architecture.captionBottom": "avec Valkey et Grafana",
  "Architecture.label":
    "Comment Seed s’articule : l’application web et le site web appellent l’API, l’API écrit chaque modification et ses événements dans Postgres, et le worker envoie les e-mails et les notifications push à partir de ces événements. Tout tourne sur un seul serveur.",
  "Home.title": "Seed : le starter SaaS gratuit bâti sur les standards du web",
  "Home.description":
    "Seed est un starter SaaS gratuit sous licence MIT : inscription, groupes, paiements, un espace d’administration et une application hors ligne. Pursekin et Issuemill sont construits dessus.",
  "HomeStatus.signIn":
    "Inscription, connexion, vérification de l’adresse e-mail, réinitialisation du mot de passe, connexion avec Google et GitHub, clés d’accès, codes de connexion par e-mail, 2FA avec une application d’authentification et des codes de récupération",
  "HomeStatus.guests":
    "Comptes invités : essayez l’application en un clic, gardez le compte en ajoutant une méthode de connexion",
  "HomeStatus.groups": "Groupes avec membres, rôles, invitations et transfert de propriété",
  "HomeStatus.export":
    "Export d’un groupe vers un fichier, import d’un fichier comme nouveau groupe, et import de notes depuis un CSV",
  "HomeStatus.attachments":
    "Images et PDF joints aux notes, jusqu’à la limite de stockage de chaque forfait",
  "HomeStatus.billing": "Facturation par membre avec périodes d’essai, via Stripe",
  "HomeStatus.account":
    "Une photo de profil, la liste des appareils connectés, le téléchargement de vos propres données, et la suppression du compte avec 7 jours pour revenir en arrière",
  "HomeStatus.tokens":
    "Jetons d’API personnels, et de quoi associer des assistants IA comme Claude ou Gemini",
  "HomeStatus.realtime": "Le temps réel, l’application hors ligne et les notifications push web",
  "HomeStatus.digest":
    "Un résumé hebdomadaire par e-mail de ce qui a changé dans vos groupes, désactivé tant qu’une personne ne l’active pas",
  "HomeStatus.telegram":
    "Un bot Telegram : des notifications dans une conversation, et vos propres commandes dans un seul fichier",
  "HomeStatus.admin": "L’espace d’administration",
  "HomeStatus.website": "Le worker d’outbox, la newsletter et ce site web",
  "HomeStatus.languages":
    "L’application, l’espace d’administration et ce site web en neuf langues : {languages}",
  "HomeStatus.notBuiltAndroid": "Une application Android sur le Play Store",
  "HomeStatus.notBuiltDesktop": "Une application de bureau pour Windows, macOS et Linux",
  "Testimonials.eyebrow": "Avec leurs mots",
  "Testimonials.title": "L’avis de personnes qui ont essayé Seed",
  "Testimonials.lead":
    "Une sélection des avis envoyés depuis l’application Seed, publiés en entier avec l’accord de leurs auteurs.",
  "Testimonials.pictureAlt": "Photo de profil de la personne citée",
  "HomeFaq.tryQuestion": "Puis-je l’essayer sans compte ?",
  "HomeFaq.tryAnswer":
    "Oui. « Voir la démo » ouvre l’application dans un compte invité avec des données d’exemple, sans adresse e-mail ni mot de passe. Vous pouvez ajouter une méthode de connexion, mais la démo est quand même effacée chaque jour. Seed lui-même ne demande aucun compte : clonez-le depuis GitHub.",
  "HomeFaq.fastQuestion": "Pourquoi une application Seed paraît-elle si rapide ?",
  "HomeFaq.fastAnswer":
    "Une fois ouverte, elle n’attend pas le serveur pour vous montrer ce que vous avez déjà vu. L’application garde une copie de chaque liste sur l’appareil, affiche un écran à partir d’elle tout de suite, puis la remplace par la réponse du serveur dès qu’elle arrive. La recherche et les filtres de la liste des notes tournent sur l’appareil. À l’ouverture, l’application vérifie d’abord votre session auprès du serveur, la première visite télécharge les données, et l’enregistrement d’une modification attend le serveur.",
  "HomeFaq.freeQuestion": "Seed est-il vraiment gratuit ?",
  "HomeFaq.freeAnswer":
    "Oui. Il est sous licence MIT : utilisez-le pour autant de produits que vous voulez, commerciaux ou non, publiez votre fork, sans aucun compte. Vous ne payez que le serveur que vous louez et les services que vous activez, comme Stripe ou un fournisseur d’e-mail.",
  "HomeFaq.stackQuestion": "Pourquoi Hono et Preact plutôt que Next.js ?",
  "HomeFaq.stackAnswer":
    "Ils reposent sur les standards du web (<code>fetch</code>, <code>Request</code>, Web Crypto, modules ES), démarrent vite et ont peu de dépendances : il y a moins à mettre à jour et moins de choses qui cassent. Si vous travaillez dans l’écosystème Next.js, un starter Next.js vous conviendra mieux ; <compare>la comparaison</compare> en cite de bons.",
  "HomeFaq.clientQuestion": "Puis-je l’utiliser pour des projets clients ?",
  "HomeFaq.clientAnswer":
    "Oui. La licence MIT le permet, et c’est ainsi que je l’utilise. Votre client n’a besoin d’aucune licence.",
  "HomeFaq.productionQuestion": "Est-il prêt pour la production ?",
  "HomeFaq.productionAnswer":
    "Oui. J’y fais tourner deux de mes propres produits, Pursekin et Issuemill, et chaque modification est testée avant et après son intégration. Quelques parties ne sont pas encore construites : <status>voir la liste</status>.",
  "HomeFaq.buildQuestion": "Je ne suis pas développeur. Pouvez-vous créer mon produit à ma place ?",
  "HomeFaq.buildAnswer":
    "Oui. Je construis des produits sur Seed à partir de {price}, avec tout à votre nom. <link>Voir ce que vous obtenez</link>.",
  "HomeHero.title": "Tout ce qu’il faut avant votre première fonctionnalité",
  "HomeHero.lead":
    "Seed est le starter SaaS gratuit sur lequel tournent de vrais produits. Inscription, paiements, groupes et espace d’administration fonctionnent déjà : vous ne construisez que ce qui rend votre produit unique.",
  "HomeHero.founders":
    "Vous n’êtes pas développeur ? Je construis des produits sur Seed pour les fondateurs. <link>Voir ce que vous obtenez et ce que ça coûte</link>.",
  "HomeHero.stack": "Licence MIT · Deno, Node ou Bun · un serveur avec Docker Compose",
  "HomeHero.github": "Voir sur GitHub",
  "HomeHero.demoTitle": "Seed en une minute, de git clone au panneau d’administration",
  "HomeHero.demoCaption":
    "Démo d’une minute avec sous-titres et musique : cloner, lancer, écrire une note, ouvrir le panneau d’administration.",
  "HomeHero.aiPrompt":
    "Crée mon nouveau produit « Acme » à partir de https://github.com/spy4x/seed et lance-le en local",
  "HomeFeatures.eyebrow": "Ce que vous obtenez",
  "HomeFeatures.title": "Ce qui fonctionne déjà",
  "HomeFeatures.lead":
    "Chaque partie ci-dessous fonctionne aujourd’hui et est testée en CI. La connexion avec Google et GitHub et la facturation Stripe demandent vos propres clés : elles sont donc désactivées dans la démo.",
  "HomeFeatures.signInTitle": "Inscription et connexion",
  "HomeFeatures.signInLink": "Comment fonctionne la connexion",
  "HomeFeatures.signInAlt":
    "La page de sécurité d’un profil : le mot de passe, un bouton Ajouter une clé d’accès, la double authentification activée, et le haut de la liste des appareils connectés.",
  "HomeFeatures.signInText":
    "Vos utilisateurs se connectent avec une adresse e-mail, Google, GitHub ou une clé d’accès. Ils peuvent configurer une application d’authentification, enregistrer des codes de récupération et déconnecter n’importe quel appareil.",
  "HomeFeatures.billingTitle": "Paiements",
  "HomeFeatures.billingLink": "Comment fonctionne la facturation",
  "HomeFeatures.billingText":
    "Chaque groupe paie par membre via Stripe, avec un forfait Gratuit, des périodes d’essai et un délai supplémentaire quand une carte est refusée. Le propriétaire voit le nouveau prix avant d’inviter qui que ce soit.",
  "HomeFeatures.realtimeTitle": "En direct, même hors ligne",
  "HomeFeatures.realtimeLink": "Comment fonctionnent le temps réel et le hors-ligne",
  "HomeFeatures.realtimeText":
    "Une modification apparaît aussitôt sur chaque écran ouvert. L’application s’installe sur un téléphone ou un ordinateur, s’ouvre sans internet et envoie vos modifications dès que la connexion revient.",
  "HomeFeatures.groupsTitle": "Groupes avec rôles",
  "HomeFeatures.groupsLink": "Comment fonctionnent les groupes",
  "HomeFeatures.groupsText":
    "Chaque compte commence avec un groupe. Invitez des personnes, donnez à chacune un rôle, de lecteur à propriétaire, et restaurez un groupe supprimé dans les 30 jours.",
  "HomeFeatures.adminTitle": "Espace d’administration",
  "HomeFeatures.adminLink": "Visiter le panneau d’administration",
  "HomeFeatures.adminText":
    "Retrouvez n’importe quelle personne, voyez ce qui s’est passé sur son compte, remboursez un paiement ou bloquez-la. Les actions risquées demandent confirmation, et chaque action est journalisée.",
  "HomeFeatures.websiteTitle": "Site web public",
  "HomeFeatures.websiteLink": "Ce que contient le site web",
  "HomeFeatures.websiteText":
    "Ce site en est l’exemple : une page d’accueil, des tarifs, des pages légales, un blog dont vous approuvez les commentaires avant leur publication, et une newsletter, en neuf langues.",
  "HomeFeatures.all": "Toutes les fonctionnalités, avec captures d’écran et état",
  "HomeServer.text":
    "Docker Compose démarre l’API, le worker, l’application web, Postgres, Valkey et Traefik avec des certificats automatiques. Les métriques et les logs partent vers VictoriaMetrics et VictoriaLogs, avec Grafana par-dessus, et un conteneur de sauvegarde enregistre chaque jour une copie chiffrée de la base de données. Rien n’est facturé à la requête : un pic de trafic ne vous coûte rien de plus.",
  "HomeServer.skip":
    "Seed n’est pas fait pour vous si vous voulez des fonctions serverless ou Vercel : il est conçu pour un serveur que vous contrôlez.",
  "HomeQuickStart.agent": "Ou demandez à votre agent IA : <prompt></prompt>.",
  "HomeQuickStart.terminal": "Terminal",
  "HomeQuickStart.guide": "Lire le guide pas à pas",
  "HomeStatus.eyebrow": "Un état des lieux honnête",
  "HomeStatus.title": "Où en est le projet aujourd’hui",
  "HomeStatus.lead":
    "Je développe Seed seul et j’y fais tourner deux de mes propres produits. Voici ce qui fonctionne, entièrement testé en CI, et ce qui n’est pas encore construit.",
  "HomeStatus.works": "Fonctionne aujourd’hui",
  "HomeStatus.notBuilt": "Pas encore développé",
  "HomeStatus.follow": "Suivre l’avancement sur GitHub",
  "HomeWho.eyebrow": "Qui développe Seed",
  "HomeWho.title": "Développé par un ingénieur, pour de vrais projets clients",
  "HomeWho.text":
    "Je suis Anton Shubin, ingénieur full-stack senior et tech lead, freelance depuis 2013 via ma société NeatSoft à Singapour. Seed, ce sont les fondations que je reconstruisais sans cesse pour mes clients, enfin réunies au même endroit. J’y fais tourner mes propres produits : quand quelque chose casse, je le répare.",
  "HomeWho.build": "Confiez-moi la création de votre produit",
  "HomeWho.about": "À propos de moi",
  "HomeWho.upwork": "Profil Upwork",
  "HomeWho.issues": "Issues GitHub",
  "HomeFaq.eyebrow": "Questions",
  "HomeFaq.title": "Avant de commencer",
  "Hire.weeks": {
    "one": "{count} semaine",
    "many": "{count} semaines",
    "other": "{count} semaines",
  },
  "Hire.seedFree": "Seed reste gratuit et sous licence MIT, que vous fassiez appel à moi ou non.",
  "BuiltOnSeed.eyebrow": "Construits avec Seed",
  "BuiltOnSeed.title": "Deux de mes propres produits sont construits dessus",
  "BuiltOnSeed.pursekin":
    "Une application de suivi des finances pour une personne ou une famille, même avec plusieurs devises à la fois. Sa démo s’ouvre sans compte, et tout le monde peut s’inscrire.",
  "BuiltOnSeed.pursekinDemo": "Ouvrir la démo de Pursekin",
  "BuiltOnSeed.issuemill":
    "Il fait travailler mes agents de code IA sur des issues GitHub, avec une revue avant que chaque modification soit intégrée. Je l’utilise tous les jours, et il n’accepte pas encore de nouveaux utilisateurs.",
  "BuiltOnSeed.issuemillLink": "À propos d’Issuemill",
  "BuiltOnSeed.status": "Ce qui fonctionne aujourd’hui et ce qui n’est pas encore construit",
  "BuiltOnSeed.all": "Tous les produits construits avec Seed",
  "BuiltWith.title": "Construits avec Seed : les produits qui tournent dessus",
  "BuiltWith.description":
    "Pursekin et Issuemill, deux de mes produits, sont construits sur Seed, le starter SaaS gratuit. Voyez ce que Seed leur a apporté et ce qu’ils ont ajouté.",
  "BuiltWith.crumb": "Construits avec Seed",
  "BuiltWith.heading": "Produits construits avec Seed",
  "BuiltWith.lead":
    "Les deux produits présentés ici sont les miens. Je les construis sur Seed : chaque manque que je rencontre est donc d’abord corrigé dans Seed. Voici ce que chacun en a tiré et ce qu’il a ajouté.",
  "BuiltWith.gave": "Ce que Seed lui a apporté",
  "BuiltWith.added": "Ce qu’il a ajouté",
  "BuiltWith.visit": "Visiter <name>{site}</name>",
  "BuiltWith.demo": "Ouvrir la démo",
  "BuiltWith.code": "Code source sur GitHub",
  "BuiltWith.end": "Envie de construire le vôtre ? <link>Lancez un produit avec Seed</link>",
  "BuiltWith.pursekin":
    "Une application de suivi des finances pour une personne ou une famille, même avec plusieurs devises à la fois.",
  "BuiltWith.pursekinStatus":
    "La démo s’ouvre sans compte. Tout le monde peut s’inscrire à sa version cloud payante.",
  "BuiltWith.pursekinGave":
    "La connexion, les foyers sous forme de groupes avec des rôles, la synchronisation en direct sur chaque appareil, l’application hors ligne, neuf langues, l’espace d’administration et le déploiement sur un seul serveur.",
  "BuiltWith.pursekinAdded":
    "Des comptes dans n’importe quelle devise avec un total unique, des budgets, des virements, des paiements récurrents, l’export en tableur et un bot Telegram.",
  "BuiltWith.pursekinAlt":
    "La vue d’ensemble de Pursekin pour un foyer d’exemple sur les 30 derniers jours : 3 800,00 € de revenus, 1 534,20 € de dépenses et 2 265,80 € mis de côté.",
  "BuiltWith.issuemill":
    "Il fait travailler mes agents de code IA sur des issues GitHub, avec une revue avant que chaque modification soit intégrée.",
  "BuiltWith.issuemillStatus":
    "Je l’utilise tous les jours. Il n’accepte pas encore de nouveaux utilisateurs, et son code est privé.",
  "BuiltWith.issuemillGave":
    "La connexion, l’espace d’administration, son site en neuf langues et le déploiement sur un seul serveur.",
  "BuiltWith.issuemillAdded":
    "La prise en charge des issues, le lancement des agents, la revue avant chaque fusion et un tableau de bord de chaque exécution.",
  "TwoPaths.title": "Deux façons de commencer",
  "TwoPaths.selfTitle": "Construisez-le vous-même",
  "TwoPaths.selfText": "Gratuit sous licence MIT, avec toutes les fonctionnalités.",
  "TwoPaths.tests": {
    "one": "{count} fichier de test, lancé en CI",
    "many": "{count} fichiers de test, tous lancés en CI",
    "other": "{count} fichiers de test, tous lancés en CI",
  },
  "TwoPaths.hireTitle": "Confiez-le-moi",
  "TwoPaths.hirePrice":
    "Votre produit sur Seed, à partir de {price}. Une première version en {weeks} minimum.",
  "TwoPaths.hireOwned": "Le code, les comptes et les serveurs à votre nom dès le premier jour",
  "TwoPaths.hireRefund": "Remboursement dans les cinq premiers jours si ça ne fonctionne pas",
  "TwoPaths.hireFixes": "Bugs corrigés gratuitement pendant 30 jours",
  "TwoPaths.hireAction": "Voir ce que vous obtenez",
  "FeatureTierSettled.eyebrow": "Déjà réglé pour vous",
  "FeatureTierSettled.title": "Un starter SaaS avec groupes et facturation déjà branchés",
  "FeatureTierSettled.lead":
    "Comptes, groupes et argent : ce dont chaque produit a besoin avant sa première fonctionnalité, et ce qu’il est le plus facile de rater.",
  "FeatureTierSettled.status":
    "Testé en CI. La connexion avec Google et GitHub et Stripe demandent vos propres clés : ils sont donc désactivés dans la démo.",
  "FeatureTierReady.eyebrow": "Prêt quand vous en avez besoin",
  "FeatureTierReady.title": "Temps réel, hors ligne et tâches en arrière-plan",
  "FeatureTierReady.lead":
    "Ce que la plupart des starters laissent de côté, parce que c’est difficile : des mises à jour en direct, une application qui fonctionne sans réseau, et des tâches qui ne doivent pas se perdre.",
  "FeatureTierReady.status":
    "L’écriture hors ligne couvre les notes et les étiquettes ; toutes les autres listes s’ouvrent hors ligne avec ce qu’elles affichaient en dernier.",
  "FeatureTierRuntime.eyebrow": "Environnement d’exécution",
  "FeatureTierRuntime.nav": "Environnements",
  "FeatureTierRuntime.title": "Tourne sur Deno, Node et Bun",
  "FeatureTierRuntime.lead":
    "L’API, le worker et le site web tournent sans modification sur Deno, Node et Bun, et la CI les démarre sur les trois à chaque changement. Une seule ligne du fichier env, APP_RUNTIME, choisit l’environnement d’exécution. Le code repose sur les standards du web (fetch, Request, Web Crypto, WebSocket, modules ES) ; les tâches et les tests de Seed tournent sur Deno, que npm ou Bun installe pour vous. En octobre 2026, l’équipe de Deno a <announced>annoncé</announced> une dernière année de support, avec des versions correctives et de sécurité chaque mois, après quoi elle cessera de le développer ; Deno reste open source.",
  "FeatureTierRuntime.pick": "Choisir son environnement d’exécution",
  "FeatureTierOperations.eyebrow": "Exploitation",
  "FeatureTierOperations.title": "Le faire tourner, le surveiller, accompagner ses utilisateurs",
  "FeatureTierOperations.lead":
    "Un serveur que vous louez, les outils pour voir ce qu’il fait, et un espace où vos opérateurs aident les personnes qui utilisent votre produit.",
  "FeatureTierOperations.status":
    "Chaque module ci-dessous est disponible aujourd’hui. Ce qui n’est pas encore développé est indiqué en dessous.",
  "FeatureVisuals.deployCaption":
    "Version abrégée : la sortie de rsync et de Compose entre les étapes est omise.",
  "FeatureVisuals.services": "Services sur le serveur",
  "FeatureVisuals.serviceFiles": "Stockage de fichiers Garage",
  "FeatureVisuals.serviceBackups": "Sauvegardes restic",
  "Loops.realtimeName": "Synchronisation en temps réel",
  "Loops.realtimeTitle":
    "Une note enregistrée dans la fenêtre de gauche apparaît dans celle de droite en moins d’une seconde, sans rechargement.",
  "Loops.realtimeCaption":
    "Deux fenêtres, un compte. Enregistrez dans l’une, l’autre se met à jour d’elle-même.",
  "Loops.offlineName": "Modification hors ligne",
  "Loops.offlineTitle":
    "L’application passe hors ligne, une note est modifiée, et à la reconnexion le choix de conflit demande quelle version garder.",
  "Loops.offlineCaption":
    "Les modifications hors ligne attendent dans une file d’envoi. Si quelqu’un a changé la même note, vous choisissez la version à garder.",
  "Loops.shortcutsName": "Raccourcis clavier",
  "Loops.shortcutsTitle":
    "Ctrl+K ouvre la palette de commandes. Une recherche avec une faute de frappe, une en cyrillique et une dans la mauvaise disposition de clavier trouvent chacune la même action, qui s’exécute ensuite.",
  "Loops.shortcutsCaption":
    "Appuyez sur Ctrl+K (⌘K sur Mac). La recherche pardonne les fautes de frappe, le cyrillique et la mauvaise disposition de clavier.",
  "Loops.speedName": "Des écrans instantanés",
  "Loops.speedTitle":
    "Les mêmes clics dans deux fenêtres. À gauche, une application classique affiche un indicateur de chargement avant chaque note ; à droite, Seed ouvre chaque note tout de suite.",
  "Loops.speedCaption":
    "Les mêmes clics dans les deux fenêtres. L’application classique attend le serveur à chaque fois ; Seed ouvre les notes à partir de la copie sur l’appareil.",
  "Loops.speedUsualLabel": "Une application classique",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog
