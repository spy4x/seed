import type { Catalog } from "@spy4x/platform/universal/i18n"

export default {
  "TryEntry.label": "Live-Demo testen",
  "CtaBand.title": "In einer Minute in Aktion sehen",
  "CtaBand.signInTitle": "Du hast schon ein Konto?",
  "CtaBand.invitation": "Um ein Konto zu erstellen, brauchst du eine Einladung.",
  "CtaBand.lead": "Schau dich um und finde heraus, ob es zu dir passt.",
  "CtaBand.seedLead":
    "Die Demo ist genau die App, die du am ersten Tag bekommst. Öffne sie ohne Registrierung: Dein Gastkonto startet mit Beispieldaten.",
  "CtaBand.signUp": "Konto erstellen",
  "Architecture.webApp": "Web-App",
  "Architecture.website": "Website",
  "Architecture.api": "API",
  "Architecture.postgres": "Postgres",
  "Architecture.worker": "Worker",
  "Architecture.mail": "Mail, Push",
  "Architecture.webAppNote": "Preact, im Browser",
  "Architecture.websiteNote": "Preact, auf dem Server",
  "Architecture.apiNote": "Deno · Node · Bun",
  "Architecture.postgresNote": "jede Änderung",
  "Architecture.workerNote": "die langsame Arbeit",
  "Architecture.mailNote": "und Aufräumen",
  "Architecture.webAppNoteShort": "Preact",
  "Architecture.websiteNoteShort": "Preact SSR",
  "Architecture.events": "Events, gleiche Transaktion",
  "Architecture.caption": "Alles auf einem Server, hinter Traefik, mit Valkey und Grafana",
  "Architecture.captionTop": "Alles auf einem Server, hinter Traefik,",
  "Architecture.captionBottom": "mit Valkey und Grafana",
  "Architecture.label":
    "So hängt Seed zusammen: Die Web-App und die Website rufen die API auf, die API schreibt jede Änderung samt ihren Events in Postgres, und der Worker verschickt daraus Mails und Push-Nachrichten. Alles läuft auf einem Server.",
  "Home.title": "Seed: der kostenlose SaaS-Starter auf Webstandards",
  "Home.description":
    "Seed ist ein kostenloser SaaS-Starter unter MIT-Lizenz: Registrierung, Gruppen, Zahlungen, ein Adminbereich und eine Offline-App. Pursekin und Issuemill bauen darauf auf.",
  "HomeStatus.signIn":
    "Registrierung, Anmeldung, Bestätigung der E-Mail-Adresse, Passwort zurücksetzen, Anmeldung mit Google und GitHub, Passkeys, Anmeldecodes per E-Mail, 2FA mit einer Authenticator-App und Wiederherstellungscodes",
  "HomeStatus.guests":
    "Gastkonten: die App mit einem Klick ausprobieren und das Konto behalten, indem man eine Anmeldemethode hinzufügt",
  "HomeStatus.groups":
    "Gruppen mit Mitgliedern, Rollen, Einladungen und Übertragung an einen neuen Inhaber",
  "HomeStatus.export":
    "Eine Gruppe als Datei exportieren und als neue Gruppe importieren, dazu Notizen aus einer CSV importieren",
  "HomeStatus.attachments":
    "Bilder und PDFs an Notizen, bis zum Speicherlimit des jeweiligen Tarifs",
  "HomeStatus.billing": "Abrechnung pro Mitglied mit Testphasen, über Stripe",
  "HomeStatus.account":
    "Profilbild, Liste der angemeldeten Geräte, Download der eigenen Daten und Kontolöschung, die sich 7 Tage lang rückgängig machen lässt",
  "HomeStatus.tokens":
    "Persönliche API-Tokens und Anbindung von KI-Assistenten wie Claude oder Gemini",
  "HomeStatus.realtime": "Echtzeit, die Offline-App und Web-Push",
  "HomeStatus.digest":
    "Eine wöchentliche E-Mail-Zusammenfassung dessen, was sich in deinen Gruppen geändert hat, aus, bis jemand sie einschaltet",
  "HomeStatus.telegram":
    "Ein Telegram-Bot: Benachrichtigungen im Chat und eigene Befehle in einer einzigen Datei",
  "HomeStatus.admin": "Der Adminbereich",
  "HomeStatus.website": "Der Outbox-Worker, der Newsletter und diese Website",
  "HomeStatus.languages":
    "Die App, der Adminbereich und diese Website in neun Sprachen: {languages}",
  "HomeStatus.notBuiltAndroid": "Eine Android-App im Play Store",
  "HomeStatus.notBuiltDesktop": "Eine Desktop-App für Windows, macOS und Linux",
  "Testimonials.eyebrow": "In eigenen Worten",
  "Testimonials.title": "Feedback von Leuten, die Seed ausprobiert haben",
  "Testimonials.lead":
    "Ausgewählt aus dem Feedback, das in der App von Seed eingegangen ist, und mit Erlaubnis der Verfasser vollständig abgedruckt.",
  "Testimonials.pictureAlt": "Profilbild der zitierten Person",
  "HomeFaq.tryQuestion": "Kann ich es ohne Konto ausprobieren?",
  "HomeFaq.tryAnswer":
    "Ja. „Live-Demo testen“ öffnet die App in einem Gastkonto mit Beispieldaten, ganz ohne E-Mail-Adresse oder Passwort. Du kannst eine Anmeldemethode hinzufügen, die Demo wird aber trotzdem jeden Tag gelöscht. Seed selbst braucht überhaupt kein Konto: Klone es einfach von GitHub.",
  "HomeFaq.fastQuestion": "Warum fühlt sich eine Seed-App so schnell an?",
  "HomeFaq.fastAnswer":
    "Ist sie einmal offen, wartet sie nicht auf den Server, um dir zu zeigen, was du schon gesehen hast. Die App behält eine Kopie jeder Liste auf dem Gerät, zeigt eine Ansicht sofort daraus und tauscht die Kopie gegen die Antwort des Servers, sobald sie da ist. Suche und Filter der Notizliste laufen auf dem Gerät. Beim Öffnen prüft die App zuerst deine Anmeldung beim Server, beim ersten Besuch werden die Daten geladen, und Speichern wartet auf den Server.",
  "HomeFaq.freeQuestion": "Ist Seed wirklich kostenlos?",
  "HomeFaq.freeAnswer":
    "Ja. Seed steht unter der MIT-Lizenz: Nutze es für beliebig viele Produkte, kommerziell oder nicht, veröffentliche deinen Fork, ganz ohne Konto. Du zahlst nur für einen gemieteten Server und für Dienste, die du einschaltest, etwa Stripe oder einen E-Mail-Anbieter.",
  "HomeFaq.stackQuestion": "Warum Hono und Preact statt Next.js?",
  "HomeFaq.stackAnswer":
    "Sie bauen auf Webstandards auf (<code>fetch</code>, <code>Request</code>, Web Crypto, ES-Module), starten schnell und kommen mit wenigen Abhängigkeiten aus. Es gibt also weniger zu aktualisieren und weniger, das kaputtgehen kann. Wenn du im Next.js-Ökosystem arbeitest, passt ein Next.js-Starter besser zu dir; <compare>der Vergleich</compare> nennt gute.",
  "HomeFaq.clientQuestion": "Darf ich es für Kundenprojekte nutzen?",
  "HomeFaq.clientAnswer":
    "Ja. Die MIT-Lizenz erlaubt das, und genau so nutze ich es selbst. Deine Kunden brauchen keine eigene Lizenz.",
  "HomeFaq.productionQuestion": "Ist es bereit für den Produktivbetrieb?",
  "HomeFaq.productionAnswer":
    "Ja. Ich betreibe zwei meiner eigenen Produkte darauf, Pursekin und Issuemill, und jede Änderung wird getestet, bevor sie übernommen wird, und danach noch einmal. Ein paar Teile sind noch nicht gebaut: <status>hier ist die Liste</status>.",
  "HomeFaq.buildQuestion": "Ich bin kein Entwickler. Kannst du es für mich bauen?",
  "HomeFaq.buildAnswer":
    "Ja. Ich baue Produkte auf Seed ab {price}, und alles läuft auf deinen Namen. <link>Sieh dir an, was du bekommst</link>.",
  "HomeHero.title": "Alles, was deine App vor der ersten Funktion braucht",
  "HomeHero.lead":
    "Seed ist der kostenlose SaaS-Starter, auf dem echte Produkte laufen. Registrierung, Zahlungen, Gruppen und ein Adminbereich funktionieren schon, also baust du nur den Teil, der dein Produkt ausmacht.",
  "HomeHero.founders":
    "Kein Entwickler? Ich baue für Gründer Produkte auf Seed. <link>Sieh dir an, was du bekommst und was es kostet</link>.",
  "HomeHero.stack": "MIT-Lizenz · Deno, Node oder Bun · ein Server mit Docker Compose",
  "HomeHero.github": "Auf GitHub ansehen",
  "HomeHero.demoTitle": "Seed in einer Minute, von git clone bis zum Adminbereich",
  "HomeHero.demoCaption":
    "1-Minuten-Demo mit Untertiteln und Musik: klonen, starten, eine Notiz schreiben, den Adminbereich öffnen.",
  "HomeHero.aiPrompt":
    "Erstelle mein neues Produkt „Acme“ aus https://github.com/spy4x/seed und starte es lokal",
  "HomeFeatures.eyebrow": "Was du bekommst",
  "HomeFeatures.title": "Was schon funktioniert",
  "HomeFeatures.lead":
    "Jeder Teil unten funktioniert heute und wird in der CI getestet. Die Anmeldung mit Google und GitHub und die Stripe-Abrechnung brauchen deine eigenen Schlüssel und sind in der Demo deshalb aus.",
  "HomeFeatures.signInTitle": "Registrierung und Anmeldung",
  "HomeFeatures.signInLink": "So funktioniert die Anmeldung",
  "HomeFeatures.signInAlt":
    "Die Sicherheitsseite eines Profils: das Passwort, ein Button „Passkey hinzufügen“, der eingeschaltete Zwei-Faktor-Schutz und der Anfang der Liste der angemeldeten Geräte.",
  "HomeFeatures.signInText":
    "Deine Nutzer melden sich per E-Mail, mit Google, GitHub oder einem Passkey an. Sie können eine Authenticator-App einrichten, Wiederherstellungscodes speichern und jedes Gerät abmelden.",
  "HomeFeatures.billingTitle": "Zahlungen",
  "HomeFeatures.billingLink": "So funktioniert die Abrechnung",
  "HomeFeatures.billingText":
    "Jede Gruppe zahlt pro Mitglied über Stripe, mit einem kostenlosen Tarif, Testphasen und einer Schonfrist, wenn eine Karte nicht durchgeht. Der Inhaber sieht den neuen Preis, bevor er jemanden einlädt.",
  "HomeFeatures.realtimeTitle": "Live, auch offline",
  "HomeFeatures.realtimeLink": "So funktionieren Echtzeit und Offline-Modus",
  "HomeFeatures.realtimeText":
    "Eine Änderung erscheint sofort auf jedem offenen Bildschirm. Die App lässt sich auf Handy oder Computer installieren, öffnet sich ohne Internet und schickt deine Änderungen ab, sobald die Verbindung wieder da ist.",
  "HomeFeatures.groupsTitle": "Gruppen mit Rollen",
  "HomeFeatures.groupsLink": "So funktionieren Gruppen",
  "HomeFeatures.groupsText":
    "Jedes Konto startet mit einer Gruppe. Lade Leute ein, gib jedem eine Rolle vom Betrachter bis zum Inhaber und stelle eine gelöschte Gruppe innerhalb von 30 Tagen wieder her.",
  "HomeFeatures.adminTitle": "Adminbereich",
  "HomeFeatures.adminLink": "Rundgang durch den Adminbereich",
  "HomeFeatures.adminText":
    "Finde jede Person, sieh, was in ihrem Konto passiert ist, erstatte eine Zahlung oder sperre sie. Riskante Aktionen fragen vorher nach, und jede Aktion wird protokolliert.",
  "HomeFeatures.websiteTitle": "Öffentliche Website",
  "HomeFeatures.websiteLink": "Was zur Website gehört",
  "HomeFeatures.websiteText":
    "Diese Website ist das Beispiel: Startseite, Preise, Rechtsseiten, ein Blog mit Kommentaren, die du zuerst freigibst, und ein Newsletter, in neun Sprachen.",
  "HomeFeatures.all": "Alle Funktionen, mit Screenshots und Status",
  "HomeServer.text":
    "Docker Compose startet die API, den Worker, die Web-App, Postgres, Valkey und Traefik mit automatischen Zertifikaten. Metriken und Logs landen in VictoriaMetrics und VictoriaLogs, mit Grafana obendrauf, und ein Backup-Container sichert die Datenbank jeden Tag verschlüsselt. Nichts wird pro Anfrage abgerechnet, ein Ansturm auf deine Seite kostet dich also keinen Cent extra.",
  "HomeServer.skip":
    "Seed ist nichts für dich, wenn du Serverless-Funktionen oder Vercel willst: Es ist für einen Server gebaut, den du selbst kontrollierst.",
  "HomeQuickStart.agent": "Oder frag deinen KI-Agenten: <prompt></prompt>.",
  "HomeQuickStart.terminal": "Terminal",
  "HomeQuickStart.guide": "Lies die Schritt-für-Schritt-Anleitung",
  "HomeStatus.eyebrow": "Ehrlicher Stand",
  "HomeStatus.title": "Wo es heute steht",
  "HomeStatus.lead":
    "Ich baue Seed allein und betreibe zwei meiner eigenen Produkte darauf. Hier steht, was funktioniert, alles in der CI getestet, und was noch nicht gebaut ist.",
  "HomeStatus.works": "Funktioniert heute",
  "HomeStatus.notBuilt": "Noch nicht gebaut",
  "HomeStatus.follow": "Fortschritt auf GitHub verfolgen",
  "HomeWho.eyebrow": "Wer Seed baut",
  "HomeWho.title": "Gebaut von einem Entwickler, für echte Kundenprojekte",
  "HomeWho.text":
    "Ich bin Anton Shubin, Senior Full-Stack-Entwickler und Tech Lead, seit 2013 freiberuflich über meine Firma NeatSoft in Singapur. Seed ist das Fundament, das ich für Kunden immer wieder neu gebaut habe, jetzt an einem Ort. Ich betreibe meine eigenen Produkte darauf: Wenn etwas kaputtgeht, repariere ich es.",
  "HomeWho.build": "Lass mich dein Produkt bauen",
  "HomeWho.about": "Über mich",
  "HomeWho.upwork": "Upwork-Profil",
  "HomeWho.issues": "GitHub-Issues",
  "HomeFaq.eyebrow": "Fragen",
  "HomeFaq.title": "Bevor du loslegst",
  "Hire.weeks": {
    "one": "{count} Woche",
    "other": "{count} Wochen",
  },
  "Hire.seedFree": "Seed bleibt kostenlos und unter MIT-Lizenz, ob du mich beauftragst oder nicht.",
  "BuiltOnSeed.eyebrow": "Gebaut mit Seed",
  "BuiltOnSeed.title": "Zwei meiner eigenen Produkte bauen darauf auf",
  "BuiltOnSeed.pursekin":
    "Ein Finanz-Tracker für eine Person oder eine Familie, in beliebig gemischten Währungen. Die Demo öffnet sich ohne Konto, und registrieren kann sich jeder.",
  "BuiltOnSeed.pursekinDemo": "Demo von Pursekin öffnen",
  "BuiltOnSeed.issuemill":
    "Es lässt meine KI-Coding-Agenten an GitHub-Issues arbeiten, mit einer Prüfung, bevor eine Änderung übernommen wird. Ich nutze es jeden Tag, neue Nutzer nimmt es noch nicht auf.",
  "BuiltOnSeed.issuemillLink": "Über Issuemill",
  "BuiltOnSeed.status": "Was heute funktioniert und was noch nicht gebaut ist",
  "BuiltOnSeed.all": "Alle Produkte, die mit Seed gebaut sind",
  "BuiltWith.title": "Gebaut mit Seed: Produkte, die darauf laufen",
  "BuiltWith.description":
    "Pursekin und Issuemill, zwei meiner eigenen Produkte, bauen auf Seed auf, dem kostenlosen SaaS-Starter. Sieh, was Seed ihnen gab und was sie ergänzten.",
  "BuiltWith.crumb": "Gebaut mit Seed",
  "BuiltWith.heading": "Produkte, gebaut mit Seed",
  "BuiltWith.lead":
    "Beide Produkte hier sind meine. Ich baue sie auf Seed, also schließe ich jede Lücke, auf die ich stoße, zuerst in Seed. Hier siehst du, was jedes davon übernommen und was es ergänzt hat.",
  "BuiltWith.gave": "Was Seed mitgebracht hat",
  "BuiltWith.added": "Was es ergänzt hat",
  "BuiltWith.visit": "<name>{site}</name> besuchen",
  "BuiltWith.demo": "Demo öffnen",
  "BuiltWith.code": "Quellcode auf GitHub",
  "BuiltWith.end": "Willst du dein eigenes bauen? <link>Starte ein Produkt mit Seed</link>",
  "BuiltWith.pursekin":
    "Ein Finanz-Tracker für eine Person oder eine Familie, in beliebig gemischten Währungen.",
  "BuiltWith.pursekinStatus":
    "Die Demo öffnet sich ohne Konto. Für die bezahlte Cloud-Version kann sich jeder registrieren.",
  "BuiltWith.pursekinGave":
    "Anmeldung, Haushalte als Gruppen mit Rollen, Live-Synchronisierung auf jedem Gerät, die Offline-App, neun Sprachen, der Adminbereich und das Deployment auf einen Server.",
  "BuiltWith.pursekinAdded":
    "Konten in jeder Währung mit einer Gesamtsumme, Budgets, Umbuchungen, wiederkehrende Zahlungen, Export als Tabelle und ein Telegram-Bot.",
  "BuiltWith.pursekinAlt":
    "Die Übersicht von Pursekin für einen Beispielhaushalt in den letzten 30 Tagen: 3.800,00 € Einnahmen, 1.534,20 € Ausgaben und 2.265,80 € übrig.",
  "BuiltWith.issuemill":
    "Es lässt meine KI-Coding-Agenten an GitHub-Issues arbeiten, mit einer Prüfung, bevor eine Änderung übernommen wird.",
  "BuiltWith.issuemillStatus":
    "Ich nutze es jeden Tag. Neue Nutzer nimmt es noch nicht auf, und sein Code ist nicht öffentlich.",
  "BuiltWith.issuemillGave":
    "Anmeldung, der Adminbereich, die Website in neun Sprachen und das Deployment auf einen Server.",
  "BuiltWith.issuemillAdded":
    "Issues übernehmen, die Agenten starten, die Prüfung vor jedem Merge und ein Dashboard mit jedem Lauf.",
  "TwoPaths.title": "Zwei Wege zum Start",
  "TwoPaths.selfTitle": "Selbst bauen",
  "TwoPaths.selfText": "Kostenlos unter der MIT-Lizenz, mit allen Funktionen.",
  "TwoPaths.tests": {
    "one": "{count} Testdatei, läuft in der CI",
    "other": "{count} Testdateien, alle laufen in der CI",
  },
  "TwoPaths.hireTitle": "Von mir bauen lassen",
  "TwoPaths.hirePrice": "Dein Produkt auf Seed, ab {price}. Eine erste Version ab {weeks}.",
  "TwoPaths.hireOwned": "Code, Konten und Server laufen vom ersten Tag an auf deinen Namen",
  "TwoPaths.hireRefund": "Geld zurück in den ersten fünf Tagen, wenn es nicht klappt",
  "TwoPaths.hireFixes": "30 Tage kostenlose Fehlerbehebung",
  "TwoPaths.hireAction": "Leistungen ansehen",
  "FeatureTierSettled.eyebrow": "Schon für dich geklärt",
  "FeatureTierSettled.title": "Ein SaaS-Starter mit fertig angebundenen Gruppen und Abrechnung",
  "FeatureTierSettled.lead":
    "Konten, Gruppen und Geld: die Teile, die jedes Produkt vor seiner ersten Funktion braucht, und genau die, bei denen man am leichtesten etwas falsch macht.",
  "FeatureTierSettled.status":
    "In der CI getestet. Die Anmeldung mit Google und GitHub und Stripe brauchen deine eigenen Schlüssel und sind in der Demo deshalb aus.",
  "FeatureTierReady.eyebrow": "Bereit, wenn du es brauchst",
  "FeatureTierReady.title": "Echtzeit, Offline-Modus und Hintergrundarbeit",
  "FeatureTierReady.lead":
    "Die Teile, die die meisten Starter weglassen, weil sie schwierig sind: Live-Updates, eine App, die ohne Netz funktioniert, und Arbeit, die nicht verloren gehen darf.",
  "FeatureTierReady.status":
    "Offline schreiben geht bei Notizen und Tags; jede andere Liste öffnet sich offline mit dem, was sie zuletzt gezeigt hat.",
  "FeatureTierRuntime.eyebrow": "Runtime",
  "FeatureTierRuntime.nav": "Runtimes",
  "FeatureTierRuntime.title": "Läuft auf Deno, Node und Bun",
  "FeatureTierRuntime.lead":
    "Die API, der Worker und die Website laufen unverändert auf Deno, Node und Bun, und die CI startet sie bei jeder Änderung auf allen dreien. Eine Zeile in der Env-Datei, APP_RUNTIME, wählt die Runtime. Der Code baut auf Webstandards auf (fetch, Request, Web Crypto, WebSocket, ES-Module); Seeds eigene Tasks und Tests laufen auf Deno, das npm oder Bun dir mitinstalliert. Im Oktober 2026 haben die Macher von Deno noch ein Jahr Support mit monatlichen Bugfix- und Sicherheits-Releases <announced>angekündigt</announced>; danach beenden sie seine Entwicklung. Deno bleibt Open Source.",
  "FeatureTierRuntime.pick": "So wählst du die Runtime",
  "FeatureTierOperations.eyebrow": "Betrieb",
  "FeatureTierOperations.title": "Betreiben, überwachen, die Leute darauf unterstützen",
  "FeatureTierOperations.lead":
    "Ein gemieteter Server, die Werkzeuge, um zu sehen, was er tut, und ein Bereich, in dem deine Operatoren den Leuten helfen, die dein Produkt nutzen.",
  "FeatureTierOperations.status":
    "Jedes Modul unten ist heute schon enthalten. Was noch nicht gebaut ist, steht jeweils darunter.",
  "FeatureVisuals.deployCaption":
    "Gekürzt: Die Ausgaben von rsync und Compose zwischen den Schritten sind weggelassen.",
  "FeatureVisuals.services": "Dienste auf dem Server",
  "FeatureVisuals.serviceFiles": "Garage-Dateispeicher",
  "FeatureVisuals.serviceBackups": "restic-Backups",
  "Loops.realtimeName": "Echtzeit-Sync",
  "Loops.realtimeTitle":
    "Eine im linken Fenster gespeicherte Notiz erscheint binnen einer Sekunde im rechten Fenster, ohne Neuladen.",
  "Loops.realtimeCaption":
    "Zwei Fenster, ein Konto. Speichere in einem, und das andere aktualisiert sich von selbst.",
  "Loops.offlineName": "Offline bearbeiten",
  "Loops.offlineTitle":
    "Die App geht offline, eine Notiz wird bearbeitet, und nach der Wiederverbindung fragt die Konfliktauswahl, welche Version bleibt.",
  "Loops.offlineCaption":
    "Offline-Änderungen warten in einer Outbox. Hat jemand dieselbe Notiz geändert, wählst du, welche Version bleibt.",
  "Loops.shortcutsName": "Tastenkürzel",
  "Loops.shortcutsTitle":
    "Strg+K öffnet die Befehlspalette. Eine Suche mit Tippfehler, eine auf Kyrillisch und eine im falschen Tastaturlayout finden jeweils dieselbe Aktion, die dann ausgeführt wird.",
  "Loops.shortcutsCaption":
    "Drück Strg+K (⌘K auf dem Mac). Die Suche verzeiht Tippfehler, Kyrillisch und das falsche Tastaturlayout.",
  "Loops.speedName": "Ansichten ohne Wartezeit",
  "Loops.speedTitle":
    "Dieselben Klicks in zwei Fenstern. Links zeigt eine typische App vor jeder Notiz einen Ladekreisel, rechts öffnet Seed jede Notiz sofort.",
  "Loops.speedCaption":
    "Dieselben Klicks in beiden Fenstern. Die typische App wartet jedes Mal auf den Server, Seed öffnet Notizen aus der Kopie auf dem Gerät.",
  "Loops.speedUsualLabel": "Eine typische App",
  "Loops.speedSeedLabel": "Seed",
} satisfies Catalog
