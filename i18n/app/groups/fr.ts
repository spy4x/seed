import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupActivity.forbidden":
    "Seuls les administrateurs et le propriétaire peuvent voir l’activité.",
  "GroupActivity.forbiddenHint":
    "Demandez à un administrateur si vous voulez savoir ce qui a changé.",
  "GroupActivity.loading": "Chargement de l’activité…",
  "GroupActivity.empty": "Il ne s’est encore rien passé.",
  "GroupActivity.emptyHint":
    "Les modifications du groupe, de ses notes et de ses étiquettes apparaissent ici.",
  "GroupActivity.emptyHintGroupOnly": "Les modifications du groupe apparaissent ici.",
  "GroupActivity.loadingMore": "Chargement…",
  "GroupActivity.loadMore": "Afficher plus",
  "GroupActivity.openNote": "Ouvrir la note",
  "GroupActivity.openNoteNamed": "Ouvrir la note « {title} »",
  "GroupActivity.supportTeam": "Équipe d’assistance",
  "GroupActivity.deletedUser": "Utilisateur supprimé",
  "GroupActivity.someone": "Quelqu’un",
  "GroupActivity.roleUnknown": "Membre",
  "GroupActivity.created": "<who>{who}</who> a créé le groupe",
  "GroupActivity.renamed": "<who>{who}</who> a renommé le groupe",
  "GroupActivity.renamedFromTo":
    "<who>{who}</who> a renommé le groupe « <value>{from}</value> » en « <value>{to}</value> »",
  "GroupActivity.detailsUpdated":
    "<who>{who}</who> a modifié la description, la couleur ou l’emoji du groupe",
  "GroupActivity.timeZoneChanged":
    "<who>{who}</who> a changé le fuseau horaire de <value>{from}</value> à <value>{to}</value>",
  "GroupActivity.timeZoneChangedPlain": "<who>{who}</who> a changé le fuseau horaire",
  "GroupActivity.deleted": "<who>{who}</who> a supprimé le groupe",
  "GroupActivity.restored": "<who>{who}</who> a restauré le groupe",
  "GroupActivity.roleChanged": "<who>{who}</who> a modifié le rôle de <target>{target}</target>",
  "GroupActivity.roleChangedSomeone": "<who>{who}</who> a modifié le rôle d’un membre",
  "GroupActivity.roleChangedFromTo":
    "<who>{who}</who> a fait passer <target>{target}</target> du rôle {fromRole} au rôle {toRole}",
  "GroupActivity.roleChangedFromToSomeone":
    "<who>{who}</who> a fait passer un membre du rôle {fromRole} au rôle {toRole}",
  "GroupActivity.memberRemoved": "<who>{who}</who> a retiré <target>{target}</target> du groupe",
  "GroupActivity.memberRemovedSomeone": "<who>{who}</who> a retiré un membre du groupe",
  "GroupActivity.memberLeft": "<who>{who}</who> a quitté le groupe",
  "GroupActivity.ownershipTransferred":
    "<who>{who}</who> a fait de <target>{target}</target> le propriétaire du groupe",
  "GroupActivity.ownershipTransferredSomeone":
    "<who>{who}</who> a fait d’un membre le propriétaire du groupe",
  "GroupActivity.invited": "<who>{who}</who> a invité quelqu’un à rejoindre le groupe",
  "GroupActivity.invitedAs":
    "<who>{who}</who> a invité quelqu’un à rejoindre le groupe en tant que {role}",
  "GroupActivity.invitationAccepted": "<who>{who}</who> a rejoint le groupe",
  "GroupActivity.invitationRevoked": "<who>{who}</who> a retiré une invitation",
  "GroupActivity.invitationDeclined": "<who>{who}</who> a refusé une invitation",
  "GroupActivity.dataMovedOut": {
    "one":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} élément) vers <value>{group}</value>",
    "many":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} éléments) vers <value>{group}</value>",
    "other":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} éléments) vers <value>{group}</value>",
  },
  "GroupActivity.dataMovedOutElsewhere": {
    "one":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} élément) vers un autre groupe",
    "many":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} éléments) vers un autre groupe",
    "other":
      "<who>{who}</who> a déplacé toutes les données du groupe ({count} éléments) vers un autre groupe",
  },
  "GroupActivity.dataMovedOutUncounted":
    "<who>{who}</who> a déplacé toutes les données du groupe (plusieurs éléments) vers <value>{group}</value>",
  "GroupActivity.dataMovedOutUncountedElsewhere":
    "<who>{who}</who> a déplacé toutes les données du groupe (plusieurs éléments) vers un autre groupe",
  "GroupActivity.dataMovedIn": {
    "one": "<who>{who}</who> a déplacé ici toutes les données d’un autre groupe ({count} élément)",
    "many":
      "<who>{who}</who> a déplacé ici toutes les données d’un autre groupe ({count} éléments)",
    "other":
      "<who>{who}</who> a déplacé ici toutes les données d’un autre groupe ({count} éléments)",
  },
  "GroupActivity.dataMovedInUncounted":
    "<who>{who}</who> a déplacé ici toutes les données d’un autre groupe (plusieurs éléments)",
  "GroupActivity.exported": "<who>{who}</who> a exporté le groupe dans un fichier",
  "GroupActivity.imported": {
    "one": "<who>{who}</who> a créé le groupe à partir d’un fichier d’export ({count} élément)",
    "many": "<who>{who}</who> a créé le groupe à partir d’un fichier d’export ({count} éléments)",
    "other": "<who>{who}</who> a créé le groupe à partir d’un fichier d’export ({count} éléments)",
  },
  "GroupActivity.importedUncounted":
    "<who>{who}</who> a créé le groupe à partir d’un fichier d’export (plusieurs éléments)",
  "GroupActivity.noteCreated": "<who>{who}</who> a ajouté la note « <value>{title}</value> »",
  "GroupActivity.noteCreatedUntitled": "<who>{who}</who> a ajouté une note",
  "GroupActivity.noteDeleted": "<who>{who}</who> a supprimé la note « <value>{title}</value> »",
  "GroupActivity.noteDeletedUntitled": "<who>{who}</who> a supprimé une note",
  "GroupActivity.noteRestored": "<who>{who}</who> a restauré la note « <value>{title}</value> »",
  "GroupActivity.noteRestoredUntitled": "<who>{who}</who> a restauré une note",
  "GroupActivity.notesMovedOut": {
    "one": "<who>{who}</who> a déplacé {count} note vers <value>{group}</value>",
    "many": "<who>{who}</who> a déplacé {count} notes vers <value>{group}</value>",
    "other": "<who>{who}</who> a déplacé {count} notes vers <value>{group}</value>",
  },
  "GroupActivity.notesMovedOutElsewhere": {
    "one": "<who>{who}</who> a déplacé {count} note vers un autre groupe",
    "many": "<who>{who}</who> a déplacé {count} notes vers un autre groupe",
    "other": "<who>{who}</who> a déplacé {count} notes vers un autre groupe",
  },
  "GroupActivity.notesMovedOutUncounted":
    "<who>{who}</who> a déplacé des notes vers <value>{group}</value>",
  "GroupActivity.notesMovedOutUncountedElsewhere":
    "<who>{who}</who> a déplacé des notes vers un autre groupe",
  "GroupActivity.notesMovedIn": {
    "one": "<who>{who}</who> a déplacé ici {count} note d’un autre groupe",
    "many": "<who>{who}</who> a déplacé ici {count} notes d’un autre groupe",
    "other": "<who>{who}</who> a déplacé ici {count} notes d’un autre groupe",
  },
  "GroupActivity.notesMovedInUncounted":
    "<who>{who}</who> a déplacé ici des notes d’un autre groupe",
  "GroupActivity.fileAdded":
    "<who>{who}</who> a joint le fichier « <value>{name}</value> » à « <value>{title}</value> »",
  "GroupActivity.fileAddedNoNote": "<who>{who}</who> a joint le fichier « <value>{name}</value> »",
  "GroupActivity.fileAddedUnnamed":
    "<who>{who}</who> a joint un fichier à « <value>{title}</value> »",
  "GroupActivity.fileAddedUnnamedNoNote": "<who>{who}</who> a joint un fichier",
  "GroupActivity.fileRemoved":
    "<who>{who}</who> a retiré le fichier « <value>{name}</value> » de « <value>{title}</value> »",
  "GroupActivity.fileRemovedNoNote":
    "<who>{who}</who> a retiré le fichier « <value>{name}</value> »",
  "GroupActivity.fileRemovedUnnamed":
    "<who>{who}</who> a retiré un fichier de « <value>{title}</value> »",
  "GroupActivity.fileRemovedUnnamedNoNote": "<who>{who}</who> a retiré un fichier",
  "GroupActivity.tagCreated": "<who>{who}</who> a ajouté l’étiquette « <value>{name}</value> »",
  "GroupActivity.tagCreatedUnnamed": "<who>{who}</who> a ajouté une étiquette",
  "GroupActivity.tagRenamed":
    "<who>{who}</who> a renommé l’étiquette « <value>{from}</value> » en « <value>{name}</value> »",
  "GroupActivity.tagChanged": "<who>{who}</who> a modifié l’étiquette « <value>{name}</value> »",
  "GroupActivity.tagChangedUnnamed": "<who>{who}</who> a modifié une étiquette",
  "GroupActivity.tagRecoloured":
    "<who>{who}</who> a changé la couleur de l’étiquette « <value>{name}</value> »",
  "GroupActivity.tagDeleted": "<who>{who}</who> a supprimé l’étiquette « <value>{name}</value> »",
  "GroupActivity.tagDeletedUnnamed": "<who>{who}</who> a supprimé une étiquette",
  "GroupActivity.tagDeletedCarried": {
    "one":
      "<who>{who}</who> a supprimé l’étiquette « <value>{name}</value> », utilisée sur {count} note",
    "many":
      "<who>{who}</who> a supprimé l’étiquette « <value>{name}</value> », utilisée sur {count} notes",
    "other":
      "<who>{who}</who> a supprimé l’étiquette « <value>{name}</value> », utilisée sur {count} notes",
  },
  "GroupActivity.tagDeletedUnnamedCarried": {
    "one": "<who>{who}</who> a supprimé une étiquette utilisée sur {count} note",
    "many": "<who>{who}</who> a supprimé une étiquette utilisée sur {count} notes",
    "other": "<who>{who}</who> a supprimé une étiquette utilisée sur {count} notes",
  },
  "GroupActivity.unknown": "<who>{who}</who> a modifié quelque chose dans le groupe",
  "GroupActivity.loadFailed": "Impossible de charger l’activité",
  "GroupActivity.loadMoreFailed": "Impossible de charger plus d’activité",
  "GroupEditor.back": "Retour aux groupes",
  "GroupEditor.newTitle": "Nouveau groupe",
  "GroupEditor.title": "Groupe",
  "GroupEditor.loading": "Chargement du groupe…",
  "GroupEditor.missing": "Ce groupe n’existe pas.",
  "GroupEditor.missingHint": "Il a peut-être été supprimé, ou vous n’en êtes pas membre.",
  "GroupEditor.cancelSubscriptionFirst": "Résiliez d’abord son abonnement",
  "GroupEditor.onlyGroup": "C’est votre seul groupe",
  "GroupEditor.switch": "Passer à ce groupe",
  "GroupEditor.transfer": "Transférer la propriété",
  "GroupEditor.export": "Exporter en JSON",
  "GroupEditor.exportHint": "Le seul fichier réimportable. Les pièces jointes n’y sont pas.",
  "GroupEditor.exportSpreadsheets": "Exporter en feuilles de calcul",
  "GroupEditor.exportSpreadsheetsHint":
    "Un ZIP pour un tableur ou un comptable. Les pièces jointes n’y sont pas.",
  "GroupEditor.exporting": "Préparation…",
  "GroupEditor.offline": "Vous êtes hors ligne",
  "GroupEditor.moveAll": "Déplacer toutes les données…",
  "GroupEditor.leave": "Quitter le groupe",
  "GroupEditor.delete": "Supprimer le groupe",
  "GroupEditor.memberCount": {
    "one": "{count} membre",
    "many": "{count} membres",
    "other": "{count} membres",
  },
  "GroupEditor.memberCountLink": {
    "one": "{count} membre : ouvrir l’onglet Facturation",
    "many": "{count} de membres : ouvrir l’onglet Facturation",
    "other": "{count} membres : ouvrir l’onglet Facturation",
  },
  "GroupEditor.memberCountOfLimit": {
    "one": "{used} sur {count} membre",
    "many": "{used} sur {count} de membres",
    "other": "{used} sur {count} membres",
  },
  "GroupEditor.memberCountOfLimitLink": {
    "one": "{used} sur {count} membre\u00a0: ouvrir l’onglet Facturation",
    "many": "{used} sur {count} de membres\u00a0: ouvrir l’onglet Facturation",
    "other": "{used} sur {count} membres\u00a0: ouvrir l’onglet Facturation",
  },
  "GroupEditor.tabGeneral": "Général",
  "GroupEditor.tabMembers": "Membres",
  "GroupEditor.tabBilling": "Facturation",
  "GroupEditor.tabActivity": "Activité",
  "GroupEditor.tabsLabel": "À propos de {name}",
  "GroupEditor.currentGroup": "votre groupe actuel",
  "GroupEditor.invite": "Inviter",
  "GroupEditor.exportRetry": "Réessayer",
  "GroupEditor.exportFailed":
    "Impossible de préparer le fichier. Rien n’a changé dans votre groupe.",
  "GroupEditor.transferTitle": "Transférer « {name} »",
  "GroupEditor.moveAllTitle": "Déplacer toutes les données de « {name} »",
  "GroupEditor.close": "Fermer",
  "GroupEditor.cancel": "Annuler",
  "GroupEditor.leaveTitle": "Quitter « {name} » ?",
  "GroupEditor.leaveConfirmation":
    "Vous perdrez l’accès immédiatement, sur tous vos appareils. Ce que vous avez écrit reste dans le groupe. Pour revenir, quelqu’un devra vous inviter à nouveau.",
  "GroupEditor.deleteTitle": "Supprimer « {name} » ?",
  "GroupEditor.deleteConfirmation": {
    "one":
      "Il disparaît immédiatement pour tous les membres, avec tout son contenu. Les membres qui l’ont ouvert basculent vers un autre de leurs groupes, et ceux qui n’en ont plus aucun reçoivent un nouveau groupe vide nommé « Personnel ». Vous pouvez le restaurer depuis la page Groupes pendant {count} jour. Ensuite, il est supprimé définitivement avec tout son contenu.",
    "many":
      "Il disparaît immédiatement pour tous les membres, avec tout son contenu. Les membres qui l’ont ouvert basculent vers un autre de leurs groupes, et ceux qui n’en ont plus aucun reçoivent un nouveau groupe vide nommé « Personnel ». Vous pouvez le restaurer depuis la page Groupes pendant {count} jours. Ensuite, il est supprimé définitivement avec tout son contenu.",
    "other":
      "Il disparaît immédiatement pour tous les membres, avec tout son contenu. Les membres qui l’ont ouvert basculent vers un autre de leurs groupes, et ceux qui n’en ont plus aucun reçoivent un nouveau groupe vide nommé « Personnel ». Vous pouvez le restaurer depuis la page Groupes pendant {count} jours. Ensuite, il est supprimé définitivement avec tout son contenu.",
  },
  "GroupEditor.optional": "Facultatif",
  "GroupEditor.offlineCreate":
    "Vous pouvez remplir ce formulaire maintenant, mais il vous faut une connexion pour créer le groupe.",
  "GroupEditor.offlineSave":
    "Vous voyez la copie enregistrée sur cet appareil. Il vous faut une connexion pour enregistrer vos modifications.",
  "GroupEditor.name": "Nom",
  "GroupEditor.description": "Description",
  "GroupEditor.descriptionCount": {
    "one": "{used} sur {count} caractère",
    "many": "{used} sur {count} caractères",
    "other": "{used} sur {count} caractères",
  },
  "GroupEditor.descriptionPlaceholder": "À quoi sert ce groupe ?",
  "GroupEditor.emoji": "Emoji",
  "GroupEditor.emojiHint": "Affiché devant le nom du groupe.",
  "GroupEditor.colour": "Couleur",
  "GroupEditor.colourHint": "Affichée derrière le logo du groupe.",
  "GroupEditor.discard": "Abandonner",
  "GroupEditor.creating": "Création…",
  "GroupEditor.saving": "Enregistrement…",
  "GroupEditor.create": "Créer le groupe",
  "GroupEditor.save": "Enregistrer le groupe",
  "GroupEditor.trialUsed":
    "Les nouveaux groupes démarrent avec le forfait Gratuit. Vous avez déjà utilisé votre essai gratuit : un forfait payant sera donc facturé ici dès le premier jour.",
  "GroupEditor.trial": {
    "one":
      "Les nouveaux groupes démarrent avec le forfait Gratuit. Votre essai gratuit de {count} jour s’applique au premier groupe que vous passez à un forfait payant.",
    "many":
      "Les nouveaux groupes démarrent avec le forfait Gratuit. Votre essai gratuit de {count} jours s’applique au premier groupe que vous passez à un forfait payant.",
    "other":
      "Les nouveaux groupes démarrent avec le forfait Gratuit. Votre essai gratuit de {count} jours s’applique au premier groupe que vous passez à un forfait payant.",
  },
  "GroupEditor.readOnly":
    "Seuls les administrateurs et le propriétaire peuvent modifier les informations de ce groupe.",
  "GroupEditor.timeZoneHint":
    "Les jours et les mois commencent à minuit dans ce fuseau, pour tout le groupe.",
  "GroupEditor.timeZoneInvalid":
    "Nous ne connaissons pas ce fuseau horaire. Choisissez-en un autre dans la liste.",
  "GroupEditor.timeZoneChangedElsewhere":
    "Quelqu’un d’autre l’a changé en {zone} pendant que vous modifiiez. Enregistrez pour garder le vôtre, ou Abandonnez.",
  "GroupEditor.nameRequired": "Saisissez un nom.",
  "GroupEditor.nameInvalid":
    "100 caractères maximum, sans retour à la ligne ni caractère invisible.",
  "GroupEditor.descriptionTooLong": {
    "one": "{count} caractère maximum.",
    "many": "{count} caractères maximum.",
    "other": "{count} caractères maximum.",
  },
  "GroupEditor.emojiInvalid": "Utilisez un seul emoji, comme 🏕️, ou laissez le champ vide.",
  "GroupEditor.createFailed": "Impossible de créer le groupe. Réessayez.",
  "GroupEditor.createOffline":
    "Il vous faut une connexion pour créer un groupe. Réessayez une fois de retour en ligne.",
  "GroupEditor.saveOffline":
    "Il vous faut une connexion pour enregistrer un groupe. Réessayez une fois de retour en ligne.",
  "GroupEditor.created": "Groupe créé",
  "GroupEditor.createdBody": "« {name} » est maintenant votre groupe actuel.",
  "GroupEditor.saved": "Groupe enregistré",
  "GroupEditor.savedBody": "« {name} » enregistré.",
  "GroupEditor.savedBodyUnnamed": "Le groupe est enregistré.",
  "GroupEditor.discardTitle": "Abandonner vos modifications ?",
  "GroupEditor.discardNew": "Vous n’avez pas encore créé ce groupe.",
  "GroupEditor.discardExisting": "Vous n’avez pas enregistré vos modifications de « {name} ».",
  "GroupEditor.discardLeave": "Abandonner les modifications",
  "GroupEditor.discardStay": "Continuer à modifier",
  "GroupEditor.discardExistingUnnamed":
    "Vous n’avez pas enregistré vos modifications de ce groupe.",
  "GroupInvitations.viewersOnly":
    "Avec le forfait de ce groupe, les invitations ne peuvent ajouter que des lecteurs. Passez à un forfait payant pour inviter aussi des éditeurs et des administrateurs.",
  "GroupInvitations.copyNow": "Copiez ce lien maintenant. Vous ne pourrez plus le revoir.",
  "GroupInvitations.copyNowMailed":
    "Copiez ce lien maintenant. Vous ne pourrez plus le revoir. Nous l’avons aussi envoyé par e-mail.",
  "GroupInvitations.copyNowMailFailed":
    "Copiez ce lien maintenant. Vous ne pourrez plus le revoir. L’e-mail n’a pas pu être envoyé : partagez le lien vous-même.",
  "GroupInvitations.copyLink": "Copier le lien d’invitation",
  "GroupInvitations.linkCopied": "Lien copié",
  "GroupInvitations.done": "Terminé",
  "GroupInvitations.formHint":
    "Toute personne disposant du lien peut rejoindre le groupe avec son rôle, jusqu’à ce qu’il expire ou atteigne son nombre d’utilisations. Les invitations en attente ne comptent pas dans la limite de membres du forfait, mais les invitations acceptées, si.",
  "GroupInvitations.role": "Rôle",
  "GroupInvitations.email": "Adresse e-mail (facultatif)",
  "GroupInvitations.emailHint":
    "Seul le compte qui a vérifié cette adresse e-mail peut accepter cette invitation, qui ne laisse entrer qu’une seule personne.",
  "GroupInvitations.sendEmail": "Envoyer le lien à cette adresse",
  "GroupInvitations.days": "Expire après (jours)",
  "GroupInvitations.uses": "Nombre de personnes pouvant rejoindre",
  "GroupInvitations.cancel": "Annuler",
  "GroupInvitations.creating": "Création…",
  "GroupInvitations.create": "Créer l’invitation",
  "GroupInvitations.pending": "Invitations en attente",
  "GroupInvitations.anyone": "Toute personne disposant du lien",
  "GroupInvitations.usage": {
    "one": "utilisée {uses} fois sur {count} · expire le <value>{date}</value>",
    "many": "utilisée {uses} fois sur {count} · expire le <value>{date}</value>",
    "other": "utilisée {uses} fois sur {count} · expire le <value>{date}</value>",
  },
  "GroupInvitations.usageBy": {
    "one":
      "utilisée {uses} fois sur {count} · expire le <value>{date}</value> · par <name>{name}</name>",
    "many":
      "utilisée {uses} fois sur {count} · expire le <value>{date}</value> · par <name>{name}</name>",
    "other":
      "utilisée {uses} fois sur {count} · expire le <value>{date}</value> · par <name>{name}</name>",
  },
  "GroupInvitations.actions": "Actions pour l’invitation de {who}",
  "GroupInvitations.revoke": "Révoquer",
  "GroupInvitations.revokeTitle": "Révoquer cette invitation ?",
  "GroupInvitations.revokeConfirmation":
    "Le lien destiné à <value>{email}</value> cesse de fonctionner immédiatement. Les personnes qui l’ont utilisé pour rejoindre le groupe y restent.",
  "GroupInvitations.revokeConfirmationLink":
    "Ce lien cesse de fonctionner immédiatement. Les personnes qui l’ont utilisé pour rejoindre le groupe y restent.",
  "GroupInvitations.opening": "Ouverture de l’invitation…",
  "GroupInvitations.unusable": "Cette invitation ne peut pas être utilisée",
  "GroupInvitations.toGroups": "Accéder à vos groupes",
  "GroupInvitations.invitedYou": "<name>{name}</name> vous invite à rejoindre",
  "GroupInvitations.invitedYouSomeone": "<name>Quelqu’un</name> vous invite à rejoindre",
  "GroupInvitations.asRole": "en tant que <role>{role}</role> · expire le <value>{date}</value>",
  "GroupInvitations.joining": "Vous rejoignez le groupe…",
  "GroupInvitations.accept": "Accepter l’invitation",
  "GroupInvitations.acceptShort": "Accepter",
  "GroupInvitations.decline": "Refuser",
  "GroupInvitations.forYou": "Invitations pour vous",
  "GroupInvitations.invitedYouAs": "<name>{name}</name> vous invite en tant que {role}",
  "GroupInvitations.invitedYouAsSomeone": "<name>Quelqu’un</name> vous invite en tant que {role}",
  "GroupInvitations.declineNamed": "Refuser l’invitation à {name}",
  "GroupInvitations.acceptNamed": "Accepter l’invitation à {name}",
  "GroupInvitations.verifyEmail": "Vérifier l’adresse e-mail",
  "GroupInvitations.notForYou":
    "Cette invitation a été envoyée à une autre adresse e-mail. Si c’est la vôtre, vérifiez-la d’abord dans votre <link>profil</link>, ou connectez-vous avec le compte qui l’utilise.",
  "GroupInvitations.somethingWrong": "Impossible de traiter l’invitation. Réessayez.",
  "GroupInvitations.unreachable": "Impossible de joindre le serveur. Réessayez.",
  "GroupMembers.unnamed": "Membre sans nom",
  "GroupMembers.title": "Membres",
  "GroupMembers.titleCount": "Membres ({total})",
  "GroupMembers.loading": "Chargement des membres…",
  "GroupMembers.cutOff": {
    "one": "Affichage des {shown} premiers membres sur {count}.",
    "many": "Affichage des {shown} premiers membres sur {count}.",
    "other": "Affichage des {shown} premiers membres sur {count}.",
  },
  "GroupMembers.you": "vous",
  "GroupMembers.guest": "Invité",
  "GroupMembers.waitingForDeletion": "En attente de suppression",
  "GroupMembers.lastSeen": "Dernière visite : <value>{when}</value>",
  "GroupMembers.saving": "Enregistrement…",
  "GroupMembers.actions": "Actions pour {name}",
  "GroupMembers.makeViewer": "Nommer lecteur",
  "GroupMembers.makeEditor": "Nommer éditeur",
  "GroupMembers.makeAdmin": "Nommer administrateur",
  "GroupMembers.makeOwner": "Nommer propriétaire",
  "GroupMembers.remove": "Retirer du groupe",
  "GroupMembers.removeTitle": "Retirer {name} ?",
  "GroupMembers.removeConfirm": "Retirer le membre",
  "GroupMembers.cancel": "Annuler",
  "GroupMembers.removeConfirmation":
    "Cette personne perdra l’accès immédiatement, sur tous ses appareils. Ce qu’elle a écrit reste dans le groupe. Si c’était son seul groupe, elle reçoit un nouveau groupe vide nommé « Personnel ». Si elle possède encore un lien d’invitation, elle peut revenir avec un autre compte : révoquez donc aussi ces liens.",
  "GroupMembers.loadFailed": "Impossible de charger les membres",
  "GroupMembers.roleFailed": "Impossible de modifier le rôle",
  "GroupMembers.removeFailed": "Impossible de retirer le membre",
  "GroupMembers.leaveFailed": "Impossible de quitter le groupe",
  "GroupMoveAll.explanation":
    "Toutes les notes et étiquettes de « <value>{name}</value> » sont déplacées vers le groupe choisi, et les membres de ce groupe-ci ne les voient plus. Les membres de l’autre groupe les voient immédiatement. Chaque note conserve son historique de modifications. En cas d’échec, rien n’est déplacé.",
  "GroupMoveAll.to": "Tout déplacer vers",
  "GroupMoveAll.cancel": "Annuler",
  "GroupMoveAll.moving": "Déplacement…",
  "GroupMoveAll.submit": "Tout déplacer",
  "GroupMoveAll.notes": {
    "one": "{count} note",
    "many": "{count} notes",
    "other": "{count} notes",
  },
  "GroupMoveAll.tags": {
    "one": "{count} étiquette",
    "many": "{count} étiquettes",
    "other": "{count} étiquettes",
  },
  "GroupMoveAll.done":
    "Vous avez déplacé {notes} de « <value>{from}</value> » vers « <value>{to}</value> ». Les notes supprimées restent dans ce groupe et disparaissent avec lui si vous le supprimez.",
  "GroupMoveAll.doneWithTags":
    "Vous avez déplacé {notes} et {tags} de « <value>{from}</value> » vers « <value>{to}</value> ». Les notes supprimées restent dans ce groupe et disparaissent avec lui si vous le supprimez.",
  "GroupMoveAll.doneUnnamed":
    "Vous avez déplacé {notes} de « <value>{from}</value> » vers l’autre groupe. Les notes supprimées restent dans ce groupe et disparaissent avec lui si vous le supprimez.",
  "GroupMoveAll.doneWithTagsUnnamed":
    "Vous avez déplacé {notes} et {tags} de « <value>{from}</value> » vers l’autre groupe. Les notes supprimées restent dans ce groupe et disparaissent avec lui si vous le supprimez.",
  "GroupMoveAll.keep": "Garder le groupe",
  "GroupMoveAll.delete": "Supprimer « {name} »…",
  "GroupMoveAll.failed": "Impossible de déplacer les données",
  "GroupPicker.label": "Groupe : {name}",
  "GroupPicker.choose": "Choisir un groupe",
  "GroupPicker.tip": "{name} · {role}",
  "GroupPicker.menu": "Changer de groupe",
  "GroupPicker.all": "Tous les groupes",
  "GroupPicker.new": "Nouveau groupe",
  "GroupPicker.sheetHeading": "Groupe",
  "GroupTransfer.explanation":
    "Cette personne devient propriétaire et vous devenez administrateur. Seul le propriétaire peut supprimer le groupe, gérer son forfait ou le transférer à nouveau. Avant de pouvoir supprimer votre compte, transférez chaque groupe que vous partagez avec d’autres personnes.",
  "GroupTransfer.subscription":
    "Votre abonnement prend fin à la fin de la période de facturation en cours et le nouveau propriétaire choisit une offre.",
  "GroupTransfer.newOwner": "Nouveau propriétaire",
  "GroupTransfer.typeName": "Saisissez « {name} » pour confirmer",
  "GroupTransfer.password": "Votre mot de passe",
  "GroupTransfer.cancel": "Annuler",
  "GroupTransfer.transferring": "Transfert…",
  "GroupTransfer.transfer": "Transférer la propriété",
  "GroupTransfer.failed": "Impossible de transférer le groupe",
  "GroupTransfer.unreachable": "Impossible de joindre le serveur. Réessayez.",
  "GroupTransfer.tooManyAttempts":
    "Trop de tentatives. Patientez quelques minutes, puis réessayez.",
  "GroupTransfer.somethingWrong": "Impossible de transférer la propriété. Réessayez.",
  "Groups.title": "Groupes",
  "Groups.new": "Nouveau groupe",
  "Groups.import": "Importer un groupe…",
  "Groups.loading": "Chargement des groupes…",
  "Groups.retry": "Réessayer",
  "Groups.empty": "Aucun groupe pour l’instant",
  "Groups.emptyHint":
    "Tout ce que vous mettez dans un groupe est partagé avec les personnes que vous invitez.",
  "Groups.listLabel": "Vos groupes",
  "Groups.deleted": "Groupes supprimés ({count})",
  "Groups.deletedHint": {
    "one":
      "Vous pouvez restaurer un groupe supprimé, avec tout son contenu, pendant {count} jour. Ensuite, il est supprimé définitivement.",
    "many":
      "Vous pouvez restaurer un groupe supprimé, avec tout son contenu, pendant {count} jours. Ensuite, il est supprimé définitivement.",
    "other":
      "Vous pouvez restaurer un groupe supprimé, avec tout son contenu, pendant {count} jours. Ensuite, il est supprimé définitivement.",
  },
  "Groups.restorableUntil": "Restaurable jusqu’au <value>{date}</value>",
  "Groups.restore": "Restaurer",
  "Groups.restoreNamed": "Restaurer {name}",
  "Groups.restoring": "Restauration…",
  "Groups.onlyYou": "Vous seul",
  "Groups.members": {
    "one": "{count} membre",
    "many": "{count} membres",
    "other": "{count} membres",
  },
  "Groups.current": "Actuel",
  "Groups.currentNamed": "{name}, groupe actuel",
  "Groups.roleViewer": "Lecteur",
  "Groups.roleEditor": "Éditeur",
  "Groups.roleAdmin": "Administrateur",
  "Groups.roleOwner": "Propriétaire",
  "Groups.loadFailed": "Impossible de charger vos groupes. Vérifiez votre connexion et réessayez.",
  "Groups.deleteFailed": "Impossible de supprimer le groupe",
  "Groups.restoreFailed": "Impossible de restaurer le groupe",
  "InvitationNew.back": "Retour aux membres",
  "InvitationNew.offline":
    "Il vous faut une connexion pour créer une invitation. Réessayez une fois de retour en ligne.",
  "InvitationNew.offlineTitle": "Vous êtes hors ligne",
  "InvitationNew.copyTitle": "Copiez votre lien d’invitation",
  "InvitationNew.title": "Nouvelle invitation",
  "InvitationNew.notAllowed":
    "Seuls les administrateurs et le propriétaire peuvent inviter des personnes.",
  "InvitationNew.backToGroup": "Retour au groupe",
  "InvitationNew.loading": "Chargement du groupe…",
  "InvitationNew.missing": "Ce groupe n’existe pas.",
  "InvitationNew.missingHint": "Il a peut-être été supprimé, ou vous n’en êtes pas membre.",
  "InvitationNew.backToGroups": "Retour aux groupes",
  "InvitationNew.leaveTitle": "Partir sans copier ?",
  "InvitationNew.leaveMessage": "Vous ne pourrez plus revoir ce lien.",
  "InvitationNew.leave": "Partir",
  "InvitationNew.stay": "Rester",
  "InvitationNew.discardTitle": "Abandonner vos modifications ?",
  "InvitationNew.discardMessage": "Vous n’avez pas encore créé cette invitation.",
  "InvitationNew.discardLeave": "Abandonner les modifications",
  "InvitationNew.discardStay": "Continuer à modifier",
  "NoGroup.loading": "Chargement du groupe…",
  "NoGroup.title": "Ce groupe n’existe pas.",
  "NoGroup.back": "Retour aux groupes",
  "GroupSpreadsheets.readme":
    "Les données du groupe sous forme de feuilles de calcul : un fichier CSV par type d’élément, en UTF-8 avec une ligne d’en-têtes. Les dates et heures sont au format ISO 8601, en UTC. Pour emporter le groupe dans une autre app, téléchargez plutôt le fichier JSON : c’est le seul qui peut être importé.",
  "GroupSpreadsheets.notSpreadsheets":
    "Non disponible en feuille de calcul (présent dans le fichier JSON) :",
  "FirstGroup.name": "Personnel",
} satisfies Catalog
