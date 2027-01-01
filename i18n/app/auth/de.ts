import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "OAuthNotice.failed": "Diese Anmeldung hat nicht geklappt. Versuche es noch einmal.",
  "OAuthNotice.linked": "Verknüpft. Du kannst dich jetzt damit anmelden.",
  "OAuthNotice.linkExists": "Schon verknüpft. Du kannst dich wie bisher damit anmelden.",
  "OAuthNotice.linkTaken":
    "Nicht verknüpft: Dieses Konto ist hier schon mit einem anderen Konto verknüpft.",
  "OAuthNotice.busy": "Zu viele Versuche. Warte eine Minute und versuche es dann noch einmal.",
  "OAuthNotice.kept":
    "Anmeldemethode hinzugefügt. Du kannst dich damit jetzt auf jedem Gerät anmelden.",
  "OAuthNotice.guestTaken": "Diese Anmeldemethode gehört zu einem anderen Konto.",
  "PasswordResetScreen.forgotFailed": "Der Code konnte nicht gesendet werden",
  "PasswordResetScreen.resetFailed": "Das Passwort konnte nicht geändert werden",
  "PasswordResetScreen.sentTitle": "Gib den Code zum Zurücksetzen ein",
  "PasswordResetScreen.sent":
    "Falls es ein Konto mit <email>{email}</email> gibt, haben wir einen Code dorthin geschickt.",
  "PasswordResetScreen.forgotDescription": {
    "one":
      "Gib die E-Mail-Adresse ein, mit der du dich registriert hast. Wir schicken dir einen Code, mit dem du ein neues Passwort festlegst. Er gilt {count} Minute lang.",
    "other":
      "Gib die E-Mail-Adresse ein, mit der du dich registriert hast. Wir schicken dir einen Code, mit dem du ein neues Passwort festlegst. Er gilt {count} Minuten lang.",
  },
  "PasswordResetScreen.remembered": "Doch wieder eingefallen? <link>Zurück zur Anmeldung</link>",
  "PasswordResetScreen.send": "Code senden",
  "PasswordResetScreen.doneTitle": "Passwort geändert",
  "PasswordResetScreen.done":
    "Du wurdest überall abgemeldet. Melde dich mit deinem neuen Passwort an.",
  "PasswordResetScreen.signIn": "Anmelden",
  "PasswordResetScreen.chooseTitle": "Neues Passwort festlegen",
  "PasswordResetScreen.choose":
    "Für <email>{email}</email>. Beim Speichern wirst du auf allen Geräten abgemeldet.",
  "PasswordResetScreen.expired": "Zu lange gedauert? <link>Neuen Code anfordern</link>",
  "PasswordResetScreen.tookTooLong": "Das hat zu lange gedauert. Fordere einen neuen Code an.",
  "PasswordResetScreen.newPassword": "Neues Passwort",
  "PasswordResetScreen.newPasswordHint": "{min} bis {max} Zeichen.",
  "PasswordResetScreen.saving": "Wird gespeichert …",
  "PasswordResetScreen.save": "Neues Passwort speichern",
  "ProviderProof.passkey": "einem Passkey",
  "ProviderProof.link": "einem Code per E-Mail",
  "ProviderProof.fresh":
    "Du hast dich gerade erst mit {methods} angemeldet, deshalb brauchst du kein Passwort.",
  "ProviderProof.needed": {
    "one":
      "Dieses Konto hat kein Passwort, mit dem du das bestätigen könntest. Melde dich noch einmal mit {methods} an und komm innerhalb von {count} Minute hierher zurück.",
    "other":
      "Dieses Konto hat kein Passwort, mit dem du das bestätigen könntest. Melde dich noch einmal mit {methods} an und komm innerhalb von {count} Minuten hierher zurück.",
  },
  "ProviderProof.passkeyAgain": "Noch einmal mit Passkey anmelden",
  "ProviderProof.providerAgain": "Noch einmal mit {provider} anmelden",
  "SignInCodeScreen.sendFailed":
    "Der Code konnte nicht gesendet werden. Versuche es gleich noch einmal.",
  "SignInCodeScreen.title": "Mit einem Code per E-Mail anmelden",
  "SignInCodeScreen.description":
    "Wir schicken dir einen Code per E-Mail, den du hier eingibst. Noch kein Konto mit dieser E-Mail-Adresse? Dann legt der Code eins an.",
  "SignInCodeScreen.ratherPassword": "Lieber mit Passwort? <link>Zurück zur Anmeldung</link>",
  "SignInCodeScreen.submit": "Code per E-Mail senden",
  "SignInCodeScreen.confirmTitle": "Bestätige, dass du es bist",
  "SignInCodeScreen.confirmDescription":
    "Wir schicken einen Code an <email>{email}</email>. Gib ihn im nächsten Schritt ein, um zu bestätigen, dass du es bist.",
  "CodeStep.sent": "Wir haben einen Code an <email>{email}</email> geschickt.",
  "CodeStep.invalid":
    "Ein Code hat 8 Zeichen: Buchstaben, Ziffern, - oder _. Prüfe ihn und versuche es noch einmal.",
  "SignInCodeScreen.guest":
    "Du nutzt die App als Gast. Wenn du dich anmeldest, speichern wir alles, was du hier erstellt hast, unter dieser E-Mail-Adresse. Gibt es dafür schon ein Konto, fragen wir dich vorher.",
  "CodeStep.deadTitle": "Dieser Code funktioniert nicht mehr",
  "CodeStep.dead": {
    "one":
      "Ein Code gilt nur einmal und nur {count} Minute, und du hast nur wenige Versuche. Fordere einen neuen an und nimm den aus der neuesten E-Mail.",
    "other":
      "Ein Code gilt nur einmal und nur {count} Minuten, und du hast nur wenige Versuche. Fordere einen neuen an und nimm den aus der neuesten E-Mail.",
  },
  "CodeStep.differentEmail": "Andere E-Mail-Adresse verwenden",
  "SignInMethods.failed": "Deine Anmeldemethoden konnten nicht geändert werden",
  "SignInMethods.loadFailed":
    "Deine Anmeldemethoden konnten nicht geladen werden. Prüfe deine Verbindung und versuche es noch einmal.",
  "SignInMethods.renameFailed":
    "Der Name konnte nicht gespeichert werden. Versuche es noch einmal.",
  "SignInMethods.password": "Passwort",
  "SignInMethods.passkey": "Passkey",
  "SignInMethods.title": "Anmeldemethoden",
  "SignInMethods.reloading": "Anmeldemethoden werden geladen …",
  "SignInMethods.loading": "Deine Anmeldemethoden werden geladen …",
  "SignInMethods.removeNamed": "Entfernen<name>: {name}</name>",
  "SignInMethods.unlinkNamed": "Trennen<name>: {name}</name>",
  "SignInMethods.addPasskey": "Passkey hinzufügen",
  "SignInMethods.link": "{provider} verknüpfen",
  "SignInMethods.linkTitle": "Verknüpfen",
  "SignInMethods.offline": "Zum Hinzufügen eines Passkeys brauchst du eine Verbindung.",
  "SignInMethods.cancelled": "Es wurde kein Passkey hinzugefügt.",
  "SignInMethods.added":
    "Passkey als „<name>{name}</name>“ hinzugefügt. Du kannst ihn umbenennen, wenn du magst.",
  "SignInMethods.passkeyAsks":
    "Ein Passkey ist ein weiterer Weg, dich anzumelden, deshalb fragen wir zuerst nach deinem Passwort.",
  "SignInMethods.linkAsks":
    "Ein verknüpftes Konto ist ein weiterer Weg, dich anzumelden, deshalb fragen wir zuerst nach deinem Passwort.",
  "SignInMethods.opening": "Wird geöffnet …",
  "SignInMethods.continueTo": "Weiter zu {provider}",
  "SignInMethods.removeTitle": "„{name}“ entfernen?",
  "SignInMethods.unlinkTitle": "{name} trennen?",
  "SignInMethods.remove":
    "Du kannst dich mit diesem Passkey nicht mehr anmelden, und alle Geräte, die sich damit angemeldet haben, werden abgemeldet. Lösche ihn auch aus deinem Passwortmanager.",
  "SignInMethods.removeCurrent":
    "Du kannst dich mit diesem Passkey nicht mehr anmelden, und alle Geräte, die sich damit angemeldet haben, werden abgemeldet – auch dieses. Lösche ihn auch aus deinem Passwortmanager.",
  "SignInMethods.unlinkCurrent":
    "Du hast dich auf diesem Gerät mit {name} angemeldet, deshalb wird auch dieses Gerät abgemeldet, zusammen mit allen anderen Geräten, die es genutzt haben.",
  "SignInMethods.unlink":
    "Alle Geräte, die sich mit {name} angemeldet haben, werden abgemeldet. Dieses Gerät bleibt angemeldet.",
  "SignInMethods.removing": "Wird entfernt …",
  "SignInMethods.unlinking": "Wird getrennt …",
  "SignInMethods.removePasskey": "Passkey entfernen",
  "SignInMethods.unlinkButton": "Trennen",
  "SignInMethods.rename": "{name} umbenennen",
  "SignInMethods.passkeyName": "Name des Passkeys",
  "SignInMethods.addedUsed": "Hinzugefügt <added></added> · Zuletzt genutzt <used></used>",
  "SignInMethods.addedUnused": "Hinzugefügt <added></added> · Noch nicht genutzt",
  "SignInMethods.addedLinked": "Hinzugefügt <added></added>",
  "SignInMethods.usedHere": "Auf diesem Gerät genutzt",
  "SignInMethods.linkedAccount": "Verknüpftes Konto",
  "SignInMethods.onlyPasskey":
    "Das ist deine einzige Anmeldemethode, deshalb kannst du sie nicht entfernen.",
  "SignInMethods.onlyLinked":
    "Das ist deine einzige Anmeldemethode, deshalb kannst du sie nicht trennen.",
  "SignInMethods.passkeyNotSaved":
    "Der Passkey konnte nicht gespeichert werden. Versuche es noch einmal.",
  "SignInMethods.passkeyOnDevice": "Dieses Gerät hat schon einen Passkey für dein Konto.",
  "SignInReview.notice":
    "Du hast dein Passwort zurückgesetzt. Es gibt noch andere Zugänge zu deinem Konto.",
  "SignInReview.review": "Prüfen",
  "SignInReview.title": "Andere Zugänge zu deinem Konto",
  "SignInReview.intro":
    "Du hast dein Passwort am <date></date> zurückgesetzt. Behalte, was du selbst hinzugefügt hast. Unsicher? Entferne es. Du kannst es wieder hinzufügen.",
  "SignInReview.someInSecurity": "Anmeldemethoden unter „Sicherheit“ verwalten",
  "SignInReview.removing":
    "Beim Entfernen werden alle Geräte abgemeldet, die diese Anmeldemethoden genutzt haben. Dein Passwort funktioniert weiterhin.",
  "SignInReview.removingCurrent":
    "Beim Entfernen werden alle Geräte abgemeldet, die diese Anmeldemethoden genutzt haben, auch dieses Gerät. Melde dich mit deinem Passwort wieder an.",
  "SignInReview.passkeysToo": "Lösche entfernte Passkeys auch aus deinem Passwortmanager.",
  "SignInReview.telegramToo":
    "Dabei wird auch dein Telegram-Chat getrennt, der in deinem Namen handeln kann. Um nur den Chat zu trennen, öffne „Benachrichtigungen“ in deinem Profil.",
  "SignInReview.telegramOnly":
    "Beim Entfernen wird dein Telegram-Chat getrennt, der deine Benachrichtigungen erhält und in deinem Namen handeln kann. Dein Passwort funktioniert weiterhin. Um den Chat wieder zu nutzen, verknüpfe ihn in deinem Profil unter „Benachrichtigungen“.",
  "SignInReview.password": "Dein neues Passwort",
  "SignInReview.passwordHint": "Für beide Optionen brauchst du dein Passwort.",
  "SignInReview.removeAll": "Alle entfernen",
  "SignInReview.removeBusy": "Wird entfernt …",
  "SignInReview.keepAll": "Alle behalten",
  "SignInReview.keepBusy": "Wird gespeichert …",
  "SignInReview.failed": "Deine Auswahl konnte nicht gespeichert werden. Versuche es noch einmal.",
  "SignInReview.removed": "Aus deinem Konto entfernt",
  "SignInReview.removedBody":
    "Die Geräte, die sich damit angemeldet hatten, wurden abgemeldet. Dein Passwort funktioniert weiterhin.",
  "SignInReview.removedHere":
    "Auch dieses Gerät wurde abgemeldet. Melde dich mit deinem Passwort an.",
  "SignInReview.kept": "Nichts wurde entfernt",
  "SignInReview.telegramRemoved":
    "Dein Telegram-Chat wurde getrennt. Dein Passwort funktioniert weiterhin.",
  "SignInReview.keptBody": "Du kannst jeden dieser Zugänge jederzeit in deinem Profil entfernen.",
  "SignUpCodeScreen.checkFailed": "Der Code konnte nicht geprüft werden",
  "SignUpCodeScreen.offline": "Der Server ist nicht erreichbar. Versuche es noch einmal.",
  "SignUpCodeScreen.title": "Schau in dein Postfach",
  "SignUpCodeScreen.loading": "Wird geladen …",
  "SignUpCodeScreen.code": "Code",
  "SignUpCodeScreen.checking": "Wird geprüft …",
  "SignUpCodeScreen.resend": "Neuen Code senden",
  "SignUpCodeScreen.resendFailed": "Es konnte kein neuer Code gesendet werden",
  "SignUpCodeScreen.existsTitle": "Du hast schon ein Konto",
  "SignUpCodeScreen.exists":
    "Für <email>{email}</email> gibt es hier schon ein Konto. Es wurde nichts Neues erstellt.",
  "SignUpCodeScreen.existsWith":
    "Für <email>{email}</email> gibt es hier schon ein Konto, das sich mit {providers} anmeldet. Es wurde nichts Neues erstellt.",
  "SignUpCodeScreen.signInInstead": "Stattdessen anmelden",
  "SignUpCodeScreen.expiredTitle": "Diese Registrierung ist abgelaufen",
  "SignUpCodeScreen.expired": {
    "one":
      "Es hat länger als {count} Minute gedauert, oder der Code wurde zu oft falsch eingegeben. Es wurde nichts erstellt.",
    "other":
      "Es hat länger als {count} Minuten gedauert, oder der Code wurde zu oft falsch eingegeben. Es wurde nichts erstellt.",
  },
  "SignUpCodeScreen.startAgain": "Neu beginnen",
  "SignUpCodeScreen.label": "Verwende nur die E-Mail mit der Markierung <label>{label}</label>.",
  "SignedInDevices.failed": "Das Gerät konnte nicht abgemeldet werden",
  "SignedInDevices.savedTitle": "Gespeicherte Kopie deiner Geräte",
  "SignedInDevices.savedBody":
    "Der Server ist nicht erreichbar. Du siehst die auf diesem Gerät gespeicherte Liste vom {time}. Geräte, die sich seitdem an- oder abgemeldet haben, fehlen.",
  "SignedInDevices.title": "Angemeldete Geräte",
  "SignedInDevices.description":
    "Wo dein Konto angemeldet ist. Melde jedes Gerät ab, das du nicht kennst.",
  "SignedInDevices.loading": "Deine Geräte werden geladen …",
  "SignedInDevices.signOutDevice": "Abmelden<device>: {device}</device>",
  "SignedInDevices.signingOut": "Wird abgemeldet …",
  "SignedInDevices.signOutOthers": "Alle anderen Geräte abmelden",
  "SignedInDevices.othersTitle": "Alle anderen Geräte abmelden?",
  "SignedInDevices.othersMessage": {
    "one":
      "{count} anderes Gerät braucht dann dein Passwort, um sich wieder anzumelden. Dieses Gerät bleibt angemeldet.",
    "other":
      "{count} andere Geräte brauchen dann dein Passwort, um sich wieder anzumelden. Dieses Gerät bleibt angemeldet.",
  },
  "SignedInDevices.signOut": "Abmelden",
  "SignedInDevices.oneTitle": "{device} abmelden?",
  "SignedInDevices.oneMessage": "Das Gerät braucht dann dein Passwort, um sich wieder anzumelden.",
  "SignedInDevices.thisDevice": "Dieses Gerät",
  "SignedInDevices.lastActive": "Zuletzt aktiv <when></when>",
  "SignedInDevices.ip": "<label>IP-Adresse</label> <ip>{ip}</ip>",
  "ApprovalPage.pageTitle": "{app} verbinden · {product}",
  "ApprovalPage.title": "{app} mit {product} verbinden?",
  "ApprovalPage.selfNamed":
    "Die App nennt sich „<name>{selfName}</name>“. Diesen Namen haben wir nicht geprüft.",
  "ApprovalPage.ownCredentials": "Du hast diese Zugangsdaten am {date} erstellt.",
  "ApprovalPage.signedInAs": "Angemeldet als",
  "ApprovalPage.sendsBackTo": "Ziel der Weiterleitung",
  "ApprovalPage.thisComputer": "Dieser Computer ({redirectHost})",
  "ApprovalPage.accessEnds": "Zugriff endet",
  "ApprovalPage.accessEndsValue": "{date} oder wenn du ihn widerrufst",
  "ApprovalPage.replaces":
    "Du hast {app} am {date} freigegeben. Sobald sich die App wieder verbindet, ersetzt diese Freigabe die alte.",
  "ApprovalPage.oneAccount":
    "Eine Gruppe arbeitet mit nur einem {app}-Konto. Verbindest du ein zweites Konto mit derselben Gruppe, funktioniert das erste nicht mehr.",
  "ApprovalPage.oneGroup": "Die App arbeitet nur in deiner Gruppe „<name>{group}</name>“.",
  "ApprovalPage.group": "Gruppe",
  "ApprovalPage.groupHint": "Die App arbeitet nur in dieser Gruppe.",
  "ApprovalPage.access": "Zugriff",
  "ApprovalPage.accessHint": "<label>{label}.</label> {text}",
  "ApprovalPage.readOnlyHint": "Die App kann die Notizen der Gruppe lesen, aber nichts ändern.",
  "ApprovalPage.readWriteHint":
    "Sie kann außerdem Notizen hinzufügen und bearbeiten, aber nicht löschen.",
  "ApprovalPage.readOnlyDataHint": "Die App kann die Daten der Gruppe lesen, aber nichts ändern.",
  "ApprovalPage.readWriteDataHint": "Sie kann außerdem Daten der Gruppe hinzufügen und bearbeiten.",
  "ApprovalPage.cannot": "Dein Passwort, dein Profil und deine anderen Gruppen bekommt sie nie.",
  "ApprovalPage.data":
    "Was {app} liest, wird an das Unternehmen gesendet, das hinter der App steht, und nach dessen Bedingungen verarbeitet. Widerrufst du den Zugriff, liest die App nichts Neues mehr. Bereits Gesendetes wird dadurch nicht gelöscht.",
  "ApprovalPage.loopbackTitle": "Hier verbindet sich ein Programm auf deinem Computer",
  "ApprovalPage.loopback":
    "Gib den Zugriff nur frei, wenn {app} gerade auf diesem Computer läuft. Ein anderes Programm könnte denselben Namen verwenden.",
  "ApprovalPage.startedByYou":
    "Gib den Zugriff nur frei, wenn du das gerade selbst in {app} gestartet hast. Hat dir jemand diesen Link geschickt, brich ab.",
  "ApprovalPage.password": "Dein Passwort",
  "ApprovalPage.passwordHint":
    "Die App sieht es nie. Wir fragen danach, damit niemand anderes eine App für dich freigeben kann.",
  "ApprovalPage.code": "Code aus deiner Authenticator-App",
  "ApprovalPage.approve": "Zugriff freigeben",
  "ApprovalPage.cancel": "Abbrechen",
  "ApprovalPage.groupMissing": "Wähle die Gruppe, in der die App arbeiten soll.",
  "ApprovalPage.passwordMissing": "Gib dein Passwort ein, um den Zugriff freizugeben.",
  "ApprovalPage.codeMissing":
    "Gib dein Passwort noch einmal ein und dazu den Code aus deiner Authenticator-App.",
  "ApprovalPage.codeInvalid":
    "Der Code hat nicht funktioniert. Gib dein Passwort noch einmal ein und dazu einen neuen Code.",
  "ApprovalPage.lockedMinutes": {
    "one": "Zu viele falsche Eingaben. Versuche es in {count} Minute noch einmal.",
    "other": "Zu viele falsche Eingaben. Versuche es in {count} Minuten noch einmal.",
  },
  "ApprovalPage.lockedHours": {
    "one": "Zu viele falsche Eingaben. Versuche es in {count} Stunde noch einmal.",
    "other": "Zu viele falsche Eingaben. Versuche es in {count} Stunden noch einmal.",
  },
  "ApprovalPage.failed":
    "Bei uns ist etwas schiefgegangen. Es wurde nichts freigegeben. Versuche es noch einmal.",
  "ApprovalPage.expiredTitle": "Diese Anfrage ist abgelaufen",
  "ApprovalPage.expiredText":
    "Hier wurde nichts freigegeben. Geh zurück zur App und verbinde sie noch einmal.",
  "ApprovalPage.unknownTitle": "Wir kennen diese App nicht",
  "ApprovalPage.unknownText":
    "Prüfe die Client ID, die du in der App eingegeben hast. Hast du ihre Zugangsdaten gelöscht, erstelle neue.",
  "ApprovalPage.unreachableTitle": "Wir konnten diese App nicht prüfen",
  "ApprovalPage.unreachableText":
    "{app} hat die nötigen Angaben nicht gesendet. Warte ein paar Minuten und verbinde dich dann in der App noch einmal.",
  "ApprovalPage.untrustedTitle": "Diese App lässt sich so nicht verbinden",
  "ApprovalPage.untrustedText":
    "{app} steht nicht auf der Liste vertrauenswürdiger Apps dieses Servers. Wenn du in der App eine Client ID und ein Client secret eingeben kannst, erstelle in deinem Profil Zugangsdaten für sie.",
  "ApprovalPage.redirectTitle": "Die Weiterleitungsadresse stimmt nicht überein",
  "ApprovalPage.redirectText":
    "Wir haben hier angehalten, um deine Daten zu schützen. Verbinde dich in der App noch einmal. Passiert das öfter, sag den Entwicklern der App Bescheid.",
  "ApprovalPage.redirectOwnText":
    "Wir haben hier angehalten, um deine Daten zu schützen. Lösche diese Zugangsdaten und erstelle neue mit genau der Adresse, die die App anzeigt.",
  "ApprovalPage.notYoursTitle": "Diese Zugangsdaten gehören zu einem anderen Konto",
  "ApprovalPage.notYoursText":
    "Nur das Konto, das sie erstellt hat, kann sie freigeben. Ist es deins, melde dich damit an und verbinde dich noch einmal. Wenn nicht, erstelle eigene Zugangsdaten.",
  "ApprovalPage.noGroupTitle": "Du brauchst zuerst eine Gruppe",
  "ApprovalPage.noGroupText":
    "Eine App arbeitet in einer Gruppe, und du bist noch in keiner. Erstelle eine Gruppe und verbinde dich dann in der App noch einmal.",
  "ApprovalPage.noPasswordTitle": "Lege zuerst ein Passwort fest",
  "ApprovalPage.noPasswordText":
    "Um eine App freizugeben, brauchst du dein Passwort, und dieses Konto hat keins. Lege eins in deinem Profil fest und verbinde dich dann in der App noch einmal.",
  "ApprovalPage.limitTitle": "Du hast das Limit für Tokens und Apps erreicht",
  "ApprovalPage.limitText":
    "Du kannst {max} gleichzeitig haben. Widerrufe etwas, das du nicht mehr nutzt, und verbinde dich dann in der App noch einmal.",
  "ApprovalPage.brokenTitle": "Dieser Link ist unvollständig",
  "ApprovalPage.brokenText":
    "Geh zurück zur App und verbinde sie noch einmal. Verwende keinen kopierten Link.",
  "ApprovalPage.createGroup": "Gruppe erstellen",
  "ApprovalPage.openTokens": "API-Tokens und Apps öffnen",
  "ApprovalPage.openCredentials": "App-Zugangsdaten öffnen",
  "ApprovalPage.openProduct": "{product} öffnen",
  "AuthScreen.demoNote":
    "Diese öffentliche Demo wird täglich gelöscht. Andere sehen deine E-Mail-Adresse.",
  "AuthScreen.demoMore": "Mehr über die Demo",
  "AuthScreen.demoDetails":
    "Neue Konten bekommen Beispieldaten zum Ausprobieren. Auch der Adminbereich der Demo ist öffentlich: Bis zur nächsten Löschung sehen andere Besucher deine E-Mail-Adresse und deine IP-Adresse.",
  "AuthScreen.demoGuestDetails":
    "Jedes neue Konto, ob Gast oder nicht, bekommt Beispieldaten zum Ausprobieren. Auch der Adminbereich der Demo ist öffentlich: Bis zur nächsten Löschung sehen andere Besucher deine E-Mail-Adresse und deine IP-Adresse.",
  "AuthScreen.tryFirst":
    "Probier die App erst aus oder registriere dich mit deiner E-Mail-Adresse.",
  "AuthScreen.invitedTitle": "Du bist in eine Gruppe eingeladen",
  "AuthScreen.invitedSignIn": "Melde dich an, um die Einladung zu sehen und beizutreten.",
  "AuthScreen.invitedSignUp":
    "Erstelle ein Konto, um die Einladung zu sehen und beizutreten. Du hast schon eins? Dann melde dich an.",
  "AuthScreen.inviteOnlyTitle": "Du brauchst eine Einladung",
  "AuthScreen.inviteOnly":
    "Auf diesem Server kannst du dich nur mit einer Einladung registrieren. Bitte ein Mitglied, dir einen Einladungslink zu schicken.",
  "AuthScreen.signIn": "Anmelden",
  "AuthScreen.loginOrUsername": "E-Mail-Adresse oder Benutzername",
  "AuthScreen.email": "E-Mail-Adresse",
  "AuthScreen.signInTitle": "Willkommen zurück",
  "AuthScreen.signInDescription":
    "Melde dich mit deiner E-Mail-Adresse oder deinem Benutzernamen an.",
  "AuthScreen.signInFailed": "Die Anmeldung hat nicht geklappt. Versuche es noch einmal.",
  "AuthScreen.signUpTitle": "Erstelle dein Konto",
  "AuthScreen.signUpDescription":
    "Nur E-Mail-Adresse und Passwort. Wir schicken dir einen Code, um deine E-Mail-Adresse zu bestätigen.",
  "AuthScreen.signUpFailed": "Dein Konto konnte nicht erstellt werden. Versuche es noch einmal.",
  "AuthScreen.codeTitle": "Gib deinen Code ein",
  "AuthScreen.codeDescription":
    "Öffne deine Authenticator-App und gib den sechsstelligen Code ein, den sie anzeigt.",
  "AuthScreen.codeFailed": "Dieser Code hat nicht funktioniert. Versuche es noch einmal.",
  "AuthScreen.forgotten":
    "Erledigt. Dieser Browser merkt sich nicht mehr, wie du dich angemeldet hast.",
  "AuthScreen.lastPassword":
    "Letztes Mal hast du dich mit deinem Passwort angemeldet<email> ({email})</email>.",
  "AuthScreen.lastPasskey":
    "Letztes Mal hast du dich mit einem Passkey angemeldet<email> ({email})</email>.",
  "AuthScreen.lastLink":
    "Letztes Mal hast du dich mit einem Code per E-Mail angemeldet<email> ({email})</email>.",
  "AuthScreen.emailSignInCode": "Anmeldecode per E-Mail senden",
  "AuthScreen.emailSignUpCode": "Registrierungscode per E-Mail senden",
  "AuthScreen.lastProvider":
    "Letztes Mal hast du dich mit {provider} angemeldet<email> ({email})</email>.",
  "AuthScreen.forget": "Nicht du? Anderes Konto verwenden",
  "AuthScreen.openProfile": "Dein Profil öffnen",
  "AuthScreen.noCodeTitle": "Kein Code nötig",
  "AuthScreen.noCodeText": "Für diese Anmeldung brauchst du keinen Code.",
  "AuthScreen.signedInTitle": "Du bist angemeldet",
  "AuthScreen.signedInText": "Hier gibt es nichts zu tun.",
  "AuthScreen.newHere": "Neu hier? <link>Konto erstellen</link>",
  "AuthScreen.haveAccount": "Du hast schon ein Konto? <link>Anmelden</link>",
  "AuthScreen.lostDevice": "Gerät verloren? Wiederherstellungscode verwenden",
  "AuthScreen.recoveryTitle": "Wiederherstellungscode verwenden",
  "AuthScreen.recoveryHint":
    "Gib einen der Codes ein, die du beim Einrichten des Zwei-Faktor-Schutzes gespeichert hast. Jeder Code gilt nur einmal.",
  "AuthScreen.recoveryCode": "Wiederherstellungscode",
  "AuthScreen.recoveryMissing": "Gib einen Wiederherstellungscode ein.",
  "AuthScreen.recoveryRejected":
    "Dieser Code ist falsch oder wurde schon verwendet. Prüfe ihn oder versuche es mit einem anderen Wiederherstellungscode.",
  "AuthScreen.useAuthenticator": "Stattdessen Code aus der Authenticator-App verwenden",
  "AuthScreen.sending": "Wird gesendet …",
  "AuthScreen.orCreate": "oder ein Konto erstellen",
  "AuthScreen.price": "Du startest im kostenlosen Tarif.",
  "AuthScreen.seePricing": "Preise ansehen",
  "AuthScreen.dataProtection": "So werden deine Daten geschützt",
  "AuthScreen.createAccount": "Konto erstellen",
  "AuthScreen.connectSignIn": "Melde dich an, um die App weiter zu verbinden.",
  "AuthScreen.connectSignUp": "Erstelle ein Konto, um die App weiter zu verbinden.",
  "AuthScreen.connectAgain": "Melde dich noch einmal an, um die App weiter zu verbinden.",
  "AuthScreen.continue": "Weiter",
  "AuthScreen.codeHint": "Sechs Ziffern aus deiner Authenticator-App.",
  "AuthScreen.forgotPassword": "Passwort vergessen?",
  "AuthScreen.otherWays": "Andere Anmeldemethoden",
  "AuthScreen.waitingDevice": "Warte auf dein Gerät …",
  "AuthScreen.passkey": "Mit Passkey anmelden",
  "AuthScreen.continueWith": "Weiter mit {provider}",
  "Honeypot.label": "Lass dieses Feld leer",
  "ConfirmSignUpScreen.failed": "Dein Konto konnte nicht erstellt werden",
  "AppSignInScreen.title": "In der App abschließen",
  "AppSignInScreen.openApp":
    "Du hast diese Anmeldung in der App begonnen. Kehre zur App zurück, um sie abzuschließen.",
  "AppSignInScreen.signInHere": "Stattdessen hier anmelden",
  "AppSignInScreen.pending": "Du wirst angemeldet …",
  "ConfirmSignUpScreen.title": "Ein neues Konto erstellen?",
  "ConfirmSignUpScreen.goneTitle": "Nichts zu bestätigen",
  "ConfirmSignUpScreen.gone":
    "Diese Anfrage ist nach zehn Minuten abgelaufen, oder du hast sie schon beantwortet. Es wurde kein Konto erstellt.",
  "ConfirmSignUpScreen.backToSignIn": "Zurück zur Anmeldung",
  "ConfirmSignUpScreen.unknown": "Dieses {provider}-Konto ist hier mit keinem Konto verknüpft.",
  "ConfirmSignUpScreen.unknownColon":
    "Dieses {provider}-Konto ist hier mit keinem Konto verknüpft:",
  "ConfirmSignUpScreen.goBack":
    "Du hast schon ein Konto? Geh zurück, melde dich wie gewohnt an und verknüpfe dann {provider} in deinem Profil. Es wurde noch nichts erstellt.",
  "ConfirmSignUpScreen.unconfirmed":
    "<strong>Ein Konto hier nutzt diese E-Mail-Adresse bereits, hat sie aber nie bestätigt.</strong> Wenn du ein neues Konto erstellst, wird das alte gesperrt: Sein Passwort funktioniert nicht mehr, und seine Geräte werden abgemeldet. Um es zu behalten, geh zurück, melde dich mit seinem Passwort an und bestätige die E-Mail-Adresse mit dem Code, den wir dir schicken.",
  "ConfirmSignUpScreen.back": "Ich habe schon ein Konto. Zurück zur Anmeldung",
  "ConfirmSignUpScreen.creating": "Dein Konto wird erstellt …",
  "ConfirmSignUpScreen.create": "Neues Konto erstellen",
  "EmailScreen.verifyFailed": "Der Code konnte nicht geprüft werden",
  "EmailScreen.sendFailed": "Es konnte kein neuer Code gesendet werden",
  "EmailScreen.changeFailed": "Deine E-Mail-Adresse konnte nicht geändert werden",
  "EmailScreen.loadFailed": "Deine E-Mail-Adresse konnte nicht geladen werden",
  "EmailScreen.enterCode": "Code eingeben",
  "EmailScreen.banner": "Bestätige <email>{email}</email> mit dem Code, den wir dorthin schicken.",
  "EmailScreen.tryAgain": "Erneut versuchen",
  "EmailScreen.changeTitle": "E-Mail-Adresse ändern",
  "EmailScreen.addTitle": "E-Mail-Adresse hinzufügen",
  "EmailScreen.close": "Schließen",
  "EmailScreen.cancel": "Abbrechen",
  "EmailScreen.codeSent": {
    "one":
      "Gib den Code aus der E-Mail an <email>{email}</email> ein. Er funktioniert einmal und {count} Minute lang.",
    "other":
      "Gib den Code aus der E-Mail an <email>{email}</email> ein. Er funktioniert einmal und {count} Minuten lang.",
  },
  "EmailScreen.codeResent": "Ein neuer Code ist an <email>{email}</email> unterwegs.",
  "EmailScreen.codeSentKeep": {
    "one":
      "Gib den Code aus der E-Mail an <email>{email}</email> ein. Er funktioniert einmal und {count} Minute lang. Bis dahin meldest du dich weiter mit <current>{current}</current> an.",
    "other":
      "Gib den Code aus der E-Mail an <email>{email}</email> ein. Er funktioniert einmal und {count} Minuten lang. Bis dahin meldest du dich weiter mit <current>{current}</current> an.",
  },
  "EmailScreen.verify": "E-Mail-Adresse bestätigen",
  "EmailScreen.noMail": "Nichts angekommen? <button>Neuen Code senden</button>",
  "EmailScreen.changeProvider":
    "Wir schicken einen Code an deine neue E-Mail-Adresse. Sobald du ihn eingibst, wird die Adresse geändert. Du meldest dich weiter mit {providers} an.",
  "EmailScreen.changeKeep":
    "Wir schicken einen Code an deine neue E-Mail-Adresse. Bis du ihn eingibst, meldest du dich weiter mit <current>{current}</current> an.",
  "EmailScreen.changeNew":
    "Wir schicken einen Code an deine neue E-Mail-Adresse. Sobald du ihn eingibst, meldest du dich mit dieser Adresse an.",
  "EmailScreen.newAddress": "Neue E-Mail-Adresse",
  "EmailScreen.currentPassword": "Aktuelles Passwort",
  "EmailScreen.sendCode": "Code senden",
  "EmailScreen.verified": "Bestätigt",
  "EmailScreen.notVerified": "Nicht bestätigt",
} satisfies Catalog
