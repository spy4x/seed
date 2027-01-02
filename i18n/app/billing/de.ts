import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "GroupBillingPanel.planFree": "Free",
  "GroupBillingPanel.noPlan": "<plan>Kein Tarif</plan>",
  "GroupBillingPanel.paymentFailed": {
    "one":
      "Eine Zahlung ist fehlgeschlagen. Damit du {plan} behältst, aktualisiere deine Karte über „Karte ändern“ innerhalb von {count} Tag, bis zum {date}.",
    "other":
      "Eine Zahlung ist fehlgeschlagen. Damit du {plan} behältst, aktualisiere deine Karte über „Karte ändern“ innerhalb von {count} Tagen, bis zum {date}.",
  },
  "GroupBillingPanel.paymentFailedFree":
    "Eine Zahlung ist fehlgeschlagen, deshalb ist die Gruppe jetzt im kostenlosen Tarif. Aktualisiere deine Karte über „Karte ändern“, um {plan} zurückzubekommen.",
  "GroupBillingPanel.paymentFailedNoPlan":
    "Eine Zahlung ist fehlgeschlagen, deshalb hat die Gruppe keinen Tarif mehr. Aktualisiere deine Karte über „Karte ändern“, um {plan} zurückzubekommen.",
  "GroupBillingPanel.offline": "Der Server ist nicht erreichbar. Versuche es noch einmal.",
  "GroupBillingPanel.unreadable": "Der Tarif konnte nicht geladen werden",
  "GroupBillingPanel.unsafePage":
    "Der Zahlungsanbieter hat eine Adresse zurückgeschickt, die diese App nicht öffnet.",
  "GroupBillingPanel.checkoutUnreachable":
    "Die Bezahlseite von Stripe konnte nicht geöffnet werden. Prüfe deine Verbindung und versuche es noch einmal.",
  "GroupBillingPanel.portalUnreachable":
    "Die Abrechnungsseite von Stripe konnte nicht geöffnet werden. Prüfe deine Verbindung und versuche es noch einmal.",
  "GroupBillingPanel.title": "Abrechnung",
  "GroupBillingPanel.description":
    "Was <group>{group}</group> zahlt. Die Abrechnung läuft über Stripe.",
  "GroupBillingPanel.loading": "Tarif wird geladen",
  "GroupBillingPanel.statusTrial": "Testphase",
  "GroupBillingPanel.statusRenews": "Verlängert sich am {date}",
  "GroupBillingPanel.statusEnds": "Endet am {date}",
  "GroupBillingPanel.statusPaymentFailed": "Zahlung fehlgeschlagen",
  "GroupBillingPanel.off": "Alle Gruppen sind im kostenlosen Tarif.",
  "GroupBillingPanel.ownerOnly":
    "Nur <name>{name}</name>, der Inhaber der Gruppe, kann ihren Tarif ändern oder Rechnungen sehen.",
  "GroupBillingPanel.ownerOnlyUnknown":
    "Nur der Inhaber der Gruppe kann ihren Tarif ändern oder Rechnungen sehen.",
  "GroupBillingPanel.price": "{plan} kostet {price} pro Mitglied und Monat.",
  "GroupBillingPanel.priceForGroup": {
    "one": "Mit {count} Mitglied würde <group>{group}</group> {total} im Monat zahlen.",
    "other": "Mit {count} Mitgliedern würde <group>{group}</group> {total} im Monat zahlen.",
  },
  "GroupBillingPanel.opening": "Stripe wird geöffnet …",
  "GroupBillingPanel.opensStripe": "(öffnet Stripe)",
  "GroupBillingPanel.startTrial": {
    "one": "{count} Tag kostenlos testen",
    "other": "{count} Tage kostenlos testen",
  },
  "GroupBillingPanel.upgrade": "Auf {plan} upgraden",
  "GroupBillingPanel.trialUsedOn":
    "Du hast deine kostenlose Testphase schon für die Gruppe <name>{name}</name> genutzt.",
  "GroupBillingPanel.trialUsed":
    "Du hast deine kostenlose Testphase schon für eine andere Gruppe genutzt.",
  "GroupBillingPanel.finePrint":
    "Monatliche Abrechnung pro Mitglied. Jederzeit kündbar, {plan} bleibt bis zum Ende des Zeitraums.",
  "GroupBillingPanel.trialEnds": {
    "one": "Die Testphase endet in {count} Tag, am {date}.",
    "other": "Die Testphase endet in {count} Tagen, am {date}.",
  },
  "GroupBillingPanel.trialThen":
    "Danach zahlt <group>{group}</group> {total} im Monat, wenn du nicht kündigst.",
  "GroupBillingPanel.seats": {
    "one": "{total} im Monat, für {count} Mitglied zu je {price}, den Inhaber eingerechnet.",
    "other": "{total} im Monat, für {count} Mitglieder zu je {price}, den Inhaber eingerechnet.",
  },
  "GroupBillingPanel.ending":
    "{plan} endet am {date}. Danach wechselt die Gruppe in den kostenlosen Tarif.",
  "GroupBillingPanel.endingNoDate":
    "{plan} endet mit diesem Zeitraum. Danach wechselt die Gruppe in den kostenlosen Tarif.",
  "GroupBillingPanel.endingNoPlan":
    "{plan} endet am {date}. Danach hat die Gruppe keinen Tarif mehr.",
  "GroupBillingPanel.endingNoDateNoPlan":
    "{plan} endet mit diesem Zeitraum. Danach hat die Gruppe keinen Tarif mehr.",
  "GroupBillingPanel.renew": "{plan} verlängern",
  "GroupBillingPanel.gift": "Dieser Tarif ist ein Geschenk bis zum {date}.",
  "GroupBillingPanel.giftNoEnd": "Dieser Tarif ist ein Geschenk ohne Enddatum.",
  "GroupBillingPanel.planHeading": "Tarif <plan>{plan}</plan>",
  "GroupBillingPanel.confirming":
    "Stripe bestätigt gerade deinen Tarif. Diese Seite aktualisiert sich von selbst.",
  "GroupBillingPanel.paymentMethod": "Zahlungsmethode",
  "GroupBillingPanel.paymentMethodText": "Die Karte, die Stripe für diesen Tarif belastet.",
  "GroupBillingPanel.changeCard": "Karte ändern",
  "GroupBillingPanel.invoices": "Rechnungen",
  "GroupBillingPanel.invoicesText":
    "Rechnungen und Belege für den Tarif zum Ansehen oder Herunterladen.",
  "GroupBillingPanel.viewInvoices": "Rechnungen ansehen",
  "GroupBillingPanel.cancelTitle": "{plan} kündigen",
  "GroupBillingPanel.cancelFree": "Wenn du vor dem {date} kündigst, zahlst du nichts.",
  "GroupBillingPanel.cancelKeep": "{plan} bleibt dir bis zum Ende des Zeitraums.",
  "GroupBillingPanel.cancelPlan": "Tarif kündigen",
  "GroupBillingPanel.periodTitle": "Abrechnungszeitraum",
  "GroupBillingPanel.monthly": "Monatlich",
  "GroupBillingPanel.yearly": "Jährlich",
  "GroupBillingPanel.priceYear": "{plan} kostet {price} pro Mitglied und Jahr.",
  "GroupBillingPanel.priceForGroupYear": {
    "one": "Mit {count} Mitglied würde <group>{group}</group> {total} im Jahr zahlen.",
    "other": "Mit {count} Mitgliedern würde <group>{group}</group> {total} im Jahr zahlen.",
  },
  "GroupBillingPanel.saving": "{amount} weniger als bei monatlicher Zahlung.",
  "GroupBillingPanel.savingMember": "{amount} weniger pro Mitglied als bei monatlicher Zahlung.",
  "GroupBillingPanel.finePrintYear":
    "Jährliche Abrechnung pro Mitglied. Jederzeit kündbar, {plan} bleibt bis zum Ende des Zeitraums.",
  "GroupBillingPanel.trialThenYear":
    "Danach zahlt <group>{group}</group> {total} im Jahr, wenn du nicht kündigst.",
  "GroupBillingPanel.seatsYear": {
    "one": "{total} im Jahr, für {count} Mitglied zu je {price}, den Inhaber eingerechnet.",
    "other": "{total} im Jahr, für {count} Mitglieder zu je {price}, den Inhaber eingerechnet.",
  },
  "GroupBillingPanel.periodMonthly":
    "Du zahlst monatlich. Jährlich kostet es {price} im Jahr, {saving} weniger.",
  "GroupBillingPanel.periodYearly": "Du zahlst jährlich. Monatlich kostet es {price} im Monat.",
  "GroupBillingPanel.periodHint": "Stripe zeigt dir vor dem Bestätigen, was du heute zahlst.",
  "GroupBillingPanel.switchYearly": "Zu jährlich wechseln",
  "GroupBillingPanel.switchMonthly": "Zu monatlich wechseln",
  "GroupBillingPanel.startHeading": "Starte mit <plan>{plan}</plan>",
  "GroupBillingPanel.unitMonth": "im Monat",
  "GroupBillingPanel.unitYear": "im Jahr",
  "GroupBillingPanel.unitMemberMonth": "pro Mitglied und Monat",
  "GroupBillingPanel.unitMemberYear": "pro Mitglied und Jahr",
  "FoundingPrice.offer": "Gründerpreis: noch {count} von {places} Plätzen frei.",
  "FoundingPrice.offerKept":
    "Er bleibt, solange du mit diesem Abrechnungszeitraum abonniert bist. Wenn du kündigst und dein Tarif endet oder wenn du den Abrechnungszeitraum wechselst, verlierst du diesen Preis endgültig.",
  "FoundingPrice.regular": "regulärer Preis",
  "FoundingPrice.month": "{price} im Monat",
  "FoundingPrice.year": "{price} im Jahr",
  "FoundingPrice.memberMonth": "{price} pro Mitglied und Monat",
  "FoundingPrice.memberYear": "{price} pro Mitglied und Jahr",
  "FoundingPrice.keptMonth": "Gründerpreis. Er bleibt, solange du monatlich zahlst.",
  "FoundingPrice.keptYear": "Gründerpreis. Er bleibt, solange du jährlich zahlst.",
  "FoundingPrice.soldOutTitle": "Keine Gründerplätze mehr frei",
  "FoundingPrice.soldOutText":
    "Der letzte Platz wurde vergeben, bevor sich deine Zahlung öffnete. {plan} kostet jetzt {amount}. Dir wurde nichts berechnet.",
  "FoundingPrice.holdFailed": "Wir konnten keinen Platz reservieren. Versuch es noch einmal.",
  "FoundingPrice.continueAt": "Weiter für {amount}",
  "FoundingPrice.periodMonthly": "Du zahlst monatlich. Jährlich kostet es {price} im Jahr.",
  "FoundingPrice.switchWarning": "Mit dem Wechsel verlierst du den Gründerpreis endgültig.",
  "FoundingPrice.cancelWarning": "Wenn du später neu abonnierst, zahlst du den regulären Preis.",
  "FoundingPrice.renew": "Verlängere vor dem {date}, um {amount} zu behalten.",
  "GroupBillingPanel.wholeGroup": {
    "one": "Für die ganze Gruppe, bis zu {count} Mitglied.",
    "other": "Für die ganze Gruppe, bis zu {count} Mitglieder.",
  },
  "GroupBillingPanel.wholeGroupNoCap": "Für die ganze Gruppe.",
  "GroupBillingPanel.continueToPayment": "Weiter zur Zahlung",
  "GroupBillingPanel.priceFlat": "{plan} kostet {price} im Monat für die ganze Gruppe.",
  "GroupBillingPanel.priceFlatYear": "{plan} kostet {price} im Jahr für die ganze Gruppe.",
  "GroupBillingPanel.finePrintFlat":
    "Monatliche Abrechnung. Jederzeit kündbar, {plan} bleibt bis zum Ende des Zeitraums.",
  "GroupBillingPanel.finePrintFlatYear":
    "Jährliche Abrechnung. Jederzeit kündbar, {plan} bleibt bis zum Ende des Zeitraums.",
  "GroupBillingPanel.refund": {
    "one":
      "Anders überlegt? Melde dich innerhalb von {count} Tag und du bekommst den vollen Betrag zurück.",
    "other":
      "Anders überlegt? Melde dich innerhalb von {count} Tagen und du bekommst den vollen Betrag zurück.",
  },
  "GroupBillingPanel.yearlyOffer": "Oder {price} im Jahr, {amount} weniger.",
  "GroupBillingPanel.yearlyOfferMember":
    "Oder {price} pro Mitglied und Jahr, also {amount} weniger pro Mitglied.",
  "GroupBillingPanel.continueToPaymentYear": "Weiter zur jährlichen Zahlung",
  "GroupBillingPanel.upgradeYear": "Jährlich auf {plan} upgraden",
  "GroupBillingPanel.renewsYear": "Heute {amount}, danach {amount} jedes Jahr, bis du kündigst.",
  "GroupBillingPanel.renewsYearTrial": {
    "one": "{count} Tag kostenlos, danach {amount} jedes Jahr, bis du kündigst.",
    "other": "{count} Tage kostenlos, danach {amount} jedes Jahr, bis du kündigst.",
  },
  "GroupBillingPanel.renewsMonth": "Heute {amount}, danach {amount} jeden Monat, bis du kündigst.",
  "GroupBillingPanel.renewsMonthTrial": {
    "one": "{count} Tag kostenlos, danach {amount} jeden Monat, bis du kündigst.",
    "other": "{count} Tage kostenlos, danach {amount} jeden Monat, bis du kündigst.",
  },
  "GroupBillingPanel.joinInstead":
    "Du möchtest der Gruppe einer anderen Person beitreten? Bitte ihren Inhaber um einen Einladungslink, statt selbst zu bezahlen.",
  "ReferralLink.title": "Freunde einladen",
  "ReferralLink.description":
    "Teile deinen Link. Wenn sich jemand darüber registriert und bezahlt, bekommt ihr beide einen Monat gratis.",
  "ReferralLink.label": "Dein Empfehlungslink",
  "ReferralLink.copy": "Link kopieren",
  "ReferralLink.copied": "Link kopiert",
  "GroupPurchases.title": "Einmalkäufe",
  "GroupPurchases.description": "Du zahlst jeweils nur einmal. Danach wird nichts mehr abgebucht.",
  "GroupPurchases.bought": "Das hat <group>{group}</group> gekauft.",
  "GroupPurchases.boughtMember":
    "Das hat <group>{group}</group> gekauft. Nur der Inhaber der Gruppe kann etwas kaufen.",
  "GroupPurchases.buy": "Kaufen",
  "GroupPurchases.buyLabel": "{product} kaufen (öffnet Stripe)",
  "GroupPurchases.total": "Stripe zeigt dir den Gesamtbetrag, bevor du bezahlst.",
  "GroupPurchases.history": "Bisherige Käufe",
  "GroupPurchases.confirming":
    "Wenn du bezahlt hast, erscheint dein Kauf hier, sobald Stripe die Zahlung bestätigt. Das kann einige Tage dauern. Prüfe vor einer erneuten Zahlung deine Kaufhistorie.",
  "GroupPurchases.checkHistory": "Sieh dir die letzten Käufe von „{group}“ an.",
  "PurchaseList.credits": "Guthabenpaket",
  "PurchaseList.times": "× {count}",
  "PurchaseList.refunded": "Erstattet am {date}",
  "PlanOffer.heading": "{name}, einmal bezahlt",
  "PlanOffer.covers": {
    "one":
      "Alles aus dem Abo, für die ganze Gruppe, bis zu {count} Mitglied. Einmal zahlen, ohne Verlängerung.",
    "other":
      "Alles aus dem Abo, für die ganze Gruppe, bis zu {count} Mitglieder. Einmal zahlen, ohne Verlängerung.",
  },
  "PlanOffer.coversNoCap":
    "Alles aus dem Abo, für die ganze Gruppe. Einmal zahlen, ohne Verlängerung.",
  "PlanOffer.until": "{now} bis {date} (UTC), danach {price}.",
  "PlanOffer.onSaleUntil": "{now} bis {date} (UTC).",
  "PlanOffer.subscribed":
    "Wenn du das kaufst, endet dein Abo zum Ende des laufenden Zeitraums und wird nicht erneut abgebucht.",
  "PlanOffer.subscribedUntil":
    "Wenn du das kaufst, endet dein Abo am {date} und wird nicht erneut abgebucht.",
  "PlanOffer.alreadyCancelled":
    "Dein Abo ist bereits gekündigt und endet am {date}. Es wird nicht erneut abgebucht.",
  "PlanOffer.pastDue":
    "Wenn du das kaufst, endet dein Abo am {date} und verlängert sich nicht. Bis dahin kann Stripe noch versuchen, die fehlgeschlagene Zahlung einzuziehen.",
  "PlanOffer.confirming":
    "Wenn du bezahlt hast, aktualisiert sich diese Seite von selbst, sobald Stripe die Zahlung bestätigt. Das kann einige Tage dauern, also bezahle nicht noch einmal.",
  "PlanOffer.done": "Zahlung bestätigt",
  "PlanOffer.doneText": "„{group}“ hat jetzt den Tarif {plan}.",
  "PlanOffer.buy": "{product} kaufen",
  "OwnedPlan.text": "Einmal bezahlt, ohne Verlängerung.",
  "OwnedPlan.ending": "Dein Abo endet am {date} und wird nicht erneut abgebucht.",
  "OwnedPlan.pastDue":
    "Dein Abo endet am {date} und verlängert sich nicht. Bis dahin kann Stripe noch versuchen, die fehlgeschlagene Zahlung einzuziehen.",
  "OwnedPlan.cancelTitle": "Dein Abo kündigen",
  "OwnedPlan.cancelButton": "Abo kündigen",
  "OwnedPlan.cancelKeepsPlan":
    "Diese Gruppe hat {plan} bereits, durch eine Kündigung geht nichts verloren.",
  "PurchaseList.quantity": "Anzahl: {count}",
  "PurchaseList.limit": {
    "one": "Nur der neueste Kauf wird angezeigt.",
    "other": "Nur die neuesten {count} Käufe werden angezeigt.",
  },
  "GroupBillingView.trialStarted": {
    "one": "Deine {count}-tägige Testphase für {plan} hat begonnen",
    "other": "Deine {count}-tägige Testphase für {plan} hat begonnen",
  },
  "GroupBillingView.trialUntil": "„{group}“ hat {plan} bis zum {date}.",
  "GroupBillingView.paid": "Du hast jetzt {plan}",
  "GroupBillingView.paidText": "Stripe hat die Zahlung für „{group}“ bestätigt.",
  "PlanRefusalNotice.notesTitle": "{group} hat das Notizlimit erreicht",
  "PlanRefusalNotice.notesTitleUnnamed": "Diese Gruppe hat das Notizlimit erreicht",
  "PlanRefusalNotice.membersTitle": "{group} hat das Mitgliederlimit erreicht",
  "PlanRefusalNotice.membersTitleUnnamed": "Diese Gruppe hat das Mitgliederlimit erreicht",
  "PlanRefusalNotice.filesTitle": "{group} hat das Dateilimit erreicht",
  "PlanRefusalNotice.filesTitleUnnamed": "Diese Gruppe hat das Dateilimit erreicht",
  "PlanRefusalNotice.storageTitle": "Der Speicher von {group} ist voll",
  "PlanRefusalNotice.storageTitleUnnamed": "Der Speicher dieser Gruppe ist voll",
  "PlanRefusalNotice.notesText": {
    "one":
      "Ihr Tarif erlaubt höchstens {count} Notiz. Bestehende Notizen kannst du weiterhin lesen und bearbeiten.",
    "other":
      "Ihr Tarif erlaubt höchstens {count} Notizen. Bestehende Notizen kannst du weiterhin lesen und bearbeiten.",
  },
  "PlanRefusalNotice.tooManyNotesTitle":
    "Diese Datei hat mehr Notizen, als in den Tarif von {group} passen",
  "PlanRefusalNotice.tooManyNotesTitleUnnamed":
    "Diese Datei hat mehr Notizen, als in den Tarif dieser Gruppe passen",
  "PlanRefusalNotice.tooManyNotesText": {
    "one": "Der Tarif erlaubt höchstens {count} Notiz. Es wurde nichts importiert.",
    "other": "Der Tarif erlaubt höchstens {count} Notizen. Es wurde nichts importiert.",
  },
  "PlanRefusalNotice.membersText": {
    "one": "Ihr Tarif erlaubt höchstens {count} Mitglied.",
    "other": "Ihr Tarif erlaubt höchstens {count} Mitglieder.",
  },
  "PlanRefusalNotice.filesText": {
    "one":
      "Ihr Tarif erlaubt höchstens {count} Datei in allen Notizen zusammen. Entferne eine Datei aus einer beliebigen Notiz, um Platz zu schaffen.",
    "other":
      "Ihr Tarif erlaubt höchstens {count} Dateien in allen Notizen zusammen. Entferne eine Datei aus einer beliebigen Notiz, um Platz zu schaffen.",
  },
  "PlanRefusalNotice.storageText": "Ihr Tarif hat keinen Platz für weitere Dateien.",
  "PlanRefusalNotice.rolesTitle": "Mitglieder hochstufen geht nur mit einem bezahlten Tarif",
  "PlanRefusalNotice.rolesText":
    "Im Tarif dieser Gruppe kannst du die Rolle eines Mitglieds herabstufen oder es entfernen, aber nicht hochstufen.",
  "PlanRefusalNotice.openBilling": "Reiter „Abrechnung“ öffnen",
  "PlanRefusalNotice.askOwner": "Bitte den Inhaber der Gruppe, den Tarif zu upgraden.",
  "PlanRefusalNotice.noNotesTitle": "Der Tarif von {group} enthält keine Notizen",
  "PlanRefusalNotice.noNotesTitleUnnamed": "Der Tarif dieser Gruppe enthält keine Notizen",
  "PlanRefusalNotice.noNotesText": "Wähle einen Tarif, um Notizen hinzuzufügen.",
  "PlanRefusalNotice.noMembersTitle": "Der Tarif von {group} enthält keine weiteren Mitglieder",
  "PlanRefusalNotice.noMembersTitleUnnamed":
    "Der Tarif dieser Gruppe enthält keine weiteren Mitglieder",
  "PlanRefusalNotice.noMembersText": "Wähle einen Tarif, um Mitglieder hinzuzufügen.",
  "PlanRefusalNotice.noFilesTitle": "Der Tarif von {group} enthält keine Dateien",
  "PlanRefusalNotice.noFilesTitleUnnamed": "Der Tarif dieser Gruppe enthält keine Dateien",
  "PlanRefusalNotice.noFilesText": "Wähle einen Tarif, um Dateien hinzuzufügen.",
  "SeatPriceConfirm.hint":
    "Jedes neue Mitglied kostet {price} mehr im Monat – mit einem weiteren Mitglied steigt der Preis der Gruppe also von {now} auf {next}. Die Differenz für den Rest dieses Zeitraums steht auf der nächsten Rechnung.",
  "SeatPriceConfirm.hintYear":
    "Jedes neue Mitglied kostet {price} mehr im Jahr – mit einem weiteren Mitglied steigt der Preis der Gruppe also von {now} auf {next}. Die Differenz für den Rest dieses Zeitraums steht auf der nächsten Rechnung.",
  "SeatPriceConfirm.accept": "Ich akzeptiere den höheren Preis für jede Person, die beitritt",
  "SeatPriceConfirm.notInApp":
    "Neue Mitglieder erhöhen die Abrechnung dieser Gruppe, deshalb kannst du sie in dieser App nicht einladen.",
} satisfies Catalog
