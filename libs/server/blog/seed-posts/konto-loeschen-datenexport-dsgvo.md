---
slug: konto-loeschen-datenexport-dsgvo
language: de
translationOf: account-deletion-and-data-export-gdpr
title: "Konto löschen und Daten exportieren im SaaS, richtig gemacht"
seoTitle: "Konto löschen und Datenexport nach DSGVO im SaaS umsetzen"
description: "Wie Nutzer ihr SaaS-Konto löschen und ihre Daten nach DSGVO herunterladen, ohne dass ein Team seine gemeinsame Arbeit verliert oder eine Karte weiter belastet wird."
tldr:
  - Fragen Sie das Passwort ab, melden Sie die Person überall ab und löschen Sie endgültig erst nach 7 Tagen. Eine Anmeldung in dieser Zeit stellt das Konto wieder her.
  - Lehnen Sie die Löschung ab, solange die Person eine Gruppe besitzt, die andere nutzen, oder einen Tarif, der noch abbucht, und nennen Sie jede dieser Gruppen.
  - Inhalte in gemeinsamen Gruppen bleiben, mit "Gelöschter Nutzer" als Autor. Alles andere über die Person geht in einer Transaktion.
  - Der Export ist ein ZIP mit JSON und CSV, im Hintergrund gebaut, nur mit den eigenen Daten der Person, eine Anfrage pro Tag.
topic: Anleitungen
intro: "Jedes SaaS muss Menschen gehen lassen und ihnen ihre Daten mitgeben. Die einfache Version löscht eine Zeile und kippt eine Tabelle aus. Hier ist die Version, die keine gemeinsame Teamarbeit zerstört und keine Karte weiter belastet, mit dem getesteten Code von Seed als Beispiel."
relatedFeature: sign-in
coverAlt: "Ein Hochbeet mit violetten Pflanzen, in dem eine Stelle frische Erde zeigt, wo eine Pflanze herausgehoben wurde, und daneben eine versiegelte violette Kiste mit einem Blatt auf dem Deckel."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-09T09:00:00Z
newsletter: true
devto: false
---

Damit Kontolöschung und Datenexport in einem SaaS DSGVO-gerecht funktionieren, fragen Sie das
Passwort erneut ab, melden die Person auf allen Geräten ab und löschen endgültig erst nach einer
kurzen Wartezeit, die eine Anmeldung rückgängig macht. Lehnen Sie die Löschung ab, solange sie
gemeinsame Daten anderer Menschen mitreißen oder ein Abo zurücklassen würde, das eine Karte belastet,
an die niemand mehr herankommt. Für den Export bauen Sie im Hintergrund eine Datei mit allem über die
Person, ohne Daten anderer und ohne Geheimnisse, und geben sie über einen kurzlebigen Link heraus.
Damit decken Sie die Rechte auf Auskunft, Löschung und Datenübertragbarkeit ab, ohne die zwei
klassischen Unfälle: Ein Team verliert seinen gemeinsamen Arbeitsbereich, und ein Geist zahlt Ihnen
weiter.

Seed, mein kostenloser SaaS-Starter, kann beides. Dieser Beitrag zeigt, wie es funktioniert und
warum, mit Links zu Code und Tests, und endet mit dem, was Seed noch nicht kann.

## Was verlangt die DSGVO wirklich?

Drei Rechte und eine Frist. Ich bin kein Jurist, darum hier der
[Text der Verordnung](https://eur-lex.europa.eu/eli/reg/2016/679/oj) selbst:

- **Auskunft (Artikel 15).** Eine Person kann eine Kopie der personenbezogenen Daten verlangen, die
  Sie über sie speichern.
- **Löschung (Artikel 17).** Eine Person kann verlangen, dass ihre Daten "unverzüglich" gelöscht
  werden, mit Ausnahmen wie rechtlichen Pflichten und Rechtsansprüchen.
- **Datenübertragbarkeit (Artikel 20).** Eine Person kann die Daten, die sie Ihnen gegeben hat, "in
  einem strukturierten, gängigen und maschinenlesbaren Format" erhalten, um sie mitzunehmen.
- **Die Frist (Artikel 12).** Sie antworten innerhalb eines Monats, kostenlos. Bei "offenkundig
  unbegründeten oder – insbesondere im Fall von häufiger Wiederholung – exzessiven" Anträgen dürfen
  Sie ablehnen oder ein Entgelt verlangen.

Ein Knopf, den die Person selbst drückt, erledigt das alles in Sekunden und erspart Ihnen den
Mailwechsel von Hand. Nicht umsonst steht er auf der [Launch-Checkliste](/de/saas-launch-checklist).

## Wie sollte die Kontolöschung ablaufen?

In Seed beginnt sie im Profil auf der Seite "Konto löschen" und läuft so ab
([libs/server/auth/account-deletion.ts](https://github.com/spy4x/seed/blob/main/libs/server/auth/account-deletion.ts)):

1. **Erneut einen Nachweis verlangen.** Der Dialog will das Passwort und, mit aktivierter
   Zwei-Faktor-Anmeldung, den Code aus der Authenticator-App. Wer sich nur mit Google oder GitHub
   anmeldet, meldet sich dort noch einmal an. Eine gestohlene Sitzung allein löscht niemanden
   ([apps/api/routes/auth-account-deletion.ts](https://github.com/spy4x/seed/blob/main/apps/api/routes/auth-account-deletion.ts)).
2. **Prüfen, was die Löschung verhindert**, noch bevor das Passwort gelesen wird, damit niemand es
   umsonst eintippt (nächster Abschnitt).
3. **Weich löschen und überall abmelden.** Das Konto ist sofort verborgen, jede Sitzung endet, und
   offene Einladungen in die Gruppen der Person werden widerrufen.
4. **7 Tage warten** (`ACCOUNT_DELETION_GRACE_DAYS`). Eine Mail nennt den Tag der Löschung und geht
   nur an eine bestätigte Adresse, sodass jemand, der eine unbestätigte besetzt, nichts erfährt.
5. **Eine Anmeldung in dieser Zeit stellt das Konto wieder her**, und eine weitere Mail sagt das.
   Die Sitzungen auf anderen Geräten bleiben beendet.
6. **Endgültig löschen**, wenn die Zeit um ist, als Job, mit einem nächtlichen Lauf als Netz.

Warum warten? Weil "Ich habe mein Konto aus Versehen gelöscht" und "Jemand an meinem Laptop hat es
gelöscht" echte Supportfälle sind und eine Woche Sie nichts kostet. Die DSGVO verlangt eine
unverzügliche Löschung; eine Woche innerhalb der Monatsfrist ist kein schuldhaftes Zögern. Gäste sind die Ausnahme: Sie haben kein Passwort, mit dem sie zurückkommen könnten,
also geht ihr Konto sofort.

## Was sollte eine Löschung verhindern?

Zwei Dinge, und Seed nennt jede betroffene Gruppe, damit die Person weiß, was zu tun ist:

| Die Person besitzt eine Gruppe, die…                    | Was Seed sagt                                         | Warum es stoppt                                             |
| ------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------- |
| andere noch nutzen                                      | "Übertrage sie oder entferne die anderen Mitglieder." | Die Löschung würde deren Notizen mitlöschen.                |
| einen bezahlten Tarif hat, der sich verlängert          | "Kündige zuerst den Tarif."                           | Der Zahlungsanbieter würde die Karte weiter belasten.       |
| einen gekündigten Tarif hat, der bis zu einem Tag läuft | "Warte, bis er endet.", mit dem Tag                   | Die Gruppe und ihr bezahlter Zeitraum verschwänden zu früh. |

Die Prüfung läuft dreimal: vor der Anfrage, noch einmal unter Zeilensperren darin und ein letztes
Mal direkt vor der endgültigen Löschung. Die letzte fängt ein Abo ab, das während der Wartezeit
dazukam: Dieses Konto bleibt weich gelöscht, und der nächtliche Lauf versucht es erneut. Besitz und
Rollen funktionieren, wie der [Beitrag über Gruppen und Rollen](/de/blog/mandantenfaehiges-saas-gruppen-rollen-postgres)
erklärt, und der [Beitrag über Abrechnung pro Nutzer](/de/blog/abrechnung-pro-nutzer-stripe-webhooks)
zeigt, warum sich die Platzzahl der anderen Gruppen von selbst korrigiert, wenn ein Mitglied so
geht.

## Was wird gelöscht, und was bleibt?

Die endgültige Löschung ist eine Transaktion. Ihre letzten vier Zeilen:

```ts
await tx`DELETE FROM outbox_events WHERE actor_user_id = ${userId}`
await handOverBinnedGroups(tx, userId)
await tx`DELETE FROM groups WHERE owner_user_id = ${userId}`
await tx`DELETE FROM auth_users WHERE id = ${userId}`
```

Alles andere folgt aus den Fremdschlüsseln:

| Was                                                                                   | Nach der endgültigen Löschung                          |
| ------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Anmeldeschlüssel, Sitzungen, Profil, Einstellungen, Push-Geräte, eigene Audit-Zeilen  | Mit dem Konto gelöscht.                                |
| Gruppen, die nur die Person nutzte, mit Notizen, Mitgliedern, Abrechnung, Einladungen | Gelöscht.                                              |
| Notizen, Aktivität und Mitgliederänderungen in Gruppen anderer                        | Bleiben, mit "Gelöschter Nutzer" als Autor.            |
| Eine Gruppe der Person im Papierkorb, die einen weiteren Admin hat                    | Geht an den Admin, der am längsten dabei ist.          |
| Ihr Profilbild und ihre Dateien in gelöschten Gruppen                                 | Vorgemerkt und in der Nacht aus dem Speicher gelöscht. |

Die Zeile "Gelöschter Nutzer" ist die, die oft falsch gemacht wird. Eine Notiz, die Sie im
Arbeitsbereich Ihres Teams geschrieben haben, ist auch die Arbeit des Teams. Sie zu löschen würde
Löcher in dessen Verlauf reißen, also behält Seed den Text und vergisst den Autor
(`ON DELETE SET NULL`).

Die Übergabe von Gruppen im Papierkorb ist die feine Stelle: Wer kurz vor der Kontolöschung eine
gemeinsame Gruppe in den Papierkorb legt, soll sie nicht den Admins wegnehmen, die sie noch
wiederherstellen könnten.

## Wie baut man den Datenexport?

In Seed fordert man ihn im Profil unter "Deine Daten" an, oder über die Suche nach "Meine Daten
herunterladen". Dann ([docs/data-export.md](/de/docs/data-export)):

1. Die API speichert die Anfrage und stellt einen Job in die Warteschlange.
2. Der Worker liest die Daten der Person in einem konsistenten Snapshot und legt ein ZIP im
   Dateispeicher ab: `data.json`, eine CSV pro Bereich (UTF-8 mit Byte-Order-Mark, damit
   Tabellenprogramme Umlaute richtig lesen) und eine `README.txt`, die die Dateien erklärt.
3. Die Person bekommt eine Nachricht im Posteingang und eine Mail an eine bestätigte Adresse.
4. Der Download-Link gilt fünf Minuten. Die Datei wird nach 7 Tagen gelöscht.

Schwierig ist, was hineingehört. Die Regel: nur, was die Person betrifft oder von ihr stammt, nie
Daten anderer und nie ein Geheimnis. Also Profil, Einstellungen, Sitzungen, Gruppen mit Name und
Rolle, ihre Notizen und Tags, die von ihr angehängten Dateien (Name, Typ und Größe, nicht der
Inhalt), Benachrichtigungen, API-Tokens ohne das Token selbst und so weiter. Nie die anderen
Mitglieder einer Gruppe, ein Passwort-Hash, ein Push-Schlüssel oder ein Abmeldeschlüssel. Ein
Integrationstest legt fremde Zeilen und bekannte Geheimnisse an und prüft, dass keines davon in der
Datei landet.

Eine Anfrage pro Tag und Person; eine zweite bekommt 429 mit `Retry-After`. Das ist die "häufige
Wiederholung" aus Artikel 12 als Regel, und es verhindert, dass jemand Ihren Worker zur ZIP-Fabrik
macht. Ist der Dateispeicher aus (`FILES=false`), antwortet der Export mit 409 `FILES_OFF`, und die
App blendet den Knopf aus.

Der Besitzer einer Gruppe bekommt zusätzlich die Gruppe selbst als Tabellen, eine CSV pro Art von
Einträgen, aus dem Aktionsmenü der Gruppe
([Make it exportable](/de/docs/aggregate-lifecycle#make-it-exportable)). Das sind die Daten des
Teams, die ein persönlicher Export bewusst weglässt.

## Woher wissen Sie, dass es funktioniert?

Tests, die langweilige Sorte, die die teuren Fehler fängt:

- [account-deletion.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/account-deletion.integration.test.ts)
  prüft, dass nach der endgültigen Löschung keine Tabelle mehr eine Zeile hat, die auf die Person
  verweist, dass eine Anmeldung in der Wartezeit das Konto wiederherstellt, dass eine gemeinsame
  Gruppe oder ein laufendes Abo die Löschung stoppt und dass ein Passwort-Reset und die Löschung im
  selben Moment beide ohne Deadlock fertig werden.
- [data-export.integration.test.ts](https://github.com/spy4x/seed/blob/main/tests/integration/data-export.integration.test.ts)
  prüft, dass die Datei die Zeilen der Person enthält und kein Geheimnis und keine Daten anderer,
  dass es eine Anfrage pro Tag gibt und dass niemand die Datei eines anderen herunterlädt.
- Zwei Browsertests klicken sich durch:
  [account-delete.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/account-delete.e2e.ts) und
  [data-export.e2e.ts](https://github.com/spy4x/seed/blob/main/e2e/data-export.e2e.ts).

## Und die Backups einer gelöschten Person?

Dort ist sie noch eine Weile. Das tägliche Backup von Seed behält ein halbes Jahr lang einen
Snapshot pro Monat ([docs/backups.md](/de/docs/backups)), also leben die Zeilen einer gelöschten
Person bis zu sechs Monate in verschlüsselten Snapshots weiter. Seed ändert alte Snapshots nicht,
und eine Wiederherstellung bringt jedes seitdem gelöschte Konto zurück; die
[Anleitung zur Wiederherstellung](/de/docs/restore) hat keinen Schritt, der sie wieder löscht.

Was ich tun würde: Schreiben Sie in Ihre Datenschutzerklärung, wie lange Backups Daten behalten,
und prüfen Sie nach einer Wiederherstellung, wer seit diesem Snapshot um Löschung gebeten hat. Den
Rest zum Backup erklärt der [Beitrag über Backup und Wiederherstellung](/de/blog/backup-und-wiederherstellung-saas-selbst-hosten).

## Was kann Seed noch nicht?

- **Dem Export fehlen ein paar Kleinigkeiten.** Die Spaltenzuordnung, Optionen, Auswahlen und
  übersprungenen Zeilen jedes Imports ([#1046](https://github.com/spy4x/seed/issues/1046)) und der
  geschenkte Tarif einer Gruppe ([#1437](https://github.com/spy4x/seed/issues/1437)).
- **Kein Gruppenexport mit einem API-Token.** Ein Skript kann eine Gruppe noch nicht für sein
  eigenes Backup herunterladen ([#1426](https://github.com/spy4x/seed/issues/1426)).
- **Ein Operator kann kein fremdes Konto löschen.** Das Admin-Panel löscht nur Gäste. Wer keinen
  Zugang mehr hat, bekommt einen Link zum Zurücksetzen des Passworts und löscht das Konto selbst.
- **Keine Dateiinhalte im persönlichen Export.** Er listet die angehängten Dateien; die Dateien
  selbst lassen sich weiter aus ihren Einträgen in der App herunterladen.
- **Kein Bereinigen der Backups**, wie oben beschrieben.

Keiner dieser Punkte kostet jemanden Daten. Sie sind der Unterschied zwischen "richtig gemacht" und
"gemacht", und jeder hat sein Issue: Sie können zusehen, wie es geschlossen wird, oder den Pull
Request selbst schicken. Die [Anleitung zum Datenexport](/de/docs/data-export) zeigt außerdem, wie
eine neue Tabelle in den Export kommt, der Schritt, den die meisten Teams drei Features später
vergessen.
