import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupImport.notes": {
    "one": "{count} Notiz",
    "other": "{count} Notizen",
  },
  "GroupImport.tags": {
    "one": "{count} Tag",
    "other": "{count} Tags",
  },
  "GroupImport.settings": "Einstellungen",
  "GroupImport.newerVersion":
    "Diese Datei stammt aus einer neueren Version der App. Aktualisiere die App oder exportiere noch einmal aus einer passenden Version.",
  "GroupImport.notExport": "Das ist keine Exportdatei einer Gruppe.",
  "GroupImport.tooLarge": "Die Datei ist größer als {size} MB.",
  "GroupImport.uploading": "Datei wird hochgeladen …",
  "GroupImport.checking": "Datei wird geprüft …",
  "GroupImport.contains": "Enthält: {contents}.",
  "GroupImport.skipped": "Nicht importiert, weil sie in dieser App ausgeschaltet sind: {contents}.",
  "GroupImport.refused": "Diese Datei lässt sich nicht importieren. Es wurde nichts gespeichert.",
  "GroupImport.unchecked": "Die Datei konnte nicht geprüft werden.",
  "GroupImport.title": "Gruppe importieren",
  "GroupImport.back": "Zurück zu den Gruppen",
  "GroupImport.intro":
    "Erstelle eine neue Gruppe aus einer Exportdatei. Anhänge werden nicht wiederhergestellt. Deine bestehenden Gruppen bleiben unverändert.",
  "GroupImport.offlineTitle": "Du bist offline",
  "GroupImport.offline":
    "Zum Prüfen und Importieren einer Datei brauchst du eine Verbindung. Deine Datei bleibt ausgewählt.",
  "GroupImport.file": "Exportdatei",
  "GroupImport.fileHint": "Eine aus einer Gruppe exportierte .json-Datei, bis {size} MB.",
  "GroupImport.fileHintAnySize": "Eine aus einer Gruppe exportierte .json-Datei, egal wie groß.",
  "GroupImport.browse": "Datei auswählen",
  "GroupImport.chooseAnother": "Andere Datei auswählen",
  "GroupImport.retry": "Erneut versuchen",
  "GroupImport.uncertain":
    "Der Import konnte nicht bestätigt werden. „{name}“ ist vielleicht schon in deinen Gruppen.",
  "GroupImport.checkGroups": "Gruppen prüfen",
  "GroupImport.uncheckedHint":
    "Prüfe deine Verbindung und versuche es noch einmal. Es wurde nichts gespeichert.",
  "GroupImport.more": {
    "one": "und {count} weiteres",
    "other": "und {count} weitere",
  },
  "GroupImport.planTitle": "Diese Datei ist zu groß für den Tarif einer neuen Gruppe",
  "GroupImport.plan": {
    "one":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Notiz erlaubt. Diese Datei enthält {notes}.",
    "other":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Notizen erlaubt. Diese Datei enthält {notes}.",
  },
  "GroupImport.planNotes": {
    "one":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Notiz erlaubt. Diese Datei enthält mehr.",
    "other":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Notizen erlaubt. Diese Datei enthält mehr.",
  },
  "GroupImport.planMembers": {
    "one":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Mitglied erlaubt. Diese Datei enthält mehr.",
    "other":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Mitglieder erlaubt. Diese Datei enthält mehr.",
  },
  "GroupImport.planFiles": {
    "one":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Datei erlaubt. Diese Datei enthält mehr.",
    "other":
      "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {count} Dateien erlaubt. Diese Datei enthält mehr.",
  },
  "GroupImport.planStorage":
    "Eine neue Gruppe startet im kostenlosen Tarif, der höchstens {size} MB an Dateien erlaubt. Diese Datei enthält mehr.",
  "GroupImport.failed":
    "Der Import wurde abgebrochen, es wurde nichts gespeichert. Versuche es noch einmal.",
  "GroupImport.name": "Name",
  "GroupImport.importing": "Wird importiert …",
  "GroupImport.submit": "Gruppe importieren",
  "GroupImport.imported": "Gruppe importiert",
  "GroupImport.importedBody": "{contents} in „{name}“ importiert.",
  "GroupImport.nameInvalid": "Gib der Gruppe einen Namen mit 1 bis 100 Zeichen.",
  "Import.title": "Import",
  "Import.file": "Datei",
  "Import.fileHint":
    "Eine {types}-Datei, bis {size} MB und {rows} Zeilen. Die erste Zeile darf die Spalten benennen.",
  "Import.optionsFirst": "Fülle zuerst die Felder oben aus.",
  "Import.browse": "Datei auswählen",
  "Import.tooLarge": "{name} ist größer als {size} MB.",
  "Import.wrongType": "{name} ist keine {types}-Datei.",
  "Import.uploading": "{file} wird hochgeladen…",
  "Import.uploadFailed": "Die Datei konnte nicht hochgeladen werden. Versuche es noch einmal.",
  "Import.recent": "Deine letzten Importe",
  "Import.statusReading": "Wird gelesen",
  "Import.statusReady": "Spalten zuordnen",
  "Import.statusRefused": "Noch nicht importiert",
  "Import.statusFailed": "Fehlgeschlagen",
  "Import.statusNeedsInput": "Wartet auf dich",
  "Import.statusCommitting": "Wird importiert",
  "Import.statusCommitted": "Importiert",
  "Import.statusUndone": "Rückgängig gemacht",
  "Import.reading": "{file} wird gelesen…",
  "Import.readFailed": "Diese Datei konnte nicht gelesen werden",
  "Import.chooseAnother": "Andere Datei auswählen",
  "Import.needsInput": "Diese Datei braucht noch etwas von dir",
  "Import.needsInputNoForm":
    "Diese Datei lässt sich hier nicht lesen. Wähle eine andere Datei aus.",
  "Import.readAgain": "Erneut lesen",
  "Import.readingAgain": "Wird erneut gelesen…",
  "Import.match": "Spalten zuordnen",
  "Import.checked": {
    "one": "{valid} von {count} Zeile kann importiert werden.",
    "other": "{valid} von {count} Zeilen können importiert werden.",
  },
  "Import.further": "Weiter unten in der Datei",
  "Import.line": "Zeile",
  "Import.emptyCell": "Leer",
  "Import.problem": "Problem",
  "Import.more": {
    "one": "und {count} weitere",
    "other": "und {count} weitere",
  },
  "Import.noValid": "Jede Zeile hat ein Problem. Korrigiere die Datei oder ändere die Spalten.",
  "Import.allSkipped": "Jede Zeile wird übersprungen, es würde also nichts importiert.",
  "Import.review": "Zeilen prüfen",
  "Import.reviewTable": "Die Zeilen der Datei",
  "Import.toImport": {
    "one": "{count} zum Importieren",
    "other": "{count} zum Importieren",
  },
  "Import.skipped": {
    "one": "{count} übersprungen",
    "other": "{count} übersprungen",
  },
  "Import.filter": "Welche Zeilen",
  "Import.filterAll": "Alle",
  "Import.filterToImport": "Zum Importieren",
  "Import.filterSkipped": "Übersprungen",
  "Import.reviewNone": "Hier sind keine Zeilen.",
  "Import.status": "Status",
  "Import.willImport": "Wird importiert",
  "Import.keep": "Trotzdem importieren",
  "Import.keepLine": "Trotzdem importieren, Zeile {line}",
  "Import.choiceLine": "{field}, Zeile {line}",
  "Import.showMore": {
    "one": "{count} weitere anzeigen",
    "other": "{count} weitere anzeigen",
  },
  "Import.committing": "Wird importiert…",
  "Import.leave": "Du kannst die Seite verlassen. Der Import läuft weiter.",
  "Import.leftOut": {
    "one": "{count} Zeile wurde wegen eines Problems ausgelassen.",
    "other": "{count} Zeilen wurden wegen Problemen ausgelassen.",
  },
  "Import.saveFailed": "Nichts wurde importiert",
  "Import.importAnother": "Andere Datei importieren",
  "Import.undo": "Import rückgängig machen",
  "Import.undoing": "Wird rückgängig gemacht…",
  "Import.cancel": "Abbrechen",
  "Import.cancelImport": "Import abbrechen",
  "Import.cancelling": "Wird abgebrochen…",
  "Import.cancelTitle": "Diesen Import abbrechen?",
  "Import.cancelText":
    "Die Datei und ihre Vorschau werden gelöscht. Daraus wurde nichts gespeichert.",
  "Import.cancelKeep": "Behalten",
  "Import.undone": "Import rückgängig gemacht",
  "Import.gone": "Diesen Import gibt es nicht mehr",
  "Import.goneText": "Eine Datei, die nie importiert wurde, wird nach einem Tag entfernt.",
  "Import.keptUntil": "Deine Datei und deine Auswahl bleiben bis {time} gespeichert.",
  "WaitingImport.title": "Dein Import wartet",
  "WaitingImport.text": "{file} kann jetzt importiert werden.",
  "WaitingImport.open": "Import fortsetzen",
  "Import.viewer":
    "Du bist Betrachter in {group}. Bitte einen Admin oder den Eigentümer um die Rolle Bearbeiter.",
  "Import.offline": "Du bist offline. Zum Importieren einer Datei brauchst du eine Verbindung.",
  "Import.failed": "Etwas ist schiefgelaufen, nichts wurde geändert. Versuche es noch einmal.",
  "ImportNotes.title": "Notizen importieren",
  "ImportNotes.fieldTitle": "Titel",
  "ImportNotes.fieldBody": "Text",
  "ImportNotes.submit": {
    "one": "{count} Notiz importieren",
    "other": "{count} Notizen importieren",
  },
  "ImportNotes.committing": {
    "one": "{count} Notiz wird importiert…",
    "other": "{count} Notizen werden importiert…",
  },
  "ImportNotes.committingUncounted": "Die Notizen werden importiert…",
  "ImportNotes.committed": {
    "one": "{count} Notiz importiert",
    "other": "{count} Notizen importiert",
  },
  "ImportNotes.undoTitle": {
    "one": "Die Notiz aus diesem Import löschen?",
    "other": "Die {count} Notizen aus diesem Import löschen?",
  },
  "ImportNotes.undoText": {
    "one":
      "Sie kommen zu den gelöschten Notizen, wo jeder in der Gruppe sie {count} Tag lang wiederherstellen kann. Notizen, die du seit dem Import bearbeitet hast, werden auch gelöscht.",
    "other":
      "Sie kommen zu den gelöschten Notizen, wo jeder in der Gruppe sie {count} Tage lang wiederherstellen kann. Notizen, die du seit dem Import bearbeitet hast, werden auch gelöscht.",
  },
  "ImportNotes.undoConfirm": {
    "one": "{count} Notiz löschen",
    "other": "{count} Notizen löschen",
  },
  "ImportNotes.undone": {
    "one": "{count} Notiz ist jetzt bei den gelöschten Notizen.",
    "other": "{count} Notizen sind jetzt bei den gelöschten Notizen.",
  },
  "ImportNotes.showRemoved": "Gelöschte Notizen anzeigen",
  "ImportNotes.goTo": "Zu den Notizen",
  "ImportNotes.viewerTitle": "Du kannst hier keine Notizen importieren",
} satisfies Catalog
