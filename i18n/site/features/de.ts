import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "FeatureSignIn.nav": "Konten und Anmeldung",
  "FeatureSignIn.title": "Anmeldung, erledigt",
  "FeatureSignIn.lead":
    "Leute registrieren sich mit E-Mail-Adresse und Passwort und bestätigen die Adresse mit einem Code. Sie können ein vergessenes Passwort zurücksetzen, mit Google oder GitHub weitermachen, sich mit einem Passkey anmelden oder sich einen Anmeldecode per E-Mail schicken lassen, der sie auch gleich registriert. Oder sie probieren die App erst in einem Gastkonto aus und fügen später eine Anmeldemethode hinzu. Mit einer Authenticator-App kommt Zwei-Faktor-Authentifizierung (2FA) dazu. Die zugehörigen Wiederherstellungscodes gelten jeweils nur einmal. Jeder sieht alle Geräte, auf denen er angemeldet ist, und kann die anderen abmelden. Wer eine Anmeldemethode ändert, muss sich ausweisen und bekommt eine E-Mail.",
  "FeatureSignIn.fact1":
    "Passwörter mit PBKDF2-SHA-256 über Web Crypto gehasht, standardmäßig mit 600.000 Runden",
  "FeatureSignIn.fact2": "Signierte Sitzungscookies und ein Audit-Trail für jedes Anmeldeereignis",
  "FeatureSignIn.fact3": "Persönliche API-Tokens, nur als Hashes mit Schlüssel gespeichert",
  "FeatureSignIn.mcp":
    "Ein MCP-Endpunkt, <code>/api/v1/mcp</code>: Man gibt Claude oder Gemini für eine Gruppe frei und kann den Zugriff jederzeit widerrufen. <guide>So richtest du es ein</guide>",
  "FeatureSignIn.fact4":
    "Passkeys: Gespeichert wird nur der öffentliche Schlüssel, und jede Anmelde-Challenge gilt nur einmal",
  "FeatureSignIn.fact5":
    "Anmeldecodes per E-Mail: Ein 8-stelliger Code meldet an oder registriert, gilt nur einmal, 10 Minuten lang und nur im Browser, der ihn angefordert hat, und wird nur als Hash gespeichert",
  "FeatureSignIn.fact6":
    "Gastkonten (anonyme Anmeldung): Besucher starten mit einem Klick ohne Anmeldemethode und fügen demselben Konto später E-Mail und Passwort, Google, GitHub oder einen Passkey hinzu",
  "FeatureSignIn.fact7":
    "Falsche Passwörter werden pro Anmeldename über alle Netzwerkadressen hinweg gezählt, danach folgt eine kurze Sperre",
  "FeatureSignIn.code": "Code der Anmeldung lesen",
  "FeatureTeams.nav": "Gruppen und Rollen",
  "FeatureTeams.title": "Gruppen mit Rollen, ab der ersten Minute",
  "FeatureTeams.lead":
    "Jedes Konto bekommt bei der Registrierung eine persönliche Gruppe. Leute legen gemeinsame Gruppen an, laden andere ein, vergeben Rollen vom Betrachter bis zum Inhaber und übertragen eine Gruppe in einem Schritt. Eine gelöschte Gruppe lässt sich innerhalb von 30 Tagen wiederherstellen, und jede Gruppe führt ein Aktivitätsprotokoll.",
  "FeatureTeams.fact1":
    "Die Gruppe ist die einzige Mandantengrenze: Persönliche und gemeinsame Daten durchlaufen dieselbe Prüfung",
  "FeatureTeams.fact2": "Die App, ihr Code und diese Website nennen sie alle „Gruppe“",
  "FeatureTeams.fact3": "Kein zweites Rechtemodell, das mit dem ersten synchron bleiben muss",
  "FeatureTeams.fact4": "Einladungen, Rollenwechsel und Inhaberwechsel, jeweils mit eigenen Tests",
  "FeatureTeams.code": "Code der Gruppen lesen",
  "FeatureOverview.nav": "Gruppenübersicht",
  "FeatureOverview.title": "Eine Übersicht für jede Gruppe",
  "FeatureOverview.lead":
    "Wichtige Zahlen und ein Diagramm für jeden beliebigen Zeitraum. Jeder kann die Widgets ausblenden und umsortieren, und das Layout folgt ihm auf seine anderen Geräte.",
  "FeatureOverview.fact1": "Jede Zahl im Vergleich zum Vorzeitraum, ohne rotes oder grünes Urteil",
  "FeatureOverview.fact2": "Nur Zählungen: kein Notiztext und keine Ranglisten von Personen",
  "FeatureOverview.fact3": "Jedes Widget lädt, scheitert und versucht es erneut für sich allein",
  "FeatureOverview.fact4":
    "Ein neues Aggregat bringt seine eigenen Widgets mit, und der Adminbereich zeigt sie auch",
  "FeatureOverview.code": "Code der Übersichts-Widgets lesen",
  "FeatureBilling.nav": "Abrechnung pro Mitglied",
  "FeatureBilling.title": "Abrechnung pro Mitglied, über Stripe",
  "FeatureBilling.lead":
    "Leute sehen eine Preistabelle, einen kostenlosen Tarif mit Limits und eine 14-tägige Testphase für den Bezahltarif. Der Inhaber sieht vor der Einladung, was ein weiteres Mitglied kostet, und bekommt einen klaren Hinweis mit Datum, wenn eine Karte nicht durchgeht.",
  "FeatureBilling.fact1":
    "Stripe Checkout und das Kundenportal; der Webhook ist die einzige Quelle für den Tarif",
  "FeatureBilling.fact2": "Mengen, die der Zahl der Mitglieder folgen",
  "FeatureBilling.fact3":
    "Eine Schonfrist nach einer fehlgeschlagenen Zahlung, standardmäßig 7 Tage",
  "FeatureBilling.fact4": "Tariflimits werden auf dem Server geprüft, nicht nur in der App",
  "FeatureBilling.fact5": "Einmalkäufe, etwa ein Guthabenpaket, über denselben Stripe Checkout",
  "FeatureBilling.fact6":
    "Auf Wunsch Stripe Managed Payments: Stripe verkauft als Merchant of Record und übernimmt die Steuererklärung, sobald es das Konto freigibt",
  "FeatureBilling.referral":
    "Eine Empfehlungsprämie: Teile deinen Link, und beide Gruppen bekommen einen Monat gratis, sobald die eingeladene Person bezahlt",
  "FeatureBilling.notYet1": "Andere Zahlungsanbieter als Stripe",
  "FeatureBilling.code": "Abrechnungsanleitung lesen",
  "FeaturePrivacy.nav": "Datenschutz",
  "FeaturePrivacy.title": "Konten, die man auch verlassen kann",
  "FeaturePrivacy.lead":
    "Leute laden eine Kopie ihrer Daten herunter und löschen ihr Konto im Profil, mit 7 Tagen Bedenkzeit. Gelesene Benachrichtigungen werden nach 90 Tagen gelöscht.",
  "FeaturePrivacy.fact1":
    "Meine Daten herunterladen: ein ZIP mit JSON- und CSV-Dateien, im Hintergrund vorbereitet und 7 Tage aufbewahrt",
  "FeaturePrivacy.fact2": "Die Löschung wartet 7 Tage; wer sich wieder anmeldet, bricht sie ab",
  "FeaturePrivacy.fact3":
    "Nächtliches Aufräumen von gelesenen Benachrichtigungen, verwaisten Einladungen und alten Audit-Ereignissen",
  "FeaturePrivacy.code": "Code der Kontolöschung lesen",
  "FeatureExport.nav": "Export und Import",
  "FeatureExport.title": "Deine Daten gehen mit dir",
  "FeatureExport.lead":
    "Exportiere jede Gruppe in eine offene JSON-Datei und importiere sie später als neue Gruppe, oder lade sie als Tabellen herunter. Die ursprüngliche Gruppe wird nie überschrieben.",
  "FeatureExport.fact1":
    "Der Inhaber exportiert; importieren kann jeder, der eine Gruppe anlegen darf",
  "FeatureExport.fact2":
    "Die ganze Datei wird geprüft, bevor etwas geschrieben wird, und dann in einem Schritt importiert",
  "FeatureExport.fact3":
    "Jede Notiz und jeder Tag bekommt eine neue ID, deshalb kollidiert ein Import nie mit dem, was schon da ist",
  "FeatureExport.fact4": "Jedes Aggregat meldet seinen eigenen Teil der Datei an",
  "FeatureExport.fact5":
    "Notizen kommen auch aus einer CSV: Spalten zuordnen, jede abgelehnte Zeile sehen, als ein Paket speichern und in einem Schritt rückgängig machen",
  "FeatureExport.code": "Code des Exports lesen",
  "FeatureLanguages.nav": "Sprachen",
  "FeatureLanguages.title": "Von Anfang an in neun Sprachen",
  "FeatureLanguages.lead":
    "Die App, der Adminbereich und diese Website sprechen {languages}. Jeder wählt seine Sprache in der App, und sie wird mit dem Konto gespeichert. Jede Seite dieser Website hat in jeder Sprache ihre eigene Adresse.",
  "FeatureLanguages.fact1":
    "Ein TypeScript-Katalog pro Sprache, geprüft von einem Test, der jeden fehlenden oder veralteten Text nennt",
  "FeatureLanguages.fact2":
    "Pluralformen, Zahlen und Datumsangaben über das eingebaute Intl der Plattform, ohne i18n-Bibliothek",
  "FeatureLanguages.fact3":
    "hreflang-Links auf jeder Seite der Website und eine Sitemap, die jede Sprache aufführt",
  "FeatureLanguages.fact4": "Arabische Seiten laufen von rechts nach links",
  "FeatureLanguages.fact5": "E-Mails kommen in der Sprache des Empfängers an",
  "FeatureLanguages.code": "Übersetzungsanleitung lesen",
  "FeatureRealtime.nav": "Echtzeit",
  "FeatureRealtime.title": "Änderungen erscheinen ohne Neuladen",
  "FeatureRealtime.lead":
    "Die Änderung eines Mitglieds erscheint in jedem offenen Tab der Gruppe, und ein Laptop, der aus dem Ruhezustand aufwacht, holt nach, was er verpasst hat.",
  "FeatureRealtime.fact1":
    "Ein ganz normaler WebSocket, mit einer laufenden Nummer für jede Änderung",
  "FeatureRealtime.fact2":
    "Ein Tab, der aus dem Ruhezustand aufwacht, verbindet sich neu und holt nach, was er verpasst hat",
  "FeatureRealtime.fact3":
    "Echtzeit lässt sich abschalten: Die App fragt dann in festen Abständen nach und funktioniert genauso",
  "FeatureRealtime.code": "Echtzeit-Design lesen",
  "FeatureFast.nav": "Schnell ab Werk",
  "FeatureFast.title": "Ansichten öffnen vom Gerät und holen dann auf",
  "FeatureFast.lead":
    "Jede Liste, die die App schon gezeigt hat, bleibt auf dem Gerät, außer gelöschten Notizen und Gruppen. Eine Ansicht zeigt diese Kopie sofort und tauscht sie gegen die Antwort des Servers, sobald sie ankommt. So wartet kein Wechsel in der offenen App auf eine Runde zum Server. Beim Öffnen prüft die App zuerst die Anmeldung beim Server, der erste Besuch lädt die Daten herunter, und einige Ansichten fragen immer den Server.",
  "FeatureFast.fact1":
    "Zuerst erscheint die Kopie vom Gerät, dann ersetzt sie die Antwort des Servers (cachedRead über IndexedDB)",
  "FeatureFast.fact2":
    "Suche und Filter der Notizliste laufen über die Liste auf dem Gerät, ohne Anfrage pro Tastendruck",
  "FeatureFast.fact3":
    "Warten weiterhin auf den Server: die Prüfung der Anmeldung beim Öffnen der App, gelöschte Notizen und Gruppen und jedes Speichern, etwa ein Tarifwechsel oder eine Einladung",
  "FeatureFast.fact4":
    "Ohne Netz wartet eine Änderung an einer Notiz oder einem Tag in einer Warteschlange, bis das Netz zurück ist",
  "FeatureFast.code": "Lies, wie die Kopie auf dem Gerät funktioniert",
  "FeatureOffline.nav": "Offline-App",
  "FeatureOffline.title": "Eine App, die ohne Netz startet",
  "FeatureOffline.lead":
    "Die App lässt sich wie eine native installieren, startet ohne Netz und schickt gemerkte Änderungen ab, sobald das Netz zurück ist. Eine veraltete Änderung erscheint als Konflikt, den du klärst, und überschreibt nie still etwas.",
  "FeatureOffline.fact1":
    "Eine IndexedDB-Kopie jeder Liste und eine Schreibwarteschlange mit Idempotenzschlüsseln",
  "FeatureOffline.fact2":
    "„Deine Version behalten“ oder „Server-Version nehmen“ bei jedem Konflikt",
  "FeatureOffline.fact3":
    "Abschalten mit einer Einstellung oder ganz entfernen: einen Ordner löschen und einer schriftlichen Checkliste folgen",
  "FeatureOffline.code": "Offline-Anleitung lesen",
  "FeatureShortcuts.nav": "Tastenkürzel",
  "FeatureShortcuts.title": "Tastenkürzel in der App und im Adminbereich",
  "FeatureShortcuts.lead":
    "Drück ?, um alle Tastenkürzel zu sehen. N legt von jeder Seite aus eine Notiz an, ohne sie zu verlassen, und G gefolgt von einem Buchstaben öffnet einen Bereich. Während du in ein Feld tippst, halten sich die Kürzel zurück.",
  "FeatureShortcuts.fact1": "Strg K (⌘K auf dem Mac) oder / öffnet die Suche",
  "FeatureShortcuts.fact2":
    "Eine Liste pro App belegt die Tasten und füllt den ?-Dialog, deshalb zeigt er nie eine Taste, die nichts tut",
  "FeatureShortcuts.fact3":
    "Einzeltasten-Kürzel lassen sich pro Gerät abschalten; Strg K und Esc funktionieren weiter",
  "FeatureShortcuts.fact4": "Im Adminbereich öffnet G gefolgt von einem Buchstaben jedes Modul",
  "FeatureShortcuts.code": "Code der Tastenkürzel lesen",
  "FeaturePush.nav": "Benachrichtigungen",
  "FeaturePush.title":
    "Benachrichtigungen in der App, auf Handy und Desktop und in Telegram, dazu eine wöchentliche Zusammenfassung",
  "FeaturePush.lead":
    "Leute werden benachrichtigt, wenn sie eingeladen werden, eine neue Rolle bekommen oder eine Gruppe übertragen bekommen: in der App, per Web-Push auf Handy oder Desktop und in Telegram, sobald sie es verknüpft haben.",
  "FeaturePush.fact1":
    "Web-Push mit deinen eigenen Schlüsseln, erzeugt von einem Task: deno task vapid-key:create",
  "FeaturePush.fact2": "Ein Zähler für Ungelesenes in der App und „Alle als gelesen markieren“",
  "FeaturePush.fact3": "Das Push-Abo jedes Geräts steht im Profil",
  "FeaturePush.fact4":
    "Ein Telegram-Bot, der aus bleibt, bis du sein Token setzt: verknüpft mit einem Einmalcode, und die eigenen Befehle deines Produkts kommen in eine einzige Datei",
  "FeaturePush.fact5":
    "Eine wöchentliche E-Mail-Zusammenfassung dessen, was sich in deinen Gruppen geändert hat, aus, bis jemand sie einschaltet: Wochentag, Uhrzeit und Zeitzone wählt die Person in ihrem Profil",
  "FeaturePush.code": "Code des Web-Push-Dienstes lesen",
  "FeatureWorker.nav": "Hintergrundarbeit",
  "FeatureWorker.title": "Arbeit, die einen Absturz übersteht",
  "FeatureWorker.lead":
    "Mails und Benachrichtigungen gehen raus, selbst wenn der Server mittendrin neu startet, denn die Arbeit wird gespeichert, bevor sie erledigt wird. Deine eigenen Jobs laufen sofort, später oder nach Zeitplan.",
  "FeatureWorker.fact1":
    "Jeder Befehl schreibt sein Event in derselben Datenbanktransaktion wie die Änderung",
  "FeatureWorker.fact2":
    "Ein Worker arbeitet diese Outbox ab und verschickt Mails, Push-Nachrichten und Live-Updates",
  "FeatureWorker.fact3":
    "Ein Job ist eine einzige Definition: ein Name, ein Handler und, falls er sich wiederholt, sein Zeitplan",
  "FeatureWorker.fact4":
    "Ein fehlgeschlagener Versuch wird mit wachsenden Pausen wiederholt; Operatoren sehen jeden Lauf im Adminbereich",
  "FeatureWorker.code": "docs/jobs.md lesen",
  "FeatureCatalog.nav": "Katalog",
  "FeatureCatalog.title": "Ein Katalog für Shop, Speisekarte oder Verleih",
  "FeatureCatalog.lead":
    "Deine Operatoren legen im Adminbereich Artikel mit Fotos, Farben und Größen an, und die Website zeigt sie auf Seiten, die Suchmaschinen verstehen – Ausverkauftes ist markiert.",
  "FeatureCatalog.fact1":
    "Aus, bis du CATALOG=true setzt; Währung und Sprachen sind zwei weitere Einstellungen",
  "FeatureCatalog.fact2":
    "Preise in der kleinsten Einheit, Texte in jeder Sprache, die du pflegst, ausverkauft je Farbe und Größe",
  "FeatureCatalog.fact3":
    "Der Worker macht aus Fotos AVIF und WebP, und jede Änderung im Adminbereich landet im Protokoll",
  "FeatureCatalog.fact4":
    "Ein Tracking-Link für jeden Ort, an dem du einen Artikel teilst, gezählt in Umami: <guide>zur Katalog-Anleitung</guide>",
  "FeatureCatalog.code": "Katalog-Code lesen",
  "FeatureYourFeature.nav": "Deine eigenen Funktionen",
  "FeatureYourFeature.title": "Eine Funktion hinzufügen, indem du eine kopierst",
  "FeatureYourFeature.lead":
    "Notizen sind eine komplette Funktion durch alle Schichten: Datenbank, API, Ansicht, Offline-Modus und Tests. Eine neue Funktion kopiert sie Datei für Datei, nach einer Liste, die jede Datei der Reihe nach nennt.",
  "FeatureYourFeature.fact1":
    "Eine Form für jede Funktion, deshalb findest du dich im Code leicht zurecht",
  "FeatureYourFeature.fact2": "Jede Schicht hat ihre eigenen Tests, die du gleich mitkopierst",
  "FeatureYourFeature.fact3": "Jede ID ist eine zeitlich sortierte UUID (Version 7)",
  "FeatureYourFeature.code": "docs/aggregates.md lesen",
  "FeatureAdmin.nav": "Adminbereich",
  "FeatureAdmin.title": "Ein Adminbereich für deine Operatoren",
  "FeatureAdmin.lead":
    "Deine Operatoren finden eine Person über Name oder Adresse und sehen ihre Anmeldemethoden, Sitzungen, Gruppen und ihren Verlauf. Am selben Ort verwalten sie Gruppen, erstatten Zahlungen, kümmern sich um die Abonnenten des Newsletters, sehen jeden Hintergrundjob, starten einen fehlgeschlagenen neu und prüfen, ob das System gesund ist.",
  "FeatureAdmin.watch": "In {seconds} Sekunden ansehen",
  "FeatureAdmin.fact1": "Eine eigene App auf einem eigenen Host, mit eigenem Sitzungscookie",
  "FeatureAdmin.fact2": {
    "one": "{count} Modul, vom Dashboard bis zu den API-Tokens",
    "other": "{count} Module, vom Dashboard bis zu den API-Tokens",
  },
  "FeatureAdmin.fact3": "Riskante Aktionen fragen vorher nach, und jede Aktion landet im Protokoll",
  "FeatureAdmin.fact4":
    "Feedback aus der App: Leute drücken F, und du antwortest per E-Mail aus der Admin-App",
  "FeatureAdmin.fact5":
    "Der Support kann die App so öffnen, wie eine Person sie sieht, nur zum Lesen, sodass sich in ihrem Konto nichts ändert",
  "FeatureAdmin.code": "Code der Admin-App lesen",
  "FeatureDeploy.nav": "Deployment und Monitoring",
  "FeatureDeploy.title": "Ein Server, ein Befehl",
  "FeatureDeploy.lead":
    "Seed läuft auf jedem gemieteten Linux-Server, mit Docker Compose für Entwicklung und Produktion gleichermaßen. Mehrere Produkte können sich einen Server teilen.",
  "FeatureDeploy.fact1": "Traefik davor, mit automatischen Zertifikaten",
  "FeatureDeploy.fact2": "Postgres und Valkey direkt neben den Apps",
  "FeatureDeploy.fact3":
    "Garage, ein S3-Dateispeicher, für Bilder und PDFs an Notizen und für Profilbilder. Uploads laufen über signierte Links und werden anhand ihres Inhalts geprüft. Fotos, auch HEIC, werden zu kleinen AVIF- und WebP-Versionen, ohne Standort und andere Metadaten",
  "FeatureDeploy.fact4": "VictoriaMetrics, VictoriaLogs und Grafana, mit Alarmen",
  "FeatureDeploy.fact5":
    "Ein optionales tägliches, verschlüsseltes restic-Backup der Datenbank und eine schriftliche Anleitung zur Wiederherstellung",
  "FeatureDeploy.fact6":
    "Release-Images, die die CI veröffentlicht, wenn du einen Versions-Tag pushst",
  "FeatureDeploy.code": "Compose-Dateien lesen",
  "FeatureWebsite.nav": "Öffentliche Website",
  "FeatureWebsite.title": "Eine öffentliche Website zum Anpassen",
  "FeatureWebsite.lead":
    "Diese Website: schnell, auf dem Server gerendert und auch ohne JavaScript nutzbar, mit Preisen, Rechtsseiten, einem Blog und einem Newsletter.",
  "FeatureWebsite.fact1":
    "Preact auf dem Server, gebaut mit Vite; jede Aktion ist ein echter Link oder ein echtes Formular",
  "FeatureWebsite.fact2":
    "Eine Tariftabelle direkt aus dem Tarifkatalog der App, bereit für deine Preisseite",
  "FeatureWebsite.fact3":
    "Ein Newsletter mit Double-Opt-in, Abbestellen mit einem Klick und E-Mails in der Sprache des Empfängers",
  "FeatureWebsite.fact4":
    "Ein Blog, geschrieben im Adminbereich, mit Beiträgen in jeder Sprache samt Übersetzungen, Themen, interaktiven Grafiken zum Ausprobieren, Kommentaren, die erst nach der Freigabe durch einen Operator unter dem Beitrag erscheinen, einem RSS-Feed, strukturierten Daten für Artikel, alten Links, die nach einer URL-Änderung auf die neue Adresse umleiten, Titelbildern in den Listen, Bildern, die man im Editor hochlädt, einer optionalen Kopie auf Dev.to, die den Beitrag als Original nennt, automatischen Posts auf Telegram, Mastodon, Bluesky, Hashnode und LinkedIn und einem IndexNow-Ping, der aus bleibt, bis du seinen Schlüssel setzt, und Bing und andere Suchmaschinen sofort von neuen oder geänderten Beiträgen erfahren lässt",
  "FeatureWebsite.fact5":
    "Kontaktlinks, im Adminbereich festgelegt und im Footer und in den strukturierten Daten angezeigt",
  "FeatureWebsite.fact6":
    "Ein optionaler Katalog für einen Shop, bearbeitet im Adminbereich: Artikel mit Fotos, Farben, Größen, Größentabelle und ausverkauften Größen, in jeder Sprache, in der du verkaufst, mit einem kurzen Tracking-Link pro Artikel und Ort, an dem du ihn teilst",
  "FeatureWebsite.fact7": "sitemap.xml, robots.txt, Canonical-Links und Open-Graph-Bilder",
  "FeatureWebsite.fact8":
    "Optionale Statistik ohne Cookies in deinem eigenen Umami, mit einem Event bei jedem Call-to-Action, dazu eine Statistikseite im Adminbereich: Besuche und Bestellklicks pro Quelle und pro Artikel sowie die Schritte in der App von der Registrierung zum bezahlten Tarif",
  "FeatureWebsite.code": "Code der Website lesen",
  "FeatureQuality.nav": "Tests",
  "FeatureQuality.title": "Getestet, wo es darauf ankommt",
  "FeatureQuality.lead": {
    "one":
      "{count} Browser-Testsuite für die App, dazu Unit- und Ansichtstests, alle in der CI. Jede Änderung geht durch einen Pull Request und ein Review, bevor sie gemergt wird.",
    "other":
      "{count} Browser-Testsuites für die App, dazu Unit- und Ansichtstests, alle in der CI. Jede Änderung geht durch einen Pull Request und ein Review, bevor sie gemergt wird.",
  },
  "FeatureQuality.leadUncounted":
    "Browser-Testsuites für die App, dazu Unit- und Ansichtstests, alle in der CI. Jede Änderung geht durch einen Pull Request und ein Review, bevor sie gemergt wird.",
  "FeatureQuality.fact1": "Browser-Tests mit Playwright, gegen die echte API und Datenbank",
  "FeatureQuality.fact2": "Unit- und Ansichtstests direkt neben dem Code, den sie testen",
  "FeatureQuality.fact3": "Integrationstests gegen Postgres",
  "FeatureQuality.code": "Browser-Tests lesen",
  "FeaturesFaq.serverlessQuestion": "Läuft Seed auf Vercel oder als Serverless-Funktionen?",
  "FeaturesFaq.serverlessAnswer":
    "Nein. Seed läuft als dauerhaft laufende Container mit Docker Compose auf einem gemieteten Linux-Server, weil die API WebSocket-Verbindungen offen hält und ein Worker eine Warteschlange abarbeitet.",
  "FeaturesFaq.runtimeQuestion": "Läuft Seed mit Node.js oder Bun?",
  "FeaturesFaq.runtimeAnswer":
    "Ja. Die API, der Hintergrund-Worker und die Website laufen auf Deno, Node oder Bun: Eine Einstellung in der Env-Datei, APP_RUNTIME, wählt die Runtime. Seeds eigene Tasks und Tests laufen auf Deno, das npm oder Bun dir mitinstalliert, du musst Deno also nicht extra installieren.",
  "FeaturesFaq.databaseQuestion": "Kann Seed eine andere Datenbank als Postgres nutzen?",
  "FeaturesFaq.databaseAnswer":
    "Nein. Seed ist auf Postgres gebaut: Migrationen, Abfragen und Integrationstests setzen es voraus.",
  "FeaturesFaq.nativeQuestion": "Gibt es Seed als Mobil- oder Desktop-App?",
  "FeaturesFaq.nativeAnswer":
    "Ja, fürs Handy. Seed bringt Apps für Android und iOS mit, die deine gehostete Web-App öffnen: Du baust sie aus dem Repository und veröffentlichst sie unter deinem eigenen Namen bei Google Play und im App Store. Die Web-App lässt sich außerdem auf Handy und Desktop aus dem Browser installieren und startet ohne Netz. Eine Desktop-App ist geplant.",
  "FeatureWebsite.fact9":
    "Jede Seite in neun Sprachen, jede unter ihrer eigenen Adresse mit hreflang-Links; die Rechtsseiten bleiben auf Englisch",
  "FeatureTeams.alt":
    "Das Aktivitätsprotokoll einer Gruppe: wer welche Notiz oder welchen Tag wann hinzugefügt hat, mit einem Link, der die jeweilige Notiz öffnet.",
  "FeatureBilling.alt":
    "Der Reiter „Abrechnung“ einer Beispielgruppe, zu den Beispielpreisen der Demo: Tarif Pro mit Verlängerungsdatum, 36,00 € im Monat für 4 Mitglieder zu je 9,00 €, der Inhaber eingeschlossen, mit Buttons, um die Karte zu ändern, Rechnungen anzusehen und den Tarif zu kündigen.",
  "FeaturePush.alt":
    "Die Seite mit den Benachrichtigungen: drei ungelesene Hinweise zu einem neuen Gruppeninhaber, einem Rollenwechsel und einer Einladung; jede Zeile öffnet, worum es geht.",
  "FeatureBilling.catalog":
    "Die Tarife stehen in einer Katalogdatei; <pricing>die Tariftabelle unten</pricing> wird daraus erzeugt",
  "Features.title": "Seed-Funktionen: Auth, Gruppen, Abrechnung, offline, Admin",
  "Features.description":
    "Was Seed mitbringt: 2FA und Social Login, Gruppen mit Rollen, Stripe-Abrechnung pro Mitglied, Echtzeit, eine Offline-App, einen Adminbereich, Monitoring und Backups.",
  "FeaturesHero.title": "Alles, was Seed mitbringt, und was noch fehlt",
  "FeaturesHero.lead":
    "Seed ist ein kostenloser SaaS-Starter unter MIT-Lizenz mit Anmeldung per E-Mail, Google und GitHub, Passkeys, Anmeldecodes per E-Mail, Gastkonten, 2FA, Gruppen mit Rollen, Stripe-Abrechnung pro Mitglied, Echtzeit-Updates, einer Offline-App, einem Adminbereich, Monitoring und optionalen täglichen, verschlüsselten Backups. Jeder Abschnitt unten verlinkt auf seinen Code.",
  "FeaturesHero.note":
    "Seed ist heute schon nutzbar und wird öffentlich entwickelt. Was fehlt, ist neben der betroffenen Funktion mit „Noch nicht gebaut“ markiert, mit einem Link zum Issue, wenn es eines gibt.",
  "Features.compare": "Seed im Vergleich",
  "FeaturesFaq.title": "Kann Seed das?",
  "FeatureSection.issue": "Issue #{number}",
  "FeatureSection.forDevelopers": "Für Entwickler",
} satisfies Catalog
