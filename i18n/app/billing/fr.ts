import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Gratuit",
  "GroupBillingPanel.noPlan": "<plan>Aucun forfait</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "Un paiement a échoué. Pour conserver {plan}, mettez à jour votre carte avec « Changer de carte » d’ici {count} jour, avant le {date}.",
    "many":
      "Un paiement a échoué. Pour conserver {plan}, mettez à jour votre carte avec « Changer de carte » d’ici {count} jours, avant le {date}.",
    "other":
      "Un paiement a échoué. Pour conserver {plan}, mettez à jour votre carte avec « Changer de carte » d’ici {count} jours, avant le {date}.",
  },
  "GroupBillingPanel.paymentFailedFree":
    "Un paiement a échoué : le groupe est donc passé au forfait Gratuit. Mettez à jour votre carte avec « Changer de carte » pour retrouver {plan}.",
  "GroupBillingPanel.paymentFailedNoPlan":
    "Un paiement a échoué : le groupe n’a donc plus de forfait. Mettez à jour votre carte avec « Changer de carte » pour retrouver {plan}.",
  "GroupBillingPanel.offline": "Impossible de joindre le serveur. Réessayez.",
  "GroupBillingPanel.unreadable": "Impossible de charger le forfait",
  "GroupBillingPanel.unsafePage":
    "Le prestataire de paiement a renvoyé une adresse que cette application refuse d’ouvrir.",
  "GroupBillingPanel.checkoutUnreachable":
    "Impossible d’ouvrir la page de paiement Stripe. Vérifiez votre connexion et réessayez.",
  "GroupBillingPanel.portalUnreachable":
    "Impossible d’ouvrir la page de facturation Stripe. Vérifiez votre connexion et réessayez.",
  "GroupBillingPanel.title": "Facturation",
  "GroupBillingPanel.description":
    "Ce que <group>{group}</group> paie. Stripe gère la facturation.",
  "GroupBillingPanel.loading": "Chargement du forfait",
  "GroupBillingPanel.statusTrial": "Essai",
  "GroupBillingPanel.statusRenews": "Renouvellement le {date}",
  "GroupBillingPanel.statusEnds": "Se termine le {date}",
  "GroupBillingPanel.statusPaymentFailed": "Paiement échoué",
  "GroupBillingPanel.off": "Tous les groupes sont sur le forfait Gratuit.",
  "GroupBillingPanel.ownerOnly":
    "Seul <name>{name}</name>, propriétaire du groupe, peut modifier son forfait ou consulter les factures.",
  "GroupBillingPanel.ownerOnlyUnknown":
    "Seul le propriétaire du groupe peut modifier son forfait ou consulter les factures.",
  "GroupBillingPanel.price": "{plan} coûte {price} par membre et par mois.",
  "GroupBillingPanel.priceForGroup": {
    "one": "Avec {count} membre, <group>{group}</group> paierait {total} par mois.",
    "many": "Avec {count} membres, <group>{group}</group> paierait {total} par mois.",
    "other": "Avec {count} membres, <group>{group}</group> paierait {total} par mois.",
  },
  "GroupBillingPanel.opening": "Ouverture de Stripe…",
  "GroupBillingPanel.opensStripe": "(ouvre Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "Commencer l’essai gratuit de {count} jour",
    "many": "Commencer l’essai gratuit de {count} jours",
    "other": "Commencer l’essai gratuit de {count} jours",
  },
  "GroupBillingPanel.upgrade": "Passer à {plan}",
  "GroupBillingPanel.trialUsed": "Vous avez déjà utilisé votre essai gratuit sur un autre groupe.",
  "GroupBillingPanel.trialUsedOn":
    "Vous avez déjà utilisé votre essai gratuit sur le groupe <name>{name}</name>.",
  "GroupBillingPanel.finePrint":
    "Facturé chaque mois, par membre. Résiliez à tout moment et gardez {plan} jusqu’à la fin de la période.",
  "GroupBillingPanel.trialEnds": {
    "one": "L’essai se termine dans {count} jour, le {date}.",
    "many": "L’essai se termine dans {count} jours, le {date}.",
    "other": "L’essai se termine dans {count} jours, le {date}.",
  },
  "GroupBillingPanel.trialThen":
    "Ensuite, <group>{group}</group> paiera {total} par mois, sauf si vous résiliez.",
  "GroupBillingPanel.seats": {
    "one": "{total} par mois, pour {count} membre à {price} chacun, propriétaire compris.",
    "many": "{total} par mois, pour {count} membres à {price} chacun, propriétaire compris.",
    "other": "{total} par mois, pour {count} membres à {price} chacun, propriétaire compris.",
  },
  "GroupBillingPanel.ending":
    "{plan} se termine le {date}. Le groupe passera ensuite au forfait Gratuit.",
  "GroupBillingPanel.endingNoDate":
    "{plan} se termine à la fin de la période en cours. Le groupe passera ensuite au forfait Gratuit.",
  "GroupBillingPanel.endingNoPlan":
    "{plan} se termine le {date}. Le groupe n’aura ensuite plus de forfait.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "{plan} se termine à la fin de la période en cours. Le groupe n’aura ensuite plus de forfait.",
  "GroupBillingPanel.renew": "Renouveler {plan}",
  "GroupBillingPanel.gift": "Ce forfait vous est offert jusqu’au {date}.",
  "GroupBillingPanel.giftNoEnd": "Ce forfait vous est offert, sans date de fin.",
  "GroupBillingPanel.planHeading": "Forfait <plan>{plan}</plan>",
  "GroupBillingPanel.confirming":
    "Stripe confirme votre forfait. Cette page se mettra à jour d’elle-même.",
  "GroupBillingPanel.paymentMethod": "Moyen de paiement",
  "GroupBillingPanel.paymentMethodText": "La carte que Stripe débite pour ce forfait.",
  "GroupBillingPanel.changeCard": "Changer de carte",
  "GroupBillingPanel.invoices": "Factures",
  "GroupBillingPanel.invoicesText": "Factures et reçus du forfait, à consulter ou télécharger.",
  "GroupBillingPanel.viewInvoices": "Voir les factures",
  "GroupBillingPanel.cancelTitle": "Résilier {plan}",
  "GroupBillingPanel.cancelFree":
    "Aucun montant ne vous sera facturé si vous résiliez avant le {date}.",
  "GroupBillingPanel.cancelKeep": "Vous gardez {plan} jusqu’à la fin de la période.",
  "GroupBillingPanel.cancelPlan": "Résilier le forfait",
  "GroupBillingPanel.periodTitle": "Période de facturation",
  "GroupBillingPanel.monthly": "Mensuel",
  "GroupBillingPanel.yearly": "Annuel",
  "GroupBillingPanel.priceYear": "{plan} coûte {price} par membre et par an.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "Avec {count} membre, <group>{group}</group> paierait {total} par an.",
    "many": "Avec {count} membres, <group>{group}</group> paierait {total} par an.",
    "other": "Avec {count} membres, <group>{group}</group> paierait {total} par an.",
  },
  "GroupBillingPanel.saving": "{amount} de moins qu’en payant chaque mois.",
  "GroupBillingPanel.savingMember": "{amount} de moins par membre qu’en payant chaque mois.",
  "GroupBillingPanel.finePrintYear":
    "Facturé chaque année, par membre. Résiliez à tout moment et gardez {plan} jusqu’à la fin de la période.",
  "GroupBillingPanel.trialThenYear":
    "Ensuite, <group>{group}</group> paiera {total} par an, sauf si vous résiliez.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} par an, pour {count} membre à {price} chacun, propriétaire compris.",
    "many": "{total} par an, pour {count} membres à {price} chacun, propriétaire compris.",
    "other": "{total} par an, pour {count} membres à {price} chacun, propriétaire compris.",
  },
  "GroupBillingPanel.periodMonthly":
    "Vous payez chaque mois. À l’année, c’est {price} par an, soit {saving} de moins.",
  "GroupBillingPanel.periodYearly": "Vous payez chaque année. Au mois, c’est {price} par mois.",
  "GroupBillingPanel.periodHint":
    "Stripe vous indique ce que vous payez aujourd’hui avant que vous confirmiez.",
  "GroupBillingPanel.switchYearly": "Passer à l’annuel",
  "GroupBillingPanel.switchMonthly": "Passer au mensuel",
  "GroupBillingPanel.startHeading": "Commencez avec <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "par mois",
  "GroupBillingPanel.unitYear": "par an",
  "GroupBillingPanel.unitMemberMonth": "par membre et par mois",
  "GroupBillingPanel.unitMemberYear": "par membre et par an",
  "FoundingPrice.offer": "Tarif fondateur : places restantes, {count} sur {places}.",
  "FoundingPrice.offerKept":
    "Conservé tant que vous restez abonné avec ce rythme de facturation. Si vous résiliez et que votre forfait prend fin, ou si vous changez de rythme de facturation, vous perdez ce tarif définitivement.",
  "FoundingPrice.regular": "prix normal",
  "FoundingPrice.month": "{price} par mois",
  "FoundingPrice.year": "{price} par an",
  "FoundingPrice.memberMonth": "{price} par membre et par mois",
  "FoundingPrice.memberYear": "{price} par membre et par an",
  "FoundingPrice.keptMonth": "Tarif fondateur, conservé tant que vous payez au mois.",
  "FoundingPrice.keptYear": "Tarif fondateur, conservé tant que vous payez à l’année.",
  "FoundingPrice.soldOutTitle": "Plus aucune place fondateur",
  "FoundingPrice.soldOutText":
    "La dernière place a été prise avant l’ouverture de votre paiement. {plan} coûte désormais {amount}. Rien ne vous a été débité.",
  "FoundingPrice.holdFailed": "Nous n’avons pas pu réserver de place. Réessayez.",
  "FoundingPrice.continueAt": "Continuer à {amount}",
  "FoundingPrice.periodMonthly": "Vous payez chaque mois. À l’année, c’est {price} par an.",
  "FoundingPrice.switchWarning": "Changer met fin définitivement à votre tarif fondateur.",
  "FoundingPrice.cancelWarning": "Si vous vous réabonnez plus tard, vous paierez le prix normal.",
  "FoundingPrice.renew": "Renouvelez avant le {date} pour garder {amount}.",
  "GroupBillingPanel.wholeGroup": {
    "one": "Pour tout le groupe, jusqu’à {count} membre.",
    "many": "Pour tout le groupe, jusqu’à {count} membres.",
    "other": "Pour tout le groupe, jusqu’à {count} membres.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "Pour tout le groupe.",
  "GroupBillingPanel.continueToPayment": "Passer au paiement",
  "GroupBillingPanel.priceFlat": "{plan} coûte {price} par mois pour tout le groupe.",
  "GroupBillingPanel.priceFlatYear": "{plan} coûte {price} par an pour tout le groupe.",
  "GroupBillingPanel.finePrintFlat":
    "Facturé chaque mois. Résiliez à tout moment et gardez {plan} jusqu’à la fin de la période.",
  "GroupBillingPanel.finePrintFlatYear":
    "Facturé chaque année. Résiliez à tout moment et gardez {plan} jusqu’à la fin de la période.",
  "GroupBillingPanel.refund": {
    "one": "Vous avez changé d’avis ? Demandez un remboursement complet sous {count} jour.",
    "many": "Vous avez changé d’avis ? Demandez un remboursement complet sous {count} jours.",
    "other": "Vous avez changé d’avis ? Demandez un remboursement complet sous {count} jours.",
  },
  "GroupBillingPanel.yearlyOffer": "Ou {price} par an, soit {amount} de moins.",
  "GroupBillingPanel.yearlyOfferMember":
    "Ou {price} par membre et par an, soit {amount} de moins par membre.",
  "GroupBillingPanel.continueToPaymentYear": "Passer au paiement annuel",
  "GroupBillingPanel.upgradeYear": "Passer à {plan} en annuel",
  "GroupBillingPanel.renewsYear":
    "{amount} aujourd’hui, puis {amount} chaque année, jusqu’à ce que vous résiliiez.",
  "GroupBillingPanel.renewsYearTrial": {
    "one":
      "Gratuit pendant {count} jour, puis {amount} chaque année, jusqu’à ce que vous résiliiez.",
    "many":
      "Gratuit pendant {count} jours, puis {amount} chaque année, jusqu’à ce que vous résiliiez.",
    "other":
      "Gratuit pendant {count} jours, puis {amount} chaque année, jusqu’à ce que vous résiliiez.",
  },
  "GroupBillingPanel.renewsMonth":
    "{amount} aujourd’hui, puis {amount} chaque mois, jusqu’à ce que vous résiliiez.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one":
      "Gratuit pendant {count} jour, puis {amount} chaque mois, jusqu’à ce que vous résiliiez.",
    "many":
      "Gratuit pendant {count} jours, puis {amount} chaque mois, jusqu’à ce que vous résiliiez.",
    "other":
      "Gratuit pendant {count} jours, puis {amount} chaque mois, jusqu’à ce que vous résiliiez.",
  },
  "GroupBillingPanel.joinInstead":
    "Vous voulez rejoindre le groupe de quelqu’un d’autre ? Demandez à son propriétaire un lien d’invitation au lieu de payer.",
  "ReferralLink.title": "Inviter un ami",
  "ReferralLink.description":
    "Partagez votre lien. Quand un ami s’inscrit avec ce lien et paie, vous obtenez tous les deux un mois offert.",
  "ReferralLink.label": "Votre lien de parrainage",
  "ReferralLink.copy": "Copier le lien",
  "ReferralLink.copied": "Lien copié",
  "GroupPurchases.title": "Achats ponctuels",
  "GroupPurchases.description": "Chaque achat est un paiement unique, sans autre débit ensuite.",
  "GroupPurchases.bought": "Les achats de <group>{group}</group>.",
  "GroupPurchases.boughtMember":
    "Les achats de <group>{group}</group>. Seul le propriétaire du groupe peut acheter.",
  "GroupPurchases.buy": "Acheter",
  "GroupPurchases.buyLabel": "Acheter {product} (ouvre Stripe)",
  "GroupPurchases.total": "Stripe affiche le total avant le paiement.",
  "GroupPurchases.history": "Historique des achats",
  "GroupPurchases.confirming":
    "Si vous avez payé, votre achat apparaîtra ici dès que Stripe aura confirmé le paiement. Cela peut prendre quelques jours. Consultez votre historique d’achats avant de payer à nouveau.",
  "GroupPurchases.checkHistory": "Consultez les derniers achats de « {group} ».",
  "PurchaseList.credits": "Pack de crédits",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Remboursé le {date}",
  "PlanOffer.heading": "{name}, payé une fois",
  "PlanOffer.covers": {
    "one":
      "Tout ce que contient l’abonnement, pour tout le groupe, jusqu’à {count} membre. Payez une fois, sans renouvellement.",
    "many":
      "Tout ce que contient l’abonnement, pour tout le groupe, jusqu’à {count} membres. Payez une fois, sans renouvellement.",
    "other":
      "Tout ce que contient l’abonnement, pour tout le groupe, jusqu’à {count} membres. Payez une fois, sans renouvellement.",
  },
  "PlanOffer.coversNoCap":
    "Tout ce que contient l’abonnement, pour tout le groupe. Payez une fois, sans renouvellement.",
  "PlanOffer.until": "{now} jusqu’au {date} (UTC), puis {price}.",
  "PlanOffer.onSaleUntil": "{now} jusqu’au {date} (UTC).",
  "PlanOffer.subscribed":
    "Si vous faites cet achat, votre abonnement prend fin à la fin de la période en cours et ne sera plus débité.",
  "PlanOffer.subscribedUntil":
    "Si vous faites cet achat, votre abonnement prend fin le {date} et ne sera plus débité.",
  "PlanOffer.alreadyCancelled":
    "Votre abonnement est déjà résilié et prend fin le {date}. Il ne sera plus débité.",
  "PlanOffer.pastDue":
    "Si vous faites cet achat, votre abonnement prend fin le {date} et n’est pas renouvelé. D’ici là, Stripe peut encore tenter d’encaisser le paiement qui a échoué.",
  "PlanOffer.confirming":
    "Si vous avez payé, cette page se mettra à jour toute seule dès que Stripe aura confirmé le paiement. Cela peut prendre quelques jours, ne payez donc pas une seconde fois.",
  "PlanOffer.done": "Paiement confirmé",
  "PlanOffer.doneText": "« {group} » a désormais le forfait {plan}.",
  "PlanOffer.buy": "Acheter {product}",
  "OwnedPlan.text": "Payé une seule fois, sans renouvellement.",
  "OwnedPlan.ending": "Votre abonnement prend fin le {date} et ne sera plus débité.",
  "OwnedPlan.pastDue":
    "Votre abonnement prend fin le {date} et n’est pas renouvelé. D’ici là, Stripe peut encore tenter d’encaisser le paiement qui a échoué.",
  "OwnedPlan.cancelTitle": "Résilier votre abonnement",
  "OwnedPlan.cancelButton": "Résilier l’abonnement",
  "OwnedPlan.cancelKeepsPlan":
    "Ce groupe a déjà {plan}, la résiliation ne lui fait donc rien perdre.",
  "PurchaseList.quantity": "Quantité\u00a0: {count}",
  "PurchaseList.limit": {
    "one": "Seul {count} achat est affiché, le plus récent.",
    "many": "Les {count} d’achats les plus récents sont affichés.",
    "other": "Les {count} achats les plus récents sont affichés.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Votre essai {plan} de {count} jour a commencé",
    "many": "Votre essai {plan} de {count} jours a commencé",
    "other": "Votre essai {plan} de {count} jours a commencé",
  },
  "GroupBillingView.trialUntil": "« {group} » bénéficie de {plan} jusqu’au {date}.",
  "GroupBillingView.paid": "Vous êtes passé à {plan}",
  "GroupBillingView.paidText": "Stripe a confirmé le paiement pour « {group} ».",
  "PlanRefusalNotice.notesTitle": "{group} a atteint sa limite de notes",
  "PlanRefusalNotice.notesTitleUnnamed": "Ce groupe a atteint sa limite de notes",
  "PlanRefusalNotice.membersTitle": "{group} a atteint sa limite de membres",
  "PlanRefusalNotice.membersTitleUnnamed": "Ce groupe a atteint sa limite de membres",
  "PlanRefusalNotice.filesTitle": "{group} a atteint sa limite de fichiers",
  "PlanRefusalNotice.filesTitleUnnamed": "Ce groupe a atteint sa limite de fichiers",
  "PlanRefusalNotice.storageTitle": "{group} a utilisé tout son espace de stockage",
  "PlanRefusalNotice.storageTitleUnnamed": "Ce groupe a utilisé tout son espace de stockage",
  "PlanRefusalNotice.notesText": {
    "one":
      "Son forfait autorise jusqu’à {count} note. Les notes existantes restent lisibles et modifiables.",
    "many":
      "Son forfait autorise jusqu’à {count} notes. Les notes existantes restent lisibles et modifiables.",
    "other":
      "Son forfait autorise jusqu’à {count} notes. Les notes existantes restent lisibles et modifiables.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "Ce fichier contient plus de notes que le forfait du groupe {group} ne peut en accueillir",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "Ce fichier contient plus de notes que le forfait de ce groupe ne peut en accueillir",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "Le forfait autorise jusqu’à {count} note. Rien n’a été importé.",
    "many": "Le forfait autorise jusqu’à {count} notes. Rien n’a été importé.",
    "other": "Le forfait autorise jusqu’à {count} notes. Rien n’a été importé.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "Son forfait autorise jusqu’à {count} membre.",
    "many": "Son forfait autorise jusqu’à {count} membres.",
    "other": "Son forfait autorise jusqu’à {count} membres.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "Son forfait autorise jusqu’à {count} fichier pour l’ensemble des notes. Retirez un fichier d’une note pour libérer de la place.",
    "many":
      "Son forfait autorise jusqu’à {count} fichiers pour l’ensemble des notes. Retirez un fichier d’une note pour libérer de la place.",
    "other":
      "Son forfait autorise jusqu’à {count} fichiers pour l’ensemble des notes. Retirez un fichier d’une note pour libérer de la place.",
  },
  "PlanRefusalNotice.storageText": "Son forfait n’a plus de place pour d’autres fichiers.",
  "PlanRefusalNotice.rolesTitle": "Promouvoir des membres nécessite un forfait payant",
  "PlanRefusalNotice.rolesText":
    "Avec le forfait de ce groupe, vous pouvez abaisser le rôle d’un membre ou le retirer, mais pas le promouvoir.",
  "PlanRefusalNotice.openBilling": "Ouvrir l’onglet Facturation",
  "PlanRefusalNotice.askOwner": "Demandez au propriétaire du groupe de changer de forfait.",
  "PlanRefusalNotice.noNotesTitle": "Le forfait du groupe {group} n’inclut pas les notes",
  "PlanRefusalNotice.noNotesTitleUnnamed": "Le forfait de ce groupe n’inclut pas les notes",
  "PlanRefusalNotice.noNotesText": "Choisissez un forfait pour commencer à ajouter des notes.",
  "PlanRefusalNotice.noMembersTitle": "Le forfait du groupe {group} n’inclut pas d’autres membres",
  "PlanRefusalNotice.noMembersTitleUnnamed":
    "Le forfait de ce groupe n’inclut pas d’autres membres",
  "PlanRefusalNotice.noMembersText": "Choisissez un forfait pour commencer à ajouter des membres.",
  "PlanRefusalNotice.noFilesTitle": "Le forfait du groupe {group} n’inclut pas les fichiers",
  "PlanRefusalNotice.noFilesTitleUnnamed": "Le forfait de ce groupe n’inclut pas les fichiers",
  "PlanRefusalNotice.noFilesText": "Choisissez un forfait pour commencer à ajouter des fichiers.",
  "SeatPriceConfirm.hint":
    "Chaque nouveau membre ajoute {price} par mois : un membre de plus fait passer le groupe de {now} à {next}. La différence pour le reste de la période sera facturée sur la prochaine facture.",
  "SeatPriceConfirm.hintYear":
    "Chaque nouveau membre ajoute {price} par an : un membre de plus fait passer le groupe de {now} à {next}. La différence pour le reste de la période sera facturée sur la prochaine facture.",
  "SeatPriceConfirm.accept":
    "J’accepte le prix plus élevé pour chaque personne qui rejoint le groupe",
  "SeatPriceConfirm.notInApp":
    "Chaque nouveau membre augmente la facture de ce groupe, vous ne pouvez donc pas inviter de membres dans cette application.",
} satisfies Catalog
