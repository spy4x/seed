import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "Code.bad_request": "Das hat nicht geklappt. Prüfe deine Eingaben und versuche es noch einmal.",
  "Code.conflict":
    "Das hat sich geändert, während du auf der Seite warst. Lade sie neu und versuche es noch einmal.",
  "Code.forbidden": "Darauf hast du keinen Zugriff.",
  "Code.internal": "Bei uns ist etwas schiefgelaufen. Versuche es noch einmal.",
  "Code.not_found":
    "Das finden wir nicht. Vielleicht wurde es gelöscht, oder du hast keinen Zugriff darauf.",
  "Code.rate_limited": "Zu viele Versuche. Warte kurz und versuche es dann noch einmal.",
  "Code.timeout": "Der Server hat zu lange gebraucht. Versuche es noch einmal.",
  "Code.unauthorized": "Melde dich an, um weiterzumachen.",
  "Field.after": "Wähle ein Datum nach {rule}.",
  "Field.before": "Wähle ein Datum vor {rule}.",
  "Field.botCheck": "Bestätige, dass du ein Mensch bist, und versuche es noch einmal.",
  "Field.categorySlugTaken":
    "Diese Adresse hat schon eine andere Kategorie. Nimm bitte eine andere.",
  "Field.channelAddress": "Gib eine Adresse ein.",
  "Field.channelHttps": "Der Link muss mit https:// beginnen.",
  "Field.channelLanguages": "Wähle mindestens eine Sprache.",
  "Field.channelName": "Gib einen Namen ein.",
  "Field.channelNameTaken": "Diesen Namen hat schon ein anderer Kanal.",
  "Field.channelSource": "Gib einen Quell-Tag ein.",
  "Field.channelSourceTaken": "Diesen Quell-Tag hat schon ein anderer Kanal.",
  "Field.contactValue": "Das passt nicht zu dieser Art von Kontakt. Prüfe das Format.",
  "Field.divisor": "Gib ein Vielfaches von {rule} ein.",
  "Field.domain": "Hier wird eine andere Art von Wert erwartet.",
  "Field.duplicateId": "Zwei Einträge haben dieselbe ID. Lade die Seite neu.",
  "Field.duplicateSize": "Diese Größe steht schon in der Liste.",
  "Field.exactLength": {
    "one": "Gib genau {count} Zeichen ein.",
    "other": "Gib genau {count} Zeichen ein.",
  },
  "Field.future": "Wähle einen Zeitpunkt in der Zukunft.",
  "Field.heightBothEnds": "Gib bei der Körpergröße beide Werte an, von und bis, oder keinen.",
  "Field.heightWholeNumbers": "Gib die Körpergröße in ganzen Zahlen an.",
  "Field.hexColor": "Wähle eine Farbe.",
  "Field.httpsUrl": "Gib einen vollständigen Link ein, der mit https:// beginnt.",
  "Field.invalid": "Das ist nicht gültig.",
  "Field.itemSlugTaken": "Diese Adresse hat schon ein anderer Artikel. Nimm bitte eine andere.",
  "Field.max": "Höchstens {rule}.",
  "Field.maxExclusive": "Weniger als {rule}, bitte.",
  "Field.maxItems": {
    "one": "Höchstens {count} Eintrag.",
    "other": "Höchstens {count} Einträge.",
  },
  "Field.maxLength": {
    "one": "Höchstens {count} Zeichen.",
    "other": "Höchstens {count} Zeichen.",
  },
  "Field.min": "Mindestens {rule}.",
  "Field.minExclusive": "Mehr als {rule}, bitte.",
  "Field.minLength": {
    "one": "Mindestens {count} Zeichen.",
    "other": "Mindestens {count} Zeichen.",
  },
  "Field.noteTags": {
    "one": "Eine Notiz kann bis zu {count} Tag haben.",
    "other": "Eine Notiz kann bis zu {count} Tags haben.",
  },
  "Field.overviewRange":
    "Der Anfang muss vor dem Ende liegen, und dazwischen darf höchstens ein Jahr sein.",
  "Field.pattern": "Das Format stimmt nicht.",
  "Field.predicate": "Das ist nicht gültig.",
  "Field.priceTooHigh": "Gib einen niedrigeren Preis ein.",
  "Field.proto": "Hier wird eine andere Art von Wert erwartet.",
  "Field.range": "Gib eine Zahl zwischen {min} und {max} ein.",
  "Field.rangeOrder": "Die kleinere Zahl kommt zuerst.",
  "Field.required": "Bitte ausfüllen.",
  "Field.singleEmoji": "Wähle ein einzelnes Emoji.",
  "Field.slug": "Nur Kleinbuchstaben, Ziffern und Bindestriche.",
  "Field.sourceSlugTaken":
    "Diese utm_source nutzt schon eine andere Quelle. Nimm bitte eine andere.",
  "Field.timeZone": "Diese Zeitzone kennen wir nicht. Wähle eine andere.",
  "Field.unit": "Wähle eine der Optionen.",
  "Field.unknownLanguage": "Diese Sprache gibt es im Katalog nicht: {language}.",
  "Field.unknownSize": "Diese Größe gibt es bei diesem Artikel nicht.",
  "Field.unsafeCharacters": "Entferne Zeilenumbrüche und unsichtbare Zeichen.",
  "Field.unstorableCharacters": "Entferne das fehlerhafte oder unsichtbare Zeichen.",
  "Field.weightBothEnds": "Gib beim Gewicht beide Werte an, von und bis, oder keinen.",
  "Field.weightWholeNumbers": "Gib das Gewicht in ganzen Zahlen an.",
  "Field.withinYears": {
    "one": "Wähle einen Zeitpunkt innerhalb des nächsten Jahres.",
    "other": "Wähle einen Zeitpunkt innerhalb der nächsten {count} Jahre.",
  },
  "ImportIssue.domain": "Der Wert hat den falschen Typ.",
  "ImportIssue.duplicateId": "Ein anderer Eintrag in der Datei hat dieselbe ID.",
  "ImportIssue.duplicateTagName": "Ein anderer Tag in der Datei heißt genauso.",
  "ImportIssue.notDate": "Hier muss ein Datum mit Uhrzeit stehen.",
  "ImportIssue.notList": "Hier muss eine Liste stehen.",
  "ImportIssue.notObject": "Hier muss ein Objekt stehen.",
  "ImportIssue.required": "Das fehlt.",
  "ImportIssue.tooManyEntries": {
    "one": "Das ist {count} Eintrag, ein Import nimmt aber höchstens {max}.",
    "other": "Das sind {count} Einträge, ein Import nimmt aber höchstens {max}.",
  },
  "ImportIssue.tooManyTags": {
    "one": "Das ist {count} Tag, eine Gruppe kann aber höchstens {max} haben.",
    "other": "Das sind {count} Tags, eine Gruppe kann aber höchstens {max} haben.",
  },
  "ImportIssue.unknownKey": "Hier steht „{key}“, und damit kann die App nichts anfangen.",
  "ImportPlace.file": "Die Datei",
  "ImportPlace.notes": "Notizen",
  "ImportPlace.notesEntry": "Notiz {index}",
  "ImportPlace.settings": "Gruppeneinstellungen",
  "ImportPlace.tags": "Tags",
  "ImportPlace.tagsEntry": "Tag {index}",
  "ImportProblem.line": "{place}: {problem}",
  "ImportProblem.lineField": "{place}, „{field}“: {problem}",
  "Reason.ADDRESS_NOT_PROVEN": "Bestätige zuerst deine E-Mail-Adresse in deinem Profil.",
  "Reason.ALREADY_MEMBER": "Du bist schon Mitglied dieser Gruppe.",
  "Reason.ALREADY_SUBSCRIBED": "Diese Gruppe hat schon ein Abo.",
  "Reason.ATTACHMENT_NOT_FOUND": "Diese Datei gibt es nicht mehr.",
  "Reason.AUTH_REQUIRED": "Deine Sitzung ist abgelaufen. Melde dich erneut an.",
  "Reason.BILLING_DISABLED": "Die Abrechnung ist ausgeschaltet.",
  "Reason.BOT_CHECK_UNAVAILABLE":
    "Wir können diese Anfrage gerade nicht prüfen. Versuche es in einer Minute noch einmal.",
  "Reason.CATEGORY_NOT_EMPTY":
    "In dieser Kategorie sind noch Artikel. Verschiebe oder lösche sie zuerst.",
  "Reason.CATEGORY_NOT_FOUND": "Diese Kategorie gibt es nicht mehr. Wähle eine andere.",
  "Reason.CATEGORY_REQUIRED":
    "Ein veröffentlichter Artikel braucht eine Kategorie. Wähle eine aus oder blende den Artikel vorher aus.",
  "Reason.CHANNEL_NOT_FOUND": "Diesen Kanal gibt es nicht mehr.",
  "Reason.DEMO_ADMIN_ELSEWHERE":
    "Das ist das Admin-Konto der Demo. Melde dich damit stattdessen im Adminbereich an.",
  "Reason.DEMO_REFUSED": "Das Admin-Konto der öffentlichen Demo kann das nicht.",
  "Reason.FEEDBACK_NO_ADDRESS":
    "Diese Person hat keine bestätigte E-Mail-Adresse, an die du antworten kannst.",
  "Reason.FEEDBACK_REPLY_ID_TAKEN":
    "Die Antwort konnte nicht gesendet werden. Kopier den Text, lade die Seite neu und versuch es noch einmal.",
  "Reason.FEEDBACK_NOT_FOUND": "Dieses Feedback gibt es nicht mehr.",
  "Reason.FEEDBACK_RATE_LIMITED":
    "Du hast heute schon viel Feedback gesendet. Versuche es morgen wieder.",
  "Reason.FILE_CONTENT": "Der Inhalt dieser Datei passt nicht zu ihrem Dateityp.",
  "Reason.FILE_MISSING":
    "Es ist keine Datei angekommen. Wähle eine aus und versuche es noch einmal.",
  "Reason.FILE_TOO_LARGE": "Diese Datei ist zu groß.",
  "Reason.FILE_TYPE": "Dieser Dateityp ist hier nicht erlaubt.",
  "Reason.GIFTED_PLAN":
    "Der Tarif dieser Gruppe ist ein Geschenk, also gibt es bis zu seinem Ende nichts zu bezahlen.",
  "Reason.GROUP_NOT_FOUND": "Diese Gruppe gibt es nicht, oder du bist nicht mehr dabei.",
  "Reason.GROUP_SUBSCRIBED": "Kündige das Abo der Gruppe, bevor du sie löschst.",
  "Reason.GUEST_NEEDS_SIGN_IN_METHOD": "Füge zuerst eine Anmeldemethode hinzu.",
  "Reason.IDEMPOTENCY_IN_PROGRESS": "Wir sind noch dabei. Einen Moment bitte.",
  "Reason.IDEMPOTENCY_KEY_INVALID":
    "Beim Senden ist etwas schiefgelaufen. Lade die Seite neu und versuche es noch einmal.",
  "Reason.IDEMPOTENCY_KEY_REUSED":
    "Beim Senden ist etwas schiefgelaufen. Lade die Seite neu und versuche es noch einmal.",
  "Reason.ID_ALREADY_EXISTS": "Das gibt es schon. Lade die Seite neu und versuche es noch einmal.",
  "Reason.IMPORT_BUSY": "Wir arbeiten noch an diesem Import. Versuche es gleich noch einmal.",
  "Reason.IMPORT_REFUSED": "Diese Datei können wir nicht importieren. Es wurde nichts geändert.",
  "Reason.IMPORT_UPLOAD_FINISHED":
    "Diese Datei wurde schon importiert. Du findest die Gruppe in deiner Liste.",
  "Reason.IMPORT_UPLOAD_INCOMPLETE":
    "Die Datei ist nicht vollständig angekommen. Wähle sie noch einmal aus.",
  "Reason.INTERNAL_ERROR": "Bei uns ist etwas schiefgelaufen. Versuche es noch einmal.",
  "Reason.INVALID_CURSOR": "Die Liste hat sich geändert. Lade die Seite neu.",
  "Reason.INVALID_REQUEST": "Hier stimmt etwas nicht. Prüfe es und versuche es noch einmal.",
  "Reason.INVITATION_ALREADY_USED":
    "Mit dieser Einladung bist du schon beigetreten. Um erneut beizutreten, bitte um eine neue.",
  "Reason.INVITATION_EXPIRED": "Diese Einladung ist abgelaufen. Bitte um eine neue.",
  "Reason.INVITATION_NOT_FOUND":
    "Diese Einladung gibt es nicht. Prüfe den Link oder bitte um eine neue.",
  "Reason.INVITATION_REVOKED": "Diese Einladung wurde zurückgezogen oder abgelehnt.",
  "Reason.INVITATION_USED_UP": "Diese Einladung ist schon aufgebraucht. Bitte um eine neue.",
  "Reason.INVITATION_WRONG_ACCOUNT":
    "Diese Einladung ist für eine andere E-Mail-Adresse. Melde dich mit dem Konto an, zu dem sie gehört.",
  "Reason.ITEM_NOT_FOUND": "Diesen Artikel gibt es nicht mehr.",
  "Reason.FREE_GROUP_LIMIT_REACHED":
    "Du hast schon so viele Gruppen, wie der Free-Tarif erlaubt. Upgrade eine davon oder lösche eine, um eine neue zu erstellen.",
  "Reason.FREE_IMPORT_LIMIT_REACHED":
    "Du hast schon so viele Gruppen importiert, wie der Free-Tarif erlaubt. Eine gelöschte Gruppe zählt noch 30 Tage mit. Wähle für eine davon einen bezahlten Tarif oder versuche es später noch einmal.",
  "Reason.LAST_GROUP": "Du brauchst mindestens eine Gruppe. Erstelle zuerst eine neue.",
  "Reason.LAST_OWNER":
    "Eine Gruppe braucht einen Inhaber. Übertrage die Gruppe zuerst an ein anderes Mitglied.",
  "Reason.LINK_NOT_FOUND": "Diesen Link gibt es nicht mehr.",
  "Reason.MEMBER_NOT_FOUND": "Diese Person ist kein Mitglied der Gruppe.",
  "Reason.MFA_REQUIRED": "Gib zuerst deinen Einmalcode ein.",
  "Reason.FOUNDING_SOLD_OUT":
    "Es sind keine Gründerplätze mehr frei. Jetzt gilt der reguläre Preis.",
  "Reason.PLAN_OWNED": "Dieser Gruppe gehört ihr Tarif schon, es gibt nichts mehr zu bezahlen.",
  "Reason.PRODUCT_NOT_ON_SALE":
    "Dieser Preis gilt gerade nicht. Lade die Seite neu, um den aktuellen zu sehen.",
  "Reason.SINGLE_PURCHASE": "Ein Tarif wird nur einmal gekauft, immer nur einer.",
  "Reason.VIEW_ONLY": "Du siehst dieses Konto wie sein Inhaber und kannst es daher nicht ändern.",
  "Reason.HAS_SHARES":
    "Über diesen Kanal wurde schon geteilt, daher kannst du ihn nur archivieren.",
  "Reason.NAME_MISMATCH":
    "Das ist nicht der Name der Gruppe. Tippe ihn genau so ab, wie er angezeigt wird.",
  "Reason.NAME_TAKEN": "Diesen Namen hat schon ein anderer Kanal.",
  "Reason.NEWSLETTER_OFF":
    "Der Newsletter ist ausgeschaltet, deshalb geht das nicht per E-Mail raus.",
  "Reason.RECORD_FULL": "An dieses Element passen keine weiteren Dateien. Entferne zuerst eine.",
  "Reason.NOTE_NOT_FOUND": "Diese Notiz gibt es nicht mehr.",
  "Reason.NOTHING_TO_MOVE": "Es gibt nichts zu verschieben.",
  "Reason.NOTIFICATION_NOT_FOUND": "Diese Benachrichtigung gibt es nicht mehr.",
  "Reason.NOT_DRAFT_OR_SCHEDULED": "Dieser Beitrag ist schon veröffentlicht.",
  "Reason.NOT_AUTOMATIC":
    "Dieser Kanal postet nicht von selbst. Schalte zuerst „Automatisch posten“ ein.",
  "Reason.NOT_READABLE": "Von diesem Kanal lassen sich keine Zahlen lesen.",
  "Reason.NOT_PUBLISHED": "Das ist nicht veröffentlicht.",
  "Reason.NOT_SCHEDULED": "Dieser Beitrag ist nicht geplant.",
  "Reason.NO_SUBSCRIPTION": "Diese Gruppe hat kein Abo.",
  "Reason.ORDER_STALE":
    "Die Liste hat sich seit dem Laden der Seite geändert. Lade sie neu und versuche es noch einmal.",
  "Reason.PARTS_MISSING":
    "Einige Teile dieses Uploads fehlen. Sende sie und versuche es noch einmal.",
  "Reason.INVALID_CREDENTIALS": "E-Mail-Adresse, Benutzername oder Passwort ist falsch.",
  "Reason.CODE_INCORRECT": "Der Code ist falsch. Versuche es noch einmal.",
  "Reason.EMAIL_TAKEN":
    "Ein anderes Konto verwendet diese E-Mail-Adresse. Versuche es mit einer anderen.",
  "Reason.METHOD_IS_LAST": "Füge eine weitere Anmeldemethode hinzu, bevor du diese entfernst.",
  "Reason.PASSWORD_ALREADY_SET": "Du hast bereits ein Passwort. Ändere es stattdessen.",
  "Reason.SIGN_IN_CODE_UNCONFIRMED":
    "Die E-Mail-Adresse dieses Kontos wurde nie bestätigt. Setze das Passwort zurück, um dich anzumelden.",
  "Reason.PASSWORD_INVALID": "Falsches Passwort. Versuche es noch einmal.",
  "Reason.PASSWORD_LOCKED":
    "Zu oft ein falsches Passwort. Warte eine Weile und versuche es dann noch einmal.",
  "Reason.PERIOD_NOT_OFFERED":
    "Diesen Tarif gibt es für diesen Abrechnungszeitraum nicht. Wähle den anderen.",
  "Reason.PERSONAL_PLAN_EXISTS": "Du hast schon einen persönlichen Tarif.",
  "Reason.PERSONAL_PLAN_MISSING": "Du hast keinen persönlichen Tarif.",
  "Reason.PHOTO_CONTENT": "Der Inhalt dieser Datei passt nicht zu ihrem Bildformat.",
  "Reason.PHOTO_NOT_FOUND": "Dieses Foto gibt es nicht mehr.",
  "Reason.PHOTO_TOO_LARGE": "Dieses Foto ist zu groß.",
  "Reason.PHOTO_TYPE": "Nimm ein Bild im Format JPEG, PNG, WebP oder HEIC.",
  "Reason.PICTURE_NOT_FOUND": "Dieses Bild gibt es nicht mehr.",
  "Reason.PLAN_FEATURE_MISSING": "Das ist im Tarif der Gruppe nicht enthalten.",
  "Reason.PLAN_LIMIT_REACHED": "Die Gruppe hat das Limit ihres Tarifs erreicht.",
  "Reason.POST_NOT_FOUND": "Diesen Beitrag gibt es nicht mehr.",
  "Reason.REVISION_NOT_FOUND": "Diese frühere Fassung gibt es nicht mehr.",
  "Reason.PROVIDER_ERROR": "Der Zahlungsanbieter antwortet nicht. Versuche es noch einmal.",
  "Reason.PROVIDER_PROOF_REQUIRED":
    "Melde dich mit einer deiner Anmeldemethoden erneut an und übertrage die Inhaberschaft dann innerhalb weniger Minuten.",
  "Reason.REQUEST_ORIGIN_INVALID":
    "Wir konnten nicht prüfen, woher diese Anfrage kommt. Lade die Seite neu und versuche es noch einmal.",
  "Reason.ROLE_INSUFFICIENT": "Mit deiner Rolle in dieser Gruppe geht das nicht.",
  "Reason.ROLE_TOO_HIGH": "Die Rolle eines Tokens darf nicht höher sein als deine eigene.",
  "Reason.SAME_GROUP": "Das ist schon in dieser Gruppe.",
  "Reason.SEARCH_RATE_LIMITED":
    "Zu viele Suchen. Warte eine Minute und versuche es dann noch einmal.",
  "Reason.SEARCH_TOO_SLOW":
    "Die Suche hat zu lange gedauert. Versuche es mit weniger oder anderen Wörtern.",
  "Reason.SEAT_PRICE_NOT_ACCEPTED":
    "Bestätige, dass jedes neue Mitglied die Rechnung der Gruppe erhöht.",
  "Reason.SHARE_NOT_FOUND": "Diesen geteilten Eintrag gibt es nicht mehr.",
  "Reason.SIGN_UP_CLOSED":
    "Auf diesem Server kannst du dich nur mit einer Einladung registrieren. Bitte ein Mitglied um eine Einladung.",
  "Reason.SIGN_UP_CODES_UNAVAILABLE":
    "Wir können gerade keine Registrierungscodes per E-Mail senden. Versuche es später noch einmal.",
  "Reason.SLUG_LOCKED":
    "Nach dem Veröffentlichen ist die Adresse gesperrt. Ändere sie über „URL ändern“.",
  "Reason.SLUG_TAKEN": "Diese Adresse ist schon vergeben. Nimm bitte eine andere.",
  "Reason.SLUG_UNCHANGED": "Das ist schon die aktuelle Adresse.",
  "Reason.SUBSCRIBE_TICKET_REFUSED":
    "Das Formular war noch nicht bereit, deshalb wurde nichts gesendet. Warte ein paar Sekunden und versuche es dann noch einmal.",
  "Reason.SOURCE_NOT_FOUND": "Diese Quelle gibt es nicht mehr.",
  "Reason.TAG_LIMIT_REACHED": "Diese Gruppe kann keine weiteren Tags haben. Lösche zuerst einen.",
  "Reason.TAG_NAME_TAKEN": "Einen Tag mit diesem Namen gibt es schon.",
  "Reason.TAG_NOT_FOUND": "Diesen Tag gibt es nicht mehr.",
  "Reason.TOKEN_ALREADY_REVOKED": "Dieses Token wurde bereits widerrufen.",
  "Reason.TOKEN_INVALID":
    "Das Token oder die App-Freigabe fehlt, wurde widerrufen oder ist abgelaufen.",
  "Reason.TOKEN_NOT_FOUND": "Dieses Token gibt es nicht mehr.",
  "Reason.CREDENTIALS_NOT_FOUND": "Diese Zugangsdaten gibt es nicht mehr.",
  "Reason.TOKEN_SCOPE": "Dieses Token darf das nicht.",
  "Reason.TOO_MANY": "Hier ist alles voll. Lösche zuerst einen Eintrag.",
  "Reason.TOO_MANY_CHANNELS": "Mehr Kanäle passen nicht. Lösche zuerst einen.",
  "Reason.TOO_MANY_LINKS": "Mehr Links passen nicht. Entferne zuerst einen.",
  "Reason.TOO_MANY_TOKENS":
    "Du hast das gemeinsame Limit für Tokens und freigegebene Apps erreicht. Widerrufe ein Token oder den Zugriff einer App und versuche es erneut.",
  "Reason.TOO_MANY_CREDENTIALS": "Mehr Zugangsdaten passen nicht. Lösche zuerst welche.",
  "Reason.TOO_SOON":
    "Das hast du vor weniger als einem Tag schon angefordert. Versuche es morgen noch einmal.",
  "Reason.FILES_OFF":
    "Dateien sind auf diesem Server nicht eingerichtet, daher lässt sich nichts hoch- oder herunterladen.",
  "Reason.TRACKING_OFF": "Für Tracking-Links braucht es die Adresse der Website.",
  "Reason.AI_OFF":
    "Zum Schreiben von Beiträgen braucht es ein Sprachmodell, und auf diesem Server ist keins eingerichtet.",
  "Reason.AI_BUDGET_SPENT":
    "Das 30-Tage-Limit für Beiträge in diesem Katalog ist erreicht. Versuch es später noch einmal.",
  "Reason.AI_FAILED":
    "Das Modell hat den Beitrag nicht geschrieben. Versuch es später noch einmal.",
  "Reason.UNKNOWN_PLAN": "Diesen Tarif gibt es nicht.",
  "Reason.UNKNOWN_PRODUCT":
    "Dieses Produkt wird nicht mehr verkauft. Lade die Seite neu, um zu sehen, was du kaufen kannst.",
  "Reason.UPLOADS_PENDING": "Warte, bis die laufenden Uploads fertig sind.",
  "Reason.UPLOAD_BUDGET":
    "Du hast das stündliche Upload-Limit erreicht. Versuche es später noch einmal.",
  "Reason.UPLOAD_NOT_FOUND": "Diesen Upload gibt es nicht mehr.",
  "Reason.UTM_SOURCE_TAKEN": "Diesen Quell-Tag hat schon ein anderer Kanal.",
  "Reason.USER_NOT_ACTIVE": "Dieses Konto ist nicht aktiv.",
  "Reason.VERSION_CONFLICT":
    "Jemand anderes hat das geändert. Lade die Seite neu, um die Änderungen zu sehen.",
  "Reason.VIDEO_ALREADY_SENT":
    "Ein Kanal hat dieses Video schon gesendet, deshalb lässt es sich nicht zurückziehen.",
  "Reason.VIDEO_CHANGES_REQUESTED":
    "Für das Video dieses Beitrags sind Änderungen angefordert. Sende einen neuen Schnitt oder brich die Anfrage ab und gib das Video dann frei.",
  "Reason.VIDEO_CUT_CHANGED":
    "Seit du diese Fassung angesehen hast, ist eine neue gekommen. Sieh dir die neue an und gib sie dann frei.",
  "Reason.VIDEO_NOT_APPROVED":
    "Dieses Video ist ein Entwurf, es gibt also keine Freigabe zum Zurückziehen.",
  "Reason.VIDEO_NOT_DRAFT":
    "Dieses Video ist freigegeben oder veröffentlicht. Lade eine neue Fassung hoch, um den Text zu ändern.",
  "Reason.VIDEO_NO_REVIEW":
    "Zu dieser Fassung gibt es keine Schnittübersicht, deshalb lassen sich ihre Schnitte hier nicht ändern. Sende das Video noch einmal mit der Übersicht.",
  "Reason.VIDEO_NOT_FOUND": "Dieser Beitrag hat noch kein Video dieser Art. Lade zuerst eins hoch.",
  "Reason.expired": "Dieser Link ist abgelaufen.",
  "Reason.invalid": "Dieser Link ist ungültig.",
  "Reason.limited": "Zu viele Versuche. Warte eine Weile und versuche es dann noch einmal.",
  "Reason.not-recognised": "Diesen Link kennen wir nicht.",
  "Reason.provider_refused": "Der Zahlungsanbieter hat abgelehnt. Es hat sich nichts geändert.",
  "Reason.result_unknown":
    "Vom Zahlungsanbieter kam keine Antwort. Schau auf der Abrechnungsseite nach, bevor du es noch einmal versuchst.",
  "Reason.validation": "Einige Felder stimmen noch nicht. Prüfe sie und versuche es noch einmal.",
  "Reason.TRANSLATION_INVALID":
    "Dieser Beitrag kann keine Übersetzung des gewählten Beitrags sein. Wähle einen Originalbeitrag in einer anderen Sprache oder keinen.",
} satisfies Catalog
