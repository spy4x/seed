import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "one": "{count} note",
    "many": "{count} notes",
    "other": "{count} notes",
  },
  "GroupImport.tags": {
    "one": "{count} étiquette",
    "many": "{count} étiquettes",
    "other": "{count} étiquettes",
  },
  "GroupImport.settings": "paramètres",
  "GroupImport.newerVersion":
    "Ce fichier provient d’une version plus récente de l’application. Mettez l’application à jour, ou exportez à nouveau depuis une version correspondante.",
  "GroupImport.notExport": "Ce n’est pas un fichier d’export de groupe.",
  "GroupImport.tooLarge": "Le fichier dépasse {size} Mo.",
  "GroupImport.uploading": "Envoi du fichier…",
  "GroupImport.checking": "Vérification du fichier…",
  "GroupImport.contains": "Contenu : {contents}.",
  "GroupImport.skipped": "Non importé, car désactivé dans cette application : {contents}.",
  "GroupImport.refused": "Ce fichier ne peut pas être importé. Rien n’a été enregistré.",
  "GroupImport.unchecked": "Impossible de vérifier le fichier.",
  "GroupImport.title": "Importer un groupe",
  "GroupImport.back": "Retour aux groupes",
  "GroupImport.intro":
    "Créez un nouveau groupe à partir d’un fichier d’export. Les pièces jointes ne seront pas restaurées. Vos groupes existants restent inchangés.",
  "GroupImport.offlineTitle": "Vous êtes hors ligne",
  "GroupImport.offline":
    "Il vous faut une connexion pour vérifier et importer un fichier. Votre fichier reste sélectionné.",
  "GroupImport.file": "Fichier d’export",
  "GroupImport.fileHint": "Un fichier .json exporté depuis un groupe, jusqu’à {size} Mo.",
  "GroupImport.fileHintAnySize":
    "Un fichier .json exporté depuis un groupe, de n’importe quelle taille.",
  "GroupImport.browse": "Choisir un fichier",
  "GroupImport.chooseAnother": "Choisir un autre fichier",
  "GroupImport.retry": "Réessayer",
  "GroupImport.uncertain":
    "Impossible de confirmer l’importation. « {name} » figure peut-être déjà dans vos groupes.",
  "GroupImport.checkGroups": "Vérifier les groupes",
  "GroupImport.uncheckedHint": "Vérifiez votre connexion et réessayez. Rien n’a été enregistré.",
  "GroupImport.more": {
    "one": "et {count} autre",
    "many": "et {count} autres",
    "other": "et {count} autres",
  },
  "GroupImport.planTitle": "Ce fichier est trop volumineux pour le forfait d’un nouveau groupe",
  "GroupImport.plan": {
    "one":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} note. Ce fichier en contient {notes}.",
    "many":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} notes. Ce fichier en contient {notes}.",
    "other":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} notes. Ce fichier en contient {notes}.",
  },
  "GroupImport.planNotes": {
    "one":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} note. Ce fichier en contient plus.",
    "many":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} notes. Ce fichier en contient plus.",
    "other":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui contient jusqu’à {count} notes. Ce fichier en contient plus.",
  },
  "GroupImport.planMembers": {
    "one":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} membre. Ce fichier en contient plus.",
    "many":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} membres. Ce fichier en contient plus.",
    "other":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} membres. Ce fichier en contient plus.",
  },
  "GroupImport.planFiles": {
    "one":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} fichier. Ce fichier en contient plus.",
    "many":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} fichiers. Ce fichier en contient plus.",
    "other":
      "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {count} fichiers. Ce fichier en contient plus.",
  },
  "GroupImport.planStorage":
    "Un nouveau groupe démarre avec le forfait Gratuit, qui autorise jusqu’à {size} Mo de fichiers. Ce fichier en contient plus.",
  "GroupImport.failed": "L’importation s’est arrêtée et rien n’a été enregistré. Réessayez.",
  "GroupImport.name": "Nom",
  "GroupImport.importing": "Importation…",
  "GroupImport.submit": "Importer le groupe",
  "GroupImport.imported": "Groupe importé",
  "GroupImport.importedBody": "Importé dans « {name} » : {contents}.",
  "GroupImport.nameInvalid": "Donnez au groupe un nom de 1 à 100 caractères.",
  "Import.title": "Importation",
  "Import.file": "Fichier",
  "Import.fileHint":
    "Un fichier {types}, jusqu’à {size} Mo et {rows} lignes. La première ligne peut nommer les colonnes.",
  "Import.optionsFirst": "Remplissez d’abord les champs ci-dessus.",
  "Import.browse": "Choisir un fichier",
  "Import.tooLarge": "{name} dépasse {size} Mo.",
  "Import.wrongType": "{name} n’est pas un fichier {types}.",
  "Import.uploading": "Envoi de {file}…",
  "Import.uploadFailed": "Impossible d’envoyer le fichier. Réessayez.",
  "Import.recent": "Vos imports récents",
  "Import.statusReading": "Lecture",
  "Import.statusReady": "Colonnes à associer",
  "Import.statusRefused": "Pas encore importé",
  "Import.statusFailed": "Échec",
  "Import.statusNeedsInput": "Attend votre réponse",
  "Import.statusCommitting": "Import en cours",
  "Import.statusCommitted": "Importé",
  "Import.statusUndone": "Annulé",
  "Import.reading": "Lecture de {file}…",
  "Import.readFailed": "Impossible de lire ce fichier",
  "Import.chooseAnother": "Choisir un autre fichier",
  "Import.needsInput": "Ce fichier a besoin de précisions de votre part",
  "Import.needsInputNoForm": "Impossible de lire ce fichier ici. Choisissez un autre fichier.",
  "Import.readAgain": "Relire",
  "Import.readingAgain": "Nouvelle lecture…",
  "Import.match": "Associez les colonnes",
  "Import.checked": {
    "one": "{valid} ligne sur {count} peut être importée.",
    "many": "{valid} lignes sur {count} peuvent être importées.",
    "other": "{valid} lignes sur {count} peuvent être importées.",
  },
  "Import.further": "Plus loin dans le fichier",
  "Import.line": "Ligne",
  "Import.emptyCell": "Vide",
  "Import.problem": "Problème",
  "Import.more": {
    "one": "et {count} autre",
    "many": "et {count} autres",
    "other": "et {count} autres",
  },
  "Import.noValid": "Chaque ligne a un problème. Corrigez le fichier ou changez les colonnes.",
  "Import.allSkipped": "Toutes les lignes sont ignorées, donc rien ne serait importé.",
  "Import.review": "Vérifiez les lignes",
  "Import.reviewTable": "Les lignes du fichier",
  "Import.toImport": {
    "one": "{count} à importer",
    "many": "{count} à importer",
    "other": "{count} à importer",
  },
  "Import.skipped": {
    "one": "{count} ignorée",
    "many": "{count} ignorées",
    "other": "{count} ignorées",
  },
  "Import.filter": "Quelles lignes",
  "Import.filterAll": "Toutes",
  "Import.filterToImport": "À importer",
  "Import.filterSkipped": "Ignorées",
  "Import.reviewNone": "Aucune ligne ici.",
  "Import.status": "Statut",
  "Import.willImport": "Sera importée",
  "Import.keep": "Importer quand même",
  "Import.keepLine": "Importer quand même, ligne {line}",
  "Import.choiceLine": "{field}, ligne {line}",
  "Import.showMore": {
    "one": "Afficher {count} de plus",
    "many": "Afficher {count} de plus",
    "other": "Afficher {count} de plus",
  },
  "Import.committing": "Import en cours…",
  "Import.leave": "Vous pouvez quitter cette page. L’import continue.",
  "Import.leftOut": {
    "one": "{count} ligne a été laissée de côté à cause d’un problème.",
    "many": "{count} lignes ont été laissées de côté à cause de problèmes.",
    "other": "{count} lignes ont été laissées de côté à cause de problèmes.",
  },
  "Import.saveFailed": "Rien n’a été importé",
  "Import.importAnother": "Importer un autre fichier",
  "Import.undo": "Annuler l’import",
  "Import.undoing": "Annulation…",
  "Import.cancel": "Annuler",
  "Import.cancelImport": "Abandonner l’import",
  "Import.cancelling": "Abandon en cours…",
  "Import.cancelTitle": "Abandonner cet import ?",
  "Import.cancelText": "Le fichier et son aperçu sont supprimés. Rien n’en a été enregistré.",
  "Import.cancelKeep": "Le garder",
  "Import.undone": "Import annulé",
  "Import.gone": "Cet import n’existe plus",
  "Import.goneText": "Un fichier jamais importé est supprimé au bout d’un jour.",
  "Import.keptUntil": "Votre fichier et vos choix sont conservés jusqu’au {time}.",
  "WaitingImport.title": "Votre import vous attend",
  "WaitingImport.text": "{file} est prêt à être importé.",
  "WaitingImport.open": "Reprendre l’import",
  "Import.viewer":
    "Vous êtes lecteur dans {group}. Demandez le rôle d’éditeur à un administrateur ou au propriétaire.",
  "Import.offline": "Vous êtes hors ligne. Il faut une connexion pour importer un fichier.",
  "Import.failed": "Un problème est survenu et rien n’a changé. Réessayez.",
  "ImportNotes.title": "Importer des notes",
  "ImportNotes.fieldTitle": "Titre",
  "ImportNotes.fieldBody": "Texte",
  "ImportNotes.submit": {
    "one": "Importer {count} note",
    "many": "Importer {count} notes",
    "other": "Importer {count} notes",
  },
  "ImportNotes.committing": {
    "one": "Import de {count} note…",
    "many": "Import de {count} notes…",
    "other": "Import de {count} notes…",
  },
  "ImportNotes.committingUncounted": "Import des notes…",
  "ImportNotes.committed": {
    "one": "{count} note importée",
    "many": "{count} notes importées",
    "other": "{count} notes importées",
  },
  "ImportNotes.undoTitle": {
    "one": "Supprimer {count} note de cet import ?",
    "many": "Supprimer les {count} notes de cet import ?",
    "other": "Supprimer les {count} notes de cet import ?",
  },
  "ImportNotes.undoText": {
    "one":
      "Elles passent dans les notes supprimées, où tout membre du groupe peut les restaurer pendant {count} jour. Les notes modifiées depuis l’import sont aussi supprimées.",
    "many":
      "Elles passent dans les notes supprimées, où tout membre du groupe peut les restaurer pendant {count} jours. Les notes modifiées depuis l’import sont aussi supprimées.",
    "other":
      "Elles passent dans les notes supprimées, où tout membre du groupe peut les restaurer pendant {count} jours. Les notes modifiées depuis l’import sont aussi supprimées.",
  },
  "ImportNotes.undoConfirm": {
    "one": "Supprimer {count} note",
    "many": "Supprimer {count} notes",
    "other": "Supprimer {count} notes",
  },
  "ImportNotes.undone": {
    "one": "{count} note est passée dans les notes supprimées.",
    "many": "{count} notes sont passées dans les notes supprimées.",
    "other": "{count} notes sont passées dans les notes supprimées.",
  },
  "ImportNotes.showRemoved": "Afficher les notes supprimées",
  "ImportNotes.goTo": "Aller aux notes",
  "ImportNotes.viewerTitle": "Vous ne pouvez pas importer de notes ici",
} satisfies Catalog
