import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Code.bad_request": "Ça n’a pas fonctionné. Vérifiez votre saisie et réessayez.",
  "Code.conflict":
    "Cet élément a changé pendant que vous étiez sur la page. Rechargez-la et réessayez.",
  "Code.forbidden": "Vous n’avez pas accès à cet élément.",
  "Code.internal": "Un problème est survenu de notre côté. Réessayez.",
  "Code.not_found": "Introuvable. L’élément a peut-être été supprimé, ou vous n’y avez pas accès.",
  "Code.rate_limited": "Trop de tentatives. Patientez un instant et réessayez.",
  "Code.timeout": "Le serveur a mis trop de temps à répondre. Réessayez.",
  "Code.unauthorized": "Connectez-vous pour continuer.",
  "Field.after": "Choisissez une date après {rule}.",
  "Field.before": "Choisissez une date avant {rule}.",
  "Field.botCheck": "Confirmez que vous êtes une personne, puis réessayez.",
  "Field.categorySlugTaken":
    "Une autre catégorie utilise déjà cette adresse. Choisissez-en une autre.",
  "Field.channelAddress": "Ajoutez une adresse.",
  "Field.channelHttps": "Commencez le lien par https://.",
  "Field.channelLanguages": "Choisissez au moins une langue.",
  "Field.channelName": "Ajoutez un nom.",
  "Field.channelNameTaken": "Un autre canal utilise déjà ce nom.",
  "Field.channelSource": "Ajoutez une étiquette de source.",
  "Field.channelSourceTaken": "Un autre canal utilise déjà cette étiquette de source.",
  "Field.contactValue": "Cette valeur ne correspond pas à ce type de contact. Vérifiez le format.",
  "Field.divisor": "Saisissez un multiple de {rule}.",
  "Field.domain": "Ce type de valeur n’est pas attendu ici.",
  "Field.duplicateId": "Deux entrées ont le même identifiant. Rechargez la page.",
  "Field.duplicateSize": "Cette taille figure déjà dans la liste.",
  "Field.exactLength": {
    "one": "Saisissez exactement {count} caractère.",
    "many": "Saisissez exactement {count} caractères.",
    "other": "Saisissez exactement {count} caractères.",
  },
  "Field.future": "Choisissez un moment dans le futur.",
  "Field.heightBothEnds": "Indiquez les deux bornes de la hauteur, ou aucune.",
  "Field.heightWholeNumbers": "Indiquez la hauteur en nombres entiers.",
  "Field.hexColor": "Choisissez une couleur.",
  "Field.httpsUrl": "Saisissez un lien complet qui commence par https://.",
  "Field.invalid": "Cette valeur n’est pas valide.",
  "Field.itemSlugTaken": "Un autre article utilise déjà cette adresse. Choisissez-en une autre.",
  "Field.max": "Saisissez {rule} ou moins.",
  "Field.maxExclusive": "Saisissez moins de {rule}.",
  "Field.maxItems": {
    "one": "Pas plus de {count} élément.",
    "many": "Pas plus de {count} éléments.",
    "other": "Pas plus de {count} éléments.",
  },
  "Field.maxLength": {
    "one": "Saisissez au maximum {count} caractère.",
    "many": "Saisissez au maximum {count} caractères.",
    "other": "Saisissez au maximum {count} caractères.",
  },
  "Field.min": "Saisissez {rule} ou plus.",
  "Field.minExclusive": "Saisissez plus de {rule}.",
  "Field.minLength": {
    "one": "Saisissez au moins {count} caractère.",
    "many": "Saisissez au moins {count} caractères.",
    "other": "Saisissez au moins {count} caractères.",
  },
  "Field.noteTags": {
    "one": "Une note peut avoir jusqu’à {count} étiquette.",
    "many": "Une note peut avoir jusqu’à {count} étiquettes.",
    "other": "Une note peut avoir jusqu’à {count} étiquettes.",
  },
  "Field.overviewRange": "Choisissez un début antérieur à la fin, avec au plus un an d’écart.",
  "Field.pattern": "Le format n’est pas correct.",
  "Field.predicate": "Cette valeur n’est pas valide.",
  "Field.priceTooHigh": "Saisissez un prix plus bas.",
  "Field.proto": "Ce type de valeur n’est pas attendu ici.",
  "Field.range": "Saisissez un nombre entre {min} et {max}.",
  "Field.rangeOrder": "Mettez le plus petit nombre en premier.",
  "Field.required": "Remplissez ce champ.",
  "Field.singleEmoji": "Choisissez un seul emoji.",
  "Field.slug": "Utilisez uniquement des lettres minuscules, des chiffres et des tirets.",
  "Field.sourceSlugTaken": "Une autre source utilise déjà ce utm_source. Choisissez-en un autre.",
  "Field.timeZone": "Nous ne connaissons pas ce fuseau horaire. Choisissez-en un autre.",
  "Field.unit": "Choisissez l’une des options.",
  "Field.unknownLanguage": "Le catalogue ne prend pas en charge cette langue : {language}.",
  "Field.unknownSize": "Cette taille n’existe pas pour cet article.",
  "Field.unsafeCharacters": "Supprimez les retours à la ligne et les caractères invisibles.",
  "Field.unstorableCharacters": "Supprimez le caractère invalide ou invisible.",
  "Field.weightBothEnds": "Indiquez les deux bornes du poids, ou aucune.",
  "Field.weightWholeNumbers": "Indiquez le poids en nombres entiers.",
  "Field.withinYears": {
    "one": "Choisissez un moment d’ici {count} an.",
    "many": "Choisissez un moment dans les {count} prochaines années.",
    "other": "Choisissez un moment dans les {count} prochaines années.",
  },
  "ImportIssue.domain": "Ce n’est pas le bon type de valeur.",
  "ImportIssue.duplicateId": "Une autre entrée du fichier a le même identifiant.",
  "ImportIssue.duplicateTagName": "Une autre étiquette du fichier porte ce nom.",
  "ImportIssue.notDate": "Une date et une heure sont attendues.",
  "ImportIssue.notList": "Une liste est attendue.",
  "ImportIssue.notObject": "Un objet est attendu.",
  "ImportIssue.required": "Cette valeur est manquante.",
  "ImportIssue.tooManyEntries": {
    "one": "Il contient {count} entrée, mais un import en accepte au plus {max}.",
    "many": "Il contient {count} entrées, mais un import en accepte au plus {max}.",
    "other": "Il contient {count} entrées, mais un import en accepte au plus {max}.",
  },
  "ImportIssue.tooManyTags": {
    "one": "Il contient {count} étiquette, mais un groupe peut en avoir au plus {max}.",
    "many": "Il contient {count} étiquettes, mais un groupe peut en avoir au plus {max}.",
    "other": "Il contient {count} étiquettes, mais un groupe peut en avoir au plus {max}.",
  },
  "ImportIssue.unknownKey": "Il contient « {key} », que cette application ne reconnaît pas.",
  "ImportPlace.file": "Le fichier",
  "ImportPlace.notes": "Notes",
  "ImportPlace.notesEntry": "Note {index}",
  "ImportPlace.settings": "Paramètres du groupe",
  "ImportPlace.tags": "Étiquettes",
  "ImportPlace.tagsEntry": "Étiquette {index}",
  "ImportProblem.line": "{place} : {problem}",
  "ImportProblem.lineField": "{place}, « {field} » : {problem}",
  "Reason.ADDRESS_NOT_PROVEN": "Vérifiez d’abord votre adresse e-mail dans votre profil.",
  "Reason.ALREADY_MEMBER": "Vous êtes déjà membre de ce groupe.",
  "Reason.ALREADY_SUBSCRIBED": "Ce groupe a déjà un abonnement.",
  "Reason.ATTACHMENT_NOT_FOUND": "Ce fichier n’existe plus.",
  "Reason.AUTH_REQUIRED": "Votre session a expiré. Reconnectez-vous.",
  "Reason.BILLING_DISABLED": "La facturation est désactivée.",
  "Reason.BOT_CHECK_UNAVAILABLE":
    "Nous ne pouvons pas vérifier cette demande pour le moment. Réessayez dans une minute.",
  "Reason.CATEGORY_NOT_EMPTY":
    "Cette catégorie contient encore des articles. Déplacez-les ou supprimez-les d’abord.",
  "Reason.CATEGORY_NOT_FOUND": "Cette catégorie n’existe plus. Choisissez-en une autre.",
  "Reason.CATEGORY_REQUIRED":
    "Un article publié doit avoir une catégorie. Choisissez-en une, ou masquez d’abord l’article.",
  "Reason.CHANNEL_NOT_FOUND": "Ce canal n’existe plus.",
  "Reason.DEMO_ADMIN_ELSEWHERE":
    "C’est le compte administrateur de la démo. Connectez-vous plutôt avec lui dans le panneau d’administration.",
  "Reason.DEMO_REFUSED": "Le compte administrateur de la démo publique ne peut pas faire ça.",
  "Reason.FEEDBACK_NO_ADDRESS":
    "Cette personne n’a pas d’adresse e-mail confirmée à laquelle répondre.",
  "Reason.FEEDBACK_REPLY_ID_TAKEN":
    "Impossible d’envoyer la réponse. Copiez le texte, rechargez la page et réessayez.",
  "Reason.FEEDBACK_NOT_FOUND": "Ce retour n’existe plus.",
  "Reason.FEEDBACK_RATE_LIMITED":
    "Vous avez envoyé beaucoup de retours aujourd’hui. Réessayez demain.",
  "Reason.FILE_CONTENT": "Le contenu de ce fichier ne correspond pas à son type.",
  "Reason.FILE_MISSING": "Aucun fichier n’est arrivé. Choisissez un fichier et réessayez.",
  "Reason.FILE_TOO_LARGE": "Ce fichier est trop volumineux.",
  "Reason.FILE_TYPE": "Ce type de fichier n’est pas autorisé ici.",
  "Reason.GIFTED_PLAN":
    "Le forfait de ce groupe est offert, donc il n’y a rien à payer avant la fin de l’offre.",
  "Reason.GROUP_NOT_FOUND": "Ce groupe n’existe pas, ou vous n’en faites plus partie.",
  "Reason.GROUP_SUBSCRIBED": "Résiliez l’abonnement du groupe avant de le supprimer.",
  "Reason.GUEST_NEEDS_SIGN_IN_METHOD": "Ajoutez d’abord une méthode de connexion.",
  "Reason.IDEMPOTENCY_IN_PROGRESS": "C’est encore en cours de traitement. Patientez un instant.",
  "Reason.IDEMPOTENCY_KEY_INVALID":
    "Un problème est survenu lors de l’envoi. Rechargez la page et réessayez.",
  "Reason.IDEMPOTENCY_KEY_REUSED":
    "Un problème est survenu lors de l’envoi. Rechargez la page et réessayez.",
  "Reason.ID_ALREADY_EXISTS": "Cet élément existe déjà. Rechargez la page et réessayez.",
  "Reason.IMPORT_BUSY":
    "Cette importation est encore en cours de traitement. Réessayez dans un instant.",
  "Reason.IMPORT_REFUSED": "Impossible d’importer ce fichier. Rien n’a été modifié.",
  "Reason.IMPORT_UPLOAD_FINISHED":
    "Ce fichier a déjà été importé. Cherchez le groupe dans votre liste.",
  "Reason.IMPORT_UPLOAD_INCOMPLETE":
    "Le fichier n’est pas arrivé en entier. Choisissez-le à nouveau.",
  "Reason.INTERNAL_ERROR": "Un problème est survenu de notre côté. Réessayez.",
  "Reason.INVALID_CURSOR": "La liste a changé. Rechargez la page.",
  "Reason.INVALID_REQUEST": "Quelque chose n’est pas valide. Vérifiez et réessayez.",
  "Reason.INVITATION_ALREADY_USED":
    "Vous avez déjà rejoint le groupe avec cette invitation. Demandez-en une nouvelle pour le rejoindre à nouveau.",
  "Reason.INVITATION_EXPIRED": "Cette invitation a expiré. Demandez-en une nouvelle.",
  "Reason.INVITATION_NOT_FOUND":
    "Cette invitation n’existe pas. Vérifiez le lien, ou demandez-en une nouvelle.",
  "Reason.INVITATION_REVOKED": "Cette invitation a été annulée ou refusée.",
  "Reason.INVITATION_USED_UP":
    "Cette invitation a atteint son nombre d’utilisations. Demandez-en une nouvelle.",
  "Reason.INVITATION_WRONG_ACCOUNT":
    "Cette invitation est destinée à une autre adresse e-mail. Connectez-vous avec le compte qui l’utilise.",
  "Reason.ITEM_NOT_FOUND": "Cet article n’existe plus.",
  "Reason.FREE_GROUP_LIMIT_REACHED":
    "Vous avez déjà autant de groupes que le permet le forfait Gratuit. Passez l’un d’eux à un forfait payant ou supprimez-en un pour en créer un autre.",
  "Reason.FREE_IMPORT_LIMIT_REACHED":
    "Vous avez déjà importé autant de groupes que le permet le forfait Gratuit. Un groupe supprimé compte encore pendant 30 jours. Choisissez un forfait payant pour l’un d’eux ou réessayez plus tard.",
  "Reason.LAST_GROUP": "Vous devez avoir au moins un groupe. Créez-en d’abord un autre.",
  "Reason.LAST_OWNER":
    "Un groupe doit avoir un propriétaire. Transférez d’abord la propriété à un autre membre.",
  "Reason.LINK_NOT_FOUND": "Ce lien n’existe plus.",
  "Reason.MEMBER_NOT_FOUND": "Cette personne n’est pas membre du groupe.",
  "Reason.MFA_REQUIRED": "Saisissez d’abord votre code à usage unique.",
  "Reason.FOUNDING_SOLD_OUT":
    "Il ne reste aucune place fondateur. Le prix normal s’applique désormais.",
  "Reason.PLAN_OWNED": "Ce groupe possède déjà son forfait, il n’y a donc plus rien à payer.",
  "Reason.PRODUCT_NOT_ON_SALE":
    "Ce tarif n’est pas en vente en ce moment. Rechargez la page pour voir le tarif actuel.",
  "Reason.SINGLE_PURCHASE": "Un forfait s’achète une seule fois, à l’unité.",
  "Reason.VIEW_ONLY":
    "Vous voyez ce compte comme son titulaire, vous ne pouvez donc pas le modifier.",
  "Reason.HAS_SHARES": "Ce canal a des partages, vous pouvez seulement l’archiver.",
  "Reason.NAME_MISMATCH": "Ce n’est pas le nom du groupe. Saisissez-le exactement comme affiché.",
  "Reason.NAME_TAKEN": "Un autre canal utilise déjà ce nom.",
  "Reason.NEWSLETTER_OFF": "La newsletter est désactivée : impossible d’envoyer ceci par e-mail.",
  "Reason.RECORD_FULL":
    "Cet élément a atteint le nombre maximal de fichiers. Retirez-en un d’abord.",
  "Reason.NOTE_NOT_FOUND": "Cette note n’existe plus.",
  "Reason.NOTHING_TO_MOVE": "Il n’y a rien à déplacer.",
  "Reason.NOTIFICATION_NOT_FOUND": "Cette notification n’existe plus.",
  "Reason.NOT_DRAFT_OR_SCHEDULED": "Cet article de blog est déjà publié.",
  "Reason.NOT_AUTOMATIC":
    "Ce canal ne publie pas tout seul. Activez d’abord « Publier automatiquement ».",
  "Reason.NOT_READABLE": "Les chiffres de ce canal ne peuvent pas être lus.",
  "Reason.NOT_PUBLISHED": "Ce n’est pas publié.",
  "Reason.NOT_SCHEDULED": "Cet article de blog n’est pas programmé.",
  "Reason.NO_SUBSCRIPTION": "Ce groupe n’a pas d’abonnement.",
  "Reason.ORDER_STALE":
    "La liste a changé depuis le chargement de la page. Rechargez-la et réessayez.",
  "Reason.PARTS_MISSING": "Il manque des parties de cet envoi. Envoyez-les et réessayez.",
  "Reason.INVALID_CREDENTIALS":
    "L’adresse e-mail, le nom d’utilisateur ou le mot de passe est incorrect.",
  "Reason.CODE_INCORRECT": "Le code est incorrect. Réessayez.",
  "Reason.EMAIL_TAKEN": "Un autre compte utilise cette adresse e-mail. Essayez-en une autre.",
  "Reason.METHOD_IS_LAST": "Ajoutez un autre moyen de connexion avant de supprimer celui-ci.",
  "Reason.PASSWORD_ALREADY_SET": "Vous avez déjà un mot de passe. Modifiez-le plutôt.",
  "Reason.SIGN_IN_CODE_UNCONFIRMED":
    "L’adresse e-mail de ce compte n’a jamais été confirmée. Réinitialisez le mot de passe pour vous connecter.",
  "Reason.PASSWORD_INVALID": "Mot de passe incorrect. Réessayez.",
  "Reason.PASSWORD_LOCKED": "Trop de mots de passe incorrects. Patientez un moment et réessayez.",
  "Reason.PERIOD_NOT_OFFERED":
    "Ce forfait n’est pas proposé pour cette période de facturation. Choisissez l’autre.",
  "Reason.PERSONAL_PLAN_EXISTS": "Vous avez déjà un forfait personnel.",
  "Reason.PERSONAL_PLAN_MISSING": "Vous n’avez pas de forfait personnel.",
  "Reason.PHOTO_CONTENT": "Le contenu de ce fichier ne correspond pas à son type d’image.",
  "Reason.PHOTO_NOT_FOUND": "Cette photo n’existe plus.",
  "Reason.PHOTO_TOO_LARGE": "Cette photo est trop volumineuse.",
  "Reason.PHOTO_TYPE": "Utilisez une image JPEG, PNG, WebP ou HEIC.",
  "Reason.PICTURE_NOT_FOUND": "Cette image n’existe plus.",
  "Reason.PLAN_FEATURE_MISSING": "Le forfait du groupe n’inclut pas cette fonctionnalité.",
  "Reason.PLAN_LIMIT_REACHED": "Le groupe a atteint la limite de son forfait.",
  "Reason.POST_NOT_FOUND": "Cet article de blog n’existe plus.",
  "Reason.REVISION_NOT_FOUND": "Cette version précédente n’existe plus.",
  "Reason.PROVIDER_ERROR": "Le prestataire de paiement n’a pas répondu. Réessayez.",
  "Reason.PROVIDER_PROOF_REQUIRED":
    "Reconnectez-vous avec l’une de vos méthodes de connexion, puis transférez la propriété dans les minutes qui suivent.",
  "Reason.REQUEST_ORIGIN_INVALID":
    "Impossible de vérifier l’origine de cette requête. Rechargez la page et réessayez.",
  "Reason.ROLE_INSUFFICIENT": "Votre rôle dans ce groupe ne le permet pas.",
  "Reason.ROLE_TOO_HIGH": "Le rôle d’un jeton ne peut pas dépasser le vôtre.",
  "Reason.SAME_GROUP": "C’est déjà dans ce groupe.",
  "Reason.SEARCH_RATE_LIMITED": "Trop de recherches. Patientez une minute et réessayez.",
  "Reason.SEARCH_TOO_SLOW":
    "La recherche a pris trop de temps. Essayez avec moins de mots ou avec d’autres.",
  "Reason.SEAT_PRICE_NOT_ACCEPTED":
    "Confirmez que chaque nouveau membre s’ajoute à la facture du groupe.",
  "Reason.SHARE_NOT_FOUND": "Ce partage n’existe plus.",
  "Reason.SIGN_UP_CLOSED":
    "Sur ce serveur, on ne peut créer un compte que sur invitation. Demandez une invitation à un membre.",
  "Reason.SIGN_UP_CODES_UNAVAILABLE":
    "Nous ne pouvons pas envoyer de codes d’inscription par e-mail pour le moment. Réessayez plus tard.",
  "Reason.SLUG_LOCKED":
    "L’adresse est verrouillée une fois l’article publié. Utilisez « Changer l’URL » pour la changer.",
  "Reason.SLUG_TAKEN": "Cette adresse est déjà prise. Choisissez-en une autre.",
  "Reason.SLUG_UNCHANGED": "C’est déjà l’adresse actuelle.",
  "Reason.SUBSCRIBE_TICKET_REFUSED":
    "Le formulaire n’était pas prêt, rien n’a donc été envoyé. Patientez quelques secondes, puis réessayez.",
  "Reason.SOURCE_NOT_FOUND": "Cette source n’existe plus.",
  "Reason.TAG_LIMIT_REACHED":
    "Ce groupe a atteint le nombre maximal d’étiquettes. Supprimez-en une d’abord.",
  "Reason.TAG_NAME_TAKEN": "Une étiquette porte déjà ce nom.",
  "Reason.TAG_NOT_FOUND": "Cette étiquette n’existe plus.",
  "Reason.TOKEN_ALREADY_REVOKED": "Ce jeton était déjà révoqué.",
  "Reason.TOKEN_INVALID":
    "Le jeton ou l’autorisation de l’application est introuvable, a été révoqué ou a expiré.",
  "Reason.TOKEN_NOT_FOUND": "Ce jeton n’existe plus.",
  "Reason.CREDENTIALS_NOT_FOUND": "Ces identifiants n’existent plus.",
  "Reason.TOKEN_SCOPE": "Ce jeton n’a pas l’autorisation de faire cela.",
  "Reason.TOO_MANY": "La limite est atteinte. Supprimez-en un d’abord.",
  "Reason.TOO_MANY_CHANNELS":
    "Il n’y a plus de place pour d’autres canaux. Supprimez-en un d’abord.",
  "Reason.TOO_MANY_LINKS": "Il n’y a plus de place pour d’autres liens. Retirez-en un d’abord.",
  "Reason.TOO_MANY_TOKENS":
    "Vous avez atteint la limite commune aux jetons et aux applications approuvées. Révoquez un jeton ou l’accès d’une application, puis réessayez.",
  "Reason.TOO_MANY_CREDENTIALS":
    "Il n’y a plus de place pour d’autres identifiants. Supprimez-en d’abord.",
  "Reason.TOO_SOON": "Vous l’avez demandé il y a moins d’un jour. Réessayez demain.",
  "Reason.FILES_OFF":
    "Les fichiers ne sont pas configurés sur ce serveur : impossible d’envoyer ou de télécharger quoi que ce soit.",
  "Reason.TRACKING_OFF": "Les liens de suivi nécessitent l’adresse du site web.",
  "Reason.AI_OFF":
    "Écrire des publications nécessite un modèle de langage, et aucun n’est configuré sur ce serveur.",
  "Reason.AI_BUDGET_SPENT":
    "Le catalogue a atteint sa limite de rédaction de publications sur 30 jours. Réessayez plus tard.",
  "Reason.AI_FAILED": "Le modèle n’a pas écrit la publication. Réessayez plus tard.",
  "Reason.UNKNOWN_PLAN": "Ce forfait n’existe pas.",
  "Reason.UNKNOWN_PRODUCT":
    "Ce produit n’est plus en vente. Rechargez la page pour voir ce que vous pouvez acheter.",
  "Reason.UPLOADS_PENDING": "Attendez d’abord la fin des imports en cours.",
  "Reason.UPLOAD_BUDGET": "Vous avez atteint la limite d’imports par heure. Réessayez plus tard.",
  "Reason.UPLOAD_NOT_FOUND": "Cet import n’existe plus.",
  "Reason.UTM_SOURCE_TAKEN": "Un autre canal utilise déjà cette étiquette de source.",
  "Reason.USER_NOT_ACTIVE": "Ce compte n’est pas actif.",
  "Reason.VERSION_CONFLICT":
    "Quelqu’un d’autre a modifié cet élément. Rechargez pour voir ses modifications.",
  "Reason.VIDEO_ALREADY_SENT":
    "Un canal a déjà envoyé cette vidéo, elle ne peut donc plus être retirée.",
  "Reason.VIDEO_CHANGES_REQUESTED":
    "Des modifications de la vidéo de cet article sont demandées. Envoyez une nouvelle version ou annulez la demande, puis approuvez.",
  "Reason.VIDEO_CUT_CHANGED":
    "Une nouvelle version est arrivée depuis que vous avez regardé celle-ci. Regardez la nouvelle, puis approuvez-la.",
  "Reason.VIDEO_NOT_APPROVED":
    "Cette vidéo est un brouillon, il n’y a donc pas d’approbation à retirer.",
  "Reason.VIDEO_NOT_DRAFT":
    "Cette vidéo est approuvée ou publiée. Envoyez une nouvelle version pour modifier son texte.",
  "Reason.VIDEO_NO_REVIEW":
    "Cette version n’a pas de relecture, ses coupes ne peuvent donc pas être modifiées ici. Renvoyez la vidéo avec sa relecture.",
  "Reason.VIDEO_NOT_FOUND":
    "Cet article n’a pas encore de vidéo de ce type. Envoyez-en une d’abord.",
  "Reason.expired": "Ce lien a expiré.",
  "Reason.invalid": "Ce lien n’est pas valide.",
  "Reason.limited": "Trop de tentatives. Patientez un moment et réessayez.",
  "Reason.not-recognised": "Nous ne reconnaissons pas ce lien.",
  "Reason.provider_refused": "Le prestataire de paiement a refusé l’opération. Rien n’a changé.",
  "Reason.result_unknown":
    "Le prestataire de paiement ne nous a pas répondu. Consultez la page de facturation avant de réessayer.",
  "Reason.validation": "Certains champs sont à corriger. Vérifiez-les et réessayez.",
  "Reason.TRANSLATION_INVALID":
    "Cet article ne peut pas être une traduction de celui-ci. Choisissez un article original dans une autre langue, ou aucun.",
} satisfies Catalog
