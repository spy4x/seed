import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupActivity.forbidden": "Nur Admins und der Inhaber sehen die Aktivität.",
  "GroupActivity.forbiddenHint": "Frag einen Admin, wenn du wissen musst, was sich geändert hat.",
  "GroupActivity.loading": "Aktivität wird geladen …",
  "GroupActivity.empty": "Hier ist noch nichts passiert.",
  "GroupActivity.emptyHint":
    "Änderungen an der Gruppe, ihren Notizen und ihren Tags erscheinen hier.",
  "GroupActivity.emptyHintGroupOnly": "Änderungen an der Gruppe erscheinen hier.",
  "GroupActivity.loadingMore": "Wird geladen …",
  "GroupActivity.loadMore": "Mehr laden",
  "GroupActivity.openNote": "Notiz öffnen",
  "GroupActivity.openNoteNamed": "Notiz „{title}“ öffnen",
  "GroupActivity.supportTeam": "Support-Team",
  "GroupActivity.deletedUser": "Gelöschter Nutzer",
  "GroupActivity.someone": "Jemand",
  "GroupActivity.roleUnknown": "Mitglied",
  "GroupActivity.created": "<who>{who}</who> hat die Gruppe erstellt",
  "GroupActivity.renamed": "<who>{who}</who> hat die Gruppe umbenannt",
  "GroupActivity.renamedFromTo":
    "<who>{who}</who> hat die Gruppe von „<value>{from}</value>“ in „<value>{to}</value>“ umbenannt",
  "GroupActivity.detailsUpdated":
    "<who>{who}</who> hat Beschreibung, Farbe oder Emoji der Gruppe geändert",
  "GroupActivity.timeZoneChanged":
    "<who>{who}</who> hat die Zeitzone von <value>{from}</value> auf <value>{to}</value> geändert",
  "GroupActivity.timeZoneChangedPlain": "<who>{who}</who> hat die Zeitzone geändert",
  "GroupActivity.deleted": "<who>{who}</who> hat die Gruppe gelöscht",
  "GroupActivity.restored": "<who>{who}</who> hat die Gruppe wiederhergestellt",
  "GroupActivity.roleChanged":
    "<who>{who}</who> hat die Rolle von <target>{target}</target> geändert",
  "GroupActivity.roleChangedSomeone": "<who>{who}</who> hat die Rolle eines Mitglieds geändert",
  "GroupActivity.roleChangedFromTo":
    "<who>{who}</who> hat die Rolle von <target>{target}</target> von {fromRole} auf {toRole} geändert",
  "GroupActivity.roleChangedFromToSomeone":
    "<who>{who}</who> hat die Rolle eines Mitglieds von {fromRole} auf {toRole} geändert",
  "GroupActivity.memberRemoved":
    "<who>{who}</who> hat <target>{target}</target> aus der Gruppe entfernt",
  "GroupActivity.memberRemovedSomeone": "<who>{who}</who> hat ein Mitglied aus der Gruppe entfernt",
  "GroupActivity.memberLeft": "<who>{who}</who> hat die Gruppe verlassen",
  "GroupActivity.ownershipTransferred":
    "<who>{who}</who> hat <target>{target}</target> zum Inhaber der Gruppe gemacht",
  "GroupActivity.ownershipTransferredSomeone":
    "<who>{who}</who> hat ein Mitglied zum Inhaber der Gruppe gemacht",
  "GroupActivity.invited": "<who>{who}</who> hat jemanden eingeladen",
  "GroupActivity.invitedAs": "<who>{who}</who> hat jemanden als {role} eingeladen",
  "GroupActivity.invitationAccepted": "<who>{who}</who> ist der Gruppe beigetreten",
  "GroupActivity.invitationRevoked": "<who>{who}</who> hat eine Einladung zurückgezogen",
  "GroupActivity.invitationDeclined": "<who>{who}</who> hat eine Einladung abgelehnt",
  "GroupActivity.dataMovedOut": {
    "one":
      "<who>{who}</who> hat alle Daten der Gruppe ({count} Eintrag) nach <value>{group}</value> verschoben",
    "other":
      "<who>{who}</who> hat alle Daten der Gruppe ({count} Einträge) nach <value>{group}</value> verschoben",
  },
  "GroupActivity.dataMovedOutElsewhere": {
    "one":
      "<who>{who}</who> hat alle Daten der Gruppe ({count} Eintrag) in eine andere Gruppe verschoben",
    "other":
      "<who>{who}</who> hat alle Daten der Gruppe ({count} Einträge) in eine andere Gruppe verschoben",
  },
  "GroupActivity.dataMovedOutUncounted":
    "<who>{who}</who> hat alle Daten der Gruppe (mehrere Einträge) nach <value>{group}</value> verschoben",
  "GroupActivity.dataMovedOutUncountedElsewhere":
    "<who>{who}</who> hat alle Daten der Gruppe (mehrere Einträge) in eine andere Gruppe verschoben",
  "GroupActivity.dataMovedIn": {
    "one":
      "<who>{who}</who> hat alle Daten einer anderen Gruppe ({count} Eintrag) hierher verschoben",
    "other":
      "<who>{who}</who> hat alle Daten einer anderen Gruppe ({count} Einträge) hierher verschoben",
  },
  "GroupActivity.dataMovedInUncounted":
    "<who>{who}</who> hat alle Daten einer anderen Gruppe (mehrere Einträge) hierher verschoben",
  "GroupActivity.exported": "<who>{who}</who> hat die Gruppe in eine Datei exportiert",
  "GroupActivity.imported": {
    "one": "<who>{who}</who> hat die Gruppe aus einer Exportdatei erstellt ({count} Eintrag)",
    "other": "<who>{who}</who> hat die Gruppe aus einer Exportdatei erstellt ({count} Einträge)",
  },
  "GroupActivity.importedUncounted":
    "<who>{who}</who> hat die Gruppe aus einer Exportdatei erstellt (mehrere Einträge)",
  "GroupActivity.noteCreated":
    "<who>{who}</who> hat die Notiz „<value>{title}</value>“ hinzugefügt",
  "GroupActivity.noteCreatedUntitled": "<who>{who}</who> hat eine Notiz hinzugefügt",
  "GroupActivity.noteDeleted": "<who>{who}</who> hat die Notiz „<value>{title}</value>“ gelöscht",
  "GroupActivity.noteDeletedUntitled": "<who>{who}</who> hat eine Notiz gelöscht",
  "GroupActivity.noteRestored":
    "<who>{who}</who> hat die Notiz „<value>{title}</value>“ wiederhergestellt",
  "GroupActivity.noteRestoredUntitled": "<who>{who}</who> hat eine Notiz wiederhergestellt",
  "GroupActivity.notesMovedOut": {
    "one": "<who>{who}</who> hat {count} Notiz nach <value>{group}</value> verschoben",
    "other": "<who>{who}</who> hat {count} Notizen nach <value>{group}</value> verschoben",
  },
  "GroupActivity.notesMovedOutElsewhere": {
    "one": "<who>{who}</who> hat {count} Notiz in eine andere Gruppe verschoben",
    "other": "<who>{who}</who> hat {count} Notizen in eine andere Gruppe verschoben",
  },
  "GroupActivity.notesMovedOutUncounted":
    "<who>{who}</who> hat einige Notizen nach <value>{group}</value> verschoben",
  "GroupActivity.notesMovedOutUncountedElsewhere":
    "<who>{who}</who> hat einige Notizen in eine andere Gruppe verschoben",
  "GroupActivity.notesMovedIn": {
    "one": "<who>{who}</who> hat {count} Notiz aus einer anderen Gruppe hierher verschoben",
    "other": "<who>{who}</who> hat {count} Notizen aus einer anderen Gruppe hierher verschoben",
  },
  "GroupActivity.notesMovedInUncounted":
    "<who>{who}</who> hat einige Notizen aus einer anderen Gruppe hierher verschoben",
  "GroupActivity.fileAdded":
    "<who>{who}</who> hat die Datei „<value>{name}</value>“ an „<value>{title}</value>“ angehängt",
  "GroupActivity.fileAddedNoNote":
    "<who>{who}</who> hat die Datei „<value>{name}</value>“ angehängt",
  "GroupActivity.fileAddedUnnamed":
    "<who>{who}</who> hat eine Datei an „<value>{title}</value>“ angehängt",
  "GroupActivity.fileAddedUnnamedNoNote": "<who>{who}</who> hat eine Datei angehängt",
  "GroupActivity.fileRemoved":
    "<who>{who}</who> hat die Datei „<value>{name}</value>“ aus „<value>{title}</value>“ entfernt",
  "GroupActivity.fileRemovedNoNote":
    "<who>{who}</who> hat die Datei „<value>{name}</value>“ entfernt",
  "GroupActivity.fileRemovedUnnamed":
    "<who>{who}</who> hat eine Datei aus „<value>{title}</value>“ entfernt",
  "GroupActivity.fileRemovedUnnamedNoNote": "<who>{who}</who> hat eine Datei entfernt",
  "GroupActivity.tagCreated": "<who>{who}</who> hat den Tag „<value>{name}</value>“ hinzugefügt",
  "GroupActivity.tagCreatedUnnamed": "<who>{who}</who> hat einen Tag hinzugefügt",
  "GroupActivity.tagRenamed":
    "<who>{who}</who> hat den Tag „<value>{from}</value>“ in „<value>{name}</value>“ umbenannt",
  "GroupActivity.tagChanged": "<who>{who}</who> hat den Tag „<value>{name}</value>“ geändert",
  "GroupActivity.tagChangedUnnamed": "<who>{who}</who> hat einen Tag geändert",
  "GroupActivity.tagRecoloured":
    "<who>{who}</who> hat die Farbe des Tags „<value>{name}</value>“ geändert",
  "GroupActivity.tagDeleted": "<who>{who}</who> hat den Tag „<value>{name}</value>“ gelöscht",
  "GroupActivity.tagDeletedUnnamed": "<who>{who}</who> hat einen Tag gelöscht",
  "GroupActivity.tagDeletedCarried": {
    "one":
      "<who>{who}</who> hat den Tag „<value>{name}</value>“ gelöscht, der an {count} Notiz hing",
    "other":
      "<who>{who}</who> hat den Tag „<value>{name}</value>“ gelöscht, der an {count} Notizen hing",
  },
  "GroupActivity.tagDeletedUnnamedCarried": {
    "one": "<who>{who}</who> hat einen Tag gelöscht, der an {count} Notiz hing",
    "other": "<who>{who}</who> hat einen Tag gelöscht, der an {count} Notizen hing",
  },
  "GroupActivity.unknown": "<who>{who}</who> hat etwas in der Gruppe geändert",
  "GroupActivity.loadFailed": "Die Aktivität konnte nicht geladen werden",
  "GroupActivity.loadMoreFailed": "Weitere Aktivität konnte nicht geladen werden",
  "GroupEditor.back": "Zurück zu den Gruppen",
  "GroupEditor.newTitle": "Neue Gruppe",
  "GroupEditor.title": "Gruppe",
  "GroupEditor.loading": "Gruppe wird geladen …",
  "GroupEditor.missing": "Diese Gruppe gibt es nicht.",
  "GroupEditor.missingHint": "Vielleicht wurde sie gelöscht, oder du bist kein Mitglied.",
  "GroupEditor.cancelSubscriptionFirst": "Kündige zuerst ihr Abo",
  "GroupEditor.onlyGroup": "Das ist deine einzige Gruppe",
  "GroupEditor.switch": "Zu dieser Gruppe wechseln",
  "GroupEditor.transfer": "Inhaberschaft übertragen",
  "GroupEditor.export": "Als JSON exportieren",
  "GroupEditor.exportHint":
    "Nur diese Datei kannst du wieder importieren. Angehängte Dateien sind nicht enthalten.",
  "GroupEditor.exportSpreadsheets": "Als Tabellen exportieren",
  "GroupEditor.exportSpreadsheetsHint":
    "ZIP-Datei für Tabellen-Apps oder die Buchhaltung. Angehängte Dateien sind nicht enthalten.",
  "GroupEditor.exporting": "Wird vorbereitet …",
  "GroupEditor.offline": "Du bist offline",
  "GroupEditor.moveAll": "Alle Daten verschieben …",
  "GroupEditor.leave": "Gruppe verlassen",
  "GroupEditor.delete": "Gruppe löschen",
  "GroupEditor.memberCount": {
    "one": "{count} Mitglied",
    "other": "{count} Mitglieder",
  },
  "GroupEditor.memberCountLink": {
    "one": "{count} Mitglied – Reiter „Abrechnung“ öffnen",
    "other": "{count} Mitglieder – Reiter „Abrechnung“ öffnen",
  },
  "GroupEditor.memberCountOfLimit": {
    "one": "{used} von {count} Mitglied",
    "other": "{used} von {count} Mitgliedern",
  },
  "GroupEditor.memberCountOfLimitLink": {
    "one": "{used} von {count} Mitglied – Reiter „Abrechnung“ öffnen",
    "other": "{used} von {count} Mitgliedern – Reiter „Abrechnung“ öffnen",
  },
  "GroupEditor.tabGeneral": "Allgemein",
  "GroupEditor.tabMembers": "Mitglieder",
  "GroupEditor.tabBilling": "Abrechnung",
  "GroupEditor.tabActivity": "Aktivität",
  "GroupEditor.tabsLabel": "Über {name}",
  "GroupEditor.currentGroup": "deine aktuelle Gruppe",
  "GroupEditor.invite": "Einladen",
  "GroupEditor.exportRetry": "Erneut versuchen",
  "GroupEditor.exportFailed":
    "Die Datei konnte nicht erstellt werden. In deiner Gruppe hat sich nichts geändert.",
  "GroupEditor.transferTitle": "„{name}“ übertragen",
  "GroupEditor.moveAllTitle": "Alle Daten aus „{name}“ verschieben",
  "GroupEditor.close": "Schließen",
  "GroupEditor.cancel": "Abbrechen",
  "GroupEditor.leaveTitle": "„{name}“ verlassen?",
  "GroupEditor.leaveConfirmation":
    "Du verlierst sofort den Zugriff, auf allen Geräten. Was du geschrieben hast, bleibt in der Gruppe. Um zurückzukommen, muss dich jemand neu einladen.",
  "GroupEditor.deleteTitle": "„{name}“ löschen?",
  "GroupEditor.deleteConfirmation": {
    "one":
      "Die Gruppe verschwindet sofort für alle Mitglieder, mit allem, was darin ist. Wer sie gerade offen hat, wechselt in eine andere seiner Gruppen, und wer dann keine Gruppe mehr hat, bekommt eine neue, leere Gruppe namens „Personal“. Auf der Seite „Gruppen“ kannst du sie noch {count} Tag lang wiederherstellen. Danach ist sie mit allem Inhalt endgültig gelöscht.",
    "other":
      "Die Gruppe verschwindet sofort für alle Mitglieder, mit allem, was darin ist. Wer sie gerade offen hat, wechselt in eine andere seiner Gruppen, und wer dann keine Gruppe mehr hat, bekommt eine neue, leere Gruppe namens „Personal“. Auf der Seite „Gruppen“ kannst du sie noch {count} Tage lang wiederherstellen. Danach ist sie mit allem Inhalt endgültig gelöscht.",
  },
  "GroupEditor.optional": "Optional",
  "GroupEditor.offlineCreate":
    "Du kannst das schon ausfüllen, aber zum Erstellen der Gruppe brauchst du eine Verbindung.",
  "GroupEditor.offlineSave":
    "Du siehst die auf diesem Gerät gespeicherte Kopie. Zum Speichern von Änderungen brauchst du eine Verbindung.",
  "GroupEditor.name": "Name",
  "GroupEditor.description": "Beschreibung",
  "GroupEditor.descriptionCount": {
    "one": "{used} von {count} Zeichen",
    "other": "{used} von {count} Zeichen",
  },
  "GroupEditor.descriptionPlaceholder": "Wofür ist diese Gruppe da?",
  "GroupEditor.emoji": "Emoji",
  "GroupEditor.emojiHint": "Steht vor dem Namen der Gruppe.",
  "GroupEditor.colour": "Farbe",
  "GroupEditor.colourHint": "Hintergrund des Gruppensymbols.",
  "GroupEditor.discard": "Verwerfen",
  "GroupEditor.creating": "Wird erstellt …",
  "GroupEditor.saving": "Wird gespeichert …",
  "GroupEditor.create": "Gruppe erstellen",
  "GroupEditor.save": "Gruppe speichern",
  "GroupEditor.trialUsed":
    "Neue Gruppen starten im kostenlosen Tarif. Deine kostenlose Testphase hast du schon genutzt, ein bezahlter Tarif kostet hier also ab dem ersten Tag.",
  "GroupEditor.trial": {
    "one":
      "Neue Gruppen starten im kostenlosen Tarif. Deine {count}-tägige kostenlose Testphase gilt für die erste Gruppe, die du auf einen bezahlten Tarif umstellst.",
    "other":
      "Neue Gruppen starten im kostenlosen Tarif. Deine {count}-tägige kostenlose Testphase gilt für die erste Gruppe, die du auf einen bezahlten Tarif umstellst.",
  },
  "GroupEditor.readOnly": "Nur Admins und der Inhaber können die Angaben dieser Gruppe ändern.",
  "GroupEditor.timeZoneHint":
    "Tage und Monate beginnen hier um Mitternacht, für alle in der Gruppe.",
  "GroupEditor.timeZoneInvalid":
    "Diese Zeitzone kennen wir nicht. Wähle eine andere aus der Liste.",
  "GroupEditor.timeZoneChangedElsewhere":
    "Jemand anderes hat das auf {zone} geändert, während du bearbeitet hast. Speichere, um deine zu nehmen, oder verwirf.",
  "GroupEditor.nameRequired": "Gib einen Namen ein.",
  "GroupEditor.nameInvalid": "Höchstens 100 Zeichen, ohne Zeilenumbrüche und unsichtbare Zeichen.",
  "GroupEditor.descriptionTooLong": {
    "one": "Höchstens {count} Zeichen.",
    "other": "Höchstens {count} Zeichen.",
  },
  "GroupEditor.emojiInvalid": "Nimm ein einzelnes Emoji, etwa 🏕️, oder lass das Feld leer.",
  "GroupEditor.createFailed": "Die Gruppe konnte nicht erstellt werden. Versuche es noch einmal.",
  "GroupEditor.createOffline":
    "Zum Erstellen einer Gruppe brauchst du eine Verbindung. Versuche es noch einmal, wenn du wieder online bist.",
  "GroupEditor.saveOffline":
    "Zum Speichern einer Gruppe brauchst du eine Verbindung. Versuche es noch einmal, wenn du wieder online bist.",
  "GroupEditor.created": "Gruppe erstellt",
  "GroupEditor.createdBody": "„{name}“ ist jetzt deine aktuelle Gruppe.",
  "GroupEditor.saved": "Gruppe gespeichert",
  "GroupEditor.savedBody": "„{name}“ gespeichert.",
  "GroupEditor.savedBodyUnnamed": "Die Gruppe ist gespeichert.",
  "GroupEditor.discardTitle": "Änderungen verwerfen?",
  "GroupEditor.discardNew": "Du hast diese Gruppe noch nicht erstellt.",
  "GroupEditor.discardExisting": "Deine Änderungen an „{name}“ sind noch nicht gespeichert.",
  "GroupEditor.discardLeave": "Änderungen verwerfen",
  "GroupEditor.discardStay": "Weiter bearbeiten",
  "GroupEditor.discardExistingUnnamed":
    "Deine Änderungen an dieser Gruppe sind noch nicht gespeichert.",
  "GroupInvitations.viewersOnly":
    "Im Tarif dieser Gruppe können Einladungen nur Betrachter hinzufügen. Wechsle auf einen bezahlten Tarif, um auch Bearbeiter und Admins einzuladen.",
  "GroupInvitations.copyNow": "Kopiere diesen Link jetzt. Du siehst ihn nicht noch einmal.",
  "GroupInvitations.copyNowMailed":
    "Kopiere diesen Link jetzt. Du siehst ihn nicht noch einmal. Wir haben ihn auch per E-Mail verschickt.",
  "GroupInvitations.copyNowMailFailed":
    "Kopiere diesen Link jetzt. Du siehst ihn nicht noch einmal. Die E-Mail konnten wir nicht senden, teile den Link also selbst.",
  "GroupInvitations.copyLink": "Einladungslink kopieren",
  "GroupInvitations.linkCopied": "Link kopiert",
  "GroupInvitations.done": "Fertig",
  "GroupInvitations.formHint":
    "Wer den Link hat, kann mit dessen Rolle beitreten, bis er abläuft oder aufgebraucht ist. Offene Einladungen zählen nicht zum Mitgliederlimit des Tarifs, angenommene schon.",
  "GroupInvitations.role": "Rolle",
  "GroupInvitations.email": "E-Mail-Adresse (optional)",
  "GroupInvitations.emailHint":
    "Nur das Konto, das diese E-Mail-Adresse bestätigt hat, kann die Einladung annehmen, und sie gilt für genau eine Person.",
  "GroupInvitations.sendEmail": "Link an diese E-Mail-Adresse senden",
  "GroupInvitations.days": "Gültig für (Tage)",
  "GroupInvitations.uses": "Wie viele Personen beitreten können",
  "GroupInvitations.cancel": "Abbrechen",
  "GroupInvitations.creating": "Wird erstellt …",
  "GroupInvitations.create": "Einladung erstellen",
  "GroupInvitations.pending": "Offene Einladungen",
  "GroupInvitations.anyone": "Alle mit dem Link",
  "GroupInvitations.usage": {
    "one": "{uses} von {count} genutzt · läuft am <value>{date}</value> ab",
    "other": "{uses} von {count} genutzt · läuft am <value>{date}</value> ab",
  },
  "GroupInvitations.usageBy": {
    "one":
      "{uses} von {count} genutzt · läuft am <value>{date}</value> ab · von <name>{name}</name>",
    "other":
      "{uses} von {count} genutzt · läuft am <value>{date}</value> ab · von <name>{name}</name>",
  },
  "GroupInvitations.actions": "Aktionen für die Einladung: {who}",
  "GroupInvitations.revoke": "Zurückziehen",
  "GroupInvitations.revokeTitle": "Diese Einladung zurückziehen?",
  "GroupInvitations.revokeConfirmation":
    "Der Link für <value>{email}</value> funktioniert ab sofort nicht mehr. Wer damit schon beigetreten ist, bleibt in der Gruppe.",
  "GroupInvitations.revokeConfirmationLink":
    "Dieser Link funktioniert ab sofort nicht mehr. Wer damit schon beigetreten ist, bleibt in der Gruppe.",
  "GroupInvitations.opening": "Einladung wird geöffnet …",
  "GroupInvitations.unusable": "Diese Einladung kann nicht genutzt werden",
  "GroupInvitations.toGroups": "Zu deinen Gruppen",
  "GroupInvitations.invitedYou": "<name>{name}</name> hat dich eingeladen",
  "GroupInvitations.invitedYouSomeone": "<name>Jemand</name> hat dich eingeladen",
  "GroupInvitations.asRole": "als <role>{role}</role> · läuft am <value>{date}</value> ab",
  "GroupInvitations.joining": "Du trittst bei …",
  "GroupInvitations.accept": "Einladung annehmen",
  "GroupInvitations.acceptShort": "Annehmen",
  "GroupInvitations.decline": "Ablehnen",
  "GroupInvitations.forYou": "Einladungen für dich",
  "GroupInvitations.invitedYouAs": "<name>{name}</name> hat dich als {role} eingeladen",
  "GroupInvitations.invitedYouAsSomeone": "<name>Jemand</name> hat dich als {role} eingeladen",
  "GroupInvitations.declineNamed": "Einladung in {name} ablehnen",
  "GroupInvitations.acceptNamed": "Einladung in {name} annehmen",
  "GroupInvitations.verifyEmail": "E-Mail-Adresse bestätigen",
  "GroupInvitations.notForYou":
    "Diese Einladung ging an eine andere E-Mail-Adresse. Wenn es deine ist, bestätige sie zuerst in deinem <link>Profil</link>, oder melde dich mit dem Konto an, das sie verwendet.",
  "GroupInvitations.somethingWrong":
    "Die Einladung konnte nicht verarbeitet werden. Versuche es noch einmal.",
  "GroupInvitations.unreachable": "Der Server ist nicht erreichbar. Versuche es noch einmal.",
  "GroupMembers.unnamed": "Mitglied ohne Namen",
  "GroupMembers.title": "Mitglieder",
  "GroupMembers.titleCount": "Mitglieder ({total})",
  "GroupMembers.loading": "Mitglieder werden geladen …",
  "GroupMembers.cutOff": {
    "one": "Du siehst die ersten {shown} von {count} Mitglied.",
    "other": "Du siehst die ersten {shown} von {count} Mitgliedern.",
  },
  "GroupMembers.you": "du",
  "GroupMembers.guest": "Gast",
  "GroupMembers.waitingForDeletion": "Wartet auf Löschung",
  "GroupMembers.lastSeen": "Zuletzt aktiv <value>{when}</value>",
  "GroupMembers.saving": "Wird gespeichert …",
  "GroupMembers.actions": "Aktionen für {name}",
  "GroupMembers.makeViewer": "Zum Betrachter machen",
  "GroupMembers.makeEditor": "Zum Bearbeiter machen",
  "GroupMembers.makeAdmin": "Zum Admin machen",
  "GroupMembers.makeOwner": "Zum Inhaber machen",
  "GroupMembers.remove": "Aus der Gruppe entfernen",
  "GroupMembers.removeTitle": "{name} entfernen?",
  "GroupMembers.removeConfirm": "Mitglied entfernen",
  "GroupMembers.cancel": "Abbrechen",
  "GroupMembers.removeConfirmation":
    "Die Person verliert sofort den Zugriff, auf allen Geräten. Was sie geschrieben hat, bleibt in der Gruppe. Ist das ihre einzige Gruppe, bekommt sie eine neue, leere Gruppe namens „Personal“. Hat sie noch einen Einladungslink, kann sie damit über ein anderes Konto wieder beitreten – ziehe also auch diese Links zurück.",
  "GroupMembers.loadFailed": "Die Mitglieder konnten nicht geladen werden",
  "GroupMembers.roleFailed": "Die Rolle konnte nicht geändert werden",
  "GroupMembers.removeFailed": "Das Mitglied konnte nicht entfernt werden",
  "GroupMembers.leaveFailed": "Du konntest die Gruppe nicht verlassen",
  "GroupMoveAll.explanation":
    "Alle Notizen und Tags aus „<value>{name}</value>“ wandern in die Gruppe, die du auswählst, und die Mitglieder dieser Gruppe sehen sie nicht mehr. Die Mitglieder der anderen Gruppe sehen sie sofort. Jede Notiz behält ihren Bearbeitungsverlauf. Geht etwas schief, wird nichts verschoben.",
  "GroupMoveAll.to": "Alles verschieben nach",
  "GroupMoveAll.cancel": "Abbrechen",
  "GroupMoveAll.moving": "Wird verschoben …",
  "GroupMoveAll.submit": "Alles verschieben",
  "GroupMoveAll.notes": {
    "one": "{count} Notiz",
    "other": "{count} Notizen",
  },
  "GroupMoveAll.tags": {
    "one": "{count} Tag",
    "other": "{count} Tags",
  },
  "GroupMoveAll.done":
    "{notes} von „<value>{from}</value>“ nach „<value>{to}</value>“ verschoben. Gelöschte Notizen bleiben in dieser Gruppe und verschwinden mit ihr, wenn du sie löschst.",
  "GroupMoveAll.doneWithTags":
    "{notes} und {tags} von „<value>{from}</value>“ nach „<value>{to}</value>“ verschoben. Gelöschte Notizen bleiben in dieser Gruppe und verschwinden mit ihr, wenn du sie löschst.",
  "GroupMoveAll.doneUnnamed":
    "{notes} aus „<value>{from}</value>“ in die andere Gruppe verschoben. Gelöschte Notizen bleiben in dieser Gruppe und verschwinden mit ihr, wenn du sie löschst.",
  "GroupMoveAll.doneWithTagsUnnamed":
    "{notes} und {tags} aus „<value>{from}</value>“ in die andere Gruppe verschoben. Gelöschte Notizen bleiben in dieser Gruppe und verschwinden mit ihr, wenn du sie löschst.",
  "GroupMoveAll.keep": "Gruppe behalten",
  "GroupMoveAll.delete": "„{name}“ löschen …",
  "GroupMoveAll.failed": "Die Daten konnten nicht verschoben werden",
  "GroupPicker.label": "Gruppe: {name}",
  "GroupPicker.choose": "Gruppe auswählen",
  "GroupPicker.tip": "{name} · {role}",
  "GroupPicker.menu": "Gruppe wechseln",
  "GroupPicker.all": "Alle Gruppen",
  "GroupPicker.new": "Neue Gruppe",
  "GroupPicker.sheetHeading": "Gruppe",
  "GroupTransfer.explanation":
    "Die Person wird Inhaber, und du wirst Admin. Nur der Inhaber kann die Gruppe löschen, ihren Tarif verwalten oder sie weiter übertragen. Bevor du dein Konto löschen kannst, musst du jede Gruppe übertragen, die du mit anderen teilst.",
  "GroupTransfer.subscription":
    "Dein Abo endet am Ende des aktuellen Abrechnungszeitraums, und der neue Inhaber wählt einen Tarif.",
  "GroupTransfer.newOwner": "Neuer Inhaber",
  "GroupTransfer.typeName": "Gib „{name}“ zur Bestätigung ein",
  "GroupTransfer.password": "Dein Passwort",
  "GroupTransfer.cancel": "Abbrechen",
  "GroupTransfer.transferring": "Wird übertragen …",
  "GroupTransfer.transfer": "Inhaberschaft übertragen",
  "GroupTransfer.failed": "Die Gruppe konnte nicht übertragen werden",
  "GroupTransfer.unreachable": "Der Server ist nicht erreichbar. Versuche es noch einmal.",
  "GroupTransfer.tooManyAttempts":
    "Zu viele Versuche. Warte ein paar Minuten und versuche es dann noch einmal.",
  "GroupTransfer.somethingWrong":
    "Die Inhaberschaft konnte nicht übertragen werden. Versuche es noch einmal.",
  "Groups.title": "Gruppen",
  "Groups.new": "Neue Gruppe",
  "Groups.import": "Gruppe importieren …",
  "Groups.loading": "Gruppen werden geladen …",
  "Groups.retry": "Erneut versuchen",
  "Groups.empty": "Noch keine Gruppen",
  "Groups.emptyHint":
    "Alles, was du in eine Gruppe legst, teilst du mit den Leuten, die du einlädst.",
  "Groups.listLabel": "Deine Gruppen",
  "Groups.deleted": "Gelöschte Gruppen ({count})",
  "Groups.deletedHint": {
    "one":
      "Eine gelöschte Gruppe kannst du samt Inhalt noch {count} Tag lang wiederherstellen. Danach ist sie endgültig gelöscht.",
    "other":
      "Eine gelöschte Gruppe kannst du samt Inhalt noch {count} Tage lang wiederherstellen. Danach ist sie endgültig gelöscht.",
  },
  "Groups.restorableUntil": "Wiederherstellbar bis <value>{date}</value>",
  "Groups.restore": "Wiederherstellen",
  "Groups.restoreNamed": "{name} wiederherstellen",
  "Groups.restoring": "Wird wiederhergestellt …",
  "Groups.onlyYou": "Nur du",
  "Groups.members": {
    "one": "{count} Mitglied",
    "other": "{count} Mitglieder",
  },
  "Groups.current": "Aktuell",
  "Groups.currentNamed": "{name}, aktuelle Gruppe",
  "Groups.roleViewer": "Betrachter",
  "Groups.roleEditor": "Bearbeiter",
  "Groups.roleAdmin": "Admin",
  "Groups.roleOwner": "Inhaber",
  "Groups.loadFailed":
    "Wir konnten deine Gruppen nicht laden. Prüfe deine Verbindung und versuche es noch einmal.",
  "Groups.deleteFailed": "Die Gruppe konnte nicht gelöscht werden",
  "Groups.restoreFailed": "Die Gruppe konnte nicht wiederhergestellt werden",
  "InvitationNew.back": "Zurück zu den Mitgliedern",
  "InvitationNew.offline":
    "Zum Erstellen einer Einladung brauchst du eine Verbindung. Versuche es noch einmal, wenn du wieder online bist.",
  "InvitationNew.offlineTitle": "Du bist offline",
  "InvitationNew.copyTitle": "Kopiere deinen Einladungslink",
  "InvitationNew.title": "Neue Einladung",
  "InvitationNew.notAllowed": "Nur Admins und der Inhaber können Leute einladen.",
  "InvitationNew.backToGroup": "Zurück zur Gruppe",
  "InvitationNew.loading": "Gruppe wird geladen …",
  "InvitationNew.missing": "Diese Gruppe gibt es nicht.",
  "InvitationNew.missingHint": "Vielleicht wurde sie gelöscht, oder du bist kein Mitglied.",
  "InvitationNew.backToGroups": "Zurück zu den Gruppen",
  "InvitationNew.leaveTitle": "Gehen, ohne zu kopieren?",
  "InvitationNew.leaveMessage": "Diesen Link kannst du danach nicht mehr sehen.",
  "InvitationNew.leave": "Gehen",
  "InvitationNew.stay": "Bleiben",
  "InvitationNew.discardTitle": "Änderungen verwerfen?",
  "InvitationNew.discardMessage": "Du hast diese Einladung noch nicht erstellt.",
  "InvitationNew.discardLeave": "Änderungen verwerfen",
  "InvitationNew.discardStay": "Weiter bearbeiten",
  "NoGroup.loading": "Gruppe wird geladen …",
  "NoGroup.title": "Diese Gruppe gibt es nicht.",
  "NoGroup.back": "Zurück zu den Gruppen",
  "GroupSpreadsheets.readme":
    "Die Daten der Gruppe als Tabellen: eine CSV-Datei pro Art von Einträgen, in UTF-8 mit einer Kopfzeile. Datum und Uhrzeit stehen im Format ISO 8601, in UTC. Um die Gruppe in eine andere App mitzunehmen, lade stattdessen die JSON-Datei herunter: Nur sie lässt sich importieren.",
  "GroupSpreadsheets.notSpreadsheets": "Nicht als Tabelle verfügbar (in der JSON-Datei enthalten):",
  "FirstGroup.name": "Persönlich",
} satisfies Catalog
