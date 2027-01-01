import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "Cette connexion n’a pas fonctionné. Réessayez.",
  "OAuthNotice.linked": "Associé. Vous pouvez maintenant l’utiliser pour vous connecter.",
  "OAuthNotice.linkExists":
    "Déjà associé. Vous pouvez l’utiliser pour vous connecter, comme avant.",
  "OAuthNotice.linkTaken": "Non associé : ce compte est déjà associé à un autre compte ici.",
  "OAuthNotice.busy": "Trop de tentatives. Patientez une minute, puis réessayez.",
  "OAuthNotice.kept":
    "Méthode de connexion ajoutée. Vous pouvez maintenant l’utiliser sur n’importe quel appareil.",
  "OAuthNotice.guestTaken": "Cette méthode de connexion appartient à un autre compte.",
  "PasswordResetScreen.forgotFailed": "Impossible d’envoyer le code",
  "PasswordResetScreen.resetFailed": "Impossible de changer le mot de passe",
  "PasswordResetScreen.sentTitle": "Saisissez le code de réinitialisation",
  "PasswordResetScreen.sent":
    "Si un compte utilise <email>{email}</email>, nous avons envoyé un code à cette adresse.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Saisissez l’adresse e-mail utilisée lors de votre inscription. Nous vous enverrons un code pour choisir un nouveau mot de passe. Il reste valable {count} minute.",
    "many":
      "Saisissez l’adresse e-mail utilisée lors de votre inscription. Nous vous enverrons un code pour choisir un nouveau mot de passe. Il reste valable {count} minutes.",
    "other":
      "Saisissez l’adresse e-mail utilisée lors de votre inscription. Nous vous enverrons un code pour choisir un nouveau mot de passe. Il reste valable {count} minutes.",
  },
  "PasswordResetScreen.remembered": "Vous vous en souvenez ? <link>Retour à la connexion</link>",
  "PasswordResetScreen.send": "Envoyer un code",
  "PasswordResetScreen.doneTitle": "Mot de passe modifié",
  "PasswordResetScreen.done":
    "Vous avez été déconnecté partout. Connectez-vous avec votre nouveau mot de passe.",
  "PasswordResetScreen.signIn": "Se connecter",
  "PasswordResetScreen.chooseTitle": "Choisissez un nouveau mot de passe",
  "PasswordResetScreen.choose":
    "Pour <email>{email}</email>. L’enregistrer vous déconnecte sur tous vos appareils.",
  "PasswordResetScreen.expired": "Délai dépassé ? <link>Demandez un nouveau code</link>",
  "PasswordResetScreen.tookTooLong": "Le délai est dépassé. Demandez un nouveau code.",
  "PasswordResetScreen.newPassword": "Nouveau mot de passe",
  "PasswordResetScreen.newPasswordHint": "De {min} à {max} caractères.",
  "PasswordResetScreen.saving": "Enregistrement…",
  "PasswordResetScreen.save": "Enregistrer le mot de passe",
  "ProviderProof.passkey": "une clé d’accès",
  "ProviderProof.link": "un code par e-mail",
  "ProviderProof.fresh":
    "Vous vous êtes connecté avec {methods} il y a un instant : vous n’avez donc pas besoin de mot de passe.",
  "ProviderProof.needed": {
    "one":
      "Ce compte n’a pas de mot de passe pour confirmer cette action. Reconnectez-vous avec {methods}, puis revenez ici dans un délai de {count} minute.",
    "many":
      "Ce compte n’a pas de mot de passe pour confirmer cette action. Reconnectez-vous avec {methods}, puis revenez ici dans un délai de {count} minutes.",
    "other":
      "Ce compte n’a pas de mot de passe pour confirmer cette action. Reconnectez-vous avec {methods}, puis revenez ici dans un délai de {count} minutes.",
  },
  "ProviderProof.passkeyAgain": "Se reconnecter avec une clé d’accès",
  "ProviderProof.providerAgain": "Se reconnecter avec {provider}",
  "SignInCodeScreen.sendFailed": "Impossible d’envoyer le code. Réessayez dans un instant.",
  "SignInCodeScreen.title": "Se connecter avec un code par e-mail",
  "SignInCodeScreen.description":
    "Nous vous envoyons par e-mail un code à saisir ici. Pas encore de compte avec cette adresse ? Le code en crée un.",
  "SignInCodeScreen.ratherPassword":
    "Vous préférez un mot de passe ? <link>Retour à la connexion</link>",
  "SignInCodeScreen.submit": "Recevoir un code",
  "SignInCodeScreen.confirmTitle": "Confirmez votre identité",
  "SignInCodeScreen.confirmDescription":
    "Nous allons envoyer un code à <email>{email}</email>. Saisissez-le à l’étape suivante pour confirmer votre identité.",
  "CodeStep.sent": "Nous avons envoyé un code à <email>{email}</email>.",
  "CodeStep.invalid":
    "Un code se compose de 8 lettres, chiffres, - ou _. Vérifiez-le et réessayez.",
  "SignInCodeScreen.guest":
    "Vous utilisez l’app en tant qu’invité. Si vous vous connectez, ce que vous avez créé ici sera enregistré sous cette adresse. Si elle a déjà un compte, nous vous demanderons d’abord votre accord.",
  "CodeStep.deadTitle": "Ce code ne fonctionne plus",
  "CodeStep.dead": {
    "one":
      "Un code ne sert qu’une fois, reste valable {count} minute et n’accepte que quelques erreurs de saisie. Demandez-en un nouveau et utilisez l’e-mail le plus récent.",
    "many":
      "Un code ne sert qu’une fois, reste valable {count} minutes et n’accepte que quelques erreurs de saisie. Demandez-en un nouveau et utilisez l’e-mail le plus récent.",
    "other":
      "Un code ne sert qu’une fois, reste valable {count} minutes et n’accepte que quelques erreurs de saisie. Demandez-en un nouveau et utilisez l’e-mail le plus récent.",
  },
  "CodeStep.differentEmail": "Utiliser une autre adresse",
  "SignInMethods.failed": "Impossible de modifier vos méthodes de connexion",
  "SignInMethods.loadFailed":
    "Impossible de charger vos méthodes de connexion. Vérifiez votre connexion et réessayez.",
  "SignInMethods.renameFailed": "Impossible d’enregistrer le nom. Réessayez.",
  "SignInMethods.password": "Mot de passe",
  "SignInMethods.passkey": "Clé d’accès",
  "SignInMethods.title": "Méthodes de connexion",
  "SignInMethods.reloading": "Chargement des méthodes de connexion…",
  "SignInMethods.loading": "Chargement de vos méthodes de connexion…",
  "SignInMethods.removeNamed": "Retirer<name> {name}</name>",
  "SignInMethods.unlinkNamed": "Dissocier<name> {name}</name>",
  "SignInMethods.addPasskey": "Ajouter une clé d’accès",
  "SignInMethods.link": "Associer {provider}",
  "SignInMethods.linkTitle": "Associer",
  "SignInMethods.offline": "Il vous faut une connexion pour ajouter une clé d’accès.",
  "SignInMethods.cancelled": "Aucune clé d’accès n’a été ajoutée.",
  "SignInMethods.added":
    "Clé d’accès ajoutée sous le nom « <name>{name}</name> ». Renommez-la si vous le souhaitez.",
  "SignInMethods.passkeyAsks":
    "Une clé d’accès est une autre façon de vous connecter : nous vous demandons donc d’abord votre mot de passe.",
  "SignInMethods.linkAsks":
    "Un compte associé est une autre façon de vous connecter : nous vous demandons donc d’abord votre mot de passe.",
  "SignInMethods.opening": "Ouverture…",
  "SignInMethods.continueTo": "Continuer vers {provider}",
  "SignInMethods.removeTitle": "Retirer « {name} » ?",
  "SignInMethods.unlinkTitle": "Dissocier {name} ?",
  "SignInMethods.remove":
    "Vous ne pourrez plus vous connecter avec cette clé d’accès, et tous les appareils qui l’ont utilisée pour se connecter seront déconnectés. Supprimez-la aussi de votre gestionnaire de mots de passe.",
  "SignInMethods.removeCurrent":
    "Vous ne pourrez plus vous connecter avec cette clé d’accès, et tous les appareils qui l’ont utilisée pour se connecter seront déconnectés, y compris celui-ci. Supprimez-la aussi de votre gestionnaire de mots de passe.",
  "SignInMethods.unlinkCurrent":
    "Vous vous êtes connecté sur cet appareil avec {name} : cet appareil sera donc déconnecté lui aussi, comme tous les autres appareils qui l’ont utilisé.",
  "SignInMethods.unlink":
    "Tous les appareils qui se sont connectés avec {name} seront déconnectés. Cet appareil reste connecté.",
  "SignInMethods.removing": "Retrait…",
  "SignInMethods.unlinking": "Dissociation…",
  "SignInMethods.removePasskey": "Retirer la clé d’accès",
  "SignInMethods.unlinkButton": "Dissocier",
  "SignInMethods.rename": "Renommer {name}",
  "SignInMethods.passkeyName": "Nom de la clé d’accès",
  "SignInMethods.addedUsed": "Ajoutée <added></added> · Dernière utilisation <used></used>",
  "SignInMethods.addedUnused": "Ajoutée <added></added> · Pas encore utilisée",
  "SignInMethods.addedLinked": "Ajouté <added></added>",
  "SignInMethods.usedHere": "Utilisée sur cet appareil",
  "SignInMethods.linkedAccount": "Compte associé",
  "SignInMethods.onlyPasskey":
    "C’est votre seule méthode de connexion : vous ne pouvez donc pas la retirer.",
  "SignInMethods.onlyLinked":
    "C’est votre seule méthode de connexion : vous ne pouvez donc pas la dissocier.",
  "SignInMethods.passkeyNotSaved": "Impossible d’enregistrer la clé d’accès. Réessayez.",
  "SignInMethods.passkeyOnDevice": "Cet appareil possède déjà une clé d’accès pour votre compte.",
  "SignInReview.notice":
    "Vous avez réinitialisé votre mot de passe. Il reste d’autres moyens d’accéder à votre compte.",
  "SignInReview.review": "Vérifier",
  "SignInReview.title": "Autres accès à votre compte",
  "SignInReview.intro":
    "Vous avez réinitialisé votre mot de passe le <date></date>. Gardez ce que vous avez ajouté vous-même. Un doute ? Retirez-le. Vous pourrez le rajouter.",
  "SignInReview.someInSecurity": "Gérer les méthodes de connexion dans Sécurité",
  "SignInReview.removing":
    "Le retrait déconnecte tous les appareils qui ont utilisé ces méthodes de connexion. Votre mot de passe reste valide.",
  "SignInReview.removingCurrent":
    "Le retrait déconnecte tous les appareils qui ont utilisé ces méthodes de connexion, y compris celui-ci. Reconnectez-vous avec votre mot de passe.",
  "SignInReview.passkeysToo":
    "Dans votre gestionnaire de mots de passe, supprimez aussi les clés d’accès que vous avez retirées de votre compte.",
  "SignInReview.telegramToo":
    "Cela dissocie aussi votre conversation Telegram, qui peut agir en votre nom. Pour ne dissocier que la conversation, ouvrez Notifications dans votre profil.",
  "SignInReview.telegramOnly":
    "Le retrait dissocie votre conversation Telegram, qui reçoit vos notifications et peut agir en votre nom. Votre mot de passe reste valide. Pour réutiliser la conversation, associez-la dans la rubrique Notifications de votre profil.",
  "SignInReview.password": "Votre nouveau mot de passe",
  "SignInReview.passwordHint": "Les deux choix nécessitent votre mot de passe.",
  "SignInReview.removeAll": "Tout retirer",
  "SignInReview.removeBusy": "Retrait…",
  "SignInReview.keepAll": "Tout garder",
  "SignInReview.keepBusy": "Enregistrement…",
  "SignInReview.failed": "Impossible d’enregistrer votre choix. Réessayez.",
  "SignInReview.removed": "Retrait effectué",
  "SignInReview.removedBody":
    "Les appareils connectés de cette façon ont été déconnectés. Votre mot de passe fonctionne toujours.",
  "SignInReview.removedHere":
    "Cet appareil a aussi été déconnecté. Connectez-vous avec votre mot de passe.",
  "SignInReview.kept": "Rien n’a été retiré",
  "SignInReview.telegramRemoved":
    "Votre conversation Telegram a été dissociée. Votre mot de passe reste valide.",
  "SignInReview.keptBody":
    "Vous pouvez retirer chacun de ces accès à tout moment dans votre profil.",
  "SignUpCodeScreen.checkFailed": "Impossible de vérifier le code",
  "SignUpCodeScreen.offline": "Impossible de joindre le serveur. Réessayez.",
  "SignUpCodeScreen.title": "Consultez votre boîte de réception",
  "SignUpCodeScreen.loading": "Chargement…",
  "SignUpCodeScreen.code": "Code",
  "SignUpCodeScreen.checking": "Vérification…",
  "SignUpCodeScreen.resend": "Envoyer un nouveau code",
  "SignUpCodeScreen.resendFailed": "Impossible d’envoyer un nouveau code",
  "SignUpCodeScreen.existsTitle": "Vous avez déjà un compte",
  "SignUpCodeScreen.exists":
    "Un compte existe déjà ici avec <email>{email}</email>. Aucun nouveau compte n’a été créé.",
  "SignUpCodeScreen.existsWith":
    "Un compte existe déjà ici avec <email>{email}</email>, et il se connecte avec {providers}. Aucun nouveau compte n’a été créé.",
  "SignUpCodeScreen.signInInstead": "Se connecter plutôt",
  "SignUpCodeScreen.expiredTitle": "Cette inscription a expiré",
  "SignUpCodeScreen.expired": {
    "one":
      "Elle a pris plus de {count} minute, ou le code a été mal saisi trop de fois. Rien n’a été créé.",
    "many":
      "Elle a pris plus de {count} minutes, ou le code a été mal saisi trop de fois. Rien n’a été créé.",
    "other":
      "Elle a pris plus de {count} minutes, ou le code a été mal saisi trop de fois. Rien n’a été créé.",
  },
  "SignUpCodeScreen.startAgain": "Recommencer",
  "SignUpCodeScreen.label": "Utilisez uniquement l’e-mail marqué <label>{label}</label>.",
  "SignedInDevices.failed": "Impossible de déconnecter cet appareil",
  "SignedInDevices.savedTitle": "Copie enregistrée de vos appareils",
  "SignedInDevices.savedBody":
    "Impossible de joindre le serveur. Voici la liste enregistrée sur cet appareil : {time}. Les appareils connectés ou déconnectés depuis n’y figurent pas.",
  "SignedInDevices.title": "Appareils connectés",
  "SignedInDevices.description":
    "Les appareils où votre compte est connecté. Déconnectez ceux que vous ne reconnaissez pas.",
  "SignedInDevices.loading": "Chargement de vos appareils…",
  "SignedInDevices.signOutDevice": "Déconnecter<device> {device}</device>",
  "SignedInDevices.signingOut": "Déconnexion…",
  "SignedInDevices.signOutOthers": "Déconnecter tous les autres appareils",
  "SignedInDevices.othersTitle": "Déconnecter tous les autres appareils ?",
  "SignedInDevices.othersMessage": {
    "one":
      "{count} autre appareil devra saisir votre mot de passe pour se reconnecter. Cet appareil reste connecté.",
    "many":
      "{count} autres appareils devront saisir votre mot de passe pour se reconnecter. Cet appareil reste connecté.",
    "other":
      "{count} autres appareils devront saisir votre mot de passe pour se reconnecter. Cet appareil reste connecté.",
  },
  "SignedInDevices.signOut": "Déconnecter",
  "SignedInDevices.oneTitle": "Déconnecter {device} ?",
  "SignedInDevices.oneMessage": "Cet appareil devra saisir votre mot de passe pour se reconnecter.",
  "SignedInDevices.thisDevice": "Cet appareil",
  "SignedInDevices.lastActive": "Dernière activité <when></when>",
  "SignedInDevices.ip": "<label>Adresse IP</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "Associer {app} · {product}",
  "ApprovalPage.title": "Associer {app} à {product} ?",
  "ApprovalPage.selfNamed":
    "Cette application se présente sous le nom « <name>{selfName}</name> ». Nous n’avons pas vérifié ce nom.",
  "ApprovalPage.ownCredentials": "Vous avez créé ces identifiants le {date}.",
  "ApprovalPage.signedInAs": "Connecté en tant que",
  "ApprovalPage.sendsBackTo": "Vous renvoie vers",
  "ApprovalPage.thisComputer": "Cet ordinateur ({redirectHost})",
  "ApprovalPage.accessEnds": "Fin de l’accès",
  "ApprovalPage.accessEndsValue": "Le {date}, ou quand vous le révoquez",
  "ApprovalPage.replaces":
    "Vous avez approuvé {app} le {date}. Dès qu’elle se connectera de nouveau, cette approbation remplacera la précédente.",
  "ApprovalPage.oneAccount":
    "Un groupe fonctionne avec un seul compte {app}. Si vous en associez un deuxième au même groupe, le premier cessera de fonctionner.",
  "ApprovalPage.oneGroup":
    "Elle fonctionnera uniquement dans votre groupe « <name>{group}</name> ».",
  "ApprovalPage.group": "Groupe",
  "ApprovalPage.groupHint": "Elle fonctionnera uniquement dans ce groupe.",
  "ApprovalPage.access": "Accès",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint": "Elle peut lire les notes du groupe. Elle ne peut rien modifier.",
  "ApprovalPage.readWriteHint":
    "Elle peut aussi ajouter et modifier des notes. Elle ne peut pas les supprimer.",
  "ApprovalPage.readOnlyDataHint":
    "Elle peut lire les données du groupe. Elle ne peut rien modifier.",
  "ApprovalPage.readWriteDataHint": "Elle peut aussi ajouter et modifier les données du groupe.",
  "ApprovalPage.cannot":
    "Elle ne reçoit jamais votre mot de passe, votre profil ni vos autres groupes.",
  "ApprovalPage.data":
    "Ce que lit {app} est envoyé à l’entreprise qui propose l’application et traité selon les conditions de cette entreprise. Révoquer l’accès arrête toute nouvelle lecture, mais n’efface pas ce qui a déjà été envoyé.",
  "ApprovalPage.loopbackTitle": "Vous associez un programme de votre ordinateur",
  "ApprovalPage.loopback":
    "Approuvez uniquement si vous utilisez {app} sur cet ordinateur en ce moment. Un autre programme pourrait se servir de son nom.",
  "ApprovalPage.startedByYou":
    "Approuvez uniquement si vous venez de lancer cette demande vous-même dans {app}. Si quelqu’un vous a envoyé ce lien, annulez.",
  "ApprovalPage.password": "Votre mot de passe",
  "ApprovalPage.passwordHint":
    "L’application ne le voit jamais. Nous le demandons pour que personne d’autre ne puisse approuver une application à votre place.",
  "ApprovalPage.code": "Code de votre application d’authentification",
  "ApprovalPage.approve": "Approuver l’accès",
  "ApprovalPage.cancel": "Annuler",
  "ApprovalPage.groupMissing": "Choisissez le groupe dans lequel elle fonctionnera.",
  "ApprovalPage.passwordMissing": "Saisissez votre mot de passe pour approuver l’accès.",
  "ApprovalPage.codeMissing":
    "Saisissez de nouveau votre mot de passe, puis le code de votre application d’authentification.",
  "ApprovalPage.codeInvalid":
    "Ce code n’a pas fonctionné. Saisissez de nouveau votre mot de passe, puis un nouveau code.",
  "ApprovalPage.lockedMinutes": {
    "one": "Trop de tentatives incorrectes. Réessayez dans {count} minute.",
    "many": "Trop de tentatives incorrectes. Réessayez dans {count} minutes.",
    "other": "Trop de tentatives incorrectes. Réessayez dans {count} minutes.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Trop de tentatives incorrectes. Réessayez dans {count} heure.",
    "many": "Trop de tentatives incorrectes. Réessayez dans {count} heures.",
    "other": "Trop de tentatives incorrectes. Réessayez dans {count} heures.",
  },
  "ApprovalPage.failed": "Un problème est survenu de notre côté. Rien n’a été approuvé. Réessayez.",
  "ApprovalPage.expiredTitle": "Cette demande a expiré",
  "ApprovalPage.expiredText":
    "Rien n’a été approuvé ici. Retournez dans l’application et recommencez.",
  "ApprovalPage.unknownTitle": "Nous ne reconnaissons pas cette application",
  "ApprovalPage.unknownText":
    "Vérifiez le Client ID saisi dans l’application. Si vous avez supprimé ses identifiants, créez-en de nouveaux.",
  "ApprovalPage.unreachableTitle": "Nous n’avons pas pu vérifier cette application",
  "ApprovalPage.unreachableText":
    "{app} n’a pas envoyé les informations nécessaires. Patientez quelques minutes, puis recommencez depuis l’application.",
  "ApprovalPage.untrustedTitle": "Cette application ne peut pas être associée ainsi",
  "ApprovalPage.untrustedText":
    "{app} ne figure pas dans la liste des applications de confiance de ce serveur. Si elle vous permet de saisir un Client ID et un Client secret, créez des identifiants pour elle dans votre profil.",
  "ApprovalPage.redirectTitle": "L’adresse de redirection ne correspond pas",
  "ApprovalPage.redirectText":
    "Nous nous sommes arrêtés ici pour protéger vos données. Recommencez depuis l’application. Si le problème persiste, prévenez ses développeurs.",
  "ApprovalPage.redirectOwnText":
    "Nous nous sommes arrêtés ici pour protéger vos données. Supprimez ces identifiants, puis créez-en de nouveaux avec l’adresse exacte affichée par l’application.",
  "ApprovalPage.notYoursTitle": "Ces identifiants appartiennent à un autre compte",
  "ApprovalPage.notYoursText":
    "Seul le compte qui les a créés peut les approuver. Si c’est le vôtre, connectez-vous avec ce compte et recommencez depuis l’application. Sinon, créez vos propres identifiants.",
  "ApprovalPage.noGroupTitle": "Il vous faut d’abord un groupe",
  "ApprovalPage.noGroupText":
    "Une application fonctionne dans un groupe, et vous n’êtes dans aucun. Créez un groupe, puis recommencez depuis l’application.",
  "ApprovalPage.noPasswordTitle": "Définissez d’abord un mot de passe",
  "ApprovalPage.noPasswordText":
    "Pour approuver une application, il faut votre mot de passe, et ce compte n’en a pas. Définissez-en un dans votre profil, puis recommencez depuis l’application.",
  "ApprovalPage.limitTitle": "Vous avez atteint la limite de jetons et d’applications",
  "ApprovalPage.limitText":
    "Vous pouvez en avoir {max} à la fois. Révoquez un élément que vous n’utilisez plus, puis recommencez depuis l’application.",
  "ApprovalPage.brokenTitle": "Ce lien est incomplet",
  "ApprovalPage.brokenText":
    "Retournez dans l’application et recommencez. N’utilisez pas un lien copié.",
  "ApprovalPage.createGroup": "Créer un groupe",
  "ApprovalPage.openTokens": "Ouvrir les jetons d’API et applications",
  "ApprovalPage.openCredentials": "Ouvrir les identifiants d’application",
  "ApprovalPage.openProduct": "Ouvrir {product}",
  "AuthScreen.demoNote":
    "Cette démo publique est effacée chaque jour. Les visiteurs y voient votre e-mail.",
  "AuthScreen.demoMore": "En savoir plus sur la démo",
  "AuthScreen.demoDetails":
    "Les nouveaux comptes contiennent des données d’exemple à explorer. Le panneau d’administration de la démo est public lui aussi, donc jusqu’au prochain effacement, les autres visiteurs peuvent voir votre adresse e-mail et votre adresse IP.",
  "AuthScreen.demoGuestDetails":
    "Chaque nouveau compte, invité ou non, contient des données d’exemple à explorer. Le panneau d’administration de la démo est public lui aussi, donc jusqu’au prochain effacement, les autres visiteurs peuvent voir votre adresse e-mail et votre adresse IP.",
  "AuthScreen.tryFirst":
    "Essayez d’abord l’application, ou créez un compte avec votre adresse e-mail.",
  "AuthScreen.invitedTitle": "Vous êtes invité dans un groupe",
  "AuthScreen.invitedSignIn": "Connectez-vous pour voir l’invitation et rejoindre le groupe.",
  "AuthScreen.invitedSignUp":
    "Créez un compte pour voir l’invitation et rejoindre le groupe. Vous en avez déjà un ? Connectez-vous plutôt.",
  "AuthScreen.inviteOnlyTitle": "Il vous faut une invitation",
  "AuthScreen.inviteOnly":
    "Sur ce serveur, on ne peut créer un compte que sur invitation. Demandez à un membre de vous envoyer un lien d’invitation.",
  "AuthScreen.signIn": "Se connecter",
  "AuthScreen.loginOrUsername": "Adresse e-mail ou nom d’utilisateur",
  "AuthScreen.email": "Adresse e-mail",
  "AuthScreen.signInTitle": "Bon retour parmi nous",
  "AuthScreen.signInDescription":
    "Connectez-vous avec votre adresse e-mail ou votre nom d’utilisateur.",
  "AuthScreen.signInFailed": "Impossible de vous connecter. Réessayez.",
  "AuthScreen.signUpTitle": "Créez votre compte",
  "AuthScreen.signUpDescription":
    "Juste une adresse e-mail et un mot de passe. Nous vous enverrons un code pour vérifier votre adresse.",
  "AuthScreen.signUpFailed": "Impossible de créer votre compte. Réessayez.",
  "AuthScreen.codeTitle": "Saisissez votre code",
  "AuthScreen.codeDescription":
    "Ouvrez votre application d’authentification et saisissez le code à six chiffres qu’elle affiche.",
  "AuthScreen.codeFailed": "Ce code n’a pas fonctionné. Réessayez.",
  "AuthScreen.forgotten": "C’est fait. Ce navigateur ne retiendra plus votre méthode de connexion.",
  "AuthScreen.lastPassword":
    "La dernière fois, vous vous êtes connecté avec votre mot de passe<email> ({email})</email>.",
  "AuthScreen.lastPasskey":
    "La dernière fois, vous vous êtes connecté avec une clé d’accès<email> ({email})</email>.",
  "AuthScreen.lastLink":
    "La dernière fois, vous vous êtes connecté avec un code par e-mail<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Recevoir un code de connexion par e-mail",
  "AuthScreen.emailSignUpCode": "Recevoir un code d’inscription par e-mail",
  "AuthScreen.lastProvider":
    "La dernière fois, vous vous êtes connecté avec {provider}<email> ({email})</email>.",
  "AuthScreen.forget": "Ce n’est pas vous ? Utilisez un autre compte",
  "AuthScreen.openProfile": "Ouvrir votre profil",
  "AuthScreen.noCodeTitle": "Aucun code nécessaire",
  "AuthScreen.noCodeText": "Cette connexion ne nécessite pas de code.",
  "AuthScreen.signedInTitle": "Vous êtes connecté",
  "AuthScreen.signedInText": "Rien à faire ici.",
  "AuthScreen.newHere": "Nouveau ici ? <link>Créer un compte</link>",
  "AuthScreen.haveAccount": "Vous avez déjà un compte ? <link>Se connecter</link>",
  "AuthScreen.lostDevice": "Appareil perdu ? Utiliser un code de récupération",
  "AuthScreen.recoveryTitle": "Utiliser un code de récupération",
  "AuthScreen.recoveryHint":
    "Saisissez l’un des codes enregistrés lors de l’activation de la double authentification. Chaque code ne fonctionne qu’une fois.",
  "AuthScreen.recoveryCode": "Code de récupération",
  "AuthScreen.recoveryMissing": "Saisissez un code de récupération.",
  "AuthScreen.recoveryRejected":
    "Ce code est incorrect ou a déjà été utilisé. Vérifiez-le ou essayez un autre code de récupération.",
  "AuthScreen.useAuthenticator": "Utiliser un code de l’application d’authentification",
  "AuthScreen.sending": "Envoi…",
  "AuthScreen.orCreate": "ou créez un compte",
  "AuthScreen.price": "Vous démarrez avec le forfait Gratuit.",
  "AuthScreen.seePricing": "Voir les tarifs",
  "AuthScreen.dataProtection": "Comment vos données sont protégées",
  "AuthScreen.createAccount": "Créer un compte",
  "AuthScreen.connectSignIn": "Connectez-vous pour continuer à associer l’application.",
  "AuthScreen.connectSignUp": "Créez un compte pour continuer à associer l’application.",
  "AuthScreen.connectAgain": "Reconnectez-vous pour continuer à associer l’application.",
  "AuthScreen.continue": "Continuer",
  "AuthScreen.codeHint": "Six chiffres de votre application d’authentification.",
  "AuthScreen.forgotPassword": "Mot de passe oublié ?",
  "AuthScreen.otherWays": "Autres méthodes de connexion",
  "AuthScreen.waitingDevice": "En attente de votre appareil…",
  "AuthScreen.passkey": "Se connecter avec une clé d’accès",
  "AuthScreen.continueWith": "Continuer avec {provider}",
  "Honeypot.label": "Laissez ce champ vide",
  "ConfirmSignUpScreen.failed": "Impossible de créer votre compte",
  "AppSignInScreen.title": "Terminez dans l’application",
  "AppSignInScreen.openApp":
    "Vous avez commencé cette connexion dans l’application. Revenez-y pour la terminer.",
  "AppSignInScreen.signInHere": "Se connecter ici",
  "AppSignInScreen.pending": "Connexion en cours…",
  "ConfirmSignUpScreen.title": "Créer un nouveau compte ?",
  "ConfirmSignUpScreen.goneTitle": "Rien à confirmer",
  "ConfirmSignUpScreen.gone":
    "Cette demande a expiré au bout de dix minutes, ou vous y avez déjà répondu. Aucun compte n’a été créé.",
  "ConfirmSignUpScreen.backToSignIn": "Retour à la connexion",
  "ConfirmSignUpScreen.unknown": "Ce compte {provider} n’est associé à aucun compte ici.",
  "ConfirmSignUpScreen.unknownColon": "Ce compte {provider} n’est associé à aucun compte ici :",
  "ConfirmSignUpScreen.goBack":
    "Vous avez déjà un compte ? Revenez en arrière et connectez-vous comme d’habitude, puis associez {provider} dans votre profil. Rien n’a encore été créé.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>Un compte ici utilise déjà cette adresse e-mail, mais ne l’a jamais vérifiée.</strong> Créer un nouveau compte verrouille celui-ci : son mot de passe cesse de fonctionner et ses appareils sont déconnectés. Pour le garder, revenez en arrière, connectez-vous avec son mot de passe et vérifiez l’adresse e-mail avec le code que nous vous enverrons.",
  "ConfirmSignUpScreen.back": "J’ai déjà un compte. Retour à la connexion",
  "ConfirmSignUpScreen.creating": "Création de votre compte…",
  "ConfirmSignUpScreen.create": "Créer un nouveau compte",
  "EmailScreen.verifyFailed": "Impossible de vérifier le code",
  "EmailScreen.sendFailed": "Impossible d’envoyer un nouveau code",
  "EmailScreen.changeFailed": "Impossible de modifier votre adresse e-mail",
  "EmailScreen.loadFailed": "Impossible de charger votre adresse e-mail",
  "EmailScreen.enterCode": "Saisir le code",
  "EmailScreen.banner": "Vérifiez <email>{email}</email> avec le code que nous y envoyons.",
  "EmailScreen.tryAgain": "Réessayer",
  "EmailScreen.changeTitle": "Modifier l’adresse e-mail",
  "EmailScreen.addTitle": "Ajouter une adresse e-mail",
  "EmailScreen.close": "Fermer",
  "EmailScreen.cancel": "Annuler",
  "EmailScreen.codeSent": {
    "one":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minute.",
    "many":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minutes.",
    "other":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minutes.",
  },
  "EmailScreen.codeResent": "Un nouveau code est en route vers <email>{email}</email>.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minute. D’ici là, vous continuerez à vous connecter avec <current>{current}</current>.",
    "many":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minutes. D’ici là, vous continuerez à vous connecter avec <current>{current}</current>.",
    "other":
      "Saisissez le code de l’e-mail envoyé à <email>{email}</email>. Il fonctionne une seule fois, pendant {count} minutes. D’ici là, vous continuerez à vous connecter avec <current>{current}</current>.",
  },
  "EmailScreen.verify": "Vérifier l’adresse e-mail",
  "EmailScreen.noMail": "Rien reçu ? <button>Envoyer un nouveau code</button>",
  "EmailScreen.changeProvider":
    "Nous enverrons un code à votre nouvelle adresse e-mail. Elle sera modifiée dès que vous l’aurez saisi. Vous continuerez à vous connecter avec {providers}.",
  "EmailScreen.changeKeep":
    "Nous enverrons un code à votre nouvelle adresse e-mail. Tant que vous ne l’aurez pas saisi, vous continuerez à vous connecter avec <current>{current}</current>.",
  "EmailScreen.changeNew":
    "Nous enverrons un code à votre nouvelle adresse e-mail. Une fois le code saisi, vous vous connecterez avec cette adresse.",
  "EmailScreen.newAddress": "Nouvelle adresse e-mail",
  "EmailScreen.currentPassword": "Mot de passe actuel",
  "EmailScreen.sendCode": "Envoyer le code",
  "EmailScreen.verified": "Vérifiée",
  "EmailScreen.notVerified": "Non vérifiée",
} satisfies Catalog
