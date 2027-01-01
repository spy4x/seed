import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "ApiDocsLink.newTab": ", s’ouvre dans un nouvel onglet",
  "ApiTokenNewScreen.title": "Nouveau jeton d’API",
  "ApiTokenNewScreen.copyTitle": "Copiez votre jeton",
  "ApiTokenNewScreen.back": "Retour aux jetons d’API et applications",
  "ApiTokenNewScreen.intro": "Un jeton permet à un script d’utiliser un groupe via l’API.",
  "ApiTokenNewScreen.docs": "Lire la documentation de l’API",
  "ApiTokenNewScreen.loadingGroups": "Chargement de vos groupes…",
  "ApiTokenNewScreen.noGroup":
    "Vous ne faites partie d’aucun groupe pour lequel vous pouvez créer un jeton.",
  "ApiTokenNewScreen.backToProfile": "Retour au profil",
  "ApiTokenNewScreen.offlineTitle": "Vous êtes hors ligne",
  "ApiTokenNewScreen.offline":
    "Il vous faut une connexion pour créer un jeton. Réessayez une fois de retour en ligne.",
  "ApiTokenNewScreen.name": "Nom",
  "ApiTokenNewScreen.nameHint": "Pour distinguer vos jetons, par exemple « Script de sauvegarde ».",
  "ApiTokenNewScreen.nameMissing": "Saisissez un nom.",
  "ApiTokenNewScreen.group": "Groupe",
  "ApiTokenNewScreen.access": "Accès",
  "ApiTokenNewScreen.expiresAfter": "Expire après",
  "ApiTokenNewScreen.days": {
    "one": "{count} jour",
    "many": "{count} jours",
    "other": "{count} jours",
  },
  "ApiTokenNewScreen.never": "Jamais",
  "ApiTokenNewScreen.password": "Votre mot de passe",
  "ApiTokenNewScreen.passwordHint":
    "Un jeton fonctionne sans votre mot de passe : nous vous le demandons donc avant d’en créer un.",
  "ApiTokenNewScreen.passwordMissing": "Saisissez votre mot de passe pour créer un jeton.",
  "ApiTokenNewScreen.createFailed": "Impossible de créer le jeton. Réessayez.",
  "ApiTokenNewScreen.cancel": "Annuler",
  "ApiTokenNewScreen.creating": "Création…",
  "ApiTokenNewScreen.create": "Créer le jeton",
  "ApiTokenNewScreen.copyNow":
    "Copiez ce jeton maintenant et conservez-le en lieu sûr. Vous ne pourrez plus le revoir.",
  "ApiTokenNewScreen.copy": "Copier le jeton",
  "ApiTokenNewScreen.copied": "Jeton copié",
  "ApiTokenNewScreen.sendAs": "Envoyez-le sous la forme <code>{header}</code>.",
  "ApiTokenNewScreen.yourToken": "votre jeton",
  "ApiTokenNewScreen.quickStart": "Voir le guide de démarrage",
  "ApiTokenNewScreen.done": "Terminé",
  "ApiTokenNewView.leaveTitle": "Partir sans copier ?",
  "ApiTokenNewView.leaveMessage": "Vous ne pourrez plus revoir ce jeton.",
  "ApiTokenNewView.leave": "Partir",
  "ApiTokenNewView.stay": "Rester",
  "ApiTokenNewView.discardTitle": "Abandonner vos modifications ?",
  "ApiTokenNewView.discardMessage": "Vous n’avez pas encore créé ce jeton.",
  "ApiTokenNewView.discard": "Abandonner les modifications",
  "ApiTokenNewView.keepEditing": "Continuer à modifier",
  "ApiTokens.failed": "Impossible de charger ou de modifier vos jetons et applications. Réessayez.",
  "ApiTokens.savedCopyTitle": "Copie enregistrée de vos jetons et applications",
  "ApiTokens.savedCopyBody":
    "Impossible de joindre le serveur. Voici la liste enregistrée sur cet appareil : {time}. Ce qui a été ajouté ou révoqué depuis n’y figure pas.",
  "ApiTokens.connectApp": "Associer une application",
  "ApiTokens.new": "Nouveau jeton",
  "ApiTokens.howToUse": "Comment utiliser un jeton",
  "ApiTokens.loading": "Chargement de vos jetons et applications…",
  "ApiTokens.emptyTitle": "Rien n’a encore accès",
  "ApiTokens.emptyText":
    "Créez un jeton pour un script, ou associez une application comme Claude ou Gemini. Chacun fonctionne dans un seul groupe.",
  "ApiTokens.revokeFailed": "Impossible de révoquer « {name} ». {reason}",
  "ApiTokens.stillApproved":
    "L’application a été approuvée plusieurs fois et a encore accès. Révoquez-la dans la liste.",
  "ApiTokens.alreadyEnded": "« {name} » n’a plus accès à rien. Il n’y a plus rien à révoquer.",
  "ApiTokens.revokeNamed": "Révoquer <name>{name}</name>",
  "ApiTokens.appBadge": "Application",
  "ApiTokens.selfNamed": "Se présente sous le nom « <name>{selfName}</name> »",
  "ApiTokens.passwordRevokes":
    "Modifier ou réinitialiser votre mot de passe révoque tous les jetons et applications.",
  "ApiTokens.revokeTitle": "Révoquer « <name>{name}</name> » ?",
  "ApiTokens.revokeMessage":
    "Tout ce qui utilise ce jeton cesse de fonctionner immédiatement. Cette action est irréversible.",
  "ApiTokens.revoke": "Révoquer",
  "ApiTokens.revokeAppTitle": "Révoquer l’accès de « <name>{name}</name> » ?",
  "ApiTokens.revokeAppMessage":
    "Dès maintenant, elle ne peut plus utiliser votre groupe. Ce qu’elle a déjà lu reste chez l’entreprise qui la propose. Pour l’utiliser à nouveau, associez-la de nouveau.",
  "ApiTokens.revokeApp": "Révoquer l’accès",
  "ApiTokens.cancel": "Annuler",
  "ApiTokens.readWrite": "Lecture et écriture",
  "ApiTokens.readOnly": "Lecture seule",
  "ApiTokens.expires": "Expire <date>{date}</date>",
  "ApiTokens.neverExpires": "N’expire jamais",
  "ApiTokens.lastUsed": "Dernière utilisation <when>{when}</when>",
  "ApiTokens.neverUsed": "Jamais utilisé",
  "AppCredentials.title": "Identifiants d’application",
  "AppCredentials.text":
    "Chaque Client ID et Client secret que vous avez créés pour une application.",
  "AppCredentials.redirect": "Vous renvoie vers <host>{redirectHost}</host>",
  "AppCredentials.created": "Créés le <date>{date}</date>",
  "AppCredentials.deleteFailed": "Impossible de supprimer « {name} ». {reason}",
  "AppCredentials.alreadyDeleted": "Les identifiants « {name} » sont déjà supprimés.",
  "AppCredentials.deleteNamed": "Supprimer <name>{name}</name>",
  "AppCredentials.deleteTitle": "Supprimer les identifiants « <name>{name}</name> » ?",
  "AppCredentials.deleteMessage":
    "L’application qui les utilise perd l’accès immédiatement. Cette action est irréversible, mais vous pouvez en créer de nouveaux.",
  "AppCredentials.delete": "Supprimer les identifiants",
  "AppCredentials.cancel": "Annuler",
  "AppCredentials.failed":
    "Impossible de charger ou de supprimer vos identifiants d’application. Réessayez.",
  "AppNewScreen.title": "Associer une application",
  "AppNewScreen.back": "Retour aux jetons d’API et applications",
  "AppNewScreen.intro":
    "Permettez à un assistant IA comme Claude ou Gemini d’utiliser l’un de vos groupes. Vous l’approuvez avant qu’il puisse lire quoi que ce soit.",
  "AppNewScreen.docs": "Comment associer une application",
  "AppNewScreen.noGroupText":
    "Une application fonctionne dans un groupe, et vous n’êtes membre d’aucun.",
  "AppNewScreen.addressTitle": "1. Copiez l’adresse du serveur",
  "AppNewScreen.addressText":
    "Collez-la dans l’application, là où elle demande une adresse de serveur ou une URL.",
  "AppNewScreen.address": "Adresse du serveur",
  "AppNewScreen.copyAddress": "Copier l’adresse",
  "AppNewScreen.addressEnough":
    "Si l’application ne demande rien d’autre, vous avez terminé ici. Elle vous enverra vers une page où vous pourrez l’approuver.",
  "AppNewScreen.credentialsTitle": "2. Créez des identifiants, si l’application en demande",
  "AppNewScreen.credentialsText":
    "Certaines applications, comme Gemini, demandent aussi un Client ID et un Client secret.",
  "AppNewScreen.name": "Nom",
  "AppNewScreen.nameHint": "L’application que vous associez, par exemple « Gemini ».",
  "AppNewScreen.nameMissing": "Saisissez un nom.",
  "AppNewScreen.redirect": "Adresse de redirection",
  "AppNewScreen.redirectHint":
    "L’application l’affiche, souvent sous le nom « Redirect URI ». Copiez-la à l’identique.",
  "AppNewScreen.redirectMissing": "Saisissez l’adresse de redirection affichée par l’application.",
  "AppNewScreen.redirectInvalid": "Saisissez l’adresse complète, commençant par https://.",
  "AppNewScreen.password": "Votre mot de passe",
  "AppNewScreen.passwordHint": "Confirme que c’est bien vous avant la création des identifiants.",
  "AppNewScreen.passwordMissing": "Saisissez votre mot de passe pour créer les identifiants.",
  "AppNewScreen.noPassword":
    "Ce compte n’a pas de mot de passe. Définissez-en d’abord un dans votre profil.",
  "AppNewScreen.cancel": "Annuler",
  "AppNewScreen.create": "Créer les identifiants",
  "AppNewScreen.creating": "Création…",
  "AppNewScreen.limit":
    "Vous pouvez avoir {max} jeux d’identifiants à la fois. Supprimez-en un que vous n’utilisez plus, puis réessayez.",
  "AppNewScreen.createFailed": "Impossible de créer les identifiants. Réessayez.",
  "AppNewScreen.answerLost":
    "Le serveur n’a pas répondu. Les identifiants ont peut-être été créés : vérifiez votre profil avant de réessayer.",
  "AppNewScreen.offline":
    "Il vous faut une connexion pour créer des identifiants. Réessayez une fois de retour en ligne.",
  "AppNewScreen.copyTitle": "Copiez vos identifiants",
  "AppNewScreen.copyNow": "Copiez le Client secret maintenant. Vous ne pourrez plus le revoir.",
  "AppNewScreen.clientId": "Client ID",
  "AppNewScreen.copyId": "Copier le Client ID",
  "AppNewScreen.clientSecret": "Client secret",
  "AppNewScreen.copySecret": "Copier le Client secret",
  "AppNewScreen.copied": "Copié",
  "AppNewScreen.copyFailed": "Impossible de copier. Sélectionnez le texte et copiez-le vous-même.",
  "AppNewScreen.next":
    "Collez les trois dans l’application et associez-la. Elle vous enverra vers une page où vous pourrez l’approuver.",
  "AppNewScreen.lostSecret":
    "Vous perdez le secret plus tard ? Supprimez ces identifiants et créez-en de nouveaux.",
  "AppNewScreen.done": "Terminé",
  "AppNewView.leaveMessage":
    "Vous ne pourrez plus revoir le Client secret. Sans lui, vous devrez supprimer ces identifiants et en créer de nouveaux.",
  "AppNewView.discardMessage": "Vous n’avez pas encore créé ces identifiants.",
} satisfies Catalog
