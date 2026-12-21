---
slug: web-app-in-android-und-ios-app-umwandeln
language: de
translationOf: turn-web-app-into-android-and-ios-apps
title: "Wie man eine Web-App in eine Android- und iOS-App umwandelt, ohne sie neu zu schreiben"
seoTitle: "Web-App in Android- und iOS-App umwandeln, ohne Rewrite"
description: "Web-App in Android- und iOS-App umwandeln: Ein Capacitor-Wrapper öffnet die gehostete Seite. Login, API und Deploys bleiben. Dazu eine Falle unter iOS."
tldr:
  - "Für die Stores muss eine Web-App nicht neu geschrieben werden. Ein Capacitor-Wrapper, der die gehostete App öffnet, besteht aus einer kleinen Konfigurationsdatei und einer Ausweichseite."
  - "Wer die gehostete App öffnet, statt ihre Dateien einzupacken, behält den Login per Cookie und eine unveränderte API, und jedes Deploy ist sofort in der App."
  - "Tragen Sie unter iOS Ihre Domain in WKAppBoundDomains ein. Ohne den Eintrag startet der Service Worker nie, und die App funktioniert offline überhaupt nicht."
  - "Es gibt Lücken. Login über Google, GitHub oder Passkey und Push funktionieren im Wrapper nicht, die iOS-App verkauft nichts, und beide Stores können eine App ablehnen, die fast nur eine Website ist."
topic: Im Detail
intro: "Seed hat jetzt eine Android- und eine iOS-App, und keine davon ist neu geschrieben: Beide öffnen die Web-App über ihre Adresse in einem kleinen Capacitor-Wrapper. Hier ist der ganze Wrapper, die eine iOS-Einstellung, an der das Offline-Verhalten hängt, und was noch nicht funktioniert."
coverAlt: "Zwei leere Holzrahmen, ein hoher und ein schmaler, stehen auf einem Absatz vor einem Beet, und durch den hohen sieht man eine einzelne violette Pflanze."
author: Anton Shubin
authorUrl: https://antonshubin.com/about
publishAt: 2026-12-08T01:00:00Z
newsletter: true
---

Um eine Web-App in eine Android-App umzuwandeln, und gleich auch in eine iOS-App, ohne sie neu zu
schreiben, packen Sie sie in einen [Capacitor](https://capacitorjs.com)-Wrapper und geben ihm die
Adresse Ihrer gehosteten App. Die App ist dann eine native Hülle um die Browser-Engine des Handys
und öffnet Ihre Seite so, wie ein Browser es tun würde. Login, API und Deploys bleiben genau, wie
sie sind. So funktionieren die Apps von Seed: Die Android-App ist ein Debug-APK von etwa 4 MB, gebaut
aus einer Konfigurationsdatei und einer Ausweichseite. Google Play und der App Store können eine
App ablehnen, die nur eine Website ist, und weiter unten steht, was Sie dann tun.

## Muss eine Web-App für eine mobile App neu geschrieben werden?

Nicht, wenn sie auf dem Handy schon gut läuft. Jemand will „eine App in den Stores“, und die
klassische Antwort ist ein Rewrite in React Native oder Flutter: eine zweite Codebasis, die Sie für
immer mit der ersten im Gleichschritt halten. Die Web-App von Seed läuft schon auf dem Handy,
[funktioniert schon offline](/blog/offline-first-preact-signals-local-database-sync) (Beitrag auf
Englisch) und bekommt schon Live-Updates. Sie für ein Icon im Store neu zu schreiben, fühlte sich an
wie ein zweites Auto für einen neuen Schlüsselanhänger.

Ja, es ist eine Webview, und genau darum geht es: Die Apps von Seed sind Wrapper. Capacitor erzeugt ein natives Android- oder iOS-Projekt, dessen
einziger Bildschirm eine Webview ist: die Browser-Engine des Systems ohne Adressleiste. Sie sagen
ihr, was sie laden soll, und Seed sagt: die echte App.

Wenn Sie nur ein Icon auf dem Startbildschirm wollen, liefert eine installierbare Web-App das ohne
jeden Store. Der Wrapper ist für den Tag, an dem die App in Google Play oder im App Store stehen
muss.

## Was steckt wirklich im Wrapper?

Fast nichts. Das ist die komplette Capacitor-Konfiguration der Android-App,
[`apps/android/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/android/capacitor.config.json):

```json
{
  "appId": "com.seedsaas.app",
  "appName": "Seed",
  "webDir": "www",
  "server": {
    "url": "https://app.seedsaas.com",
    "errorPath": "index.html"
  }
}
```

`server.url` ist die Adresse, die die App öffnet. `webDir` ist der Ordner mit den Dateien, die die
App mitbringt, und darin liegt genau eine: `www/index.html`, die Seite, die `errorPath` nennt. Lädt
die Adresse nicht, zeigt die App diese Seite. Dort steht „Cannot reach the app“, die Bitte, die
Verbindung zu prüfen, und ein Try-again-Knopf. Nicht mein schönstes Design, aber sie lügt nie.

Der Rest ist das native Projekt, das `cap add android` erzeugt hat, eingecheckt, wie Capacitor es
empfiehlt, und die Capacitor-Pakete, festgelegt auf 8.6.3 in einer eigenen `package.json` der App.
`deno task android:build` macht daraus ein Debug-APK. Im CI-Image hatte es 4.120.489 Bytes
([#1162](https://github.com/spy4x/seed/pull/1162)), und CI baut es bei jedem Push auf `main` neu.

Die iOS-App in `apps/ios` ([#1188](https://github.com/spy4x/seed/pull/1188)) ist derselbe Wrapper
mit derselben Adresse, derselben ID und demselben Namen, und ein Test achtet darauf, dass die beiden
Konfigurationen nicht auseinanderlaufen. Sie hat zwei Einstellungen mehr, und die bekommen unten
einen eigenen Abschnitt.

## Warum die gehostete App öffnen, statt ihre Dateien einzupacken?

Der übliche Weg bei Capacitor ist umgekehrt: Die gebaute Web-App wird nach `webDir` kopiert und aus
der App heraus ausgeliefert. Für Seed gewinnt das Öffnen über die Adresse an drei Stellen.

**Der Login funktioniert weiter.** Seed meldet Menschen mit einem First-Party-Cookie an. Über ihre
Adresse geöffnet, lebt die App auf derselben Site wie die API, also ist das Cookie einfach ein
Cookie. Aus der App heraus ausgeliefert, kämen die Seiten von einer lokalen Adresse, die API wäre
eine fremde Site, und der Login per Cookie müsste erst ersetzt werden. Dieser Ersatz hat ein eigenes
Issue, [#1163](https://github.com/spy4x/seed/issues/1163), und es ist nicht klein.

**Die API ändert sich nicht.** Kein eigener Token-Ablauf für die Apps, kein zweiter Login-Weg, den
nur Handys benutzen und der nur auf Handys kaputtgeht.

**Jedes Deploy ist sofort in der App.** Ein Fix in der Web-App ist beim nächsten Laden in der App,
ohne Store-Update und ohne Review-Warteschlange für einen Tippfehler.

Eins sollten Sie wissen, bevor Sie das übernehmen. Die
[Capacitor-Dokumentation](https://capacitorjs.com/docs/config) sagt klar, dass `server.url` für
Live-Reload-Server gedacht ist und nicht für den Produktivbetrieb. Ich habe das gelesen und es
trotzdem gewählt, auch für die Builds, die in die Stores gehen: Nur mit dieser Einstellung bleibt
die App die Website. Der Rest des Preises steht weiter unten: Der erste Start braucht Netz,
und die Stores mögen Apps, die mehr sind als eine Website.

## Warum kann ein iOS-Wrapper überhaupt nicht offline funktionieren?

Unter Android führt die Webview den Service Worker der Web-App aus, also öffnet die App nach dem
ersten Start, was die Web-App zwischengespeichert hat
([`docs/android.md`](https://github.com/spy4x/seed/blob/main/docs/android.md#known-gaps)). Unter iOS
ist die Webview jeder App WKWebView, und WKWebView führt Service Worker nur auf einer
[App-Bound Domain](https://webkit.org/blog/10882/app-bound-domains/) aus. Überall sonst scheitert
die Registrierung so:

```
TypeError: Job rejected for non app-bound domain
```

Die Zeile stammt aus [WebKit-Bug 227531](https://bugs.webkit.org/show_bug.cgi?id=227531). Kein
Service Worker heißt keine zwischengespeicherte App, und eine „Offline-first“-Web-App in einem
schlichten iOS-Wrapper zeigt „Cannot reach the app“, sobald Sie in einen Aufzug steigen. Apple hat
keine Seite, die das klar sagt: Die Belege sind der Blog von WebKit und sein Bugtracker. Ich habe den
iOS-Wrapper auf einem Linux-Rechner geschrieben, der gar keine iOS-Apps bauen kann, also bin ich der
Falle in Bugreports begegnet und nicht im Simulator. Billiger, wenn auch weniger heldenhaft.

Die Lösung sind zwei Einstellungen. Die erste steht in
[`apps/ios/ios/App/App/Info.plist`](https://github.com/spy4x/seed/blob/main/apps/ios/ios/App/App/Info.plist):

```xml
<key>WKAppBoundDomains</key>
<array>
	<string>app.seedsaas.com</string>
	<string>localhost</string>
</array>
```

Die zweite ist der `ios`-Teil von
[`apps/ios/capacitor.config.json`](https://github.com/spy4x/seed/blob/main/apps/ios/capacitor.config.json):

```json
"ios": {
  "limitsNavigationsToAppBoundDomains": true,
  "appendUserAgent": "SeedApp-iOS"
}
```

Die Liste enthält die Domain, die die App öffnet, und `localhost`, weil Capacitor die Ausweichseite
von dort ausliefert und [seine Dokumentation](https://capacitorjs.com/docs/config) den Eintrag
verlangt. WebKit nimmt höchstens zehn Domains. `limitsNavigationsToAppBoundDomains` schaltet die
Beschränkung ein. `appendUserAgent` hat mit offline nichts zu tun: Es sagt der Web-App, dass sie in
der iOS-App läuft, damit sie alles ausblendet, was verkauft.

Ändern Sie die Domain und vergessen die plist, dann öffnet sich die App weiterhin, funktioniert aber
still nur noch online. Diesen Bug meldet nie jemand, er sieht aus wie schlechtes WLAN. Deshalb
schlägt `tests/native-apps.test.ts` fehl, wenn die Domain, die die App öffnet, nicht in der Liste
steht. Die Einzelheiten stehen in
[`docs/ios.md`](https://github.com/spy4x/seed/blob/main/docs/ios.md).

## Nehmen Google Play und der App Store eine verpackte Web-App an?

Vielleicht nicht. Apples Richtlinie [4.2](https://developer.apple.com/app-store/review/guidelines/)
sagt, eine App solle Funktionen, Inhalte und eine Oberfläche haben, die sie über eine „umverpackte
Website“ („a repackaged website“) hinausheben. Die
[Richtlinie von Google Play](https://support.google.com/googleplay/android-developer/answer/9898783)
lässt „Apps mit eingeschränkter Funktionalität und eingeschränkten Inhalten“ nicht zu, und eine
App, die nur eine Website zeigt, kann darunter fallen.

Sagt ein Store nein, ist der Ausweg, die Dateien der Web-App in die App zu packen, statt die Adresse
zu öffnen. Dafür braucht es zuerst einen Login ohne Cookies, wieder
[#1163](https://github.com/spy4x/seed/issues/1163).

Seed selbst ist ein Starter und steht in keinem Store, also wird das erste Produkt darauf
herausfinden, wohin die Prüfer neigen.

## Was funktioniert noch nicht?

Das sind die „Known gaps“ aus `docs/android.md` und `docs/ios.md` von heute.

- **Login mit Google, GitHub oder Passkey.** Capacitor öffnet jeden anderen Host im Browser des
  Handys, also landen die Seite des Anbieters und das Cookie, zu dem sie führt, dort und nicht in
  der App. Google verweigert seinen Login außerdem in einer eingebetteten Webview, und Passkeys sind
  in der Webview der App nicht eingeschaltet. Login mit Passwort oder mit einem Code per E-Mail
  funktioniert.
- **Der erste Start braucht Netz.** Offline gibt es, was der Service Worker der Web-App ohnehin
  speichert ([wie Seed offline funktioniert](/de/features/offline)), und nicht mehr.
- **Keine Push-Benachrichtigungen.** Live-Updates kommen an, solange die App offen ist.
- **Kein Abo in der iOS-App.** Apples Regeln für den Verkauf eines digitalen Abos am In-App-Kauf
  vorbei hängen von der Region ab und ändern sich laufend: Im US-Store darf eine App inzwischen auf
  einen Checkout auf der Website verlinken, in fast allen anderen nicht (App-Review-Richtlinien
  [3.1.1 und 3.1.3](https://developer.apple.com/app-store/review/guidelines/)). Darum verkauft die
  iOS-App von Seed nirgends etwas: Man abonniert auf der Website und meldet sich in der App an. Die
  Android-App ist weiterhin die Website, samt Bezahlseiten.

Jedes Produkt, das
[mit Seed startet](/blog/start-a-product-from-seed-and-keep-its-updates) (Beitrag auf Englisch),
bekommt beide Apps, und die Doku sagt, was vor der Veröffentlichung umzubenennen ist.

## Wie probiere ich es auf meinem Handy aus?

Der Abschnitt
[Build a test APK](https://github.com/spy4x/seed/blob/main/docs/android.md#build-a-test-apk) in
`docs/android.md` hat den einen Befehl und eine Docker-Zeile für einen Rechner ohne Android-SDK.
Installieren Sie das APK mit `adb install -r`, öffnen Sie es einmal, schalten Sie den Flugmodus ein
und öffnen Sie es wieder. Sehen Sie die App, hat der Service Worker seine Arbeit getan. Sehen Sie
„Cannot reach the app“, haben Sie gerade die erste Lücke der Liste getroffen, und unter iOS würden
Sie jetzt eine Zeile in einer plist prüfen.

Besteht das APK den Flugmodus-Test, stehen die signierten Release-Builds für die Stores unter
[Publish on Google Play](https://github.com/spy4x/seed/blob/main/docs/android.md#publish-on-google-play)
und [Publish on the App Store](https://github.com/spy4x/seed/blob/main/docs/ios.md#publish-on-the-app-store).
