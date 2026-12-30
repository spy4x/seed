---
slug: backup-und-wiederherstellung-saas-selbst-hosten
language: de
translationOf: self-hosted-saas-backup-and-restore
title: "Backups für ein selbst gehostetes SaaS, und wie Sie beweisen, dass die Wiederherstellung klappt"
seoTitle: "Backup und Restore für selbst gehostetes SaaS: Postgres und Dateien"
description: Wie Sie ein selbst gehostetes SaaS (Datenbank, Dateien, Schlüssel) außerhalb des Servers sichern und die Wiederherstellung vorher testen.
tldr:
  - Sichern Sie Datenbank, hochgeladene Dateien und jeden Schlüssel, den es nur auf dem Server gibt, in einen Bucket bei einem anderen Anbieter.
  - Erst eine Wiederherstellung beweist ein Backup. Spielen Sie eine in eine Ersatzdatenbank ein; in Seed sind das vier Befehle.
  - Seed sichert täglich einen pg_dump, die Dateien und die Web-Push-Schlüssel mit restic und warnt, wenn das letzte Backup zwei Tage alt ist.
  - Eine Wiederherstellung auf einen Zeitpunkt gibt es nicht, bis zu einem Tag an Schreibvorgängen kann verloren gehen, und die gespeicherten Daten prüft es nicht selbst.
topic: Anleitungen
intro: "Ein SaaS auf dem eigenen Server ist günstig, bis die Platte stirbt. Hier steht, was Sie sichern, wo Sie es ablegen und wie Sie beweisen, dass die Wiederherstellung klappt, am Beispiel des Backups, das Seed mitbringt."
relatedFeature: deploy
coverAlt: "Eine violette Pflanze wächst aus einem Server-Turm auf einer kleinen Insel, und auf einer zweiten Insel jenseits des Wassers steht ein verschlossenes Glas mit einem Steckling derselben Pflanze neben einem Topf, in den er umgepflanzt wird."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-11-08T09:00:00Z
newsletter: true
devto: false
---

Um ein selbst gehostetes SaaS zu sichern, speichern Sie jeden Tag drei Dinge in einem Speicher bei
einem anderen Anbieter: einen Dump der Datenbank, die Dateien, die Ihre Nutzer hochgeladen haben,
und jeden Schlüssel, den es nur auf dem Server gibt. Verschlüsseln Sie das Backup, bewahren Sie
sein Passwort nicht auf dem Server auf und lassen Sie sich melden, wenn ein Lauf scheitert. Dann
kommt der Teil, den die meisten auslassen: Spielen Sie ein Backup in eine Ersatzdatenbank ein und
prüfen Sie, ob die Tabellen da sind. Bis dahin haben Sie einen Ordner voller Hoffnung.

Ein Server zum Festpreis ist die ganze Idee von Seed, und was Leute vom Selbsthosten abhält, ist
die Angst vor Datenverlust. Seed bringt ein Backup mit, das den täglichen Teil erledigt, sobald Sie
es einschalten. Die Probe bleibt Ihre Sache, denn Ihren Bucket und Ihr Passwort können nur Sie
prüfen. Die Befehle unten stammen aus der [Backup-Anleitung](/de/docs/backups) und der
[Anleitung zur Wiederherstellung](/de/docs/restore).

## Was muss ein selbst gehostetes SaaS sichern?

Alles, was Sie nicht aus git neu bauen können. Hier ist die Liste von Seed aus
[docs/backups.md](/de/docs/backups):

| Was                                   | Im Backup? | Warum                                                                     |
| ------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| Die Postgres-Datenbank, als `pg_dump` | Ja         | Konten, Gruppen und alles, was Nutzer angelegt haben.                     |
| Hochgeladene Dateien (Garage)         | Ja         | Seine Datenblöcke und die zwei neuesten stündlichen Kopien der Metadaten. |
| Die Web-Push-Schlüssel, `vapid.json`  | Ja         | Es gibt sie nur auf dem Server; ohne sie kommen keine Pushes mehr an.     |
| Valkey                                | Nein       | Ein Cache, er füllt sich von selbst wieder.                               |
| Die Env-Datei der Produktion          | Nein       | Sie enthält die Schlüssel des Backups. Bewahren Sie eine Kopie woanders.  |
| Dateien in einem anderen S3-Speicher  | Nein       | Die decken die Backups dieses Speichers ab.                               |

Die Env-Datei wird am häufigsten vergessen. Sie enthält den Schlüssel des Dateispeichers und das
Passwort des Backups; ein Backup mit dieser Datei gäbe beides jedem, der das Backup liest. Legen Sie
sie in Ihren Passwortmanager oder verschlüsselt in git, aber nicht nur auf den Server.

## Wo sollen die Backups liegen?

Nicht auf demselben Server und besser nicht beim selben Anbieter. Ein Backup auf der toten Platte
ist kein Backup, und ein Backup im selben Konto verschwindet mit einem gesperrten Konto. Das Backup
von Seed schreibt in jeden S3-kompatiblen Bucket. Der
[Beitrag zum Deployment](/blog/deploy-saas-to-one-hetzner-server) rechnet dafür mit Hetzner Object
Storage, das außerhalb des Servers liegt; ein Bucket bei einem zweiten Anbieter übersteht auch
Ärger mit dem ersten.

Drei Einstellungen zählen mehr als der Anbieter:

1. Ein Schlüssel nur für diesen Bucket, der dort lesen, schreiben und löschen darf und sonst
   nirgends.
2. Versionierung oder Object Lock am Bucket, wenn der Anbieter das hat. Der Schlüssel liegt auf dem
   Server, und wer den Server übernimmt, könnte sonst auch die Backups löschen. Mit dieser
   Einstellung kostet Sie „mein Server wurde gelöscht" einen Nachmittag.
3. Das Passwort des Repositorys, fern vom Server aufbewahrt. Ohne es lässt sich kein Snapshot
   lesen, weder von einem Angreifer noch von Ihnen.

## Wie erstellt Seed das Backup?

Steht `backup` in `COMPOSE_PROFILES`, läuft ein Container `backup` einmal beim Start und danach
alle 24 Stunden
([infra/backup/backup.sh](https://github.com/spy4x/seed/blob/main/infra/backup/backup.sh)). Er
speichert in ein [restic](https://restic.net)-Repository, das jeden Snapshot verschlüsselt und nur
überträgt, was sich seit dem letzten geändert hat.

Ein paar Entscheidungen in diesem Skript bestimmen, ob Sie ein Backup bekommen oder eine Datei,
die nur so aussieht.

restic startet `pg_dump` selbst und speichert nichts, wenn `pg_dump` scheitert. Ein abgebrochener
Dump wird so nie zum Snapshot. `pg_dump` exportiert konsistent, während die App weiter liest und
schreibt, und blockiert keine anderen Nutzer
([Postgres-Dokumentation](https://www.postgresql.org/docs/current/app-pgdump.html)), also bleibt die
App online.

Der Dump kommt aus der Postgres-Version des Servers. Das Backup-Image baut auf dem Image der
Datenbank auf
([infra/backup/Dockerfile](https://github.com/spy4x/seed/blob/main/infra/backup/Dockerfile)),
daher hinken `pg_dump` und `pg_restore` dem Server nie hinterher.

Den Dump selbst lässt das Skript unkomprimiert. restic komprimiert ihn und erkennt Unverändertes nur
in unkomprimierten Daten, so bleibt der tägliche Dump einer kaum veränderten Datenbank klein.

Alte Snapshots dünnen mit dem Alter aus. Alle Snapshots der letzten zwei Tage bleiben, dann einer
pro Tag für eine Woche, einer pro Woche für einen Monat und einer pro Monat für ein halbes Jahr
([restic `forget`](https://restic.readthedocs.io/en/stable/060_forget.html)).

Ein abgebrochener Lauf räumt hinter sich auf. Ein Neustart oder der OOM-Killer kann eine Sperre von
restic zurücklassen, darum entfernt jeder Lauf zuerst veraltete Sperren. Trifft ein Lauf auf eine
aktive Sperre, versucht er es nach einer Stunde erneut.

Zum Einschalten brauchen Sie das Profil `backup`, vier Variablen in der Env-Datei und ein
Deployment. Bis Sie es einrichten, ist das Profil aus, ein neues Produkt hat also noch kein Backup.

## Woran sehen Sie, dass das Backup noch läuft?

Ein Backup, das im März stehen geblieben ist, fällt im Juni auf, an dem Tag, an dem Sie es
brauchen. Seed meldet es dreifach:

- `docker ps` zeigt den Backup-Container als unhealthy, wenn das letzte vollständige Backup älter
  als zwei Tage ist.
- Der Alarm `BackupMissing`
  ([infra/configs/alerts.yml](https://github.com/spy4x/seed/blob/main/infra/configs/alerts.yml))
  schickt dieselbe Nachricht an ntfy, und `BackupNeverSucceeded` schlägt an, wenn Läufe scheitern
  und in den letzten 14 Tagen keiner fertig wurde, etwa bei einem Backup, das nie funktioniert hat.
- Die Seite System im Admin-Bereich warnt, wenn das letzte Backup 26 Stunden alt ist, und zeigt ab
  48 einen Fehler
  ([libs/domain/identity/admin-system.ts](https://github.com/spy4x/seed/blob/main/libs/domain/identity/admin-system.ts)).

Das Log nennt die Ursache: ein falsches Passwort oder ein falscher Schlüssel, eine Sperre oder ein
Repository, das nicht antwortet.

## Wie beweisen Sie, dass die Wiederherstellung klappt?

Indem Sie einen Snapshot in eine Ersatzdatenbank neben der echten einspielen, während die App
weiterläuft. In Seed auf dem Server, im Ordner der App (`<db>` ist Ihr `DB_NAME`):

```sh
deno task compose exec db psql -d postgres -c 'CREATE DATABASE "<db>_restore_test"'
deno task compose run --build --rm backup restore
deno task compose run --build --rm -e PGDATABASE=<db>_restore_test backup restore <snapshot id>
deno task compose exec db psql -d <db>_restore_test -c '\dt'
```

Die zweite Zeile listet die Snapshots und ändert nichts. Die dritte spielt den genannten ein, und
die Tabellenliste aus der letzten Zeile muss mit der echten Datenbank übereinstimmen.

Danach löschen Sie die Ersatzdatenbank. Das dauert ein paar Minuten, und danach haben Sie „wir haben
Backups" mit eigenen Augen gesehen.

Machen Sie das einmal, nachdem Sie das Backup eingeschaltet haben, und wieder nach jeder großen
Änderung: eine neue Postgres-Version, ein neuer Bucket, ein neues Passwort.

Das Skript selbst testet Seed auch. `deno task test:backup` und der CI-Schritt `backup-restore`
sichern bei jedem Pull Request eine Datenbank mit dem echten Skript, spielen sie in eine leere ein
und vergleichen die Zeilen
([infra/backup/restore.test.sh](https://github.com/spy4x/seed/blob/main/infra/backup/restore.test.sh)).
Derselbe Test bricht einen Lauf mittendrin ab und prüft, dass der nächste gelingt, und hält zwei
Projekte in einem Repository auseinander. Das testet das Skript. Ihren Bucket, Ihren Schlüssel und
Ihr Passwort prüft nur Ihre eigene Probe.

## Wie stellen Sie im Ernstfall wieder her?

Langsam und ohne etwas zu überschreiben. Alle Befehle stehen in der
[Anleitung zur Wiederherstellung](/de/docs/restore), und das sind die Schritte dahinter:

1. App anhalten, die beschädigte Datenbank umbenennen und eine leere anlegen. Die
   Wiederherstellung verweigert eine Datenbank mit Tabellen, damit sich zwei Stände nie mischen.
2. Den Snapshot nach Datum wählen. Ein Snapshot nach dem Schaden enthält den Schaden, also ist der
   neueste nicht immer der richtige. Deshalb hat `restore` keinen Standardwert und nennt Snapshot
   und Zeitpunkt, bevor es etwas einspielt.
3. In einer Transaktion einspielen. Scheitert die Wiederherstellung mittendrin, wird sie
   zurückgerollt und die Datenbank bleibt leer (`pg_restore --single-transaction`,
   [Postgres-Dokumentation](https://www.postgresql.org/docs/current/app-pgrestore.html)).
4. Erst den Cache neu starten, dann die App. Migrationen, die neuer als der Snapshot sind, laufen
   wie bei jedem Start.
5. Die Dateien aus derselben Nacht wie die Datenbank zurückholen.

Auf einem neuen Server lassen Sie das Backup aus, bis die Wiederherstellung fertig ist. Sonst
sichert der neue Server jeden Tag seine leere Datenbank in dasselbe Repository, und nach sieben
Läufen fängt die Bereinigung an, die Snapshots des alten Servers zu löschen. Diese Lektion ist hier
billiger zu haben.

## Was kann das Backup von Seed nicht?

- Es kann nicht auf einen beliebigen Zeitpunkt zurück. Es ist ein Dump pro Tag, ein Ausfall kann
  also bis zu einem Tag an Schreibvorgängen kosten, und für die meisten Produkte auf einem Server
  ist das der richtige Tausch. Seed archiviert kein WAL. Ist eine Stunde verlorener Bestellungen
  für Ihr Produkt zu viel, brauchen Sie das zusätzlich.
- Es liest die gespeicherten Daten nicht selbst zurück. `restic check` prüft die Struktur des
  Repositorys, `--read-data` liest jedes gespeicherte Pack
  ([restic-Dokumentation](https://restic.readthedocs.io/en/stable/045_working_with_repos.html)),
  aber das Skript startet keins von beiden. Von Hand geht es so:
  `deno task compose run --rm backup restic check --read-data-subset=10%`.
- Es probt die Wiederherstellung nicht für Sie. Die CI testet das Skript, Ihren Bucket müssen Sie
  selbst prüfen.
- Es sichert die Env-Datei nicht, mit Absicht.
- Es schreibt nicht über SSH: Das Repository muss ein S3-Bucket sein.
- Es ist aus, bis Sie es einschalten.

## Jetzt Sie

Wenn Seed bei Ihnen schon läuft, proben Sie heute eine Wiederherstellung: vier Befehle, ein paar
Minuten. Wenn Sie noch entscheiden, wo Sie hosten, beginnen Sie mit
[Seed installieren und lokal starten](/blog/install-seed-and-run-it-locally), dann
[auf einen Hetzner-Server bringen](/blog/deploy-saas-to-one-hetzner-server) und das Backup gleich
mit einschalten. Ist etwas in den Anleitungen unklar?
[Öffnen Sie ein Issue](https://github.com/spy4x/seed/issues), und ich verbessere es.
