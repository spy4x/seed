import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "AdminTour.title":
    "Panneau d’administration pour votre SaaS : utilisateurs, facturation, journal d’audit",
  "AdminTour.description":
    "Le panneau d’administration de Seed : retrouvez une personne, fermez ses sessions, remboursez un paiement, relancez une tâche échouée. Les actions risquées demandent confirmation ; toutes sont journalisées. Gratuit, MIT.",
  "AdminTour.heroTitle": "Un panneau d’administration pour ceux qui font tourner votre produit",
  "AdminTour.heroLead":
    "Seed fournit un espace opérateur sur son propre hôte. Vos opérateurs retrouvent une personne, voient ses méthodes de connexion, ses sessions et ses groupes, et l’aident : fermer une session, envoyer un e-mail de réinitialisation du mot de passe, rembourser un paiement. Les actions risquées demandent confirmation, et chaque action est consignée dans le journal d’audit.",
  "AdminTour.code": "Lire le code de l’application d’administration",
  "AdminTour.dashboard": "Tableau de bord",
  "AdminTour.dashboardText":
    "Personnes, inscriptions, utilisateurs actifs, groupes et notes sur 30 jours.",
  "AdminTour.stats": "Statistiques",
  "AdminTour.statsText":
    "Visites du site et clics de commande depuis votre Umami. Totaux uniquement.",
  "AdminTour.users": "Utilisateurs",
  "AdminTour.usersText":
    "Retrouvez une personne, bloquez-la, fermez une session ou envoyez un e-mail de réinitialisation.",
  "AdminTour.groups": "Groupes",
  "AdminTour.groupsText":
    "Membres, invitations et fichiers. Retirez un fichier ou changez le propriétaire.",
  "AdminTour.billing": "Facturation",
  "AdminTour.billingText":
    "Qui paie et ce que vous gagnez. Remboursez, offrez une période gratuite ou résiliez.",
  "AdminTour.newsletter": "Newsletter",
  "AdminTour.newsletterText": "Qui s’est abonné et ce qui a été envoyé. Exportez la liste en CSV.",
  "AdminTour.blog": "Blog",
  "AdminTour.blogText":
    "Les articles du site dans chaque langue, du brouillon à la publication, partagés automatiquement sur vos canaux. Les commentaires des lecteurs attendent votre approbation.",
  "AdminTour.contactLinks": "Liens de contact",
  "AdminTour.contactLinksText":
    "Où l’on vous joint, dans le pied de page du site, sans déploiement.",
  "AdminTour.feedback": "Avis",
  "AdminTour.feedbackText":
    "Ce que les gens envoient depuis l’app, avec la page et la note. Vous répondez par e-mail.",
  "AdminTour.catalog": "Catalogue",
  "AdminTour.catalogText":
    "Une boutique facultative : articles, prix, tailles, photos et liens de partage.",
  "AdminTour.audit": "Journal d’audit",
  "AdminTour.auditText":
    "Chaque connexion, modification et action d’opérateur. Exportez-le en CSV.",
  "AdminTour.jobs": "Tâches",
  "AdminTour.jobsText": "Chaque tâche en arrière-plan. Relancez celle qui a échoué ou annulez-la.",
  "AdminTour.imports": "Imports",
  "AdminTour.importsText":
    "Les imports de fichiers de tous les groupes, avec leurs chiffres, leur durée et la cause d’un échec. Jamais le contenu du fichier.",
  "AdminTour.system": "Système",
  "AdminTour.systemText":
    "L’état de la base de données, du cache, de la file de tâches et de la sauvegarde.",
  "AdminTour.tokens": "Jetons d’API",
  "AdminTour.tokensText":
    "Chaque jeton d’API et chaque application approuvée, à qui ils appartiennent et quand ils ont servi pour la dernière fois.",
  "AdminTour.operator": "Opérateur",
  "AdminTour.operatorText":
    "Le support au quotidien : retrouver des personnes, fermer des sessions, envoyer des e-mails de réinitialisation du mot de passe, gérer les groupes.",
  "AdminTour.supervisor": "Superviseur",
  "AdminTour.supervisorText":
    "Peut aussi rembourser des paiements, résilier immédiatement un abonnement et confier un groupe à un autre membre.",
  "AdminTour.administrator": "Administrateur",
  "AdminTour.administratorText":
    "Peut aussi attribuer des rôles, jusqu’à un niveau en dessous du sien.",
  "AdminTour.guarantee2fa":
    "La connexion à l’administration demande un code 2FA à chaque opérateur qui a activé la 2FA.",
  "AdminTour.guaranteeHidden":
    "En dessous du rôle d’opérateur, on obtient « page introuvable », comme si l’administration n’existait pas.",
  "AdminTour.guaranteeLogged":
    "Les actions risquées demandent confirmation, et chaque action est écrite dans le journal d’audit.",
  "AdminTour.guaranteeView":
    "Un opérateur peut ouvrir l’app telle qu’une personne la voit, en lecture seule, pendant 30 minutes. Le début et la fin sont journalisés.",
  "AdminTour.guaranteePrivate":
    "Le panneau d’administration affiche des décomptes et des informations de compte, jamais le texte des notes d’une personne. Un opérateur voit ce texte dans la vue en lecture seule.",
  "AdminTour.crumb": "Panneau d’administration",
  "AdminTour.meta": "{seconds} secondes · {sound} · Données d’exemple",
  "AdminTour.transcriptJump": "Lire ce que montre la vidéo",
  "AdminTour.modulesEyebrow": "Modules",
  "AdminTour.modulesTitle": {
    "one": "{count} module, un par mission",
    "many": "{count} modules, un par mission",
    "other": "{count} modules, un par mission",
  },
  "AdminTour.modulesLead":
    "Chaque module est une entrée dans la barre d’icônes de l’administration. Ajoutez les vôtres en en copiant un : les étapes sont dans <doc>docs/admin-modules.md</doc>.",
  "AdminTour.rolesEyebrow": "Rôles",
  "AdminTour.rolesTitle": "Personne n’agit sur un rôle égal ou supérieur",
  "AdminTour.rolesLead":
    "Les opérateurs travaillent par niveaux. Un rôle supérieur peut faire tout ce que peut un rôle inférieur, et personne ne peut agir sur une personne dont le rôle est égal ou supérieur au sien.",
  "AdminTour.transcriptTitle": "Ce que montre la vidéo",
  "AdminTour.transcriptEnglish":
    "La vidéo et ses sous-titres sont en anglais, la liste ci-dessous l’est donc aussi.",
  "AdminTour.sampleData":
    "Les personnes et les groupes de la vidéo sont des données d’exemple inventées.",
  "AdminTour.download": "Télécharger la vidéo (MP4, {size})",
  "AdminTour.ctaTitle": "Lisez le code, puis faites-le vôtre",
  "AdminTour.ctaLead":
    "L’application d’administration se trouve dans le même dépôt que le produit, tourne sur son propre hôte et est gratuite sous licence MIT.",
  "AdminTour.tryTitle": "Essayez le panneau d’administration vous-même",
  "AdminTour.tryLead":
    "Connectez-vous au panneau d’administration de la démo en ligne avec ce compte. Vous verrez les personnes fictives et tous ceux qui se sont inscrits à la démo, avec leurs adresses e-mail et leurs adresses IP. Tout est effacé chaque jour. Les modifications du site web et les e-mails aux vrais abonnés sont désactivés.",
  "AdminTour.tryEmail": "Adresse e-mail",
  "AdminTour.tryPassword": "Mot de passe",
  "AdminTour.tryOpen": "Ouvrir le panneau d’administration",
  "AdminVideo.soundLine": "Musique, sans voix",
  "AdminVideo.soundLabel": "avec musique et sans voix",
  "AdminVideo.soundTranscript": "Une musique accompagne la vidéo. Il n’y a pas de voix.",
  "AdminVideo.label":
    "Le panneau d’administration de Seed, une vidéo de {seconds} secondes {sound}",
  "AdminVideo.stillAlt":
    "Regarder la vidéo du panneau d’administration : la page Utilisateurs, qui liste des personnes inventées avec leur rôle, leur statut et leur dernière activité.",
} satisfies Catalog
