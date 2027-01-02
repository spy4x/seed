import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "NotificationsScreen.loadFailed": "Impossible de charger les notifications",
  "NotificationsScreen.loadMoreFailed": "Impossible de charger plus de notifications",
  "NotificationsScreen.readFailed": "Impossible de la marquer comme lue",
  "NotificationsScreen.readAllFailed": "Impossible de les marquer comme lues",
  "NotificationsScreen.invitedViewer":
    "Vous êtes invité à rejoindre « <group>{group}</group> » en tant que lecteur.",
  "NotificationsScreen.invitedEditor":
    "Vous êtes invité à rejoindre « <group>{group}</group> » en tant qu’éditeur.",
  "NotificationsScreen.invitedAdmin":
    "Vous êtes invité à rejoindre « <group>{group}</group> » en tant qu’administrateur.",
  "NotificationsScreen.invitedOwner":
    "Vous êtes invité à rejoindre « <group>{group}</group> » en tant que propriétaire.",
  "NotificationsScreen.invitedMember":
    "Vous êtes invité à rejoindre « <group>{group}</group> » en tant que membre.",
  "NotificationsScreen.roleViewer": "Vous êtes maintenant lecteur dans « <group>{group}</group> ».",
  "NotificationsScreen.roleEditor": "Vous êtes maintenant éditeur dans « <group>{group}</group> ».",
  "NotificationsScreen.roleAdmin":
    "Vous êtes maintenant administrateur dans « <group>{group}</group> ».",
  "NotificationsScreen.roleOwner":
    "Vous êtes maintenant propriétaire de « <group>{group}</group> ».",
  "NotificationsScreen.roleMember": "Vous êtes maintenant membre de « <group>{group}</group> ».",
  "NotificationsScreen.invited": "Vous êtes invité à rejoindre « <group>{group}</group> ».",
  "NotificationsScreen.invitedUnnamed": "Vous êtes invité à rejoindre un groupe.",
  "NotificationsScreen.roleChanged": "Votre rôle dans « <group>{group}</group> » a changé.",
  "NotificationsScreen.roleChangedUnnamed": "Votre rôle dans un groupe a changé.",
  "NotificationsScreen.removed": "Vous avez été retiré de « <group>{group}</group> ».",
  "NotificationsScreen.removedUnnamed": "Vous avez été retiré d’un groupe.",
  "NotificationsScreen.owned": "Vous êtes maintenant propriétaire de « <group>{group}</group> ».",
  "NotificationsScreen.ownedUnnamed": "Vous êtes maintenant propriétaire d’un groupe.",
  "NotificationsScreen.reminderFirstNote":
    "Gardez la note que vous venez d’écrire. Pour l’instant, elle n’existe que dans ce navigateur. Ajoutez une méthode de connexion pour l’ouvrir sur n’importe quel appareil.",
  "NotificationsScreen.reminderThirdVisit":
    "Envie de retrouver ce compte sur vos autres appareils ? Pour l’instant, seul ce navigateur peut l’ouvrir. Ajoutez une méthode de connexion pour l’utiliser partout.",
  "NotificationsScreen.reminderInvite":
    "Ajoutez une méthode de connexion pour inviter des personnes : elles voient qui les a invitées. Invitez-les ensuite depuis les paramètres du groupe.",
  "NotificationsScreen.reminderKeep": "Ajoutez une méthode de connexion pour garder votre compte.",
  "NotificationsScreen.exportReady":
    "Vos données sont prêtes. Téléchargez-les depuis votre profil.",
  "NotificationsScreen.exportReadyUntil":
    "Vos données sont prêtes. Téléchargez-les depuis votre profil avant le {date}.",
  "NotificationsScreen.unknown": "Vous avez une nouvelle notification.",
  "NotificationsScreen.title": "Notifications",
  "NotificationsScreen.unread": {
    "one": "{count} non lue",
    "many": "{count} non lues",
    "other": "{count} non lues",
  },
  "NotificationsScreen.readAll": "Tout marquer comme lu",
  "NotificationsScreen.loading": "Chargement…",
  "NotificationsScreen.empty": "Vous êtes à jour.",
  "NotificationsScreen.emptyText":
    "Les invitations et les modifications de vos groupes apparaissent ici.",
  "NotificationsScreen.loadMore": "Afficher plus",
  "NotificationsScreen.unreadMark": "Non lue :",
  "Preferences.example": "Les dates et heures s’affichent ainsi : <value>{date}</value>.",
  "Preferences.conflict":
    "Un autre appareil vient de les modifier. Vous voyez maintenant les valeurs qu’il a enregistrées.",
  "Preferences.language": "Langue",
  "Preferences.changeLanguage": "Changer de langue",
  "Preferences.formats": "Formats",
  "Preferences.formatsHint":
    "L’affichage des dates, des heures et des nombres. Cela ne change pas la langue.",
  "Preferences.formatsPlaceholder": "Rechercher par langue ou par pays",
  "Preferences.formatsEmpty": "Aucun format ne correspond à « {query} ».",
  "Preferences.automatic": "Automatique : {value}",
  "Preferences.automaticSearch": "appareil automatique",
  "Preferences.timeZone": "Fuseau horaire",
  "Preferences.timeZoneHint":
    "Le fuseau horaire choisi s’applique sur tous vos appareils. Automatique utilise celui de chaque appareil.",
  "Preferences.timeZonePlaceholder": "Rechercher par ville",
  "Preferences.timeZoneEmpty":
    "Aucun fuseau horaire ne correspond à « {query} ». Essayez une ville ou un décalage comme GMT+2.",
  "Preferences.clock": "Horloge",
  "Preferences.clockFromFormat": "Selon le format ({clock})",
  "Preferences.clock12": "12 heures",
  "Preferences.clock24": "24 heures",
  "Preferences.firstDay": "Premier jour de la semaine",
  "Preferences.firstDayFromFormat": "Selon le format ({day})",
  "Preferences.deviceZone": "Cet appareil est à l’heure de {city} ({offset}).",
  "Preferences.useZone": "Utiliser l’heure de {city}",
  "Preferences.keepZone": "Garder l’heure de {city}",
  "Preferences.theme": "Thème",
  "Preferences.themeSystem": "Système",
  "Preferences.themeLight": "Clair",
  "Preferences.themeDark": "Sombre",
  "Preferences.themeSystemLight": "Système (clair sur cet appareil)",
  "Preferences.themeSystemDark": "Système (sombre sur cet appareil)",
  "Preferences.failedNetwork":
    "Impossible d’enregistrer votre modification. Vérifiez votre connexion et réessayez.",
  "Preferences.failedOffline":
    "Vous êtes hors ligne : rien n’a été enregistré. Réessayez une fois de retour en ligne.",
  "Preferences.failedInvalid": "Choisissez chaque valeur dans sa liste.",
  "Preferences.updatedElsewhere": "Préférences mises à jour depuis un autre appareil.",
  "Preferences.saved": "Enregistré",
  "ProfileAccount.name": "Nom",
  "ProfileAccount.notSet": "Non renseigné",
  "ProfileAccount.editName": "Modifier<hidden> le nom</hidden>",
  "ProfileAccount.email": "Adresse e-mail",
  "ProfileAccount.addEmail": "Ajouter<hidden> une adresse e-mail</hidden>",
  "ProfileAccount.changeEmail": "Modifier<hidden> l’adresse e-mail</hidden>",
  "ProfileAccount.editTitle": "Modifier le nom",
  "ProfileAccount.firstName": "Prénom",
  "ProfileAccount.lastName": "Nom",
  "ProfileAccount.save": "Enregistrer",
  "ProfileAccount.noneUsername": "Aucune. Vous vous connectez avec votre nom d’utilisateur.",
  "ProfileAccount.none": "Aucune.",
  "ProfileAccount.noneProvider": "Aucune. {provider} n’a pas partagé d’adresse e-mail vérifiée.",
  "ProfileAccount.loadingEmail": "Chargement de votre adresse e-mail",
  "ProfileAccount.pendingEmail": "La nouvelle adresse <email>{email}</email> attend son code.",
  "ProfileExport.asking": "Demande en cours…",
  "ProfileExport.never":
    "Un fichier ZIP contenant les données de votre compte aux formats JSON et CSV, dont votre profil, vos groupes et vos notes. Cela prend quelques minutes, et nous vous enverrons un e-mail quand il sera prêt.",
  "ProfileExport.neverPlain":
    "Un fichier ZIP contenant les données de votre compte aux formats JSON et CSV, dont votre profil et vos groupes. Cela prend quelques minutes, et nous vous enverrons un e-mail quand il sera prêt.",
  "ProfileExport.download": "Télécharger mes données",
  "ProfileExport.preparing":
    "Préparation de votre fichier. Nous vous enverrons un e-mail et une notification quand il sera prêt.",
  "ProfileExport.ready":
    "<hidden>Votre fichier est prêt. </hidden>Prêt : {size}, jusqu’au <day></day>.",
  "ProfileExport.changed":
    "Vous avez modifié quelque chose depuis ? <button>Préparer un nouveau fichier.</button>",
  "ProfileExport.downloadZip": "Télécharger le ZIP",
  "ProfileExport.expired": "Votre dernier fichier a expiré le <day></day>.",
  "ProfileExport.prepareNew": "Préparer un nouveau fichier",
  "ProfileExport.failed": "Impossible de préparer votre fichier. Réessayez.",
  "ProfileExport.label": "Vos données",
  "ProfileExport.network":
    "Impossible de demander votre fichier. Vérifiez votre connexion et réessayez.",
  "ProfileExport.tooSoonToday":
    "Vous pouvez demander un fichier par jour. Réessayez aujourd’hui après {time}.",
  "ProfileExport.tooSoonTomorrow":
    "Vous pouvez demander un fichier par jour. Réessayez demain après {time}.",
  "DigestUnsubscribe.title": "Arrêter le résumé hebdomadaire",
  "DigestUnsubscribe.question": "Ne plus recevoir le résumé hebdomadaire par e-mail ?",
  "DigestUnsubscribe.submit": "Arrêter le résumé",
  "DigestUnsubscribe.unsubscribing": "Un instant…",
  "DigestUnsubscribe.unavailable":
    "Impossible d’arrêter le résumé pour le moment. Réessayez plus tard.",
  "DigestUnsubscribe.doneTitle": "Le résumé est arrêté",
  "DigestUnsubscribe.doneText": "Vous ne recevrez plus le résumé hebdomadaire par e-mail.",
  "DigestUnsubscribe.settings": "Réglages des notifications",
  "DigestUnsubscribe.invalidTitle": "Ce lien ne fonctionne pas",
  "DigestUnsubscribe.invalidText":
    "Le lien est incomplet ou ne fonctionne plus. Ouvrez le lien du dernier résumé reçu par e-mail.",
  "ProfileNotifications.emptyTitle": "Aucun appareil pour l’instant",
  "ProfileNotifications.emptyText": "Ajoutez ce navigateur pour y recevoir des notifications.",
  "ProfileNotifications.unknownDevice": "Appareil inconnu",
  "ProfileNotifications.thisDevice": "Cet appareil",
  "ProfileNotifications.added": "Ajouté {date}",
  "ProfileNotifications.remove": "Retirer<hidden> {device}, ajouté {date}</hidden>",
  "ProfileNotifications.working": "En cours…",
  "ProfileNotifications.add": "Ajouter cet appareil",
  "ProfileNotifications.unsupported":
    "Ce navigateur ou cette application ne peut pas recevoir de notifications push.",
  "ProfileWeeklyDigest.title": "Résumé hebdomadaire",
  "ProfileWeeklyDigest.on": "Résumé hebdomadaire par e-mail",
  "ProfileWeeklyDigest.onHint":
    "Ce que les autres ont modifié dans vos groupes, une fois par semaine.",
  "ProfileWeeklyDigest.weekday": "Jour",
  "ProfileWeeklyDigest.hour": "Heure",
  "ProfileWeeklyDigest.save": "Enregistrer",
  "ProfileWeeklyDigest.next": "Prochain résumé : {date}",
  "ProfileWeeklyDigest.loadFailed":
    "Impossible de lire votre réglage du résumé pour le moment. Réessayez plus tard.",
  "ProfileWeeklyDigest.saveFailed":
    "Impossible d’enregistrer votre réglage du résumé pour le moment. Réessayez plus tard.",
  "ProfilePicture.network":
    "Impossible d’importer votre photo. Vérifiez votre connexion et réessayez.",
  "ProfilePicture.offline":
    "Vous êtes hors ligne. Importez votre photo une fois de retour en ligne.",
  "ProfilePicture.removeFailed":
    "Impossible de retirer votre photo. Vérifiez votre connexion et réessayez.",
  "ProfilePicture.type":
    "{name} n’est pas une image JPEG, PNG, WebP ou HEIC. Choisissez l’un de ces formats.",
  "ProfilePicture.size": "{name} pèse {size}. Choisissez une image de {max} maximum.",
  "ProfilePicture.content":
    "{name} n’est pas vraiment une image : nous ne l’avons donc pas utilisée. Choisissez un autre fichier.",
  "ProfilePicture.pending": "Attendez la fin des importations en cours, puis réessayez.",
  "ProfilePicture.budget":
    "Vous avez atteint la limite d’importations par heure. Réessayez plus tard.",
  "ProfilePicture.saved": "Photo de profil enregistrée.",
  "ProfilePicture.removed": "Photo de profil retirée.",
  "ProfilePicture.preparing": "Préparation de votre photo…",
  "ProfilePicture.refused": "Impossible d’utiliser cette photo. Choisissez-en une autre.",
  "ProfilePicture.label": "Photo de profil",
  "ProfilePicture.rule": "JPEG, PNG, WebP ou HEIC, jusqu’à {max}.",
  "ProfilePicture.changeHidden": "Changer<hidden> de photo de profil</hidden>",
  "ProfilePicture.uploadHidden": "Importer<hidden> une photo de profil</hidden>",
  "ProfilePicture.uploading": "Importation…",
  "ProfilePicture.removeHidden": "Retirer<hidden> la photo de profil</hidden>",
  "ProfilePicture.removeTitle": "Retirer votre photo de profil ?",
  "ProfilePicture.removeText":
    "Vos initiales s’affichent à la place, ici et dans tous vos groupes.",
  "ProfilePicture.removeButton": "Retirer la photo",
  "ProfileScreen.profileFailed":
    "Impossible d’enregistrer votre nom. Vérifiez votre connexion et réessayez.",
  "ProfileScreen.passwordFailed":
    "Impossible de changer votre mot de passe. Vérifiez votre connexion et réessayez.",
  "ProfileScreen.passwordSetFailed":
    "Impossible de définir votre mot de passe. Vérifiez votre connexion et réessayez.",
  "ProfileScreen.totpFinishFailed":
    "Impossible d’activer la double authentification. Vérifiez le code dans votre application et réessayez.",
  "ProfileScreen.totpDisableFailed":
    "Impossible de désactiver la double authentification. Vérifiez votre connexion et réessayez.",
  "ProfileScreen.pushFailed":
    "Impossible d’ajouter cet appareil. Autorisez les notifications pour ce site dans votre navigateur, puis réessayez.",
  "ProfileScreen.pushRemoveFailed":
    "Impossible de retirer cet appareil. Vérifiez votre connexion et réessayez.",
  "ProfileScreen.pushUnavailable":
    "Impossible d’ajouter cet appareil pour le moment. Réessayez plus tard.",
  "ProfileScreen.account": "Compte",
  "ProfileScreen.accountText":
    "Votre photo, votre nom, votre adresse e-mail et une copie de vos données.",
  "ProfileScreen.security": "Connexion et sécurité",
  "ProfileScreen.securityText": "Comment vous vous connectez, et où votre compte est connecté.",
  "ProfileScreen.region": "Langue et région",
  "ProfileScreen.regionText": "Votre langue, et l’affichage des dates, des heures et des nombres.",
  "ProfileScreen.appearance": "Apparence",
  "ProfileScreen.appearanceText": "L’apparence de l’application sur cet appareil.",
  "ProfileScreen.notifications": "Notifications",
  "ProfileScreen.notificationsText":
    "Où vous prévenir quand quelque chose change dans vos groupes.",
  "ProfileScreen.apiTokens": "Jetons d’API et applications",
  "ProfileScreen.apiTokensText":
    "Permettez à un script, à un assistant IA ou à un autre service d’utiliser l’un de vos groupes sans votre mot de passe.",
  "ProfileScreen.dangerZone": "Supprimer le compte",
  "ProfileScreen.dangerZoneText": "Supprimez votre compte et tout ce que vous seul pouvez voir.",
  "ProfileScreen.codeTitle": "Saisissez votre code à usage unique",
  "ProfileScreen.codeText":
    "Saisissez le code de votre application d’authentification pour ouvrir votre profil.",
  "ProfileScreen.signInTitle": "Connectez-vous pour voir votre profil",
  "ProfileScreen.signInText":
    "Connectez-vous pour voir votre nom, votre mot de passe et vos appareils.",
  "ProfileScreen.createAccount": "Créer un compte",
  "ProfileScreen.twoFactorOn": "Double authentification activée",
  "ProfileScreen.twoFactorOff": "Double authentification désactivée",
  "ProfileScreen.title": "Profil",
  "ProfileScreen.noName": "Sans nom",
  "ProfileScreen.push": "Notifications push",
  "ProfileScreen.pushText":
    "Recevez des notifications sur vos navigateurs et vos téléphones, même quand l’application est fermée.",
  "ProfileScreen.passkeys": {
    "one": "une clé d’accès",
    "many": "des clés d’accès",
    "other": "des clés d’accès",
  },
  "ProfileSecurity.setPasswordHidden": "Définir<hidden> un mot de passe</hidden>",
  "ProfileSecurity.changePasswordHidden": "Changer<hidden> de mot de passe</hidden>",
  "ProfileSecurity.noPassword": "Aucun. Vous vous connectez avec {names}.",
  "ProfileSecurity.passwordAsked": "Demandé lorsque vous vous connectez sur un nouvel appareil.",
  "ProfileSecurity.twoFactor": "Double authentification",
  "ProfileSecurity.saveCodes": "Enregistrez vos codes de récupération",
  "ProfileSecurity.codesHint":
    "Si vous perdez l’accès à votre application d’authentification, utilisez l’un de ces codes pour vous connecter. Chaque code ne fonctionne qu’une fois. Conservez-les en lieu sûr. Ils ne s’afficheront plus.",
  "ProfileSecurity.downloadCodes": "Télécharger les codes",
  "ProfileSecurity.savedCodes": "J’ai enregistré mes codes",
  "ProfileSecurity.twoFactorText":
    "La connexion demande aussi un code d’une application d’authentification : un mot de passe divulgué ne suffit donc pas.",
  "ProfileSecurity.app": "Application d’authentification",
  "ProfileSecurity.on": "Activée",
  "ProfileSecurity.onText": "La connexion demande un code, sauf si vous utilisez une clé d’accès.",
  "ProfileSecurity.off": "Désactivée",
  "ProfileSecurity.turnOffHidden": "Désactiver<hidden> la double authentification</hidden>",
  "ProfileSecurity.turnOnHidden": "Activer<hidden> la double authentification</hidden>",
  "ProfileSecurity.setTitle": "Définir un mot de passe",
  "ProfileSecurity.changeTitle": "Changer de mot de passe",
  "ProfileSecurity.setText":
    "Ajoutez un mot de passe pour pouvoir aussi vous connecter avec votre adresse e-mail.",
  "ProfileSecurity.setNeedsEmail":
    "Vous vous connectez avec un mot de passe et votre adresse e-mail, et ce compte n’a pas encore d’adresse e-mail. Ajoutez-en d’abord une, puis revenez ici pour définir un mot de passe.",
  "ProfileSecurity.setNeedsCode":
    "Vous vous connectez avec un mot de passe et votre adresse e-mail. Vérifiez d’abord <email>{email}</email> avec le code que nous y avons envoyé, puis revenez ici pour définir un mot de passe.",
  "ProfileSecurity.addEmail": "Ajouter une adresse e-mail",
  "ProfileSecurity.codeFromAuthenticator": "Code de votre application d’authentification",
  "ProfileSecurity.updating": "Mise à jour…",
  "ProfileSecurity.setButton": "Définir le mot de passe",
  "ProfileSecurity.turnOnTitle": "Activer la double authentification",
  "ProfileSecurity.turnOnText":
    "Une fois activée, la connexion demande aussi un code de votre application d’authentification, et vos autres appareils sont déconnectés.",
  "ProfileSecurity.turnOnPassword":
    "Une fois activée, la connexion demande aussi un code de votre application d’authentification, et vos autres appareils sont déconnectés. Saisissez votre mot de passe pour confirmer qu’il s’agit bien de vous.",
  "ProfileSecurity.preparing": "Préparation…",
  "ProfileSecurity.scan":
    "Scannez le code avec votre application d’authentification, puis saisissez les six chiffres qu’elle affiche.",
  "ProfileSecurity.qr": "QR code pour votre application d’authentification",
  "ProfileSecurity.key": "Impossible de le scanner ? Saisissez cette clé : <key>{key}</key>",
  "ProfileSecurity.codeFromApp": "Code de votre application",
  "ProfileSecurity.turningOn": "Activation…",
  "ProfileSecurity.turnOn": "Activer",
  "ProfileSecurity.turnOffTitle": "Désactiver la double authentification ?",
  "ProfileSecurity.usePasskey": "Utiliser ma connexion récente par clé d’accès",
  "ProfileSecurity.turnOffWarning": "La connexion ne demandera plus de code.",
  "ProfileSecurity.passkeyRetry":
    "Si votre dernière connexion remonte à plus de cinq minutes ou si vous avez utilisé une autre méthode, reconnectez-vous avec votre clé d’accès. Revenez ensuite ici et réessayez dans les cinq minutes.",
  "ProfileSecurity.turnOffCode":
    "La connexion ne demandera plus de code. Saisissez un code de votre application d’authentification pour confirmer qu’il s’agit bien de vous. Vous pourrez réactiver la double authentification à tout moment.",
  "ProfileSecurity.turnOffPassword":
    "La connexion ne demandera plus que votre mot de passe. Saisissez votre mot de passe pour confirmer qu’il s’agit bien de vous. Vous pourrez réactiver la double authentification à tout moment.",
  "ProfileSecurity.turningOff": "Désactivation…",
  "ProfileSecurity.turnOff": "Désactiver",
  "ProfileTelegram.title": "Telegram",
  "ProfileTelegram.statusFailed":
    "Impossible de charger votre association Telegram. Vérifiez votre connexion et réessayez.",
  "ProfileTelegram.codeFailed":
    "Impossible de créer un code d’association. Vérifiez votre connexion et réessayez.",
  "ProfileTelegram.unlinkFailed":
    "Impossible de dissocier Telegram. Vérifiez votre connexion et réessayez.",
  "ProfileTelegram.theBot": "le bot",
  "ProfileTelegram.description":
    "Recevez vos notifications dans une conversation avec {bot}, et utilisez-y ses commandes.",
  "ProfileTelegram.chat": "Conversation",
  "ProfileTelegram.linked": "Associé le <day></day>",
  "ProfileTelegram.notLinked": "Non associé",
  "ProfileTelegram.unlinkHidden": "Dissocier<hidden> Telegram</hidden>",
  "ProfileTelegram.link": "Associer Telegram",
  "ProfileTelegram.unlinkTitle": "Dissocier Telegram ?",
  "ProfileTelegram.unlinkText":
    "Les notifications ne seront plus envoyées sur Telegram, et {bot} ne pourra plus agir en votre nom. Pour l’associer à nouveau, il vous faudra un nouveau code.",
  "ProfileTelegram.open":
    "Ouvrez la conversation avec <strong>{bot}</strong> et appuyez sur Démarrer, puis sur {button}. Cette fenêtre se ferme dès que votre compte est associé.",
  "ProfileTelegram.openButton": "Ouvrir Telegram",
  "ProfileTelegram.elsewhere": "Telegram sur un autre appareil ? Envoyez ce message à {bot} :",
  "ProfileTelegram.message": "Message à envoyer",
  "ProfileTelegram.copy": "Copier le message",
  "ProfileTelegram.copied": "Message copié",
  "ProfileTelegram.waiting": {
    "one": "En attente de Telegram… Le code fonctionne une seule fois, pendant {count} minute.",
    "many": "En attente de Telegram… Le code fonctionne une seule fois, pendant {count} minutes.",
    "other": "En attente de Telegram… Le code fonctionne une seule fois, pendant {count} minutes.",
  },
  "ProfileView.codeMissing": "Saisissez le code de votre application d’authentification",
  "ProfileView.nameInvalid":
    "De 1 à {max} caractères sur une seule ligne, sans caractère invisible.",
  "ProfileView.telegramLinked": "Telegram associé",
  "ProfileView.telegramLinkedBody": "Vos notifications arrivent désormais sur Telegram.",
  "ProfileView.switched": "Connecté à votre compte",
  "ProfileView.switchedMoved": {
    "one": "{count} groupe déplacé depuis votre compte invité.",
    "many": "{count} groupes déplacés depuis votre compte invité.",
    "other": "{count} groupes déplacés depuis votre compte invité.",
  },
  "ProfileView.switchedDeleted": "Votre compte invité a été supprimé.",
  "ProfileView.methodLinked": "Méthode de connexion associée",
  "ProfileView.methodAlreadyLinked": "Méthode de connexion déjà associée",
  "ProfileView.methodNotLinked": "Méthode de connexion non associée",
  "ProfileView.unlinked": "{method} dissocié",
  "ProfileView.methodUnlinked": "Méthode de connexion dissociée",
  "ProfileView.unlinkedBody":
    "Les appareils qui l’utilisaient pour se connecter ont été déconnectés.",
  "ProfileView.signedOut": "Déconnecté",
  "ProfileView.deviceSignedOut": "Cet appareil a été déconnecté.",
  "ProfileView.othersSignedOut": "Tous les autres appareils ont été déconnectés.",
  "ProfileView.profileSaved": "Profil enregistré",
  "ProfileView.profileSavedBody": "Votre profil a été mis à jour.",
  "ProfileView.passwordChanged": "Mot de passe modifié",
  "ProfileView.tokensRevoked": {
    "one": "{count} jeton d’API ou application a été révoqué.",
    "many": "Vos {count} jetons d’API et applications ont été révoqués.",
    "other": "Vos {count} jetons d’API et applications ont été révoqués.",
  },
  "ProfileView.usePassword": "Utilisez le nouveau mot de passe lors de votre prochaine connexion.",
  "ProfileView.passwordSet": "Mot de passe défini",
  "ProfileView.passwordSetBody":
    "Vous pouvez désormais aussi vous connecter avec votre adresse e-mail et ce mot de passe.",
  "ProfileView.accountDeleted": "Compte supprimé",
  "ProfileView.accountDeletedBody":
    "Il sera supprimé définitivement le {day}. Connectez-vous avant cette date pour le conserver.",
  "ProfileView.guestDeleted": "Compte invité supprimé",
  "ProfileView.guestDeletedBody": "Tout son contenu a disparu.",
  "ProfileView.emailVerified": "Adresse e-mail vérifiée",
  "ProfileView.emailVerifiedBody": "Votre adresse e-mail est vérifiée.",
  "ProfileView.tokenRevoked": "Jeton révoqué",
  "ProfileView.tokenRevokedBody": "« {name} » ne fonctionne plus.",
  "ProfileView.appRevoked": "Accès révoqué",
  "ProfileView.appRevokedBody": "{app} ne peut plus utiliser votre groupe.",
  "ProfileView.credentialsDeleted": "Identifiants supprimés",
  "ProfileView.credentialsDeletedBody": "« {name} » ne peut plus se connecter.",
  "TelegramNotification.open": "Ouvrir",
  "TelegramBot.linkButton": "Associer",
  "TelegramBot.confirmNameAddress":
    "Associer ce compte Telegram au compte de {name} sur {app} ({address}) ? Appuyez sur « {button} » uniquement s’il s’agit de votre propre compte. Si vous n’avez rien demandé, ignorez ce message.",
  "TelegramBot.confirmName":
    "Associer ce compte Telegram au compte de {name} sur {app} ? Appuyez sur « {button} » uniquement s’il s’agit de votre propre compte. Si vous n’avez rien demandé, ignorez ce message.",
  "TelegramBot.confirmAddress":
    "Associer ce compte Telegram à un compte sur {app} ({address}) ? Appuyez sur « {button} » uniquement s’il s’agit de votre propre compte. Si vous n’avez rien demandé, ignorez ce message.",
  "TelegramBot.confirmAnonymous":
    "Associer ce compte Telegram à un compte sur {app} sans nom ni adresse e-mail ? Appuyez sur « {button} » uniquement s’il s’agit de votre propre compte. Si vous n’avez rien demandé, ignorez ce message.",
  "TelegramBot.linked":
    "C’est fait : cette conversation est associée à votre compte. Vos notifications arrivent désormais ici. Envoyez /help pour voir ce que je sais faire.",
  "TelegramBot.already": "Ce compte Telegram est déjà associé à votre compte.",
  "TelegramBot.taken":
    "Ce compte Telegram est associé à un autre compte. Envoyez d’abord /unlink, puis renvoyez le code.",
  "TelegramBot.invalid": {
    "one":
      "Ce code ne fonctionne pas. Il contient peut-être une faute de frappe, a déjà été utilisé ou date de plus de {count} minute. Créez-en un nouveau dans l’application.",
    "many":
      "Ce code ne fonctionne pas. Il contient peut-être une faute de frappe, a déjà été utilisé ou date de plus de {count} minutes. Créez-en un nouveau dans l’application.",
    "other":
      "Ce code ne fonctionne pas. Il contient peut-être une faute de frappe, a déjà été utilisé ou date de plus de {count} minutes. Créez-en un nouveau dans l’application.",
  },
  "TelegramBot.stale": {
    "one":
      "Ce bouton ne fonctionne plus : il a déjà été utilisé, un plus récent l’a remplacé, il date de plus de {count} minute, le mot de passe du compte a été réinitialisé ou modifié, ou le compte a été supprimé ou bloqué. Pour associer cette conversation, créez un nouveau code dans l’application.",
    "many":
      "Ce bouton ne fonctionne plus : il a déjà été utilisé, un plus récent l’a remplacé, il date de plus de {count} minutes, le mot de passe du compte a été réinitialisé ou modifié, ou le compte a été supprimé ou bloqué. Pour associer cette conversation, créez un nouveau code dans l’application.",
    "other":
      "Ce bouton ne fonctionne plus : il a déjà été utilisé, un plus récent l’a remplacé, il date de plus de {count} minutes, le mot de passe du compte a été réinitialisé ou modifié, ou le compte a été supprimé ou bloqué. Pour associer cette conversation, créez un nouveau code dans l’application.",
  },
  "TelegramBot.privateOnly": "Envoyez-moi cela dans une conversation privée.",
  "TelegramBot.codeSpent":
    "Ce code a été envoyé là où d’autres peuvent le lire : il ne fonctionne donc plus. Créez-en un nouveau dans l’application et envoyez-le-moi dans une conversation privée.",
  "TelegramBot.unlinked":
    "Dissocié. Cette conversation ne recevra plus de notifications de votre compte.",
  "TelegramBot.notLinked": "Ce compte Telegram n’est associé à aucun compte.",
  "TelegramBot.howToLink":
    "Pour associer votre compte, ouvrez {url}, choisissez « {action} » et envoyez-moi le code affiché.",
  "TelegramBot.hello":
    "Bonjour ! Votre compte est associé. Envoyez /help pour voir ce que je sais faire.",
  "TelegramBot.helloName":
    "Bonjour {name} ! Votre compte est associé. Envoyez /help pour voir ce que je sais faire.",
  "AccountDelete.members": "D’autres personnes l’utilisent encore. Transférez-le ou retirez-les.",
  "AccountDelete.subscription": "Il a encore un forfait payant. Résiliez d’abord le forfait.",
  "AccountDelete.planEnding":
    "Son forfait est résilié mais reste actif jusqu’au {day}. Attendez qu’il prenne fin.",
  "AccountDelete.planEndingPeriod":
    "Son forfait est résilié mais reste actif jusqu’à la fin de la période. Attendez qu’il prenne fin.",
  "AccountDelete.title": "Supprimer mon compte",
  "AccountDelete.summary": {
    "one":
      "Votre compte et les groupes que vous êtes seul à utiliser sont supprimés définitivement {count} jour après votre demande. Connectez-vous avant pour les conserver.",
    "many":
      "Votre compte et les groupes que vous êtes seul à utiliser sont supprimés définitivement {count} jours après votre demande. Connectez-vous avant pour les conserver.",
    "other":
      "Votre compte et les groupes que vous êtes seul à utiliser sont supprimés définitivement {count} jours après votre demande. Connectez-vous avant pour les conserver.",
  },
  "AccountDelete.copyFirst":
    "Vous voulez d’abord une copie ? <link>Téléchargez vos données</link>.",
  "AccountDelete.deleteHidden": "Supprimer<hidden> mon compte</hidden>",
  "AccountDelete.checking": "Vérification de votre compte…",
  "AccountDelete.explain": {
    "one":
      "Vous serez déconnecté immédiatement sur tous vos appareils. Votre compte et les groupes que vous êtes seul à utiliser seront supprimés définitivement dans {count} jour. Connectez-vous avant pour restaurer votre compte. Les notes que vous avez écrites dans les groupes d’autres personnes y restent, attribuées à « Utilisateur supprimé ».",
    "many":
      "Vous serez déconnecté immédiatement sur tous vos appareils. Votre compte et les groupes que vous êtes seul à utiliser seront supprimés définitivement dans {count} jours. Connectez-vous avant pour restaurer votre compte. Les notes que vous avez écrites dans les groupes d’autres personnes y restent, attribuées à « Utilisateur supprimé ».",
    "other":
      "Vous serez déconnecté immédiatement sur tous vos appareils. Votre compte et les groupes que vous êtes seul à utiliser seront supprimés définitivement dans {count} jours. Connectez-vous avant pour restaurer votre compte. Les notes que vous avez écrites dans les groupes d’autres personnes y restent, attribuées à « Utilisateur supprimé ».",
  },
  "AccountDelete.deleting": "Suppression…",
  "AccountDelete.blocked": "Avant de supprimer votre compte, réglez chaque point ci-dessous.",
  "AccountDelete.personalPlan": "Votre forfait personnel",
  "AccountDelete.personalSubscription": "Résiliez d’abord votre forfait personnel.",
  "AccountDelete.personalEnding":
    "Votre forfait est résilié mais reste actif jusqu’au {day}. Attendez qu’il prenne fin.",
  "AccountDelete.personalEndingPeriod":
    "Votre forfait est résilié. Attendez la fin de la période payée.",
} satisfies Catalog
