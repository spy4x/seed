import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Mail.sentBy": "— Gesendet von",
  "Mail.signIn": "Anmelden",
  "Mail.openProfile": "Zum Profil",
  "Mail.openGroup": "Zur Gruppe",
  "Mail.dontShare": "Gib diesen Code an niemanden weiter. {host} wird dich nie danach fragen.",
  "PasswordResetMail.subject": "Dein Code zum Zurücksetzen deines Passworts",
  "PasswordResetMail.asked":
    "Jemand möchte das Passwort deines Kontos bei {host} zurücksetzen. Gib diesen Code in dem Tab ein, in dem du ihn angefordert hast:",
  "PasswordResetMail.valid": {
    "one":
      "Der Code gilt nur einmal und {count} Minute lang. Sobald du ihn eingibst, wirst du auf allen Geräten abgemeldet.",
    "other":
      "Der Code gilt nur einmal und {count} Minuten lang. Sobald du ihn eingibst, wirst du auf allen Geräten abgemeldet.",
  },
  "PasswordResetMail.ignore":
    "Warst du das nicht? Dann ignoriere diese E-Mail einfach. Dein Passwort bleibt, wie es ist.",
  "PasswordResetNoticeMail.subject": "Setze dein Passwort zurück",
  "PasswordResetNoticeMail.asked":
    "Das Team hinter {host} schickt dir diese E-Mail, damit du ein neues Passwort für dein Konto festlegen kannst.",
  "PasswordResetNoticeMail.how":
    "Öffne die Seite unten und gib diese E-Mail-Adresse ein. Wir schicken dir dort einen Code, und du legst das neue Passwort fest.",
  "PasswordResetNoticeMail.button": "Passwort zurücksetzen",
  "PasswordResetNoticeMail.ignore":
    "Brauchst du kein neues Passwort? Dann ignoriere diese E-Mail einfach. Dein Passwort bleibt, wie es ist.",
  "SignInCodeMail.subject": "Dein Anmeldecode für {host}",
  "SignInCodeMail.asked":
    "Jemand wollte sich am {when} mit dieser E-Mail-Adresse bei {host} anmelden. Gib diesen Code in dem Tab ein, in dem du ihn angefordert hast:",
  "SignInCodeMail.valid": {
    "one":
      "Der Code gilt nur einmal und {count} Minute lang. Gibt es mit dieser E-Mail-Adresse noch kein Konto, legt er eins an.",
    "other":
      "Der Code gilt nur einmal und {count} Minuten lang. Gibt es mit dieser E-Mail-Adresse noch kein Konto, legt er eins an.",
  },
  "SignInCodeMail.ignore":
    "Warst du das nicht? Dann ignoriere diese E-Mail einfach. Ohne den Code kann sich niemand anmelden.",
  "EmailCodeMail.subject": "Dein Code zum Bestätigen deiner E-Mail-Adresse",
  "EmailCodeMail.asked": "Gib diesen Code bei {host} ein, um deine E-Mail-Adresse zu bestätigen.",
  "EmailCodeMail.valid": {
    "one": "Er funktioniert einmal und gilt {count} Minute lang.",
    "other": "Er funktioniert einmal und gilt {count} Minuten lang.",
  },
  "EmailCodeMail.ignore":
    "Warst du das nicht? Dann ignoriere diese E-Mail einfach. Es ändert sich nichts.",
  "EmailCodeMail.label":
    "Dieser Code gehört zur Registrierung mit der Markierung {label}. Verwende ihn nur, wenn die Registrierungsseite dieselbe Markierung zeigt.",
  "InvitationMail.subject": "Du bist zu „{group}“ eingeladen",
  "InvitationMail.invited":
    "<strong>{who}</strong> hat dich eingeladen, „{group}“ bei {host} als {role} beizutreten.",
  "InvitationMail.invitedNoName":
    "Du bist eingeladen, „{group}“ bei {host} als {role} beizutreten.",
  "InvitationMail.open": {
    "one": "Öffne die Einladung innerhalb von {count} Tag, um sie anzunehmen oder abzulehnen.",
    "other": "Öffne die Einladung innerhalb von {count} Tagen, um sie anzunehmen oder abzulehnen.",
  },
  "InvitationMail.button": "Einladung öffnen",
  "InvitationMail.account":
    "Die Einladung gilt für diese E-Mail-Adresse. Nimm sie also mit dem Konto an, das zu dieser Adresse gehört.",
  "InvitationMail.ignore": "Wenn du nicht beitreten möchtest, ignoriere diese E-Mail einfach.",
  "AccountDeletionMail.subject": "Dein Konto wird am {date} gelöscht",
  "AccountDeletionMail.asked":
    "Wie gewünscht wird dein Konto bei {host} am <strong>{date}</strong> endgültig gelöscht.",
  "AccountDeletionMail.keep":
    "Doch anders überlegt? Melde dich bis dahin an, dann bleibt dein Konto bestehen.",
  "AccountDeletionMail.notYou":
    "Warst du das nicht? Dann melde dich jetzt an, um dein Konto zu behalten, und ändere danach dein Passwort.",
  "AccountRestoredMail.subject": "Dein Konto wird nicht gelöscht",
  "AccountRestoredMail.restored":
    "Jemand hat sich bei deinem Konto auf {host} angemeldet, deshalb wird es nun doch nicht gelöscht.",
  "AccountRestoredMail.notYou":
    "Warst du das nicht? Dann melde dich an, ändere dein Passwort und lösche dein Konto noch einmal.",
  "DataExportReadyMail.subject": "Deine Daten sind bereit",
  "DataExportReadyMail.ready":
    "Du kannst sie bis zum <strong>{date}</strong> in deinem Profil herunterladen.",
  "DataExportReadyMail.notYou":
    "Warst du das nicht? Dann ändere dein Passwort und melde dich auf deinen anderen Geräten ab.",
  "SignInMethodMail.passkeyAddedSubject": "Neuer Passkey für dein Konto",
  "SignInMethodMail.passkeyAdded":
    "Am {when} wurde deinem Konto bei {host} ein Passkey hinzugefügt. Ab jetzt kann man sich damit anmelden.",
  "SignInMethodMail.passkeyAddedNotYou":
    "Warst du das nicht? Dann entferne den Passkey in deinem Profil und ändere dein Passwort.",
  "SignInMethodMail.passkeyRemovedSubject": "Ein Passkey wurde aus deinem Konto entfernt",
  "SignInMethodMail.passkeyRemoved":
    "Am {when} wurde ein Passkey aus deinem Konto bei {host} entfernt. Mit ihm kann man sich nicht mehr anmelden.",
  "SignInMethodMail.passkeyRemovedNotYou":
    "Warst du das nicht? Dann melde dich an, ändere dein Passwort und füge deinen Passkey wieder hinzu.",
  "SignInMethodMail.linkedSubject": "{provider} ist jetzt mit deinem Konto verknüpft",
  "SignInMethodMail.linked":
    "Am {when} wurde {provider} mit deinem Konto bei {host} verknüpft. Du kannst dich jetzt darüber anmelden.",
  "SignInMethodMail.linkedNotYou":
    "Warst du das nicht? Dann trenne {provider} in deinem Profil und ändere dein Passwort.",
  "SignInMethodMail.unlinkedSubject": "{provider} ist nicht mehr mit deinem Konto verknüpft",
  "SignInMethodMail.unlinked":
    "Am {when} wurde {provider} von deinem Konto bei {host} getrennt. Du kannst dich nicht mehr darüber anmelden.",
  "SignInMethodMail.unlinkedNotYou":
    "Warst du das nicht? Dann melde dich an, ändere dein Passwort und verknüpfe {provider} wieder.",
  "EmailChangedMail.subject": "Deine Anmelde-E-Mail-Adresse wurde geändert",
  "EmailChangedMail.changed":
    "Am {when} wurde die Anmelde-E-Mail-Adresse für dein Konto bei {host} geändert.",
  "EmailChangedMail.notYou":
    "Warst du das nicht? Dann melde dich mit einer anderen Methode an, ändere sie wieder zurück und ändere dein Passwort, oder wende dich an das Team hinter {host}.",
  "ApiTokenMail.subject": "Neues API-Token erstellt",
  "ApiTokenMail.created": "Für dein Konto bei {host} wurde ein API-Token namens „{name}“ erstellt.",
  "ApiTokenMail.readUntil": "Es kann die Gruppe „{group}“ lesen und läuft am {date} ab.",
  "ApiTokenMail.readForever": "Es kann die Gruppe „{group}“ lesen und läuft nie ab.",
  "ApiTokenMail.writeUntil":
    "Es kann die Gruppe „{group}“ lesen und ändern und läuft am {date} ab.",
  "ApiTokenMail.writeForever": "Es kann die Gruppe „{group}“ lesen und ändern und läuft nie ab.",
  "ApiTokenMail.notYou":
    "Warst du das nicht? Dann widerrufe das Token in deinem Profil und ändere dein Passwort. Damit werden alle API-Tokens und die Zugriffe aller Apps widerrufen.",
  "AppApprovedMail.subject": "Eine App wurde für dein Konto freigegeben",
  "AppApprovedMail.approved": "Am {when} wurde {app} für dein Konto bei {host} freigegeben.",
  "AppApprovedMail.read": "Die App kann die Gruppe „{group}“ bis zum {date} lesen.",
  "AppApprovedMail.write": "Die App kann die Gruppe „{group}“ bis zum {date} lesen und ändern.",
  "AppApprovedMail.data": "Was sie liest, wird an das Unternehmen gesendet, das hinter ihr steht.",
  "AppApprovedMail.notYou":
    "Warst du das nicht? Dann widerrufe den Zugriff der App in deinem Profil und ändere dein Passwort. Damit werden alle API-Tokens und die Zugriffe aller Apps widerrufen.",
  "AppCredentialsMail.subject": "Neue App-Zugangsdaten für dein Konto bei {host}",
  "AppCredentialsMail.created":
    "Am {date} wurden Zugangsdaten mit dem Namen „{name}“ erstellt. Eine App kann damit Zugriff auf dein Konto anfragen. Solange du ihn nicht freigibst, kann nichts deine Daten lesen.",
  "AppCredentialsMail.sendsBackTo": "Die App leitet dich zurück zu {host}.",
  "AppCredentialsMail.notYou":
    "Warst du das nicht? Dann ändere dein Passwort und lösche die Zugangsdaten in deinem Profil.",
  "PersonalBillingMail.trialWhat": "Deine Testphase für {plan} endet am <strong>{date}</strong>.",
  "PersonalBillingMail.trialWithCard":
    "Danach beginnt das Abo, und deine Karte wird belastet. Wenn du das nicht möchtest, kündige vorher in deinem Profil.",
  "PersonalBillingMail.trialWithoutCard":
    "Wenn du den Tarif behalten möchtest, hinterlege vorher eine Karte in deinem Profil. Wenn die Testphase endet, beginnt das Abo, und deine Karte wird belastet. Ohne Karte wechselst du in den kostenlosen Tarif.",
  "PersonalBillingMail.paymentWhat": "Deine Zahlung für {plan} ist fehlgeschlagen.",
  "PersonalBillingMail.paymentKept":
    "Bis zum <strong>{date}</strong> behältst du den Tarif, während wir die Zahlung erneut versuchen. Um ihn danach zu behalten, aktualisiere deine Karte in deinem Profil.",
  "PersonalBillingMail.paymentFree":
    "Du bist jetzt im kostenlosen Tarif. Um den alten Tarif zurückzubekommen, aktualisiere die Karte in deinem Profil.",
  "PersonalBillingMail.planWhat":
    "Dein Abo für {plan} wurde gekündigt und endet am <strong>{date}</strong>. Danach wechselst du in den kostenlosen Tarif.",
  "PersonalBillingMail.planNext": "Doch anders überlegt? Verlängere es bis dahin in deinem Profil.",

  "BillingNoticeMail.paidPlan": "den bezahlten Tarif",
  "BillingNoticeMail.trialSubject": "Deine Testphase für {plan} endet am {date}",
  "BillingNoticeMail.trialWhat":
    "Die Testphase von „{group}“ für {plan} endet am <strong>{date}</strong>.",
  "BillingNoticeMail.trialWithCard":
    "Danach beginnt das Abo, und deine Karte wird belastet. Wenn du das nicht möchtest, kündige vorher auf der Seite der Gruppe.",
  "BillingNoticeMail.trialWithoutCard":
    "Wenn du den Tarif behalten möchtest, hinterlege vorher eine Karte auf der Seite der Gruppe. Dann beginnt das Abo, und deine Karte wird belastet. Ohne Karte wechselt die Gruppe in den kostenlosen Tarif.",
  "BillingNoticeMail.paymentSubject": "Zahlung für {plan} fehlgeschlagen",
  "BillingNoticeMail.paymentWhat": "Eine Zahlung von „{group}“ für {plan} ist fehlgeschlagen.",
  "BillingNoticeMail.paymentKept":
    "Bis zum <strong>{date}</strong> behältst du den Tarif, während wir die Zahlung erneut versuchen. Damit er danach bleibt, aktualisiere die Karte auf der Seite der Gruppe.",
  "BillingNoticeMail.paymentFree":
    "Die Gruppe ist jetzt im kostenlosen Tarif. Um den alten Tarif zurückzubekommen, aktualisiere die Karte auf der Seite der Gruppe.",
  "BillingNoticeMail.planSubject": "Dein Abo für {plan} endet am {date}",
  "BillingNoticeMail.planWhat":
    "Das Abo von „{group}“ für {plan} wurde gekündigt und endet am <strong>{date}</strong>. Danach wechselt die Gruppe in den kostenlosen Tarif.",
  "BillingNoticeMail.planNext":
    "Doch anders überlegt? Verlängere es bis dahin auf der Seite der Gruppe.",
  "GiftEndingMail.subject": "Dein geschenkter Tarif {plan} endet am {date}",
  "GiftEndingMail.what":
    "Der Tarif {plan} von „{group}“ ist ein Geschenk und kostet nichts. Das Geschenk endet am <strong>{date}</strong>.",
  "GiftEndingMail.next":
    "Danach kehrt die Gruppe zu ihrem eigenen Tarif zurück: dem kostenlosen, es sei denn, du schließt auf der Seite der Gruppe ein Abo ab.",
  "FeedbackReplyMail.subject": "Antwort auf dein Feedback zu {host}",
  "FeedbackReplyMail.intro":
    "Hier ist unsere Antwort auf das Feedback, das du uns von {host} geschickt hast:",
  "FeedbackReplyMail.yours": "Du hast geschrieben:",
  "SubscriberConfirmMail.subject": "Bestätige dein Abo des Newsletters von {host}",
  "SubscriberConfirmMail.asked":
    "Jemand hat diese E-Mail-Adresse für Neuigkeiten von {host} angemeldet.",
  "SubscriberConfirmMail.within":
    "Bestätige innerhalb von drei Tagen, damit du die Neuigkeiten bekommst.",
  "SubscriberConfirmMail.button": "Bestätigen",
  "SubscriberConfirmMail.ignore":
    "Warst du das nicht? Dann ignoriere diese E-Mail einfach. Wir schicken dir nichts.",
  "SubscriberWelcomeMail.subject": "Du hast den Newsletter von {host} abonniert",
  "SubscriberWelcomeMail.subscribed": "Ab jetzt bekommst du Neuigkeiten von {host}.",
  "SubscriberWelcomeMail.reason":
    "Du bekommst diese E-Mail, weil du den Newsletter von {host} abonniert hast.",
  "SubscriberWelcomeMail.unsubscribe": "Abbestellen",
  "SubscriberIssue.reason":
    "Du bekommst diese E-Mail, weil du den Newsletter von {host} abonniert hast.",
  "SubscriberIssue.readPost": "Beitrag lesen",
  "SubscriberIssue.inShort": "Kurz gesagt",
  "WeeklyDigestMail.subject": "Deine Woche in deinen Gruppen",
  "WeeklyDigestMail.intro":
    "Das haben andere in deinen Gruppen bei {host} seit deiner letzten Zusammenfassung gemacht.",
  "WeeklyDigestMail.group": "<strong>{group}</strong>: {changes}.",
  "WeeklyDigestMail.created": {
    "one": "{count} neue Notiz",
    "other": "{count} neue Notizen",
  },
  "WeeklyDigestMail.edited": {
    "one": "{count} Notiz bearbeitet",
    "other": "{count} Notizen bearbeitet",
  },
  "WeeklyDigestMail.joined": {
    "one": "{count} Person beigetreten",
    "other": "{count} Personen beigetreten",
  },
  "WeeklyDigestMail.more": {
    "one": "Und in {count} weiteren Gruppe hat sich etwas getan.",
    "other": "Und in {count} weiteren Gruppen hat sich etwas getan.",
  },
  "WeeklyDigestMail.allGroups": "Alle deine Gruppen ansehen",
  "WeeklyDigestMail.why":
    "Du bekommst diese E-Mail, weil du die wöchentliche Zusammenfassung eingeschaltet hast. Mit einem Klick schaltest du sie wieder aus:",
  "WeeklyDigestMail.unsubscribe": "Wöchentliche Zusammenfassung ausschalten",
} satisfies Catalog
