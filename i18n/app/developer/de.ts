import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "ApiDocsLink.newTab": ", öffnet in einem neuen Tab",
  "ApiTokenNewScreen.title": "Neues API-Token",
  "ApiTokenNewScreen.copyTitle": "Kopiere dein Token",
  "ApiTokenNewScreen.back": "Zurück zu API-Tokens und Apps",
  "ApiTokenNewScreen.intro":
    "Mit einem Token kann ein Skript über die API auf eine Gruppe zugreifen.",
  "ApiTokenNewScreen.docs": "API-Dokumentation lesen",
  "ApiTokenNewScreen.loadingGroups": "Deine Gruppen werden geladen …",
  "ApiTokenNewScreen.noGroup": "Du bist in keiner Gruppe, für die du ein Token erstellen kannst.",
  "ApiTokenNewScreen.backToProfile": "Zurück zum Profil",
  "ApiTokenNewScreen.offlineTitle": "Du bist offline",
  "ApiTokenNewScreen.offline":
    "Zum Erstellen eines Tokens brauchst du eine Verbindung. Versuche es noch einmal, wenn du wieder online bist.",
  "ApiTokenNewScreen.name": "Name",
  "ApiTokenNewScreen.nameHint": "Damit du deine Tokens auseinanderhältst, etwa „Backup-Skript“.",
  "ApiTokenNewScreen.nameMissing": "Gib einen Namen ein.",
  "ApiTokenNewScreen.group": "Gruppe",
  "ApiTokenNewScreen.access": "Zugriff",
  "ApiTokenNewScreen.expiresAfter": "Gültig für",
  "ApiTokenNewScreen.days": {
    "one": "{count} Tag",
    "other": "{count} Tage",
  },
  "ApiTokenNewScreen.never": "Unbegrenzt",
  "ApiTokenNewScreen.password": "Dein Passwort",
  "ApiTokenNewScreen.passwordHint":
    "Ein Token funktioniert ohne dein Passwort, deshalb fragen wir danach, bevor wir eins erstellen.",
  "ApiTokenNewScreen.passwordMissing": "Gib dein Passwort ein, um ein Token zu erstellen.",
  "ApiTokenNewScreen.createFailed":
    "Das Token konnte nicht erstellt werden. Versuche es noch einmal.",
  "ApiTokenNewScreen.cancel": "Abbrechen",
  "ApiTokenNewScreen.creating": "Wird erstellt …",
  "ApiTokenNewScreen.create": "Token erstellen",
  "ApiTokenNewScreen.copyNow":
    "Kopiere dieses Token jetzt und bewahre es sicher auf. Du kannst es danach nicht mehr sehen.",
  "ApiTokenNewScreen.copy": "Token kopieren",
  "ApiTokenNewScreen.copied": "Token kopiert",
  "ApiTokenNewScreen.sendAs": "Sende es als <code>{header}</code>.",
  "ApiTokenNewScreen.yourToken": "dein-token",
  "ApiTokenNewScreen.quickStart": "Zum Schnellstart",
  "ApiTokenNewScreen.done": "Fertig",
  "ApiTokenNewView.leaveTitle": "Gehen, ohne zu kopieren?",
  "ApiTokenNewView.leaveMessage": "Dieses Token kannst du danach nicht mehr sehen.",
  "ApiTokenNewView.leave": "Gehen",
  "ApiTokenNewView.stay": "Bleiben",
  "ApiTokenNewView.discardTitle": "Änderungen verwerfen?",
  "ApiTokenNewView.discardMessage": "Du hast dieses Token noch nicht erstellt.",
  "ApiTokenNewView.discard": "Änderungen verwerfen",
  "ApiTokenNewView.keepEditing": "Weiter bearbeiten",
  "ApiTokens.failed":
    "Deine Tokens und Apps konnten nicht geladen oder geändert werden. Versuche es noch einmal.",
  "ApiTokens.savedCopyTitle": "Gespeicherte Kopie deiner Tokens und Apps",
  "ApiTokens.savedCopyBody":
    "Der Server ist nicht erreichbar. Du siehst die auf diesem Gerät gespeicherte Liste vom {time}. Was seitdem hinzugefügt oder widerrufen wurde, fehlt.",
  "ApiTokens.connectApp": "App verbinden",
  "ApiTokens.new": "Neues Token",
  "ApiTokens.howToUse": "So nutzt du ein Token",
  "ApiTokens.loading": "Deine Tokens und Apps werden geladen …",
  "ApiTokens.emptyTitle": "Noch hat nichts Zugriff",
  "ApiTokens.emptyText":
    "Erstelle ein Token für ein Skript oder verbinde eine App wie Claude oder Gemini. Jedes davon arbeitet in einer Gruppe.",
  "ApiTokens.revokeFailed": "„{name}“ konnte nicht widerrufen werden. {reason}",
  "ApiTokens.stillApproved":
    "Die App wurde mehrmals freigegeben und hat noch Zugriff. Widerrufe ihn in der Liste.",
  "ApiTokens.alreadyEnded": "„{name}“ hat keinen Zugriff mehr. Es gibt nichts mehr zu widerrufen.",
  "ApiTokens.revokeNamed": "Widerrufen<name>: {name}</name>",
  "ApiTokens.appBadge": "App",
  "ApiTokens.selfNamed": "Nennt sich „<name>{selfName}</name>“",
  "ApiTokens.passwordRevokes":
    "Wenn du dein Passwort änderst oder zurücksetzt, werden alle Tokens und Apps widerrufen.",
  "ApiTokens.revokeTitle": "„<name>{name}</name>“ widerrufen?",
  "ApiTokens.revokeMessage":
    "Alles, was dieses Token nutzt, funktioniert ab sofort nicht mehr. Das lässt sich nicht rückgängig machen.",
  "ApiTokens.revoke": "Widerrufen",
  "ApiTokens.revokeAppTitle": "Zugriff von „<name>{name}</name>“ widerrufen?",
  "ApiTokens.revokeAppMessage":
    "Sie kann deine Gruppe ab sofort nicht mehr nutzen. Was sie schon gelesen hat, bleibt bei der Firma dahinter. Um sie wieder zu nutzen, verbinde sie erneut.",
  "ApiTokens.revokeApp": "Zugriff widerrufen",
  "ApiTokens.cancel": "Abbrechen",
  "ApiTokens.readWrite": "Lesen und schreiben",
  "ApiTokens.readOnly": "Nur lesen",
  "ApiTokens.expires": "Läuft ab <date>{date}</date>",
  "ApiTokens.neverExpires": "Läuft nie ab",
  "ApiTokens.lastUsed": "Zuletzt genutzt <when>{when}</when>",
  "ApiTokens.neverUsed": "Noch nie genutzt",
  "AppCredentials.title": "App-Zugangsdaten",
  "AppCredentials.text":
    "Jede Client ID und jedes Client secret, die du für eine App erstellt hast.",
  "AppCredentials.redirect": "Leitet dich zurück zu <host>{redirectHost}</host>",
  "AppCredentials.created": "Erstellt am <date>{date}</date>",
  "AppCredentials.deleteFailed": "„{name}“ konnte nicht gelöscht werden. {reason}",
  "AppCredentials.alreadyDeleted": "Die Zugangsdaten „{name}“ sind schon gelöscht.",
  "AppCredentials.deleteNamed": "Löschen<name>: {name}</name>",
  "AppCredentials.deleteTitle": "Zugangsdaten „<name>{name}</name>“ löschen?",
  "AppCredentials.deleteMessage":
    "Die App, die sie nutzt, verliert sofort den Zugriff. Das lässt sich nicht rückgängig machen, aber du kannst neue erstellen.",
  "AppCredentials.delete": "Zugangsdaten löschen",
  "AppCredentials.cancel": "Abbrechen",
  "AppCredentials.failed":
    "Deine App-Zugangsdaten konnten nicht geladen oder gelöscht werden. Versuche es noch einmal.",
  "AppNewScreen.title": "App verbinden",
  "AppNewScreen.back": "Zurück zu API-Tokens und Apps",
  "AppNewScreen.intro":
    "Lass einen KI-Assistenten wie Claude oder Gemini auf eine deiner Gruppen zugreifen. Du gibst ihn frei, bevor er etwas lesen kann.",
  "AppNewScreen.docs": "So verbindest du eine App",
  "AppNewScreen.noGroupText": "Eine App arbeitet in einer Gruppe, und du bist in keiner.",
  "AppNewScreen.addressTitle": "1. Serveradresse kopieren",
  "AppNewScreen.addressText":
    "Füge sie in der App dort ein, wo sie nach einer Serveradresse oder URL fragt.",
  "AppNewScreen.address": "Serveradresse",
  "AppNewScreen.copyAddress": "Adresse kopieren",
  "AppNewScreen.addressEnough":
    "Wenn die App sonst nichts verlangt, bist du hier fertig. Sie leitet dich zu einer Seite weiter, auf der du sie freigibst.",
  "AppNewScreen.credentialsTitle": "2. Zugangsdaten erstellen, falls die App sie verlangt",
  "AppNewScreen.credentialsText":
    "Manche Apps, zum Beispiel Gemini, verlangen auch eine Client ID und ein Client secret.",
  "AppNewScreen.name": "Name",
  "AppNewScreen.nameHint": "Die App, die du verbindest, zum Beispiel „Gemini“.",
  "AppNewScreen.nameMissing": "Gib einen Namen ein.",
  "AppNewScreen.redirect": "Weiterleitungsadresse",
  "AppNewScreen.redirectHint":
    "Die App zeigt sie an, oft als „Redirect URI“. Kopiere sie genau so.",
  "AppNewScreen.redirectMissing": "Gib die Weiterleitungsadresse ein, die die App anzeigt.",
  "AppNewScreen.redirectInvalid": "Gib die vollständige Adresse ein, beginnend mit https://.",
  "AppNewScreen.password": "Dein Passwort",
  "AppNewScreen.passwordHint":
    "Bestätigt, dass du es bist, bevor die Zugangsdaten erstellt werden.",
  "AppNewScreen.passwordMissing": "Gib dein Passwort ein, um Zugangsdaten zu erstellen.",
  "AppNewScreen.noPassword":
    "Dieses Konto hat kein Passwort. Lege zuerst eines in deinem Profil fest.",
  "AppNewScreen.cancel": "Abbrechen",
  "AppNewScreen.create": "Zugangsdaten erstellen",
  "AppNewScreen.creating": "Wird erstellt …",
  "AppNewScreen.limit":
    "Du kannst höchstens {max} Paare von Zugangsdaten gleichzeitig haben. Lösche eines, das du nicht mehr brauchst, und versuche es noch einmal.",
  "AppNewScreen.createFailed":
    "Die Zugangsdaten konnten nicht erstellt werden. Versuche es noch einmal.",
  "AppNewScreen.answerLost":
    "Keine Antwort vom Server. Die Zugangsdaten wurden möglicherweise erstellt. Sieh in deinem Profil nach, bevor du es noch einmal versuchst.",
  "AppNewScreen.offline":
    "Du brauchst eine Verbindung, um Zugangsdaten zu erstellen. Versuche es noch einmal, wenn du wieder online bist.",
  "AppNewScreen.copyTitle": "Kopiere deine Zugangsdaten",
  "AppNewScreen.copyNow":
    "Kopiere das Client secret jetzt. Du kannst es später nicht mehr ansehen.",
  "AppNewScreen.clientId": "Client ID",
  "AppNewScreen.copyId": "Client ID kopieren",
  "AppNewScreen.clientSecret": "Client secret",
  "AppNewScreen.copySecret": "Client secret kopieren",
  "AppNewScreen.copied": "Kopiert",
  "AppNewScreen.copyFailed": "Kopieren fehlgeschlagen. Markiere den Text und kopiere ihn selbst.",
  "AppNewScreen.next":
    "Füge alle drei Werte in der App ein und verbinde sie. Sie leitet dich zu einer Seite weiter, auf der du sie freigibst.",
  "AppNewScreen.lostSecret":
    "Das Secret später verloren? Lösche diese Zugangsdaten und erstelle neue.",
  "AppNewScreen.done": "Fertig",
  "AppNewView.leaveMessage":
    "Du kannst das Client secret nicht noch einmal ansehen. Ohne das Secret musst du diese Zugangsdaten löschen und neue erstellen.",
  "AppNewView.discardMessage": "Du hast diese Zugangsdaten noch nicht erstellt.",
} satisfies Catalog
