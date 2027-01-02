import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Founding.month": "{price} par mois",
  "Founding.year": "{price} par an",
  "Founding.memberMonth": "{price} par membre et par mois",
  "Founding.memberYear": "{price} par membre et par an",
  "Founding.either": "{month} ou {year}",
  "Founding.orYear": "ou {price}",
  "Founding.regular": "prix normal",
  "Founding.offer": "Tarif fondateur : places restantes, {count} sur {places}.",
  "Founding.kept": "Gardez ce tarif tant que vous restez abonné avec le même rythme de facturation",
  "Founding.faqQuestion": "Qu’est-ce que le tarif fondateur ?",
  "Founding.faqAnswer":
    "Les {places} premiers groupes payants paient {price}, au lieu de {regular}. Ils gardent ce tarif tant qu’ils restent abonnés. Il prend fin définitivement si l’abonnement s’arrête ou s’ils passent du mensuel à l’annuel ou l’inverse. Le nombre de places restantes est le vrai. Un paiement en cours réserve une place pendant {minutes} minutes ; le nombre peut donc remonter.",
  "Pricing.title": "Tarifs de Seed : un starter SaaS gratuit sous licence MIT",
  "Pricing.description":
    "Seed est gratuit sous licence MIT, sans offre payante. Le faire tourner coûte un serveur Linux au prix de votre hébergeur, plus les services que vous activez.",
  "Pricing.crumb": "Tarifs",
  "Pricing.savingMember":
    "{plan} coûte {monthly} par mois ou {yearly} par an et par membre. Chaque membre économise {saving} par rapport au paiement mensuel.",
  "Pricing.saving":
    "{plan} coûte {monthly} par mois ou {yearly} par an : {saving} de moins qu’en payant chaque mois.",
  "PricingFaq.paidQuestion": "Existe-t-il une version payante de Seed ?",
  "PricingFaq.paidAnswer":
    "Non. Pas d’offre pro, pas de clé de licence, aucune fonctionnalité réservée. Si vous voulez de l’aide, faites appel à moi : mon temps est la seule chose que je vends.",
  "PricingFaq.serverQuestion": "Combien coûte un serveur ?",
  "PricingFaq.serverAnswer":
    "Ce que votre hébergeur facture pour une machine Linux avec Docker. Seed n’a aucun frais par utilisateur ou par requête.",
  "PricingFaq.oweQuestion":
    "Est-ce que je dois quelque chose si mon produit rapporte de l’argent ?",
  "PricingFaq.oweAnswer":
    "Non. La licence MIT demande seulement de conserver sa mention de copyright et de licence avec le code.",
  "PricingFaq.mvpQuestion": "D’où vient le prix de {price} ?",
  "PricingFaq.mvpAnswer":
    "C’est le prix de départ d’un MVP typique : inscription, paiements, une API, un espace d’administration et le déploiement. Votre devis dépend de vos fonctionnalités et il est fixé avant le début du travail.",
  "PricingFaq.mvpLink": "Comment se déroule la création d’un MVP",
  "PricingFaq.referralQuestion": "Est-ce que je gagne quelque chose en invitant un ami ?",
  "PricingFaq.referralAnswer":
    "Oui, avec un forfait payant dans l’application : partagez votre lien de parrainage, et les deux groupes obtiennent un mois offert dès que le groupe de votre ami paie. Seed lui-même reste gratuit.",
  "PricingHero.eyebrow": "Tarifs",
  "PricingHero.title": "Seed est gratuit. Voici ce que coûte son hébergement.",
  "PricingHero.lead":
    "Seed est un starter SaaS gratuit sous licence MIT, sans offre payante et sans compte. Vous ne payez que le serveur que vous louez et des services facultatifs comme Stripe.",
  "PricingFaq.title": "À propos du prix",
  "PricingWays.eyebrow": "Ce que vous payez",
  "PricingWays.title": "Trois façons d’utiliser Seed, et ce que chacune coûte",
  "PricingWays.lead":
    "Seed n’a ni offre payante ni clé de licence. Je gagne ma vie en développant des produits clients dessus : le code reste donc gratuit.",
  "PricingWays.useTitle": "Utiliser Seed vous-même",
  "PricingWays.useUnit": "Licence MIT, sans compte",
  "PricingWays.useText":
    "Tout le code source sous licence MIT, toutes les fonctionnalités, toutes les mises à jour. Autant de produits que vous voulez, commerciaux ou non, projets clients compris.",
  "PricingWays.runTitle": "Le faire tourner en production",
  "PricingWays.runPrice": "Un serveur",
  "PricingWays.runUnit": "au prix de votre hébergeur",
  "PricingWays.runAction": "Lire le guide de déploiement",
  "PricingWays.runText":
    "Seed tourne sur un serveur Linux que vous louez ; plusieurs produits peuvent le partager. Stripe, un fournisseur d’e-mail et la connexion avec Google ou GitHub sont facultatifs, et chacun vous facture directement.",
  "PricingWays.hireTitle": "Me confier la création de votre produit sur Seed",
  "PricingWays.hirePrice": "À partir de {price}",
  "PricingWays.hireUnit": "un produit en ligne en {weeks} minimum",
  "PricingWays.hireAction": "Voir comment ça marche",
  "PricingWays.hireText":
    "Votre produit, de l’idée à la mise en ligne, sur des serveurs à votre nom. Un devis adapté à votre périmètre avant tout début de travail.",
  "PricingWays.other":
    "Les autres prestations sont aussi affichées en toute transparence : une session stratégique de 60 minutes coûte {session}, et le travail en continu {hourly} de l’heure ou à partir de {retainer} par mois. Un prix « à partir de » devient un devis ferme après un appel gratuit, avant tout début de travail, et tout changement de périmètre fait d’abord l’objet de son propre devis.",
  "DemoPlans.eyebrow": "La facturation, en action",
  "DemoPlans.title": "Les forfaits de la démo : un exemple de la facturation que vous obtenez",
  "DemoPlans.noticeTitle": "Ce ne sont pas les prix de Seed",
  "DemoPlans.notice":
    "Ce sont les forfaits de l’application de démo, lus depuis son catalogue de forfaits, pour que vous puissiez essayer le paiement, les périodes d’essai et la facturation par membre. La démo vous ouvre un compte invité ; le paiement vous demande d’abord d’ajouter une méthode de connexion. Votre produit définit ses propres forfaits dans un seul fichier, <code>libs/domain/billing</code>.",
  "DemoPlans.choose": "Essayer dans la démo",
  "DemoPlans.chooseName": "Essayer dans la démo : {name}",
  "DemoPlans.recommended": "Recommandé",
  "DemoPlans.member": "membre",
  "DemoPlans.trial": {
    "one": "{count} jour offert",
    "many": "Les {count} premiers jours offerts",
    "other": "Les {count} premiers jours offerts",
  },
  "DemoPlans.start":
    "Dans la démo, vous démarrez avec le forfait Gratuit et changez de forfait sur la page de facturation de votre groupe.",
  "DemoPlans.tax": "Les prix incluent la TVA et les taxes sur les ventes applicables.",
  "DemoPlan.freeDescription": "Pour faire des essais.",
  "DemoPlan.freeNotes": "Jusqu’à 10 notes par groupe",
  "DemoPlan.freeMembers": "Jusqu’à 3 membres par groupe",
  "DemoPlan.freeFiles": "100 fichiers, 200 Mo par groupe",
  "DemoPlan.freeGroups": "Jusqu’à 3 groupes Gratuit par personne",
  "DemoPlan.proDescription": "Pour un groupe qui en dépend.",
  "DemoPlan.proBilled": "Facturé par membre, propriétaire compris",
  "DemoPlan.proNotes": "Notes illimitées",
  "DemoPlan.proFiles": "Fichiers illimités, 10 Go au total",
  "DemoPlan.proMembers": "Jusqu’à 50 membres",
  "DemoPlan.proRoles": "Promouvoir des membres au rôle d’éditeur ou d’administrateur",
  "Catalog.title": "Catalogue",
  "Catalog.intro": "Tout ce que nous vendons, avec les prix, les tailles et les couleurs.",
  "Catalog.categories": "Catégories",
  "Catalog.all": "Tout",
  "Catalog.empty": "Rien en vente pour le moment",
  "Catalog.emptyLead": "Les nouveaux articles apparaissent ici dès qu’ils sont prêts.",
  "Catalog.categoryIntro": "{category} : prix, tailles et couleurs.",
  "CatalogItem.intro": "{item} : prix, tailles et couleurs.",
  "CatalogItem.photos": "Photos",
  "CatalogItem.material": "Matière",
  "CatalogItem.fit": "Coupe",
  "CatalogItem.care": "Entretien",
  "CatalogItem.inStock": "{choice} : en stock",
  "CatalogItem.soldOut": "{choice} : épuisé",
} satisfies Catalog
